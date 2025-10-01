import React, { useCallback, useEffect, useState, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ImageBackground,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  TextInput,
  Dimensions,
  ScrollView,
  FlatList,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNavigation } from '@react-navigation/native';
import * as Animatable from 'react-native-animatable';
import Toast from 'react-native-toast-message';
import {
  useFonts,
  Orbitron_600SemiBold,
  Orbitron_700Bold,
} from '@expo-google-fonts/orbitron';
import { FontAwesome5 } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Location from 'expo-location';
import axios from 'axios';
import { MapView, Marker } from './components/ConditionalMapView';
import { supabase } from './supabaseClient';

const { width, height } = Dimensions.get('window');

// --- FÓRMULA DE HAVERSINE ---
function getDistanceFromLatLonInKm(lat1, lon1, lat2, lon2) {
  const R = 6371; // Radio de la Tierra en km
  const dLat = deg2rad(lat2 - lat1);
  const dLon = deg2rad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(deg2rad(lat1)) * Math.cos(deg2rad(lat2)) *
    Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function deg2rad(deg) {
  return deg * (Math.PI / 180);
}

// --- LÓGICA DE TARIFAS ---
const TARIFA_CONFIG = {
  carro: { base: 4500, porKm: 1400 },
  moto: { base: 3000, porKm: 1100 },
  envio: { base: 3500, porKm: 900 },
  empresarial: { base: 6000, porKm: 1800 }
};

// Hook debounce
function useDebounce(value, delay) {
  const [debouncedValue, setDebouncedValue] = useState(value);
  useEffect(() => {
    const handler = setTimeout(() => setDebouncedValue(value), delay);
    return () => clearTimeout(handler);
  }, [value, delay]);
  return debouncedValue;
}

export default function HomeScreen() {
  const navigation = useNavigation();

  const [originQuery, setOriginQuery] = useState('');
  const [destinationQuery, setDestinationQuery] = useState('');
  const [originResults, setOriginResults] = useState([]);
  const [destinationResults, setDestinationResults] = useState([]);
  const [origin, setOrigin] = useState(null);
  const [destination, setDestination] = useState(null);
  const [estimatedFare, setEstimatedFare] = useState(0);
  const [currentCoords, setCurrentCoords] = useState(null);
  const [distance, setDistance] = useState(0);

  const debouncedOriginQuery = useDebounce(originQuery, 500);
  const debouncedDestinationQuery = useDebounce(destinationQuery, 500);

  const [serviceType, setServiceType] = useState(null);
  const [roleStatus, setRoleStatus] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loadingRole, setLoadingRole] = useState(true);
  const [locationLoading, setLocationLoading] = useState(true);
  const [isSearching, setIsSearching] = useState(false);
  const [nearbyDrivers, setNearbyDrivers] = useState([]);
  const [mapKey, setMapKey] = useState(1);

  const [pollingActive, setPollingActive] = useState(false);
  const [currentTripId, setCurrentTripId] = useState(null);
  const pollingRef = useRef(null);
  const [windowSize, setWindowSize] = useState(Dimensions.get('window'));

  useEffect(() => {
    const subscription = Dimensions.addEventListener('change', ({ window }) => setWindowSize(window));
    return () => subscription.remove();
  }, []);


  const [fontsLoaded] = useFonts({
    Orbitron_600SemiBold,
    Orbitron_700Bold,
  });

  // --- UBICACIÓN ---
  const getCurrentLocation = async () => {
    setLocationLoading(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Toast.show({ type: 'error', text1: 'Permiso denegado', text2: 'Activa la ubicación para usar la app.' });
        return;
      }

      const location = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const { latitude, longitude } = location.coords;
      setCurrentCoords({ latitude, longitude });

      const response = await axios.get('https://nominatim.openstreetmap.org/reverse', {
        params: { lat: latitude, lon: longitude, format: 'json' },
      });

      if (response.data) {
        setOrigin({ lat: latitude, lon: longitude, display_name: response.data.display_name });
      }
    } catch (error) {
      console.error("Error obteniendo ubicación:", error);
      Toast.show({ type: 'error', text1: 'Error de Ubicación', text2: 'No se pudo obtener tu dirección.' });
    } finally {
      setLocationLoading(false);
    }
  };

  // --- TARIFA ---
  useEffect(() => {
    if (origin && destination && serviceType) {
      const calculatedDistance = getDistanceFromLatLonInKm(
        origin.lat,
        origin.lon,
        destination.lat,
        destination.lon
      );
      setDistance(calculatedDistance);
      const config = TARIFA_CONFIG[serviceType];
      if (config) {
        const fare = config.base + (config.porKm * calculatedDistance);
        setEstimatedFare(Math.round(fare / 50) * 50);
      }
    } else {
      setEstimatedFare(0);
      setDistance(0);
    }
  }, [origin, destination, serviceType]);

  // --- BÚSQUEDA DIRECCIONES ---
  const searchLocation = async (query, setResults) => {
    if (query.length < 3) return setResults([]);
    try {
      const response = await axios.get('https://nominatim.openstreetmap.org/search', {
        params: { q: query, format: 'json', addressdetails: 1, limit: 5 },
      });
      setResults(response.data);
    } catch (error) {
      console.error('Error buscando dirección:', error);
      setResults([]);
    }
  };

  useEffect(() => { searchLocation(debouncedOriginQuery, setOriginResults); }, [debouncedOriginQuery]);
  useEffect(() => { searchLocation(debouncedDestinationQuery, setDestinationResults); }, [debouncedDestinationQuery]);

  const handleLogout = useCallback(async () => {
    await supabase.auth.signOut();
    await AsyncStorage.multiRemove(['userData', 'selectedRole']);
    Toast.show({ type: 'success', text1: 'Sesión cerrada', text2: 'Hasta la próxima 👋' });
    navigation.reset({ index: 0, routes: [{ name: 'RoleSelection' }] });
  }, [navigation]);

  // --- CONDUCTORES CERCANOS ---
  const fetchNearbyDrivers = useCallback(async (coords) => {
    if (!coords) return;
    try {
      const { data, error } = await supabase.rpc('get_nearby_drivers', {
        passenger_lat: coords.latitude,
        passenger_lng: coords.longitude,
        search_radius_meters: 10000
      });

      if (error) {
        console.error('Error fetching nearby drivers:', error.message);
        setNearbyDrivers([]);
        return;
      }
      setNearbyDrivers(data?.length ? Array.from(data) : []);
    } catch (err) {
      console.error('Error inesperado fetchNearbyDrivers:', err);
      setNearbyDrivers([]);
    }
  }, []);

  useEffect(() => { console.log('[DEBUG] nearbyDrivers:', nearbyDrivers); }, [nearbyDrivers]);

  // --- CARGA INICIAL ---
  useEffect(() => {
    getCurrentLocation();
    const checkDriverStatus = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;

        const { data, error } = await supabase.from("drivers")
          .select("id, user_id, name, plate_number, vehicle_type, available, status")
          .eq("user_id", user.id)
          .maybeSingle();

        setRoleStatus(data ? data.status : "none");
      } catch (e) {
        console.error(e);
        setRoleStatus("none");
      } finally {
        setLoadingRole(false);
      }
    };
    checkDriverStatus();
  }, []);

  // --- POLLING CONDUCTORES ---
  useEffect(() => {
    if (!currentCoords) return;
    fetchNearbyDrivers(currentCoords);
    const intervalId = setInterval(() => fetchNearbyDrivers(currentCoords), 15000);
    return () => clearInterval(intervalId);
  }, [currentCoords]);

  // --- POLLING VIAJE ---
  useEffect(() => {
    if (!currentTripId) return;
    let stopped = false;

    const channel = supabase
      .channel(`trip-status-${currentTripId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'trips', filter: `id=eq.${currentTripId}` }, payload => {
        const updatedTrip = payload.new;
        if (updatedTrip.status === 'accepted') {
          stopped = true;
          setPollingActive(false);
          if (pollingRef.current) clearInterval(pollingRef.current);
          setIsSearching(false);

          // Hacemos una consulta final para obtener todos los datos del viaje antes de navegar
          supabase.from('trips').select('*').eq('id', updatedTrip.id).single().then(({ data: fullTrip, error }) => {
            if (error || !fullTrip) {
              Alert.alert('Error', 'No se pudo obtener la información completa del viaje.');
              return;
            }
            setCurrentTripId(null);
            navigation.navigate('TravelUserScreen', { ride: fullTrip });
          });
        }
      })
      .subscribe();

    pollingRef.current = setInterval(async () => {
      if (!pollingActive || stopped) return;
      try {
        const { data } = await supabase.from('trips').select('*').eq('id', currentTripId).maybeSingle();
        if (data?.status === 'accepted') {
          stopped = true;
          setPollingActive(false);
          if (pollingRef.current) clearInterval(pollingRef.current);
          setIsSearching(false);
          setCurrentTripId(null);
          navigation.navigate('TravelUserScreen', { ride: data });
        }
      } catch (err) { console.error(err); }
    }, 2000);

    return () => supabase.removeChannel(channel);
  }, [currentTripId]);

  // --- SOLICITAR VEHÍCULO ---
  const handleRequestVehicle = async () => {
    if (!origin || !destination || !serviceType || !origin.lat) {
      Alert.alert('Información incompleta', 'Selecciona origen, destino y tipo de servicio.');
      return;
    }

    setLoading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Usuario no encontrado');

      const tripData = {
        passenger_id: user.id,
        origin_details: origin.display_name,
        origin_lat: parseFloat(origin.lat),
        origin_lng: parseFloat(origin.lon),
        destination_details: destination.display_name,
        destination_lat: parseFloat(destination.lat),
        destination_lng: parseFloat(destination.lon),
        status: 'requested',
        service_type: serviceType,
        estimated_fare: estimatedFare,
        distance,
      };

      const { data: newTrip, error } = await supabase.from('trips').insert(tripData).select('*').single();
      if (error) throw error;

      setCurrentTripId(newTrip.id);
      setIsSearching(true);
      setPollingActive(true);

    } catch (error) {
      console.error('Error al solicitar viaje:', error.message);
      Alert.alert('Error', 'No se encontraron conductores disponibles.');
      setIsSearching(false);
    } finally {
      setLoading(false);
    }
  };

  if (!fontsLoaded || loadingRole) return (
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#000' }}>
      <ActivityIndicator size="large" color="#00faff" />
      <Text style={{ color: '#00faff', marginTop: 15, fontFamily: 'Orbitron_600SemiBold' }}>Cargando datos...</Text>
    </View>
  );

  return (
    <ImageBackground
      source={require('./assets/background-grid.png')}
      style={[styles.background, { width: windowSize.width, height: windowSize.height }]}
      resizeMode="cover"
      imageStyle={{ opacity: 0.3 }}
    >
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.scrollContainer}>
          <Text style={styles.logo}>MoveNet</Text>

          {/* MAPA */}
          <View style={styles.mapContainer}>
            {currentCoords ? (
              <MapView
                key={mapKey}
                style={styles.map}
                region={{
                  latitude: currentCoords.latitude,
                  longitude: currentCoords.longitude,
                  latitudeDelta: 0.01,
                  longitudeDelta: 0.01,
                }}
                showsUserLocation
              >
                <Marker coordinate={currentCoords} title="Tu ubicación">
                  <FontAwesome5 name="map-marker-alt" size={32} color="#00faff" />
                </Marker>

                {nearbyDrivers.map((driver, i) => (
                  <Marker
                    key={driver.user_id}
                    coordinate={{
                      latitude: parseFloat(driver.current_lat || driver.lat),
                      longitude: parseFloat(driver.current_lng || driver.lng),
                    }}
                    title={`Vehículo: ${driver.vehicle_type || "desconocido"}`}
                  >
                    <FontAwesome5
                      name={driver.vehicle_type === "moto" ? "motorcycle" : "car"}
                      size={24}
                      color="#FFA500"
                    />
                  </Marker>
                ))}
              </MapView>
            ) : (
              <View style={styles.mapPlaceholder}>
                <ActivityIndicator color="#00faff" />
                <Text style={styles.mapPlaceholderText}>Obteniendo ubicación...</Text>
              </View>
            )}
          </View>

          {/* Rol */}
          <View style={styles.roleContainer}>
            {roleStatus === "approved" && <TouchableOpacity style={styles.roleButton} onPress={() => navigation.navigate("DriverScreen")}><Text style={styles.roleButtonText}>Modo Conductor</Text></TouchableOpacity>}
            {roleStatus === "pending" && <Text style={styles.pendingText}>🚦 Cuenta de conductor en validación</Text>}
            {roleStatus === "rejected" && <Text style={styles.pendingText}>❌ Documentos rechazados</Text>}
            {roleStatus === "none" && <TouchableOpacity style={styles.roleButton} onPress={() => navigation.navigate('DriverOnboarding')}><Text style={styles.roleButtonText}>Quiero ser Conductor</Text></TouchableOpacity>}
          </View>

          {/* CARD */}
          <Animatable.View animation="fadeInUp" duration={1000} style={styles.card}>
            <View style={styles.autocompleteContainer}>
              <TextInput
                placeholder="Punto de partida"
                placeholderTextColor="#00faff99"
                style={styles.input}
                value={origin ? origin.display_name : originQuery}
                onChangeText={(text) => { setOriginQuery(text); if (origin) setOrigin(null); }}
              />
              {originResults.length > 0 && !origin && (
                <FlatList
                  data={originResults}
                  keyExtractor={(item) => item.place_id.toString()}
                  renderItem={({ item }) => (
                    <TouchableOpacity style={styles.resultItem} onPress={() => { setOrigin(item); setOriginResults([]); }}>
                      <Text style={styles.resultText}>{item.display_name}</Text>
                    </TouchableOpacity>
                  )}
                  style={styles.resultsList}
                />
              )}
            </View>

            <View style={styles.autocompleteContainer}>
              <TextInput
                placeholder="¿A dónde vas?"
                placeholderTextColor="#00faff99"
                style={styles.input}
                value={destination ? destination.display_name : destinationQuery}
                onChangeText={(text) => { setDestinationQuery(text); setDestination(null); }}
              />
              {destinationResults.length > 0 && !destination && (
                <FlatList
                  data={destinationResults}
                  keyExtractor={(item) => item.place_id.toString()}
                  renderItem={({ item }) => (
                    <TouchableOpacity style={styles.resultItem} onPress={() => { setDestination(item); setDestinationResults([]); }}>
                      <Text style={styles.resultText}>{item.display_name}</Text>
                    </TouchableOpacity>
                  )}
                  style={styles.resultsList}
                />
              )}
            </View>

            <View style={styles.optionsRow}>
              <Option icon="car-side" label="Carro" onPress={() => setServiceType('carro')} selected={serviceType === 'carro'} />
              <Option icon="motorcycle" label="Moto" onPress={() => setServiceType('moto')} selected={serviceType === 'moto'} />
              <Option icon="box" label="Envíos" onPress={() => setServiceType('envio')} selected={serviceType === 'envio'} />
              <Option icon="building" label="Empresa" onPress={() => setServiceType('empresarial')} selected={serviceType === 'empresarial'} />
            </View>

            {estimatedFare > 0 && (
              <View style={styles.fareContainer}>
                <Text style={styles.fareText}>Distancia: <Text style={styles.fareDetailText}>{distance.toFixed(1)} km</Text></Text>
                <Text style={styles.fareAmount}>
                  {new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 }).format(estimatedFare)}
                </Text>
              </View>
            )}

            <TouchableOpacity onPress={handleRequestVehicle} disabled={!origin || !destination || !serviceType || loading}>
              <LinearGradient
                colors={(!origin || !destination || !serviceType) ? ['#555', '#333'] : ['#00faff', '#00aaff']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.mainButton}
              >
                {loading ? <ActivityIndicator color="#000" /> : <Text style={styles.mainButtonText}>PEDIR VEHÍCULO</Text>}
              </LinearGradient>
            </TouchableOpacity>
          </Animatable.View>

          <TouchableOpacity onPress={handleLogout} style={styles.logoutButton}><Text style={styles.logoutText}>Cerrar sesión</Text></TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>

      {isSearching && (
        <View style={styles.searchingOverlay}>
          <Animatable.View animation="pulse" easing="ease-out" iterationCount="infinite">
            <FontAwesome5 name="satellite-dish" size={100} color="#00faff" />
          </Animatable.View>
          <Text style={styles.searchingTitle}>Buscando conductor...</Text>
          <Text style={styles.searchingSubtitle}>Estamos conectando con los conductores más cercanos a ti.</Text>
          <ActivityIndicator size="large" color="#fff" style={{ marginTop: 30 }} />
        </View>
      )}
    </ImageBackground>
  );
}

function Option({ icon, label, onPress, selected }) {
  return (
    <TouchableOpacity style={[styles.option, selected && styles.optionSelected]} onPress={onPress}>
      <FontAwesome5 name={icon} size={24} color={selected ? '#000' : '#00faff'} />
      <Text style={[styles.optionText, selected && styles.optionTextSelected]}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  background: {
    flex: 1,
    backgroundColor: '#000',
  },
  scrollContainer: { paddingHorizontal: 20, paddingTop: 20, alignItems: 'center', flexGrow: 1 },
  logo: { fontSize: 36, fontFamily: 'Orbitron_700Bold', color: '#fff', textShadowColor: '#00faff', textShadowRadius: 10, marginTop: 40 },
  roleContainer: { alignItems: "center", marginVertical: 15 },
  roleButton: { borderWidth: 1, borderColor: '#00faff', backgroundColor: 'transparent', paddingVertical: 8, paddingHorizontal: 16, borderRadius: 20 },
  roleButtonText: { color: "#00faff", fontFamily: "Orbitron_600SemiBold", fontSize: 12 },
  pendingText: { color: "#ffcc00", fontSize: 13, textAlign: "center", fontFamily: 'Orbitron_600SemiBold' },
  card: { backgroundColor: 'rgba(10, 25, 40, 0.85)', borderRadius: 20, padding: 20, width: '100%', maxWidth: 400, borderColor: '#00faff44', borderWidth: 1, shadowColor: '#00faff', shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.5, shadowRadius: 10, elevation: 10 },
  optionsRow: { flexDirection: 'row', justifyContent: 'space-around', marginBottom: 20 },
  option: { backgroundColor: 'rgba(0, 250, 255, 0.1)', borderRadius: 16, paddingVertical: 14, alignItems: 'center', justifyContent: 'center', width: '23%', minHeight: 90, borderWidth: 1, borderColor: '#00faff55' },
  optionSelected: { backgroundColor: '#00faff', borderColor: '#fff', shadowColor: '#00faff', shadowRadius: 15, shadowOpacity: 1 },
  optionText: { color: '#00faff', fontSize: 11, marginTop: 8, textAlign: 'center', fontFamily: 'Orbitron_600SemiBold' },
  optionTextSelected: { color: '#000' },
  mainButton: { borderRadius: 25, paddingVertical: 16, alignItems: 'center', marginTop: 10, shadowColor: '#00faff', shadowRadius: 10, shadowOpacity: 0.7 },
  mainButtonText: { color: '#000', fontFamily: 'Orbitron_700Bold', fontSize: 16, letterSpacing: 2 },
  logoutButton: { paddingVertical: 20 },
  logoutText: { color: '#888', fontSize: 13, fontFamily: 'Orbitron_600SemiBold' },
  autocompleteContainer: { marginBottom: 15, zIndex: 10 },
  input: { color: '#fff', fontSize: 16, backgroundColor: 'rgba(0,0,0,0.3)', borderRadius: 12, borderWidth: 1, borderColor: '#00faff88', paddingHorizontal: 15, height: 50, fontFamily: 'Orbitron_600SemiBold' },
  resultsList: { position: 'absolute', top: 52, left: 0, right: 0, backgroundColor: '#0a1928', borderRadius: 8, maxHeight: 150, borderColor: '#00faff88', borderWidth: 1 },
  resultItem: { padding: 13, borderBottomWidth: 1, borderBottomColor: '#00faff33' },
  resultText: { color: '#fff', fontFamily: 'Orbitron_600SemiBold' },
  fareContainer: { alignItems: 'center', marginBottom: 20, paddingVertical: 12, backgroundColor: 'rgba(0,0,0,0.3)', borderRadius: 12, borderWidth: 1, borderColor: '#00faff88' },
  fareText: { color: '#aaa', fontSize: 14, fontFamily: 'Orbitron_600SemiBold' },
  fareDetailText: { color: '#fff', fontFamily: 'Orbitron_700Bold' },
  fareAmount: { color: '#00faff', fontSize: 20, fontFamily: 'Orbitron_700Bold', marginTop: 5, textShadowColor: '#00faff', textShadowRadius: 5 },
  searchingOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(10, 25, 40, 0.95)', justifyContent: 'center', alignItems: 'center', zIndex: 99 },
  searchingTitle: { fontSize: 28, fontFamily: 'Orbitron_700Bold', color: '#fff', marginTop: 40, textAlign: 'center', textShadowColor: '#00faff', textShadowRadius: 10 },
  searchingSubtitle: { fontSize: 16, fontFamily: 'Orbitron_600SemiBold', color: '#88a1b9', marginTop: 10, textAlign: 'center', paddingHorizontal: 20 },
  mapContainer: { height: 300, width: "100%", borderRadius: 20, overflow: "hidden", borderWidth: 1, borderColor: "#00faff55", marginBottom: 15 },
  map: { width: "100%", height: "100%" },
  mapPlaceholder: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(10, 25, 40, 0.85)', justifyContent: 'center', alignItems: 'center' },
  mapPlaceholderText: { color: '#00faff', marginTop: 10, fontFamily: 'Orbitron_600SemiBold', fontSize: 12 },
});
