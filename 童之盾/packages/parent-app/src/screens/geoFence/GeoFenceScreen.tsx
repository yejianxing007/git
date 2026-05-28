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
import { fetchGeoFences, createGeoFence, updateGeoFence, deleteGeoFence } from '../../api/fences';
import { fetchChildDevices } from '../../api/childDevice';
import { AmapMapView } from '../../components/map/AmapMapView';
import { fetchRegeoAddress } from '../../api/location';
import type { IGeoFence } from '@tongzhidun/shared';

function formatRadius(meters: number) {
  return meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${meters} m`;
}

/** Add/Edit Fence Modal */
function FenceFormModal({
  visible, childId, editFence, onClose,
}: {
  visible: boolean; childId: string; editFence?: IGeoFence; onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(editFence?.name ?? '');
  const [center, setCenter] = useState(editFence?.center ?? null as { latitude: number; longitude: number } | null);
  const [radius, setRadius] = useState(editFence?.radius ?? 500);
  const [address, setAddress] = useState(editFence?.center?.address ?? '');
  const [loadingAddr, setLoadingAddr] = useState(false);

  const createMut = useMutation({
    mutationFn: createGeoFence,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['geoFences'] });
      onClose();
    },
  });
  const updateMut = useMutation({
    mutationFn: (args: { id: string; updates: Partial<IGeoFence> }) => updateGeoFence(args.id, args.updates),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['geoFences'] });
      onClose();
    },
  });

  const handleMapPress = useCallback(async (coord: { latitude: number; longitude: number }) => {
    setCenter(coord);
    setLoadingAddr(true);
    try {
      const result = await fetchRegeoAddress(coord.longitude, coord.latitude);
      setAddress(result.formattedAddress);
    } catch {
      setAddress(`${coord.latitude.toFixed(4)}, ${coord.longitude.toFixed(4)}`);
    } finally {
      setLoadingAddr(false);
    }
  }, []);

  const handleSave = () => {
    if (!name.trim()) { Alert.alert('请输入围栏名称'); return; }
    if (!center) { Alert.alert('请在地图上选择围栏中心点'); return; }

    const payload = {
      childId,
      name: name.trim(),
      center: { ...center, address },
      radius,
    };

    if (editFence) {
      updateMut.mutate({ id: editFence._id, updates: payload });
    } else {
      createMut.mutate(payload);
    }
  };

  const isSaving = createMut.isPending || updateMut.isPending;

  return (
    <Modal visible={visible} animationType="slide">
      <View style={fmStyles.container}>
        <View style={fmStyles.header}>
          <TouchableOpacity onPress={onClose}>
            <Text style={fmStyles.cancelText}>取消</Text>
          </TouchableOpacity>
          <Text style={fmStyles.headerTitle}>{editFence ? '编辑围栏' : '新建围栏'}</Text>
          <TouchableOpacity onPress={handleSave} disabled={isSaving}>
            <Text style={[fmStyles.saveText, isSaving && { opacity: 0.4 }]}>
              {isSaving ? '保存中...' : '保存'}
            </Text>
          </TouchableOpacity>
        </View>

        <TextInput
          style={fmStyles.nameInput}
          placeholder="围栏名称（如：学校、家）"
          value={name}
          onChangeText={setName}
          placeholderTextColor="#999"
        />

        {/* Radius selector */}
        <View style={fmStyles.radiusRow}>
          <Text style={fmStyles.radiusLabel}>半径: {formatRadius(radius)}</Text>
          <View style={fmStyles.radiusOptions}>
            {[100, 200, 500, 1000, 2000, 5000].map((r) => (
              <TouchableOpacity
                key={r}
                style={[fmStyles.radiusChip, radius === r && fmStyles.radiusChipActive]}
                onPress={() => setRadius(r)}
              >
                <Text style={[fmStyles.radiusChipText, radius === r && fmStyles.radiusChipTextActive]}>
                  {formatRadius(r)}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Map with center pin */}
        <View style={fmStyles.mapWrap}>
          <AmapMapView
            latitude={center?.latitude}
            longitude={center?.longitude}
            onPress={handleMapPress}
          />
          {/* Center pin indicator */}
          <View style={fmStyles.pin} pointerEvents="none">
            <Text style={fmStyles.pinText}>📍</Text>
          </View>
        </View>

        {loadingAddr && <ActivityIndicator style={{ margin: 8 }} />}
        {address ? <Text style={fmStyles.address}>{address}</Text> : null}
        {center ? (
          <Text style={fmStyles.coords}>
            {center.latitude.toFixed(6)}, {center.longitude.toFixed(6)}
          </Text>
        ) : (
          <Text style={fmStyles.hint}>点击地图选择围栏中心点</Text>
        )}

        <TouchableOpacity
          style={fmStyles.fallbackBtn}
          onPress={() => handleMapPress({ latitude: 39.9042, longitude: 116.4074 })}
        >
          <Text style={fmStyles.fallbackText}>地图灰屏？先用默认位置（北京）试保存</Text>
        </TouchableOpacity>
      </View>
    </Modal>
  );
}

const fmStyles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 16, paddingTop: 56, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: '#f0f0f0',
  },
  cancelText: { fontSize: 16, color: '#999' },
  headerTitle: { fontSize: 17, fontWeight: '600', color: '#212121' },
  saveText: { fontSize: 16, color: '#2196F3', fontWeight: '600' },
  nameInput: {
    borderWidth: 1, borderColor: '#e0e0e0', borderRadius: 10,
    paddingHorizontal: 16, paddingVertical: 12, fontSize: 16, margin: 16,
  },
  radiusRow: { paddingHorizontal: 16, marginBottom: 12 },
  radiusLabel: { fontSize: 14, color: '#333', marginBottom: 8 },
  radiusOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  radiusChip: {
    paddingHorizontal: 14, paddingVertical: 6, borderRadius: 16,
    backgroundColor: '#f0f0f0',
  },
  radiusChipActive: { backgroundColor: '#2196F3' },
  radiusChipText: { fontSize: 12, color: '#666', fontWeight: '500' },
  radiusChipTextActive: { color: '#fff' },
  mapWrap: { flex: 1, marginHorizontal: 16, borderRadius: 12, overflow: 'hidden', marginBottom: 8 },
  pin: {
    position: 'absolute', top: '50%', left: '50%',
    marginLeft: -12, marginTop: -24, zIndex: 10,
  },
  pinText: { fontSize: 24 },
  address: { paddingHorizontal: 20, fontSize: 14, color: '#333' },
  coords: { paddingHorizontal: 20, fontSize: 12, color: '#999', marginBottom: 8 },
  hint: { paddingHorizontal: 20, fontSize: 13, color: '#999', textAlign: 'center' },
  fallbackBtn: {
    marginHorizontal: 16,
    marginBottom: 12,
    padding: 12,
    backgroundColor: '#f0f7ff',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#90caf9',
  },
  fallbackText: { textAlign: 'center', color: '#1976D2', fontSize: 13 },
});

export function GeoFenceScreen() {
  const queryClient = useQueryClient();
  const [formVisible, setFormVisible] = useState(false);
  const [editingFence, setEditingFence] = useState<IGeoFence | undefined>(undefined);
  const [selectedChildId, setSelectedChildId] = useState<string | null>(null);

  const { data: devices } = useQuery({
    queryKey: ['childDevices'],
    queryFn: fetchChildDevices,
  });

  const childId = selectedChildId ?? devices?.[0]?.childId ?? null;

  const { data: fences, isLoading, refetch } = useQuery({
    queryKey: ['geoFences', childId],
    queryFn: () => fetchGeoFences(childId!),
    enabled: !!childId,
  });

  const toggleMut = useMutation({
    mutationFn: (args: { id: string; isEnabled: boolean }) =>
      updateGeoFence(args.id, { isEnabled: args.isEnabled }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['geoFences', childId] }),
  });
  const deleteMut = useMutation({
    mutationFn: deleteGeoFence,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['geoFences', childId] }),
  });

  const handleDelete = (fence: IGeoFence) => {
    Alert.alert('删除围栏', `确定要删除「${fence.name}」吗？`, [
      { text: '取消', style: 'cancel' },
      { text: '删除', style: 'destructive', onPress: () => deleteMut.mutate(fence._id) },
    ]);
  };

  const openEdit = (fence: IGeoFence) => {
    setEditingFence(fence);
    setFormVisible(true);
  };

  const openCreate = () => {
    setEditingFence(undefined);
    setFormVisible(true);
  };

  const renderFence = ({ item }: { item: IGeoFence }) => (
    <View style={fStyles.card}>
      <View style={fStyles.topRow}>
        <View style={fStyles.nameRow}>
          <View style={[fStyles.dot, { backgroundColor: item.isEnabled ? '#4caf50' : '#bdbdbd' }]} />
          <Text style={fStyles.name}>{item.name}</Text>
        </View>
        <Switch
          value={item.isEnabled}
          onValueChange={(v) => toggleMut.mutate({ id: item._id, isEnabled: v })}
          trackColor={{ false: '#ddd', true: '#4caf50' }}
        />
      </View>

      <View style={fStyles.infoGrid}>
        <View style={fStyles.infoItem}>
          <Text style={fStyles.infoLabel}>半径</Text>
          <Text style={fStyles.infoValue}>{formatRadius(item.radius)}</Text>
        </View>
        <View style={fStyles.infoItem}>
          <Text style={fStyles.infoLabel}>中心点</Text>
          <Text style={fStyles.infoValue}>
            {item.center.latitude.toFixed(4)}, {item.center.longitude.toFixed(4)}
          </Text>
        </View>
      </View>

      {item.center.address ? (
        <Text style={fStyles.address} numberOfLines={1}>{item.center.address}</Text>
      ) : null}

      <View style={fStyles.actions}>
        <TouchableOpacity style={fStyles.actionBtn} onPress={() => openEdit(item)}>
          <Text style={fStyles.actionEditText}>编辑</Text>
        </TouchableOpacity>
        <TouchableOpacity style={fStyles.actionBtn} onPress={() => handleDelete(item)}>
          <Text style={fStyles.actionDeleteText}>删除</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>安全围栏</Text>
          <Text style={styles.subtitle}>设置安全区域，孩子离开时即时告警</Text>
        </View>
        {childId && (
          <TouchableOpacity style={styles.addBtn} onPress={openCreate}>
            <Text style={styles.addBtnText}>+ 新建</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Child selector */}
      {devices && devices.length > 1 && (
        <View style={styles.childRow}>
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

      {!childId ? (
        <View style={styles.empty}>
          <Text style={styles.emptyText}>请先绑定孩子设备</Text>
        </View>
      ) : isLoading ? (
        <ActivityIndicator style={{ marginTop: 60 }} size="large" color="#4caf50" />
      ) : fences && fences.length > 0 ? (
        <FlatList
          data={fences}
          keyExtractor={(f) => f._id}
          renderItem={renderFence}
          refreshControl={<RefreshControl refreshing={isLoading} onRefresh={refetch} />}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}
        />
      ) : (
        <View style={styles.empty}>
          <Text style={styles.emptyIcon}>📍</Text>
          <Text style={styles.emptyText}>还没有设置安全围栏</Text>
          <Text style={styles.emptyHint}>点击「新建」在地图上划定孩子安全活动区域</Text>
        </View>
      )}

      {childId && (
        <FenceFormModal
          visible={formVisible}
          childId={childId}
          editFence={editingFence}
          onClose={() => { setFormVisible(false); setEditingFence(undefined); }}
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
  addBtn: { backgroundColor: '#4caf50', paddingHorizontal: 16, paddingVertical: 9, borderRadius: 20 },
  addBtnText: { color: '#fff', fontSize: 14, fontWeight: '600' },
  childRow: { flexDirection: 'row', paddingHorizontal: 16, marginTop: 16, gap: 8 },
  childChip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 18, backgroundColor: '#e0e0e0' },
  childChipActive: { backgroundColor: '#4caf50' },
  childChipText: { fontSize: 12, color: '#666', fontWeight: '500' },
  childChipTextActive: { color: '#fff' },
  empty: { alignItems: 'center', marginTop: 80, paddingHorizontal: 32 },
  emptyIcon: { fontSize: 48, marginBottom: 12 },
  emptyText: { fontSize: 15, color: '#999', marginBottom: 4 },
  emptyHint: { fontSize: 13, color: '#bbb', textAlign: 'center' },
});

const fStyles = StyleSheet.create({
  card: {
    backgroundColor: '#fff', borderRadius: 12, padding: 16, marginTop: 12,
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.04, shadowRadius: 4, elevation: 1,
  },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  name: { fontSize: 17, fontWeight: '600', color: '#212121' },
  infoGrid: { flexDirection: 'row', gap: 16, marginBottom: 8 },
  infoItem: { flex: 1 },
  infoLabel: { fontSize: 11, color: '#999', marginBottom: 2 },
  infoValue: { fontSize: 13, color: '#555', fontWeight: '500' },
  address: { fontSize: 12, color: '#888', marginTop: 2 },
  actions: { flexDirection: 'row', gap: 12, marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#f0f0f0f' },
  actionBtn: { flex: 1, paddingVertical: 8, borderRadius: 8, alignItems: 'center', backgroundColor: '#f5f5f5' },
  actionEditText: { color: '#2196F3', fontWeight: '600', fontSize: 14 },
  actionDeleteText: { color: '#e53935', fontWeight: '600', fontSize: 14 },
});
