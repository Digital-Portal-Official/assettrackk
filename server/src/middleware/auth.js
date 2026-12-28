import jwt from "jsonwebtoken";
import { z } from "zod";

export function validate(schema) {
  return (req, res, next) => {
    const result = schema.safeParse({ body: req.body ?? {}, params: req.params ?? {}, query: req.query ?? {} });
    if (!result.success) {
      return res.status(400).json({
        message: "Please check the submitted information.",
        errors: result.error.issues.map(({ path, message }) => ({ field: path.join("."), message }))
      });
    }
    req.validated = result.data;
    next();
  };
}

export function requireAuth(req, res, next) {
  const token = req.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return res.status(401).json({ message: "Sign in to continue." });
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ message: "Your session has expired. Please sign in again." });
  }
}

export const emptyRouteSchema = z.object({
  body: z.record(z.string(), z.unknown()).default({}),
  params: z.record(z.string(), z.string()).default({}),
  query: z.record(z.string(), z.unknown()).default({})
});
