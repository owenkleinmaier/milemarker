import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { Place } from "../core/types.ts";

export type TripMap = {
  show: (start: Place, stops: Place[], end: Place, line?: [number, number][]) => void;
  resize: () => void;
};

export function createMap(container: HTMLElement): TripMap {
  const map = L.map(container, { zoomControl: true }).setView([39.5, -98.35], 4);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 18,
  }).addTo(map);
  const layer = L.layerGroup().addTo(map);

  const marker = (p: Place, label: string, kind: string) =>
    L.marker([p.lat, p.lon], {
      icon: L.divIcon({ className: `pin ${kind}`, html: label, iconSize: [26, 26] }),
      title: p.name,
    });

  return {
    show(start, stops, end, line) {
      layer.clearLayers();
      const points = [start, ...stops, end].map((p) => [p.lat, p.lon] as [number, number]);
      L.polyline(line ?? points, { color: "#9fb88a", weight: 3, opacity: 0.8 }).addTo(layer);
      marker(start, "S", "start").addTo(layer);
      stops.forEach((p, i) => {
        marker(p, String(i + 1), "via").addTo(layer);
      });
      if (end.lat !== start.lat || end.lon !== start.lon) marker(end, "E", "end").addTo(layer);
      map.fitBounds(L.latLngBounds(points), { padding: [30, 30], maxZoom: 9 });
    },
    resize: () => map.invalidateSize(),
  };
}
