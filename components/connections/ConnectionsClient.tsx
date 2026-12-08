'use client';

import { useState, useTransition, useMemo, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  sendConnectionRequestAction,
  respondToConnectionRequestAction,
  checkPhoneForContactAction,
  createPersonalContactAction,
  updatePersonalContactAction
} from '@/lib/actions/connection.actions';
import { getLedgerDetailsAction } from '@/lib/actions/transaction.actions';
import ConnectionLedgerModal, { ActiveLedgerData } from '@/components/ledger/ConnectionLedgerModal';
import { useBodyScrollLock } from '@/lib/hooks/useBodyScrollLock';
import { Search, UserPlus, Check, X, Clock, Users, Link2, Phone, AlertCircle, Edit2, ExternalLink } from 'lucide-react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { markConnectionDeleted, markConnectionCreated, reconcileConnections } from '@/lib/utils/connectionSync';
import { useSyncStore } from '@/lib/offline/syncStore';

function formatDate(isoStr: string): string {
  // Show as calendar date, not relative time
  const raw = isoStr?.slice(0, 10);
  if (!raw) return '—';
  const [year, month, day] = raw.split('-').map(Number);
  if (!year || !month || !day) return raw;
  const d = new Date(year, month - 1, day);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

type User = { id: string; username: string; name: string; avatar_url?: string | null };
type ConnectionReq = {
  id: string;
  status: string;
  created_at: string;
  from_user: User;
  to_user: User;
};
type Connection = {
  id: string;
  created_at: string;
  contact_name?: string | null;
  contact_phone?: string | null;
  user_a: User;
  user_b?: User | null;
};

type Props = {
  currentUserId: string;
  pendingRequests: ConnectionReq[];
  connections: Connection[];
};

// Sub-states for the "Add Personal Contact" tab
type ContactFormState =
  | { kind: 'idle' }
  | { kind: 'error'; message: string }
  | { kind: 'platform_user_found'; user: { id: string; name: string }; existingConnectionId?: string }
  | { kind: 'duplicate_contact'; connectionId: string; currentName: string }
  | { kind: 'editing_name'; connectionId: string; currentName: string }
  | { kind: 'success'; message: string };

const GRADIENT_PAIRS = [
  ['#065DE8', '#3897f0'],
  ['#10b981', '#059669'],
  ['#f59e0b', '#d97706'],
  ['#3b82f6', '#2563eb'],
  ['#ec4899', '#db2777'],
];

export default function ConnectionsClient({
  currentUserId,
  pendingRequests,
  connections,
}: Props) {
  const [activeTab, setActiveTab] = useState<'platform' | 'personal'>('platform');

  // ── Platform Users Tab State ──────────────────────────────
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<User[]>([]);
  const [searching, setSearching] = useState(false);
  const [sendingTo, setSendingTo] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<Set<string>>(new Set());

  // ── Personal Contacts Tab State ───────────────────────────
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [addingContact, setAddingContact] = useState(false);
  const [contactFormState, setContactFormState] = useState<ContactFormState>({ kind: 'idle' });
  const [editName, setEditName] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [sendingRequest, setSendingRequest] = useState(false);

  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  const [activeLedger, setActiveLedger] = useState<ActiveLedgerData | null>(null);

  const [pendingList, setPendingList] = useState<ConnectionReq[]>(pendingRequests);
  const [items, setItems] = useState<Connection[]>(() => reconcileConnections(connections));
  const [mounted, setMounted] = useState(false);
  const { phase, isOnline, openOfflineGuard } = useSyncStore();
  const isOnlineSynced = phase === 'synced' && isOnline;

  useEffect(() => {
    setMounted(true);
    setItems(reconcileConnections(connections));
  }, []);

  useEffect(() => {
    setPendingList(pendingRequests);
  }, [pendingRequests]);

  useEffect(() => {
    setItems(reconcileConnections(connections));
  }, [connections]);

  const handleDeleteSuccess = useCallback((deletedId: string) => {
    markConnectionDeleted(deletedId);
    setItems((prev) => prev.filter((c) => c.id !== deletedId));
  }, []);

  const handlePendingTxnDeletedInModal = useCallback((deletedTxnId: string) => {
    setActiveLedger((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        transactions: prev.transactions ? prev.transactions.filter((t: any) => t.id !== deletedTxnId) : prev.transactions,
        totalCount: typeof prev.totalCount === 'number' ? Math.max(0, prev.totalCount - 1) : prev.totalCount,
        totalPendingCount: typeof prev.totalPendingCount === 'number' ? Math.max(0, prev.totalPendingCount - 1) : prev.totalPendingCount,
      };
    });
  }, []);

  // Real-time synchronization: instantly update connections list when a connection is created or deleted
  useEffect(() => {
    const handleCreated = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail && detail.id) {
        markConnectionCreated(detail);
        setItems((prev) => {
          if (prev.some((c) => c.id === detail.id)) return prev;
          return [detail, ...prev];
        });
        router.refresh();
      }
    };

    const handleDeleted = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail && detail.connectionId) {
        markConnectionDeleted(detail.connectionId);
        setItems((prev) => prev.filter((c) => c.id !== detail.connectionId));
        router.refresh();
      }
    };

    const handleFocus = () => {
      router.refresh();
    };

    window.addEventListener('ledger:connection-created', handleCreated);
    window.addEventListener('ledger:connection-deleted', handleDeleted);
    window.addEventListener('focus', handleFocus);
    return () => {
      window.removeEventListener('ledger:connection-created', handleCreated);
      window.removeEventListener('ledger:connection-deleted', handleDeleted);
      window.removeEventListener('focus', handleFocus);
    };
  }, [router]);

  useEffect(() => {
    const handlePageShow = (e: PageTransitionEvent) => {
      router.refresh();
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        router.refresh();
      }
    };
    window.addEventListener('pageshow', handlePageShow);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('pageshow', handlePageShow);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [router]);

  const openLedger = useCallback(async (connId: string, peerData: any, currentBalance: number = 0) => {
    // 1. Immediately show the in-app bottom sheet with instant skeleton (0ms!)
    setActiveLedger({
      connectionId: connId,
      peer: peerData,
      netBalance: currentBalance,
      transactions: null,
      isDisconnected: false,
      error: null,
    });

    if (typeof window !== 'undefined') {
      window.history.pushState({ ledgerOpen: true }, '');
    }

    // 2. Fetch full transactions via Server Action with safety timeout
    try {
      const timeoutPromise = new Promise<{ error: string }>((resolve) =>
        setTimeout(() => resolve({ error: 'Connection timed out. Tap retry.' }), 7500)
      );

      const res = await Promise.race([
        getLedgerDetailsAction(connId),
        timeoutPromise,
      ]);

      if (res && !('error' in res)) {
        setActiveLedger({
          connectionId: res.connectionId,
          peer: res.peer,
          netBalance: res.netBalance,
          transactions: res.transactions,
          isDisconnected: res.isDisconnected,
          hasMore: res.hasMore,
          totalCount: res.totalCount,
          totalPendingCount: res.totalPendingCount,
          error: null,
        });
      } else {
        const errorMsg = (res && 'error' in res) ? res.error : 'Failed to load ledger';
        console.warn('[ConnectionsClient] Failed to load ledger details:', errorMsg);
        setActiveLedger((current) => {
          if (!current || current.connectionId !== connId) return current;
          return {
            ...current,
            transactions: [],
            error: errorMsg,
          };
        });
      }
    } catch (e: any) {
      console.error('Failed to load ledger details:', e);
      setActiveLedger((current) => {
        if (!current || current.connectionId !== connId) return current;
        return {
          ...current,
          transactions: [],
          error: e?.message || 'Failed to load ledger. Tap retry.',
        };
      });
    }
  }, []);

  // Listen for programmatic ledger open requests
  useEffect(() => {
    const handleOpenLedgerEvent = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail && detail.connectionId) {
        openLedger(detail.connectionId, detail.peer, detail.balance ?? 0);
      }
    };

    window.addEventListener('ledger:open', handleOpenLedgerEvent);
    return () => {
      window.removeEventListener('ledger:open', handleOpenLedgerEvent);
    };
  }, [openLedger]);

  const closeLedger = useCallback(() => {
    setActiveLedger(null);
    document.body.style.overflow = '';
    document.documentElement.style.overflow = '';
    if (typeof window !== 'undefined' && window.history.state?.ledgerOpen) {
      window.history.back();
    }
    router.refresh();
  }, [router]);

  useEffect(() => {
    const handlePopState = () => {
      // If user swipes back or taps browser back button, close active ledger popup if open
      setActiveLedger((current) => {
        if (current) {
          document.body.style.overflow = '';
          document.documentElement.style.overflow = '';
          router.refresh();
          return null;
        }
        return null;
      });
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [router]);


  const reloadActiveLedger = useCallback(async () => {
    if (!activeLedger) return;
    setActiveLedger((current) => current ? { ...current, transactions: null, error: null } : null);
    try {
      const timeoutPromise = new Promise<{ error: string }>((resolve) =>
        setTimeout(() => resolve({ error: 'Connection timed out. Tap retry.' }), 7500)
      );
      const res = await Promise.race([
        getLedgerDetailsAction(activeLedger.connectionId),
        timeoutPromise,
      ]);
      if (res && !('error' in res)) {
        setActiveLedger({
          connectionId: res.connectionId,
          peer: res.peer,
          netBalance: res.netBalance,
          transactions: res.transactions,
          isDisconnected: res.isDisconnected,
          hasMore: res.hasMore,
          totalCount: res.totalCount,
          totalPendingCount: res.totalPendingCount,
          error: null,
        });
      } else {
        const errorMsg = (res && 'error' in res) ? res.error : 'Failed to reload ledger';
        setActiveLedger((current) =>
          current ? { ...current, transactions: [], error: errorMsg } : null
        );
      }
      router.refresh();
    } catch (e: any) {
      console.error('Failed to reload ledger:', e);
      setActiveLedger((current) =>
        current ? { ...current, transactions: [], error: e?.message || 'Failed to reload' } : null
      );
    }
  }, [activeLedger, router]);

  // ── Derived data ──────────────────────────────────────────
  const personalContacts = items.filter(c => !c.user_b);
  const platformConnections = items.filter(c => !!c.user_b);

  // Local-filtered personal contacts matching search query
  const matchingPersonalContacts = useMemo(() => {
    if (query.length < 2) return [];
    const lower = query.toLowerCase();
    return personalContacts.filter(c =>
      c.contact_name?.toLowerCase().includes(lower) ||
      c.contact_phone?.includes(query)
    );
  }, [query, personalContacts]);

  // ── Handlers - Platform Tab ───────────────────────────────
  async function handleSearch(q: string) {
    setQuery(q);
    if (!isOnlineSynced) {
      if (q.length >= 2) openOfflineGuard('Searching for new people');
      setResults([]);
      return;
    }
    if (q.length < 2) {
      setResults([]);
      return;
    }
    setSearching(true);
    const res = await fetch(`/api/users/search?q=${encodeURIComponent(q)}`);
    const data = await res.json();
    setResults(data.users ?? []);
    setSearching(false);
  }

  async function handleSendRequest(userId: string) {
    if (!isOnlineSynced) {
      openOfflineGuard('Sending a connection request');
      return;
    }
    setSendingTo(userId);
    const res = await sendConnectionRequestAction(userId);
    if (!res.error) {
      setSentTo(prev => new Set(prev).add(userId));
    }
    setSendingTo(null);
  }

  // ── Handlers - Personal Tab ───────────────────────────────
  async function handleAddContact(e: React.FormEvent) {
    e.preventDefault();
    if (!isOnlineSynced) {
      openOfflineGuard('Adding a new person');
      return;
    }
    if (!contactName.trim() || !contactPhone.trim()) return;
    setAddingContact(true);
    setContactFormState({ kind: 'idle' });

    try {
      // 1. Check if phone belongs to a platform user
      const { existingUser, error: checkError } = await checkPhoneForContactAction(contactPhone.trim());
      if (checkError) throw new Error(checkError);

      if (existingUser) {
        // Check if already connected to this platform user
        const existingConn = platformConnections.find(
          c =>
            (c.user_a?.id === existingUser.id) ||
            (c.user_b?.id === existingUser.id)
        );
        setContactFormState({
          kind: 'platform_user_found',
          user: existingUser,
          existingConnectionId: existingConn?.id,
        });
        return;
      }

      // 2. Check locally if we already have a personal contact with this phone
      const duplicateConn = personalContacts.find(c => c.contact_phone === contactPhone.trim());
      if (duplicateConn) {
        setContactFormState({
          kind: 'duplicate_contact',
          connectionId: duplicateConn.id,
          currentName: duplicateConn.contact_name ?? '',
        });
        return;
      }

      // 3. Create personal contact
      const res = await createPersonalContactAction(contactName, contactPhone);

      if (res.error) {
        // Server detected a duplicate (race condition or stale local data)
        if (res.error === 'DUPLICATE') {
          setContactFormState({
            kind: 'duplicate_contact',
            connectionId: res.connectionId || '',
            currentName: contactName,
          });
          startTransition(() => router.refresh());
          return;
        }
        // Database migration not applied
        if (res.error === 'DATABASE_NOT_MIGRATED') {
          setContactFormState({
            kind: 'error',
            message: 'The database is not configured for personal contacts yet. Please contact support.',
          });
          return;
        }
        // Any other server error
        setContactFormState({
          kind: 'error',
          message: res.error.startsWith('DB_ERROR:') ? 'A database error occurred. Please try again.' : res.error,
        });
        return;
      }

      setContactName('');
      setContactPhone('');
      if (res.connectionId) {
        const newConn: Connection = {
          id: res.connectionId,
          created_at: new Date().toISOString(),
          contact_name: contactName.trim(),
          contact_phone: contactPhone.trim(),
          user_a: { id: currentUserId, name: '', username: '', avatar_url: null },
          user_b: null,
        };
        markConnectionCreated(newConn);
        setItems((prev) => [newConn, ...prev.filter((c) => c.id !== res.connectionId)]);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('ledger:connection-created', { detail: newConn })
          );
        }
        router.refresh();
        setContactFormState({ kind: 'idle' });
        const peer = { id: 'offline', name: newConn.contact_name || 'Contact', username: newConn.contact_phone || '', isPersonal: true };
        openLedger(res.connectionId, peer, 0);
      } else {
        setContactFormState({ kind: 'success', message: `Contact "${contactName}" added successfully!` });
        startTransition(() => router.refresh());
      }
    } catch (err: unknown) {
      setContactFormState({
        kind: 'error',
        message: (err as Error).message || 'An unexpected error occurred. Please try again.',
      });
    } finally {
      setAddingContact(false);
    }
  }

  async function handleSendRequestToFound(userId: string) {
    setSendingRequest(true);
    const res = await sendConnectionRequestAction(userId);
    if (!res.error) {
      setContactFormState({ kind: 'success', message: 'Connection request sent successfully!' });
      setContactName('');
      setContactPhone('');
      startTransition(() => router.refresh());
    } else {
      alert(res.error);
    }
    setSendingRequest(false);
  }

  function handleEditContact(connectionId: string, currentName: string) {
    setEditName(currentName);
    setContactFormState({ kind: 'editing_name', connectionId, currentName });
  }

  async function handleSaveEditName(connectionId: string) {
    if (!editName.trim()) return;
    setSavingEdit(true);
    const res = await updatePersonalContactAction(connectionId, editName.trim());
    if (!res.error) {
      setContactFormState({ kind: 'success', message: 'Contact name updated!' });
      setContactName('');
      setContactPhone('');
      startTransition(() => router.refresh());
    } else {
      alert(res.error);
    }
    setSavingEdit(false);
  }

  function resetContactForm() {
    setContactFormState({ kind: 'idle' });
    setContactName('');
    setContactPhone('');
  }

  async function handleRespond(reqId: string, action: 'accepted' | 'rejected') {
    const targetReq = pendingList.find((r) => r.id === reqId);
    setPendingList((prev) => prev.filter((r) => r.id !== reqId));

    const res = await respondToConnectionRequestAction(reqId, action);
    if (action === 'accepted' && res.connectionId && targetReq) {
      const newConn: Connection = {
        id: res.connectionId,
        created_at: new Date().toISOString(),
        contact_name: null,
        contact_phone: null,
        user_a: { id: currentUserId, name: '', username: '', avatar_url: null },
        user_b: targetReq.from_user,
      };
      markConnectionCreated(newConn);
      setItems((prev) => [newConn, ...prev.filter((c) => c.id !== res.connectionId)]);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('ledger:connection-created', { detail: newConn })
        );
      }
      router.refresh();
      openLedger(res.connectionId, targetReq.from_user, 0);
      return;
    }
    startTransition(() => router.refresh());
  }

  const isAlreadyConnected = (userId: string) =>
    platformConnections.some(
      c => c.user_a?.id === userId || c.user_b?.id === userId
    );

  const hasPendingRequest = (userId: string) => sentTo.has(userId);

  return (
    <div style={{ padding: 'clamp(1.25rem, 3vw, 2rem)', maxWidth: '800px', margin: '0 auto' }}>
      {/* Top Navigation Back Link */}
      <div style={{ marginBottom: '1.25rem' }}>
        <Link
          href="/dashboard"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.375rem',
            color: 'var(--text-muted)',
            fontSize: '0.8125rem',
            fontWeight: 500,
            textDecoration: 'none',
            padding: '4px 10px',
            borderRadius: '8px',
            background: 'rgba(255, 255, 255, 0.03)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          ← Back to Dashboard
        </Link>
      </div>

      {/* Header */}
      <div style={{ marginBottom: '2rem' }}>
        <h1
          style={{
            fontSize: 'clamp(1.375rem, 3vw, 1.75rem)',
            fontWeight: 700,
            color: 'var(--text-primary)',
            letterSpacing: '-0.02em',
            marginBottom: '0.25rem',
          }}
        >
          Connections
        </h1>
        <p style={{ fontSize: '0.9375rem', color: 'var(--text-secondary)' }}>
          Connect with platform users or manage your personal contacts
        </p>
      </div>

      {/* Tabs */}
      <div
        style={{
          display: 'flex',
          gap: '0.5rem',
          marginBottom: '1rem',
          background: 'var(--bg-elevated)',
          padding: '0.25rem',
          borderRadius: '12px',
          width: 'fit-content',
        }}
      >
        <button
          onClick={() => setActiveTab('platform')}
          style={{
            padding: '0.5rem 1.125rem',
            borderRadius: '8px',
            fontSize: '0.875rem',
            fontWeight: 600,
            border: 'none',
            background: activeTab === 'platform' ? 'var(--bg-card)' : 'transparent',
            color: activeTab === 'platform' ? 'var(--text-primary)' : 'var(--text-muted)',
            boxShadow: activeTab === 'platform' ? '0 1px 3px rgba(0,0,0,0.15)' : 'none',
            cursor: 'pointer',
            transition: 'all 0.2s',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#10b981', display: 'inline-block', flexShrink: 0 }} />
          Platform Users
        </button>
        <button
          onClick={() => setActiveTab('personal')}
          style={{
            padding: '0.5rem 1.125rem',
            borderRadius: '8px',
            fontSize: '0.875rem',
            fontWeight: 600,
            border: 'none',
            background: activeTab === 'personal' ? 'var(--bg-card)' : 'transparent',
            color: activeTab === 'personal' ? 'var(--text-primary)' : 'var(--text-muted)',
            boxShadow: activeTab === 'personal' ? '0 1px 3px rgba(0,0,0,0.15)' : 'none',
            cursor: 'pointer',
            transition: 'all 0.2s',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--text-muted)', border: '1.5px solid var(--border-strong)', display: 'inline-block', flexShrink: 0 }} />
          Personal Contacts
        </button>
      </div>

      {/* Tab Content */}
      <AnimatePresence mode="wait">
        {activeTab === 'platform' ? (
          <motion.div
            key="platform"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
          >
            {/* Pending Requests */}
            {pendingList.length > 0 && (
              <div style={{ marginBottom: '1.5rem' }}>
                <h2
                  style={{
                    fontSize: '0.9375rem',
                    fontWeight: 600,
                    color: 'var(--text-primary)',
                    marginBottom: '0.75rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                  }}
                >
                  <Clock size={16} color="var(--warning)" />
                  Pending Requests
                  <span
                    style={{
                      background: 'var(--warning-muted)',
                      color: 'var(--warning)',
                      border: '1px solid var(--warning-border)',
                      borderRadius: '9999px',
                      fontSize: '0.6875rem',
                      fontWeight: 700,
                      padding: '2px 7px',
                    }}
                  >
                    {pendingList.length}
                  </span>
                </h2>
                <div className="card" style={{ overflow: 'hidden' }}>
                  {pendingList.map((req, i) => (
                    <motion.div
                      key={req.id}
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: i * 0.06 }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '1rem 1.25rem',
                        borderBottom: i < pendingList.length - 1 ? '1px solid var(--border-subtle)' : 'none',
                        gap: '1rem',
                        flexWrap: 'wrap',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                        <div
                          style={{
                            width: 40,
                            height: 40,
                            borderRadius: '12px',
                            background: 'linear-gradient(135deg, #065DE8, #3897f0)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '0.875rem',
                            fontWeight: 700,
                            color: 'white',
                          }}
                        >
                          {req.from_user.name.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <p style={{ fontSize: '0.9375rem', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '2px' }}>
                            {req.from_user.name}
                          </p>
                          <p style={{ fontSize: '0.8125rem', color: 'var(--text-muted)' }}>
                            @{req.from_user.username} · {formatDate(req.created_at)}
                          </p>
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: '0.5rem' }}>
                        <button
                          onClick={() => handleRespond(req.id, 'rejected')}
                          className="btn btn-danger btn-sm"
                          style={{ gap: '0.25rem' }}
                        >
                          <X size={13} /> Decline
                        </button>
                        <button
                          onClick={() => handleRespond(req.id, 'accepted')}
                          className="btn btn-success btn-sm"
                          style={{ gap: '0.25rem' }}
                        >
                          <Check size={13} /> Accept
                        </button>
                      </div>
                    </motion.div>
                  ))}
                </div>
              </div>
            )}

            {/* Search Platform Users */}
            <div className="card" style={{ padding: '1.25rem', marginBottom: '1.5rem' }}>
              <p style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Search Platform Users
              </p>
              <div style={{ position: 'relative', marginBottom: results.length > 0 || matchingPersonalContacts.length > 0 ? '0.75rem' : 0 }}>
                <Search
                  size={16}
                  color="var(--text-muted)"
                  style={{ position: 'absolute', left: '1rem', top: '50%', transform: 'translateY(-50%)' }}
                />
                <input
                  type="text"
                  className="input"
                  value={query}
                  onChange={e => handleSearch(e.target.value)}
                  placeholder="Search by username or name..."
                  style={{ paddingLeft: '2.75rem' }}
                />
                {searching && (
                  <div
                    style={{
                      position: 'absolute',
                      right: '1rem',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      width: 16,
                      height: 16,
                      borderRadius: '50%',
                      border: '2px solid var(--border-strong)',
                      borderTopColor: 'var(--accent-primary)',
                      animation: 'spin 0.7s linear infinite',
                    }}
                  />
                )}
              </div>

              {/* Grouped results */}
              <AnimatePresence>
                {(results.length > 0 || matchingPersonalContacts.length > 0) && query.length >= 2 && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    style={{ overflow: 'hidden' }}
                  >
                    <div
                      style={{
                        borderRadius: '10px',
                        border: '1px solid var(--border-default)',
                        overflow: 'hidden',
                        background: 'var(--bg-elevated)',
                      }}
                    >
                      {/* Platform users group */}
                      {results.length > 0 && (
                        <>
                          <div style={{ padding: '0.5rem 1rem', background: 'var(--bg-overlay)', borderBottom: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#10b981', display: 'inline-block' }} />
                            <span style={{ fontSize: '0.6875rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>Platform Users</span>
                          </div>
                          {results.map((u, i) => {
                            const alreadyConnected = isAlreadyConnected(u.id);
                            const sent = hasPendingRequest(u.id);
                            return (
                              <div
                                key={u.id}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  padding: '0.75rem 1rem',
                                  borderBottom: (i < results.length - 1 || matchingPersonalContacts.length > 0) ? '1px solid var(--border-subtle)' : 'none',
                                  gap: '1rem',
                                }}
                              >
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                  <div
                                    style={{
                                      width: 34,
                                      height: 34,
                                      borderRadius: '10px',
                                      background: `linear-gradient(135deg, ${GRADIENT_PAIRS[i % GRADIENT_PAIRS.length][0]}, ${GRADIENT_PAIRS[i % GRADIENT_PAIRS.length][1]})`,
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      fontSize: '0.8125rem',
                                      fontWeight: 700,
                                      color: 'white',
                                      flexShrink: 0,
                                    }}
                                  >
                                    {u.name.charAt(0).toUpperCase()}
                                  </div>
                                  <div>
                                    <p style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '0.375rem' }}>
                                      {u.name}
                                      <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#10b981', display: 'inline-block' }} />
                                    </p>
                                    <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>@{u.username}</p>
                                  </div>
                                </div>
                                {alreadyConnected ? (
                                  <span className="badge badge-accepted">Connected</span>
                                ) : sent ? (
                                  <span className="badge badge-pending">Sent</span>
                                ) : (
                                  <button
                                    onClick={() => handleSendRequest(u.id)}
                                    disabled={sendingTo === u.id}
                                    className="btn btn-primary btn-sm"
                                    style={{ gap: '0.375rem' }}
                                  >
                                    {sendingTo === u.id ? (
                                      <span style={{ width: 13, height: 13, borderRadius: '50%', border: '2px solid rgba(255,255,255,0.3)', borderTopColor: 'white', display: 'inline-block', animation: 'spin 0.7s linear infinite' }} />
                                    ) : (
                                      <UserPlus size={13} />
                                    )}
                                    Connect
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </>
                      )}

                      {/* Personal contacts group */}
                      {matchingPersonalContacts.length > 0 && (
                        <>
                          <div style={{ padding: '0.5rem 1rem', background: 'var(--bg-overlay)', borderBottom: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <span style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--text-muted)', border: '1.5px solid var(--border-strong)', display: 'inline-block' }} />
                            <span style={{ fontSize: '0.6875rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>Personal Contacts</span>
                          </div>
                          {matchingPersonalContacts.map((conn, i) => {
                            const peer = {
                              id: 'offline',
                              name: conn.contact_name || 'Contact',
                              username: conn.contact_phone || 'Offline',
                              isPersonal: true,
                            };
                            return (
                              <div
                                key={conn.id}
                                role="button"
                                tabIndex={0}
                                onClick={() => openLedger(conn.id, peer)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    openLedger(conn.id, peer);
                                  }
                                }}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  padding: '0.75rem 1rem',
                                  borderBottom: i < matchingPersonalContacts.length - 1 ? '1px solid var(--border-subtle)' : 'none',
                                  gap: '1rem',
                                  cursor: 'pointer',
                                  WebkitTapHighlightColor: 'transparent',
                                }}
                                className="hover:bg-white/5 active:bg-white/10"
                              >
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                  <div
                                    style={{
                                      width: 34,
                                      height: 34,
                                      borderRadius: '10px',
                                      background: 'var(--bg-overlay)',
                                      border: '1px solid var(--border-default)',
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      fontSize: '0.8125rem',
                                      fontWeight: 700,
                                      color: 'var(--text-secondary)',
                                      flexShrink: 0,
                                    }}
                                  >
                                    {(conn.contact_name ?? '?').charAt(0).toUpperCase()}
                                  </div>
                                  <div>
                                    <p style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--text-primary)' }}>{conn.contact_name}</p>
                                    <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{conn.contact_phone}</p>
                                  </div>
                                </div>
                                <span style={{ fontSize: '0.6875rem', fontWeight: 600, padding: '2px 7px', background: 'var(--bg-overlay)', border: '1px solid var(--border-default)', borderRadius: '6px', color: 'var(--text-muted)' }}>
                                  Open Ledger →
                                </span>
                              </div>
                            );
                          })}
                        </>
                      )}

                      {/* No results found at all */}
                      {results.length === 0 && matchingPersonalContacts.length === 0 && !searching && (
                        <div style={{ padding: '1.5rem', textAlign: 'center' }}>
                          <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)' }}>No platform users or personal contacts found for &ldquo;{query}&rdquo;</p>
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="personal"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
          >
            {/* Add Personal Contact Form */}
            <div className="card" style={{ padding: '1.25rem', marginBottom: '1.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
                <p style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--text-secondary)', margin: 0, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Personal Use Contact
                </p>
                <span style={{ fontSize: '0.6875rem', fontWeight: 600, color: '#3897f0', background: 'rgba(56, 151, 240, 0.1)', border: '1px solid rgba(56, 151, 240, 0.2)', padding: '2px 8px', borderRadius: '9999px' }}>
                  Private Ledger
                </span>
              </div>

              <AnimatePresence mode="wait">
                {/* ── State: error ── */}
                {contactFormState.kind === 'error' && (
                  <motion.div key="error" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }}>
                    <div style={{ padding: '1rem', borderRadius: '10px', border: '1px solid var(--danger-border)', background: 'var(--danger-muted)', marginBottom: '1rem' }}>
                      <div style={{ display: 'flex', gap: '0.625rem', alignItems: 'flex-start', marginBottom: '0.75rem' }}>
                        <AlertCircle size={16} color="var(--danger)" style={{ marginTop: '2px', flexShrink: 0 }} />
                        <div>
                          <p style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--danger)', marginBottom: '2px' }}>Error</p>
                          <p style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>{contactFormState.message}</p>
                        </div>
                      </div>
                      <button onClick={resetContactForm} className="btn" style={{ justifyContent: 'center', background: 'transparent', border: '1px solid var(--border-default)', color: 'var(--text-secondary)', width: '100%' }}>
                        <X size={13} /> Try Again
                      </button>
                    </div>
                  </motion.div>
                )}

                {/* ── State: platform user found ── */}
                {contactFormState.kind === 'platform_user_found' && (
                  <motion.div key="platform_user_found" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }}>
                    <div style={{ padding: '1rem', borderRadius: '10px', border: '1px solid var(--success-border)', background: 'var(--success-muted)', marginBottom: '1rem' }}>
                      <div style={{ display: 'flex', gap: '0.625rem', alignItems: 'flex-start', marginBottom: '0.75rem' }}>
                        <AlertCircle size={16} color="var(--success)" style={{ marginTop: '2px', flexShrink: 0 }} />
                        <div>
                          <p style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--success)', marginBottom: '2px' }}>
                            Platform user found
                          </p>
                          <p style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                            This mobile number belongs to <strong style={{ color: 'var(--text-primary)' }}>{contactFormState.user.name}</strong>, an existing platform user. Choose how to proceed:
                          </p>
                        </div>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                        {contactFormState.existingConnectionId ? (
                          <button
                            type="button"
                            onClick={() =>
                              openLedger(contactFormState.existingConnectionId!, {
                                id: contactFormState.user.id,
                                name: contactFormState.user.name,
                                username: 'user',
                                isPersonal: false,
                              })
                            }
                            className="btn btn-success"
                            style={{ justifyContent: 'center', gap: '0.5rem', cursor: 'pointer' }}
                          >
                            <ExternalLink size={14} /> View Existing Connection
                          </button>
                        ) : (
                          <button
                            onClick={() => handleSendRequestToFound(contactFormState.user.id)}
                            disabled={sendingRequest}
                            className="btn btn-success"
                            style={{ justifyContent: 'center', gap: '0.5rem' }}
                          >
                            {sendingRequest ? (
                              <span style={{ width: 13, height: 13, borderRadius: '50%', border: '2px solid rgba(255,255,255,0.3)', borderTopColor: 'white', display: 'inline-block', animation: 'spin 0.7s linear infinite' }} />
                            ) : (
                              <UserPlus size={14} />
                            )}
                            Send Connection Request
                          </button>
                        )}
                        <button
                          onClick={resetContactForm}
                          className="btn"
                          style={{ justifyContent: 'center', background: 'transparent', border: '1px solid var(--border-default)', color: 'var(--text-secondary)' }}
                        >
                          <X size={13} /> Cancel
                        </button>
                      </div>
                    </div>
                  </motion.div>
                )}

                {/* ── State: duplicate contact ── */}
                {contactFormState.kind === 'duplicate_contact' && (
                  <motion.div key="duplicate_contact" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }}>
                    <div style={{ padding: '1rem', borderRadius: '10px', border: '1px solid var(--warning-border)', background: 'var(--warning-muted)', marginBottom: '1rem' }}>
                      <div style={{ display: 'flex', gap: '0.625rem', alignItems: 'flex-start', marginBottom: '0.75rem' }}>
                        <AlertCircle size={16} color="var(--warning)" style={{ marginTop: '2px', flexShrink: 0 }} />
                        <div>
                          <p style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--warning)', marginBottom: '2px' }}>
                            Contact already exists
                          </p>
                          <p style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                            You already have a personal contact with this number as <strong style={{ color: 'var(--text-primary)' }}>&ldquo;{contactFormState.currentName}&rdquo;</strong>.
                          </p>
                        </div>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                        <button
                          type="button"
                          onClick={() =>
                            openLedger(contactFormState.connectionId, {
                              id: 'offline',
                              name: contactFormState.currentName,
                              username: contactPhone || 'Offline',
                              isPersonal: true,
                            })
                          }
                          className="btn btn-primary"
                          style={{ justifyContent: 'center', gap: '0.5rem', cursor: 'pointer' }}
                        >
                          <ExternalLink size={14} /> Open Ledger
                        </button>
                        <button
                          onClick={() => handleEditContact(contactFormState.connectionId, contactFormState.currentName)}
                          className="btn"
                          style={{ justifyContent: 'center', gap: '0.5rem', background: 'transparent', border: '1px solid var(--border-default)', color: 'var(--text-secondary)' }}
                        >
                          <Edit2 size={13} /> Edit Contact Name
                        </button>
                        <button
                          onClick={resetContactForm}
                          className="btn"
                          style={{ justifyContent: 'center', background: 'transparent', border: '1px solid var(--border-subtle)', color: 'var(--text-muted)' }}
                        >
                          <X size={13} /> Cancel
                        </button>
                      </div>
                    </div>
                  </motion.div>
                )}

                {/* ── State: editing name ── */}
                {contactFormState.kind === 'editing_name' && (
                  <motion.div key="editing_name" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }}>
                    <div style={{ display: 'grid', gap: '0.75rem' }}>
                      <div>
                        <label className="text-label" style={{ display: 'block', marginBottom: '0.5rem' }}>New Contact Name</label>
                        <input
                          type="text"
                          className="input"
                          value={editName}
                          onChange={e => setEditName(e.target.value)}
                          placeholder="Enter a new name"
                          autoFocus
                        />
                      </div>
                      <div style={{ display: 'flex', gap: '0.5rem' }}>
                        <button
                          onClick={() => handleSaveEditName(contactFormState.connectionId)}
                          disabled={savingEdit || !editName.trim()}
                          className="btn btn-primary"
                          style={{ flex: 1, justifyContent: 'center', gap: '0.5rem' }}
                        >
                          {savingEdit ? 'Saving...' : <><Check size={13} /> Save Name</>}
                        </button>
                        <button
                          onClick={resetContactForm}
                          className="btn"
                          style={{ justifyContent: 'center', background: 'transparent', border: '1px solid var(--border-default)', color: 'var(--text-secondary)' }}
                        >
                          <X size={13} />
                        </button>
                      </div>
                    </div>
                  </motion.div>
                )}

                {/* ── State: success ── */}
                {contactFormState.kind === 'success' && (
                  <motion.div key="success" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }}>
                    <div style={{ padding: '1rem', borderRadius: '10px', border: '1px solid var(--success-border)', background: 'var(--success-muted)', marginBottom: '1rem', display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
                      <Check size={16} color="var(--success)" style={{ flexShrink: 0 }} />
                      <p style={{ fontSize: '0.875rem', color: 'var(--success)', fontWeight: 500 }}>{contactFormState.message}</p>
                    </div>
                    <button
                      onClick={resetContactForm}
                      className="btn btn-primary"
                      style={{ width: '100%', justifyContent: 'center' }}
                    >
                      Add Another Contact
                    </button>
                  </motion.div>
                )}

                {/* ── State: idle (default form) ── */}
                {contactFormState.kind === 'idle' && (
                  <motion.form key="idle" onSubmit={handleAddContact} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                    <div style={{ display: 'grid', gap: '1rem', marginBottom: '1rem' }}>
                      <div>
                        <label className="text-label" style={{ display: 'block', marginBottom: '0.5rem' }}>Contact Name</label>
                        <input
                          type="text"
                          required
                          className="input"
                          placeholder="e.g. Local Shopkeeper, Driver, Vendor"
                          value={contactName}
                          onChange={e => setContactName(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="text-label" style={{ display: 'block', marginBottom: '0.5rem' }}>Mobile Number</label>
                        <div style={{ position: 'relative' }}>
                          <Phone size={15} color="var(--text-muted)" style={{ position: 'absolute', left: '0.875rem', top: '50%', transform: 'translateY(-50%)' }} />
                          <input
                            type="tel"
                            required
                            className="input"
                            placeholder="e.g. 9876543210"
                            value={contactPhone}
                            onChange={e => setContactPhone(e.target.value)}
                            style={{ paddingLeft: '2.5rem' }}
                          />
                        </div>
                        <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.375rem' }}>
                          Personal use contacts are stored privately in your ledger for offline transactions and balance tracking.
                        </p>
                      </div>
                    </div>
                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={addingContact || !contactName || !contactPhone}
                      style={{ width: '100%', justifyContent: 'center' }}
                    >
                      {addingContact ? 'Checking...' : 'Create Personal Contact'}
                    </button>
                  </motion.form>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Active Connections ── */}
      <div>
        <h2
          style={{
            fontSize: '0.9375rem',
            fontWeight: 600,
            color: 'var(--text-primary)',
            marginBottom: '0.75rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <Link2 size={16} color="var(--accent-primary)" />
          All Connections
          <span
            style={{
              background: 'rgba(56,151,240,0.12)',
              color: 'var(--accent-primary)',
              border: '1px solid rgba(56,151,240,0.25)',
              borderRadius: '9999px',
              fontSize: '0.6875rem',
              fontWeight: 700,
              padding: '2px 7px',
            }}
          >
            {items.length}
          </span>
        </h2>

        {items.length === 0 ? (
          <div
            className="card"
            style={{ padding: '3rem', textAlign: 'center', border: '1px dashed var(--border-default)', background: 'transparent' }}
          >
            <Users size={40} color="var(--text-muted)" style={{ margin: '0 auto 1rem' }} />
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9375rem', fontWeight: 500 }}>
              No connections yet
            </p>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.8125rem', marginTop: '0.375rem' }}>
              Search for platform users or add a personal contact to get started
            </p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {items.map((conn, i) => {
              const isPersonal = !conn.user_b;
              const peerName = isPersonal
                ? (conn.contact_name || 'Contact')
                : (conn.user_a?.id === currentUserId ? (conn.user_b?.name || 'Platform User') : (conn.user_a?.name || 'Platform User'));
              const peerSub = isPersonal
                ? conn.contact_phone || ''
                : (conn.user_a?.id === currentUserId ? `@${conn.user_b?.username || ''}` : `@${conn.user_a?.username || ''}`);
              const peerAvatar = isPersonal
                ? null
                : (conn.user_a?.id === currentUserId ? conn.user_b?.avatar_url : conn.user_a?.avatar_url);
              const [g1, g2] = GRADIENT_PAIRS[i % GRADIENT_PAIRS.length];

              const peer = isPersonal
                ? { id: 'offline', name: peerName, username: peerSub, isPersonal: true }
                : (conn.user_a?.id === currentUserId ? conn.user_b : conn.user_a);

              return (
                <motion.div
                  key={conn.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.04 }}
                >
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => openLedger(conn.id, peer)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        openLedger(conn.id, peer);
                      }
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '0.75rem 0.25rem',
                      gap: '1rem',
                      borderBottom: i === items.length - 1 ? 'none' : '1px solid rgba(255, 255, 255, 0.08)',
                      transition: 'background 0.15s ease',
                      borderRadius: '8px',
                      cursor: 'pointer',
                      WebkitTapHighlightColor: 'transparent',
                    }}
                    className="hover:bg-white/5 active:bg-white/10"
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.875rem', minWidth: 0 }}>
                      {/* Avatar - perfectly round profile icon */}
                      <div
                        style={{
                          width: 48,
                          height: 48,
                          borderRadius: '50%',
                          background: isPersonal ? '#202c33' : `linear-gradient(135deg, ${g1}, ${g2})`,
                          border: isPersonal ? '1px solid var(--border-default)' : 'none',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '0.9375rem',
                          fontWeight: 700,
                          color: isPersonal ? 'var(--text-secondary)' : 'white',
                          flexShrink: 0,
                          overflow: 'hidden',
                          boxShadow: '0 2px 6px rgba(0, 0, 0, 0.3)',
                        }}
                      >
                        {peerAvatar ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={peerAvatar}
                            alt={peerName}
                            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', borderRadius: '50%' }}
                          />
                        ) : (
                          peerName.charAt(0).toUpperCase()
                        )}
                      </div>

                      <div style={{ minWidth: 0 }}>
                        <p
                          style={{
                            fontSize: '0.98rem',
                            fontWeight: 600,
                            color: '#f1f5f9',
                            marginBottom: '3px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.5rem',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {peerName}
                          {/* Type badge */}
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '3px',
                              fontSize: '0.625rem',
                              fontWeight: 700,
                              padding: '2px 6px',
                              borderRadius: '5px',
                              background: isPersonal ? 'var(--bg-elevated)' : 'rgba(16, 185, 129, 0.12)',
                              border: isPersonal ? '1px solid var(--border-subtle)' : '1px solid rgba(16, 185, 129, 0.25)',
                              color: isPersonal ? 'var(--text-muted)' : '#10b981',
                              flexShrink: 0,
                            }}
                          >
                            <span
                              style={{
                                width: 5,
                                height: 5,
                                borderRadius: '50%',
                                background: isPersonal ? 'var(--text-muted)' : '#10b981',
                                display: 'inline-block',
                              }}
                            />
                            {isPersonal ? 'Personal' : 'Platform'}
                          </span>
                        </p>
                        <p style={{ fontSize: '0.8125rem', color: '#8696a0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {peerSub}
                          {' · '}
                          {formatDate(conn.created_at)}
                        </p>
                      </div>
                    </div>

                    <span className="badge badge-accepted" style={{ flexShrink: 0 }}>View →</span>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>

      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
      `}</style>

      {/* Native In-App Bottom Sheet Popup for Ledger View with Finger Swipe Down to Dismiss and CTA Header dragging */}
      <ConnectionLedgerModal
        activeLedger={activeLedger}
        currentUserId={currentUserId}
        onClose={closeLedger}
        onRefresh={reloadActiveLedger}
        onDeleteSuccess={handleDeleteSuccess}
        onPendingTxnDeleted={handlePendingTxnDeletedInModal}
      />
    </div>
  );
}
