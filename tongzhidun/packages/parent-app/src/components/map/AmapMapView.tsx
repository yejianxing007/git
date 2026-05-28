import React, { useEffect } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { AMapSdk, MapView } from 'react-native-amap3d';
import { mapConfig, isAmapProvider } from '../../config/amap';

type Props = {
  latitude?: number;
  longitude?: number;
  zoom?: number;
  onPress?: (coordinate: { latitude: number; longitude: number }) => void;
};

const DEFAULT_LAT = 39.9042;
const DEFAULT_LNG = 116.4074;

export function AmapMapView({
  latitude = DEFAULT_LAT,
  longitude = DEFAULT_LNG,
  zoom = 15,
  onPress,
}: Props) {
  const hasKey =
    Platform.OS === 'android'
      ? Boolean(mapConfig.amap.androidKey)
      : Boolean(mapConfig.amap.iosKey);

  useEffect(() => {
    if (!isAmapProvider || !hasKey) return;
    const key = Platform.OS === 'android' ? mapConfig.amap.androidKey : mapConfig.amap.iosKey;
    if (key) AMapSdk.init(key);
  }, [hasKey]);

  if (!isAmapProvider) {
    return (
      <View style={styles.placeholder}>
        <Text>当前 MAP_PROVIDER={mapConfig.provider}，请使用高德或切换配置</Text>
      </View>
    );
  }

  if (!hasKey) {
    return (
      <View style={styles.placeholder}>
        <Text>请在 packages/parent-app/.env 中配置 AMAP_ANDROID_KEY / AMAP_IOS_KEY</Text>
        <Text style={styles.placeholderHint}>配置后执行 npm run parent:android 重新安装</Text>
      </View>
    );
  }

  return (
    <MapView
      style={styles.map}
      initialCameraPosition={{
        target: { latitude, longitude },
        zoom,
      }}
      onPress={(event) => {
        const { latitude, longitude } = event.nativeEvent;
        onPress?.({ latitude, longitude });
      }}
    />
  );
}

const styles = StyleSheet.create({
  map: { flex: 1 },
  placeholder: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    backgroundColor: '#f5f5f5',
  },
  placeholderHint: { marginTop: 8, fontSize: 12, color: '#888', textAlign: 'center' },
});
