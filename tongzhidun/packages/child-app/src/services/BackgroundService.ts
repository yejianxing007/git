import { NativeModules, NativeEventEmitter, Platform, AppState } from 'react-native';

const { TongZhiDunBackground } = NativeModules;
const eventEmitter = new NativeEventEmitter(TongZhiDunBackground);

export interface AppUsageInfo {
  packageName: string;
  appName: string;
  isForeground: boolean;
  lastUsedTimestamp: number;
}

export const BackgroundService = {
  async start(): Promise<void> {
    if (Platform.OS === 'android') {
      await TongZhiDunBackground.startForegroundService();
      await TongZhiDunBackground.startAppMonitor();
    } else {
      // iOS 使用 Background Modes + Significant Location Change
      await TongZhiDunBackground.startBackgroundTask();
    }
  },

  async stop(): Promise<void> {
    if (Platform.OS === 'android') {
      await TongZhiDunBackground.stopForegroundService();
    }
    await TongZhiDunBackground.stopBackgroundTask();
  },

  /** 获取当前前台应用信息 */
  async getCurrentApp(): Promise<AppUsageInfo | null> {
    try {
      return await TongZhiDunBackground.getCurrentForegroundApp();
    } catch {
      return null;
    }
  },

  /** 防卸载：监听卸载事件 */
  onUninstallAttempt(listener: () => void): () => void {
    const subscription = eventEmitter.addListener('onUninstallAttempt', listener);
    return () => subscription.remove();
  },

  /** 监听前后台切换 */
  onAppStateChange(listener: (state: string) => void): () => void {
    const subscription = AppState.addEventListener('change', listener);
    return () => subscription.remove();
  },
};
