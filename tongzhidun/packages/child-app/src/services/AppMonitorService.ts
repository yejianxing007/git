import { BackgroundService, AppUsageInfo } from './BackgroundService';
import { WebSocketService } from './WebSocketService';
import { useRuleStore } from '../store';
import { WSMessageType, IAppUsageEvent } from '@tongzhidun/shared';

/**
 * 应用监控服务 — 每500ms轮询一次前台应用
 * 检测到切换时通过 WebSocket 实时上报
 */
class AppMonitorService {
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastApp: string | null = null;
  private lastAppName = '';
  private appOpenTime: number = 0;

  start() {
    if (this.timer) return;

    // 以 500ms 间隔轮询，确保 <1s 延迟
    this.timer = setInterval(async () => {
      try {
        const info = await BackgroundService.getCurrentApp();
        if (!info?.packageName) return;

        const currentPkg = info.packageName;
        if (currentPkg.startsWith('com.tongzhidun.')) return;

        // 检测应用切换
        if (currentPkg !== this.lastApp) {
          const now = Date.now();

          // 上报上一个应用的关闭事件
          if (this.lastApp) {
            const duration = Math.round((now - this.appOpenTime) / 1000);
            this.reportEvent(this.lastApp, 'closed', duration);
          }

          // 上报新应用的打开事件
          this.lastAppName = info.appName || currentPkg;
          this.reportEvent(currentPkg, 'opened', 0);

          // 检查规则：是否需要拦截
          this.checkRules(currentPkg);

          this.lastApp = currentPkg;
          this.appOpenTime = now;
        }
      } catch {
        // 静默失败，等待下次轮询
      }
    }, 500);
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private reportEvent(packageName: string, eventType: 'opened' | 'closed', duration: number) {
    const { rules } = useRuleStore.getState();
    const isRestricted = rules.some(
      (r) => r.packageName === packageName && r.isEnabled
    );

    WebSocketService.send({
      type: WSMessageType.APP_USAGE_EVENT,
      payload: {
        packageName,
        appName: this.lastAppName || packageName,
        eventType,
        timestamp: new Date(),
        duration,
        isRestricted,
      } as IAppUsageEvent,
    });
  }

  private checkRules(packageName: string) {
    const { rules, dailyUsage } = useRuleStore.getState();

    const rule = rules.find(
      (r) => r.packageName === packageName && r.isEnabled
    );
    if (!rule) return;

    // TODO: 调用原生模块执行应用拦截（显示覆盖层 / 返回桌面）
    // NativeModules.TongZhiDunBackground.showOverlay('该应用已被家长限制');
  }
}

export const appMonitorService = new AppMonitorService();
