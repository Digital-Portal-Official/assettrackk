import { Router } from "express";
import QRCode from "qrcode";
import { z } from "zod";
import Asset from "../models/Asset.js";
import Counter from "../models/Counter.js";
import { applyDepreciation, depreciationSchedule } from "../utils/depreciation.js";
import { validate } from "../middleware/auth.js";

const router = Router();
const assetFields = {
  name: z.string().trim().min(1).max(120),
  category: z.enum(["laptops", "machinery", "furniture", "vehicles", "other"]),
  serialNumber: z.string().trim().max(120).optional().default(""),
  purchaseDate: z.coerce.date(),
  purchaseCost: z.coerce.number().min(0),
  salvageValue: z.coerce.number().min(0).default(0),
  usefulLife: z.coerce.number().int().min(1).max(100),
  depreciationMethod: z.enum(["straight_line", "declining_balance"]).default("straight_line"),
  location: z.string().trim().min(1).max(120),
  status: z.enum(["active", "in_maintenance", "audit_pending", "retired"]).optional(),
  custodian: z.string().trim().max(120).optional().default(""),
  department: z.string().trim().max(120).optional().default("")
};
const idParams = z.object({ id: z.string().regex(/^[a-f\d]{24}$/i, "Invalid asset ID.") });
const transferParams = idParams.extend({
  transferId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid transfer ID.")
});
const maintenanceParams = idParams.extend({
  maintenanceId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid maintenance log ID.")
});
const noopBody = z.object({});
const routeSchema = (body = noopBody, params = z.object({}), query = z.object({})) =>
  z.object({ body, params, query });
const listSchema = routeSchema(noopBody, z.object({}), z.object({
  search: z.string().max(200).optional().default(""),
  category: z.enum(["laptops", "machinery", "furniture", "vehicles", "other"]).optional(),
  status: z.enum(["active", "in_maintenance", "audit_pending", "retired"]).optional(),
  location: z.string().max(120).optional()
}));
const createSchema = routeSchema(z.object(assetFields).refine(
  (value) => value.salvageValue <= value.purchaseCost,
  { path: ["salvageValue"], message: "Salvage value cannot exceed purchase cost." }
));
const updateSchema = routeSchema(z.object(assetFields).partial().refine(
  (value) => value.salvageValue === undefined || value.purchaseCost === undefined || value.salvageValue <= value.purchaseCost,
  { path: ["salvageValue"], message: "Salvage value cannot exceed purchase cost." }
), idParams);
const transferSchema = routeSchema(z.object({
  user: z.string().trim().max(120).optional().default(""),
  department: z.string().trim().max(120).optional().default(""),
  location: z.string().trim().min(1).max(120),
  notes: z.string().trim().max(1000).optional().default("")
}), idParams);
const maintenanceSchema = routeSchema(z.object({
  type: z.enum(["preventive", "repair", "inspection"]),
  vendor: z.string().trim().max(120).optional().default(""),
  cost: z.coerce.number().min(0).default(0),
  notes: z.string().trim().max(1000).optional().default(""),
  performedAt: z.coerce.date().optional()
}), idParams);
const auditSchema = routeSchema(z.object({
  notes: z.string().trim().max(1000).optional().default("")
}), idParams);
const statusSchema = routeSchema(z.object({
  status: z.enum(["active", "in_maintenance", "audit_pending", "retired"])
}), idParams);

function present(asset) {
  const plain = asset.toObject ? asset.toObject() : asset;
  return applyDepreciation(plain);
}

async function makeTag() {
  const year = new Date().getFullYear();
  const counter = await Counter.findOneAndUpdate(
    { _id: `asset-${year}` },
    { $inc: { sequence: 1 } },
    { new: true, upsert: true }
  );
  return `LAT-${year}-${String(counter.sequence).padStart(4, "0")}`;
}

