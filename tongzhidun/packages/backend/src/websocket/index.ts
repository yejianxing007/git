import { WebSocket, WebSocketServer } from 'ws';
import { IncomingMessage } from 'http';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { ChildDevice, AppUsageRecord } from '../models';
import {
  WSMessageType,
  IWSMessage,
  IAppUsageEvent,
  ILocation,
  UserRole,
} from '@tongzhidun/shared';

interface AuthenticatedSocket extends WebSocket {
  userId?: string;
  deviceId?: string;
  role?: UserRole;
  isAlive: boolean;
}

// parentId → Set<WebSocket>
const parentSockets = new Map<string, Set<AuthenticatedSocket>>();
// childId → WebSocket (孩子端只允许一个活跃连接)
const childSockets = new Map<string, AuthenticatedSocket>();
// deviceId → childId
const deviceToChild = new Map<string, string>();

class WSManager {
  private wss!: WebSocketServer;

  init(server: any) {
    this.wss = new WebSocketServer({ server, path: '/ws' });

    this.wss.on('connection', (ws: AuthenticatedSocket, req: IncomingMessage) => {
      ws.isAlive = true;

      // 从 URL 参数提取 token
      const url = new URL(req.url || '/', `http://${req.headers.host}`);
      const token = url.searchParams.get('token');

      if (!token) {
        ws.close(4001, 'Missing auth token');
        return;
      }

      try {
        const payload = jwt.verify(token, config.jwtSecret) as {
          userId: string;
          deviceId?: string;
          role: UserRole;
        };

        ws.userId = payload.userId;
        ws.deviceId = payload.deviceId;
        ws.role = payload.role;

        if (payload.role === UserRole.PARENT) {
          this.addParentSocket(payload.userId, ws);
        } else if (payload.role === UserRole.CHILD) {
          this.addChildSocket(payload.userId, payload.deviceId || payload.userId, ws);
        }

        ws.send(this.buildMessage(WSMessageType.AUTH, { success: true }));
      } catch {
        ws.close(4002, 'Invalid token');
        return;
      }

      ws.on('message', (raw) => this.handleMessage(ws, raw.toString()));

      ws.on('pong', () => {
        ws.isAlive = true;
      });

      ws.on('close', () => {
        this.removeSocket(ws);
      });
    });

    // 心跳检测
    const heartbeat = setInterval(() => {
      this.wss.clients.forEach((client) => {
        const ws = client as AuthenticatedSocket;
        if (!ws.isAlive) {
          ws.terminate();
          this.removeSocket(ws);
          return;
        }
        ws.isAlive = false;
        ws.ping();
      });
    }, config.ws.heartbeatInterval);

    this.wss.on('close', () => clearInterval(heartbeat));

    console.log('[WebSocket] Server initialized on path /ws');
  }

  // ==================== Socket 管理 ====================

  private addParentSocket(userId: string, ws: AuthenticatedSocket) {
    if (!parentSockets.has(userId)) {
      parentSockets.set(userId, new Set());
    }
    parentSockets.get(userId)!.add(ws);
    console.log(`[WS] Parent ${userId} connected (${parentSockets.get(userId)!.size} sessions)`);
  }

  private addChildSocket(childId: string, deviceId: string, ws: AuthenticatedSocket) {
    // 踢掉旧连接
    const old = childSockets.get(childId);
    if (old) {
      old.close(4003, 'Replaced by new connection');
    }
    childSockets.set(childId, ws);
    deviceToChild.set(deviceId, childId);

    // 更新设备在线状态
    ChildDevice.updateOne(
      { _id: deviceId },
      { lastOnlineAt: new Date(), isBackgroundServiceRunning: true }
    ).exec().catch(() => {});

    // 通知家长：孩子上线
    this.notifyChildOnlineStatus(childId, true);

    console.log(`[WS] Child ${childId} (device: ${deviceId}) connected`);
  }

  private removeSocket(ws: AuthenticatedSocket) {
    if (!ws.userId) return;

    if (ws.role === UserRole.PARENT) {
      const set = parentSockets.get(ws.userId);
      if (set) {
        set.delete(ws);
        if (set.size === 0) parentSockets.delete(ws.userId);
      }
    } else if (ws.role === UserRole.CHILD) {
      childSockets.delete(ws.userId);
      if (ws.deviceId) deviceToChild.delete(ws.deviceId);

      // 更新设备离线
      if (ws.deviceId) {
        ChildDevice.updateOne(
          { _id: ws.deviceId },
          { isBackgroundServiceRunning: false }
        ).exec().catch(() => {});
      }

      // 通知家长：孩子下线
      this.notifyChildOnlineStatus(ws.userId, false);
    }
  }

