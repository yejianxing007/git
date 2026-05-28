import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchChildDevices, IChildDeviceWithStatus } from '../../api/childDevice';
import { bindChild } from '../../api/bindings';
import { useWSStore } from '../../store';

function BatteryIcon({ level }: { level?: number }) {
  const pct = Math.max(0, Math.min(100, level ?? 0));
  const color = pct <= 15 ? '#e53935' : pct <= 30 ? '#ff9800' : '#4caf50';
  return (
    <View style={batteryStyles.outer}>
      <View style={[batteryStyles.fill, { width: `${pct}%`, backgroundColor: color }]} />
      <View style={batteryStyles.cap} />
    </View>
  );
}

const batteryStyles = StyleSheet.create({
  outer: {
    width: 28, height: 14, borderWidth: 1.5, borderColor: '#999',
    borderRadius: 3, overflow: 'hidden', flexDirection: 'row', alignItems: 'center',
  },
  fill: { height: '100%', borderRadius: 1.5 },
  cap: { width: 3, height: 6, backgroundColor: '#999', borderRadius: 1, marginLeft: 2 },
});

function ChildDeviceCard({ device, onPress }: { device: IChildDeviceWithStatus; onPress: () => void }) {
  return (
    <TouchableOpacity style={cardStyles.card} onPress={onPress} activeOpacity={0.7}>
      <View style={cardStyles.header}>
        <View style={cardStyles.nameRow}>
          <View style={[cardStyles.dot, { backgroundColor: device.isOnline ? '#4caf50' : '#bdbdbd' }]} />
          <Text style={cardStyles.name}>{device.deviceName || '未命名设备'}</Text>
        </View>
        <Text style={[cardStyles.badge, { backgroundColor: device.isOnline ? '#e8f5e9' : '#f5f5f5' }]}>
          <Text style={{ color: device.isOnline ? '#2e7d32' : '#9e9e9e' }}>
            {device.isOnline ? '在线' : '离线'}
          </Text>
        </Text>
      </View>

      <View style={cardStyles.infoGrid}>
        <View style={cardStyles.infoItem}>
          <Text style={cardStyles.infoLabel}>平台</Text>
          <Text style={cardStyles.infoValue}>{device.platform === 'android' ? 'Android' : 'iOS'}</Text>
        </View>
        <View style={cardStyles.infoItem}>
          <Text style={cardStyles.infoLabel}>今日使用</Text>
          <Text style={cardStyles.infoValue}>{device.todayUsageMinutes ?? 0} 分钟</Text>
        </View>
        <View style={cardStyles.infoItem}>
          <Text style={cardStyles.infoLabel}>电量</Text>
          <View style={cardStyles.infoValue}>
            <BatteryIcon level={device.batteryLevel} />
          </View>
        </View>
      </View>

      {device.location && (
        <Text style={cardStyles.location} numberOfLines={1}>
          {device.location.address ?? `${device.location.latitude.toFixed(4)}, ${device.location.longitude.toFixed(4)}`}
        </Text>
      )}
    </TouchableOpacity>
  );
}

const cardStyles = StyleSheet.create({
  card: {
    backgroundColor: '#fff', borderRadius: 12, padding: 16, marginHorizontal: 16, marginBottom: 12,
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 6, elevation: 2,
  },
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14,
  },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  name: { fontSize: 17, fontWeight: '600', color: '#212121' },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  infoGrid: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 },
  infoItem: { alignItems: 'center', flex: 1 },
  infoLabel: { fontSize: 11, color: '#999', marginBottom: 4 },
  infoValue: { fontSize: 14, color: '#333', fontWeight: '500' },
  location: { fontSize: 12, color: '#888', marginTop: 2 },
});

