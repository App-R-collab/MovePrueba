// c:\Users\PLANTA\Downloads\app-movenet\DriverScreen.js

// Importamos React y hooks principales
import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Dimensions,
  ActivityIndicator,
  ScrollView,
  ImageBackground,
} from 'react-native';
import * as Location from 'expo-location';
import { FontAwesome5 } from '@expo/vector-icons';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { MapView, Marker } from './components/ConditionalMapView';
import { LinearGradient } from 'expo-linear-gradient';
import {
  useFonts,
  Orbitron_700Bold,
  Orbitron_600SemiBold,
} from '@expo-google-fonts/orbitron';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Toast from 'react-native-toast-message';
import { supabase } from './supabaseClient';

export default function DriverScreen() {
  const navigation = useNavigation();
  const [location, setLocation] = useState(null);
  const [available, setAvailable] = useState(false);
  const [rideRequests, setRideRequests] = useState([]);
  const [loadingRequests, setLoadingRequests] = useState(false);
  const [isToggling, setIsToggling] = useState(false); // Estado general para botones
  const [isAcceptingRide, setIsAcceptingRide] = useState(false);
  const [driverData, setDriverData] = useState(null);
  const locationIntervalRef = useRef(null); // 🔹 Ref para guardar el ID del intervalo
  const [windowSize, setWindowSize] = useState(Dimensions.get('window'));

  useEffect(() => {
    const subscription = Dimensions.addEventListener('change', ({ window }) => setWindowSize(window));
    return () => subscription.remove();
  }, []);

  const [fontsLoaded] = useFonts({
    Orbitron_700Bold,
    Orbitron_600SemiBold,
  });

  // Cargar datos del conductor desde Supabase
  const fetchDriverData = async () => {
    try {
      const userData = await AsyncStorage.getItem('userData');
      if (!userData) return;

      const parsed = JSON.parse(userData);
      const driverId = parsed?.user?.id;
      if (!driverId) return;

      const { data, error } = await supabase
        .from('drivers')
        .select('name, plate_number, vehicle_type, available')
        .eq('user_id', driverId)
        .single();

      if (error) {
        console.error('Error obteniendo datos del conductor:', error);
        return;
      }

      if (data) {
        setDriverData(data);
        setAvailable(data.available);
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Pedir ubicación y cargar datos
  useEffect(() => {
    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        alert('Permiso de ubicación denegado');
        return;
      }
      const loc = await Location.getCurrentPositionAsync({});
      setLocation(loc.coords);
      await fetchDriverData();
    })();
  }, []);

  // Obtener solicitudes de viaje
  const fetchRideRequests = async () => {
    if (!available) {
      setRideRequests([]);
      return;
    }
    setLoadingRequests(true);
    try {
      const { data, error } = await supabase
        .from('trips')
        .select('*, passenger:passenger_id(full_name)')
        .eq('status', 'requested');

      if (error) {
        console.error('Error fetching trips:', error);
      } else {
        const requestsWithNames = data.map((ride) => ({
          ...ride,
          passenger_name: ride.passenger?.full_name || 'Pasajero Desconocido',
        }));
        setRideRequests(requestsWithNames);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingRequests(false);
    }
  };

  // Recargar solicitudes cuando la pantalla vuelve a estar activa
  useFocusEffect(
    useCallback(() => {
      fetchRideRequests();
    }, [available])
  );

  // 🔹 SUSCRIPCIÓN A NUEVOS VIAJES EN TIEMPO REAL
  useEffect(() => {
    if (!available) return;

    const channel = supabase
      .channel('new-trip-requests')
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'trips',
          filter: 'status=eq.requested',
        },
        (payload) => {
          console.log('✅ [DRIVER] ¡Nueva solicitud de viaje recibida!', payload.new);
          setRideRequests((currentRequests) => [payload.new, ...currentRequests]);
        }
      )
      .subscribe();

    return () => supabase.removeChannel(channel);
  }, [available]);

  const handleLogout = async () => {
    try {
      await supabase.auth.signOut();
      await AsyncStorage.multiRemove(['userData', 'selectedRole']);
    } catch (e) {
      console.warn('No se pudo limpiar el almacenamiento:', e);
    }
    navigation.reset({ index: 0, routes: [{ name: 'RoleSelection' }] });
  };

  // 🔹 Cambiar entre modo pasajero / conductor
  const switchToPassenger = async () => {
    await AsyncStorage.setItem('selectedRole', 'passenger');
    navigation.reset({ index: 0, routes: [{ name: 'HomeUser' }] });
  };

  // 🔹 EFFECT PARA ENVIAR UBICACIÓN PERIÓDICAMENTE
  useEffect(() => {
    const updateLocationInDb = async () => {
      try {
        const userData = await AsyncStorage.getItem('userData');
        if (!userData) return;
        const driverId = JSON.parse(userData)?.user?.id;
        if (!driverId) return;

        const currentLocation = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
        const { latitude, longitude } = currentLocation.coords;

        const { error } = await supabase.rpc('update_driver_location', {
          p_user_id: driverId, p_lat: latitude, p_lng: longitude
        });

        if (error) console.error('🛑 [DRIVER] Error al actualizar ubicación en DB:', error.message);
        else console.log(`📍 Ubicación de conductor actualizada: ${latitude.toFixed(4)}, ${longitude.toFixed(4)}`);
      } catch (err) {
        if (err.code !== 'E_LOCATION_TIMEOUT') {
          console.error('Error en el proceso de actualización de ubicación:', err);
        }
      }
    };

    if (available) {
      updateLocationInDb();
      locationIntervalRef.current = setInterval(updateLocationInDb, 15000);
      console.log('▶️ Iniciando envío de ubicación de conductor...');
    } else {
      if (locationIntervalRef.current) {
        clearInterval(locationIntervalRef.current);
        console.log('⏹️ Deteniendo envío de ubicación de conductor.');
      }
    }

    return () => {
      if (locationIntervalRef.current) {
        clearInterval(locationIntervalRef.current);
      }
    };
  }, [available]);

  // 🔹 FUNCIÓN PARA CAMBIAR DISPONIBILIDAD
  const toggleAvailability = async () => {
    if (isToggling) return;
    setIsToggling(true);

    try {
      const newAvailability = !available;
      const userData = await AsyncStorage.getItem('userData');
      if (!userData) throw new Error('No se encontraron datos de usuario.');

      const parsed = JSON.parse(userData);
      const driverId = parsed?.user?.id;
      if (!driverId) throw new Error('No se pudo obtener el ID del conductor.');

      const { error } = await supabase
        .from('drivers')
        .update({ available: newAvailability })
        .eq('user_id', driverId);

      if (error) {
        console.error('🛑 [DRIVER] Error al cambiar disponibilidad en DB:', error.message);
        throw error;
      }

      setAvailable(newAvailability);
      const statusMessage = `Ahora estás ${newAvailability ? 'Conectado' : 'Desconectado'}`;
      console.log(`✅ [DRIVER] Estado cambiado a: ${statusMessage}`);
      Toast.show({ type: 'info', text1: statusMessage });
    } catch (err) {
      console.error('Error al cambiar disponibilidad:', err);
      Toast.show({ type: 'error', text1: 'Error', text2: 'No se pudo cambiar tu estado.' });
    } finally {
      setIsToggling(false);
    }
  };

  // 🔹 FUNCIÓN PARA ACEPTAR UN VIAJE (versión corregida)
  const handleAcceptRide = async (ride) => {
    if (isAcceptingRide) return; // evita doble tap
    setIsAcceptingRide(true);

    console.log('1. [handleAcceptRide] Iniciando proceso para aceptar viaje ID:', ride.id);
    try {
      // 1. Obtener el UUID del usuario autenticado (auth.users.id)
      const userData = await AsyncStorage.getItem('userData');
      if (!userData) throw new Error('No se encontraron datos de usuario.');
      const userAuthId = JSON.parse(userData)?.user?.id;
      if (!userAuthId) throw new Error('No se pudo obtener el ID de autenticación del conductor.');
      console.log('2. [handleAcceptRide] userAuthId:', userAuthId);

      // 2. Buscar el driver_id en la tabla "drivers" usando user_id
      const { data: driverRecord, error: driverError } = await supabase
        .from('drivers')
        .select('id')
        .eq('user_id', userAuthId)
        .single();

      if (driverError || !driverRecord) {
        throw new Error('No se encontró el registro del conductor en la tabla drivers.');
      }

      const driverDbId = driverRecord.id; // ✅ este es el que necesita trips.driver_id
      console.log('3. [handleAcceptRide] driverDbId:', driverDbId);

      // 3. Llamar al RPC accept_trip con el driverDbId correcto
      const { data, error } = await supabase.rpc('accept_trip', {
        p_trip_id: ride.id,
        p_driver_id: driverDbId,
      });

      console.log('4. [handleAcceptRide] Respuesta de RPC:', { data, error });

      if (error) {
        console.error('5. [handleAcceptRide] Error en RPC:', error);
        Toast.show({
          type: 'error',
          text1: 'Error',
          text2: error.message || 'No se pudo aceptar el viaje',
        });
        return;
      }

      if (!data?.success) {
        Toast.show({
          type: 'error',
          text1: 'Viaje no disponible',
          text2: data?.message || 'Otro conductor ya tomó este viaje',
        });
        return;
      }

      // ✅ Caso éxito → navegar a RideDetailScreen
      Toast.show({
        type: 'success',
        text1: 'Viaje aceptado',
        text2: 'Has sido asignado a este viaje 🚖',
      });

      // Navegamos mezclando datos y pasando la ubicación actual
      navigation.navigate('RideDetail', { ride: { ...ride, ...data.trip }, driverLocation: location });

    } catch (err) {
      console.error('6. [handleAcceptRide] Error general:', err);
      Toast.show({ type: 'error', text1: 'Error inesperado', text2: err.message });
    } finally {
      setIsAcceptingRide(false); // 🔓 liberamos bloqueo
    }
  };

  if (!fontsLoaded || !location || !driverData) {
    return <ActivityIndicator size="large" color="#00faff" style={{ flex: 1, backgroundColor: '#000' }} />;
  }

  return (
    <ImageBackground
      source={require('./assets/background-grid.png')}
      style={[styles.background, { width: windowSize.width, height: windowSize.height }]}
      resizeMode="cover"
      imageStyle={{ opacity: 0.3 }}
    >
      <View style={styles.wrapper}>
        <LinearGradient colors={['#0000', '#000A']} start={{ x: 0.5, y: 0 }} end={{ x: 0.5, y: 1 }} style={StyleSheet.absoluteFill} pointerEvents="none" />

      <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
        <Text style={styles.header}>Panel del Conductor</Text>

        {/* 🔹 Menú superior */}
        <View style={styles.topMenu}>
          <TouchableOpacity style={styles.switchButton} onPress={switchToPassenger}>
            <Text style={styles.switchText}>🚖 Modo Pasajero</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.logoutButton} onPress={handleLogout}>
            <Text style={styles.logoutText}>Cerrar sesión</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.infoBox}>
          <Text style={styles.infoText}>🚗 {driverData.name}</Text>
          <Text style={styles.infoText}>Placa: {driverData.plate_number}</Text>
          <Text style={styles.infoText}>Tipo: {driverData.vehicle_type}</Text>
        </View>

        {/* --- MAPA DEL CONDUCTOR --- */}
        <View style={styles.mapContainer}>
          {location ? (
            <MapView
              style={styles.map}
              region={{
                latitude: location.latitude,
                longitude: location.longitude,
                latitudeDelta: 0.01,
                longitudeDelta: 0.01,
              }}
              showsUserLocation
            >
              <Marker coordinate={location} title="Tu ubicación">
                <FontAwesome5 name="car" size={32} color="#00faff" />
              </Marker>
            </MapView>
          ) : (
            <View style={styles.mapPlaceholder}><ActivityIndicator color="#00faff" /><Text style={styles.mapPlaceholderText}>Cargando mapa...</Text></View>
          )}
        </View>

        <TouchableOpacity
          style={[
            styles.toggleButton,
            available ? styles.toggleButtonActive : styles.toggleButtonInactive,
            isToggling && { opacity: 0.7 }
          ]}
          onPress={toggleAvailability}
          disabled={isToggling}
        >
          {isToggling ? (
            <ActivityIndicator color="#000" />
          ) : (
            <Text style={styles.toggleText}>{available ? 'Desconectarse' : 'Conectarse'}</Text>
          )}
        </TouchableOpacity>

        <View style={styles.requests}>
          <Text style={styles.sectionTitle}>Solicitudes de viaje</Text>
          {loadingRequests && (
            <ActivityIndicator size="small" color="#00faff" style={{ marginVertical: 10 }} />
          )}
          <ScrollView style={{ maxHeight: 150 }}>
            {rideRequests.length === 0 && !loadingRequests ? (
              <Text style={styles.noRequests}>No hay solicitudes activas</Text>
            ) : (
              rideRequests.map((ride) => (
                <View key={ride.id} style={styles.rideBox}>
                  <Text style={styles.requestItem}>🧍 Cliente: {ride.passenger_name}</Text>
                  <Text style={styles.requestItem}>
                    📍 Origen: {ride.origin_details.substring(0, 30)}...
                  </Text>
                  <Text style={styles.requestItem}>
                    🎯 Destino: {ride.destination_details.substring(0, 30)}...
                  </Text>
                  <TouchableOpacity
                    style={[styles.acceptButton, isAcceptingRide && { opacity: 0.6 }]}
                    onPress={() => handleAcceptRide(ride)}
                    disabled={isAcceptingRide}
                  >
                    <Text style={styles.acceptButtonText}>Aceptar Viaje</Text>
                  </TouchableOpacity>
                </View>
              ))
            )}
          </ScrollView>
        </View>
      </ScrollView>
      </View>
    </ImageBackground>
  );
}

