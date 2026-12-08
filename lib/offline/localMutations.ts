import { getUserDb } from './db';
import type { LocalConnection, LocalTransaction, LocalUserProfile } from './types';

function todayDateStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export async function localCreateTransaction(
  currentUser: LocalUserProfile,
  input: {
    connectionId: string;
    amount: number;
    direction: 'give' | 'get';
    note?: string;
    transactionDate?: string;
  }
): Promise<{ transaction?: LocalTransaction; error?: string }> {
  const db = getUserDb(currentUser.id);
  const conn = await db.connections.get(input.connectionId);
  if (!conn) {
    return { error: 'Connection not found in local database' };
  }

  const isPersonal = !conn.user_b_id;
  const isDisconnected = Boolean(conn.deleted_by_a || conn.deleted_by_b);
  const counterpartyId = isPersonal
    ? null
    : conn.user_a_id === currentUser.id
    ? conn.user_b_id ?? null
    : conn.user_a_id;

  const counterpartyUser = isPersonal
    ? null
    : conn.user_a_id === currentUser.id
    ? conn.user_b ?? null
    : conn.user_a;

  const nowIso = new Date().toISOString();
  const txnId = crypto.randomUUID();
  const opId = crypto.randomUUID();
  const txnDate = input.transactionDate || todayDateStr();

  const newTxn: LocalTransaction = {
    id: txnId,
    connection_id: input.connectionId,
    creator_id: currentUser.id,
    counterparty_id: counterpartyId,
    amount: Number(input.amount),
    direction: input.direction,
    note: input.note?.trim() || null,
    status: isPersonal || isDisconnected ? 'accepted' : 'pending',
    transaction_date: txnDate,
    created_at: nowIso,
    creator: {
      id: currentUser.id,
      name: currentUser.name,
      username: currentUser.username,
      avatar_url: currentUser.avatar_url ?? null,
    },
    counterparty: counterpartyUser,
    sync_status: 'pending_sync',
    sync_error: null,
    local_deleted: false,
  };

  await db.transaction('rw', [db.transactions, db.outbox], async () => {
    await db.transactions.put(newTxn);
    await db.outbox.add({
      op_id: opId,
      type: 'CREATE_TXN',
      entity_id: txnId,
      payload: {
        id: txnId,
        connectionId: input.connectionId,
        amount: Number(input.amount),
        direction: input.direction,
        note: input.note?.trim() || undefined,
        transactionDate: txnDate,
      },
      status: 'queued',
      retry_count: 0,
      created_at: nowIso,
    });
  });

  return { transaction: newTxn };
}

export async function localCancelPendingTransaction(
  currentUserId: string,
  txnId: string
): Promise<{ success?: boolean; error?: string }> {
  const db = getUserDb(currentUserId);
  const txn = await db.transactions.get(txnId);
  if (!txn) return { error: 'Transaction not found' };
  if (txn.creator_id !== currentUserId) return { error: 'Only the creator can cancel this request' };
  if (txn.status !== 'pending') return { error: 'Only pending requests can be canceled' };

  await db.transaction('rw', [db.transactions, db.outbox], async () => {
    const unsyncedCreate = await db.outbox
      .where('entity_id')
      .equals(txnId)
      .and((item) => item.type === 'CREATE_TXN' && item.status !== 'processing')
      .first();

    if (unsyncedCreate && unsyncedCreate.seq !== undefined) {
      await db.outbox.delete(unsyncedCreate.seq);
      await db.transactions.delete(txnId);
    } else {
      await db.transactions.update(txnId, {
        local_deleted: true,
        sync_status: 'pending_sync',
      });
      await db.outbox.add({
        op_id: crypto.randomUUID(),
        type: 'CANCEL_PENDING_TXN',
        entity_id: txnId,
        payload: { transactionId: txnId },
        status: 'queued',
        retry_count: 0,
        created_at: new Date().toISOString(),
      });
    }
  });

  return { success: true };
}

