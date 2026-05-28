import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { LoginScreen } from '../screens/auth/LoginScreen';
import { RegisterScreen } from '../screens/auth/RegisterScreen';
import { PermissionScreen } from '../screens/permission/PermissionScreen';
import { SettingsScreen } from '../screens/settings/SettingsScreen';

export type RootStackParamList = {
  Login: undefined;
  Register: { role: 'parent' | 'child' };
  PermissionSetup: undefined;
  Home: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();

export function RootNavigator({
  isLoggedIn,
  setupComplete,
}: {
  isLoggedIn: boolean;
  setupComplete: boolean;
}) {
  const initialRoute = !isLoggedIn
    ? 'Login'
    : setupComplete
      ? 'Home'
      : 'PermissionSetup';

  return (
    <Stack.Navigator
      initialRouteName={initialRoute}
      screenOptions={{ headerShown: false }}
    >
      <Stack.Screen name="Login" component={LoginScreen} />
      <Stack.Screen name="Register" component={RegisterScreen} />
      <Stack.Screen name="PermissionSetup" component={PermissionScreen} />
      <Stack.Screen name="Home" component={SettingsScreen} />
    </Stack.Navigator>
  );
}
