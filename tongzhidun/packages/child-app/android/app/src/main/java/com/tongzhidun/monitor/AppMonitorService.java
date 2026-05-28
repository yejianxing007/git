package com.tongzhidun.monitor;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.AccessibilityServiceInfo;
import android.app.usage.UsageStatsManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.view.accessibility.AccessibilityEvent;

/**
 * 无障碍服务 — 毫秒级应用切换监听
 *
 * 相比 UsageStats 轮询（500ms延迟），AccessibilityService
 * 可以在窗口切换时立即收到 TYPE_WINDOW_STATE_CHANGED 事件，
 * 实现 <100ms 级别的应用打开检测。
 *
 * 需要用户在 设置→无障碍 中手动开启。
 */
public class AppMonitorService extends AccessibilityService {

    private String lastPackageName = "";
    private long lastSwitchTime = 0;

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        if (event.getEventType() != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) {
            return;
        }

        ComponentName componentName = null;
        try {
            // Android 4.3+
            if (event.getPackageName() != null) {
                String pkg = event.getPackageName().toString();
                if (!pkg.equals(lastPackageName)) {
                    long now = System.currentTimeMillis();
                    // 通知 RN 层应用切换
                    if (lastSwitchTime > 0) {
                        long duration = now - lastSwitchTime;
                        // TODO: 通过 EventEmitter 或 WebSocket 发送应用切换事件
                    }
                    lastPackageName = pkg;
                    lastSwitchTime = now;
                }
            }
        } catch (Exception e) {
            // 忽略解析失败
        }
    }

    @Override
    public void onInterrupt() {
        // 服务中断
    }

    @Override
    protected void onServiceConnected() {
        super.onServiceConnected();
        AccessibilityServiceInfo info = new AccessibilityServiceInfo();
        info.eventTypes = AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED;
        info.feedbackType = AccessibilityServiceInfo.FEEDBACK_GENERIC;
        info.notificationTimeout = 100; // 100ms 超时
        info.flags = AccessibilityServiceInfo.FLAG_REPORT_VIEW_IDS |
                     AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS;
        setServiceInfo(info);
    }

    /** 检查无障碍服务是否开启 */
    public static boolean isServiceEnabled(Context context) {
        String serviceName = context.getPackageName() + "/" +
            AppMonitorService.class.getCanonicalName();
        try {
            // 通过 Settings.Secure 检查
            String enabledServices = android.provider.Settings.Secure.getString(
                context.getContentResolver(),
                android.provider.Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
            return enabledServices != null && enabledServices.contains(serviceName);
        } catch (Exception e) {
            return false;
        }
    }
}
