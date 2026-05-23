/**
 * App.tsx — Entry point de la app mobile Simón Movilidad.
 *
 * Configura React Navigation con dos pantallas:
 * - Login → pantalla de autenticación
 * - Dashboard → panel principal de flota (requiere auth)
 */

import React from 'react';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import LoginScreen from './src/screens/LoginScreen';
import DashboardScreen from './src/screens/DashboardScreen';

// ─── Tipos de navegación ──────────────────────────────────────────────────────

export type RootStackParamList = {
  Login: undefined;
  Dashboard: { token: string };
};

const Stack = createNativeStackNavigator<RootStackParamList>();

// ─── Componente raíz ──────────────────────────────────────────────────────────

export default function App() {
  return (
    <NavigationContainer>
      <StatusBar style="light" backgroundColor="#0F1117" />
      <Stack.Navigator
        initialRouteName="Login"
        screenOptions={{
          headerStyle: { backgroundColor: '#1A1D27' },
          headerTintColor: '#F0F2FF',
          headerTitleStyle: { fontWeight: '600', fontSize: 16 },
          contentStyle: { backgroundColor: '#0F1117' },
          animation: 'fade',
        }}
      >
        <Stack.Screen
          name="Login"
          component={LoginScreen}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="Dashboard"
          component={DashboardScreen}
          options={{
            title: 'Simón Movilidad',
            headerBackVisible: false,
          }}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
