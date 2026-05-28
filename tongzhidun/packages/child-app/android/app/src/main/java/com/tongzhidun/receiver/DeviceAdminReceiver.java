package com.tongzhidun.receiver;

import android.content.Context;
import android.content.Intent;
import android.widget.Toast;

/**
 * 设备管理器接收器 — 防卸载核心
 *
 * 当设备管理器激活后：
 *  1. 用户无法通过常规方式卸载此应用（会提示"请先取消激活设备管理器"）
 *  2. onDisableRequested — 当用户尝试取消激活时触发
 *  3. 配合 AccessibilityService 实现更完善的防卸载保护
 */
public class DeviceAdminReceiver extends android.app.admin.DeviceAdminReceiver {

    @Override
    public void onEnabled(Context context, Intent intent) {
        Toast.makeText(context, "童之盾设备管理器已激活", Toast.LENGTH_SHORT).show();
    }

    @Override
    public void onDisabled(Context context, Intent intent) {
        Toast.makeText(context, "童之盾设备管理器已取消激活", Toast.LENGTH_SHORT).show();
    }

    @Override
    public CharSequence onDisableRequested(Context context, Intent intent) {
        // 当用户尝试取消激活设备管理器时
        // 返回提示文字阻止取消（或提示家长密码）
        return "此操作需要家长授权。请在家长端App中解除绑定后重试。";
    }
}
