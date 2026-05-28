declare module 'react-native-config' {
  export interface NativeConfig {
    /** 开发用：电脑局域网 IP，真机调试必填，如 192.168.1.8 */
    DEV_API_HOST?: string;
    /** 完整 API 根地址（含 /api），优先级高于 DEV_API_HOST */
    API_URL?: string;
    /** 完整 WebSocket 地址，如 ws://192.168.1.8:3000/ws */
    WS_URL?: string;
    MAP_PROVIDER?: string;
    AMAP_ANDROID_KEY?: string;
    AMAP_IOS_KEY?: string;
    GOOGLE_MAPS_API_KEY?: string;
    BAIDU_ANDROID_KEY?: string;
    BAIDU_IOS_KEY?: string;
  }

  export const Config: NativeConfig;
  export default Config;
}
