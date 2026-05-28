import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert, Switch, Linking } from 'react-native';
import EncryptedStorage from 'react-native-encrypted-storage';
import { useAuthStore } from '../../store';
import { useQuery } from '@tanstack/react-query';
import { fetchChildDevices } from '../../api/childDevice';

export function SettingsScreen({ navigation }: any) {
  const logout = useAuthStore((s) => s.logout);
  const [notifEnabled, setNotifEnabled] = useState(true);
  const [alertSound, setAlertSound] = useState(true);
  const [locationHistory, setLocationHistory] = useState(true);

  const { data: devices } = useQuery({
    queryKey: ['childDevices'],
    queryFn: fetchChildDevices,
  });

  const handleLogout = () => {
    Alert.alert('退出登录', '确定要退出吗？退出后无法接收孩子设备告警', [
      { text: '取消', style: 'cancel' },
      {
        text: '退出',
        style: 'destructive',
        onPress: async () => {
          await EncryptedStorage.removeItem('auth_token');
          await EncryptedStorage.removeItem('user_id');
          logout();
          navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
        },
      },
    ]);
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>设置</Text>
        <Text style={styles.subtitle}>账户与偏好</Text>
      </View>

      {/* Account Section */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>账户</Text>
        <View style={styles.card}>
          <TouchableOpacity style={styles.row}>
            <Text style={styles.rowLabel}>已绑定设备</Text>
            <Text style={styles.rowValue}>{devices?.length ?? 0} 台</Text>
          </TouchableOpacity>
          <View style={styles.separator} />
          <TouchableOpacity style={styles.row} onPress={handleLogout}>
            <Text style={styles.rowLabelDanger}>退出登录</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Notification Section */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>通知</Text>
        <View style={styles.card}>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>消息推送</Text>
            <Switch
              value={notifEnabled}
              onValueChange={setNotifEnabled}
              trackColor={{ false: '#ddd', true: '#2196F3' }}
            />
          </View>
          <View style={styles.separator} />
          <View style={styles.row}>
            <Text style={styles.rowLabel}>告警声音</Text>
            <Switch
              value={alertSound}
              onValueChange={setAlertSound}
              trackColor={{ false: '#ddd', true: '#2196F3' }}
            />
          </View>
        </View>
      </View>

      {/* Privacy Section */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>隐私</Text>
        <View style={styles.card}>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>位置历史记录</Text>
            <Switch
              value={locationHistory}
              onValueChange={setLocationHistory}
              trackColor={{ false: '#ddd', true: '#2196F3' }}
            />
          </View>
        </View>
      </View>

      {/* About Section */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>关于</Text>
        <View style={styles.card}>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>版本</Text>
            <Text style={styles.rowValue}>v1.0.0</Text>
          </View>
          <View style={styles.separator} />
          <TouchableOpacity style={styles.row} onPress={() => Linking.openURL('https://tongzhidun.com/privacy')}>
            <Text style={styles.rowLabel}>隐私政策</Text>
          </TouchableOpacity>
          <View style={styles.separator} />
          <TouchableOpacity style={styles.row} onPress={() => Linking.openURL('https://tongzhidun.com/terms')}>
            <Text style={styles.rowLabel}>用户协议</Text>
          </TouchableOpacity>
        </View>
      </View>

      <Text style={styles.footer}>
        童之盾 家长端 v1.0.0{'\n'}
        助力家长守护孩子数字安全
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
  subtitle: { fontSize: 13, color: '#888', marginTop: 2 },
  section: { marginTop: 20, paddingHorizontal: 16 },
  sectionTitle: { fontSize: 13, color: '#999', marginBottom: 8, marginLeft: 4, fontWeight: '500' },
  card: {
    backgroundColor: '#fff', borderRadius: 12,
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.03, shadowRadius: 3, elevation: 1,
  },
  row: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 16, paddingVertical: 15,
  },
  rowLabel: { fontSize: 16, color: '#333' },
  rowLabelDanger: { fontSize: 16, color: '#e53935' },
  rowValue: { fontSize: 14, color: '#999' },
  separator: { height: 1, backgroundColor: '#f0f0f0', marginLeft: 16 },
  footer: { textAlign: 'center', fontSize: 12, color: '#bbb', marginTop: 32, lineHeight: 20 },
});