router.get("/", validate(listSchema), async (req, res, next) => {
  try {
    const { search, category, status, location } = req.validated.query;
    const filter = {};
    if (category) filter.category = category;
    if (status) filter.status = status;
    if (location) filter.location = location;
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = ["name", "tag", "serialNumber", "location", "custodian"].map((field) => ({
        [field]: { $regex: escaped, $options: "i" }
      }));
    }
    const assets = await Asset.find(filter).sort({ createdAt: -1 }).lean();
    res.json({ assets: assets.map(present) });
  } catch (error) {
    next(error);
  }
});

router.post("/", validate(createSchema), async (req, res, next) => {
  try {
    const data = req.validated.body;
    if (data.salvageValue > data.purchaseCost) {
      return res.status(400).json({ message: "Salvage value cannot exceed purchase cost." });
    }
    const asset = await Asset.create({
      ...data,
      tag: await makeTag(),
      createdBy: req.user.sub,
      transferHistory: [{
        user: data.custodian,
        department: data.department,
        location: data.location,
        notes: "Asset registered"
      }]
    });
    res.status(201).json({ asset: present(asset) });
  } catch (error) {
    next(error);
  }
});

router.get("/audit-report", validate(routeSchema(noopBody, z.object({}), z.object({
  dueDays: z.coerce.number().int().min(1).max(365).optional().default(365)
}))), async (req, res, next) => {
  try {
    const cutoff = new Date(Date.now() - req.validated.query.dueDays * 86400000);
    const assets = await Asset.find({ status: { $ne: "retired" } }).sort({ lastAuditedAt: 1, name: 1 }).lean();
    const due = assets.filter((asset) => !asset.lastAuditedAt || new Date(asset.lastAuditedAt) < cutoff);
    res.json({ dueDays: req.validated.query.dueDays, total: assets.length, due: due.map(present) });
  } catch (error) {
    next(error);
  }
});

router.get("/audit-report.csv", validate(routeSchema(noopBody, z.object({}), z.object({
  dueDays: z.coerce.number().int().min(1).max(365).optional().default(365)
}))), async (req, res, next) => {
  try {
    const cutoff = new Date(Date.now() - req.validated.query.dueDays * 86400000);
    const assets = await Asset.find({
      status: { $ne: "retired" },
      $or: [{ lastAuditedAt: null }, { lastAuditedAt: { $lt: cutoff } }]
    }).sort({ tag: 1 }).lean();
    const rows = assets.map(present);
    const columns = ["tag", "name", "category", "serialNumber", "location", "custodian", "department", "status", "lastAuditedAt", "auditNotes"];
    const escape = (value) => `"${String(value ?? "").replace(/"/g, '""')}"`;
    const csv = [columns.join(","), ...rows.map((asset) => columns.map((key) => escape(asset[key])).join(","))].join("\r\n");
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="ledger-audit-report.csv"');
    res.send(`\uFEFF${csv}`);
  } catch (error) {
    next(error);
  }
});

router.get("/export.csv", validate(listSchema), async (req, res, next) => {
  try {
    const { search, category, status, location } = req.validated.query;
    const filter = {};
    if (category) filter.category = category;
    if (status) filter.status = status;
    if (location) filter.location = location;
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = ["name", "tag", "serialNumber", "location", "custodian"].map((field) => ({
        [field]: { $regex: escaped, $options: "i" }
      }));
    }
    const assets = (await Asset.find(filter).sort({ tag: 1 }).lean()).map(present);
    const columns = ["tag", "name", "category", "serialNumber", "purchaseDate", "purchaseCost", "salvageValue", "usefulLife", "depreciationMethod", "accumulatedDepreciation", "currentBookValue", "location", "custodian", "department", "status", "lastAuditedAt"];
    const escape = (value) => `"${String(value ?? "").replace(/"/g, '""')}"`;
    const csv = [columns.join(","), ...assets.map((asset) => columns.map((key) => escape(asset[key])).join(","))].join("\r\n");
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="ledger-assets.csv"');
    res.send(`\uFEFF${csv}`);
  } catch (error) {
    next(error);
  }
});

