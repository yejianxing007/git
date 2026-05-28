import api from './index';
import type { IChildDevice, IAppRule, IGeoFence, IAppUsageEvent } from '@tongzhidun/shared';

export interface IChildDeviceWithStatus extends IChildDevice {
  isOnline: boolean;
  todayUsageMinutes: number;
}

export async function fetchChildDevices(): Promise<IChildDeviceWithStatus[]> {
  const res = (await api.get('/child-devices')) as {
    code: number; data: IChildDeviceWithStatus[]; message?: string;
  };
  if (res.code !== 0) throw new Error(res.message ?? '获取设备列表失败');
  return res.data;
}

export async function fetchChildDevice(id: string): Promise<IChildDeviceWithStatus> {
  const res = (await api.get(`/child-devices/${id}`)) as {
    code: number; data: IChildDeviceWithStatus; message?: string;
  };
  if (res.code !== 0) throw new Error(res.message ?? '获取设备详情失败');
  return res.data;
}
