// c:\Users\PLANTA\Downloads\app-movenet\RideDetailScreen.js

import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Dimensions,
  ActivityIndicator,
  TouchableOpacity,
  Alert,
  ScrollView,
} from 'react-native';
import { useRoute, useNavigation, useFocusEffect } from '@react-navigation/native';
import { MapView, Marker, Polyline } from './components/ConditionalMapView';
import { FontAwesome5 } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Line } from 'react-native-svg';
import {
  useFonts,
  Orbitron_700Bold,
  Orbitron_600SemiBold,
} from '@expo-google-fonts/orbitron';
import { supabase } from './supabaseClient';
import AsyncStorage from '@react-native-async-storage/async-storage';

const { width, height } = Dimensions.get('window');

export default function RideDetailScreen() {
  const route = useRoute();
  const navigation = useNavigation();
  const { ride: initialRide } = route.params || {};

  const [ride, setRide] = useState(initialRide || {});
  const [currentUserRole, setCurrentUserRole] = useState(null);
  const [driverLocation, setDriverLocation] = useState(route.params?.driverLocation || null);
  const [passengerLocation, setPassengerLocation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [passengerDetails, setPassengerDetails] = useState(null);

  const mapRef = React.useRef(null);

  const [fontsLoaded] = useFonts({
    Orbitron_700Bold,
    Orbitron_600SemiBold,
  });

  // Obtener rol del usuario
  useEffect(() => {
    const fetchUserRole = async () => {
      try {
        const role = await AsyncStorage.getItem('selectedRole');
        setCurrentUserRole(role || 'passenger');
      } catch {
        setCurrentUserRole('passenger');
      }
    };
    fetchUserRole();
  }, []);

  const getPassengerData = async () => {
    if (!ride?.id) {
      setLoading(false);
      return;
    }

    const { data, error } = await supabase
      .from('trips')
      .select(`
      id,
      passenger_id,
      passenger:passenger_id (
        id,
        full_name,
        avatar_url,
        role
      )
    `)
      .eq('id', ride.id)
      .single();

    if (error) {
      console.error("Error obteniendo pasajero:", error);
      return;
    }

    if (data?.passenger) {
      setPassengerDetails(data.passenger);
    }
  };

  // Suscripción a cambios de viaje y ubicaciones
  useFocusEffect(
    React.useCallback(() => {
      if (!ride?.id || !currentUserRole) {
        setLoading(false);
        return;
      }

      const tripSubscription = supabase
        .channel(`trip-details-${ride.id}`)
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'trips', filter: `id=eq.${ride.id}` },
          (payload) => {
            setRide((current) => ({ ...current, ...payload.new }));
            if (['completed', 'cancelled'].includes(payload.new.status)) {
              Alert.alert('Viaje finalizado', 'El estado del viaje ha cambiado.');
              navigation.navigate(currentUserRole === 'driver' ? 'DriverScreen' : 'HomeUser');
            }
          }
        ).subscribe();

      let driverLocationSubscription;
      if (currentUserRole === 'passenger' && ride.driver_id) {
        driverLocationSubscription = supabase
          .channel(`driver-location-${ride.driver_id}`)
          .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'drivers', filter: `id=eq.${ride.driver_id}` },
            (payload) => {
              const { current_lat, current_lng } = payload.new;
              if (current_lat && current_lng) {
                setDriverLocation({ latitude: current_lat, longitude: current_lng });
              }
            }
          ).subscribe();
      }

      if (ride.origin_lat && ride.origin_lng) {
        setPassengerLocation({ latitude: ride.origin_lat, longitude: ride.origin_lng });
      }

      const getInitialDriverLocation = async () => {
        if (!ride.driver_id) { setLoading(false); return; }
        if (!driverLocation) {
          const { data } = await supabase.from('drivers').select('current_lat, current_lng').eq('id', ride.driver_id).single();
          if (data && data.current_lat) {
            setDriverLocation({ latitude: data.current_lat, longitude: data.current_lng });
          }
        }
        setLoading(false);
      };

      getInitialDriverLocation();
      getPassengerData(); // 👈 nuevo

      return () => {
        supabase.removeChannel(tripSubscription);
        if (driverLocationSubscription) supabase.removeChannel(driverLocationSubscription);
      };
    }, [ride?.id, currentUserRole])
  );

  // Centrar mapa en todos los puntos
  useEffect(() => {
    if (!mapRef.current) return;
    const points = [];
    if (driverLocation) points.push(driverLocation);
    if (passengerLocation) points.push(passengerLocation);
    if (ride.destination_lat && ride.destination_lng) points.push({ latitude: ride.destination_lat, longitude: ride.destination_lng });

    if (points.length > 0) {
      mapRef.current.fitToCoordinates(points, {
        edgePadding: { top: 100, right: 50, bottom: 150, left: 50 },
        animated: true,
      });
    }
  }, [driverLocation, passengerLocation, ride]);

  const handleAction = async (newStatus) => {
    Alert.alert(
      `Confirmar ${newStatus === 'completed' ? 'finalización' : 'cancelación'}`,
      `¿Estás seguro de que quieres ${newStatus === 'completed' ? 'finalizar' : 'cancelar'} el viaje?`,
      [
        { text: 'No' },
        {
          text: 'Sí',
          onPress: async () => {
            const { error } = await supabase.from('trips').update({ status: newStatus }).eq('id', ride.id);
            if (error) Alert.alert('Error', 'No se pudo actualizar el viaje.');
          },
        },
      ]
    );
  };

  const truncateText = (text, length = 35) => {
    return text?.length > length ? text.substring(0, length) + '...' : text;
  };

  if (loading || !fontsLoaded || !currentUserRole) {
    return <ActivityIndicator size="large" color="#00faff" style={{ flex: 1, backgroundColor: '#000' }} />;
  }

  if (!ride) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorText}>No se encontró información del viaje.</Text>
      </View>
    );
  }

  // Línea recta de origen a destino
  const routeOrigin = passengerLocation;
  const routeDestination = ride.destination_lat && ride.destination_lng
    ? { latitude: ride.destination_lat, longitude: ride.destination_lng }
    : null;

  // --- DEBUGGING (Punto 1 de GPT) ---
  console.log('--- Coordenadas para el mapa ---');
  console.log('📍 Pasajero (Origen):', passengerLocation);
  console.log('🚗 Conductor:', driverLocation);
  console.log('🏁 Destino:', routeDestination);

  return (
    <View style={styles.wrapper}>
      <LinearGradient colors={['#000', '#0a0a0a', '#000']} style={StyleSheet.absoluteFill}>
        <Svg height={height} width={width} style={{ position: 'absolute' }}>
          {Array.from({ length: 20 }, (_, i) => (
            <Line key={`h-${i}`} x1="0" y1={(height / 20) * i} x2={width} y2={(height / 20) * i} stroke="#00faff11" strokeWidth="1" />
          ))}
          {Array.from({ length: 20 }, (_, i) => (
            <Line key={`v-${i}`} x1={(width / 20) * i} y1="0" x2={(width / 20) * i} y2={height} stroke="#00faff11" strokeWidth="1" />
          ))}
        </Svg>
      </LinearGradient>

      <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
        <Text style={styles.header}>Viaje en curso 🚖</Text>

        {/* --- Tarjeta de Información del Cliente --- */}
        <View style={styles.infoCard}>
          <Text style={styles.infoTitle}>Información del Cliente</Text>
          {passengerDetails ? (
            <View style={styles.passengerDetailsContainer}>
              <View style={styles.passengerAvatar}>
                <FontAwesome5 name="user-circle" size={30} color="#00faff" />
              </View>
              <View style={styles.passengerTextContainer}>
                <Text style={styles.passengerName}>{passengerDetails.full_name}</Text>
                <Text style={styles.passengerSubtext}>Pasajero</Text>
              </View>
            </View>
          ) : (
            <Text style={styles.infoText}>Cargando datos del cliente...</Text>
          )}
        </View>

        {/* --- Tarjeta de Detalles del Viaje --- */}
        <View style={styles.detailBox}>
          <View style={styles.statusContainer}>
            <Text style={styles.label}>Estado del Viaje:</Text>
            <Text style={styles.statusText}>{ride.status}</Text>
          </View>
          <Text style={styles.label} numberOfLines={1} ellipsizeMode="tail">📍 Origen: {truncateText(ride.origin_details)}</Text>
          <Text style={styles.label} numberOfLines={1} ellipsizeMode="tail">🎯 Destino: {truncateText(ride.destination_details)}</Text>
        </View>

        {/* Mapa */}
        <View style={[styles.mapContainer, { height: height * 0.4 }]}>
          <MapView
            ref={mapRef}
            style={styles.map}
            region={
              passengerLocation && routeDestination
                ? {
                    latitude: (passengerLocation.latitude + routeDestination.latitude) / 2,
                    longitude: (passengerLocation.longitude + routeDestination.longitude) / 2,
                    latitudeDelta: Math.max(
                      Math.abs(passengerLocation.latitude - routeDestination.latitude) * 1.5,
                      0.01
                    ),
                    longitudeDelta: Math.max(
                      Math.abs(passengerLocation.longitude - routeDestination.longitude) * 1.5,
                      0.01
                    ),
                  }
                : {
                    latitude: 4.60971, // Bogotá fallback
                    longitude: -74.08175,
                    latitudeDelta: 0.05,
                    longitudeDelta: 0.05,
                  }
            }
            showsUserLocation={false}
          >
            {driverLocation && (
              <Marker coordinate={driverLocation} title="Conductor">
                <FontAwesome5 name="car" size={28} color="#00faff" />
              </Marker>
            )}

            {passengerLocation && (
              <Marker coordinate={passengerLocation} title="Origen">
                <FontAwesome5 name="street-view" size={28} color="#ff6b6b" />
                {/* --- DEBUGGING (Punto 3 de GPT) --- */}
                <Text style={{ color: 'white', fontWeight: 'bold' }}>Origen</Text>
              </Marker>
            )}

            {ride.destination_lat && ride.destination_lng && (
              <Marker coordinate={{ latitude: ride.destination_lat, longitude: ride.destination_lng }} title="Destino">
                <FontAwesome5 name="flag-checkered" size={28} color="#32cd32" />
              </Marker>
            )}

            {/* Línea recta origen-destino */}
            {routeOrigin && routeDestination && (
              <Polyline
                coordinates={[routeOrigin, routeDestination]}
                strokeWidth={5}
                strokeColor="rgba(0, 250, 255, 0.7)"
              />
            )}
          </MapView>
        </View>

        {/* Botones para conductor */}
        {currentUserRole === 'driver' && (
          <View style={styles.buttonContainer}>
            {ride.status === 'accepted' && (
              <TouchableOpacity style={styles.actionButton} onPress={() => handleAction('on_the_way')}>
                <Text style={styles.buttonText}>Llegué al origen</Text>
              </TouchableOpacity>
            )}
            {ride.status === 'on_the_way' && (
              <TouchableOpacity style={styles.actionButton} onPress={() => handleAction('in_progress')}>
                <Text style={styles.buttonText}>Iniciar viaje</Text>
              </TouchableOpacity>
            )}
            {ride.status === 'in_progress' && (
              <TouchableOpacity style={styles.actionButton} onPress={() => handleAction('completed')}>
                <Text style={styles.buttonText}>Finalizar viaje</Text>
              </TouchableOpacity>
            )}
            {ride.status !== 'completed' && ride.status !== 'cancelled' && (
              <TouchableOpacity style={[styles.actionButton, styles.cancelButton]} onPress={() => handleAction('cancelled')}>
                <Text style={styles.buttonText}>Cancelar</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { flex: 1, backgroundColor: '#000' },
  container: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 60 },
  header: { fontSize: 22, fontFamily: 'Orbitron_700Bold', color: '#00faff', marginBottom: 16, textAlign: 'center' },
  detailBox: { backgroundColor: '#111', padding: 14, borderRadius: 12, borderColor: '#00faff33', borderWidth: 1, marginBottom: 16 },
  label: { color: '#fff', fontFamily: 'Orbitron_600SemiBold', fontSize: 14, marginBottom: 8, lineHeight: 20 },
  mapContainer: { borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: '#00faff22', marginBottom: 20 },
  map: { width: '100%', height: '100%' }, // Punto 2 de GPT
  buttonContainer: { flexDirection: 'column', gap: 10 },
  actionButton: { backgroundColor: '#00faff', paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  cancelButton: { backgroundColor: '#ff6b6b' },
  buttonText: { color: '#000', fontFamily: 'Orbitron_700Bold', fontSize: 16 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#000' },
  errorText: { color: '#fff' },
  infoCard: {
    backgroundColor: '#111',
    padding: 16,
    borderRadius: 12,
    borderColor: '#00faff33',
    borderWidth: 1,
    marginBottom: 16,
  },
  infoTitle: {
    color: '#00faff',
    fontFamily: 'Orbitron_700Bold',
    fontSize: 16,
    marginBottom: 12,
  },
  infoText: {
    color: '#ccc',
    fontFamily: 'Orbitron_600SemiBold',
    fontSize: 14,
  },
  passengerDetailsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  passengerAvatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#00faff1A',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
    borderWidth: 1,
    borderColor: '#00faff88',
  },
  passengerTextContainer: { flex: 1 },
  passengerName: { color: '#fff', fontFamily: 'Orbitron_700Bold', fontSize: 16 },
  passengerSubtext: { color: '#ccc', fontFamily: 'Orbitron_600SemiBold', fontSize: 13, marginTop: 2 },
  statusContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  statusText: { color: '#00faff', fontFamily: 'Orbitron_700Bold', fontSize: 15, textTransform: 'uppercase' },
});
