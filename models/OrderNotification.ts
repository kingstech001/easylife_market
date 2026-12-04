import mongoose, { Schema } from "mongoose";

// One notification per payment reference, shared by verification and webhook paths.
const schema = new Schema({
  _id: { type: String, required: true },
  reference: { type: String, required: true },
  status: { type: String, enum: ["pending", "sending", "sent", "failed", "uncertain"], default: "pending" },
  sentAt: Date,
  messageId: Number,
}, { timestamps: true });

export default mongoose.models.OrderNotification || mongoose.model("OrderNotification", schema);
