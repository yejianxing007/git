declare module 'react-native-config' {
  export interface NativeConfig {
    DEV_API_HOST?: string;
    API_URL?: string;
    WS_URL?: string;
    MAP_PROVIDER?: string;
    AMAP_ANDROID_KEY?: string;
    AMAP_IOS_KEY?: string;
  }

  export const Config: NativeConfig;
  export default Config;
}
