import { notifyPaidOrder } from "@/lib/notifications/telegram";
// app/api/webhooks/paystack/route.ts
import crypto from "crypto"
import mongoose from "mongoose"
import Order from "@/models/Order"
import Store from "@/models/Store"
import Product from "@/models/Product"
import CheckoutPayment from "@/models/CheckoutPayment"
import { connectToDB } from "@/lib/db"
import MainOrder from "@/models/MainOrder"
import { PaymentLogger } from "@/lib/paymentLogger"
import { type NextRequest, NextResponse } from "next/server"
import { Redis } from "@upstash/redis"

// Force Node.js runtime for raw body access
export const runtime = "nodejs"

// Redis-backed rate limiting (survives server restarts)
const redis = Redis.fromEnv()

/**
 * Verify transaction with Paystack API
 */
async function verifyPaystackTransaction(reference: string) {
  const secret = process.env.PAYSTACK_SECRET_KEY
  if (!secret) {
    throw new Error("PAYSTACK_SECRET_KEY not configured")
  }

  const response = await fetch(
    `https://api.paystack.co/transaction/verify/${reference}`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${secret}`,
        "Content-Type": "application/json",
      },
    }
  )

  if (!response.ok) {
    throw new Error(`Paystack verification failed: ${response.statusText}`)
  }

  return await response.json()
}

/**
 * Verify that the webhook came from Paystack
 * Uses HMAC SHA512 signature verification
 */
function verifyPaystackSignature(body: string, signature: string | null): boolean {
  if (!signature) {
    console.error("❌ Missing Paystack signature")
    return false
  }

  const secret = process.env.PAYSTACK_SECRET_KEY
  if (!secret) {
    throw new Error("PAYSTACK_SECRET_KEY not configured")
  }

  const hash = crypto
    .createHmac("sha512", secret)
    .update(body)
    .digest("hex")

  return hash === signature
}

/**
 * Rate limiting check for webhook calls (Redis-backed, survives restarts)
 */
async function checkWebhookRateLimit(reference: string): Promise<boolean> {
  const key = `webhook:ratelimit:${reference}`
  try {
    const count = await redis.incr(key)
    if (count === 1) {
      await redis.expire(key, 60) // 60 second window
    }
    if (count > 10) {
      console.warn(`Rate limit hit for reference: ${reference}`)
      return false
    }
    return true
  } catch (err) {
    console.error("Redis rate limit error, allowing through:", err)
    return true // fail-open so we don't block legitimate webhooks
  }
}

/**
 * Update store subscription by calling the subscription API
 */
async function updateSubscription(
  storeId: string,
  plan: "free" | "basic" | "standard" | "premium",
  amount: number,
  reference: string
) {
  try {
    const apiUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
    const response = await fetch(`${apiUrl}/api/dashboard/seller/subscription`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        storeId,
        plan,
        amount,
        reference,
      }),
    })

    if (!response.ok) {
      const errorData = await response.json()
      throw new Error(`Subscription API failed: ${errorData.error || response.statusText}`)
    }

    const data = await response.json()

    return {
      success: data.success,
      data: data.data,
      needsProductUpdate: false,
    }
  } catch (error) {
    console.error(`❌ Failed to call subscription API:`, error)
    throw error
  }
}

/**
 * Verify order amounts against database prices
 */
async function verifyAndCalculateOrderAmount(
  orders: any[],
  deliveryFee: number,
  session: mongoose.ClientSession
) {
  let calculatedTotal = 0
  const ordersByStore = new Map<string, { items: any[]; totalPrice: number }>()

  for (const orderGroup of orders) {
    const { storeId, items } = orderGroup

    if (!items || !Array.isArray(items) || items.length === 0) {
      throw new Error(`Invalid items for store ${storeId}`)
    }

    for (const item of items) {
      const product = await Product.findById(item.productId).session(session).lean()
      
      if (!product) {
        throw new Error(`Product ${item.productId} not found`)
      }

      if (product.isDeleted) {
        throw new Error(`Product "${product.name}" is no longer available`)
      }

      if (!product.isActive) {
        throw new Error(`Product "${product.name}" is currently unavailable`)
      }

      if (product.inventoryQuantity < item.quantity) {
        throw new Error(
          `Insufficient stock for "${product.name}". Available: ${product.inventoryQuantity}`
        )
      }

      const actualPrice = Number(product.price)
      const quantity = Number(item.quantity)
      const itemTotal = actualPrice * quantity
      const resolvedStoreId = String(storeId || (product as any).storeId || "")

      if (!resolvedStoreId) {
        throw new Error(`Store not found for product "${product.name}"`)
      }

      const storeOrder = ordersByStore.get(resolvedStoreId) || {
        items: [],
        totalPrice: 0,
      }

      storeOrder.items.push({
        productId: product._id,
        productName: product.name,
        quantity: quantity,
        priceAtPurchase: actualPrice,
        itemTotal,
      })
      storeOrder.totalPrice = Number(storeOrder.totalPrice) + Number(itemTotal)
      ordersByStore.set(resolvedStoreId, storeOrder)

      calculatedTotal = Number(calculatedTotal) + Number(itemTotal)
    }
  }

  const numericDeliveryFee = Number(deliveryFee) || 0
  const grandTotal = Number(calculatedTotal) + numericDeliveryFee

  return {
    verifiedOrders: Array.from(ordersByStore.entries()).map(([storeId, order]) => ({
      storeId,
      items: order.items,
      totalPrice: Number(order.totalPrice),
    })),
    subtotal: Number(calculatedTotal),
    deliveryFee: numericDeliveryFee,
    grandTotal: Number(grandTotal),
  }
}

/**
 * ✅ ENHANCED: Create main order and sub-orders atomically with detailed inventory tracking
 */
function normalizeShippingInfo(shippingInfo: any) {
  const fallbackArea =
    shippingInfo?.area ||
    shippingInfo?.state ||
    shippingInfo?.address ||
    "Not provided"
  const lat = Number(shippingInfo?.customerCoords?.lat)
  const lng = Number(shippingInfo?.customerCoords?.lng)
  const customerCoords =
    Number.isFinite(lat) && Number.isFinite(lng)
      ? { lat, lng }
      : undefined

  return {
    firstName: shippingInfo?.firstName || "Customer",
    lastName: shippingInfo?.lastName || "Customer",
    email: shippingInfo?.email || "not-provided@example.com",
    phone: shippingInfo?.phone || "Not provided",
    address: shippingInfo?.address || fallbackArea,
    state: shippingInfo?.state || fallbackArea,
    area: fallbackArea,
    ...(customerCoords ? { customerCoords } : {}),
  }
}

async function getCheckoutMetadata(reference: string, paystackMetadata: any) {
  const checkoutPayment = await CheckoutPayment.findOne({ reference }).lean()
  if (!checkoutPayment) {
    return paystackMetadata
  }

  const localShippingInfo = (checkoutPayment as any).shippingInfo || {}
  const paystackShippingInfo = paystackMetadata?.shippingInfo || {}

  return {
    ...paystackMetadata,
    orders: (checkoutPayment as any).orders?.length
      ? (checkoutPayment as any).orders
      : paystackMetadata?.orders,
    shippingInfo: {
      ...paystackShippingInfo,
      ...localShippingInfo,
      customerCoords:
        localShippingInfo.customerCoords ||
        paystackShippingInfo.customerCoords,
    },
    deliveryFee:
      (checkoutPayment as any).deliveryFee ?? paystackMetadata?.deliveryFee ?? 0,
    paymentMethod:
      (checkoutPayment as any).paymentMethod || paystackMetadata?.paymentMethod,
    userId: (checkoutPayment as any).userId || paystackMetadata?.userId,
    userEmail: (checkoutPayment as any).userEmail || paystackMetadata?.userEmail,
  }
}

async function createOrdersFromWebhook(
  verifiedOrderData: any,
  reference: string,
  userId: string,
  paymentMethod: string,
  shippingInfo: any,
  paymentInfo: any,
  session: mongoose.ClientSession
) {
  const { verifiedOrders, subtotal, deliveryFee, grandTotal } = verifiedOrderData
  const createdSubOrders = []
  const inventoryUpdates = [] // Track all inventory changes
  const safeShippingInfo = normalizeShippingInfo(shippingInfo)

  for (const orderGroup of verifiedOrders) {
    const { storeId, items, totalPrice } = orderGroup
    let resolvedStoreId = String(storeId || "").trim()

    if (!mongoose.Types.ObjectId.isValid(resolvedStoreId)) {
      const firstProductId = items?.[0]?.productId
      const product = firstProductId
        ? await Product.findById(firstProductId).select("storeId").session(session).lean()
        : null

      resolvedStoreId = String((product as any)?.storeId || "").trim()
    }

    if (!mongoose.Types.ObjectId.isValid(resolvedStoreId)) {
      throw new Error(`Invalid or missing storeId for order reference ${reference}`)
    }

    // Create the sub-order
    const subOrder = await Order.create(
      [
        {
          storeId: resolvedStoreId,
          userId,
          reference,
          totalPrice,
          status: "processing",
          paymentStatus: "paid",
          paidAt: paymentInfo.paidAt,
          paymentDetails: paymentInfo,
          items,
          paymentMethod,
          customerCoords: safeShippingInfo.customerCoords,
          shippingInfo: safeShippingInfo,
        },
      ],
      { session }
    )

    createdSubOrders.push(subOrder[0])

    // ✅ ENHANCED: Deduct inventory with detailed logging and error handling
    for (const item of items) {
      try {
        // Find the product first to log the change
        const productBefore = await Product.findById(item.productId)
          .session(session)
          .lean()

        if (!productBefore) {
          throw new Error(`Product ${item.productId} not found during inventory deduction`)
        }

        // Perform the inventory deduction
        const updatedProduct = await Product.findByIdAndUpdate(
          item.productId,
          { 
            $inc: { inventoryQuantity: -item.quantity }
          },
          { 
            session,
            new: true, // Return updated document
          }
        )

        if (!updatedProduct) {
          throw new Error(`Failed to update inventory for product ${item.productId}`)
        }

        // Track the inventory change
        const inventoryChange = {
          productId: item.productId.toString(),
          productName: item.productName,
          quantityDeducted: item.quantity,
          previousQuantity: productBefore.inventoryQuantity,
          newQuantity: updatedProduct.inventoryQuantity,
          orderId: subOrder[0]._id.toString(),
        }

        inventoryUpdates.push(inventoryChange)

        // Log successful inventory deduction
        console.log(
          `✅ Inventory deducted: ${item.productName} | ` +
          `${productBefore.inventoryQuantity} → ${updatedProduct.inventoryQuantity} | ` +
          `Deducted: ${item.quantity}`
        )

        // ⚠️ Check for low inventory and log warning
        if (updatedProduct.inventoryQuantity <= 5) {
          console.warn(
            `⚠️ LOW INVENTORY ALERT: ${item.productName} | ` +
            `Only ${updatedProduct.inventoryQuantity} units remaining`
          )

          await PaymentLogger.log({
            reference,
            event: "low_inventory_warning",
            metadata: {
              productId: item.productId.toString(),
              productName: item.productName,
              remainingQuantity: updatedProduct.inventoryQuantity,
            },
          })
        }

        // 🚨 Check for out of stock
        if (updatedProduct.inventoryQuantity <= 0) {
          console.error(
            `🚨 OUT OF STOCK: ${item.productName} | ` +
            `Inventory: ${updatedProduct.inventoryQuantity}`
          )

          await PaymentLogger.log({
            reference,
            event: "product_out_of_stock",
            metadata: {
              productId: item.productId.toString(),
              productName: item.productName,
              inventoryQuantity: updatedProduct.inventoryQuantity,
            },
          })

          // Optionally auto-deactivate the product
          // await Product.findByIdAndUpdate(
          //   item.productId,
          //   { isActive: false, deactivatedAt: new Date() },
          //   { session }
          // )
        }

      } catch (inventoryError: any) {
        // Log the error but don't fail the entire transaction
        console.error(
          `❌ Error deducting inventory for ${item.productName}:`,
          inventoryError
        )

        await PaymentLogger.log({
          reference,
          event: "inventory_deduction_error",
          error: inventoryError.message,
          metadata: {
            productId: item.productId.toString(),
            productName: item.productName,
            quantityAttempted: item.quantity,
          },
        })

        // Re-throw to rollback the transaction
        throw new Error(
          `Failed to deduct inventory for ${item.productName}: ${inventoryError.message}`
        )
      }
    }
  }

  // Generate unique order number
  const timestamp = Date.now().toString().slice(-6)
  const random = Math.floor(Math.random() * 1000)
    .toString()
    .padStart(3, "0")
  const orderNumber = `ORD-${timestamp}${random}`

  // Create main order
  const mainOrder = await MainOrder.create(
    [
      {
        userId,
        orderNumber,
        reference,
        subOrders: createdSubOrders.map((order) => order._id),
        totalAmount: subtotal,
        deliveryFee,
        grandTotal,
        customerCoords: safeShippingInfo.customerCoords,
        shippingInfo: safeShippingInfo,
        paymentMethod,
        paymentStatus: "paid",
        status: "processing",
        paidAt: paymentInfo.paidAt,
        paymentDetails: paymentInfo,
      },
    ],
    { session }
  )

  // ✅ Log comprehensive inventory summary
  console.log(
    `📊 Inventory Summary for Order ${orderNumber}:\n` +
    `   - Products updated: ${inventoryUpdates.length}\n` +
    `   - Total quantity deducted: ${inventoryUpdates.reduce((sum, u) => sum + u.quantityDeducted, 0)}\n` +
    `   - Sub-orders created: ${createdSubOrders.length}`
  )

  await PaymentLogger.log({
    reference,
    event: "inventory_deducted_successfully",
    metadata: {
      orderNumber,
      inventoryUpdates: inventoryUpdates.map(u => ({
        productName: u.productName,
        deducted: u.quantityDeducted,
        remaining: u.newQuantity,
      })),
      totalItemsUpdated: inventoryUpdates.length,
    },
  })

  return {
    mainOrder: mainOrder[0],
    subOrders: createdSubOrders,
    orderNumber,
    inventoryUpdates, // Return inventory changes for reference
  }
}

/**
 * Handle successful charge webhook event
 */
async function handleSuccessfulCharge(data: any, ipAddress: string) {
  const reference = data.reference
  const metadata = data.metadata ?? {}
  const paidAmount = data.amount / 100
  const channel = data.channel || "card"

  await PaymentLogger.log({
    reference,
    event: "webhook_charge_success",
    amount: paidAmount,
    ipAddress,
    metadata: { channel, status: data.status },
  })

  if (!(await checkWebhookRateLimit(reference))) {
    await PaymentLogger.log({
      reference,
      event: "webhook_rate_limit_hit",
    })
    return
  }

  let paymentMethod: string
  switch (channel.toLowerCase()) {
    case "card":
      paymentMethod = "card"
      break
    case "bank":
    case "bank_transfer":
      paymentMethod = "bank_transfer"
      break
    case "ussd":
      paymentMethod = "ussd"
      break
    case "qr":
      paymentMethod = "qr"
      break
    case "mobile_money":
      paymentMethod = "mobile_money"
      break
    case "transfer":
      paymentMethod = "transfer"
      break
    default:
      paymentMethod = "card"
  }

  const session = await mongoose.startSession()
  let transactionCommitted = false

  try {
    await connectToDB()
    session.startTransaction()

    // HANDLE SUBSCRIPTION PAYMENTS
    if (metadata.type === "subscription") {
      const { plan, storeId } = metadata

      if (!plan || !storeId) {
        throw new Error("Invalid subscription metadata")
      }

      const validPlans = ["free", "basic", "standard", "premium"]
      if (!validPlans.includes(plan)) {
        throw new Error(`Invalid subscription plan: ${plan}`)
      }

      const store = await Store.findById(storeId).session(session).lean()
      if (store?.lastPaymentReference === reference) {
        await session.abortTransaction()
        transactionCommitted = true
        return
      }

      const updateResult = await updateSubscription(storeId, plan, paidAmount, reference)

      if (!updateResult.success) {
        throw new Error('Subscription API update failed')
      }

      await PaymentLogger.log({
        reference,
        event: "subscription_updated",
        amount: paidAmount,
        metadata: { 
          plan, 
          storeId, 
          productLimit: updateResult.data?.productLimit 
        },
      })

      await session.commitTransaction()
      transactionCommitted = true

      return
    }

    // HANDLE CHECKOUT/ORDER PAYMENTS
    const existingOrders = await Order.find({ reference }).session(session).lean()

    if (existingOrders.length > 0) {
      await Order.updateMany(
        { reference, paymentStatus: { $ne: "paid" } },
        {
          $set: {
            paymentStatus: "paid",
            status: "processing",
            paidAt: new Date(data.paid_at || data.transaction_date),
          },
        },
        { session }
      )

      await MainOrder.updateOne(
        { reference, paymentStatus: { $ne: "paid" } },
        {
          $set: {
            paymentStatus: "paid",
            status: "processing",
            paidAt: new Date(data.paid_at || data.transaction_date),
          },
        },
        { session }
      )

      await session.commitTransaction()
      transactionCommitted = true
      await notifyPaidOrder(reference);

      await PaymentLogger.log({
        reference,
        event: "duplicate_order_updated",
        metadata: { orderCount: existingOrders.length },
      })

      return
    }

    const checkoutMetadata = await getCheckoutMetadata(reference, metadata)
    const { orders, shippingInfo, deliveryFee = 0, userId } = checkoutMetadata

    if (!orders || !Array.isArray(orders) || orders.length === 0) {
      throw new Error("Invalid orders data in webhook metadata")
    }

    if (!shippingInfo) {
      throw new Error("Missing shipping information in webhook metadata")
    }

    if (!userId) {
      throw new Error("Missing userId in webhook metadata")
    }

    const verifiedOrderData = await verifyAndCalculateOrderAmount(
      orders,
      Number(deliveryFee),
      session
    )

    const amountDifference = Math.abs(Number(paidAmount) - Number(verifiedOrderData.grandTotal))
    if (amountDifference > 0.01) {
      await PaymentLogger.log({
        reference,
        userId,
        event: "webhook_amount_mismatch",
        amount: Number(paidAmount),
        expectedAmount: Number(verifiedOrderData.grandTotal),
        metadata: { 
          difference: amountDifference,
          subtotal: verifiedOrderData.subtotal,
          deliveryFee: verifiedOrderData.deliveryFee,
        },
      })

      throw new Error(
        `Amount mismatch: Paid ₦${paidAmount}, Expected ₦${verifiedOrderData.grandTotal}`
      )
    }

    const paymentInfo = {
      transactionId: data.id,
      amount: paidAmount,
      currency: data.currency,
      channel,
      fees: data.fees ? data.fees / 100 : 0,
      paidAt: new Date(data.paid_at || data.transaction_date),
    }

    const orderResult = await createOrdersFromWebhook(
      verifiedOrderData,
      reference,
      userId,
      paymentMethod,
      shippingInfo,
      paymentInfo,
      session
    )

    await CheckoutPayment.updateOne(
      { reference },
      { $set: { status: "paid" } },
      { session },
    )

    await session.commitTransaction()
    transactionCommitted = true
    await notifyPaidOrder(reference);

    await PaymentLogger.log({
      reference,
      userId,
      event: "webhook_order_created",
      amount: paidAmount,
      metadata: {
        orderNumber: orderResult.orderNumber,
        subOrderCount: orderResult.subOrders.length,
        inventoryDeducted: orderResult.inventoryUpdates.length,
      },
    })

  } catch (error: any) {
    if (!transactionCommitted) {
      await session.abortTransaction()
    }
    
    console.error(`❌ Webhook transaction failed for ${reference}:`, error)

    let eventType = "webhook_processing_failed"
    if (error.message.includes("Amount mismatch")) {
      eventType = "webhook_amount_mismatch"
    }

    await PaymentLogger.log({
      reference,
      event: eventType,
      error: error.message,
      metadata: { stack: error.stack },
    })

    throw error
  } finally {
    session.endSession()
  }
}

/**
 * Handle failed charge webhook event
 */
async function handleFailedCharge(data: any, ipAddress: string) {
  const reference = data.reference
  console.log(`❌ Payment failed for ${reference}`)

  await PaymentLogger.log({
    reference,
    event: "webhook_charge_failed",
    ipAddress,
    metadata: { status: data.status },
  })

  await connectToDB()

  await Order.updateMany(
    { reference },
    { $set: { paymentStatus: "failed", status: "cancelled" } }
  )

  await MainOrder.updateOne(
    { reference },
    { $set: { paymentStatus: "failed", status: "cancelled" } }
  )
}

/**
 * GET endpoint - Check payment and order status
 *
 * If Paystack's webhook hasn't fired yet (common in dev, or when the webhook
 * URL is misconfigured), this endpoint falls back to creating the order
 * directly so the customer never ends up "paid but no order."
 */
export async function GET(request: NextRequest) {
  try {
    const reference = request.nextUrl.searchParams.get("reference")

    if (!reference) {
      return NextResponse.json(
        { error: "Missing reference parameter" },
        { status: 400 }
      )
    }

    const forwardedFor = request.headers.get("x-forwarded-for")
    const realIp = request.headers.get("x-real-ip")
    const ipAddress = forwardedFor?.split(",")[0] || realIp || "unknown"

    const verifyData = await verifyPaystackTransaction(reference)

    if (verifyData.data.status !== "success") {
      return NextResponse.json(
        { error: "Payment was not successful" },
        { status: 400 }
      )
    }

    const metadata = verifyData.data.metadata ?? {}
    const paidAmount = verifyData.data.amount / 100

    await connectToDB()

    if (metadata.type === "subscription") {
      const { plan, storeId } = metadata

      if (!plan || !storeId) {
        return NextResponse.json(
          { error: "Invalid subscription metadata" },
          { status: 400 }
        )
      }

      let store = await Store.findById(storeId)
        .select("subscriptionPlan subscriptionStatus lastPaymentReference productLimit")
        .lean()

      // Fallback: if the webhook hasn't activated the subscription yet, do it now
      if (store && store.lastPaymentReference !== reference) {
        try {
          await handleSuccessfulCharge(verifyData.data, ipAddress)
          store = await Store.findById(storeId)
            .select("subscriptionPlan subscriptionStatus lastPaymentReference productLimit")
            .lean()
        } catch (fallbackError: any) {
          console.error(
            `[GET fallback] Failed to activate subscription for ${reference}:`,
            fallbackError.message
          )
          await PaymentLogger.log({
            reference,
            event: "get_fallback_subscription_failed",
            error: fallbackError.message,
          }).catch(console.error)
        }
      }

      return NextResponse.json({
        status: "success",
        message: "Subscription payment verified",
        data: {
          reference,
          type: "subscription",
          plan,
          storeId,
          amount: paidAmount,
          paymentStatus: "success",
          subscriptionUpdated: store?.lastPaymentReference === reference,
          productLimit: store?.productLimit,
        },
      })
    }

    let existingOrders = await Order.find({ reference })
      .select("_id reference status paymentStatus")
      .lean()

    // Fallback: if the webhook hasn't created the order yet, create it now
    if (existingOrders.length === 0) {
      try {
        await handleSuccessfulCharge(verifyData.data, ipAddress)
        existingOrders = await Order.find({ reference })
          .select("_id reference status paymentStatus")
          .lean()
      } catch (fallbackError: any) {
        console.error(
          `[GET fallback] Failed to create order for ${reference}:`,
          fallbackError.message
        )
        await PaymentLogger.log({
          reference,
          event: "get_fallback_order_failed",
          error: fallbackError.message,
        }).catch(console.error)
      }
    }

    if (existingOrders.length === 0) {
      return NextResponse.json({
        status: "success",
        message: "Payment verified, order being processed",
        data: {
          reference,
          paymentStatus: "success",
          amount: paidAmount,
          orderExists: false,
          metadata,
        },
      })
    }

    const mainOrder = await MainOrder.findOne({
      $or: [
        { reference },
        { subOrders: { $in: existingOrders.map((o) => o._id) } },
      ],
    })
      .select("orderNumber reference status paymentStatus grandTotal createdAt")
      .lean()

    return NextResponse.json({
      status: "success",
      message: "Payment verified and order created",
      data: {
        reference,
        paymentStatus: "success",
        amount: paidAmount,
        orderExists: true,
        orderNumber: mainOrder?.orderNumber,
        status: mainOrder?.status,
        grandTotal: mainOrder?.grandTotal,
        subOrderCount: existingOrders.length,
        createdAt: mainOrder?.createdAt,
      },
    })
  } catch (error: any) {
    console.error("Payment verification error:", error)
    return NextResponse.json(
      {
        error: "Failed to verify payment",
        details: error.message,
      },
      { status: 500 }
    )
  }
}

/**
 * Main webhook POST handler
 */
export async function POST(request: NextRequest) {
  let parsedEvent: any = null

  try {
    const body = await request.text()
    const signature = request.headers.get("x-paystack-signature")

    const forwardedFor = request.headers.get("x-forwarded-for")
    const realIp = request.headers.get("x-real-ip")
    const ipAddress = forwardedFor?.split(",")[0] || realIp || "unknown"

    if (!verifyPaystackSignature(body, signature)) {
      console.error("❌ Invalid Paystack webhook signature")
      await PaymentLogger.log({
        reference: "unknown",
        event: "webhook_invalid_signature",
        ipAddress,
      })
      return NextResponse.json({ error: "Invalid signature" }, { status: 401 })
    }

    parsedEvent = JSON.parse(body)

    switch (parsedEvent.event) {
      case "charge.success":
        await handleSuccessfulCharge(parsedEvent.data, ipAddress)
        break

      case "charge.failed":
        await handleFailedCharge(parsedEvent.data, ipAddress)
        break

      case "transfer.success":
      case "transfer.failed":
      case "transfer.reversed":
        console.log(`ℹ️ Transfer event: ${parsedEvent.event}`)
        break

      default:
        console.log(`ℹ️ Unhandled webhook event: ${parsedEvent.event}`)
    }

    return NextResponse.json({ status: "success" })
  } catch (error: any) {
    console.error("❌ Webhook processing error:", error)

    await PaymentLogger.log({
      reference: parsedEvent?.data?.reference || "unknown",
      event: "webhook_critical_error",
      error: error.message,
      metadata: { stack: error.stack },
    }).catch(console.error)

    return NextResponse.json({ status: "error_logged" })
  }
}
