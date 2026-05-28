import { BackgroundService } from './BackgroundService';
import { wsService } from './WebSocketService';
import { locationService } from './LocationService';
import { appMonitorService } from './AppMonitorService';

/** 权限与设备注册完成后启动守护服务 */
export async function startGuardianServices() {
  await BackgroundService.start();
  await wsService.connect();
  locationService.start();
  appMonitorService.start();
}
