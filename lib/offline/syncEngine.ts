import { getUserDb, saveActiveUserSnapshot } from './db';
import { useSyncStore } from './syncStore';
import type {
  LocalConnection,
  LocalTransaction,
  OutboxItem,
  SyncErrorItem,
} from './types';

let isSyncRunning = false;
let pendingSyncRequested = false;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let toastTimer: ReturnType<typeof setTimeout> | null = null;

async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 15000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function refreshOutboxMetrics(userId: string): Promise<SyncErrorItem[]> {
  const db = getUserDb(userId);
  const allOutbox = await db.outbox.toArray();
  const queuedCount = allOutbox.filter((i) => i.status !== 'failed').length;
  const failedItems: SyncErrorItem[] = allOutbox
    .filter((i) => i.status === 'failed' && i.seq !== undefined)
    .map((i) => ({
      seq: i.seq!,
      op_id: i.op_id,
      type: i.type,
      entity_id: i.entity_id,
      message: i.error_message || 'Sync failed',
    }));

  const store = useSyncStore.getState();
  store.setPendingOutboxCount(queuedCount);
  store.setSyncErrors(failedItems);
  return failedItems;
}

async function setTargetEntitySyncStatus(
  userId: string,
  item: OutboxItem,
  sync_status: 'synced' | 'pending_sync' | 'syncing' | 'error',
  sync_error: string | null = null
) {
  const db = getUserDb(userId);
  if (item.type === 'CREATE_TXN' || item.type === 'CANCEL_PENDING_TXN') {
    await db.transactions.update(item.entity_id, { sync_status, sync_error });
  } else {
    await db.connections.update(item.entity_id, { sync_status, sync_error });
  }
}

async function remapConnectionId(
  userId: string,
  oldId: string,
  newId: string
): Promise<void> {
  if (oldId === newId) return;
  const db = getUserDb(userId);
  await db.transaction('rw', [db.connections, db.transactions, db.outbox], async () => {
    const oldConn = await db.connections.get(oldId);
    if (oldConn) {
      await db.connections.delete(oldId);
      await db.connections.put({
        ...oldConn,
        id: newId,
        sync_status: 'synced',
        sync_error: null,
      });
    }

    const txns = await db.transactions.where('connection_id').equals(oldId).toArray();
    for (const t of txns) {
      await db.transactions.update(t.id, { connection_id: newId });
    }

    const outboxItems = await db.outbox.toArray();
    for (const ob of outboxItems) {
      if (ob.seq === undefined) continue;
      if (ob.payload?.connectionId === oldId) {
        await db.outbox.update(ob.seq, {
          payload: { ...ob.payload, connectionId: newId },
        });
      }
      if (ob.entity_id === oldId && ob.type !== 'CREATE_PERSONAL_CONTACT') {
        await db.outbox.update(ob.seq, { entity_id: newId });
      }
    }
  });
}

function scheduleRetry(userId: string, attempt: number) {
  if (retryTimer) clearTimeout(retryTimer);
  const delays = [2000, 5000, 15000, 30000];
  const delay = delays[Math.min(attempt, delays.length - 1)];
  retryTimer = setTimeout(() => {
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      void runSync(userId);
    }
  }, delay);
}

