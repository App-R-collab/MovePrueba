import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Image,
  StyleSheet,
  ScrollView,
  Alert,
  ActivityIndicator,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import Toast from 'react-native-toast-message';
import { supabase } from './supabaseClient';
import { useNavigation } from '@react-navigation/native';

// Helpers MIME/ext
const getExtFromUri = (uri) => {
  try {
    const clean = uri.split('?')[0].split('#')[0];
    const parts = clean.split('.');
    const ext = parts.length > 1 ? parts.pop().toLowerCase() : '';
    return ext || 'jpg';
  } catch {
    return 'jpg';
  }
};

const getMimeFromExt = (ext) => {
  switch ((ext || '').toLowerCase()) {
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'webp':
      return 'image/webp';
    case 'heic':
      return 'image/heic';
    default:
      return `image/${ext || 'jpeg'}`;
  }
};

// Subida a Supabase usando XMLHttpRequest → Blob → ArrayBuffer (compatible Expo Go/web/native)
const uploadFileToSupabase = async (fileUri, userId, documentType) => {
  if (!fileUri) return null;

  // Descargar blob con XHR
  const blob = await new Promise((resolve, reject) => {
    try {
      const xhr = new XMLHttpRequest();
      xhr.onload = () => resolve(xhr.response);
      xhr.onerror = () => reject(new Error('No se pudo descargar la imagen.'));
      xhr.responseType = 'blob';
      xhr.open('GET', fileUri, true);
      xhr.send(null);
    } catch (e) {
      reject(e);
    }
  });

  // 🔹 CORRECCIÓN CLAVE: Convertir el Blob a un ArrayBuffer que Supabase pueda usar.
  const arrayBuffer = await new Response(blob).arrayBuffer();
  const fileBuffer = new Uint8Array(arrayBuffer);

  const ext = getExtFromUri(fileUri);
  const contentType = getMimeFromExt(ext);
  const filePath = `${userId}/${documentType}.${ext}`;

  const { error: uploadErr } = await supabase.storage
    .from('driver-documents')
    .upload(filePath, fileBuffer, {
      contentType: contentType,
      cacheControl: '3600',
      upsert: true,
    });

  if (uploadErr) {
    console.error(`🛑 Error subiendo ${documentType}:`, uploadErr);
    throw new Error(`No se pudo subir el archivo ${documentType}.`);
  }

  // 🔹 PASO 2: Obtener la URL pública del archivo recién subido.
  // Es crucial que este paso se ejecute solo si la subida fue exitosa.
  // La función `upload` no devuelve la URL, por eso se necesita este segundo paso.
  const { data, error: pubErr } = supabase.storage
    .from('driver-documents')
    .getPublicUrl(filePath);

  if (pubErr) {
    console.error('🛑 Error obteniendo URL pública:', pubErr);
    throw new Error('No se pudo obtener la URL pública del archivo.');
  }

  // Devolvemos la URL pública para guardarla en la base de datos.
  return data.publicUrl;
};

