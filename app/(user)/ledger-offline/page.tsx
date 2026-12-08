'use client';

import React, { useEffect, useState } from 'react';
import LedgerClientWrapper from '@/components/ledger/LedgerClientWrapper';
import LedgerSkeleton from '@/components/ledger/LedgerSkeleton';

export default function OfflineLedgerFallbackPage() {
  const [connectionId, setConnectionId] = useState<string>('');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const parts = window.location.pathname.split('/').filter(Boolean);
      const id = parts[parts.length - 1] || '';
      if (id && id !== 'ledger-offline') {
        setConnectionId(id);
      }
    }
  }, []);

  if (!connectionId) {
    return <LedgerSkeleton />;
  }

  return (
    <div
      data-scrollable="true"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 50,
        background: 'var(--bg-base)',
        overflowY: 'auto',
        WebkitOverflowScrolling: 'touch',
        touchAction: 'pan-y',
        overscrollBehaviorY: 'contain',
      }}
    >
      <LedgerClientWrapper connectionId={connectionId} />
    </div>
  );
}
