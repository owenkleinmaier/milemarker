import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { Focus, LatLon } from "../core/route.ts";
import type { Place } from "../core/types.ts";

export type TripMap = {
  show: (places: Place[], legs: LatLon[][]) => void;
  zoomTo: (focus?: Focus) => void;
  resize: () => void;
};

const ROUTE = "#9fb88a";
const ACTIVE = "#b9d870";

export function createMap(container: HTMLElement): TripMap {
  const map = L.map(container, { zoomControl: true }).setView([39.5, -98.35], 4);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 18,
  }).addTo(map);
  const layer = L.layerGroup().addTo(map);
  let places: Place[] = [];
  let lines: L.Polyline[] = [];
  let shownKey = "";
  let current: Focus | undefined;

  const marker = (p: Place, label: string, kind: string) =>
    L.marker([p.lat, p.lon], {
      icon: L.divIcon({ className: `pin ${kind}`, html: label, iconSize: [26, 26] }),
      title: p.name,
    });

  const style = () => {
    lines.forEach((line, i) => {
      const active = current?.kind === "leg" && current.index === i;
      const dimmed = current?.kind === "leg" && !active;
      line.setStyle({
        color: active ? ACTIVE : ROUTE,
        weight: active ? 5 : 3,
        opacity: dimmed ? 0.35 : 0.85,
      });
      if (active) line.bringToFront();
    });
  };

  const frame = () => {
    const leg = current?.kind === "leg" ? lines[current.index] : undefined;
    const stop = current?.kind === "stop" ? places[current.index + 1] : undefined;
    if (leg) map.fitBounds(leg.getBounds(), { padding: [40, 40], maxZoom: 11 });
    else if (stop) map.setView([stop.lat, stop.lon], 10);
    else if (places.length) {
      map.fitBounds(L.latLngBounds(places.map((p) => [p.lat, p.lon])), {
        padding: [30, 30],
        maxZoom: 9,
      });
    }
  };

  return {
    show(next, legs) {
      layer.clearLayers();
      places = next;
      lines = legs.map((leg) => L.polyline(leg).addTo(layer));
      const [start, ...rest] = next;
      const end = rest.pop();
      if (!start) return;
      marker(start, "S", "start").addTo(layer);
      rest.forEach((p, i) => {
        marker(p, String(i + 1), "via").addTo(layer);
      });
      if (end && (end.lat !== start.lat || end.lon !== start.lon)) {
        marker(end, "E", "end").addTo(layer);
      }
      style();
      const key = next.map((p) => `${p.lat},${p.lon}`).join("|");
      if (key !== shownKey) {
        shownKey = key;
        frame();
      }
    },
    zoomTo(next) {
      current = next;
      style();
      frame();
    },
    resize: () => map.invalidateSize(),
  };
}
