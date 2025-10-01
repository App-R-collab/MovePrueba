import React, { useEffect, useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Dimensions,
  ActivityIndicator,
  ScrollView,
  Alert,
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

const { width, height } = Dimensions.get('window');

export default function TravelUserScreen() {
  const route = useRoute();
  const navigation = useNavigation();
  const { ride: initialRide } = route.params || {};

  const [ride, setRide] = useState(initialRide || {});
  const [driverLocation, setDriverLocation] = useState(null);
  const [passengerLocation, setPassengerLocation] = useState(null);
  const [driverDetails, setDriverDetails] = useState(null);
  const [loading, setLoading] = useState(true);

  const mapRef = useRef(null);

  const [fontsLoaded] = useFonts({
    Orbitron_700Bold,
    Orbitron_600SemiBold,
  });

  // Suscripción a cambios de viaje y ubicación del conductor
  useFocusEffect(
    React.useCallback(() => {
      if (!ride?.id) {
        setLoading(false);
        return;
      }

      const tripSubscription = supabase
        .channel(`trip-details-user-${ride.id}`)
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'trips', filter: `id=eq.${ride.id}` },
          (payload) => {
            setRide((current) => ({ ...current, ...payload.new }));
            if (['completed', 'cancelled'].includes(payload.new.status)) {
              Alert.alert('Viaje finalizado', `El viaje ha sido ${payload.new.status === 'completed' ? 'completado' : 'cancelado'}.`);
              navigation.navigate('HomeUser');
            }
          }
        ).subscribe();

      let driverLocationSubscription;
      if (ride.driver_id) {
        driverLocationSubscription = supabase
          .channel(`driver-location-user-${ride.driver_id}`)
          .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'drivers', filter: `id=eq.${ride.driver_id}` },
            (payload) => {
              const { current_lat, current_lng } = payload.new;
              if (current_lat && current_lng) {
                setDriverLocation({ latitude: current_lat, longitude: current_lng });
              }
            }
          )
          .subscribe();
      }

      if (ride.origin_lat && ride.origin_lng) {
        setPassengerLocation({ latitude: ride.origin_lat, longitude: ride.origin_lng });
      }

      const getDriverData = async () => {
        if (!ride?.id) {
          setLoading(false);
          return;
        }

        const { data, error } = await supabase
          .from('trips')
          .select(`
            id,
            driver_id,
            drivers (
              id,
              name,
              plate_number,
              vehicle_type
            )
          `)
          .eq('id', ride.id)
          .single();

        if (error) {
          console.error("Error obteniendo conductor:", error);
          setLoading(false);
          return;
        }

        console.log("Trip con conductor:", data);

        if (data?.drivers) {
          setDriverDetails(data.drivers);
        }
        setLoading(false); // 👈 importante para desbloquear la pantalla
      };

      getDriverData();

      return () => {
        supabase.removeChannel(tripSubscription);
        if (driverLocationSubscription) supabase.removeChannel(driverLocationSubscription);
      };
    }, [ride?.id])
  );

  // Centrar mapa en todos los puntos
  useEffect(() => {
    if (!mapRef.current) return;
    const points = [];
    if (driverLocation) points.push(driverLocation);
    if (passengerLocation) points.push(passengerLocation);
    if (ride.destination_lat && ride.destination_lng) points.push({ latitude: ride.destination_lat, longitude: ride.destination_lng });

    if (points.length > 1) {
      mapRef.current.fitToCoordinates(points, {
        edgePadding: { top: 100, right: 50, bottom: 50, left: 50 },
        animated: true,
      });
    }
  }, [driverLocation, passengerLocation, ride]);

  const truncateText = (text, length = 35) => {
    return text?.length > length ? text.substring(0, length) + '...' : text;
  };

  if (loading || !fontsLoaded) {
    return <ActivityIndicator size="large" color="#00faff" style={{ flex: 1, backgroundColor: '#000' }} />;
  }

  if (!ride?.id) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorText}>No se encontró información del viaje.</Text>
      </View>
    );
  }

  const routeOrigin = passengerLocation;
  const routeDestination = ride.destination_lat && ride.destination_lng
    ? { latitude: ride.destination_lat, longitude: ride.destination_lng }
    : null;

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
        <Text style={styles.header}>Tu viaje ha comenzado 🚀</Text>

        {/* --- Información del Conductor (Movido y Rediseñado) --- */}
        <View style={styles.infoCard}>
          <Text style={styles.infoTitle}>Conductor Asignado</Text>
          {driverDetails ? (
            <View style={styles.driverDetailsContainer}>
              <View style={styles.driverAvatar}>
                <FontAwesome5 name="user-astronaut" size={30} color="#00faff" />
              </View>
              <View style={styles.driverTextContainer}>
                <Text style={styles.driverName}>{driverDetails.name || 'No disponible'}</Text>
                <Text style={styles.driverInfoText}>
                  {driverDetails.vehicle_type || 'Vehículo'} • {driverDetails.plate_number || '---'}
                </Text>
              </View>
            </View>
          ) : (
            <Text style={styles.infoText}>Buscando conductor...</Text>
          )}
        </View>

        <View style={styles.detailBox}>
          <Text style={styles.label}>Estado: <Text style={{ color: '#00faff' }}>{ride.status}</Text></Text>
          <Text style={styles.label} numberOfLines={1} ellipsizeMode="tail">📍 Origen: {truncateText(ride.origin_details)}</Text>
          <Text style={styles.label} numberOfLines={1} ellipsizeMode="tail">🎯 Destino: {truncateText(ride.destination_details)}</Text>
        </View>

        <View style={[styles.mapContainer, { height: height * 0.45 }]}>
          <MapView ref={mapRef} style={styles.map}>
            {driverLocation && (
              <Marker coordinate={driverLocation} title="Conductor">
                <FontAwesome5 name="car" size={28} color="#00faff" />
              </Marker>
            )}

            {passengerLocation && (
              <Marker coordinate={passengerLocation} title="Tu ubicación">
                <FontAwesome5 name="street-view" size={28} color="#ff6b6b" />
              </Marker>
            )}

            {routeDestination && (
              <Marker coordinate={routeDestination} title="Destino">
                <FontAwesome5 name="flag-checkered" size={28} color="#32cd32" />
              </Marker>
            )}

            {routeOrigin && routeDestination && (
              <Polyline
                coordinates={[routeOrigin, routeDestination]}
                strokeWidth={5}
                strokeColor="rgba(0, 250, 255, 0.7)"
              />
            )}
          </MapView>
        </View>

      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { flex: 1, backgroundColor: '#000' },
  container: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 50 },
  header: { fontSize: 22, fontFamily: 'Orbitron_700Bold', color: '#00faff', marginBottom: 16, textAlign: 'center' },
  detailBox: { backgroundColor: '#111', padding: 14, borderRadius: 12, borderColor: '#00faff33', borderWidth: 1, marginBottom: 16 },
  label: { color: '#fff', fontFamily: 'Orbitron_600SemiBold', fontSize: 14, marginBottom: 8, lineHeight: 20 },
  mapContainer: { borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: '#00faff22', marginBottom: 20 },
  map: { width: '100%', height: '100%' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#000' },
  errorText: { color: '#fff', fontFamily: 'Orbitron_600SemiBold' },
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
    marginBottom: 8,
  },
  driverDetailsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  driverAvatar: {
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
  driverTextContainer: { flex: 1 },
  driverName: { color: '#fff', fontFamily: 'Orbitron_700Bold', fontSize: 16 },
  driverInfoText: { color: '#ccc', fontFamily: 'Orbitron_600SemiBold', fontSize: 13, marginTop: 2 },
  infoText: {
    color: '#fff',
    fontFamily: 'Orbitron_600SemiBold',
    fontSize: 14,
    lineHeight: 22,
  },
});