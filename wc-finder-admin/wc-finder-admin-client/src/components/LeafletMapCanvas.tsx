"use client";

import { useEffect, useRef } from "react";
import type { DivIcon, LeafletMouseEvent, Map as LeafletMap, Marker } from "leaflet";

interface LeafletMapCanvasProps {
  latitude: number | null;
  longitude: number | null;
  onPick: (latitude: number, longitude: number) => void;
  ariaLabel?: string;
}

type LeafletModule = {
  map: typeof import("leaflet").map;
  tileLayer: typeof import("leaflet").tileLayer;
  divIcon: typeof import("leaflet").divIcon;
  marker: typeof import("leaflet").marker;
};

interface PickHandlerRef {
  current: (latitude: number, longitude: number) => void;
}

const DEFAULT_CENTER: [number, number] = [10.7769, 106.7009];
const DEFAULT_ZOOM = 12;
const PICKED_ZOOM = 16;

function validCoordinates(
  latitude: number | null,
  longitude: number | null,
): [number, number] | null {
  if (
    typeof latitude !== "number" ||
    typeof longitude !== "number" ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude)
  ) {
    return null;
  }
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    return null;
  }
  return [latitude, longitude];
}

function attachMarkerEvents(marker: Marker, onPickRef: PickHandlerRef) {
  marker.on("dragend", () => {
    const position = marker.getLatLng();
    onPickRef.current(position.lat, position.lng);
  });
}

export default function LeafletMapCanvas({
  latitude,
  longitude,
  onPick,
  ariaLabel = "Bản đồ chọn vị trí WC. Nhấp vào bản đồ hoặc kéo ghim để chọn tọa độ.",
}: LeafletMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const leafletRef = useRef<LeafletModule | null>(null);
  const iconRef = useRef<DivIcon | null>(null);

  const latitudeRef = useRef(latitude);
  const longitudeRef = useRef(longitude);
  const onPickRef = useRef(onPick);

  useEffect(() => {
    latitudeRef.current = latitude;
    longitudeRef.current = longitude;
    onPickRef.current = onPick;
  }, [latitude, longitude, onPick]);

  useEffect(() => {
    let cancelled = false;
    let resizeTimer: number | null = null;
    let observer: ResizeObserver | null = null;

    async function init() {
      const host = containerRef.current;
      if (!host) {
        return;
      }
      const loaded = await import("leaflet");
      if (cancelled) {
        return;
      }
      const L = ((loaded as unknown as { default?: LeafletModule }).default ??
        loaded) as unknown as LeafletModule;

      const initial = validCoordinates(
        latitudeRef.current,
        longitudeRef.current,
      );
      const center = initial ?? DEFAULT_CENTER;
      const leafletMap = L.map(host, {
        center,
        zoom: initial ? PICKED_ZOOM : DEFAULT_ZOOM,
        zoomControl: true,
        scrollWheelZoom: false,
        attributionControl: true,
      });

      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(leafletMap);

      const icon = L.divIcon({
        className: "flushy-map-pin-wrap",
        html: '<span class="flushy-map-pin"><span class="flushy-map-pin-dot"></span></span>',
        iconSize: [34, 44],
        iconAnchor: [17, 42],
      });

      mapRef.current = leafletMap;
      leafletRef.current = L;
      iconRef.current = icon;

      if (initial) {
        const marker = L.marker(initial, {
          icon,
          draggable: true,
          keyboard: false,
        }).addTo(leafletMap);
        attachMarkerEvents(marker, onPickRef);
        markerRef.current = marker;
      }

      leafletMap.on("click", (event: LeafletMouseEvent) => {
        const lat = event.latlng.lat;
        const lng = event.latlng.lng;
        if (markerRef.current) {
          markerRef.current.setLatLng([lat, lng]);
        } else {
          const marker = L.marker([lat, lng], {
            icon,
            draggable: true,
            keyboard: false,
          }).addTo(leafletMap);
          attachMarkerEvents(marker, onPickRef);
          markerRef.current = marker;
        }
        onPickRef.current(lat, lng);
      });

      leafletMap.whenReady(() => {
        leafletMap.invalidateSize();
      });
      resizeTimer = window.setTimeout(() => {
        leafletMap.invalidateSize();
      }, 180);
      if (typeof ResizeObserver !== "undefined") {
        observer = new ResizeObserver(() => {
          leafletMap.invalidateSize();
        });
        observer.observe(host);
      }
    }

    void init();

    return () => {
      cancelled = true;
      if (resizeTimer !== null) {
        window.clearTimeout(resizeTimer);
      }
      observer?.disconnect();
      const currentMap = mapRef.current;
      if (currentMap) {
        currentMap.remove();
        mapRef.current = null;
        markerRef.current = null;
        leafletRef.current = null;
        iconRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const L = leafletRef.current;
    const icon = iconRef.current;
    if (!map || !L || !icon) {
      return;
    }
    const coords = validCoordinates(latitude, longitude);
    if (!coords) {
      if (markerRef.current) {
        markerRef.current.remove();
        markerRef.current = null;
      }
      return;
    }
    if (markerRef.current) {
      markerRef.current.setLatLng(coords);
    } else {
      const marker = L.marker(coords, {
        icon,
        draggable: true,
        keyboard: false,
      }).addTo(map);
      attachMarkerEvents(marker, onPickRef);
      markerRef.current = marker;
    }
    const timer = window.setTimeout(() => {
      if (!map.getBounds().pad(0.25).contains(coords)) {
        map.panTo(coords);
      }
    }, 250);
    return () => {
      window.clearTimeout(timer);
    };
  }, [latitude, longitude]);

  return (
    <div
      ref={containerRef}
      className="flushy-map-container h-72 w-full overflow-hidden rounded-xl border border-line bg-surface-muted"
      role="application"
      aria-label={ariaLabel}
    />
  );
}
