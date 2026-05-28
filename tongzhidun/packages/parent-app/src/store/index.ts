import { create } from 'zustand';

interface AuthState {
  token: string | null;
  userId: string | null;
  isLoggedIn: boolean;
  login: (token: string, userId: string) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  token: null,
  userId: null,
  isLoggedIn: false,
  login: (token, userId) => set({ token, userId, isLoggedIn: true }),
  logout: () => set({ token: null, userId: null, isLoggedIn: false }),
}));

interface WSState {
  isConnected: boolean;
  setConnected: (v: boolean) => void;
}

export const useWSStore = create<WSState>((set) => ({
  isConnected: false,
  setConnected: (v) => set({ isConnected: v }),
}));

export { useMonitorStore } from './monitorStore';
export type { AppUsageItem } from './monitorStore';
