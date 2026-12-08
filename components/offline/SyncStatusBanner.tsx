'use client';

import React, { useState } from 'react';
import { WifiOff, RefreshCw, CheckCircle2, AlertTriangle, X, RotateCw, Trash2 } from 'lucide-react';
import { useSyncStore } from '@/lib/offline/syncStore';
import { getActiveUserSnapshot } from '@/lib/offline/db';
import { retryOutboxItem, discardOutboxItem } from '@/lib/offline/syncEngine';

export function SyncStatusBanner() {
  const { phase, pendingOutboxCount, syncErrors, justSyncedToast } = useSyncStore();
  const [showErrorSheet, setShowErrorSheet] = useState(false);

  const hasErrors = syncErrors.length > 0;
  const isOffline = phase === 'offline';
  const isSyncing = phase === 'syncing';
  const showSynced = phase === 'synced' && justSyncedToast && !hasErrors;

  if (!hasErrors && !isOffline && !isSyncing && !showSynced) {
    return null;
  }

  const activeUser = getActiveUserSnapshot();

  return (
    <>
      <div
        onClick={() => {
          if (hasErrors) setShowErrorSheet(true);
        }}
        style={{
          position: 'fixed',
          top: 'calc(env(safe-area-inset-top, 0px) + 12px)',
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 999999,
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          padding: '6px 14px',
          borderRadius: '9999px',
          fontSize: '0.8rem',
          fontWeight: 600,
          boxShadow: '0 8px 24px rgba(0, 0, 0, 0.45)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          border: hasErrors
            ? '1px solid rgba(244, 63, 94, 0.45)'
            : isOffline
            ? '1px solid rgba(245, 158, 11, 0.38)'
            : isSyncing
            ? '1px solid rgba(56, 151, 240, 0.38)'
            : '1px solid rgba(16, 185, 129, 0.38)',
          background: hasErrors
            ? 'rgba(32, 14, 20, 0.94)'
            : isOffline
            ? 'rgba(26, 22, 16, 0.94)'
            : isSyncing
            ? 'rgba(15, 22, 34, 0.94)'
            : 'rgba(14, 28, 22, 0.94)',
          color: hasErrors
            ? '#fda4af'
            : isOffline
            ? '#fcd34d'
            : isSyncing
            ? '#93c5fd'
            : '#86efac',
          pointerEvents: hasErrors ? 'auto' : 'none',
          cursor: hasErrors ? 'pointer' : 'default',
          whiteSpace: 'nowrap',
        }}
      >
        {hasErrors ? (
          <>
            <AlertTriangle size={14} color="#f43f5e" />
            <span>Sync Error ({syncErrors.length}) · Tap to fix</span>
          </>
        ) : isOffline ? (
          <>
            <WifiOff size={14} color="#f59e0b" />
            <span>
              Offline Mode{pendingOutboxCount > 0 ? ` · ${pendingOutboxCount} queued` : ' · Local Ledger'}
            </span>
          </>
        ) : isSyncing ? (
          <>
            <RefreshCw size={14} color="#3897f0" className="animate-spin" />
            <span>
              Syncing{pendingOutboxCount > 0 ? ` (${pendingOutboxCount})` : '...'}
            </span>
          </>
        ) : (
          <>
            <CheckCircle2 size={14} color="#10b981" />
            <span>Synced · Saved to cloud</span>
          </>
        )}
      </div>

      {showErrorSheet && hasErrors && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1000000,
            background: 'rgba(0, 0, 0, 0.72)',
            backdropFilter: 'blur(12px)',
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'center',
            padding: '1rem',
          }}
          onClick={() => setShowErrorSheet(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 440,
              background: '#131622',
              border: '1px solid rgba(255, 255, 255, 0.14)',
              borderRadius: '22px',
              padding: '1.125rem',
              boxShadow: '0 -12px 40px rgba(0,0,0,0.8)',
              maxHeight: '75dvh',
              overflowY: 'auto',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: '0.875rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <AlertTriangle size={18} color="#f43f5e" />
                <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: '#f8fafc' }}>
                  Sync Errors ({syncErrors.length})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowErrorSheet(false)}
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: '50%',
                  background: 'rgba(255,255,255,0.08)',
                  border: 'none',
                  color: '#94a3b8',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <X size={15} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.625rem' }}>
              {syncErrors.map((err) => (
                <div
                  key={err.op_id}
                  style={{
                    padding: '0.75rem',
                    borderRadius: '14px',
                    background: 'rgba(244, 63, 94, 0.08)',
                    border: '1px solid rgba(244, 63, 94, 0.25)',
                  }}
                >
                  <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#fda4af', marginBottom: '2px' }}>
                    {err.type}
                  </div>
                  <div style={{ fontSize: '0.8rem', color: '#e2e8f0', marginBottom: '0.625rem' }}>
                    {err.message}
                  </div>
                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <button
                      type="button"
                      onClick={() => activeUser && void retryOutboxItem(activeUser.id, err.seq)}
                      style={{
                        flex: 1,
                        padding: '6px 10px',
                        borderRadius: '8px',
                        background: '#065DE8',
                        border: 'none',
                        color: '#ffffff',
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '4px',
                        cursor: 'pointer',
                      }}
                    >
                      <RotateCw size={12} />
                      Retry
                    </button>
                    <button
                      type="button"
                      onClick={() => activeUser && void discardOutboxItem(activeUser.id, err.seq)}
                      style={{
                        padding: '6px 10px',
                        borderRadius: '8px',
                        background: 'rgba(255,255,255,0.08)',
                        border: '1px solid rgba(255,255,255,0.12)',
                        color: '#cbd5e1',
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '4px',
                        cursor: 'pointer',
                      }}
                    >
                      <Trash2 size={12} />
                      Discard
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
