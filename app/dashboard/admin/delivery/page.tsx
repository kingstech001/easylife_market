"use client";

import { useEffect, useState } from "react";
import { DeliveryZoneMap } from "@/components/delivery-zone-map";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { isValidBoundary, type DeliveryZone } from "@/lib/delivery-zone";

export default function DeliveryAreaPage() {
  const [zone, setZone] = useState<DeliveryZone>({ enabled: false, points: [] });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    fetch("/api/delivery-zone", { cache: "no-store" }).then(async response => {
      if (!response.ok) throw new Error();
      setZone(await response.json()); setLoaded(true);
    }).catch(() => setMessage("Unable to load the saved area. Reload to try again.")).finally(() => setLoading(false));
  }, []);

  async function save() {
    setSaving(true); setMessage("");
    try {
      const response = await fetch("/api/delivery-zone", {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(zone),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to save area");
      setMessage("Delivery area saved. Checkout will use this boundary.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to save area"); }
    finally { setSaving(false); }
  }

  return <main className="mx-auto max-w-5xl space-y-5 p-4 sm:p-6">
    <h1 className="text-2xl font-semibold">Ogrute free delivery area</h1>
    <p className="text-sm text-muted-foreground">Find Ogrute, zoom in, then click points around the edge of your free delivery area in order. The shaded area joins the last point to the first. Include only places you cover; avoid crossing lines. Undo or clear to redraw.</p>
    <p className="text-sm text-muted-foreground">Free delivery applies to buyer pins inside the saved area from December 1 through December 10, 2026. Outside the area, normal distance rates apply.</p>
    {loading ? <Spinner /> : loaded && <>
      <DeliveryZoneMap points={zone.points} onChange={points => { setZone(current => ({ ...current, points })); setMessage(""); }} />
      <label className="flex items-center gap-2"><input type="checkbox" checked={zone.enabled} onChange={event => { setZone(current => ({ ...current, enabled: event.target.checked })); setMessage(""); }} />Enable free delivery inside this area during the offer</label>
      {zone.points.length > 0 && !isValidBoundary(zone.points) && <p className="text-sm text-destructive">Use at least three distinct points with no crossing lines.</p>}
      <Button onClick={save} disabled={saving || (zone.enabled ? !isValidBoundary(zone.points) : zone.points.length > 0 && !isValidBoundary(zone.points))}>{saving && <Spinner />}Save delivery area</Button>
    </>}
    {message && <p role="status" className="text-sm">{message}</p>}
  </main>;
}
