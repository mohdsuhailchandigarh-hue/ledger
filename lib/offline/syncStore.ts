import { create } from 'zustand';
import type { OnlineRequestsBundle, SyncErrorItem, SyncPhase } from './types';

interface SyncStoreState {
  phase: SyncPhase;
  isOnline: boolean;
  pendingOutboxCount: number;
  syncErrors: SyncErrorItem[];
  lastSyncedAt: string | null;
  justSyncedToast: boolean;
  onlineRequests: OnlineRequestsBundle | null;
  offlineGuardFeature: string | null;

  setPhase: (phase: SyncPhase) => void;
  setIsOnline: (isOnline: boolean) => void;
  setPendingOutboxCount: (count: number) => void;
  setSyncErrors: (errors: SyncErrorItem[]) => void;
  setOnlineRequests: (requests: OnlineRequestsBundle | null) => void;
  setSyncedSuccess: (requests: OnlineRequestsBundle, syncedAt: string) => void;
  setOffline: () => void;
  clearJustSyncedToast: () => void;
  openOfflineGuard: (feature?: string) => void;
  closeOfflineGuard: () => void;
}

export const useSyncStore = create<SyncStoreState>((set) => ({
  phase: 'booting',
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  pendingOutboxCount: 0,
  syncErrors: [],
  lastSyncedAt: null,
  justSyncedToast: false,
  onlineRequests: null,
  offlineGuardFeature: null,

  setPhase: (phase) => set({ phase }),
  setIsOnline: (isOnline) => set({ isOnline }),
  setPendingOutboxCount: (pendingOutboxCount) => set({ pendingOutboxCount }),
  setSyncErrors: (syncErrors) => set({ syncErrors }),
  setOnlineRequests: (onlineRequests) => set({ onlineRequests }),

  setSyncedSuccess: (requests, syncedAt) =>
    set({
      phase: 'synced',
      isOnline: true,
      onlineRequests: requests,
      lastSyncedAt: syncedAt,
      justSyncedToast: true,
    }),

  setOffline: () =>
    set({
      phase: 'offline',
      isOnline: false,
      onlineRequests: null,
      justSyncedToast: false,
    }),

  clearJustSyncedToast: () => set({ justSyncedToast: false }),

  openOfflineGuard: (feature) =>
    set({ offlineGuardFeature: feature || 'This action' }),

  closeOfflineGuard: () => set({ offlineGuardFeature: null }),
}));
