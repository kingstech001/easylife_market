import mongoose, { Schema } from "mongoose";

const schema = new Schema({
  _id: { type: String, default: "ogrute" },
  enabled: { type: Boolean, default: false },
  points: { type: [{ _id: false, lat: { type: Number, required: true }, lng: { type: Number, required: true } }], default: [] },
}, { timestamps: true });

export default mongoose.models.DeliveryZone || mongoose.model("DeliveryZone", schema);
