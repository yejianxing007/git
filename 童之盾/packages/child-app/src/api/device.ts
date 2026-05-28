import { Platform as RNPlatform } from 'react-native';
import DeviceInfo from 'react-native-device-info';
import api from './index';
import EncryptedStorage from 'react-native-encrypted-storage';
import { Platform } from '@tongzhidun/shared';

/** 演示用常见应用列表（真机可后续由 UsageStats 同步替换） */
const DEMO_INSTALLED_APPS = [
  { packageName: 'com.tencent.mm', appName: '微信', category: '社交' },
  { packageName: 'com.tencent.mobileqq', appName: 'QQ', category: '社交' },
  { packageName: 'com.ss.android.ugc.aweme', appName: '抖音', category: '视频' },
  { packageName: 'com.tencent.tmgp.sgame', appName: '王者荣耀', category: '游戏' },
  { packageName: 'com.android.chrome', appName: 'Chrome', category: '工具' },
];

export async function registerChildDevice() {
  const deviceName = await DeviceInfo.getDeviceName();
  const res = (await api.post('/child-devices/register', {
    deviceName,
    platform: RNPlatform.OS === 'ios' ? Platform.IOS : Platform.ANDROID,
    installedApps: DEMO_INSTALLED_APPS,
  })) as {
    code: number;
    data?: { device: unknown; token: string };
    message?: string;
  };

  if (res.code !== 0 || !res.data?.token) {
    throw new Error(res.message ?? '设备注册失败');
  }

  await EncryptedStorage.setItem('auth_token', res.data.token);
  return res.data;
}