router.get("/depreciation.csv", validate(routeSchema(noopBody, z.object({}), z.object({
  search: z.string().max(200).optional().default(""),
  category: z.enum(["laptops", "machinery", "furniture", "vehicles", "other"]).optional(),
  status: z.enum(["active", "in_maintenance", "audit_pending", "retired"]).optional(),
  location: z.string().max(120).optional()
}))), async (req, res, next) => {
  try {
    const { search, category, status, location } = req.validated.query;
    const filter = {};
    if (category) filter.category = category;
    if (status) filter.status = status;
    if (location) filter.location = location;
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = ["name", "tag", "serialNumber", "location", "custodian"].map((field) => ({
        [field]: { $regex: escaped, $options: "i" }
      }));
    }
    const assets = (await Asset.find(filter).sort({ tag: 1 }).lean()).map(present);
    const columns = ["tag", "name", "depreciationMethod", "purchaseDate", "purchaseCost", "salvageValue", "usefulLife", "yearsElapsed", "accumulatedDepreciation", "currentBookValue"];
    const escape = (value) => `"${String(value ?? "").replace(/"/g, '""')}"`;
    const csv = [columns.join(","), ...assets.map((asset) => columns.map((key) => escape(asset[key])).join(","))].join("\r\n");
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="ledger-depreciation-summary.csv"');
    res.send(`\uFEFF${csv}`);
  } catch (error) {
    next(error);
  }
});

router.get("/:id", validate(routeSchema(noopBody, idParams)), async (req, res, next) => {
  try {
    const asset = await Asset.findById(req.validated.params.id);
    if (!asset) return res.status(404).json({ message: "Asset not found." });
    res.json({ asset: present(asset) });
  } catch (error) {
    next(error);
  }
});

router.patch("/:id", validate(updateSchema), async (req, res, next) => {
  try {
    const asset = await Asset.findById(req.validated.params.id);
    if (!asset) return res.status(404).json({ message: "Asset not found." });
    const updates = req.validated.body;
    const cost = updates.purchaseCost ?? asset.purchaseCost;
    const salvage = updates.salvageValue ?? asset.salvageValue;
    if (salvage > cost) return res.status(400).json({ message: "Salvage value cannot exceed purchase cost." });
    Object.assign(asset, updates);
    await asset.save();
    res.json({ asset: present(asset) });
  } catch (error) {
    next(error);
  }
});

router.post("/:id/transfer", validate(transferSchema), async (req, res, next) => {
  try {
    const asset = await Asset.findById(req.validated.params.id);
    if (!asset) return res.status(404).json({ message: "Asset not found." });
    const transfer = { ...req.validated.body, timestamp: new Date() };
    asset.transferHistory.push(transfer);
    asset.location = transfer.location;
    asset.custodian = transfer.user;
    asset.department = transfer.department;
    await asset.save();
    res.json({ asset: present(asset) });
  } catch (error) {
    next(error);
  }
});

router.delete("/:id/transfers/:transferId", validate(routeSchema(noopBody, transferParams)), async (req, res, next) => {
  try {
    const { id, transferId } = req.validated.params;
    const asset = await Asset.findById(id);
    if (!asset) return res.status(404).json({ message: "Asset not found." });
    const transferIndex = asset.transferHistory.findIndex((entry) => entry._id?.toString() === transferId.toLowerCase());
    if (transferIndex === -1) return res.status(404).json({ message: "Transfer history entry not found." });

    const removedCurrentTransfer = transferIndex === asset.transferHistory.length - 1;
    asset.transferHistory.splice(transferIndex, 1);
    if (removedCurrentTransfer && asset.transferHistory.length) {
      const previousTransfer = asset.transferHistory[asset.transferHistory.length - 1];
      asset.location = previousTransfer.location;
      asset.custodian = previousTransfer.user;
      asset.department = previousTransfer.department;
    }
    await asset.save();
    res.json({ asset: present(asset) });
  } catch (error) {
    next(error);
  }
});

