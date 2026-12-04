"use client";

import { useEffect, useRef, useState } from "react";
import type L from "leaflet";
import { Button } from "@/components/ui/button";
import type { ZonePoint } from "@/lib/delivery-zone";

export function DeliveryZoneMap({ points, onChange }: { points: ZonePoint[]; onChange: (points: ZonePoint[]) => void }) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layers = useRef<L.LayerGroup | null>(null);
  const leaflet = useRef<typeof L | null>(null);
  const pointsRef = useRef(points);
  const changeRef = useRef(onChange);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  pointsRef.current = points;
  changeRef.current = onChange;

  useEffect(() => {
    let cancelled = false;
    let instance: L.Map | null = null;
    async function init() {
      const lib = (await import("leaflet")).default;
      if (cancelled || !container.current) return;
      if (!document.getElementById("leaflet-css")) {
        const link = document.createElement("link");
        link.id = "leaflet-css"; link.rel = "stylesheet";
        link.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
        document.head.appendChild(link);
      }
      leaflet.current = lib;
      instance = lib.map(container.current).setView([9.08, 8.67], 6);
      map.current = instance;
      const streets = lib.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap contributors", maxZoom: 19,
      });
      // Match checkout's satellite view, including road and place labels.
      const satellite = lib.tileLayer("https://mt1.google.com/vt/lyrs=s,h&x={x}&y={y}&z={z}", {
        attribution: "&copy; Google", maxZoom: 20,
      });
      satellite.addTo(instance);
      lib.control.layers({ Street: streets, Satellite: satellite }, {}, { position: "topright" }).addTo(instance);
      layers.current = lib.layerGroup().addTo(instance);
      if (pointsRef.current.length >= 3) instance.fitBounds(lib.latLngBounds(pointsRef.current.map(p => [p.lat, p.lng])), { padding: [30, 30] });
      instance.on("click", (event: L.LeafletMouseEvent) => {
        if (pointsRef.current.length >= 100) return;
        changeRef.current([...pointsRef.current, { lat: event.latlng.lat, lng: event.latlng.lng }]);
      });
      instance.on("locationfound", (event: L.LocationEvent) => instance?.setView(event.latlng, 15));
      instance.on("locationerror", () => setError("Location access failed. Search for a landmark or move the map manually."));
      setReady(true);
    }
    init().catch(() => setError("Unable to open the map. Please reload and try again."));
    return () => { cancelled = true; instance?.remove(); map.current = null; layers.current = null; };
  }, []);

  useEffect(() => {
    if (!ready || !leaflet.current || !layers.current) return;
    const lib = leaflet.current, group = layers.current;
    group.clearLayers();
    points.forEach((p, i) => lib.circleMarker([p.lat, p.lng], { radius: 6, color: "#0E5A43", fillOpacity: 1 })
      .bindTooltip(String(i + 1), { permanent: true }).addTo(group));
    if (points.length >= 3) lib.polygon(points.map(p => [p.lat, p.lng]), { color: "#0E5A43", fillOpacity: 0.2 }).addTo(group);
    else if (points.length === 2) lib.polyline(points.map(p => [p.lat, p.lng]), { color: "#0E5A43" }).addTo(group);
  }, [points, ready]);

  async function search(form: FormData) {
    const query = String(form.get("landmark") || "").trim();
    if (!query) return;
    setError("");
    try {
      const response = await fetch(`https://nominatim.openstreetmap.org/search?format=json&countrycodes=ng&limit=1&q=${encodeURIComponent(query)}`);
      if (!response.ok) throw new Error();
      const results = await response.json();
      if (!results[0]) { setError("Landmark not found. Try a nearby town or use your location."); return; }
      map.current?.setView([Number(results[0].lat), Number(results[0].lon)], 15);
    } catch { setError("Search unavailable. Use your location or move the map manually."); }
  }

  return <div className="space-y-3">
    <form action={search} className="flex flex-wrap gap-2">
      <input name="landmark" aria-label="Search for a landmark" placeholder="Search Ogrute or a nearby landmark" className="min-w-48 flex-1 rounded-md border bg-background px-3 py-2" />
      <Button type="submit" variant="outline" disabled={!ready}>Find on map</Button>
      <Button type="button" variant="outline" disabled={!ready} onClick={() => map.current?.locate({ setView: false, maxZoom: 15 })}>Use my location</Button>
    </form>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <div ref={container} aria-label="Click around the free delivery boundary" className="relative z-0 h-[480px] w-full rounded-xl border" />
    <div className="flex gap-2">
      <Button type="button" variant="outline" disabled={!points.length} onClick={() => onChange(points.slice(0, -1))}>Undo last point</Button>
      <Button type="button" variant="outline" disabled={!points.length} onClick={() => onChange([])}>Clear drawing</Button>
      <span className="self-center text-sm text-muted-foreground">{points.length} points</span>
    </div>
  </div>;
}
