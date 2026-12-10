"use client";

/**
 * Leaflet xaritasi (BSD-2) + OpenStreetMap plitalari (atributsiya majburiy). Faqat brauzerda:
 * sahifa uni `next/dynamic(..., { ssr: false })` bilan kechiktirib yuklaydi.
 * Nomlar DOM matni sifatida qo'yiladi (HTML emas) — XSS bo'lmaydi.
 */
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import * as React from "react";
import {
  boundsOf,
  DEFAULT_MAP_CENTER,
  statusColor,
  type MapCenter,
  type MapPoint,
} from "./fieldMap";

export interface RoutePoint {
  lat: number;
  lng: number;
}

const OSM_TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

export default function SitesMap({
  points,
  selectedId,
  onSelect,
  route,
  attribution,
  center = DEFAULT_MAP_CENTER,
}: {
  points: MapPoint[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  route: RoutePoint[] | null;
  attribution: string;
  /** Obyekt bo'lmaganda xarita shu joydan ochiladi (tenant sozlamasi, standart — O'zbekiston) */
  center?: MapCenter;
}) {
  const container = React.useRef<HTMLDivElement>(null);
  const map = React.useRef<L.Map | null>(null);
  const markers = React.useRef<L.LayerGroup | null>(null);
  const routeLayer = React.useRef<L.LayerGroup | null>(null);
  const select = React.useRef(onSelect);
  const fittedFor = React.useRef("");

  const initialCenter = React.useRef(center);

  React.useEffect(() => {
    select.current = onSelect;
  }, [onSelect]);

  // Sozlama keyinroq yuklansa: nuqtalarga moslanmagan bo'lsa (obyekt yo'q) — markazga o'tadi
  const { lat, lng, zoom } = center;
  React.useEffect(() => {
    initialCenter.current = { lat, lng, zoom };
    const instance = map.current;
    if (!instance || fittedFor.current) return;
    instance.setView([lat, lng], zoom);
  }, [lat, lng, zoom]);

  React.useEffect(() => {
    if (!container.current || map.current) return;
    const instance = L.map(container.current, { zoomControl: true, worldCopyJump: true });
    const link = document.createElement("a");
    link.href = "https://www.openstreetmap.org/copyright";
    link.target = "_blank";
    link.rel = "noreferrer";
    link.textContent = `© ${attribution}`;
    L.tileLayer(OSM_TILES, { maxZoom: 19, attribution: link.outerHTML }).addTo(instance);
    instance.setView(
      [initialCenter.current.lat, initialCenter.current.lng],
      initialCenter.current.zoom,
    );
    markers.current = L.layerGroup().addTo(instance);
    routeLayer.current = L.layerGroup().addTo(instance);
    map.current = instance;
    return () => {
      instance.remove();
      map.current = null;
      markers.current = null;
      routeLayer.current = null;
      fittedFor.current = "";
    };
  }, [attribution]);

  React.useEffect(() => {
    const instance = map.current;
    const layer = markers.current;
    if (!instance || !layer) return;
    layer.clearLayers();
    for (const p of points) {
      const selected = p.id === selectedId;
      const marker = L.circleMarker([p.lat, p.lng], {
        radius: selected ? 10 : 7,
        color: selected ? "#0f172a" : "#ffffff",
        weight: selected ? 3 : 2,
        fillColor: statusColor(p.status),
        fillOpacity: 0.95,
      });
      const label = document.createElement("span");
      label.textContent = p.name;
      marker.bindTooltip(label, { direction: "top", offset: [0, -6] });
      marker.on("click", () => select.current(p.id));
      marker.addTo(layer);
    }
    // Chegaraga faqat nuqtalar to'plami o'zgarganda moslanadi (tanlashda xarita sakramaydi).
    const key = points.map((p) => p.id).join(",");
    const bounds = boundsOf(points);
    if (bounds && key !== fittedFor.current) {
      fittedFor.current = key;
      instance.fitBounds(bounds, { padding: [32, 32], maxZoom: 15 });
    }
  }, [points, selectedId]);

  React.useEffect(() => {
    const instance = map.current;
    const layer = routeLayer.current;
    if (!instance || !layer) return;
    layer.clearLayers();
    if (!route || route.length === 0) return;
    const line = route.map((r) => [r.lat, r.lng] as [number, number]);
    L.polyline(line, { color: "#2563eb", weight: 3, dashArray: "6 6" }).addTo(layer);
    route.forEach((r, i) => {
      // Tartib raqami — faqat son, HTML'ga foydalanuvchi matni tushmaydi.
      L.marker([r.lat, r.lng], {
        icon: L.divIcon({
          className: "",
          html: `<span style="display:grid;place-items:center;width:20px;height:20px;border-radius:9999px;background:#2563eb;color:#fff;font:600 11px/1 system-ui">${i + 1}</span>`,
          iconSize: [20, 20],
          iconAnchor: [10, 24],
        }),
        interactive: false,
      }).addTo(layer);
    });
    const bounds = boundsOf(route);
    if (bounds) instance.fitBounds(bounds, { padding: [40, 40], maxZoom: 15 });
  }, [route]);

  return (
    <div
      ref={container}
      className="h-[min(70vh,640px)] w-full rounded-xl ring-1 ring-border"
      role="region"
      aria-label="map"
    />
  );
}
