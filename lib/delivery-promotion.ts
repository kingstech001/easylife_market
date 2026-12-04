import { isInsideDeliveryZone, type DeliveryZone } from "./delivery-zone";

// End is exclusive: the offer covers all of December 10 in Nigeria time.
export const FREE_DELIVERY_START = new Date("2026-12-01T00:00:00+01:00").getTime();
export const FREE_DELIVERY_END = new Date("2026-12-11T00:00:00+01:00").getTime();

export function isFreeDeliveryPeriod(now = Date.now()): boolean {
  return now >= FREE_DELIVERY_START && now < FREE_DELIVERY_END;
}

export type DeliveryDestination = { address?: unknown; area?: unknown; customerCoords?: unknown };

// Use the delivery pin and saved boundary, never the address name or a client promo flag.
export function qualifiesForFreeDelivery(destination: DeliveryDestination, now = Date.now(), zone: DeliveryZone | null = null): boolean {
  return isFreeDeliveryPeriod(now) && isInsideDeliveryZone(destination.customerCoords, zone);
}

export function applyDeliveryPromotion(fee: number, destination: DeliveryDestination, now = Date.now(), zone: DeliveryZone | null = null): number {
  return qualifiesForFreeDelivery(destination, now, zone) ? 0 : fee;
}