function BindChildModal({
  visible,
  onClose,
  onSuccess,
}: {
  visible: boolean;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [phone, setPhone] = useState('');
  const [nickname, setNickname] = useState('');
  const bindMut = useMutation({
    mutationFn: () => bindChild(phone.trim(), nickname.trim()),
    onSuccess: () => {
      Alert.alert('绑定成功', '请让孩子端登录并完成权限设置');
      setPhone('');
      setNickname('');
      onSuccess();
      onClose();
    },
    onError: (err: Error) => Alert.alert('绑定失败', err.message),
  });

  return (
    <Modal visible={visible} animationType="slide" transparent>
      <View style={bindStyles.overlay}>
        <View style={bindStyles.sheet}>
          <Text style={bindStyles.title}>绑定孩子账号</Text>
          <Text style={bindStyles.hint}>输入孩子端注册时使用的手机号</Text>
          <TextInput
            style={bindStyles.input}
            placeholder="孩子手机号（11位）"
            keyboardType="phone-pad"
            value={phone}
            onChangeText={setPhone}
            maxLength={11}
          />
          <TextInput
            style={bindStyles.input}
            placeholder="备注名（如：小明）"
            value={nickname}
            onChangeText={setNickname}
          />
          <TouchableOpacity
            style={bindStyles.primaryBtn}
            onPress={() => bindMut.mutate()}
            disabled={bindMut.isPending || phone.length !== 11 || !nickname.trim()}
          >
            <Text style={bindStyles.primaryText}>
              {bindMut.isPending ? '绑定中...' : '确认绑定'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity style={bindStyles.cancelBtn} onPress={onClose}>
            <Text style={bindStyles.cancelText}>取消</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const bindStyles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20,
    padding: 24, paddingBottom: 36,
  },
  title: { fontSize: 20, fontWeight: '700', marginBottom: 8 },
  hint: { fontSize: 13, color: '#888', marginBottom: 16 },
  input: {
    borderWidth: 1, borderColor: '#e0e0e0', borderRadius: 10,
    padding: 14, marginBottom: 12, fontSize: 16,
  },
  primaryBtn: {
    backgroundColor: '#2196F3', padding: 16, borderRadius: 10, alignItems: 'center', marginTop: 8,
  },
  primaryText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  cancelBtn: { padding: 14, alignItems: 'center' },
  cancelText: { color: '#888', fontSize: 15 },
});

export function DashboardScreen({ navigation }: any) {
  const isConnected = useWSStore((s) => s.isConnected);
  const [bindVisible, setBindVisible] = useState(false);
  const queryClient = useQueryClient();

  const {
    data: devices,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['childDevices'],
    queryFn: fetchChildDevices,
    refetchInterval: 15_000,
  });

  const onlineCount = devices?.filter((d) => d.isOnline).length ?? 0;
  const totalCount = devices?.length ?? 0;

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>童之盾</Text>
          <Text style={styles.subtitle}>家长守护中心</Text>
        </View>
        <View style={[styles.wsIndicator, { backgroundColor: isConnected ? '#e8f5e9' : '#fbe9e7' }]}>
          <View style={[styles.wsDot, { backgroundColor: isConnected ? '#4caf50' : '#ef5350' }]} />
          <Text style={{ fontSize: 11, color: isConnected ? '#2e7d32' : '#c62828' }}>
            {isConnected ? '已连接' : '未连接'}
          </Text>
        </View>
      </View>

      {/* Summary Cards */}
      <View style={styles.summaryRow}>
        <View style={[styles.summaryCard, { backgroundColor: '#e3f2fd' }]}>
          <Text style={styles.summaryNumber}>{totalCount}</Text>
          <Text style={styles.summaryLabel}>已绑定设备</Text>
        </View>
        <View style={[styles.summaryCard, { backgroundColor: '#e8f5e9' }]}>
          <Text style={styles.summaryNumber}>{onlineCount}</Text>
          <Text style={styles.summaryLabel}>在线设备</Text>
        </View>
        <View style={[styles.summaryCard, { backgroundColor: '#fff3e0' }]}>
          <Text style={styles.summaryNumber}>{0}</Text>
          <Text style={styles.summaryLabel}>今日告警</Text>
        </View>
      </View>

      <View style={styles.sectionRow}>
        <Text style={styles.sectionTitle}>已绑定设备</Text>
        <TouchableOpacity style={styles.bindBtn} onPress={() => setBindVisible(true)}>
          <Text style={styles.bindBtnText}>+ 绑定孩子</Text>
        </TouchableOpacity>
      </View>

      <BindChildModal
        visible={bindVisible}
        onClose={() => setBindVisible(false)}
        onSuccess={() => queryClient.invalidateQueries({ queryKey: ['childDevices'] })}
      />

      {/* Device List */}
      {isLoading && !devices ? (
        <ActivityIndicator style={{ marginTop: 40 }} size="large" color="#2196F3" />
      ) : isError ? (
        <View style={styles.empty}>
          <Text style={styles.emptyText}>加载失败</Text>
          <TouchableOpacity onPress={() => refetch()}>
            <Text style={styles.retryText}>点击重试</Text>
          </TouchableOpacity>
        </View>
      ) : totalCount === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyIcon}>📱</Text>
          <Text style={styles.emptyText}>还没有绑定孩子设备</Text>
          <Text style={styles.emptyHint}>
            1. 孩子端安装「童之盾·孩子端」并注册{'\n'}
            2. 点击上方「绑定孩子」输入孩子手机号{'\n'}
            3. 孩子端登录并完成权限设置
          </Text>
          <TouchableOpacity style={styles.emptyBindBtn} onPress={() => setBindVisible(true)}>
            <Text style={styles.emptyBindBtnText}>立即绑定孩子</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={devices}
          keyExtractor={(d) => d._id}
          renderItem={({ item }) => (
            <ChildDeviceCard device={item} onPress={() => {
              navigation.navigate('ChildMonitor', { childId: item.childId });
            }} />
          )}
          refreshControl={<RefreshControl refreshing={!!(isLoading && devices)} onRefresh={refetch} />}
          contentContainerStyle={{ paddingBottom: 24 }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f5f5f5' },
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 20, paddingTop: 56, paddingBottom: 16, backgroundColor: '#fff',
    borderBottomLeftRadius: 20, borderBottomRightRadius: 20,
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.04, shadowRadius: 8, elevation: 3,
  },
  title: { fontSize: 28, fontWeight: 'bold', color: '#212121' },
  subtitle: { fontSize: 13, color: '#888', marginTop: 2 },
  wsIndicator: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12,
  },
  wsDot: { width: 8, height: 8, borderRadius: 4 },
  summaryRow: { flexDirection: 'row', paddingHorizontal: 16, marginTop: 20, gap: 10 },
  summaryCard: {
    flex: 1, borderRadius: 12, padding: 16, alignItems: 'center',
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.04, shadowRadius: 4, elevation: 1,
  },
  summaryNumber: { fontSize: 28, fontWeight: 'bold', color: '#212121' },
  summaryLabel: { fontSize: 12, color: '#666', marginTop: 4 },
  sectionRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 20, marginTop: 24, marginBottom: 12,
  },
  sectionTitle: { fontSize: 16, fontWeight: '600', color: '#333' },
  bindBtn: {
    backgroundColor: '#e3f2fd', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8,
  },
  bindBtnText: { color: '#1976d2', fontSize: 13, fontWeight: '600' },
  emptyBindBtn: {
    marginTop: 20, backgroundColor: '#2196F3', paddingHorizontal: 24, paddingVertical: 12, borderRadius: 10,
  },
  emptyBindBtnText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  empty: { alignItems: 'center', marginTop: 60, paddingHorizontal: 32 },
  emptyIcon: { fontSize: 48, marginBottom: 12 },
  emptyText: { fontSize: 15, color: '#999', marginBottom: 4 },
  emptyHint: { fontSize: 13, color: '#bbb', textAlign: 'center', lineHeight: 20 },
  retryText: { fontSize: 15, color: '#2196F3', marginTop: 8, fontWeight: '600' },
});