export default function DriverOnboardingScreen() {
  const navigation = useNavigation();

  // Campos del formulario
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [plate, setPlate] = useState('');
  const [vehicleType, setVehicleType] = useState('');

  // Fotos
  const [vehiclePhoto, setVehiclePhoto] = useState(null);
  const [licensePhoto, setLicensePhoto] = useState(null);
  const [soatPhoto, setSoatPhoto] = useState(null);
  const [techReviewPhoto, setTechReviewPhoto] = useState(null);

  // Previews
  const [vehiclePreview, setVehiclePreview] = useState(null);
  const [licensePreview, setLicensePreview] = useState(null);
  const [soatPreview, setSoatPreview] = useState(null);
  const [techPreview, setTechPreview] = useState(null);

  const [loading, setLoading] = useState(false);

  // Selección de imágenes
  const pickImage = async (setUri, setPreview) => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        quality: 0.6,
        base64: true,
        exif: false,
        allowsMultipleSelection: false,
      });
      if (!result.canceled) {
        const asset = result.assets[0];
        const uri = asset.uri;
        const preview = asset.base64 ? `data:image/jpeg;base64,${asset.base64}` : uri;
        setUri(uri);
        setPreview(preview);
      }
    } catch (e) {
      console.log('Error al seleccionar imagen:', e?.message);
      Alert.alert('Error', 'No se pudo seleccionar la imagen');
    }
  };

  // Envío de formulario
  const handleSubmit = async () => {
    const trimmedEmail = email.trim().toLowerCase();
    const trimmedName = name.trim();
    const normalizedPlate = plate.trim().toUpperCase();
    const trimmedVehicleType = vehicleType.trim();

    if (
      !trimmedEmail ||
      !password ||
      !trimmedName ||
      !normalizedPlate ||
      !trimmedVehicleType ||
      !vehiclePhoto ||
      !licensePhoto ||
      !soatPhoto ||
      !techReviewPhoto
    ) {
      Alert.alert('Error', 'Por favor completa todos los campos y sube todas las fotos.');
      return;
    }
    if (!/\S+@\S+\.\S+/.test(trimmedEmail)) {
      Alert.alert('Error', 'Correo inválido.');
      return;
    }
    if (password.length < 6) {
      Alert.alert('Error', 'La contraseña debe tener al menos 6 caracteres.');
      return;
    }

    setLoading(true);
    try {
      // 1) Crear usuario
      const { data: authData, error: authError } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
      });
      if (authError || !authData?.user?.id) {
        throw authError || new Error('No se pudo crear el usuario.');
      }

      // 2) Login inmediato.
      // NOTA: Si tienes la confirmación de email activada en Supabase, este paso fallará.
      // Para el onboarding de conductores, se recomienda desactivarla o manejar el flujo de confirmación.
      const { data: sessionData, error: loginError } =
        await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });
      if (loginError || !sessionData?.user?.id) {
        throw loginError || new Error('No se pudo iniciar sesión tras el registro. Verifica si la confirmación de email está activada en Supabase.');
      }
      const userId = sessionData.user.id;

      // 🔹 PASO 3 (CRÍTICO): Usar 'upsert' para crear o actualizar el perfil del conductor.
      // 'upsert' intenta actualizar el registro si existe, y si no, lo inserta.
      // Esto soluciona el error 409 (Conflict) si un trigger ya creó un perfil básico.
      const { error: profileError } = await supabase
        .from('profiles')
        .upsert({
          id: userId, // Especificamos el ID para que sepa qué fila buscar
          full_name: trimmedName,
          role: 'conductor',
          driver_status: 'pending',
        }, { onConflict: 'id' }); // En caso de conflicto en la columna 'id', actualiza.

      if (profileError) {
        console.error("🛑 Error al crear/actualizar el perfil del conductor:", profileError);
        throw profileError;
      }

      // 4) Subir archivos en paralelo
      const [vehiclePhotoUrl, licensePhotoUrl, soatPhotoUrl, techReviewPhotoUrl] =
        await Promise.all([
          uploadFileToSupabase(vehiclePhoto, userId, 'vehicle'),
          uploadFileToSupabase(licensePhoto, userId, 'license'),
          uploadFileToSupabase(soatPhoto, userId, 'soat'),
          uploadFileToSupabase(techReviewPhoto, userId, 'tech-review'),
        ]);

      // Verificación crucial: si alguna URL es nula, algo falló en la subida.
      if (!vehiclePhotoUrl || !licensePhotoUrl || !soatPhotoUrl || !techReviewPhotoUrl) {
        throw new Error('Uno o más documentos no se pudieron subir. Por favor, inténtalo de nuevo.');
      }

      // 5) Insertar datos del conductor en la tabla 'drivers'
      const { error: insertErr } = await supabase.from('drivers').insert({
        user_id: userId,
        email: trimmedEmail,
        name: trimmedName,
        plate_number: normalizedPlate,
        vehicle_type: trimmedVehicleType,
        status: 'pending',
        available: false,
        vehicle_photo_url: vehiclePhotoUrl,
        license_photo_url: licensePhotoUrl,
        soat_photo_url: soatPhotoUrl,
        tech_review_photo_url: techReviewPhotoUrl,
      });
      if (insertErr) {
        console.error("Error al insertar en 'drivers':", insertErr);
        throw insertErr;
      }

      Toast.show({ type: 'success', text1: 'Solicitud enviada correctamente' });
      Alert.alert(
        'Solicitud enviada',
        'Tus documentos serán validados y te daremos una respuesta en un máximo de 24 horas.'
      );

      navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
    } catch (err) {
      console.error('🛑 Error al registrar conductor:', err);
      const errorMessage = err.message || 'Ocurrió un error desconocido.';
      Alert.alert('Error en el registro', errorMessage);
    } finally {
      setLoading(false);
    }
  };

  const makeClearHandler = (setUri, setPreview) => () => {
    setUri(null);
    setPreview(null);
  };

  return (
    <View style={styles.wrapper}>
      <TouchableOpacity
        style={styles.backButton}
        onPress={() => navigation.goBack()}
      >
        <Text style={styles.backButtonText}>⬅ Volver</Text>
      </TouchableOpacity>

      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.title}>🚀 Registro de Conductor</Text>

        <TextInput
          style={styles.input}
          placeholder="Correo electrónico"
          placeholderTextColor="#888"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
        />
        <TextInput
          style={styles.input}
          placeholder="Contraseña"
          placeholderTextColor="#888"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
        />
        <TextInput
          style={styles.input}
          placeholder="Nombre completo"
          placeholderTextColor="#888"
          value={name}
          onChangeText={setName}
        />
        <TextInput
          style={styles.input}
          placeholder="Placa del vehículo"
          placeholderTextColor="#888"
          value={plate}
          onChangeText={setPlate}
        />
        <TextInput
          style={styles.input}
          placeholder="Tipo de vehículo"
          placeholderTextColor="#888"
          value={vehicleType}
          onChangeText={setVehicleType}
        />

        {/* Botones para subir imágenes */}
        <TouchableOpacity onPress={() => pickImage(setVehiclePhoto, setVehiclePreview)} style={styles.photoButton}>
          <Text style={styles.photoButtonText}>🚗 Subir foto del vehículo</Text>
        </TouchableOpacity>
        {vehiclePreview && (
          <View style={styles.photoPreviewWrapper}>
            <Image source={{ uri: vehiclePreview }} style={styles.photoPreview} />
            <TouchableOpacity
              onPress={makeClearHandler(setVehiclePhoto, setVehiclePreview)}
              style={styles.deleteBadge}
            >
              <Text style={styles.deleteBadgeText}>✖</Text>
            </TouchableOpacity>
          </View>
        )}

        <TouchableOpacity onPress={() => pickImage(setLicensePhoto, setLicensePreview)} style={styles.photoButton}>
          <Text style={styles.photoButtonText}>🪪 Subir foto de la licencia</Text>
        </TouchableOpacity>
        {licensePreview && (
          <View style={styles.photoPreviewWrapper}>
            <Image source={{ uri: licensePreview }} style={styles.photoPreview} />
            <TouchableOpacity
              onPress={makeClearHandler(setLicensePhoto, setLicensePreview)}
              style={styles.deleteBadge}
            >
              <Text style={styles.deleteBadgeText}>✖</Text>
            </TouchableOpacity>
          </View>
        )}

        <TouchableOpacity onPress={() => pickImage(setSoatPhoto, setSoatPreview)} style={styles.photoButton}>
          <Text style={styles.photoButtonText}>📄 Subir foto del SOAT</Text>
        </TouchableOpacity>
        {soatPreview && (
          <View style={styles.photoPreviewWrapper}>
            <Image source={{ uri: soatPreview }} style={styles.photoPreview} />
            <TouchableOpacity
              onPress={makeClearHandler(setSoatPhoto, setSoatPreview)}
              style={styles.deleteBadge}
            >
              <Text style={styles.deleteBadgeText}>✖</Text>
            </TouchableOpacity>
          </View>
        )}

        <TouchableOpacity onPress={() => pickImage(setTechReviewPhoto, setTechPreview)} style={styles.photoButton}>
          <Text style={styles.photoButtonText}>🛠️ Subir foto revisión técnico-mecánica</Text>
        </TouchableOpacity>
        {techPreview && (
          <View style={styles.photoPreviewWrapper}>
            <Image source={{ uri: techPreview }} style={styles.photoPreview} />
            <TouchableOpacity
              onPress={makeClearHandler(setTechReviewPhoto, setTechPreview)}
              style={styles.deleteBadge}
            >
              <Text style={styles.deleteBadgeText}>✖</Text>
            </TouchableOpacity>
          </View>
        )}

        <TouchableOpacity
          style={[styles.submitButton, loading && { backgroundColor: '#333' }]}
          onPress={handleSubmit}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color="#00f0ff" />
          ) : (
            <Text style={styles.submitButtonText}>🚀 Enviar solicitud</Text>
          )}
        </TouchableOpacity>

        <Text style={styles.infoText}>
          Tus documentos serán validados y te daremos una respuesta en un máximo de 24 horas.
        </Text>
      </ScrollView>

      <Toast />
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    flex: 1,
    backgroundColor: '#0d0d0f',
  },
  backButton: {
    alignSelf: 'flex-start',
    marginTop: 40,
    marginBottom: 10,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: '#111',
    borderWidth: 1,
    borderColor: '#00f0ff',
  },

  container: {
    padding: 20,
    alignItems: 'center',
  },
  title: {
    fontSize: 22,
    fontWeight: 'bold',
    marginBottom: 20,
    color: '#00f0ff',
    textShadowColor: '#0ff',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 8,
  },
  input: {
    width: '100%',
    borderWidth: 1,
    borderColor: '#00f0ff',
    backgroundColor: '#1a1a1d',
    color: '#fff',
    padding: 12,
    borderRadius: 12,
    marginBottom: 12,
    fontSize: 14,
  },
  photoButton: {
    backgroundColor: '#111',
    borderColor: '#00f0ff',
    borderWidth: 1,
    padding: 12,
    borderRadius: 12,
    marginBottom: 12,
    width: '100%',
  },
  photoButtonText: {
    color: '#00f0ff',
    textAlign: 'center',
    fontWeight: 'bold',
    fontSize: 14,
  },
  photoPreviewWrapper: {
    width: '100%',
    maxWidth: 360,
    alignItems: 'flex-start',
    marginBottom: 12,
    position: 'relative',
  },
  photoPreview: {
    width: 100,
    height: 100,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#00f0ff',
  },
  deleteBadge: {
    position: 'absolute',
    top: -8,
    left: 84,
    backgroundColor: '#ff0033',
    borderRadius: 12,
    width: 26,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#ff0033',
    shadowOpacity: 0.8,
    shadowOffset: { width: 0, height: 0 },
    shadowRadius: 6,
  },
  deleteBadgeText: {
    fontSize: 14,
    color: '#fff',
  },
  submitButton: {
    backgroundColor: '#00f0ff',
    padding: 15,
    borderRadius: 12,
    marginTop: 20,
    width: '100%',
    shadowColor: '#00f0ff',
    shadowOpacity: 0.8,
    shadowOffset: { width: 0, height: 0 },
    shadowRadius: 8,
  },
  submitButtonText: {
    color: '#0d0d0f',
    textAlign: 'center',
    fontWeight: 'bold',
    fontSize: 15,
  },
  backButtonText: {
    color: '#00f0ff',
  },
  infoText: {
    marginTop: 14,
    fontSize: 12,
    color: '#aaa',
    textAlign: 'center',
  },
});