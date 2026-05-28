package com.tongzhidun.background;

import android.app.Notification;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.os.Build;
import android.os.IBinder;

import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;

/**
 * Android 前台常驻服务
 *
 * 防止系统在内存不足时杀死后台监控进程。
 * 前台服务需在通知栏显示一条持续通知，告知用户服务正在运行。
 */
public class TongZhiDunForegroundService extends Service {

    private static final String CHANNEL_ID = "tongzhidun_foreground";
    private static final int NOTIFICATION_ID = 1001;

    @Override
    public void onCreate() {
        super.onCreate();

        Intent notificationIntent = getPackageManager()
            .getLaunchIntentForPackage(getPackageName());

        PendingIntent pendingIntent = PendingIntent.getActivity(
            this, 0, notificationIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Notification notification = new NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("童之盾 守护中")
            .setContentText("正在监控应用使用情况")
            .setSmallIcon(android.R.drawable.ic_lock_lock)
            .setContentIntent(pendingIntent)
            .setOngoing(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build();

        startForeground(NOTIFICATION_ID, notification);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        // 如果服务被系统杀死，自动重启
        return START_STICKY;
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        // 当用户从最近任务中划掉时，立即重启
        Intent restartIntent = new Intent(getApplicationContext(), this.getClass());
        PendingIntent pendingIntent = PendingIntent.getService(
            getApplicationContext(), 0, restartIntent, 0);
        // 使用 AlarmManager 在1秒后重启
        // (需要实际引入 AlarmManager 实现)
        super.onTaskRemoved(rootIntent);
    }
}
