import crypto from "node:crypto";
import type { CookieOptions, Request, Response } from "express";
import type { AppConfig } from "../config.js";
import type { Repository } from "../db/repositories.js";

export const SESSION_COOKIE_NAME = "newapibot_admin_session";

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken, "utf8").digest("hex");
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.length > 0) {
    return forwarded.split(",")[0].trim();
  }
  return req.ip || req.socket.remoteAddress || "unknown";
}

export function buildSessionCookieOptions(config: AppConfig, maxAgeMs: number): CookieOptions {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: config.cookieSecure,
    path: "/",
    maxAge: maxAgeMs,
  };
}

export function issueAdminSession(
  repo: Repository,
  config: AppConfig,
  req: Request,
  res: Response,
  adminId: number,
  rememberMe: boolean,
): { sessionId: string; expiresAt: string } {
  const settings = repo.getSettings();
  const baseHours = rememberMe ? 24 * 7 : Math.max(1, settings.sessionHours || 24);
  const maxAgeMs = baseHours * 60 * 60 * 1000;
  const expiresAt = new Date(Date.now() + maxAgeMs).toISOString();

  const rawToken = generateSessionToken();
  const tokenHash = hashSessionToken(rawToken);
  const session = repo.createSession({
    adminId,
    tokenHash,
    ipAddress: getClientIp(req),
    userAgent: (req.headers["user-agent"] ?? "").slice(0, 255) || null,
    rememberMe,
    expiresAt,
  });

  res.cookie(SESSION_COOKIE_NAME, rawToken, buildSessionCookieOptions(config, maxAgeMs));
  return { sessionId: session.id, expiresAt };
}

export function clearAdminSessionCookie(config: AppConfig, res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: "lax",
    secure: config.cookieSecure,
    path: "/",
  });
}
