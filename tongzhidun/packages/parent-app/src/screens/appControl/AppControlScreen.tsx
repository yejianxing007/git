import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  RefreshControl,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { fetchChildDevices } from '../../api/childDevice';
import { fetchInstalledApps, fetchAppRules, createAppRule, updateAppRule, deleteAppRule } from '../../api/rules';
import type { IAppRule } from '@tongzhidun/shared';
import { RestrictionType } from '@tongzhidun/shared';

const MODE_LABELS: Record<RestrictionType, string> = {
  [RestrictionType.BLACKLIST]: '黑名单',
  [RestrictionType.WHITELIST]: '白名单',
  [RestrictionType.TIME_RESTRICT]: '时间限制',
};

const CATEGORY_COLORS: Record<string, string> = {
  '社交': '#2196F3', '游戏': '#f44336', '视频': '#ff9800',
  '学习': '#4CAF50', '工具': '#607D8B', '系统': '#9E9E9E',
};

function getCategoryColor(cat?: string) {
  return cat ? CATEGORY_COLORS[cat] ?? '#795548' : '#9E9E9E';
}

type AppWithRule = {
  packageName: string;
  appName: string;
  category?: string;
  rule: IAppRule | null;
};

/** Time Picker Modal — 编辑每日时长限制 */
function TimeLimitModal({
  visible, currentMinutes, onSave, onClose,
}: {
  visible: boolean; currentMinutes?: number; onSave: (min: number) => void; onClose: () => void;
}) {
  const [text, setText] = useState(String(currentMinutes ?? 60));

  const handleSave = () => {
    const n = parseInt(text, 10);
    if (isNaN(n) || n <= 0) {
      Alert.alert('请输入有效的分钟数');
      return;
    }
    onSave(Math.min(n, 1440));
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade">
      <View style={tmStyles.overlay}>
        <View style={tmStyles.modal}>
          <Text style={tmStyles.title}>每日使用时长限制</Text>
          <Text style={tmStyles.hint}>设置为 0 表示完全禁止</Text>
          <TextInput
            style={tmStyles.input}
            value={text}
            onChangeText={setText}
            keyboardType="number-pad"
            placeholder="分钟"
          />
          <View style={tmStyles.actions}>
            <TouchableOpacity style={tmStyles.cancelBtn} onPress={onClose}>
              <Text style={tmStyles.cancelText}>取消</Text>
            </TouchableOpacity>
            <TouchableOpacity style={tmStyles.saveBtn} onPress={handleSave}>
              <Text style={tmStyles.saveText}>保存</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const tmStyles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', alignItems: 'center' },
  modal: { backgroundColor: '#fff', borderRadius: 14, padding: 24, width: 280 },
  title: { fontSize: 17, fontWeight: '600', marginBottom: 4 },
  hint: { fontSize: 12, color: '#999', marginBottom: 16 },
  input: { borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 12, fontSize: 18, textAlign: 'center', marginBottom: 20 },
  actions: { flexDirection: 'row', gap: 12 },
  cancelBtn: { flex: 1, padding: 12, borderRadius: 8, backgroundColor: '#f5f5f5', alignItems: 'center' },
  cancelText: { color: '#666', fontWeight: '600' },
  saveBtn: { flex: 1, padding: 12, borderRadius: 8, backgroundColor: '#2196F3', alignItems: 'center' },
  saveText: { color: '#fff', fontWeight: '600' },
});

