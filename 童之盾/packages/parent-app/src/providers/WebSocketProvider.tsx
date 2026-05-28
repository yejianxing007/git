import React, { useEffect, useRef } from 'react';
import { useAuthStore, useWSStore, useMonitorStore } from '../store';
import { WSMessageType, IWSMessage } from '@tongzhidun/shared';
import { getWsUrl } from '../config/api';

/**
 * 全应用唯一 WebSocket（家长端登录后挂载）
 * 避免各 Tab 各自 connect 导致消息丢失或重复连接。
 */
export function WebSocketProvider({ children }: { children: React.ReactNode }) {
  const token = useAuthStore((s) => s.token);
  const isLoggedIn = useAuthStore((s) => s.isLoggedIn);
  const setConnected = useWSStore((s) => s.setConnected);
  const pushAppUsage = useMonitorStore((s) => s.pushAppUsage);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    if (!isLoggedIn || !token) {
      setConnected(false);
      return;
    }

    let closed = false;

    const connect = () => {
      if (closed) return;
      wsRef.current?.close();
      const ws = new WebSocket(`${getWsUrl()}?token=${token}`);
      wsRef.current = ws;

      ws.onopen = () => {
        setConnected(true);
        console.log('[WS] Parent connected');
      };

      ws.onmessage = (event) => {
        try {
          const msg: IWSMessage = JSON.parse(event.data);
          switch (msg.type) {
            case WSMessageType.PUSH_APP_USAGE:
              pushAppUsage(msg.payload as Parameters<typeof pushAppUsage>[0]);
              break;
            default:
              break;
          }
        } catch {
          // ignore
        }
      };

      ws.onclose = () => {
        setConnected(false);
        if (!closed) {
          reconnectTimer.current = setTimeout(connect, 3000);
        }
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      closed = true;
      clearTimeout(reconnectTimer.current);
      wsRef.current?.close();
      wsRef.current = null;
      setConnected(false);
    };
  }, [isLoggedIn, token, setConnected, pushAppUsage]);

  return <>{children}</>;
}
