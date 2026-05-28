import { NativeModules, Platform } from 'react-native';

const { TongZhiDunBackground } = NativeModules;

/**
 * 原生模块接口定义 — 孩子端核心能力
 *
 * 这些方法由 Android (Java/Kotlin) 和 iOS (Swift/ObjC) 原生层实现，
 * React Native 通过 NativeModules 桥接调用。
 */
export interface ITongZhiDunNative {
  // ==================== 前台服务 (Android) / Background Task (iOS) ====================

  /** 启动前台常驻服务（Notification Bar 可见通知） */
  startForegroundService(): Promise<void>;

  /** 停止前台服务 */
  stopForegroundService(): Promise<void>;

  /** 启动后台任务（iOS 有限后台时间） */
  startBackgroundTask(): Promise<void>;

  /** 停止后台任务 */
  stopBackgroundTask(): Promise<void>;

  // ==================== 应用监控 ====================

  /** 启动应用使用监控（UsageStats + AccessibilityService） */
  startAppMonitor(): Promise<void>;

  /** 获取当前前台应用包名和应用名 */
  getCurrentForegroundApp(): Promise<{
    packageName: string;
    appName: string;
    isForeground: boolean;
    lastUsedTimestamp: number;
  }>;

  // ==================== 应用管控 ====================

  /** 应用家长规则（更新禁止/允许列表） */
  applyRule(ruleJson: string): Promise<void>;

  /** 显示覆盖层阻止使用 */
  showOverlay(message: string): Promise<void>;

  /** 隐藏覆盖层 */
  hideOverlay(): Promise<void>;

  /** 锁定屏幕（紧急情况） */
  lockScreen(): Promise<void>;

  // ==================== 防卸载 & 图标隐藏 ====================

  /** 隐藏应用图标（从 Launcher 移除） */
  hideAppIcon(): Promise<void>;

  /** 恢复应用图标 */
  restoreAppIcon(): Promise<void>;

  /** 注册卸载监听（Android: 监听 PackageManager 广播） */
  registerUninstallListener(): Promise<void>;

  // ==================== 定位 ====================

  /** 请求单次定位 */
  requestLocation(): Promise<{
    latitude: number;
    longitude: number;
    accuracy: number;
    timestamp: number;
  }>;

  /** 开始持续定位（每30秒） */
  startContinuousLocation(): Promise<void>;

  /** 停止持续定位 */
  stopContinuousLocation(): Promise<void>;

  // ==================== 设备管理 ====================

  /** 获取设备管理员权限状态 */
  isDeviceAdminActive(): Promise<boolean>;

  /** 请求设备管理员权限 */
  requestDeviceAdmin(): Promise<void>;

  /** 获取 UsageStats 权限状态 */
  hasUsageStatsPermission(): Promise<boolean>;

  /** 请求 UsageStats 权限 */
  requestUsageStatsPermission(): Promise<void>;

  /** 获取悬浮窗权限状态 */
  canDrawOverlays(): Promise<boolean>;

  /** 请求悬浮窗权限 */
  requestOverlayPermission(): Promise<void>;
}

export const Native = TongZhiDunBackground as ITongZhiDunNative;
