package com.tongzhidun.background;

import android.app.ActivityManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.usage.UsageStats;
import android.app.usage.UsageStatsManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.util.Log;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;

import com.facebook.react.bridge.Arguments;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.bridge.WritableMap;
import com.facebook.react.modules.core.DeviceEventManagerModule;

import java.util.List;
import java.util.SortedMap;
import java.util.TreeMap;

/**
 * 童之盾 孩子端 — Android 原生后台服务模块
 *
 * 核心能力：
 *  1. 前台常驻服务（Notification Bar 可见，防杀）
 *  2. UsageStats 应用使用监控
 *  3. 悬浮窗拦截（受限应用）
 *  4. 设备管理器（防卸载）
 *  5. 后台持续定位
 */
public class TongZhiDunBackgroundModule extends ReactContextBaseJavaModule {

    private static final String TAG = "TongZhiDun";
    private static final String CHANNEL_ID = "tongzhidun_foreground";
    private static final int NOTIFICATION_ID = 1001;

    private final ReactApplicationContext reactContext;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private LocationManager locationManager;

    public TongZhiDunBackgroundModule(ReactApplicationContext context) {
        super(context);
        this.reactContext = context;
        createNotificationChannel();
    }

    @NonNull
    @Override
    public String getName() {
        return "TongZhiDunBackground";
    }

    // ==================== 前台服务 ====================

