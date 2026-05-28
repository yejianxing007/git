import { NativeModules, Platform } from 'react-native';
import { wsService } from './WebSocketService';
import { WSMessageType, ILocation } from '@tongzhidun/shared';

/**
 * 定位上报服务
 * — 每5秒上报一次位置（符合配置的最小间隔）
 * — 配合 GeoFence 实现电子围栏告警
 */
class LocationService {
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastLocation: ILocation | null = null;

  start() {
    if (Platform.OS === 'android') {
      NativeModules.TongZhiDunBackground.startContinuousLocation();
    }

    // 定期通过 WebSocket 上报位置
    this.timer = setInterval(async () => {
      try {
        const loc = await NativeModules.TongZhiDunBackground.requestLocation();
        if (!loc) return;

        this.lastLocation = {
          latitude: loc.latitude,
          longitude: loc.longitude,
          accuracy: loc.accuracy,
          timestamp: new Date(loc.timestamp),
        };

        wsService.send({
          type: WSMessageType.LOCATION_UPDATE,
          payload: this.lastLocation,
        });
      } catch {
        // GPS 不可用时静默跳过
      }
    }, 5000); // 每5秒上报
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (Platform.OS === 'android') {
      NativeModules.TongZhiDunBackground.stopContinuousLocation();
    }
  }

  getLastLocation(): ILocation | null {
    return this.lastLocation;
  }
}

export const locationService = new LocationService();
