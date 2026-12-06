import type { NextFunction, Request, Response } from "express";
import type { AdminRecord, Repository, SessionRecord } from "../db/repositories.js";
import { hashSessionToken, SESSION_COOKIE_NAME } from "../security/session.js";

export interface AuthenticatedAdminContext {
  admin: AdminRecord;
  session: SessionRecord;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      adminAuth?: AuthenticatedAdminContext;
      rawBody?: Buffer;
    }
  }
}

export function resolveAdminAuth(repo: Repository, req: Request): AuthenticatedAdminContext | null {
  const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
  if (!rawToken || typeof rawToken !== "string") {
    return null;
  }

  const found = repo.findSessionByTokenHash(hashSessionToken(rawToken));
  if (!found) {
    return null;
  }

  if (found.admin.role !== "admin" || found.admin.disabled !== 0) {
    return null;
  }

  repo.touchSession(found.id);
  return {
    admin: found.admin,
    session: {
      id: found.id,
      admin_id: found.admin_id,
      token_hash: found.token_hash,
      ip_address: found.ip_address,
      user_agent: found.user_agent,
      remember_me: found.remember_me,
      expires_at: found.expires_at,
      last_active_at: found.last_active_at,
      created_at: found.created_at,
    },
  };
}

export function createRequireAdminMiddleware(repo: Repository) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const auth = resolveAdminAuth(repo, req);
    if (!auth) {
      res.status(401).json({
        error: "UNAUTHORIZED",
        message: "仅限管理员访问，请先登录管理后台",
      });
      return;
    }
    req.adminAuth = auth;
    next();
  };
}