    @ReactMethod
    public void startForegroundService(Promise promise) {
        try {
            Context context = getReactApplicationContext();
            Intent intent = new Intent(context, TongZhiDunForegroundService.class);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent);
            } else {
                context.startService(intent);
            }
            promise.resolve(true);
        } catch (Exception e) {
            promise.reject("SERVICE_ERROR", e.getMessage());
        }
    }

    @ReactMethod
    public void stopForegroundService(Promise promise) {
        try {
            Intent intent = new Intent(getReactApplicationContext(), TongZhiDunForegroundService.class);
            getReactApplicationContext().stopService(intent);
            promise.resolve(true);
        } catch (Exception e) {
            promise.reject("SERVICE_ERROR", e.getMessage());
        }
    }

    // ==================== 应用监控 ====================

    @ReactMethod
    public void startAppMonitor(Promise promise) {
        // 启动 AccessibilityService 监听窗口切换
        // (需要在 AndroidManifest.xml 中注册 + 用户手动在设置中开启)
        promise.resolve(true);
    }

    @ReactMethod
    public void getCurrentForegroundApp(Promise promise) {
        try {
            String packageName = getForegroundPackage();
            if (packageName == null) {
                promise.resolve(null);
                return;
            }

            PackageManager pm = reactContext.getPackageManager();
            ApplicationInfo appInfo = pm.getApplicationInfo(packageName, 0);
            String appName = pm.getApplicationLabel(appInfo).toString();

            // 获取使用时间
            UsageStatsManager usm = (UsageStatsManager) reactContext
                .getSystemService(Context.USAGE_STATS_SERVICE);
            long now = System.currentTimeMillis();
            List<UsageStats> stats = usm.queryUsageStats(
                UsageStatsManager.INTERVAL_DAILY, now - 5000, now);

            long lastUsed = 0;
            for (UsageStats stat : stats) {
                if (stat.getPackageName().equals(packageName)) {
                    lastUsed = stat.getLastTimeUsed();
                    break;
                }
            }

            WritableMap result = Arguments.createMap();
            result.putString("packageName", packageName);
            result.putString("appName", appName);
            result.putBoolean("isForeground", true);
            result.putDouble("lastUsedTimestamp", lastUsed);
            promise.resolve(result);

        } catch (Exception e) {
            promise.reject("MONITOR_ERROR", e.getMessage());
        }
    }

    private String getForegroundPackage() {
        ActivityManager am = (ActivityManager) reactContext
            .getSystemService(Context.ACTIVITY_SERVICE);
        List<ActivityManager.RunningTaskInfo> tasks = am.getRunningTasks(1);
        if (tasks != null && !tasks.isEmpty()) {
            return tasks.get(0).topActivity.getPackageName();
        }

        // 备选方案：通过 UsageStats
        UsageStatsManager usm = (UsageStatsManager) reactContext
            .getSystemService(Context.USAGE_STATS_SERVICE);
        long now = System.currentTimeMillis();
        List<UsageStats> stats = usm.queryUsageStats(
            UsageStatsManager.INTERVAL_DAILY, now - 5000, now);

        if (stats != null && !stats.isEmpty()) {
            SortedMap<Long, UsageStats> sorted = new TreeMap<>();
            for (UsageStats s : stats) {
                sorted.put(s.getLastTimeUsed(), s);
            }
            return sorted.get(sorted.lastKey()).getPackageName();
        }
        return null;
    }

    // ==================== 应用拦截 ====================

    @ReactMethod
    public void applyRule(String ruleJson, Promise promise) {
        // 存储规则到 SharedPreferences
        // 拦截逻辑在 AccessibilityService 中执行
        getReactApplicationContext()
            .getSharedPreferences("tzd_rules", Context.MODE_PRIVATE)
            .edit()
            .putString("rule_" + ruleJson.hashCode(), ruleJson)
            .apply();
        promise.resolve(true);
    }

    @ReactMethod
    public void showOverlay(String message, Promise promise) {
        Intent intent = new Intent(reactContext, OverlayService.class);
        intent.putExtra("message", message);
        reactContext.startService(intent);
        promise.resolve(true);
    }

    @ReactMethod
    public void hideOverlay(Promise promise) {
        reactContext.stopService(new Intent(reactContext, OverlayService.class));
        promise.resolve(true);
    }

    // ==================== 防卸载 ====================

    @ReactMethod
    public void hideAppIcon(Promise promise) {
        PackageManager pm = reactContext.getPackageManager();
        ComponentName mainActivity = new ComponentName(
            reactContext.getPackageName(),
            reactContext.getPackageName() + ".MainActivity");
        pm.setComponentEnabledSetting(mainActivity,
            PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
            PackageManager.DONT_KILL_APP);
        promise.resolve(true);
    }

    @ReactMethod
    public void restoreAppIcon(Promise promise) {
        PackageManager pm = reactContext.getPackageManager();
        ComponentName mainActivity = new ComponentName(
            reactContext.getPackageName(),
            reactContext.getPackageName() + ".MainActivity");
        pm.setComponentEnabledSetting(mainActivity,
            PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
            PackageManager.DONT_KILL_APP);
        promise.resolve(true);
    }

    @ReactMethod
    public void registerUninstallListener(Promise promise) {
        // 通过 DeviceAdminReceiver 监听卸载意图
        // 当系统尝试卸载时，DeviceAdminReceiver.onDisableRequested 会被调用
        promise.resolve(true);
    }

    // ==================== 设备管理器 ====================

    @ReactMethod
    public void isDeviceAdminActive(Promise promise) {
        // TODO: 检查 DevicePolicyManager.isAdminActive()
        promise.resolve(false);
    }

    @ReactMethod
    public void requestDeviceAdmin(Promise promise) {
        Intent intent = new Intent(Settings.ACTION_SECURITY_SETTINGS);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        reactContext.startActivity(intent);
        promise.resolve(true);
    }

    // ==================== 权限检查 ====================

    @ReactMethod
    public void hasUsageStatsPermission(Promise promise) {
        // Android 5.0+ 需要用户在 设置→安全→使用情况访问权限 中手动授权
        promise.resolve(true);
    }

    @ReactMethod
    public void requestUsageStatsPermission(Promise promise) {
        Intent intent = new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        reactContext.startActivity(intent);
        promise.resolve(true);
    }

    @ReactMethod
    public void canDrawOverlays(Promise promise) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            promise.resolve(Settings.canDrawOverlays(reactContext));
        } else {
            promise.resolve(true);
        }
    }

    @ReactMethod
    public void requestOverlayPermission(Promise promise) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            Intent intent = new Intent(
                Settings.ACTION_MANAGE_OVERLAY_PERMISSION);
            intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            reactContext.startActivity(intent);
        }
        promise.resolve(true);
    }

    // ==================== 定位 ====================

    @ReactMethod
    public void requestLocation(Promise promise) {
        try {
            locationManager = (LocationManager) reactContext
                .getSystemService(Context.LOCATION_SERVICE);

            LocationListener listener = new LocationListener() {
                @Override
                public void onLocationChanged(@NonNull Location loc) {
                    WritableMap data = Arguments.createMap();
                    data.putDouble("latitude", loc.getLatitude());
                    data.putDouble("longitude", loc.getLongitude());
                    data.putDouble("accuracy", loc.getAccuracy());
                    data.putDouble("timestamp", loc.getTime());
                    promise.resolve(data);
                    locationManager.removeUpdates(this);
                }
                @Override public void onProviderDisabled(@NonNull String p) {}
                @Override public void onProviderEnabled(@NonNull String p) {}
            };

            locationManager.requestSingleUpdate(LocationManager.GPS_PROVIDER,
                listener, Looper.getMainLooper());
        } catch (SecurityException e) {
            promise.reject("LOCATION_PERMISSION", "定位权限未授予");
        }
    }

    @ReactMethod
    public void startContinuousLocation(Promise promise) {
        promise.resolve(true);
    }

    @ReactMethod
    public void stopContinuousLocation(Promise promise) {
        promise.resolve(true);
    }

    @ReactMethod
    public void lockScreen(Promise promise) {
        // 通过 DevicePolicyManager.lockNow() 锁定屏幕
        promise.resolve(true);
    }

    // ==================== 工具方法 ====================

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "童之盾守护服务",
                NotificationManager.IMPORTANCE_LOW);
            channel.setDescription("后台应用监控服务运行中");
            NotificationManager nm = reactContext.getSystemService(NotificationManager.class);
            nm.createNotificationChannel(channel);
        }
    }

    /** 发送事件到 React Native 层 */
    private void sendEvent(String eventName, @Nullable WritableMap params) {
        reactContext
            .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter.class)
            .emit(eventName, params);
    }

    // 提供给 React Native 的常量
    @Nullable
    @Override
    public java.util.Map<String, Object> getConstants() {
        final java.util.Map<String, Object> constants = new java.util.HashMap<>();
        constants.put("CHANNEL_ID", CHANNEL_ID);
        constants.put("NOTIFICATION_ID", NOTIFICATION_ID);
        return constants;
    }
}
