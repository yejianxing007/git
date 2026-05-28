import React, { useState } from 'react';
import { FlatList, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { fetchChildDevices } from '../../api/childDevice';
import { useWSStore, useMonitorStore, AppUsageItem } from '../../store';

const ITEM_ICONS: Record<string, string> = {
  opened: '▶',
  closed: '⏹',
  foreground: '📱',
  background: '💤',
};

const ITEM_COLORS: Record<string, string> = {
  opened: '#4caf50',
  closed: '#f44336',
  foreground: '#2196F3',
  background: '#ff9800',
};

function formatDuration(seconds?: number) {
  if (!seconds || seconds <= 0) return '';
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m > 0 ? `${m}分${s}秒` : `${s}秒`;
}

function formatTime(dateStr: string | Date) {
  return new Date(dateStr).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function ChildMonitorScreen() {
  const appEvents = useMonitorStore((s) => s.appEvents);
  const [selectedChildId, setSelectedChildId] = useState<string | null>(null);
  const isConnected = useWSStore((s) => s.isConnected);

  const { data: devices } = useQuery({
    queryKey: ['childDevices'],
    queryFn: fetchChildDevices,
  });

  const filteredEvents = selectedChildId
    ? appEvents.filter((e) => e.childId === selectedChildId)
    : appEvents;

  const renderItem = ({ item }: { item: AppUsageItem }) => (
    <View style={itemStyles.card}>
      <View style={[itemStyles.iconWrap, { backgroundColor: (ITEM_COLORS[item.eventType] ?? '#999') + '18' }]}>
        <Text style={itemStyles.icon}>{ITEM_ICONS[item.eventType] ?? '●'}</Text>
      </View>
      <View style={itemStyles.info}>
        <Text style={itemStyles.appName}>{item.appName || item.packageName}</Text>
        <Text style={itemStyles.eventLabel}>
          {item.eventType === 'opened' ? '应用打开' : item.eventType === 'closed' ? '应用关闭' : item.eventType}
          {item.isRestricted && <Text style={itemStyles.restrictedTag}>  已限制</Text>}
        </Text>
      </View>
      <View style={itemStyles.right}>
        <Text style={itemStyles.time}>{formatTime(item.timestamp)}</Text>
        {item.duration != null && item.duration > 0 && (
          <Text style={itemStyles.duration}>{formatDuration(item.duration)}</Text>
        )}
      </View>
    </View>
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>实时监控</Text>
          <Text style={styles.subtitle}>延迟 &lt; 1秒</Text>
        </View>
        <View style={[styles.wsIndicator, { backgroundColor: isConnected ? '#e8f5e9' : '#fbe9e7' }]}>
          <View style={[styles.wsDot, { backgroundColor: isConnected ? '#4caf50' : '#ef5350' }]} />
          <Text style={{ fontSize: 11, color: isConnected ? '#2e7d32' : '#c62828' }}>
            {isConnected ? '实时' : '已断开'}
          </Text>
        </View>
      </View>

      {devices && devices.length > 0 && (
        <View style={styles.childRow}>
          <TouchableOpacity
            style={[styles.childChip, !selectedChildId && styles.childChipActive]}
            onPress={() => setSelectedChildId(null)}
          >
            <Text style={[styles.childChipText, !selectedChildId && styles.childChipTextActive]}>全部</Text>
          </TouchableOpacity>
          {devices.map((d) => (
            <TouchableOpacity
              key={d._id}
              style={[styles.childChip, selectedChildId === d.childId && styles.childChipActive]}
              onPress={() => setSelectedChildId(d.childId)}
            >
              <Text style={[styles.childChipText, selectedChildId === d.childId && styles.childChipTextActive]}>
                {d.deviceName || '设备'}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      <View style={styles.countBar}>
        <Text style={styles.countText}>最近 {filteredEvents.length} 条记录</Text>
      </View>

      {filteredEvents.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyIcon}>📡</Text>
          <Text style={styles.emptyText}>等待孩子端的应用事件...</Text>
          <Text style={styles.emptyHint}>
            {selectedChildId
              ? '当前筛选下无记录，可点「全部」查看'
              : '请确认：孩子端已完成权限设置、守护服务已开启，且 WebSocket 显示「实时」'}
          </Text>
        </View>
      ) : (
        <FlatList
          data={filteredEvents}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f5f5f5' },
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    backgroundColor: '#fff', paddingHorizontal: 20, paddingTop: 56, paddingBottom: 16,
    borderBottomLeftRadius: 20, borderBottomRightRadius: 20,
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.04, shadowRadius: 8, elevation: 3,
  },
  title: { fontSize: 28, fontWeight: 'bold', color: '#212121' },
  subtitle: { fontSize: 13, color: '#888', marginTop: 2 },
  wsIndicator: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12 },
  wsDot: { width: 8, height: 8, borderRadius: 4 },
  childRow: { flexDirection: 'row', paddingHorizontal: 16, marginTop: 16, gap: 8, flexWrap: 'wrap' },
  childChip: {
    paddingHorizontal: 14, paddingVertical: 7, borderRadius: 18, backgroundColor: '#e0e0e0',
  },
  childChipActive: { backgroundColor: '#4caf50' },
  childChipText: { fontSize: 12, color: '#666', fontWeight: '500' },
  childChipTextActive: { color: '#fff' },
  countBar: { paddingHorizontal: 20, paddingVertical: 10 },
  countText: { fontSize: 12, color: '#999' },
  empty: { alignItems: 'center', marginTop: 80, paddingHorizontal: 32 },
  emptyIcon: { fontSize: 48, marginBottom: 12 },
  emptyText: { fontSize: 15, color: '#999', marginBottom: 4 },
  emptyHint: { fontSize: 13, color: '#bbb', textAlign: 'center' },
  list: { paddingHorizontal: 16, paddingBottom: 24 },
});

const itemStyles = StyleSheet.create({
  card: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff',
    borderRadius: 10, padding: 14, marginBottom: 8,
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.03, shadowRadius: 3, elevation: 1,
  },
  iconWrap: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  icon: { fontSize: 18 },
  info: { flex: 1, marginLeft: 12 },
  appName: { fontSize: 16, fontWeight: '600', color: '#212121' },
  eventLabel: { fontSize: 12, color: '#888', marginTop: 2 },
  restrictedTag: { color: '#f44336', fontWeight: '600' },
  right: { alignItems: 'flex-end' },
  time: { fontSize: 13, color: '#666', fontWeight: '500' },
  duration: { fontSize: 11, color: '#999', marginTop: 2 },
});
