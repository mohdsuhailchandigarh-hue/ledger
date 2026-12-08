'use client';

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { WifiOff, RefreshCw, X } from 'lucide-react';
import { useSyncStore } from '@/lib/offline/syncStore';
import { useBodyScrollLock } from '@/lib/hooks/useBodyScrollLock';

export function OfflineGuardModal() {
  const { offlineGuardFeature, closeOfflineGuard, phase, isOnline } = useSyncStore();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isOpen = Boolean(offlineGuardFeature);
  useBodyScrollLock(isOpen);

  if (!mounted || typeof document === 'undefined') return null;

  const isSyncing = isOnline && phase === 'syncing';

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div key="offline-guard-root" style={{ position: 'fixed', inset: 0, zIndex: 100060 }}>
          {/* Blurred Backdrop */}
          <motion.div
            key="offline-guard-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
            onClick={closeOfflineGuard}
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(0, 0, 0, 0.65)',
              backdropFilter: 'blur(24px) saturate(180%)',
              WebkitBackdropFilter: 'blur(24px) saturate(180%)',
              zIndex: 100060,
              touchAction: 'none',
            }}
          />

          {/* iOS-Style Bottom Sheet */}
          <motion.div
            key="offline-guard-sheet"
            initial={{ y: '100%', opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '100%', opacity: 0 }}
            transition={{ type: 'spring', damping: 30, stiffness: 350 }}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              bottom: 0,
              left: 0,
              right: 0,
              maxWidth: 440,
              margin: '0 auto',
              zIndex: 100061,
              background: 'linear-gradient(180deg, #131622 0%, #090a10 100%)',
              borderTop: '1px solid rgba(255, 255, 255, 0.14)',
              borderLeft: '1px solid rgba(255, 255, 255, 0.08)',
              borderRight: '1px solid rgba(255, 255, 255, 0.08)',
              borderTopLeftRadius: '26px',
              borderTopRightRadius: '26px',
              boxShadow: isSyncing
                ? '0 -20px 60px rgba(0, 0, 0, 0.9), 0 0 50px rgba(56, 151, 240, 0.14)'
                : '0 -20px 60px rgba(0, 0, 0, 0.9), 0 0 50px rgba(245, 158, 11, 0.14)',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom, 1.5rem))',
            }}
          >
            {/* Luminous top edge */}
            <div
              style={{
                height: 3,
                width: '100%',
                background: isSyncing
                  ? 'linear-gradient(90deg, transparent, #3897f0, transparent)'
                  : 'linear-gradient(90deg, transparent, #f59e0b, transparent)',
              }}
            />

            {/* Header */}
            <div
              style={{
                padding: '0.85rem 1.25rem 0.75rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                borderBottom: '1px solid rgba(255, 255, 255, 0.07)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem' }}>
                <div
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: '50%',
                    background: isSyncing ? 'rgba(56, 151, 240, 0.15)' : 'rgba(245, 158, 11, 0.15)',
                    border: `1px solid ${isSyncing ? 'rgba(56, 151, 240, 0.3)' : 'rgba(245, 158, 11, 0.3)'}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {isSyncing ? (
                    <RefreshCw size={15} color="#3897f0" className="animate-spin" />
                  ) : (
                    <WifiOff size={15} color="#f59e0b" />
                  )}
                </div>
                <div>
                  <h2
                    style={{
                      fontSize: '0.975rem',
                      fontWeight: 700,
                      color: '#f8fafc',
                      letterSpacing: '-0.015em',
                      margin: 0,
                    }}
                  >
                    {isSyncing ? 'Syncing in Progress' : 'You Are Offline'}
                  </h2>
                  <p style={{ fontSize: '0.725rem', color: '#64748b', margin: 0, marginTop: '1px' }}>
                    {isSyncing ? 'Please wait a moment' : 'Limited offline mode active'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={closeOfflineGuard}
                aria-label="Close"
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: '50%',
                  background: 'rgba(255, 255, 255, 0.06)',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  color: '#94a3b8',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  outline: 'none',
                }}
              >
                <X size={15} />
              </button>
            </div>

            {/* Body */}
            <div
              style={{
                padding: '2rem 1.5rem 1.125rem',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                textAlign: 'center',
                gap: '0.95rem',
              }}
            >
              <motion.div
                initial={{ scale: 0.78, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 380, damping: 22 }}
                style={{
                  width: 72,
                  height: 72,
                  borderRadius: '50%',
                  background: isSyncing
                    ? 'radial-gradient(circle at center, rgba(56, 151, 240, 0.25) 0%, rgba(56, 151, 240, 0.06) 65%, transparent 100%)'
                    : 'radial-gradient(circle at center, rgba(245, 158, 11, 0.25) 0%, rgba(245, 158, 11, 0.06) 65%, transparent 100%)',
                  border: `2px solid ${isSyncing ? 'rgba(56, 151, 240, 0.45)' : 'rgba(245, 158, 11, 0.45)'}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: isSyncing
                    ? '0 0 32px rgba(56, 151, 240, 0.28), inset 0 0 14px rgba(56, 151, 240, 0.16)'
                    : '0 0 32px rgba(245, 158, 11, 0.28), inset 0 0 14px rgba(245, 158, 11, 0.16)',
                }}
              >
                {isSyncing ? (
                  <RefreshCw size={32} color="#3897f0" strokeWidth={2.2} className="animate-spin" />
                ) : (
                  <WifiOff size={32} color="#f59e0b" strokeWidth={2.2} />
                )}
              </motion.div>

              <div>
                <h3
                  style={{
                    fontSize: '1.2rem',
                    fontWeight: 700,
                    color: '#f8fafc',
                    letterSpacing: '-0.02em',
                    margin: 0,
                    marginBottom: '0.45rem',
                  }}
                >
                  {isSyncing ? 'Finishing Cloud Sync' : "You're Currently Offline"}
                </h3>
                <p
                  style={{
                    fontSize: '0.86rem',
                    color: '#94a3b8',
                    lineHeight: 1.5,
                    maxWidth: 320,
                    margin: '0 auto',
                  }}
                >
                  <strong style={{ color: '#e2e8f0' }}>{offlineGuardFeature}</strong> is only available once you&rsquo;re online and synced. You can still view your ledgers and add new transactions seamlessly.
                </p>
              </div>

              <motion.button
                whileTap={{ scale: 0.98 }}
                type="button"
                onClick={closeOfflineGuard}
                style={{
                  marginTop: '0.5rem',
                  width: '100%',
                  maxWidth: 320,
                  height: 46,
                  borderRadius: '14px',
                  background: 'linear-gradient(135deg, rgba(255, 255, 255, 0.11) 0%, rgba(255, 255, 255, 0.05) 100%)',
                  border: '1px solid rgba(255, 255, 255, 0.14)',
                  color: '#ffffff',
                  fontWeight: 700,
                  fontSize: '0.92rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                Got it
              </motion.button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}
