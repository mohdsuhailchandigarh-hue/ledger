'use client';

import React, { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { getUserDb, getActiveUserSnapshot } from '@/lib/offline/db';
import { computeConnectionBalance } from '@/lib/offline/calculations';
import { resolveConnectionPeerName } from '@/lib/utils/connection';
import { runSync } from '@/lib/offline/syncEngine';
import LedgerClient from './LedgerClient';
import LedgerSkeleton from './LedgerSkeleton';

export default function LedgerClientWrapper({
  connectionId,
  currentUserId,
}: {
  connectionId: string;
  currentUserId?: string;
}) {
  const resolvedUserId = currentUserId || getActiveUserSnapshot()?.id || '';
  const db = useMemo(
    () => (resolvedUserId ? getUserDb(resolvedUserId) : null),
    [resolvedUserId]
  );

  const connection = useLiveQuery(
    () => (db ? db.connections.get(connectionId) : undefined),
    [db, connectionId]
  );

  const rawTransactions = useLiveQuery(
    () =>
      db
        ? db.transactions
            .where('connection_id')
            .equals(connectionId)
            .filter((t) => !t.local_deleted)
            .toArray()
        : [],
    [db, connectionId]
  );

  const transactions = useMemo(() => {
    if (!rawTransactions) return [];
    return [...rawTransactions].sort((a, b) => {
      const dateA = a.transaction_date || a.created_at.slice(0, 10);
      const dateB = b.transaction_date || b.created_at.slice(0, 10);
      if (dateA !== dateB) return dateB.localeCompare(dateA);
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
  }, [rawTransactions]);

  const netBalance = useMemo(() => {
    if (!rawTransactions || !resolvedUserId) return 0;
    return computeConnectionBalance(rawTransactions, connectionId, resolvedUserId);
  }, [rawTransactions, connectionId, resolvedUserId]);

  if (!db || connection === undefined || rawTransactions === undefined) {
    return <LedgerSkeleton />;
  }

  if (!connection) {
    return <LedgerSkeleton />;
  }

  const isUserA = connection.user_a_id === resolvedUserId;
  const isPersonal = !connection.user_b_id;
  const isDisconnected =
    !isPersonal &&
    ((isUserA && connection.deleted_by_b) || (!isUserA && connection.deleted_by_a));
  const resolvedName = resolveConnectionPeerName(connection as any, resolvedUserId);
  const rawPeer = isPersonal
    ? {
        id: 'offline',
        name: resolvedName,
        username: connection.contact_phone || 'Offline',
        phone: connection.contact_phone || '',
        avatar_url: null,
        isPersonal: true,
      }
    : isUserA
    ? connection.user_b
    : connection.user_a;

  const peer = {
    id: rawPeer?.id || 'offline',
    name: resolvedName,
    username: rawPeer?.username || '',
    avatar_url: rawPeer?.avatar_url ?? null,
    phone: isPersonal ? connection.contact_phone || '' : '',
    isPersonal,
  };

  return (
    <LedgerClient
      connectionId={connectionId}
      peer={peer}
      currentUserId={resolvedUserId}
      transactions={transactions as any[]}
      netBalance={netBalance}
      isDisconnected={isDisconnected}
      initialHasMore={false}
      totalCount={transactions.length}
      totalPendingCount={transactions.filter((t) => t.status === 'pending').length}
      onRefresh={() => runSync(resolvedUserId)}
    />
  );
}
