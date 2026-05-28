import axios from 'axios';
import EncryptedStorage from 'react-native-encrypted-storage';
import { getApiBaseUrl } from '../config/api';

const api = axios.create({ baseURL: getApiBaseUrl(), timeout: 10_000 });

api.interceptors.request.use(async (config) => {
  const token = await EncryptedStorage.getItem('auth_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// 与家长端一致：解包 axios，使 res.code / res.data 指向后端 JSON
api.interceptors.response.use(
  (res) => res.data,
  (err) => {
    if (err.response?.status === 401) {
      EncryptedStorage.removeItem('auth_token');
      EncryptedStorage.removeItem('user_id');
    }
    return Promise.reject(err);
  },
);

export default api;
