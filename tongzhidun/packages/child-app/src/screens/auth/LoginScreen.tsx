import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import EncryptedStorage from 'react-native-encrypted-storage';
import { useAuthStore } from '../../store';
import api from '../../api';

export function LoginScreen({ navigation }: any) {
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const login = useAuthStore((s) => s.login);

  const handleLogin = async () => {
    setLoading(true);
    try {
      const res: any = await api.post('/auth/login', {
        phone,
        password,
        role: 'child',
      });
      if (res.code === 0 && res.data?.token) {
        const userId = res.data.user.id?.toString?.() ?? String(res.data.user.id);
        await EncryptedStorage.setItem('auth_token', res.data.token);
        await EncryptedStorage.setItem('user_id', userId);
        login(res.data.token, userId);
        navigation.replace('PermissionSetup');
      } else {
        Alert.alert('登录失败', res.message || '登录响应异常，请重试');
      }
    } catch (err: any) {
      const msg =
        err.response?.data?.message ||
        (err.message?.includes('Network') ? '无法连接服务器，请确认 backend:dev 已启动' : err.message) ||
        '网络错误';
      Alert.alert('登录失败', msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>童之盾 · 孩子端</Text>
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
      <TouchableOpacity onPress={() => navigation.navigate('Register', { role: 'child' })}>
        <Text style={styles.link}>还没有账号？去注册</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', padding: 24, backgroundColor: '#fff' },
  title: { fontSize: 26, fontWeight: 'bold', textAlign: 'center', marginBottom: 40 },
  input: {
    borderWidth: 1, borderColor: '#ddd', borderRadius: 8,
    padding: 14, marginBottom: 16, fontSize: 16,
  },
  button: {
    backgroundColor: '#4CAF50', padding: 16, borderRadius: 8,
    alignItems: 'center', marginTop: 8,
  },
  buttonDisabled: { opacity: 0.6 },
  buttonText: { color: '#fff', fontSize: 17, fontWeight: '600' },
  link: { textAlign: 'center', marginTop: 20, color: '#4CAF50', fontSize: 14 },
});
