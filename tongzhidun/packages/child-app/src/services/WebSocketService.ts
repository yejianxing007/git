import { Platform } from 'react-native';
import EncryptedStorage from 'react-native-encrypted-storage';
import { IWSMessage, WSMessageType, IAppRule } from '@tongzhidun/shared';
import { useRuleStore } from '../store';
import { getWsUrl } from '../config/api';
import { Native } from '../nativeModules';

class WebSocketService {
  private ws: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;

  async connect() {
    const token = await EncryptedStorage.getItem('auth_token');
    if (!token) return;

    if (this.ws) {
      this.ws.onclose = null;
      this.ws.onerror = null;
      this.ws.close();
      this.ws = null;
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    this.ws = new WebSocket(`${getWsUrl()}?token=${token}`);

    this.ws.onopen = () => {
      console.log('[WS] Child connected');
      this.startHeartbeat();
    };

    this.ws.onmessage = (event) => {
      try {
        const msg: IWSMessage = JSON.parse(event.data);
        this.handleMessage(msg);
      } catch {}
    };

    this.ws.onclose = () => {
      this.stopHeartbeat();
      this.scheduleReconnect();
    };

    this.ws.onerror = () => {
      this.ws?.close();
    };
  }

  private handleMessage(msg: IWSMessage) {
    switch (msg.type) {
      case WSMessageType.APPLY_RULE:
        // 家长推送了新规则 → 立即生效
        useRuleStore.getState().addRule(msg.payload as IAppRule);
        // 通知原生层更新拦截列表
        if (Platform.OS === 'android') {
          Native.applyRule(JSON.stringify(msg.payload)).catch(() => {});
        }
        break;

      case WSMessageType.REMOVE_RULE:
        useRuleStore.getState().removeRule(
          (msg.payload as { ruleId: string; packageName: string }).packageName
        );
        break;

      case WSMessageType.REQUEST_LOCATION:
        // 家长请求位置 → 触发原生定位
        Native.requestLocation().catch(() => {});
        break;

      default:
        break;
    }
  }

  private startHeartbeat() {
    this.heartbeatTimer = setInterval(() => {
      if (this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({
          type: WSMessageType.DEVICE_HEARTBEAT,
          payload: { timestamp: Date.now() },
        }));
      }
    }, 25_000);
  }

  private stopHeartbeat() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private scheduleReconnect() {
    if (this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, 3000);
  }

  send(msg: Partial<IWSMessage>) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({
        ...msg,
        timestamp: Date.now(),
        seq: Math.floor(Math.random() * 1e9),
      }));
    }
  }

  disconnect() {
    this.stopHeartbeat();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
    }
    this.ws?.close();
  }
}

export const wsService = new WebSocketService();