  // ==================== 消息处理 ====================

  private handleMessage(ws: AuthenticatedSocket, raw: string) {
    try {
      const msg: IWSMessage = JSON.parse(raw);

      switch (msg.type) {
        case WSMessageType.APP_USAGE_EVENT:
          this.handleAppUsageEvent(ws, msg.payload as IAppUsageEvent);
          break;

        case WSMessageType.LOCATION_UPDATE:
          this.handleLocationUpdate(ws, msg.payload as ILocation);
          break;

        case WSMessageType.DEVICE_HEARTBEAT:
          ws.isAlive = true;
          break;

        default:
          break;
      }
    } catch {
      // 忽略解析失败的消息
    }
  }

  // ==================== 业务处理 ====================

  private async handleAppUsageEvent(ws: AuthenticatedSocket, event: IAppUsageEvent) {
    if (!ws.userId) return;

    const deviceId = ws.deviceId ?? ws.userId;

    if (event.eventType === 'opened') {
      AppUsageRecord.create({
        deviceId,
        childId: ws.userId,
        packageName: event.packageName,
        appName: event.appName || event.packageName,
        startTime: new Date(event.timestamp),
      }).catch(() => {});
    } else if (event.eventType === 'closed' && event.duration) {
      AppUsageRecord.findOneAndUpdate(
        { childId: ws.userId, packageName: event.packageName, endTime: { $exists: false } },
        { endTime: new Date(), duration: event.duration },
        { sort: { startTime: -1 } },
      ).catch(() => {});
    }

    if (ws.deviceId && event.packageName) {
      ChildDevice.findById(ws.deviceId).then((device) => {
        if (!device) return;
        const apps = device.installedApps ?? [];
        if (!apps.some((a) => a.packageName === event.packageName)) {
          device.installedApps = [
            ...apps,
            { packageName: event.packageName, appName: event.appName || event.packageName },
          ];
          device.save().catch(() => {});
        }
      }).catch(() => {});
    }

    const { Binding } = await import('../models');
    const binding = await Binding.findOne({ childId: ws.userId, isActive: true });
    if (!binding) {
      console.warn(`[WS] APP_USAGE ignored: no active binding for child ${ws.userId}`);
      return;
    }

    this.sendToParent(binding.parentId.toString(), {
      type: WSMessageType.PUSH_APP_USAGE,
      payload: {
        ...event,
        childId: ws.userId,
        deviceId: ws.deviceId ?? deviceId,
      },
    });
  }

  private async handleLocationUpdate(ws: AuthenticatedSocket, location: ILocation) {
    if (!ws.userId) return;

    const { Binding } = await import('../models');
    const binding = await Binding.findOne({ childId: ws.userId, isActive: true });
    if (!binding) return;

    this.sendToParent(binding.parentId.toString(), {
      type: WSMessageType.PUSH_LOCATION,
      payload: { ...location, childId: ws.userId },
    });
  }

  // ==================== 推送方法 ====================

  /** 给孩子端发消息 */
  sendToChild(childId: string, type: WSMessageType, payload: unknown) {
    const ws = childSockets.get(childId);
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(this.buildMessage(type, payload));
    }
  }

  /** 给家长端发消息 */
  sendToParent(parentId: string, message: { type: WSMessageType; payload: unknown }) {
    const sockets = parentSockets.get(parentId);
    if (!sockets) return;
    const data = JSON.stringify(this.buildMessage(message.type, message.payload));
    for (const ws of sockets) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(data);
      }
    }
  }

  /** 通知家长孩子上线/下线 */
  private async notifyChildOnlineStatus(childId: string, isOnline: boolean) {
    const { Binding } = await import('../models');
    const binding = await Binding.findOne({ childId, isActive: true });
    if (!binding) return;

    this.sendToParent(binding.parentId.toString(), {
      type: WSMessageType.CHILD_ONLINE_STATUS,
      payload: { childId, isOnline, timestamp: Date.now() },
    });
  }

  // ==================== 工具方法 ====================

  private buildMessage(type: WSMessageType, payload: unknown): string {
    return JSON.stringify({
      type,
      payload,
      timestamp: Date.now(),
      seq: Math.floor(Math.random() * 1e9),
    });
  }

  /** 获取孩子端是否在线 */
  isChildOnline(childId: string): boolean {
    const ws = childSockets.get(childId);
    return ws !== undefined && ws.readyState === WebSocket.OPEN;
  }

  /** 获取在线设备列表 */
  getOnlineChildren(): string[] {
    return Array.from(childSockets.keys());
  }
}

export const wsManager = new WSManager();
