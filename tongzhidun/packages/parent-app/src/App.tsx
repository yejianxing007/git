import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AMapSdk } from 'react-native-amap3d';
import EncryptedStorage from 'react-native-encrypted-storage';
import { mapConfig } from './config/amap';
import { RootNavigator } from './navigation/RootNavigator';
import { WebSocketProvider } from './providers/WebSocketProvider';
import { useAuthStore } from './store';

// 尽早初始化高德（隐私合规 + Key），避免打开围栏页才 init 导致灰屏
const amapKey = Platform.OS === 'android' ? mapConfig.amap.androidKey : mapConfig.amap.iosKey;
if (amapKey) {
  AMapSdk.init(amapKey);
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: 2 },
  },
});

function AppRoot() {
  const login = useAuthStore((s) => s.login);
  const isLoggedIn = useAuthStore((s) => s.isLoggedIn);
  const [booting, setBooting] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const token = await EncryptedStorage.getItem('auth_token');
        const userId = await EncryptedStorage.getItem('user_id');
        if (token && userId) {
          login(token, userId);
        }
      } finally {
        setBooting(false);
      }
    })();
  }, []);

  if (booting) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" color="#2196F3" />
      </View>
    );
  }

  return (
    <NavigationContainer>
      {isLoggedIn ? (
        <WebSocketProvider>
          <RootNavigator isLoggedIn={isLoggedIn} />
        </WebSocketProvider>
      ) : (
        <RootNavigator isLoggedIn={isLoggedIn} />
      )}
    </NavigationContainer>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AppRoot />
    </QueryClientProvider>
  );
}
