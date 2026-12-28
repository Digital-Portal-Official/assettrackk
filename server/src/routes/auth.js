import { Router } from "express";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import User from "../models/User.js";
import { requireAuth, validate } from "../middleware/auth.js";

const router = Router();
const loginSchema = z.object({
  body: z.object({
    email: z.string().email().max(254),
    password: z.string().min(1).max(128)
  }),
  params: z.record(z.string(), z.string()),
  query: z.record(z.string(), z.unknown())
});
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { message: "Too many sign-in attempts. Please try again in 15 minutes." }
});

router.post("/login", loginLimiter, validate(loginSchema), async (req, res, next) => {
  try {
    const { email, password } = req.validated.body;
    const normalizedEmail = email.toLowerCase();
    const user = await User.findOne({ email: normalizedEmail });
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({ message: "Email or password is incorrect." });
    }

    const token = jwt.sign({ sub: user.email, role: user.role }, process.env.JWT_SECRET, { expiresIn: "8h" });
    return res.json({ token, user: { email: user.email, role: user.role } });
  } catch (error) {
    next(error);
  }
});

router.get("/me", validate(z.object({
  body: z.object({}),
  params: z.object({}),
  query: z.object({})
})), requireAuth, (req, res) => {
  res.json({ user: { email: req.user.sub, role: req.user.role } });
});

export default router;
