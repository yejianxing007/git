import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  AppState,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useAuthStore, useServiceStore, useRuleStore } from '../../store';
import { BackgroundService } from '../../services/BackgroundService';
import { locationService } from '../../services/LocationService';
import { appMonitorService } from '../../services/AppMonitorService';
import { wsService } from '../../services/WebSocketService';
import { Native } from '../../nativeModules';
import EncryptedStorage from 'react-native-encrypted-storage';

function StatusDot({ active }: { active: boolean }) {
  return (
    <View style={[dotStyles.dot, { backgroundColor: active ? '#4caf50' : '#bdbdbd' }]}>
      {active && <View style={dotStyles.pulse} />}
    </View>
  );
}

const dotStyles = StyleSheet.create({
  dot: { width: 12, height: 12, borderRadius: 6, justifyContent: 'center', alignItems: 'center' },
  pulse: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#fff' },
});

export function SettingsScreen() {
  const {
    isBackgroundServiceRunning,
    isAppMonitorRunning,
    isLocationTracking,
    setBackgroundService,
    setAppMonitor,
    setLocationTracking,
  } = useServiceStore();

  const rules = useRuleStore((s) => s.rules);
  const logout = useAuthStore((s) => s.logout);

  const [wsConnected, setWsConnected] = useState(false);

  useEffect(() => {
    // Poll WS state
    const timer = setInterval(() => {
      setWsConnected((wsService as any).ws?.readyState === WebSocket.OPEN);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const handleToggleService = useCallback(async (v: boolean) => {
    try {
      if (v) {
        await BackgroundService.start();
        setBackgroundService(true);
      } else {
        Alert.alert('停止守护', '停止后家长将无法监控此设备，确定继续？', [
          { text: '取消', style: 'cancel' },
          {
            text: '停止', style: 'destructive',
            onPress: async () => {
              await BackgroundService.stop();
              setBackgroundService(false);
            },
          },
        ]);
      }
    } catch (e) {
      Alert.alert('操作失败', '请确保已授予必要权限');
    }
  }, []);

  const handleToggleLocation = useCallback(async (v: boolean) => {
    if (v) {
      locationService.start();
    } else {
      locationService.stop();
    }
    setLocationTracking(v);
  }, []);

  const handleToggleAppMonitor = useCallback(async (v: boolean) => {
    if (v) {
      appMonitorService.start();
    } else {
      appMonitorService.stop();
    }
    setAppMonitor(v);
  }, []);

  const handleHideIcon = useCallback(async () => {
    try {
      await Native.hideAppIcon();
      Alert.alert('已隐藏', '应用图标已从桌面移除，可通过拨号盘 *#*#童之盾#*#* 恢复');
    } catch {
      Alert.alert('失败', '隐藏图标需要设备管理器权限');
    }
  }, []);

  const handleLogout = () => {
    Alert.alert('退出登录', '退出后将停止所有守护功能，家长将收到告警', [
      { text: '取消', style: 'cancel' },
      {
        text: '退出', style: 'destructive',
        onPress: async () => {
          await BackgroundService.stop();
          locationService.stop();
          appMonitorService.stop();
          wsService.disconnect();
          await EncryptedStorage.removeItem('auth_token');
          await EncryptedStorage.removeItem('user_id');
          logout();
        },
      },
    ]);
  };

  const enabledRules = rules.filter((r) => r.isEnabled).length;

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.title}>童之盾</Text>
        <Text style={styles.subtitle}>守护服务运行中</Text>
      </View>

      {/* Status Overview */}
      <View style={styles.statusGrid}>
        <View style={[styles.statusCard, { backgroundColor: isBackgroundServiceRunning ? '#e8f5e9' : '#fbe9e7' }]}>
          <StatusDot active={isBackgroundServiceRunning} />
          <Text style={styles.statusLabel}>守护服务</Text>
          <Text style={[styles.statusValue, { color: isBackgroundServiceRunning ? '#2e7d32' : '#c62828' }]}>
            {isBackgroundServiceRunning ? '运行中' : '已停止'}
          </Text>
        </View>
        <View style={[styles.statusCard, { backgroundColor: wsConnected ? '#e8f5e9' : '#fff3e0' }]}>
          <StatusDot active={wsConnected} />
          <Text style={styles.statusLabel}>服务连接</Text>
          <Text style={[styles.statusValue, { color: wsConnected ? '#2e7d32' : '#e65100' }]}>
            {wsConnected ? '已连接' : '未连接'}
          </Text>
        </View>
        <View style={[styles.statusCard, { backgroundColor: '#e3f2fd' }]}>
          <Text style={styles.statusNumber}>{enabledRules}</Text>
          <Text style={styles.statusLabel}>生效规则</Text>
        </View>
        <View style={[styles.statusCard, { backgroundColor: '#f3e5f5' }]}>
          <Text style={styles.statusNumber}>{isLocationTracking ? 'ON' : 'OFF'}</Text>
          <Text style={styles.statusLabel}>位置上报</Text>
        </View>
      </View>

      {/* Service Controls */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>服务控制</Text>
        <View style={styles.card}>
          <View style={styles.row}>
            <View style={styles.rowLeft}>
              <Text style={styles.rowLabel}>应用监控</Text>
              <Text style={styles.rowDesc}>实时上报前台应用使用情况</Text>
            </View>
            <Switch
              value={isAppMonitorRunning}
              onValueChange={handleToggleAppMonitor}
              trackColor={{ false: '#ddd', true: '#4CAF50' }}
            />
          </View>
          <View style={styles.sep} />
          <View style={styles.row}>
            <View style={styles.rowLeft}>
              <Text style={styles.rowLabel}>位置上报</Text>
              <Text style={styles.rowDesc}>每 5 秒向家长端上报位置</Text>
            </View>
            <Switch
              value={isLocationTracking}
              onValueChange={handleToggleLocation}
              trackColor={{ false: '#ddd', true: '#4CAF50' }}
            />
          </View>
          <View style={styles.sep} />
          <TouchableOpacity style={styles.row} onPress={handleHideIcon}>
            <View style={styles.rowLeft}>
              <Text style={styles.rowLabel}>隐藏应用图标</Text>
              <Text style={styles.rowDesc}>从桌面隐藏，防止被孩子发现</Text>
            </View>
          </TouchableOpacity>
        </View>
      </View>

      {/* Rules Summary */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>家长规则 ({rules.length})</Text>
        {rules.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.emptyText}>暂无规则，等待家长设置</Text>
          </View>
        ) : (
          <View style={styles.card}>
            {rules.slice(0, 5).map((rule) => (
              <View key={rule._id} style={[styles.ruleRow, { opacity: rule.isEnabled ? 1 : 0.5 }]}>
                <View style={[styles.ruleDot, { backgroundColor: rule.isEnabled ? '#4CAF50' : '#bdbdbd' }]} />
                <Text style={styles.ruleName}>{rule.packageName}</Text>
                <Text style={styles.ruleType}>
                  {rule.restrictionType === 'blacklist' ? '黑名单' :
                   rule.restrictionType === 'whitelist' ? '白名单' : '时间限制'}
                </Text>
                {rule.dailyLimitMinutes ? (
                  <Text style={styles.ruleLimit}>{rule.dailyLimitMinutes}分</Text>
                ) : null}
              </View>
            ))}
            {rules.length > 5 && (
              <Text style={styles.moreText}>...还有 {rules.length - 5} 条规则</Text>
            )}
          </View>
        )}
      </View>

      {/* Logout */}
      <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
        <Text style={styles.logoutText}>退出登录</Text>
      </TouchableOpacity>

      <Text style={styles.footer}>
        童之盾孩子端 v1.0.0{'\n'}
        此应用由家长授权安装，用于家庭安全管理
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f5f5f5' },
  header: {
    backgroundColor: '#fff', paddingHorizontal: 20, paddingTop: 56, paddingBottom: 16,
    borderBottomLeftRadius: 20, borderBottomRightRadius: 20,
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.04, shadowRadius: 8, elevation: 3,
  },
  title: { fontSize: 28, fontWeight: 'bold', color: '#212121' },
  subtitle: { fontSize: 13, color: '#4CAF50', marginTop: 2, fontWeight: '500' },

  statusGrid: {
    flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 12, marginTop: 16, gap: 8,
  },
  statusCard: {
    width: '47%', borderRadius: 12, padding: 14,
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.03, shadowRadius: 3, elevation: 1,
  },
  statusLabel: { fontSize: 12, color: '#666', marginTop: 6 },
  statusValue: { fontSize: 18, fontWeight: '700', marginTop: 2 },
  statusNumber: { fontSize: 28, fontWeight: '700', color: '#212121' },

  section: { marginTop: 20, paddingHorizontal: 16 },
  sectionTitle: { fontSize: 13, color: '#999', marginBottom: 8, marginLeft: 4, fontWeight: '500' },
  card: {
    backgroundColor: '#fff', borderRadius: 12, overflow: 'hidden',
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.03, shadowRadius: 3, elevation: 1,
  },
  row: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 16, paddingVertical: 14,
  },
  rowLeft: { flex: 1, marginRight: 12 },
  rowLabel: { fontSize: 15, color: '#333', fontWeight: '500' },
  rowDesc: { fontSize: 11, color: '#999', marginTop: 2 },
  sep: { height: 1, backgroundColor: '#f0f0f0', marginLeft: 16 },
  emptyText: { padding: 20, textAlign: 'center', fontSize: 14, color: '#999' },

  ruleRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 11 },
  ruleDot: { width: 8, height: 8, borderRadius: 4, marginRight: 10 },
  ruleName: { flex: 1, fontSize: 14, color: '#333' },
  ruleType: { fontSize: 11, color: '#888', marginRight: 8 },
  ruleLimit: { fontSize: 13, color: '#4CAF50', fontWeight: '500' },
  moreText: { paddingHorizontal: 16, paddingBottom: 12, fontSize: 12, color: '#999' },

  logoutBtn: {
    marginHorizontal: 16, marginTop: 24,
    backgroundColor: '#fff', borderRadius: 12, padding: 16, alignItems: 'center',
    borderWidth: 1, borderColor: '#f44336',
  },
  logoutText: { color: '#f44336', fontSize: 16, fontWeight: '600' },

  footer: { textAlign: 'center', fontSize: 12, color: '#bbb', marginTop: 20, marginBottom: 32, lineHeight: 20 },
});