router.post("/:id/maintenance", validate(maintenanceSchema), async (req, res, next) => {
  try {
    const asset = await Asset.findById(req.validated.params.id);
    if (!asset) return res.status(404).json({ message: "Asset not found." });
    asset.maintenanceLogs.push(req.validated.body);
    if (req.validated.body.type === "repair") asset.status = "in_maintenance";
    await asset.save();
    res.json({ asset: present(asset) });
  } catch (error) {
    next(error);
  }
});

router.delete("/:id/maintenance/:maintenanceId", validate(routeSchema(noopBody, maintenanceParams)), async (req, res, next) => {
  try {
    const { id, maintenanceId } = req.validated.params;
    const asset = await Asset.findById(id);
    if (!asset) return res.status(404).json({ message: "Asset not found." });
    const log = asset.maintenanceLogs.id(maintenanceId);
    if (!log) return res.status(404).json({ message: "Maintenance log not found." });

    const wasRepair = log.type === "repair";
    log.deleteOne();
    if (wasRepair && asset.status === "in_maintenance" &&
        !asset.maintenanceLogs.some((entry) => entry.type === "repair")) {
      asset.status = "active";
    }
    await asset.save();
    res.json({ asset: present(asset) });
  } catch (error) {
    next(error);
  }
});

router.post("/:id/audit", validate(auditSchema), async (req, res, next) => {
  try {
    const asset = await Asset.findById(req.validated.params.id);
    if (!asset) return res.status(404).json({ message: "Asset not found." });
    asset.lastAuditedAt = new Date();
    asset.auditNotes = req.validated.body.notes;
    if (asset.status === "audit_pending") asset.status = "active";
    await asset.save();
    res.json({ asset: present(asset) });
  } catch (error) {
    next(error);
  }
});

router.delete("/:id/audit", validate(routeSchema(noopBody, idParams)), async (req, res, next) => {
  try {
    const asset = await Asset.findById(req.validated.params.id);
    if (!asset) return res.status(404).json({ message: "Asset not found." });
    asset.lastAuditedAt = null;
    asset.auditNotes = "";
    await asset.save();
    res.json({ asset: present(asset) });
  } catch (error) {
    next(error);
  }
});

router.patch("/:id/status", validate(statusSchema), async (req, res, next) => {
  try {
    const asset = await Asset.findById(req.validated.params.id);
    if (!asset) return res.status(404).json({ message: "Asset not found." });
    asset.status = req.validated.body.status;
    await asset.save();
    res.json({ asset: present(asset) });
  } catch (error) {
    next(error);
  }
});

router.get("/:id/depreciation", validate(routeSchema(noopBody, idParams, z.object({
  asOf: z.coerce.date().optional()
}))), async (req, res, next) => {
  try {
    const asset = await Asset.findById(req.validated.params.id).lean();
    if (!asset) return res.status(404).json({ message: "Asset not found." });
    res.json({ depreciation: depreciationSchedule(asset, req.validated.query.asOf ?? new Date()) });
  } catch (error) {
    next(error);
  }
});

router.get("/:id/qr.png", validate(routeSchema(noopBody, idParams)), async (req, res, next) => {
  try {
    const asset = await Asset.findById(req.validated.params.id).select("tag").lean();
    if (!asset) return res.status(404).json({ message: "Asset not found." });
    const base = process.env.CLIENT_URL || "http://localhost:5173";
    const content = `${base.replace(/\/$/, "")}/?tag=${encodeURIComponent(asset.tag)}`;
    const png = await QRCode.toBuffer(content, { type: "png", width: 720, margin: 2, errorCorrectionLevel: "H" });
    res.type("png").set("Content-Disposition", `attachment; filename="${asset.tag}.png"`).send(png);
  } catch (error) {
    next(error);
  }
});

router.get("/lookup/:tag", validate(routeSchema(noopBody, z.object({
  tag: z.string().trim().min(1).max(80)
}))), async (req, res, next) => {
  try {
    const asset = await Asset.findOne({ tag: req.validated.params.tag.toUpperCase() });
    if (!asset) return res.status(404).json({ message: "No asset matches that tag." });
    res.json({ asset: present(asset) });
  } catch (error) {
    next(error);
  }
});

export default router;
