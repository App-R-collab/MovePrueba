import React from 'react';
import 'react-native-url-polyfill/auto'; // <-- Añade esta línea al inicio
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import Toast from 'react-native-toast-message';

import { toastConfig } from './toastConfig';
// Screens (mantén tus rutas)
import RegisterScreen from './RegisterScreen';
import LoginScreen from './LoginScreen';
import HomeScreen from './HomeScreen'; // Keep this import
import DriverScreen from './DriverScreen';
import RideDetailScreen from './RideDetailScreen';
import RoleSelectionScreen from './RoleSelectionScreen';
import DriverOnboardingScreen from './DriverOnboardingScreen';
import TravelUserScreen from './Traveluserscreen';
import AdminScreen from './AdminScreen';

const Stack = createNativeStackNavigator();

export default function App() {
  return (
    <NavigationContainer>
      {/* Al establecer 'RoleSelection' como la ruta inicial fija, la app siempre empezará aquí. */}
      <Stack.Navigator initialRouteName="RoleSelection" screenOptions={{ headerShown: false }}>
        {/* Selección inicial */}
        <Stack.Screen name="RoleSelection" component={RoleSelectionScreen} />

        {/* Registro y login */}
        <Stack.Screen name="Register" component={RegisterScreen} />
        <Stack.Screen name="Login" component={LoginScreen} />

        {/* Pantallas de usuario */}
        <Stack.Screen name="HomeUser" component={HomeScreen} />
        <Stack.Screen name="RideDetail" component={RideDetailScreen} />
        <Stack.Screen name="TravelUserScreen" component={TravelUserScreen} />

        {/* Pantallas de conductor */}
        <Stack.Screen name="DriverScreen" component={DriverScreen} />
        <Stack.Screen name="DriverOnboarding" component={DriverOnboardingScreen} />

        {/* Pantalla de Admin */}
        <Stack.Screen name="AdminScreen" component={AdminScreen} />
      </Stack.Navigator>

      <Toast config={toastConfig} />
    </NavigationContainer>
  );
}