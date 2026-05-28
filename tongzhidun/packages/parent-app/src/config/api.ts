import { Platform } from 'react-native';
import Config from 'react-native-config';

const PROD_API_BASE = 'https://api.tongzhidun.com/api';
const PROD_WS_URL = 'wss://api.tongzhidun.com/ws';
const DEV_PORT = 3000;

/** 开发环境默认主机：模拟器用别名，真机请在 .env 设置 DEV_API_HOST */
function getDevHost(): string {
  const fromEnv = Config.DEV_API_HOST?.trim();
  if (fromEnv) return fromEnv;
  if (Platform.OS === 'android') return '10.0.2.2';
  return 'localhost';
}

function normalizeBaseUrl(url: string): string {
  return url.replace(/\/+$/, '');
}

/** REST API 根路径，含 /api 后缀，如 http://192.168.1.8:3000/api */
export function getApiBaseUrl(): string {
  const configured = Config.API_URL?.trim();
  if (configured) return normalizeBaseUrl(configured);
  if (__DEV__) {
    return `http://${getDevHost()}:${DEV_PORT}/api`;
  }
  return PROD_API_BASE;
}

/** WebSocket 地址，如 ws://192.168.1.8:3000/ws */
export function getWsUrl(): string {
  const configured = Config.WS_URL?.trim();
  if (configured) return normalizeBaseUrl(configured);
  if (__DEV__) {
    return `ws://${getDevHost()}:${DEV_PORT}/ws`;
  }
  return PROD_WS_URL;
}
