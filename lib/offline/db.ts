import Dexie, { type Table } from 'dexie';
import type {
  LocalConnection,
  LocalTransaction,
  LocalUserProfile,
  OutboxItem,
} from './types';

export interface MetaRecord {
  key: string;
  value: any;
}

export class LedgerOfflineDB extends Dexie {
  meta!: Table<MetaRecord, string>;
  connections!: Table<LocalConnection, string>;
  transactions!: Table<LocalTransaction, string>;
  outbox!: Table<OutboxItem, number>;

  constructor(userId: string) {
    super(`shared_ledger_v1_${userId}`);
    this.version(1).stores({
      meta: '&key',
      connections: '&id, user_a_id, user_b_id, contact_phone, sync_status, created_at',
      transactions:
        '&id, connection_id, [connection_id+transaction_date], creator_id, counterparty_id, status, sync_status, created_at',
      outbox: '++seq, &op_id, type, entity_id, status, created_at',
    });
  }
}

const dbInstances = new Map<string, LedgerOfflineDB>();

export function getUserDb(userId: string): LedgerOfflineDB {
  let db = dbInstances.get(userId);
  if (!db) {
    db = new LedgerOfflineDB(userId);
    dbInstances.set(userId, db);
  }
  return db;
}

export async function clearUserDb(userId: string): Promise<void> {
  const db = dbInstances.get(userId);
  if (db) {
    db.close();
    dbInstances.delete(userId);
  }
  if (typeof window !== 'undefined') {
    await Dexie.delete(`shared_ledger_v1_${userId}`);
  }
}

const ACTIVE_USER_KEY = 'sl_offline_user_v1';

export function saveActiveUserSnapshot(user: LocalUserProfile): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(ACTIVE_USER_KEY, JSON.stringify(user));
  } catch {
    // Ignore storage quota errors
  }
}

export function getActiveUserSnapshot(): LocalUserProfile | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(ACTIVE_USER_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as LocalUserProfile;
  } catch {
    return null;
  }
}

export function clearActiveUserSnapshot(): void {
  if (typeof window === 'undefined') return;
  try {
    const active = getActiveUserSnapshot();
    if (active?.id) {
      localStorage.removeItem(`sl_metrics_snap_v1_${active.id}`);
    }
    localStorage.removeItem(ACTIVE_USER_KEY);
  } catch {
    // Ignore
  }
}

export function saveDashboardSnap(userId: string, metrics: any): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(`sl_metrics_snap_v1_${userId}`, JSON.stringify(metrics));
  } catch {
    // Ignore quota errors
  }
}

export function getDashboardSnap(userId: string): any | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(`sl_metrics_snap_v1_${userId}`);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
