import React, { useState, useEffect } from 'react';
import { useNavigation, CommonActions } from '@react-navigation/native';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Animated,
  KeyboardAvoidingView,
  Platform,
  Keyboard
} from 'react-native';
import Toast from 'react-native-toast-message';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabaseClient';

export default function LoginScreen() {
  const navigation = useNavigation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const fadeAnim = useState(new Animated.Value(0))[0];
  const slideAnim = useState(new Animated.Value(-50))[0];

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 600,
        useNativeDriver: true
      }),
      Animated.spring(slideAnim, {
        toValue: 0,
        speed: 1,
        bounciness: 12,
        delay: 150,
        useNativeDriver: true
      })
    ]).start();
  }, [fadeAnim, slideAnim]);

  const showToast = (type, title, message = '') => {
    Toast.show({ type, text1: title, text2: message, visibilityTime: 3000 });
  };

  const resetTo = (routeName) => {
    requestAnimationFrame(() => {
      setTimeout(() => {
        navigation.dispatch(
          CommonActions.reset({ index: 0, routes: [{ name: routeName }] })
        );
      }, 0);
    });
  };

  const handleLogin = async () => {
    if (!email || !password) {
      showToast('error', 'Campos incompletos', 'Debes completar todos los campos.');
      return;
    }

    setLoading(true);
    Keyboard.dismiss();

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });

      if (error || !data?.user) {
        showToast('error', 'Error de inicio de sesión', error?.message || 'Usuario no encontrado.');
        setLoading(false);
        return;
      }

      // Valores por defecto
      let role = 'pasajero';
      let driverStatus = null;

      // Perfil (rol + estado de conductor guardado en profiles como fallback)
      const { data: profile, error: profileErr } = await supabase
        .from('profiles')
        .select('role, driver_status')
        .eq('id', data.user.id)
        .maybeSingle();

      if (!profileErr && profile) {
        if (profile?.role) role = String(profile.role).toLowerCase();
        if (profile?.driver_status) driverStatus = String(profile.driver_status).toLowerCase();
      }

      // Estado real del conductor desde la tabla drivers (fuente de verdad)
      const { data: driverRow, error: driverRowError } = await supabase
        .from('drivers')
        .select('status')
        .eq('user_id', data.user.id)
        .maybeSingle();

      // Si hay un error al consultar la tabla drivers (como el 406), lo mostramos pero no detenemos el login.
      if (driverRowError) {
        console.warn("[WARN] No se pudo obtener el estado desde 'drivers':", driverRowError.message);
      }

      const statusFromDrivers = driverRow?.status ? String(driverRow.status).toLowerCase() : null;
      const effectiveDriverStatus = statusFromDrivers ?? driverStatus ?? null;

      const canDrive = role === 'conductor';
      const effectiveRole = canDrive ? 'conductor' : 'pasajero';

      // Persistir sesión y estado efectivo
      await AsyncStorage.setItem(
        'userData',
        JSON.stringify({
          user: { ...data.user, role: effectiveRole, driver_status: effectiveDriverStatus },
          session: data.session,
        })
      );

      // Registrar login (best-effort)
      supabase.from('login_logs').insert([
        { user_id: data.user.id, role: effectiveRole, login_time: new Date().toISOString() }
      ]).then(({ error: logErr }) => {
        if (logErr) console.log('⚠️ login_logs error:', logErr.message);
      });

      setLoading(false);

      // Navegación según rol/estado del conductor
      if (effectiveRole === 'conductor') {
        if (effectiveDriverStatus === 'approved') {
          resetTo('DriverScreen'); // acceso directo si está aprobado
        } else {
          if (effectiveDriverStatus === 'pending') {
            showToast('info', 'Acceso de conductor pendiente', 'Tu documentación está siendo revisada por un administrador.');
          } else if (effectiveDriverStatus === 'rejected') {
            showToast('info', 'Acceso de conductor rechazado', 'Tu cuenta de conductor fue rechazada. Contacta al soporte.');
          } else {
            // No tiene registro en drivers aún o estado desconocido
            showToast('info', 'Estado de conductor no definido', 'Ingresarás como pasajero por ahora.');
          }
          resetTo('HomeUser'); // mientras tanto entra como pasajero
        }
      } else {
        resetTo('HomeUser'); // pasajeros siempre aquí
      }
    } catch (err) {
      console.error('Error inesperado en login:', err);
      showToast('error', 'Error de conexión', 'No fue posible conectar con el servidor.');
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: '#0d0d0d' }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.container}>
        <Animated.View style={{ opacity: fadeAnim, transform: [{ translateY: slideAnim }] }}>
          <Text style={styles.logo}>🚘 MoveNet</Text>
          <Text style={styles.header}>Bienvenido de nuevo</Text>

          <TextInput
            style={styles.input}
            placeholder="Correo electrónico"
            placeholderTextColor="#888"
            keyboardType="email-address"
            autoCapitalize="none"
            onChangeText={setEmail}
            value={email}
          />

          <TextInput
            style={styles.input}
            placeholder="Contraseña"
            placeholderTextColor="#888"
            secureTextEntry
            onChangeText={setPassword}
            value={password}
          />

          <TouchableOpacity
            style={[styles.loginButton, loading && { opacity: 0.7 }]}
            onPress={handleLogin}
            disabled={loading}
          >
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.loginText}>Iniciar sesión</Text>}
          </TouchableOpacity>

          <Text style={styles.linkText}>
            ¿No tienes cuenta?{' '}
            <Text style={styles.linkHighlight} onPress={() => navigation.navigate('Register')}>
              Regístrate
            </Text>
          </Text>

          <Text style={styles.linkText}>
            ¿Te equivocaste de rol?{' '}
            <Text
              style={styles.linkHighlight}
              onPress={() => {
                AsyncStorage.removeItem('selectedRole').finally(() => {
                  resetTo('RoleSelection');
                });
              }}
            >
              Volver a elegir
            </Text>
          </Text>
        </Animated.View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20 },
  logo: { fontSize: 36, textAlign: 'center', marginTop: 20, color: '#00BFFF', fontWeight: 'bold' },
  header: { fontSize: 22, marginVertical: 20, textAlign: 'center', color: '#fff' },
  input: {
    height: 48,
    borderWidth: 1,
    borderColor: '#00BFFF',
    borderRadius: 8,
    paddingHorizontal: 12,
    marginBottom: 12,
    color: '#fff'
  },
  loginButton: {
    backgroundColor: '#00BFFF',
    padding: 14,
    borderRadius: 8,
    marginTop: 6
  },
  loginText: { color: '#fff', textAlign: 'center', fontWeight: 'bold' },
  linkText: { marginTop: 20, color: '#aaa', textAlign: 'center' },
  linkHighlight: { color: '#00BFFF', fontWeight: 'bold' },
});