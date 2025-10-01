// components/ConditionalMapView.js
import React from "react";
import { Platform } from "react-native";

let MapViewComponent;
let MarkerComponent;
let PolylineComponent;

if (Platform.OS !== "web") {
  // 📱 iOS / Android → react-native-maps (estilo tipo Waze)
  const { default: RNMapView, Marker, Polyline, PROVIDER_GOOGLE } = require("react-native-maps");
  
  const wazeStyle = [
    {
      featureType: "road.highway",
      elementType: "geometry",
      stylers: [{ color: "#9c27b0" }], // morado intenso
    },
    {
      featureType: "road.arterial",
      elementType: "geometry",
      stylers: [{ color: "#e91e63" }], // rosa fuerte
    },
    {
      featureType: "road.local",
      elementType: "geometry",
      stylers: [{ color: "#673ab7" }], // violeta más suave
    },
    {
      featureType: "landscape",
      elementType: "geometry",
      stylers: [{ color: "#212121" }], // fondo oscuro
    },
    {
      featureType: "poi",
      elementType: "geometry",
      stylers: [{ color: "#2c2c2c" }], // puntos discretos
    },
    {
      featureType: "water",
      elementType: "geometry",
      stylers: [{ color: "#2196f3" }], // azul fuerte
    },
    {
      featureType: "all",
      elementType: "labels.text.fill",
      stylers: [{ color: "#ffffff" }], // labels blancos
    },
  ];

  MapViewComponent = ({ children, style, region }) => (
    <RNMapView
      style={[{ flex: 1, borderRadius: 20, overflow: "hidden" }, style]}
      region={region}
      provider={PROVIDER_GOOGLE}
      customMapStyle={wazeStyle}
    >
      {children}
    </RNMapView>
  );

  MarkerComponent = Marker;
  PolylineComponent = Polyline;
} else {
  // 🌐 Web → react-leaflet
  const { MapContainer, TileLayer, Marker: LeafletMarker, Popup, Polyline: LeafletPolyline } = require("react-leaflet");
  const L = require("leaflet");
  const ReactDOMServer = require("react-dom/server");

  // Inyectar CSS solo una vez
  if (!document.querySelector("#leaflet-css")) {
    const leafletCSS = document.createElement("link");
    leafletCSS.id = "leaflet-css";
    leafletCSS.rel = "stylesheet";
    leafletCSS.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
    document.head.appendChild(leafletCSS);
  }

  // Ícono por defecto
  const DefaultIcon = L.icon({
    iconUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png",
    shadowUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png",
    iconSize: [25, 41],
    iconAnchor: [12, 41],
  });
  L.Marker.prototype.options.icon = DefaultIcon;

  MapViewComponent = ({ children, style, region }) => {
    const { latitude, longitude } = region || {};
    const center = [latitude || 0, longitude || 0];

    const mapRef = React.useRef(null);

    // Se ejecuta solo una vez para crear el control del botón
    React.useEffect(() => {
      if (!mapRef.current) return;

      const map = mapRef.current;

      // Evitar duplicados si el componente se re-renderiza
      if (map._customControlAdded) return;
      map._customControlAdded = true;

      // Crear un botón de Leaflet
      const customControl = L.control({ position: "topleft" }); // ⬅️ debajo de + y -
      customControl.onAdd = function () {
        const btn = L.DomUtil.create("button", "leaflet-bar");
        btn.innerHTML = "🎯"; // tu icono
        btn.style.backgroundColor = "#00faff";
        btn.style.cursor = "pointer";
        btn.style.border = "none";
        btn.style.width = "34px";
        btn.style.height = "34px";

        // Acción al hacer click
        btn.onclick = () => {
          // Usamos 'region' que está en el scope del componente padre
          if (region?.latitude && region?.longitude) {
            map.setView([region.latitude, region.longitude], 15, { animate: true });
          }
        };

        return btn;
      };

      customControl.addTo(map);

      return () => {
        customControl.remove();
        // Limpiamos la bandera si el componente se desmonta
        if (map) {
          map._customControlAdded = false;
        }
      };
    }, []); // 👈 Array vacío para que se ejecute solo una vez

    return (
      <div
        style={{
          width: "100%",
          height: "100%",
          borderRadius: 20,
          overflow: "hidden",
          ...style,
        }}
      >
        <MapContainer
          center={center}
          zoom={15}
          style={{ width: "100%", height: "100%" }}
          whenCreated={(map) => {
            mapRef.current = map;

            // 👉 Simular fitToCoordinates en web
            mapRef.current.fitToCoordinates = (points, options = {}) => {
              if (!points || points.length === 0) return;
              const bounds = L.latLngBounds(points.map(p => [p.latitude, p.longitude]));
              const padding = options.edgePadding ? [options.edgePadding.top || 50, options.edgePadding.right || 50] : [50, 50];
              map.fitBounds(bounds, { padding: padding });
            };
          }}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a> &copy; <a href="https://carto.com/">Carto</a>'
            url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png"
            subdomains={["a", "b", "c", "d"]}
          />
          {children}
        </MapContainer>
      </div>
    );
  };

  MarkerComponent = ({ coordinate, title, children }) => {
    const position = [coordinate.latitude, coordinate.longitude];
    let customIcon;

    // Si el marcador tiene un ícono personalizado (children), lo usamos.
    if (children) {
      const iconHTML = ReactDOMServer.renderToString(children);
      customIcon = new L.DivIcon({
        html: iconHTML,
        className: "", // Sin clase extra para no interferir con los estilos del ícono.
        iconSize: [24, 24],
        iconAnchor: [12, 24],
      });
    }

    return (
      <LeafletMarker position={position} icon={customIcon}>
        {title && <Popup>{title}</Popup>}
      </LeafletMarker>
    );
  };

  // Wrapper para Polyline en web
  PolylineComponent = ({ coordinates, ...props }) => {
    const positions = coordinates.map(c => [c.latitude, c.longitude]);
    return <LeafletPolyline positions={positions} color={props.strokeColor || 'blue'} weight={props.strokeWidth || 3} />;
  };
}

export const MapView = MapViewComponent;
export const Marker = MarkerComponent;
export const Polyline = PolylineComponent;