export async function runSync(userId: string): Promise<void> {
  const store = useSyncStore.getState();

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    store.setOffline();
    await refreshOutboxMetrics(userId);
    return;
  }

  if (isSyncRunning) {
    pendingSyncRequested = true;
    return;
  }

  isSyncRunning = true;
  store.setIsOnline(true);
  store.setPhase('syncing');
  store.setOnlineRequests(null);

  const db = getUserDb(userId);
  let networkInterrupted = false;
  let maxRetryAttempt = 0;

  try {
    // 1. Flush Outbox (FIFO) - include any interrupted 'processing' items too
    const queuedItems = await db.outbox
      .filter((item) => item.status === 'queued' || item.status === 'processing')
      .sortBy('seq');

    for (const item of queuedItems) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        networkInterrupted = true;
        break;
      }

      if (item.seq === undefined) continue;

      await db.outbox.update(item.seq, { status: 'processing' });
      await setTargetEntitySyncStatus(userId, item, 'syncing', null);

      try {
        const res = await fetchWithTimeout(
          '/api/sync/push',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              op_id: item.op_id,
              type: item.type,
              payload: item.payload,
            }),
          },
          15000
        );

        if (res.ok) {
          const data = await res.json();
          if (data.remappedId && item.type === 'CREATE_PERSONAL_CONTACT') {
            await remapConnectionId(userId, item.entity_id, data.remappedId);
          } else {
            await setTargetEntitySyncStatus(userId, item, 'synced', null);
          }
          await db.outbox.delete(item.seq);
          if (item.type === 'CANCEL_PENDING_TXN') {
            await db.transactions.delete(item.entity_id);
          }
        } else if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) {
          const errData = await res.json().catch(() => ({}));
          const errMsg = errData?.error || `Sync rejected (${res.status})`;
          await db.outbox.update(item.seq, {
            status: 'failed',
            error_message: errMsg,
          });
          await setTargetEntitySyncStatus(userId, item, 'error', errMsg);
        } else {
          // 5xx or 429 transient error
          const nextRetry = (item.retry_count || 0) + 1;
          maxRetryAttempt = Math.max(maxRetryAttempt, nextRetry);
          await db.outbox.update(item.seq, {
            status: 'queued',
            retry_count: nextRetry,
          });
          await setTargetEntitySyncStatus(userId, item, 'pending_sync', null);
          networkInterrupted = true;
          break;
        }
      } catch {
        // Network drop or AbortError timeout
        const nextRetry = (item.retry_count || 0) + 1;
        maxRetryAttempt = Math.max(maxRetryAttempt, nextRetry);
        await db.outbox.update(item.seq, {
          status: 'queued',
          retry_count: nextRetry,
        });
        await setTargetEntitySyncStatus(userId, item, 'pending_sync', null);
        networkInterrupted = true;
        break;
      }
    }

    if (networkInterrupted) {
      await refreshOutboxMetrics(userId);
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        store.setOffline();
      } else {
        store.setPhase('offline');
        scheduleRetry(userId, maxRetryAttempt);
      }
      return;
    }

    // 2. Pull Server Snapshot
    const pullRes = await fetchWithTimeout('/api/sync/pull', { method: 'GET' }, 15000);
    if (!pullRes.ok) {
      throw new Error(`Pull failed (${pullRes.status})`);
    }
    const pullData = await pullRes.json();

    if (pullData.user) {
      saveActiveUserSnapshot(pullData.user);
      await db.meta.put({ key: 'userProfile', value: pullData.user });
    }

    // Reconcile connections & transactions without overwriting unsynced local rows
    await db.transaction('rw', [db.connections, db.transactions, db.outbox, db.meta], async () => {
      const activeOutbox = await db.outbox.toArray();
      const protectedEntityIds = new Set(activeOutbox.map((o) => o.entity_id));

      const localConns = await db.connections.toArray();
      for (const lc of localConns) {
        if (lc.sync_status !== 'synced') protectedEntityIds.add(lc.id);
      }

      const localTxns = await db.transactions.toArray();
      for (const lt of localTxns) {
        if (lt.sync_status !== 'synced') protectedEntityIds.add(lt.id);
      }

      const serverConns = (pullData.connections || []) as any[];
      const serverConnIds = new Set(serverConns.map((c) => c.id));

      const connsToPut: LocalConnection[] = [];
      for (const sc of serverConns) {
        if (protectedEntityIds.has(sc.id)) continue;
        connsToPut.push({
          ...sc,
          deleted_by_a: Boolean(sc.deleted_by_a),
          deleted_by_b: Boolean(sc.deleted_by_b),
          sync_status: 'synced',
          sync_error: null,
          local_updated_at: Date.now(),
        });
      }
      if (connsToPut.length > 0) {
        await db.connections.bulkPut(connsToPut);
      }

      const connsToDelete: string[] = [];
      for (const lc of localConns) {
        if (lc.sync_status === 'synced' && !serverConnIds.has(lc.id) && !protectedEntityIds.has(lc.id)) {
          connsToDelete.push(lc.id);
        }
      }
      if (connsToDelete.length > 0) {
        await db.connections.bulkDelete(connsToDelete);
      }

      const serverTxns = (pullData.transactions || []) as any[];
      const serverTxnIds = new Set(serverTxns.map((t) => t.id));

      const txnsToPut: LocalTransaction[] = [];
      for (const st of serverTxns) {
        if (protectedEntityIds.has(st.id)) continue;
        txnsToPut.push({
          ...st,
          amount: Number(st.amount),
          sync_status: 'synced',
          sync_error: null,
          local_deleted: false,
        });
      }
      if (txnsToPut.length > 0) {
        await db.transactions.bulkPut(txnsToPut);
      }

      const txnsToDelete: string[] = [];
      for (const lt of localTxns) {
        if (lt.sync_status === 'synced' && !serverTxnIds.has(lt.id) && !protectedEntityIds.has(lt.id)) {
          txnsToDelete.push(lt.id);
        }
      }
      if (txnsToDelete.length > 0) {
        await db.transactions.bulkDelete(txnsToDelete);
      }

      await db.meta.put({ key: 'lastSyncedAt', value: pullData.serverTime });
    });

    const failedItems = await refreshOutboxMetrics(userId);
    const remainingQueued = await db.outbox.filter((i) => i.status !== 'failed').count();

    if (pendingSyncRequested || remainingQueued > 0) {
      // More local writes arrived during pull — stay in 'syncing' until next pass finishes
      store.setPhase('syncing');
    } else if (failedItems.length > 0) {
      store.setPhase('error');
      store.setOnlineRequests(pullData.onlineRequests || { pendingActions: [], unclaimedConns: [] });
    } else if (typeof navigator === 'undefined' || navigator.onLine) {
      store.setSyncedSuccess(
        pullData.onlineRequests || { pendingActions: [], unclaimedConns: [] },
        pullData.serverTime || new Date().toISOString()
      );
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        useSyncStore.getState().clearJustSyncedToast();
      }, 2800);
    } else {
      store.setOffline();
    }
  } catch (err) {
    console.warn('[SyncEngine] Sync interrupted:', err);
    await refreshOutboxMetrics(userId);
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      store.setOffline();
    } else {
      store.setPhase('offline');
      scheduleRetry(userId, 1);
    }
  } finally {
    isSyncRunning = false;
    if (pendingSyncRequested) {
      pendingSyncRequested = false;
      void runSync(userId);
    }
  }
}

