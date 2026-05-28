import Config from 'react-native-config';

const stripEnv = (v?: string) => (v ?? '').replace(/^"|"$/g, '').trim();

/** 客户端高德 Key（由原生层注入 SDK，JS 仅用于 MAP_PROVIDER 等配置） */
export const mapConfig = {
  provider: stripEnv(Config.MAP_PROVIDER || 'amap').toLowerCase(),
  amap: {
    androidKey: stripEnv(Config.AMAP_ANDROID_KEY),
    iosKey: stripEnv(Config.AMAP_IOS_KEY),
  },
  google: {
    apiKey: Config.GOOGLE_MAPS_API_KEY ?? '',
  },
  baidu: {
    androidKey: Config.BAIDU_ANDROID_KEY ?? '',
    iosKey: Config.BAIDU_IOS_KEY ?? '',
  },
} as const;

export const isAmapProvider = mapConfig.provider === 'amap';
