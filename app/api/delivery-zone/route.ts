import { NextRequest, NextResponse } from "next/server";
import { getUserFromCookies } from "@/lib/auth";
import { getDeliveryZone } from "@/lib/delivery-zone-store";
import { isValidBoundary } from "@/lib/delivery-zone";
import Zone from "@/models/DeliveryZone";
import { connectToDB } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json(await getDeliveryZone(), { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Unable to load delivery area" }, { status: 503 });
  }
}

export async function PUT(request: NextRequest) {
  const user = await getUserFromCookies();
  if (!user || user.role !== "admin") return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  try {
    const body = await request.json();
    if (typeof body.enabled !== "boolean" || !Array.isArray(body.points) ||
      !((!body.enabled && body.points.length === 0) || isValidBoundary(body.points))) {
      return NextResponse.json({ error: "Mark 3–100 distinct points around the area without crossing lines." }, { status: 400 });
    }
    const zone = { enabled: body.enabled, points: body.points.map((p: any) => ({ lat: p.lat, lng: p.lng })) };
    await connectToDB();
    await Zone.findByIdAndUpdate("ogrute", { $set: zone }, { upsert: true, runValidators: true });
    return NextResponse.json(zone);
  } catch {
    return NextResponse.json({ error: "Unable to save delivery area" }, { status: 500 });
  }
}