export async function retryOutboxItem(userId: string, seq: number): Promise<void> {
  const db = getUserDb(userId);
  const item = await db.outbox.get(seq);
  if (!item) return;

  await db.outbox.update(seq, { status: 'queued', error_message: null });
  await setTargetEntitySyncStatus(userId, item, 'pending_sync', null);
  await refreshOutboxMetrics(userId);
  void runSync(userId);
}

export async function discardOutboxItem(userId: string, seq: number): Promise<void> {
  const db = getUserDb(userId);
  const item = await db.outbox.get(seq);
  if (!item) return;

  await db.transaction('rw', [db.outbox, db.transactions, db.connections], async () => {
    await db.outbox.delete(seq);
    if (item.type === 'CREATE_TXN') {
      await db.transactions.delete(item.entity_id);
    } else if (item.type === 'CREATE_PERSONAL_CONTACT') {
      await db.connections.delete(item.entity_id);
    } else if (item.type === 'CANCEL_PENDING_TXN') {
      await db.transactions.update(item.entity_id, {
        local_deleted: false,
        sync_status: 'synced',
        sync_error: null,
      });
    } else {
      await setTargetEntitySyncStatus(userId, item, 'synced', null);
    }
  });

  const failedItems = await refreshOutboxMetrics(userId);
  if (failedItems.length === 0) {
    void runSync(userId);
  }
}
