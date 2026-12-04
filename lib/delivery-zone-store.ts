import { connectToDB } from "@/lib/db";
import Zone from "@/models/DeliveryZone";
import type { DeliveryZone } from "@/lib/delivery-zone";

export async function getDeliveryZone(): Promise<DeliveryZone> {
  await connectToDB();
  const zone = await Zone.findById("ogrute").lean() as any;
  return { enabled: zone?.enabled === true, points: zone?.points?.map((p: any) => ({ lat: p.lat, lng: p.lng })) || [] };
}
