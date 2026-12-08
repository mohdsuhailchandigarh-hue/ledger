'use client';

import React, { useMemo, useEffect, useLayoutEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { getUserDb, getDashboardSnap, saveDashboardSnap } from '@/lib/offline/db';
import { computeDashboardMetrics } from '@/lib/offline/calculations';
import { useSyncStore } from '@/lib/offline/syncStore';
import { runSync } from '@/lib/offline/syncEngine';
import type { LocalUserProfile } from '@/lib/offline/types';
import DashboardTopBar from './DashboardTopBar';
import DashboardHero from './DashboardHero';
import MonthlyPnLCard from './MonthlyPnLCard';
import ConnectionGrid from './ConnectionGrid';
import PullToRefresh from './PullToRefresh';
import AddConnectionCTA from './AddConnectionCTA';
import DashboardSkeletonContent from './DashboardSkeletonContent';

export default function DashboardClientShell({
  user,
  greeting,
}: {
  user: LocalUserProfile;
  greeting: string;
}) {
  const db = useMemo(() => getUserDb(user.id), [user.id]);
  const { phase, isOnline, onlineRequests } = useSyncStore();
  const [cachedSnap, setCachedSnap] = useState<any>(null);

  useLayoutEffect(() => {
    const snap = getDashboardSnap(user.id);
    if (snap) setCachedSnap(snap);
  }, [user.id]);

  const connections = useLiveQuery(() => db.connections.toArray(), [db]);
  const transactions = useLiveQuery(() => db.transactions.toArray(), [db]);

  const liveMetrics = useMemo(() => {
    if (!connections || !transactions) return null;
    return computeDashboardMetrics(connections, transactions, user.id);
  }, [connections, transactions, user.id]);

  useEffect(() => {
    if (liveMetrics) {
      saveDashboardSnap(user.id, liveMetrics);
    }
  }, [liveMetrics, user.id]);

  const metrics = liveMetrics || cachedSnap;

  // Strictly gate pending approval counts & unclaimed connections behind online + synced
  const canShowOnlineRequests = phase === 'synced' && isOnline && Boolean(onlineRequests);
  const pendingActionsCount = canShowOnlineRequests
    ? (onlineRequests?.pendingActions?.length ?? 0)
    : 0;

  const displayConnections = useMemo(() => {
    if (!metrics) return [];
    if (canShowOnlineRequests && onlineRequests?.unclaimedConns?.length) {
      return [...onlineRequests.unclaimedConns, ...metrics.connections];
    }
    return metrics.connections;
  }, [metrics, canShowOnlineRequests, onlineRequests]);

  const monthLabel = useMemo(
    () => new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }),
    []
  );

  return (
    <>
      <DashboardTopBar
        userName={user.name}
        userUsername={user.username}
        avatarUrl={user.avatar_url}
        greeting={greeting}
        pendingActions={pendingActionsCount}
        netPosition={metrics?.netPosition ?? 0}
        monthlyNet={metrics?.monthlyNet ?? 0}
      />

      <PullToRefresh onRefresh={() => runSync(user.id)}>
        <div
          style={{
            padding: '0 clamp(0.875rem, 2.5vw, 2rem) 4rem',
            maxWidth: '1400px',
            width: '100%',
            boxSizing: 'border-box',
            margin: '0 auto',
          }}
        >
          {!metrics ? (
            <DashboardSkeletonContent />
          ) : (
            <>
              <DashboardHero
                totalGet={metrics.totalGet}
                totalGive={metrics.totalGive}
                netPosition={metrics.netPosition}
                pendingActions={pendingActionsCount}
              />

              <div className="desktop-only" style={{ marginBottom: '1.5rem' }}>
                <MonthlyPnLCard
                  monthlyGet={metrics.monthlyGet}
                  monthlyGive={metrics.monthlyGive}
                  monthLabel={monthLabel}
                />
              </div>

              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1rem',
                  position: 'relative',
                  zIndex: 10,
                }}
              >
                <ConnectionGrid
                  connections={displayConnections as any[]}
                  currentUserId={user.id}
                  balances={metrics.balanceMap}
                  latestTransactions={metrics.latestTxnMap as any}
                />
              </div>
            </>
          )}
        </div>
      </PullToRefresh>

      <AddConnectionCTA currentUserId={user.id} avatarUrl={user.avatar_url} />
    </>
  );
}
