import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { DashboardScreen } from '../screens/dashboard/DashboardScreen';
import { ChildMonitorScreen } from '../screens/childMonitor/ChildMonitorScreen';
import { AppControlScreen } from '../screens/appControl/AppControlScreen';
import { GeoFenceScreen } from '../screens/geoFence/GeoFenceScreen';
import { SettingsScreen } from '../screens/settings/SettingsScreen';

const Tab = createBottomTabNavigator();

export function MainTabs() {
  return (
    <Tab.Navigator screenOptions={{ headerShown: false }}>
      <Tab.Screen
        name="Dashboard"
        component={DashboardScreen}
        options={{ tabBarLabel: '概览' }}
      />
      <Tab.Screen
        name="ChildMonitor"
        component={ChildMonitorScreen}
        options={{ tabBarLabel: '实时监控' }}
      />
      <Tab.Screen
        name="AppControl"
        component={AppControlScreen}
        options={{ tabBarLabel: '应用管控' }}
      />
      <Tab.Screen
        name="GeoFence"
        component={GeoFenceScreen}
        options={{ tabBarLabel: '安全围栏' }}
      />
      <Tab.Screen
        name="Settings"
        component={SettingsScreen}
        options={{ tabBarLabel: '设置' }}
      />
    </Tab.Navigator>
  );
}
