import React, { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import EncryptedStorage from 'react-native-encrypted-storage';
import { RootNavigator } from './navigation/RootNavigator';
import { BackgroundService } from './services/BackgroundService';
import { wsService } from './services/WebSocketService';
import { locationService } from './services/LocationService';
import { appMonitorService } from './services/AppMonitorService';
import { startGuardianServices } from './services/bootstrap';
import { useAuthStore } from './store';
import { STORAGE_KEYS } from './constants/storage';

export default function App() {
  const isLoggedIn = useAuthStore((s) => s.isLoggedIn);
  const login = useAuthStore((s) => s.login);
  const [booting, setBooting] = useState(true);
  const [setupComplete, setSetupComplete] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const token = await EncryptedStorage.getItem(STORAGE_KEYS.AUTH_TOKEN);
        const userId = await EncryptedStorage.getItem(STORAGE_KEYS.USER_ID);
        const done = await EncryptedStorage.getItem(STORAGE_KEYS.DEVICE_SETUP_COMPLETE);
        const isSetup = done === '1';
        setSetupComplete(isSetup);

        if (token && userId) {
          login(token, userId);
          if (isSetup) {
            await startGuardianServices();
          }
        }
      } finally {
        setBooting(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (!isLoggedIn) {
      wsService.disconnect();
      locationService.stop();
      appMonitorService.stop();
      BackgroundService.stop();
    }
  }, [isLoggedIn]);

  if (booting) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" color="#4CAF50" />
      </View>
    );
  }

  return (
    <NavigationContainer>
      <RootNavigator isLoggedIn={isLoggedIn} setupComplete={setupComplete} />
    </NavigationContainer>
  );
}