export function AppControlScreen() {
  const queryClient = useQueryClient();
  const [selectedChildId, setSelectedChildId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [timeModalVisible, setTimeModalVisible] = useState(false);
  const [editingApp, setEditingApp] = useState<AppWithRule | null>(null);
  const [modeFilter, setModeFilter] = useState<'all' | 'restricted' | 'unrestricted'>('all');

  const { data: devices } = useQuery({
    queryKey: ['childDevices'],
    queryFn: fetchChildDevices,
  });

  const childId = selectedChildId ?? devices?.[0]?.childId ?? null;

  const { data: apps, isLoading: appsLoading } = useQuery({
    queryKey: ['installedApps', childId],
    queryFn: () => fetchInstalledApps(childId!),
    enabled: !!childId,
  });

  const { data: rules } = useQuery({
    queryKey: ['appRules', childId],
    queryFn: () => fetchAppRules(childId!),
    enabled: !!childId,
  });

  const createRuleMut = useMutation({
    mutationFn: createAppRule,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['appRules', childId] }),
  });
  const updateRuleMut = useMutation({
    mutationFn: (args: { id: string; updates: Partial<IAppRule> }) => updateAppRule(args.id, args.updates),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['appRules', childId] }),
  });
  const deleteRuleMut = useMutation({
    mutationFn: deleteAppRule,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['appRules', childId] }),
  });

  // Merge apps + rules
  const merged: AppWithRule[] = (apps ?? []).map((app) => ({
    ...app,
    rule: rules?.find((r) => r.packageName === app.packageName) ?? null,
  }));

  const filtered = merged.filter((a) => {
    if (search && !a.appName.toLowerCase().includes(search.toLowerCase())) return false;
    if (modeFilter === 'restricted' && !a.rule?.isEnabled) return false;
    if (modeFilter === 'unrestricted' && a.rule?.isEnabled) return false;
    return true;
  });

  const handleToggle = useCallback((app: AppWithRule) => {
    if (!childId) return;
    if (app.rule) {
      if (app.rule.isEnabled) {
        updateRuleMut.mutate({ id: app.rule._id, updates: { isEnabled: false } });
      } else {
        updateRuleMut.mutate({ id: app.rule._id, updates: { isEnabled: true } });
      }
    } else {
      createRuleMut.mutate({
        childId,
        packageName: app.packageName,
        appName: app.appName,
        restrictionType: RestrictionType.BLACKLIST,
        isEnabled: true,
      });
    }
  }, [childId]);

  const handleSetTimeLimit = useCallback((minutes: number) => {
    if (!editingApp || !childId) return;
    if (editingApp.rule) {
      updateRuleMut.mutate({ id: editingApp.rule._id, updates: { dailyLimitMinutes: minutes, restrictionType: RestrictionType.TIME_RESTRICT } });
    } else {
      createRuleMut.mutate({
        childId,
        packageName: editingApp.packageName,
        appName: editingApp.appName,
        restrictionType: RestrictionType.TIME_RESTRICT,
        dailyLimitMinutes: minutes,
        isEnabled: true,
      });
    }
  }, [editingApp, childId]);

  const handleChangeMode = useCallback((app: AppWithRule, mode: RestrictionType) => {
    if (!childId) return;
    if (app.rule) {
      updateRuleMut.mutate({ id: app.rule._id, updates: { restrictionType: mode } });
    } else {
      createRuleMut.mutate({
        childId,
        packageName: app.packageName,
        appName: app.appName,
        restrictionType: mode,
        isEnabled: true,
      });
    }
  }, [childId]);

  const renderApp = ({ item }: { item: AppWithRule }) => (
    <View style={appStyles.card}>
      <View style={appStyles.row}>
        {/* App icon placeholder + info */}
        <View style={[appStyles.iconPlaceholder, { backgroundColor: getCategoryColor(item.category) }]}>
          <Text style={appStyles.iconText}>{item.appName.charAt(0)}</Text>
        </View>
        <View style={appStyles.info}>
          <Text style={appStyles.appName}>{item.appName}</Text>
          <Text style={appStyles.pkg}>{item.packageName}</Text>
          {item.category && (
            <View style={[appStyles.catTag, { backgroundColor: getCategoryColor(item.category) + '20' }]}>
              <Text style={[appStyles.catText, { color: getCategoryColor(item.category) }]}>{item.category}</Text>
            </View>
          )}
        </View>
        <Switch
          value={item.rule?.isEnabled ?? false}
          onValueChange={() => handleToggle(item)}
          trackColor={{ false: '#ddd', true: '#2196F3' }}
        />
      </View>

      {item.rule?.isEnabled && (
        <View style={appStyles.ruleBar}>
          {/* Mode selector */}
          <View style={appStyles.modeRow}>
            {([RestrictionType.BLACKLIST, RestrictionType.WHITELIST, RestrictionType.TIME_RESTRICT] as RestrictionType[]).map((m) => (
              <TouchableOpacity
                key={m}
                style={[appStyles.modeBtn, item.rule!.restrictionType === m && appStyles.modeBtnActive]}
                onPress={() => handleChangeMode(item, m)}
              >
                <Text style={[appStyles.modeBtnText, item.rule!.restrictionType === m && appStyles.modeBtnTextActive]}>
                  {MODE_LABELS[m]}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* Time limit */}
          <TouchableOpacity
            style={appStyles.timeRow}
            onPress={() => { setEditingApp(item); setTimeModalVisible(true); }}
          >
            <Text style={appStyles.timeLabel}>每日时长</Text>
            <Text style={appStyles.timeValue}>
              {item.rule.dailyLimitMinutes ? `${item.rule.dailyLimitMinutes} 分钟` : '点击设置'}
            </Text>
          </TouchableOpacity>

          {/* Allowed hours */}
          {item.rule.restrictionType === RestrictionType.TIME_RESTRICT && item.rule.allowedStartHour != null && (
            <Text style={appStyles.hoursInfo}>
              允许时段: {item.rule.allowedStartHour}:00 - {item.rule.allowedEndHour ?? 24}:00
            </Text>
          )}
        </View>
      )}
    </View>
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>应用管控</Text>
        <Text style={styles.subtitle}>设置孩子可使用的应用及时间限制</Text>
      </View>

      {/* Child selector */}
      {devices && devices.length > 1 && (
        <View style={styles.childSelector}>
          {devices.map((d) => (
            <TouchableOpacity
              key={d.childId}
              style={[styles.childChip, childId === d.childId && styles.childChipActive]}
              onPress={() => setSelectedChildId(d.childId)}
            >
              <Text style={[styles.childChipText, childId === d.childId && styles.childChipTextActive]}>
                {d.deviceName || '设备'}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {/* Search + Filter */}
      <View style={styles.toolbar}>
        <TextInput
          style={styles.searchInput}
          placeholder="搜索应用..."
          value={search}
          onChangeText={setSearch}
          placeholderTextColor="#999"
        />
        <View style={styles.filterRow}>
          {(['all', 'restricted', 'unrestricted'] as const).map((f) => (
            <TouchableOpacity
              key={f}
              style={[styles.filterBtn, modeFilter === f && styles.filterBtnActive]}
              onPress={() => setModeFilter(f)}
            >
              <Text style={[styles.filterText, modeFilter === f && styles.filterTextActive]}>
                {{ all: '全部', restricted: '已限制', unrestricted: '未限制' }[f]}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {appsLoading && !apps ? (
        <ActivityIndicator style={{ marginTop: 40 }} size="large" color="#2196F3" />
      ) : !childId ? (
        <View style={styles.empty}>
          <Text style={styles.emptyText}>请先绑定孩子设备</Text>
        </View>
      ) : filtered.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyText}>没有匹配的应用</Text>
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(a) => a.packageName}
          renderItem={renderApp}
          refreshControl={<RefreshControl refreshing={appsLoading && !!apps} onRefresh={() => {
            queryClient.invalidateQueries({ queryKey: ['installedApps', childId] });
          }} />}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}
        />
      )}

      <TimeLimitModal
        visible={timeModalVisible}
        currentMinutes={editingApp?.rule?.dailyLimitMinutes}
        onSave={handleSetTimeLimit}
        onClose={() => { setTimeModalVisible(false); setEditingApp(null); }}
      />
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
  subtitle: { fontSize: 13, color: '#888', marginTop: 2 },
  childSelector: { flexDirection: 'row', paddingHorizontal: 16, marginTop: 16, gap: 8 },
  childChip: {
    paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20,
    backgroundColor: '#e0e0e0',
  },
  childChipActive: { backgroundColor: '#2196F3' },
  childChipText: { fontSize: 13, color: '#666', fontWeight: '500' },
  childChipTextActive: { color: '#fff' },
  toolbar: { paddingHorizontal: 16, marginTop: 14 },
  searchInput: {
    backgroundColor: '#fff', borderRadius: 10, paddingHorizontal: 16, paddingVertical: 12,
    fontSize: 15, borderWidth: 1, borderColor: '#e0e0e0',
  },
  filterRow: { flexDirection: 'row', marginTop: 10, gap: 8, marginBottom: 4 },
  filterBtn: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 14, backgroundColor: '#e0e0e0' },
  filterBtnActive: { backgroundColor: '#2196F3' },
  filterText: { fontSize: 12, color: '#666', fontWeight: '500' },
  filterTextActive: { color: '#fff' },
  empty: { alignItems: 'center', marginTop: 60 },
  emptyText: { fontSize: 15, color: '#999' },
});

const appStyles = StyleSheet.create({
  card: {
    backgroundColor: '#fff', borderRadius: 12, padding: 14, marginTop: 10,
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.04, shadowRadius: 4, elevation: 1,
  },
  row: { flexDirection: 'row', alignItems: 'center' },
  iconPlaceholder: {
    width: 44, height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center',
  },
  iconText: { color: '#fff', fontSize: 20, fontWeight: 'bold' },
  info: { flex: 1, marginLeft: 12 },
  appName: { fontSize: 16, fontWeight: '600', color: '#212121' },
  pkg: { fontSize: 11, color: '#999', marginTop: 2 },
  catTag: { alignSelf: 'flex-start', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, marginTop: 4 },
  catText: { fontSize: 10, fontWeight: '500' },
  ruleBar: {
    marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#f0f0f0',
  },
  modeRow: { flexDirection: 'row', gap: 6, marginBottom: 10 },
  modeBtn: {
    flex: 1, paddingVertical: 7, borderRadius: 8,
    backgroundColor: '#f5f5f5', alignItems: 'center',
  },
  modeBtnActive: { backgroundColor: '#2196F3' },
  modeBtnText: { fontSize: 12, color: '#999', fontWeight: '500' },
  modeBtnTextActive: { color: '#fff' },
  timeRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: 8, paddingHorizontal: 4,
  },
  timeLabel: { fontSize: 13, color: '#666' },
  timeValue: { fontSize: 13, color: '#2196F3', fontWeight: '500' },
  hoursInfo: { fontSize: 11, color: '#999', marginTop: 2, paddingHorizontal: 4 },
});
