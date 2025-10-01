import React, { useEffect, useMemo, useState, useCallback } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  ActivityIndicator,
  Alert,
  Platform,
  RefreshControl,
  Modal,
  TextInput,
  KeyboardAvoidingView,
} from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { supabase } from "./supabaseClient"; // ajusta la ruta si tu cliente está en otro lugar
import { PDFDocument, StandardFonts, rgb, PDFName, PDFString } from "pdf-lib";
import * as FileSystem from "expo-file-system";
import * as Sharing from "expo-sharing";

/* ========= Config ========= */
const ADMIN_PASSWORD = "1234"; // TODO: mover a un secreto/variável de entorno en producción

/* ========= Helpers ========= */

const sanitizeForFileName = (s) => {
  return String(s || "")
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\w\-\.]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");
};

// Vista puede exponer driver_id o solo id; usamos fallback seguro
const getDriverBaseId = (row) => {
  return row?.driver_id ?? row?.drivers_id ?? row?.base_driver_id ?? row?.id;
};

const parseSupabaseStorageUrl = (url) => {
  if (!url) return null;
  try {
    const re = /\/storage\/v1\/object\/(public|sign)\/([^/]+)\/(.+)/;
    const m = url.match(re);
    if (!m) return null;
    const bucket = m[2];
    const path = decodeURIComponent(m[3].split("?")[0]);
    return { bucket, path };
  } catch {
    return null;
  }
};

const createSignedUrlForPublicUrl = async (publicUrl, expiresInSec = 1800) => {
  if (!publicUrl) return null;
  try {
    const parsed = parseSupabaseStorageUrl(publicUrl);
    if (!parsed) return publicUrl;
    const { bucket, path } = parsed;
    const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, expiresInSec);
    if (error || !data?.signedUrl) return publicUrl;
    return data.signedUrl;
  } catch {
    return publicUrl;
  }
};

/* ========= PDF con enlaces clicables (pdf-lib) ========= */

const generateDriverLinksPdf = async (driver) => {
  try {
    const vehicleUrl = await createSignedUrlForPublicUrl(driver.vehicle_photo_url);
    const licenseUrl = await createSignedUrlForPublicUrl(driver.license_photo_url);
    const soatUrl = await createSignedUrlForPublicUrl(driver.soat_photo_url);
    const techUrl = await createSignedUrlForPublicUrl(driver.tech_review_photo_url);

    const pdfDoc = await PDFDocument.create();
    const page = pdfDoc.addPage([600, 800]);
    const { height } = page.getSize();
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);

    let y = height - 50;

    page.drawText(`Documentos de ${driver.admin_name || driver.full_name || "Conductor"}`, {
      x: 50,
      y,
      size: 20,
      font,
      color: rgb(0, 0.7, 0.9),
    });

    y -= 40;
    page.drawText(`Email: ${driver.email || "-"}`, { x: 50, y, size: 12, font });
    y -= 20;
    page.drawText(`Placa: ${driver.admin_plate || driver.plate || "-"}`, { x: 50, y, size: 12, font });
    y -= 20;
    page.drawText(`Vehículo: ${driver.admin_vehicle || driver.vehicle || "-"}`, { x: 50, y, size: 12, font });

    y -= 40;
    page.drawText("Enlaces a documentos:", { x: 50, y, size: 14, font });

    y -= 30;

    const linkAnnotsRefs = [];
    const addLink = (label, url) => {
      const fontSize = 12;
      if (!url) {
        page.drawText(`${label}: No disponible`, {
          x: 60,
          y,
          size: fontSize,
          font,
          color: rgb(0.5, 0.5, 0.5),
        });
        y -= 20;
        return;
      }

      const labelText = `${label}: `;
      const labelWidth = font.widthOfTextAtSize(labelText, fontSize);
      const urlWidth = font.widthOfTextAtSize(url, fontSize);
      const textHeight = fontSize;

      page.drawText(labelText, { x: 60, y, size: fontSize, font, color: rgb(0, 0, 0) });
      page.drawText(url, { x: 60 + labelWidth, y, size: fontSize, font, color: rgb(0, 0, 1) });

      const x1 = 60 + labelWidth;
      const y1 = y - 2;
      const x2 = 60 + labelWidth + urlWidth;
      const y2 = y + textHeight;

      const linkDict = pdfDoc.context.obj({
        Type: PDFName.of("Annot"),
        Subtype: PDFName.of("Link"),
        Rect: [x1, y1, x2, y2],
        Border: [0, 0, 0],
        A: pdfDoc.context.obj({
          Type: PDFName.of("Action"),
          S: PDFName.of("URI"),
          URI: PDFString.of(url),
        }),
      });

      const linkRef = pdfDoc.context.register(linkDict);
      linkAnnotsRefs.push(linkRef);

      y -= 20;
    };

    addLink("Vehículo", vehicleUrl);
    addLink("Licencia", licenseUrl);
    addLink("SOAT", soatUrl);
    addLink("Revisión Técnico-Mecánica", techUrl);

    if (linkAnnotsRefs.length > 0) {
      page.node.set(PDFName.of("Annots"), pdfDoc.context.obj(linkAnnotsRefs));
    }

    const placa = sanitizeForFileName(driver.admin_plate || driver.plate || "SIN_PLACA");
    const fileName = `documentos_${placa}.pdf`;

    if (Platform.OS === "web") {
      const dataUri = await pdfDoc.saveAsBase64({ dataUri: true });
      const a = document.createElement("a");
      a.href = dataUri;
      a.download = fileName;
      a.style.display = "none";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return true;
    }

    const pdfBase64 = await pdfDoc.saveAsBase64({ dataUri: false });
    const pdfPath = `${FileSystem.cacheDirectory}${fileName}`;
    await FileSystem.writeAsStringAsync(pdfPath, pdfBase64, {
      encoding: FileSystem.EncodingType.Base64,
    });

    try {
      const isShareAvailable = await Sharing.isAvailableAsync();
      if (isShareAvailable) {
        await Sharing.shareAsync(pdfPath, {
          dialogTitle: fileName,
          mimeType: "application/pdf",
          UTI: "com.adobe.pdf",
        });
      } else {
        Alert.alert("PDF generado", `Ubicación: ${pdfPath}`);
      }
      return true;
    } catch {
      Alert.alert("PDF generado", `Ubicación: ${pdfPath}`);
      return true;
    }
  } catch (e) {
    console.error("Error al generar PDF:", e);
    Alert.alert("Error", "No se pudo generar/descargar el PDF: " + (e?.message || e));
    return false;
  }
};

