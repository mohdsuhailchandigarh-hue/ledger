'use client';

import React from 'react';
import { Check, RefreshCw, AlertCircle, RotateCw } from 'lucide-react';
import type { SyncStatus } from '@/lib/offline/types';

interface SyncBadgeProps {
  syncStatus?: SyncStatus;
  syncError?: string | null;
  onRetry?: () => void;
  compact?: boolean;
  hideWhenSynced?: boolean;
}

export function SyncBadge({
  syncStatus,
  syncError,
  onRetry,
  compact = false,
  hideWhenSynced = false,
}: SyncBadgeProps) {
  if (!syncStatus) return null;

  if (syncStatus === 'pending_sync' || syncStatus === 'syncing') {
    return (
      <span
        title={syncStatus === 'syncing' ? 'Syncing to cloud...' : 'Saved locally · Waiting for internet'}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '4px',
          padding: compact ? '1px 6px' : '2px 7px',
          borderRadius: '9999px',
          background: 'rgba(56, 151, 240, 0.12)',
          border: '1px solid rgba(56, 151, 240, 0.28)',
          color: '#60a5fa',
          fontSize: '0.6rem',
          fontWeight: 700,
          letterSpacing: '0.03em',
          textTransform: 'uppercase',
          lineHeight: 1.1,
          flexShrink: 0,
          whiteSpace: 'nowrap',
        }}
      >
        <RefreshCw size={compact ? 9 : 10} strokeWidth={2.5} className="animate-spin" />
        <span>Processing</span>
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
          padding: compact ? '1px 6px' : '2px 7px',
          borderRadius: '9999px',
          background: 'rgba(244, 63, 94, 0.12)',
          border: '1px solid rgba(244, 63, 94, 0.3)',
          color: '#fda4af',
          fontSize: '0.6rem',
          fontWeight: 700,
          letterSpacing: '0.03em',
          textTransform: 'uppercase',
          lineHeight: 1.1,
          flexShrink: 0,
          whiteSpace: 'nowrap',
        }}
      >
        <AlertCircle size={compact ? 9 : 10} strokeWidth={2.5} />
        <span>Sync Error</span>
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
              marginLeft: '2px',
              padding: '1px 5px',
              borderRadius: '9999px',
              background: 'rgba(244, 63, 94, 0.22)',
              border: '1px solid rgba(244, 63, 94, 0.45)',
              color: '#ffffff',
              fontSize: '0.58rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <RotateCw size={8} />
            Retry
          </button>
        )}
      </span>
    );
  }

  // syncStatus === 'synced'
  if (hideWhenSynced) return null;

  return (
    <span
      title="Synced to cloud"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '3px',
        padding: compact ? '1px 6px' : '2px 7px',
        borderRadius: '9999px',
        background: 'rgba(16, 185, 129, 0.1)',
        border: '1px solid rgba(16, 185, 129, 0.24)',
        color: '#34d399',
        fontSize: '0.6rem',
        fontWeight: 700,
        letterSpacing: '0.04em',
        textTransform: 'uppercase',
        lineHeight: 1.1,
        flexShrink: 0,
        whiteSpace: 'nowrap',
      }}
    >
      <Check size={compact ? 9 : 10} strokeWidth={2.6} />
      <span>Synced</span>
    </span>
  );
}
