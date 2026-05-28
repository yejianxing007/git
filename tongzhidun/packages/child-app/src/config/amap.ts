import Config from 'react-native-config';

export const mapConfig = {
  provider: (Config.MAP_PROVIDER || 'amap').toLowerCase(),
  amap: {
    androidKey: Config.AMAP_ANDROID_KEY ?? '',
    iosKey: Config.AMAP_IOS_KEY ?? '',
  },
} as const;
