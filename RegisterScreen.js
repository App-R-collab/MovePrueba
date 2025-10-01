import React, { useState, useEffect } from 'react';
import { useNavigation } from '@react-navigation/native';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Animated
} from 'react-native';
import Toast from 'react-native-toast-message';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabaseClient';

export default function RegisterScreen() {
  const navigation = useNavigation();
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('pasajero');
  const [customUserId, setCustomUserId] = useState(null);
  const [loading, setLoading] = useState(false);
  const fadeAnim = useState(new Animated.Value(0))[0];

  useEffect(() => {
    Animated.timing(fadeAnim, { toValue: 1, duration: 800, useNativeDriver: true }).start();

    const getSavedData = async () => {
      try {
        const savedRole = await AsyncStorage.getItem('selectedRole');
        if (savedRole) setRole(savedRole);

        const savedCustomId = await AsyncStorage.getItem('custom_user_id');
        if (savedCustomId && !isNaN(savedCustomId)) setCustomUserId(Number(savedCustomId));
      } catch (err) {
        console.error('Error leyendo AsyncStorage:', err);
      }
    };
    getSavedData();
  }, [fadeAnim]);

  const selectRole = async (selectedRole) => {
    setRole(selectedRole);
    await AsyncStorage.setItem('selectedRole', selectedRole);
  };

  const showToast = (type, title, message = '') => {
    Toast.show({ type, text1: title, text2: message, visibilityTime: 3000 });
  };

  const goBackToRoleSelection = async () => {
    await AsyncStorage.removeItem('selectedRole');
    navigation.reset({ index: 0, routes: [{ name: 'RoleSelection' }] });
  };

  const validateEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim().toLowerCase());

  const handleRegister = async () => {
    if (role === 'conductor') {
      // Ir directo a onboarding sin crear cuenta todavía
      navigation.navigate('DriverOnboarding');
      return;
    }

    const trimmedEmail = email.trim().toLowerCase();
    const trimmedUsername = username.trim();

    if (!trimmedUsername || !trimmedEmail || !password) {
      showToast('error', 'Completa todos los campos');
      return;
    }
    if (!validateEmail(trimmedEmail)) {
      showToast('error', 'Correo inválido', 'Ingresa un correo válido');
      return;
    }
    if (password.length < 6) {
      showToast('error', 'Contraseña muy corta', 'Debe tener al menos 6 caracteres');
      return;
    }

    setLoading(true);
    try {
      const { data, error } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          data: {
            username: trimmedUsername,
            role: role.toLowerCase(),
            ...(customUserId ? { custom_user_id: customUserId } : {})
          }
        }
      });

      if (error) {
        console.error('🛑 Supabase error:', error);
        showToast('error', 'Error al registrar', error.message ?? 'Error desconocido');
        return;
      }

      if (data?.user) {
        // Insertar el perfil en la tabla profiles
        const { error: profileError } = await supabase.from('profiles').upsert([
          {
            id: data.user.id,        // mismo ID que el auth.uid
            full_name: trimmedUsername,
            role: role.toLowerCase()
          }
        ]);
      
        if (profileError) {
          console.error('🛑 Error creando perfil:', profileError);
          showToast('error', 'Error al guardar perfil', profileError.message ?? 'Error desconocido');
          return;
        }
      } else {
        showToast('error', 'Registro no completado', 'No se recibió respuesta del servidor.');
        return;
      }

      showToast('success', 'Registro exitoso 🎉', 'Revisa tu correo para confirmar la cuenta.');
      navigation.navigate('Login');
    } catch (err) {
      console.error('🛑 Error inesperado (register):', err);
      showToast('error', 'Error de conexión', 'No fue posible conectar con el servidor.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <Animated.View style={{ opacity: fadeAnim }}>
        <Text style={styles.logo}>🚘 MoveNet</Text>
        <Text style={styles.header}>¡Crea tu cuenta!</Text>

        {role === 'pasajero' && (
          <>
            <TextInput
              style={styles.input}
              placeholder="Nombre"
              placeholderTextColor="#7aa6b2"
              onChangeText={setUsername}
              value={username}
              editable={!loading}
            />
            <TextInput
              style={styles.input}
              placeholder="Correo electrónico"
              placeholderTextColor="#7aa6b2"
              keyboardType="email-address"
              autoCapitalize="none"
              onChangeText={setEmail}
              value={email}
              editable={!loading}
            />
            <TextInput
              style={styles.input}
              placeholder="Contraseña"
              placeholderTextColor="#7aa6b2"
              secureTextEntry
              onChangeText={setPassword}
              value={password}
              editable={!loading}
            />
          </>
        )}

        <Text style={styles.subHeader}>Selecciona tu rol</Text>
        <View style={styles.roleContainer}>
          <TouchableOpacity
            style={[styles.roleCard, role === 'pasajero' && styles.roleSelected]}
            onPress={() => selectRole('pasajero')}
            disabled={loading}
          >
            <Text style={[styles.roleText, role === 'pasajero' && styles.roleTextSelected]}>🧍 Pasajero</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.roleCard, role === 'conductor' && styles.roleSelected]}
            onPress={() => selectRole('conductor')}
            disabled={loading}
          >
            <Text style={[styles.roleText, role === 'conductor' && styles.roleTextSelected]}>🚗 Conductor</Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={[styles.registerButton, loading && { opacity: 0.7 }]}
          onPress={handleRegister}
          disabled={loading}
        >
          {loading ? <ActivityIndicator color="#001217" /> : <Text style={styles.registerText}>Registrarme</Text>}
        </TouchableOpacity>

        {role === 'pasajero' && (
          <Text style={styles.linkText}>
            ¿Ya tienes cuenta?{' '}
            <Text style={styles.linkHighlight} onPress={() => navigation.navigate('Login')}>Inicia sesión</Text>
          </Text>
        )}

        <Text style={styles.linkText}>
          ¿Te equivocaste de rol?{' '}
          <Text style={styles.linkHighlight} onPress={goBackToRoleSelection}>Volver a elegir</Text>
        </Text>
      </Animated.View>
      <Toast />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20, backgroundColor: '#07141b' },
  logo: { fontSize: 36, textAlign: 'center', marginTop: 20, color: '#00faff' },
  header: { fontSize: 22, marginVertical: 20, textAlign: 'center', color: '#d6d6d6' },
  subHeader: { fontSize: 16, marginTop: 10, marginBottom: 5, textAlign: 'center', color: '#8aa2ad' },
  input: {
    height: 48,
    borderWidth: 1,
    borderColor: '#0e3a46',
    borderRadius: 8,
    paddingHorizontal: 12,
    marginBottom: 12,
    backgroundColor: '#0b1f26',
    color: '#e6f2f3'
  },
  roleContainer: { flexDirection: 'row', justifyContent: 'center', marginVertical: 12 },
  roleCard: {
    paddingVertical: 15,
    paddingHorizontal: 20,
    marginHorizontal: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#0e3a46',
    backgroundColor: '#0b1f26'
  },
  roleSelected: { backgroundColor: '#06272c', borderColor: '#00faff' },
  roleText: { fontSize: 16, color: '#cfe8ef', fontWeight: '500' },
  roleTextSelected: { color: '#ffffff', fontWeight: 'bold' },
  registerButton: { backgroundColor: '#00faff', padding: 14, borderRadius: 8, marginTop: 6 },
  registerText: { color: '#001217', textAlign: 'center', fontWeight: 'bold' },
  linkText: { marginTop: 20, color: '#8aa2ad', textAlign: 'center' },
  linkHighlight: { color: '#00faff', fontWeight: 'bold' },
});
