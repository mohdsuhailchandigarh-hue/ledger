export type SyncStatus = 'synced' | 'pending_sync' | 'syncing' | 'error';

export type SyncPhase = 'booting' | 'local' | 'syncing' | 'synced' | 'offline' | 'error';

export interface LocalUserProfile {
  id: string;
  username: string;
  name: string;
  phone?: string | null;
  avatar_url?: string | null;
}

export interface LocalUserRef {
  id: string;
  username: string;
  name: string;
  avatar_url?: string | null;
  real_name?: string;
}

export interface LocalConnection {
  id: string;
  user_a_id: string;
  user_b_id?: string | null;
  contact_name?: string | null;
  contact_phone?: string | null;
  deleted_by_a: boolean;
  deleted_by_b: boolean;
  created_at: string;
  user_a: LocalUserRef;
  user_b?: LocalUserRef | null;
  sync_status: SyncStatus;
  sync_error?: string | null;
  local_updated_at: number;
}

export interface LocalTransaction {
  id: string;
  connection_id: string;
  creator_id: string;
  counterparty_id?: string | null;
  amount: number;
  direction: 'give' | 'get';
  note?: string | null;
  status: 'pending' | 'accepted' | 'rejected' | 'canceled';
  transaction_date?: string | null;
  created_at: string;
  updated_at?: string;
  creator: LocalUserRef;
  counterparty?: LocalUserRef | null;
  sync_status: SyncStatus;
  sync_error?: string | null;
  local_deleted?: boolean;
}

export type OutboxOpType =
  | 'CREATE_TXN'
  | 'CANCEL_PENDING_TXN'
  | 'CREATE_PERSONAL_CONTACT'
  | 'UPDATE_CONTACT'
  | 'DELETE_LEDGER';

export interface OutboxItem {
  seq?: number;
  op_id: string;
  type: OutboxOpType;
  entity_id: string;
  payload: Record<string, any>;
  status: 'queued' | 'processing' | 'failed';
  retry_count: number;
  error_message?: string | null;
  created_at: string;
}

export interface OnlineRequestsBundle {
  pendingActions: any[];
  unclaimedConns: any[];
}

export interface SyncErrorItem {
  seq: number;
  op_id: string;
  type: OutboxOpType;
  entity_id: string;
  message: string;
}
