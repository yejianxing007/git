import axios from 'axios';
import EncryptedStorage from 'react-native-encrypted-storage';
import { getApiBaseUrl } from '../config/api';

const api = axios.create({ baseURL: getApiBaseUrl(), timeout: 10_000 });

// 请求拦截器：自动注入 Token
api.interceptors.request.use(async (config) => {
  const token = await EncryptedStorage.getItem('auth_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// 响应拦截器：统一错误处理
api.interceptors.response.use(
  (res) => res.data,
  (err) => {
    if (err.response?.status === 401) {
      // Token 过期，跳转到登录页
      EncryptedStorage.removeItem('auth_token');
    }
    return Promise.reject(err);
  }
);

export default api;