/* ========= UI Auxiliares ========= */

const StatusBadge = ({ status }) => {
  const s = (status || "").toLowerCase();
  const map = {
    pending: "#a37900",
    submitted: "#007aa3",
    new: "#6b6b6b",
    approved: "#1b8a3e",
    rejected: "#b02a2a",
  };
  const color = map[s] || "#555";
  return (
    <View style={[styles.statusBadge, { backgroundColor: color }]}>
      <Text style={styles.statusBadgeText}>{(status ?? "SIN ESTADO").toUpperCase()}</Text>
    </View>
  );
};

const FilterBar = ({ value, onChange }) => {
  const items = [
    { key: "pending", label: "Pendientes" },
    { key: "approved", label: "Aprobados" },
    { key: "rejected", label: "Rechazados" },
  ];
  return (
    <View style={styles.filterBar}>
      {items.map((it) => {
        const selected = value === it.key;
        return (
          <TouchableOpacity
            key={it.key}
            style={[styles.filterChip, selected && styles.filterChipSelected]}
            onPress={() => onChange(it.key)}
          >
            <Text style={[styles.filterChipText, selected && styles.filterChipTextSelected]}>
              {it.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

const DriverItem = ({ driver, onApprove, onReject, onDownload }) => {
  const isFinal = ["approved", "rejected"].includes((driver.status || "").toLowerCase());
  return (
    <View style={styles.driverCard}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Text style={styles.driverName}>
          {driver.admin_name || "Sin nombre registrado"}
        </Text>
        <StatusBadge status={driver.status} />
      </View>

      <Text style={styles.driverInfo}>Email: {driver.email || "-"}</Text>
      <Text style={styles.driverInfo}>Placa: {driver.admin_plate || "-"}</Text>
      <Text style={styles.driverInfo}>Vehículo: {driver.admin_vehicle || "-"}</Text>

      <Text style={styles.driverDate}>
        Solicitud:{" "}
        {driver.created_at
          ? new Date(driver.created_at).toLocaleString("es-CO", {
              dateStyle: "long",
              timeStyle: "short",
            })
          : "-"}
      </Text>

      <TouchableOpacity
        style={[styles.button, styles.downloadButton]}
        onPress={() => onDownload(driver)}
      >
        <Text style={styles.buttonText}>📄 Descargar PDF</Text>
      </TouchableOpacity>

      {!isFinal && (
        <View style={styles.buttonContainer}>
          <TouchableOpacity
            style={[styles.button, styles.approveButton]}
            onPress={() => onApprove(driver)}
          >
            <Text style={styles.buttonText}>Aprobar</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.button, styles.rejectButton]}
            onPress={() => onReject(driver)}
          >
            <Text style={styles.buttonText}>Rechazar</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
};

/* ========= Modal de contraseña ========= */

const AdminPasswordModal = ({ visible, onCancel, onSuccess }) => {
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = () => {
    if (submitting) return;
    setSubmitting(true);
    if (password === ADMIN_PASSWORD) {
      setSubmitting(false);
      setPassword("");
      onSuccess?.();
    } else {
      setSubmitting(false);
      Alert.alert("Acceso denegado", "Contraseña incorrecta.");
    }
  };

  const handleCancel = () => {
    setPassword("");
    onCancel?.();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleCancel}>
      <View style={styles.modalBackdrop}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={{ width: "100%" }}
        >
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Acceso administrador</Text>
            <Text style={styles.modalSubtitle}>Ingresa la contraseña</Text>
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="Contraseña"
              placeholderTextColor="#aaa"
              secureTextEntry
              autoFocus
              style={styles.input}
              onSubmitEditing={handleSubmit}
              returnKeyType="done"
            />

            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={[styles.button, styles.modalCancelButton]}
                onPress={handleCancel}
                disabled={submitting}
              >
                <Text style={styles.buttonText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.button, styles.modalOkButton]}
                onPress={handleSubmit}
                disabled={submitting}
              >
                {submitting ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.buttonText}>Entrar</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
};

/* ========= Pantalla Principal ========= */

export default function AdminScreen({ navigation }) {
  const [drivers, setDrivers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState(null);
  const [filterStatus, setFilterStatus] = useState("pending");

  const [isAuthorized, setIsAuthorized] = useState(false);
  const [showPassModal, setShowPassModal] = useState(true);

  const fetchDrivers = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("drivers_admin_view")
      .select("*")
      .order("created_at", { ascending: true });

    if (error) {
      console.error("Error fetching drivers_admin_view:", error);
      Alert.alert("Error", "No se pudieron cargar los conductores.");
      setDrivers([]);
    } else {
      setDrivers(data || []);
    }
    setLoading(false);
  };

  useEffect(() => {
    if (isAuthorized) {
      fetchDrivers();
    }
  }, [isAuthorized]);

  useFocusEffect(
    useCallback(() => {
      if (isAuthorized) {
        fetchDrivers();
      }
    }, [isAuthorized])
  );

  const filteredDrivers = useMemo(() => {
    const f = (filterStatus || "").toLowerCase();
    return drivers.filter((d) => (d.status || "").toLowerCase() === f);
  }, [drivers, filterStatus]);

  const updateLocalStatus = (viewRowId, status) => {
    setDrivers((prev) =>
      prev.map((d) => (d.id === viewRowId ? { ...d, status } : d))
    );
  };

  const guardNotAuthorized = () => {
    if (!isAuthorized) {
      Alert.alert("Acceso requerido", "Debes ingresar la contraseña de administrador.");
      setShowPassModal(true);
      return true;
    }
    return false;
  };

  const handleApprove = async (driver) => {
    if (guardNotAuthorized()) return;
    try {
      setActionLoadingId(driver.id);
      const baseId = getDriverBaseId(driver);
      if (!baseId) {
        Alert.alert("Error", "No se encontró id base para actualizar.");
        return;
      }

      const { data, error } = await supabase.rpc("admin_set_driver_status", {
        p_driver_id: String(baseId),
        p_status: "approved",
      });

      if (error) {
        console.error("Supabase RPC error (approve):", error);
        throw error;
      }

      updateLocalStatus(driver.id, "approved");
      Alert.alert("Éxito", "Conductor aprobado.");
    } catch (err) {
      console.error("Error al aprobar:", err);
      Alert.alert(
        "Error al aprobar",
        err?.message || "No se pudo aprobar el conductor."
      );
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleReject = async (driver) => {
    if (guardNotAuthorized()) return;
    try {
      setActionLoadingId(driver.id);
      const baseId = getDriverBaseId(driver);
      if (!baseId) {
        Alert.alert("Error", "No se encontró id base para actualizar.");
        return;
      }

      const { data, error } = await supabase.rpc("admin_set_driver_status", {
        p_driver_id: String(baseId),
        p_status: "rejected",
      });

      if (error) {
        console.error("Supabase RPC error (reject):", error);
        throw error;
      }

      updateLocalStatus(driver.id, "rejected");
      Alert.alert("Listo", "Conductor rechazado.");
    } catch (err) {
      console.error("Error al rechazar:", err);
      Alert.alert(
        "Error al rechazar",
        err?.message || "No se pudo rechazar el conductor."
      );
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleDownload = async (driver) => {
    if (guardNotAuthorized()) return;
    await generateDriverLinksPdf(driver);
  };

  const onPassSuccess = () => {
    setIsAuthorized(true);
    setShowPassModal(false);
  };

  const onPassCancel = () => {
    if (navigation?.canGoBack?.()) {
      navigation.goBack();
    } else {
      setShowPassModal(false);
      setIsAuthorized(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Panel de Administrador</Text>

      <TouchableOpacity
        style={styles.backButton}
        onPress={() =>
          navigation?.canGoBack?.() ? navigation.goBack() : navigation?.navigate?.("Home")
        }
      >
        <Text style={styles.backButtonText}>Volver</Text>
      </TouchableOpacity>

      <AdminPasswordModal
        visible={showPassModal && !isAuthorized}
        onCancel={onPassCancel}
        onSuccess={onPassSuccess}
      />

      {!isAuthorized ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: "#fff" }}>
            Ingresa la contraseña de administrador para continuar.
          </Text>
        </View>
      ) : (
        <>
          <FilterBar value={filterStatus} onChange={setFilterStatus} />

          {loading ? (
            <ActivityIndicator size="large" color="#fff" style={{ marginTop: 50 }} />
          ) : (
            <FlatList
              data={filteredDrivers}
              keyExtractor={(item) => String(item.id)}
              refreshControl={
                <RefreshControl refreshing={loading} onRefresh={fetchDrivers} tintColor="#fff" />
              }
              renderItem={({ item }) => (
                <DriverItem
                  driver={item}
                  onApprove={handleApprove}
                  onReject={handleReject}
                  onDownload={handleDownload}
                />
              )}
              contentContainerStyle={{ paddingBottom: 100 }}
              ListEmptyComponent={() => (
                <Text style={{ textAlign: "center", marginTop: 40, color: "#ccc" }}>
                  No hay conductores {filterStatus}.
                </Text>
              )}
            />
          )}
        </>
      )}
    </View>
  );
}

/* ========= Estilos ========= */

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#121212", padding: 16 },
  title: { color: "#fff", fontSize: 20, fontWeight: "bold", marginBottom: 12, textAlign: "center" },
  backButton: { position: "absolute", top: 40, left: 16, padding: 6 },
  backButtonText: { color: "#4da6ff", fontSize: 14 },

  filterBar: { flexDirection: "row", justifyContent: "center", marginVertical: 8, flexWrap: "wrap" },
  filterChip: {
    borderWidth: 1,
    borderColor: "#777",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    marginHorizontal: 6,
    marginVertical: 4,
  },
  filterChipSelected: { backgroundColor: "#4da6ff", borderColor: "#4da6ff" },
  filterChipText: { color: "#aaa" },
  filterChipTextSelected: { color: "#fff", fontWeight: "bold" },

  driverCard: {
    backgroundColor: "#1e1e1e",
    borderRadius: 10,
    padding: 14,
    marginVertical: 8,
    shadowColor: "#000",
    shadowOpacity: 0.4,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 6,
    elevation: 4,
  },
  driverName: { fontSize: 18, fontWeight: "bold", color: "#fff", marginBottom: 4 },
  driverInfo: { color: "#ccc", fontSize: 14 },
  driverDate: { color: "#888", fontSize: 12, marginTop: 6 },

  statusBadge: { borderRadius: 12, paddingHorizontal: 8, paddingVertical: 4 },
  statusBadgeText: { fontSize: 12, fontWeight: "bold", color: "#fff" },

  buttonContainer: { flexDirection: "row", marginTop: 10 },
  button: { flex: 1, padding: 10, borderRadius: 6, alignItems: "center", marginHorizontal: 4 },
  buttonText: { color: "#fff", fontWeight: "bold" },
  approveButton: { backgroundColor: "#28a745" },
  rejectButton: { backgroundColor: "#dc3545" },
  downloadButton: { backgroundColor: "#007bff", marginTop: 10 },

  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.7)",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  modalCard: {
    backgroundColor: "#222",
    padding: 20,
    borderRadius: 10,
    width: "100%",
    maxWidth: 400,
  },
  modalTitle: { color: "#fff", fontSize: 18, fontWeight: "bold", marginBottom: 8 },
  modalSubtitle: { color: "#aaa", fontSize: 14, marginBottom: 12 },
  input: {
    backgroundColor: "#333",
    color: "#fff",
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 16,
  },
  modalButtons: { flexDirection: "row", justifyContent: "flex-end" },
  modalCancelButton: { backgroundColor: "#555", marginRight: 8 },
  modalOkButton: { backgroundColor: "#4da6ff" },
});
