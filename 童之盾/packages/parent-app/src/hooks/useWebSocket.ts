import { useEffect, useRef, useCallback } from 'react';
import { useAuthStore, useWSStore } from '../store';
import { WSMessageType, IWSMessage, IAppUsageEvent, ILocation } from '@tongzhidun/shared';
import { getWsUrl } from '../config/api';

type MessageHandler = (msg: IWSMessage) => void;

export function useWebSocket(handlers?: {
  onAppUsage?: (e: IAppUsageEvent & { childId: string }) => void;
  onLocation?: (loc: ILocation & { childId: string }) => void;
  onChildOnlineStatus?: (data: { childId: string; isOnline: boolean }) => void;
}) {
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout>>();
  const token = useAuthStore((s) => s.token);
  const setConnected = useWSStore((s) => s.setConnected);

  const connect = useCallback(() => {
    if (!token) return;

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
            handlers?.onAppUsage?.(msg.payload as any);
            break;
          case WSMessageType.PUSH_LOCATION:
            handlers?.onLocation?.(msg.payload as any);
            break;
          case WSMessageType.CHILD_ONLINE_STATUS:
            handlers?.onChildOnlineStatus?.(msg.payload as any);
            break;
        }
      } catch {}
    };

    ws.onclose = () => {
      setConnected(false);
      // 自动重连
      reconnectTimer.current = setTimeout(connect, 3000);
    };

    ws.onerror = () => {
      ws.close();
    };
  }, [token]);

  useEffect(() => {
    connect();
    return () => {
      clearTimeout(reconnectTimer.current);
      wsRef.current?.close();
    };
  }, [connect]);

  return wsRef;
}