const styles = StyleSheet.create({
  background: {
    flex: 1,
    backgroundColor: '#000',
  },
  wrapper: { flex: 1, backgroundColor: 'transparent' },
  container: {
    flex: 1,
  },
  scrollContent: { padding: 16, paddingBottom: 50 },
  header: {
    fontSize: 26,
    color: '#00faff',
    fontFamily: 'Orbitron_700Bold',
    textAlign: 'center',
    marginBottom: 12,
  },
  topMenu: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  switchButton: {
    backgroundColor: '#00faff22',
    borderWidth: 1,
    borderColor: '#00faff55',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
  },
  switchText: { color: '#00faff', fontFamily: 'Orbitron_600SemiBold', fontSize: 12 },
  logoutButton: {
    backgroundColor: '#ff6b6b22',
    borderWidth: 1,
    borderColor: '#ff6b6b55',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
  },
  logoutText: { color: '#ff6b6b', fontFamily: 'Orbitron_600SemiBold', fontSize: 12 },
  infoBox: {
    backgroundColor: '#111',
    padding: 16,
    borderRadius: 16,
    borderColor: '#00faff33',
    borderWidth: 1,
    marginBottom: 12,
  },
  infoText: { color: '#fff', fontFamily: 'Orbitron_600SemiBold', fontSize: 14 },
  toggleButton: { padding: 14, borderRadius: 16, alignItems: 'center', marginBottom: 12 },
  toggleButtonInactive: {
    backgroundColor: '#00faff',
  },
  toggleButtonActive: {
    backgroundColor: '#ff6b6b', // Un color diferente para indicar "Desconectarse"
  },
  toggleText: { color: '#000', fontFamily: 'Orbitron_700Bold' },
  requests: { marginTop: 12 },
  sectionTitle: { color: '#00faff', fontFamily: 'Orbitron_700Bold', marginBottom: 8 },
  noRequests: { color: '#fff', fontFamily: 'Orbitron_600SemiBold', textAlign: 'center' },
  rideBox: {
    backgroundColor: '#111',
    borderRadius: 12,
    padding: 10,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#00faff22',
  },
  requestItem: { color: '#fff', fontFamily: 'Orbitron_600SemiBold', fontSize: 12 },
  acceptButton: {
    backgroundColor: '#00faff',
    paddingVertical: 8,
    borderRadius: 8,
    marginTop: 8,
    alignItems: 'center',
  },
  acceptButtonText: {
    color: '#000',
    fontFamily: 'Orbitron_700Bold',
  },
  // --- ESTILOS PARA EL MAPA ---
  mapContainer: {
    height: 250,
    width: '100%',
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#00faff55',
    marginBottom: 12,
  },
  map: {
    width: '100%',
    height: '100%',
  },
  mapPlaceholder: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(10, 25, 40, 0.85)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  mapPlaceholderText: {
    color: '#00faff',
    marginTop: 10,
    fontFamily: 'Orbitron_600SemiBold',
    fontSize: 12,
  },
});
