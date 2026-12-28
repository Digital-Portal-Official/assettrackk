import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import authRoutes from "./routes/auth.js";
import assetRoutes from "./routes/assets.js";
import User from "./models/User.js";
import { requireAuth, validate } from "./middleware/auth.js";
import { z } from "zod";

const requiredEnv = ["MONGO_URI", "JWT_SECRET", "ADMIN_EMAIL", "ADMIN_PASSWORD"];
const missingEnv = requiredEnv.filter((key) => !process.env[key]);
if (missingEnv.length) {
  throw new Error(`Missing required environment variables: ${missingEnv.join(", ")}`);
}
if (process.env.JWT_SECRET.length < 32) throw new Error("JWT_SECRET must be at least 32 characters.");
if (process.env.ADMIN_PASSWORD.length < 8) throw new Error("ADMIN_PASSWORD must be at least 8 characters.");

const app = express();
app.disable("x-powered-by");
app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_URL || "http://localhost:5173" }));
app.use(express.json({ limit: "1mb" }));
app.use("/api/auth", authRoutes);
app.use("/api/assets", requireAuth, validate(z.object({
  body: z.record(z.string(), z.unknown()).default({}),
  params: z.record(z.string(), z.string()).default({}),
  query: z.record(z.string(), z.unknown()).default({})
})), assetRoutes);
app.get("/api/health", validate(z.object({
  body: z.record(z.string(), z.unknown()).default({}),
  params: z.record(z.string(), z.string()).default({}),
  query: z.record(z.string(), z.unknown()).default({})
})), (req, res) => res.json({ status: "ok", database: mongoose.connection.readyState === 1 ? "connected" : "disconnected" }));
app.use((req, res) => res.status(404).json({ message: "Route not found." }));
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error?.code === 11000) return res.status(409).json({ message: "An asset with this unique tag already exists." });
  if (error?.name === "ValidationError" || error?.name === "CastError") {
    return res.status(400).json({ message: "The submitted asset data is invalid." });
  }
  console.error(error);
  return res.status(500).json({ message: "Something went wrong. Please try again." });
});

const port = Number(process.env.PORT) || 4000;
await mongoose.connect(process.env.MONGO_URI);
const email = process.env.ADMIN_EMAIL.toLowerCase();
await User.updateOne(
  { email },
  { $setOnInsert: { email, passwordHash: await bcrypt.hash(process.env.ADMIN_PASSWORD, 12), role: "admin" } },
  { upsert: true }
);
app.listen(port, () => console.log(`Ledger AssetTrack API listening on port ${port}`));
