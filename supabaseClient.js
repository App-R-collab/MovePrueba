import { Platform } from "react-native";

// 🔹 Polyfills para que Supabase funcione en React Native
if (Platform.OS !== "web") {
  require("fast-text-encoding");
  require("react-native-url-polyfill/auto");
  require("react-native-get-random-values");
} else {
  require("text-encoding-polyfill");
}

import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";

// 🔹 Tu URL y Anon Key de Supabase
const SUPABASE_URL = "https://esgsgpvdnovzecwoqpnv.supabase.co";
const SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVzZ3NncHZkbm92emVjd29xcG52Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTQxNDI3NDcsImV4cCI6MjA2OTcxODc0N30.X2kgB5cOxQ5_3a2GDFzoTsxEkt2g78dGXD26k-qHuzw";

// 🔹 Cliente de Supabase
export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: AsyncStorage,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: Platform.OS === "web",
  },
  realtime: { params: { eventsPerSecond: 10 } },
});

/* ======================
   🔐 AUTH FUNCTIONS
   ====================== */
export const registerUser = async (email, password) => {
  try {
    const { data, error } = await supabase.auth.signUp({ email, password });
    if (error) throw error;
    return { ok: true, user: data.user };
  } catch (err) {
    return { ok: false, error: err.message };
  }
};

export const loginUser = async (email, password) => {
  try {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return { ok: true, user: data.user, session: data.session };
  } catch (err) {
    return { ok: false, error: err.message };
  }
};

export const logoutUser = async () => {
  try {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
};

export const getCurrentUser = async () => {
  try {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data?.user) throw error || new Error("No hay usuario");
    return { ok: true, user: data.user };
  } catch (err) {
    return { ok: false, error: err.message, user: null };
  }
};

/* ======================
   🚖 DRIVERS FUNCTIONS
   ====================== */
export const getDrivers = async () => {
  try {
    const { data, error } = await supabase.from("drivers").select("*");
    if (error) throw error;
    return data;
  } catch (err) {
    console.error("❌ Error getDrivers:", err.message);
    return [];
  }
};

export const addDriverAuthenticated = async (driver) => {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;

    const { data, error } = await supabase
      .from("drivers")
      .insert([{ ...driver, user_id: user.id }])
      .select();

    if (error) throw error;
    return data;
  } catch (err) {
    console.error("❌ Error addDriver:", err.message);
    return null;
  }
};

export const getPendingDrivers = async () => {
  try {
    const { data, error } = await supabase
      .from("drivers")
      .select(`
        id, 
        user_id, 
        email, 
        name, 
        plate_number, 
        vehicle_type, 
        status, 
        created_at,
        vehicle_photo_url,
        license_photo_url,
        soat_photo_url,
        tech_review_photo_url
      `)
      .eq("status", "pending")
      .order("created_at", { ascending: false });

    if (error) throw error;
    return data ?? [];
  } catch (err) {
    console.error("❌ Error getPendingDrivers:", err.message);
    return [];
  }
};

export const deleteDriverDocuments = async (userId) => {
  if (!userId) return { ok: false, error: "No se proporcionó un ID de usuario." };

  try {
    // 1. Listar todos los archivos en la carpeta del usuario
    const { data: files, error: listError } = await supabase.storage
      .from("driver-documents")
      .list(userId, { limit: 10 });

    if (listError) throw listError;
    if (!files || files.length === 0) {
      console.log(`No hay documentos para borrar para el usuario ${userId}.`);
      return { ok: true }; // No hay nada que borrar, así que es un éxito.
    }

    // 2. Eliminar los archivos encontrados
    const filePaths = files.map(file => `${userId}/${file.name}`);
    const { error: removeError } = await supabase.storage.from("driver-documents").remove(filePaths);
    if (removeError) throw removeError;

    return { ok: true };
  } catch (err) {
    console.error("❌ Error deleteDriverDocuments:", err.message);
    return { ok: false, error: err.message };
  }
};

export const subscribeDrivers = (onChange, channelName = "drivers-pending") => {
  const channel = supabase
    .channel(channelName)
    .on("postgres_changes", { event: "*", schema: "public", table: "drivers" }, onChange)
    .subscribe();

  return {
    channel,
    unsubscribe: () => supabase.removeChannel(channel),
  };
};

export const approveDriverByIds = async ({ driverId, userId }) => {
  try {
    const { error: e1 } = await supabase
      .from("drivers")
      .update({ status: "approved" })
      .eq("id", driverId);
    if (e1) throw e1;

    const { error: e2 } = await supabase
      .from("profiles")
      .update({ driver_status: "approved", role: "conductor" })
      .eq("auth_user_id", userId); // Asegúrate que la columna en tu tabla 'profiles' que referencia a 'auth.users.id' se llame así.
    if (e2) throw e2;

    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
};

export const rejectDriverByIds = async ({ driverId, userId }) => {
  try {
    const { error: e1 } = await supabase
      .from("drivers")
      .update({ status: "rejected" })
      .eq("id", driverId);
    if (e1) throw e1;

    const { error: e2 } = await supabase
      .from("profiles")
      .update({ driver_status: "rejected" })
      .eq("auth_user_id", userId); // Asegúrate que la columna en tu tabla 'profiles' que referencia a 'auth.users.id' se llame así.
    if (e2) throw e2;

    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
};

/* ======================
   👤 PROFILE FUNCTIONS
   ====================== */
export const getCurrentUserProfile = async () => {
  try {
    const { data: { user }, error: userErr } = await supabase.auth.getUser();
    if (userErr || !user) throw userErr || new Error("No hay usuario");

    const { data: profile, error } = await supabase
      .from("profiles")
      .select("role, driver_status")
      .eq("auth_user_id", user.id)
      .single();

    if (error) throw error;
    return { ok: true, profile };
  } catch (err) {
    return { ok: false, error: err.message, profile: null };
  }
};
