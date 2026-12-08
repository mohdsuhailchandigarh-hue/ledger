import type { LocalConnection, LocalTransaction } from './types';

function getLocalDateString(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function getActiveConnections(
  connections: LocalConnection[],
  currentUserId: string
): LocalConnection[] {
  return connections.filter((c) => {
    if (c.user_a_id === currentUserId) return !c.deleted_by_a;
    if (c.user_b_id === currentUserId) return !c.deleted_by_b;
    return true;
  });
}

export function computeConnectionBalance(
  transactions: LocalTransaction[],
  connectionId: string,
  currentUserId: string
): number {
  let net = 0;
  for (const t of transactions) {
    if (t.connection_id !== connectionId) continue;
    if (t.local_deleted) continue;
    if (t.status !== 'accepted') continue;

    const amt = Number(t.amount || 0);
    if (t.creator_id === currentUserId) {
      net += t.direction === 'get' ? amt : -amt;
    } else if (t.counterparty_id === currentUserId) {
      net += t.direction === 'give' ? amt : -amt;
    }
  }
  return net;
}

export function computeDashboardMetrics(
  connections: LocalConnection[],
  transactions: LocalTransaction[],
  currentUserId: string
) {
  const activeConns = getActiveConnections(connections, currentUserId);
  const activeConnIds = new Set(activeConns.map((c) => c.id));

  const balanceMap: Record<string, number> = {};
  for (const conn of activeConns) {
    balanceMap[conn.id] = 0;
  }

  const now = new Date();
  const monthStart = getLocalDateString(new Date(now.getFullYear(), now.getMonth(), 1));
  const monthEnd = getLocalDateString(new Date(now.getFullYear(), now.getMonth() + 1, 0));

  let monthlyGet = 0;
  let monthlyGive = 0;

  const latestTxnMap: Record<string, LocalTransaction> = {};

  // Sort transactions descending by created_at for latestTxnMap
  const sortedTxns = [...transactions]
    .filter((t) => !t.local_deleted)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  for (const txn of sortedTxns) {
    if (!activeConnIds.has(txn.connection_id)) continue;

    // Latest transaction preview per connection
    if (!latestTxnMap[txn.connection_id]) {
      latestTxnMap[txn.connection_id] = { ...txn };
    } else if (txn.status === 'pending' && latestTxnMap[txn.connection_id].status !== 'pending') {
      latestTxnMap[txn.connection_id].status = 'pending';
    }

    if (txn.status !== 'accepted') continue;

    const amt = Number(txn.amount || 0);
    let delta = 0;
    if (txn.creator_id === currentUserId) {
      delta = txn.direction === 'get' ? amt : -amt;
    } else if (txn.counterparty_id === currentUserId) {
      delta = txn.direction === 'give' ? amt : -amt;
    }
    balanceMap[txn.connection_id] = (balanceMap[txn.connection_id] ?? 0) + delta;

    // Monthly P&L
    const txnDate = txn.transaction_date || txn.created_at.slice(0, 10);
    if (txnDate >= monthStart && txnDate <= monthEnd) {
      if (txn.creator_id === currentUserId) {
        if (txn.direction === 'get') monthlyGet += amt;
        else monthlyGive += amt;
      } else if (txn.counterparty_id === currentUserId) {
        if (txn.direction === 'give') monthlyGet += amt;
        else monthlyGive += amt;
      }
    }
  }

  let totalGet = 0;
  let totalGive = 0;
  for (const connId of activeConnIds) {
    const net = balanceMap[connId] ?? 0;
    if (net > 0) totalGet += net;
    else if (net < 0) totalGive += Math.abs(net);
  }

  const netPosition = totalGet - totalGive;
  const monthlyNet = monthlyGet - monthlyGive;

  const sortedConnections = [...activeConns].sort((a, b) => {
    const timeA = latestTxnMap[a.id]?.created_at || a.created_at;
    const timeB = latestTxnMap[b.id]?.created_at || b.created_at;
    return new Date(timeB).getTime() - new Date(timeA).getTime();
  });

  return {
    connections: sortedConnections,
    balanceMap,
    totalGet,
    totalGive,
    netPosition,
    monthlyGet,
    monthlyGive,
    monthlyNet,
    latestTxnMap,
  };
}
