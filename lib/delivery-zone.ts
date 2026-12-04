export type ZonePoint = { lat: number; lng: number };
export type DeliveryZone = { enabled: boolean; points: ZonePoint[] };

export function validPoint(point: unknown): point is ZonePoint {
  const p = point as ZonePoint | null;
  return !!p && typeof p.lat === "number" && Number.isFinite(p.lat) && Math.abs(p.lat) <= 90 &&
    typeof p.lng === "number" && Number.isFinite(p.lng) && Math.abs(p.lng) <= 180;
}

function cross(a: ZonePoint, b: ZonePoint, c: ZonePoint) {
  return (b.lng - a.lng) * (c.lat - a.lat) - (b.lat - a.lat) * (c.lng - a.lng);
}

function onSegment(p: ZonePoint, a: ZonePoint, b: ZonePoint) {
  return Math.abs(cross(a, b, p)) < 1e-12 && p.lng >= Math.min(a.lng, b.lng) &&
    p.lng <= Math.max(a.lng, b.lng) && p.lat >= Math.min(a.lat, b.lat) && p.lat <= Math.max(a.lat, b.lat);
}

export function isValidBoundary(points: unknown): points is ZonePoint[] {
  if (!Array.isArray(points) || points.length < 3 || points.length > 100 || !points.every(validPoint)) return false;
  if (new Set(points.map(p => `${p.lat},${p.lng}`)).size !== points.length) return false;
  const area = points.reduce((sum, p, i) => {
    const next = points[(i + 1) % points.length];
    return sum + p.lng * next.lat - next.lng * p.lat;
  }, 0);
  if (Math.abs(area) < 1e-10) return false;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    for (let j = i + 1; j < points.length; j++) {
      if (j === i + 1 || (i === 0 && j === points.length - 1)) continue;
      const c = points[j], d = points[(j + 1) % points.length];
      if ((cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0) ||
        onSegment(c, a, b) || onSegment(d, a, b) || onSegment(a, c, d) || onSegment(b, c, d)) return false;
    }
  }
  return true;
}

// Boundary points count as inside. Address names have no effect on eligibility.
export function isInsideDeliveryZone(point: unknown, zone: DeliveryZone | null): boolean {
  if (!validPoint(point) || !zone?.enabled || !isValidBoundary(zone.points)) return false;
  let inside = false;
  const points = zone.points;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[j], b = points[i];
    if (onSegment(point, a, b)) return true;
    if ((a.lat > point.lat) !== (b.lat > point.lat) &&
      point.lng < (b.lng - a.lng) * (point.lat - a.lat) / (b.lat - a.lat) + a.lng) inside = !inside;
  }
  return inside;
}
