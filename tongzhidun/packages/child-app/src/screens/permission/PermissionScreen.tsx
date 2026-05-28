import React, { useCallback, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Alert, ActivityIndicator } from 'react-native';
import { Native } from '../../nativeModules';
import { useServiceStore } from '../../store';
import { BackgroundService } from '../../services/BackgroundService';
import EncryptedStorage from 'react-native-encrypted-storage';
import { registerChildDevice } from '../../api/device';
import { startGuardianServices } from '../../services/bootstrap';
import { STORAGE_KEYS } from '../../constants/storage';

/**
 * 首次安装权限引导页
 * — 孩子端需要授予多项系统权限才能正常工作
 *
 * Android 必需权限：
 *  1. UsageStats — 读取应用使用情况
 *  2. 悬浮窗 — 显示拦截覆盖层
 *  3. 设备管理器 — 防卸载保护
 *  4. 通知权限 — 前台服务通知
 *  5. 后台定位 — 地理位置上报
 */
const permissions = [
  {
    key: 'usageStats',
    title: '使用情况访问权限',
    desc: '用于监控应用打开/关闭（家长只能看到应用使用情况）',
    request: () => Native.requestUsageStatsPermission(),
  },
  {
    key: 'overlay',
    title: '悬浮窗权限',
    desc: '用于在执行应用限制时显示提示',
    request: () => Native.requestOverlayPermission(),
  },
  {
    key: 'deviceAdmin',
    title: '设备管理器',
    desc: '防止应用被恶意卸载（需要您授权）',
    request: () => Native.requestDeviceAdmin(),
  },
  {
    key: 'foreground',
    title: '启动守护服务',
    desc: '保持后台监控持续运行',
    request: () => BackgroundService.start(),
  },
];

export function PermissionScreen({ navigation }: { navigation: any }) {
  const setBackgroundService = useServiceStore((s) => s.setBackgroundService);
  const setAppMonitor = useServiceStore((s) => s.setAppMonitor);
  const setLocationTracking = useServiceStore((s) => s.setLocationTracking);
  const [loading, setLoading] = useState(false);

  const grantAll = useCallback(async () => {
    setLoading(true);
    try {
      for (const perm of permissions) {
        try {
          await perm.request();
        } catch {
          // 用户拒绝某项权限 — 继续下一步
        }
      }
      setBackgroundService(true);

      await registerChildDevice();
      await EncryptedStorage.setItem(STORAGE_KEYS.DEVICE_SETUP_COMPLETE, '1');
      await startGuardianServices();
      setAppMonitor(true);
      setLocationTracking(true);

      navigation.replace('Home');
    } catch (err: any) {
      const msg =
        err.response?.data?.message ||
        err.message ||
        '请确认家长已在家长端绑定您的手机号';
      Alert.alert('初始化失败', msg);
    } finally {
      setLoading(false);
    }
  }, [navigation]);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>权限设置</Text>
      <Text style={styles.subtitle}>需要授予以下权限才能正常使用守护功能</Text>

      {permissions.map((perm) => (
        <View key={perm.key} style={styles.card}>
          <Text style={styles.permTitle}>{perm.title}</Text>
          <Text style={styles.permDesc}>{perm.desc}</Text>
        </View>
      ))}

      <TouchableOpacity
        style={[styles.button, loading && styles.buttonDisabled]}
        onPress={grantAll}
        disabled={loading}
      >
        {loading ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.buttonText}>一键授权并启动</Text>
        )}
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20, backgroundColor: '#fff' },
  title: { fontSize: 24, fontWeight: 'bold', marginBottom: 8, textAlign: 'center' },
  subtitle: { fontSize: 14, color: '#666', marginBottom: 24, textAlign: 'center' },
  card: {
    padding: 16,
    backgroundColor: '#f8f9fa',
    borderRadius: 10,
    marginBottom: 12,
    borderLeftWidth: 4,
    borderLeftColor: '#4CAF50',
  },
  permTitle: { fontSize: 16, fontWeight: '600', marginBottom: 4 },
  permDesc: { fontSize: 13, color: '#666' },
  button: {
    marginTop: 24,
    backgroundColor: '#4CAF50',
    padding: 16,
    borderRadius: 10,
    alignItems: 'center',
  },
  buttonText: { color: '#fff', fontSize: 18, fontWeight: '600' },
  buttonDisabled: { opacity: 0.7 },
});
