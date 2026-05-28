import { create } from 'zustand';
import { IAppRule } from '@tongzhidun/shared';

// ==================== 认证状态 ====================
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

// ==================== 规则状态 ====================
interface RuleState {
  rules: IAppRule[];
  dailyUsage: Record<string, number>; // packageName → 已用秒数
  addRule: (rule: IAppRule) => void;
  removeRule: (packageName: string) => void;
  setRules: (rules: IAppRule[]) => void;
  incrementUsage: (packageName: string, seconds: number) => void;
}

export const useRuleStore = create<RuleState>((set) => ({
  rules: [],
  dailyUsage: {},
  addRule: (rule) =>
    set((s) => ({
      rules: [...s.rules.filter((r) => r.packageName !== rule.packageName), rule],
    })),
  removeRule: (packageName) =>
    set((s) => ({
      rules: s.rules.filter((r) => r.packageName !== packageName),
    })),
  setRules: (rules) => set({ rules }),
  incrementUsage: (packageName, seconds) =>
    set((s) => ({
      dailyUsage: {
        ...s.dailyUsage,
        [packageName]: (s.dailyUsage[packageName] || 0) + seconds,
      },
    })),
}));

// ==================== 服务状态 ====================
interface ServiceState {
  isBackgroundServiceRunning: boolean;
  isAppMonitorRunning: boolean;
  isLocationTracking: boolean;
  setBackgroundService: (v: boolean) => void;
  setAppMonitor: (v: boolean) => void;
  setLocationTracking: (v: boolean) => void;
}

export const useServiceStore = create<ServiceState>((set) => ({
  isBackgroundServiceRunning: false,
  isAppMonitorRunning: false,
  isLocationTracking: false,
  setBackgroundService: (v) => set({ isBackgroundServiceRunning: v }),
  setAppMonitor: (v) => set({ isAppMonitorRunning: v }),
  setLocationTracking: (v) => set({ isLocationTracking: v }),
}));
