import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import EncryptedStorage from 'react-native-encrypted-storage';
import { useAuthStore } from '../../store';
import api from '../../api';
import { getApiBaseUrl } from '../../config/api';

export function LoginScreen({ navigation }: any) {
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const login = useAuthStore((s) => s.login);

  const handleLogin = async () => {
    setLoading(true);
    try {
      const res: any = await api.post('/auth/login', { phone, password, role: 'parent' });
      if (res.code === 0) {
        const userId = res.data.user.id?.toString?.() ?? String(res.data.user.id);
        await EncryptedStorage.setItem('auth_token', res.data.token);
        await EncryptedStorage.setItem('user_id', userId);
        login(res.data.token, userId);
        navigation.replace('Main');
      }
    } catch (err: any) {
      const detail =
        err.response?.data?.message ||
        (err.message?.includes('Network') || err.code === 'ECONNABORTED'
          ? `无法连接 ${getApiBaseUrl()}，请确认 backend:dev 已启动；USB 调试请 DEV_API_HOST=127.0.0.1 并 npm run parent:reverse`
          : err.message) ||
        '网络错误';
      Alert.alert('登录失败', detail);
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>童之盾 · 家长端</Text>
      <TextInput
        style={styles.input}
        placeholder="手机号"
        keyboardType="phone-pad"
        value={phone}
        onChangeText={setPhone}
      />
      <TextInput
        style={styles.input}
        placeholder="密码"
        secureTextEntry
        value={password}
        onChangeText={setPassword}
      />
      <TouchableOpacity
        style={[styles.button, loading && styles.buttonDisabled]}
        onPress={handleLogin}
        disabled={loading}
      >
        <Text style={styles.buttonText}>{loading ? '登录中...' : '登录'}</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={() => navigation.navigate('Register', { role: 'parent' })}>
        <Text style={styles.link}>还没有账号？去注册</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', padding: 24, backgroundColor: '#fff' },
  title: { fontSize: 26, fontWeight: 'bold', textAlign: 'center', marginBottom: 40 },
  input: { borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 14, marginBottom: 16, fontSize: 16 },
  button: { backgroundColor: '#2196F3', padding: 16, borderRadius: 8, alignItems: 'center', marginTop: 8 },
  buttonDisabled: { opacity: 0.6 },
  buttonText: { color: '#fff', fontSize: 17, fontWeight: '600' },
  link: { textAlign: 'center', marginTop: 20, color: '#2196F3', fontSize: 14 },
});
