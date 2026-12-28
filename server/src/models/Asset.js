import mongoose from "mongoose";

const movementSchema = new mongoose.Schema({
  user: { type: String, trim: true, default: "" },
  department: { type: String, trim: true, default: "" },
  location: { type: String, trim: true, default: "" },
  timestamp: { type: Date, default: Date.now },
  notes: { type: String, trim: true, default: "" }
});

const maintenanceSchema = new mongoose.Schema({
  type: { type: String, enum: ["preventive", "repair", "inspection"], required: true },
  vendor: { type: String, trim: true, default: "" },
  cost: { type: Number, min: 0, default: 0 },
  notes: { type: String, trim: true, default: "" },
  performedAt: { type: Date, default: Date.now }
});

const assetSchema = new mongoose.Schema({
  tag: { type: String, required: true, unique: true, immutable: true, index: true },
  name: { type: String, required: true, trim: true },
  category: { type: String, enum: ["laptops", "machinery", "furniture", "vehicles", "other"], required: true },
  serialNumber: { type: String, trim: true, default: "" },
  purchaseDate: { type: Date, required: true },
  purchaseCost: { type: Number, min: 0, required: true },
  salvageValue: { type: Number, min: 0, default: 0 },
  usefulLife: { type: Number, min: 1, required: true },
  depreciationMethod: { type: String, enum: ["straight_line", "declining_balance"], default: "straight_line" },
  location: { type: String, required: true, trim: true },
  status: { type: String, enum: ["active", "in_maintenance", "audit_pending", "retired"], default: "active", index: true },
  custodian: { type: String, trim: true, default: "" },
  department: { type: String, trim: true, default: "" },
  transferHistory: { type: [movementSchema], default: [] },
  maintenanceLogs: { type: [maintenanceSchema], default: [] },
  lastAuditedAt: { type: Date, default: null },
  auditNotes: { type: String, trim: true, default: "" },
  createdBy: { type: String, default: "" }
}, { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } });

assetSchema.index({ name: "text", tag: "text", serialNumber: "text", location: "text" });
export default mongoose.model("Asset", assetSchema);
