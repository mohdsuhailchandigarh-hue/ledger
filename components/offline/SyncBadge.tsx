'use client';

import React from 'react';
import { Clock, CheckCheck, AlertCircle, RotateCw } from 'lucide-react';
import type { SyncStatus } from '@/lib/offline/types';

interface SyncBadgeProps {
  syncStatus?: SyncStatus;
  syncError?: string | null;
  onRetry?: () => void;
  compact?: boolean;
}

export function SyncBadge({
  syncStatus,
  syncError,
  onRetry,
  compact = false,
}: SyncBadgeProps) {
  if (!syncStatus) return null;

  if (syncStatus === 'pending_sync' || syncStatus === 'syncing') {
    return (
      <span
        title={syncStatus === 'syncing' ? 'Syncing to cloud...' : 'Saved locally · Waiting for internet'}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '3px',
          color: '#fbbf24',
          fontSize: '0.68rem',
          fontWeight: 600,
          flexShrink: 0,
        }}
      >
        <Clock size={compact ? 11 : 12} strokeWidth={2.4} />
        {!compact && <span>{syncStatus === 'syncing' ? 'Syncing' : 'Queued'}</span>}
      </span>
    );
  }

  if (syncStatus === 'error') {
    return (
      <span
        title={syncError || 'Sync failed'}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '4px',
          color: '#f43f5e',
          fontSize: '0.68rem',
          fontWeight: 600,
          flexShrink: 0,
        }}
      >
        <AlertCircle size={compact ? 11 : 12} strokeWidth={2.4} />
        {!compact && <span>Sync error</span>}
        {onRetry && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRetry();
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '2px',
              padding: '1px 5px',
              borderRadius: '4px',
              background: 'rgba(244, 63, 94, 0.16)',
              border: '1px solid rgba(244, 63, 94, 0.35)',
              color: '#fda4af',
              fontSize: '0.62rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <RotateCw size={9} />
            Retry
          </button>
        )}
      </span>
    );
  }

  // syncStatus === 'synced'
  return (
    <span
      title="Synced to cloud"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        color: '#10b981',
        flexShrink: 0,
      }}
    >
      <CheckCheck size={compact ? 12 : 13} strokeWidth={2.4} />
    </span>
  );
}