export async function localCreatePersonalContact(
  currentUser: LocalUserProfile,
  name: string,
  phone: string
): Promise<{ success?: boolean; connection?: LocalConnection; duplicate?: boolean; connectionId?: string; error?: string }> {
  const trimmedName = name.trim();
  const cleanPhone = phone.replace(/\D/g, '').slice(-10);
  if (!trimmedName) return { error: 'Contact name is required' };
  if (cleanPhone.length < 10) return { error: 'Please enter a valid 10-digit mobile number' };

  const db = getUserDb(currentUser.id);
  const existing = await db.connections
    .where('user_a_id')
    .equals(currentUser.id)
    .and((c) => !c.user_b_id && !c.deleted_by_a && (c.contact_phone || '').replace(/\D/g, '').slice(-10) === cleanPhone)
    .first();

  if (existing) {
    return { duplicate: true, connectionId: existing.id, error: 'DUPLICATE' };
  }

  const nowIso = new Date().toISOString();
  const connId = crypto.randomUUID();

  const newConn: LocalConnection = {
    id: connId,
    user_a_id: currentUser.id,
    user_b_id: null,
    contact_name: trimmedName,
    contact_phone: cleanPhone,
    deleted_by_a: false,
    deleted_by_b: false,
    created_at: nowIso,
    user_a: {
      id: currentUser.id,
      name: currentUser.name,
      username: currentUser.username,
      avatar_url: currentUser.avatar_url ?? null,
    },
    user_b: null,
    sync_status: 'pending_sync',
    sync_error: null,
    local_updated_at: Date.now(),
  };

  await db.transaction('rw', [db.connections, db.outbox], async () => {
    await db.connections.put(newConn);
    await db.outbox.add({
      op_id: crypto.randomUUID(),
      type: 'CREATE_PERSONAL_CONTACT',
      entity_id: connId,
      payload: { id: connId, name: trimmedName, phone: cleanPhone },
      status: 'queued',
      retry_count: 0,
      created_at: nowIso,
    });
  });

  return { success: true, connection: newConn, connectionId: connId };
}

export async function localUpdateContact(
  currentUserId: string,
  connectionId: string,
  name: string,
  phone?: string | null
): Promise<{ success?: boolean; name?: string; phone?: string | null; error?: string }> {
  const trimmed = name.trim();
  if (!trimmed) return { error: 'Name cannot be empty' };

  const db = getUserDb(currentUserId);
  const conn = await db.connections.get(connectionId);
  if (!conn) return { error: 'Connection not found' };

  const isPersonal = !conn.user_b_id;
  let updatedContactName = conn.contact_name;
  let updatedPhone = conn.contact_phone;

  if (isPersonal) {
    updatedContactName = trimmed;
    if (phone !== undefined && phone !== null) {
      const cleanPhone = phone.trim().replace(/\D/g, '').slice(-10);
      if (cleanPhone.length < 10) {
        return { error: 'Please enter a valid 10-digit mobile number' };
      }
      updatedPhone = cleanPhone;
    }
  } else {
    let namesMap: Record<string, string> = {};
    if (conn.contact_name && conn.contact_name.startsWith('{')) {
      try {
        namesMap = JSON.parse(conn.contact_name);
      } catch {
        namesMap = {};
      }
    } else if (conn.contact_name && conn.user_a_id) {
      namesMap[conn.user_a_id] = conn.contact_name;
    }
    namesMap[currentUserId] = trimmed;
    updatedContactName = JSON.stringify(namesMap);
  }

  await db.transaction('rw', [db.connections, db.outbox], async () => {
    await db.connections.update(connectionId, {
      contact_name: updatedContactName,
      contact_phone: updatedPhone,
      sync_status: 'pending_sync',
      sync_error: null,
      local_updated_at: Date.now(),
    });
    await db.outbox.add({
      op_id: crypto.randomUUID(),
      type: 'UPDATE_CONTACT',
      entity_id: connectionId,
      payload: { connectionId, name: trimmed, phone: phone ?? undefined },
      status: 'queued',
      retry_count: 0,
      created_at: new Date().toISOString(),
    });
  });

  return { success: true, name: trimmed, phone: updatedPhone };
}

export async function localDeleteLedger(
  currentUserId: string,
  connectionId: string
): Promise<{ success?: boolean; error?: string }> {
  const db = getUserDb(currentUserId);
  const conn = await db.connections.get(connectionId);
  if (!conn) return { error: 'Connection not found' };

  const isUserA = conn.user_a_id === currentUserId;
  const isPersonal = !conn.user_b_id;

  await db.transaction('rw', [db.connections, db.transactions, db.outbox], async () => {
    const unsyncedCreate = await db.outbox
      .where('entity_id')
      .equals(connectionId)
      .and((item) => item.type === 'CREATE_PERSONAL_CONTACT' && item.status !== 'processing')
      .first();

    if (isPersonal && unsyncedCreate) {
      // Never reached server; remove local connection, its transactions, and queued outbox items
      await db.outbox
        .filter((item) => item.entity_id === connectionId || item.payload?.connectionId === connectionId)
        .delete();
      await db.transactions.where('connection_id').equals(connectionId).delete();
      await db.connections.delete(connectionId);
      return;
    }

    if (isPersonal) {
      await db.connections.update(connectionId, {
        deleted_by_a: true,
        sync_status: 'pending_sync',
        local_updated_at: Date.now(),
      });
    } else {
      await db.connections.update(connectionId, {
        ...(isUserA ? { deleted_by_a: true } : { deleted_by_b: true }),
        sync_status: 'pending_sync',
        local_updated_at: Date.now(),
      });
    }

    await db.outbox.add({
      op_id: crypto.randomUUID(),
      type: 'DELETE_LEDGER',
      entity_id: connectionId,
      payload: { connectionId },
      status: 'queued',
      retry_count: 0,
      created_at: new Date().toISOString(),
    });
  });

  return { success: true };
}
