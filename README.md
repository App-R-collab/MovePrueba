# MoveNet

MoveNet es una aplicación de transporte tipo ride-sharing desarrollada con **Expo React Native** y **Supabase** como backend.

---

## Estructura del proyecto

assets/
└─ .png
App.js
config.js
DriverScreen.js
HomeScreen.js
LoginScreen.js
package.json
README.md
RegisterScreen.js
RideDetailScreen.js
RoleSelectionScreen.js
supabaseClient.js
toastConfig.js

yaml
Copiar
Editar

---

## Pantallas principales

- **LoginScreen.js**: Pantalla de inicio de sesión.
- **RoleSelectionScreen.js**: Selección de rol de usuario (Conductor o Pasajero).
- **HomeScreen.js**: Pantalla principal dependiendo del rol.
- **DriverScreen.js**: Funciones y panel del conductor.
- **RideDetailScreen.js**: Detalles del viaje.
- **RegisterScreen.js**: Registro de nuevos usuarios.

---

## Supabase

Se utiliza Supabase como backend para manejar autenticación, usuarios, viajes, pagos y promociones.  
Asegúrate de crear un archivo `.env` con las siguientes variables:

SUPABASE_URL=<tu_url_de_supabase>
SUPABASE_ANON_KEY=<tu_anon_key>

yaml
Copiar
Editar

> ⚠️ Nunca dejes estas credenciales en el código.

---

## Tablas principales

- **custom_user**: Información de los usuarios.
- **driver**: Datos de conductores.
- **passenger**: Datos de pasajeros.
- **trip**: Información de los viajes.
- **chat_message**: Mensajes entre usuarios.
- **earning**: Ganancias y pagos.
- **promotion** y **user_promotion**: Promociones y usuarios que las reciben.
- **report**: Reportes de usuarios sobre viajes o incidencias.
- **profiles**: Roles y perfiles de usuario.

---

## Configuración

1. Clona el repositorio.
2. Ejecuta `npm install` para instalar dependencias.
3. Copia `.env.example` a `.env` y agrega tus credenciales de Supabase.
4. Ejecuta `expo start` para iniciar la aplicación.

---

## Dependencias principales

- **expo**
- **react-native**
- **@supabase/supabase-js**
- **react-navigation**
- **react-native-toast-message**

---

## Documentación adicional

- Las rutas y navegación se manejan en `App.js`.
- Configuración de Supabase en `supabaseClient.js`.
- Configuración de notificaciones y mensajes en `toastConfig.js`.
