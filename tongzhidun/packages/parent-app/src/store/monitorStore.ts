import { create } from 'zustand';
import { IAppUsageEvent } from '@tongzhidun/shared';

export type AppUsageItem = IAppUsageEvent & {
  childId: string;
  deviceId?: string;
  id: string;
};

interface MonitorState {
  appEvents: AppUsageItem[];
  pushAppUsage: (e: Omit<AppUsageItem, 'id'>) => void;
  clearAppEvents: () => void;
}

const MAX_EVENTS = 100;

export const useMonitorStore = create<MonitorState>((set) => ({
  appEvents: [],
  pushAppUsage: (e) =>
    set((s) => ({
      appEvents: [
        { ...e, id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}` },
        ...s.appEvents,
      ].slice(0, MAX_EVENTS),
    })),
  clearAppEvents: () => set({ appEvents: [] }),
}));
