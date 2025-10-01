// config.js

// Selección de entorno: true = local, false = producción
export const USE_LOCAL = true;

// Hosts
const LOCAL_HOST = 'http://192.50.9.17:8000'; // Cambia a tu IP local real
const PUBLIC_HOST = 'https://movenet.onrender.com';

// Host activo según el entorno
export const API_HOST = USE_LOCAL ? LOCAL_HOST : PUBLIC_HOST;

// Rutas de la API
export const API_ROUTES = {
  TOKEN: `${API_HOST}/api/token/`,
  LOGIN: `${API_HOST}/api/login/`,
  REGISTER: `${API_HOST}/api/register/`,
  PROTECTED: `${API_HOST}/api/protected/`,
  TRIPS: `${API_HOST}/api/trips/`,
};
