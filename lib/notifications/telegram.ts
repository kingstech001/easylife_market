import { connectToDB } from "@/lib/db";
import MainOrder from "@/models/MainOrder";
import Order from "@/models/Order";
import Store from "@/models/Store";
import OrderNotification from "@/models/OrderNotification";
import { getUserName } from "@/lib/user-name";

export type NotificationResult = "disabled" | "not-paid" | "already-claimed" | "sent" | "failed" | "uncertain" | "error";

/** Never throws into checkout. Only call after committing an order transaction. */
export async function notifyPaidOrder(reference: string): Promise<NotificationResult> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
  if (!token || !chatId) return "disabled";
  let claimed = false;
  let deliveryStarted = false;
  let delivered = false;
  const key = `telegram:paid-order:${reference}`;
  try {
    await connectToDB();
    const order = await MainOrder.findOne({ reference, paymentStatus: "paid" })
      .select("orderNumber grandTotal subOrders shippingInfo.firstName shippingInfo.lastName").lean();
    if (!order) return "not-paid";

    // Prepare the message before claiming delivery, so lookup failures are retryable.
    const subOrders = await Order.find({ _id: { $in: order.subOrders } }).select("storeId").lean();
    const stores = await Store.find({ _id: { $in: subOrders.map((subOrder) => subOrder.storeId) } }).select("name").lean();
    const storeNames = stores.map((store) => store.name).filter(Boolean).join(", ").slice(0, 400);
    const customer = getUserName(order.shippingInfo).slice(0, 120);
    const amount = new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN" }).format(order.grandTotal);
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "https://easylife.com.ng";
    const dashboardUrl = new URL("/dashboard/admin/orders", baseUrl).toString();
    const text = [
      "New paid order on EasyLife",
      `Order: ${order.orderNumber || reference}`,
      ...(storeNames ? [`Store${stores.length > 1 ? "s" : ""}: ${storeNames}`] : []),
      ...(customer ? [`Customer: ${customer}`] : []),
      `Total: ${amount}`,
      `Reference: ${reference}`,
      `View orders: ${dashboardUrl}`,
    ].join("\n").slice(0, 4000);

    try {
      await OrderNotification.updateOne({ _id: key }, {
        $setOnInsert: { reference, status: "pending" },
      }, { upsert: true });
    } catch (error: any) {
      if (error?.code !== 11000) throw error;
    }
    const notification = await OrderNotification.findOneAndUpdate({ _id: key, status: { $in: ["pending", "failed"] } }, {
      $set: { status: "sending" },
    }, { new: true });
    if (!notification) return "already-claimed";
    claimed = true;

    deliveryStarted = true;
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, link_preview_options: { is_disabled: true } }),
      signal: AbortSignal.timeout(6000),
    });
    const result = await response.json();
    if (result.ok === false) {
      await OrderNotification.updateOne({ _id: key, status: "sending" }, { $set: { status: "failed" } });
      console.warn("Telegram order notification rejected", { reference, status: response.status });
      return "failed";
    }
    if (!response.ok || result.ok !== true || !result.result?.message_id) throw new Error("Unconfirmed delivery");
    delivered = true;
    await OrderNotification.updateOne({ _id: key, status: "sending" }, {
      $set: { status: "sent", sentAt: new Date(), messageId: result.result.message_id },
    });
    return "sent";
  } catch {
    // Network timeouts can happen after Telegram accepted the message. Do not resend
    // these automatically, or repeat paid webhooks could produce duplicate alerts.
    const status = deliveryStarted ? "uncertain" : "failed";
    if (claimed && !delivered) {
      try { await OrderNotification.updateOne({ _id: key, status: "sending" }, { $set: { status } }); } catch { /* Preserve original payment outcome. */ }
    }
    // Never log fetch errors: they can contain the bot token in the request URL.
    console.warn("Telegram order notification could not be confirmed", { reference });
    return deliveryStarted ? "uncertain" : "error";
  }
}
