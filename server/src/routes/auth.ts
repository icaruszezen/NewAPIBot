import { Router } from "express";
import { z } from "zod";
import type { AppConfig } from "../config.js";
import type { AdminRecord, Repository } from "../db/repositories.js";
import { createRequireAdminMiddleware, resolveAdminAuth } from "../middleware/auth.js";
import { hashPassword, validatePasswordStrength, verifyPassword } from "../security/password.js";
import { LoginRateLimiter } from "../security/rateLimit.js";
import {
  clearAdminSessionCookie,
  getClientIp,
  issueAdminSession,
} from "../security/session.js";

function toPublicAdmin(admin: AdminRecord) {
  return {
    id: admin.id,
    username: admin.username,
    displayName: admin.display_name,
    role: admin.role,
    lastLoginAt: admin.last_login_at,
    lastLoginIp: admin.last_login_ip,
    createdAt: admin.created_at,
  };
}

const setupSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, "管理员用户名至少 3 个字符")
    .max(32, "管理员用户名最多 32 个字符")
    .regex(/^[a-zA-Z0-9._-]+$/, "用户名仅支持字母、数字及 . _ -"),
  displayName: z.string().trim().min(1, "请填写管理员显示名称").max(40).optional(),
  password: z.string().min(8, "密码长度不能少于 8 位").max(128),
});

const loginSchema = z.object({
  username: z.string().trim().min(1, "请输入管理员账号"),
  password: z.string().min(1, "请输入密码"),
  rememberMe: z.boolean().optional().default(false),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "请输入当前密码"),
  newPassword: z.string().min(8, "新密码长度不能少于 8 位").max(128),
  revokeOtherSessions: z.boolean().optional().default(true),
});

const updateProfileSchema = z.object({
  displayName: z.string().trim().min(1, "显示名称不能为空").max(40, "显示名称最多 40 个字符"),
});

export function createAuthRouter(
  repo: Repository,
  config: AppConfig,
  rateLimiter: LoginRateLimiter,
): Router {
  const router = Router();
  const requireAdmin = createRequireAdminMiddleware(repo);

  router.get("/status", (req, res) => {
    const initialized = repo.countAdmins() > 0;
    const auth = initialized ? resolveAdminAuth(repo, req) : null;
    res.json({
      initialized,
      authenticated: Boolean(auth),
      admin: auth ? toPublicAdmin(auth.admin) : null,
      registrationEnabled: false,
    });
  });

  // One-time initial super-admin setup; permanently locked once an admin exists
  router.post("/setup", (req, res) => {
    if (repo.countAdmins() > 0) {
      res.status(403).json({
        error: "SETUP_ALREADY_COMPLETED",
        message: "系统管理员已完成初始化，禁止公开注册新账号",
      });
      return;
    }

    const parsed = setupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "参数校验失败",
      });
      return;
    }

    const strengthError = validatePasswordStrength(parsed.data.password);
    if (strengthError) {
      res.status(400).json({
        error: "WEAK_PASSWORD",
        message: strengthError,
      });
      return;
    }

    const ip = getClientIp(req);
    const admin = repo.createAdmin({
      username: parsed.data.username,
      displayName: parsed.data.displayName || "超级管理员",
      passwordHash: hashPassword(parsed.data.password),
    });
    repo.updateAdminLoginMeta(admin.id, ip);

    const { sessionId, expiresAt } = issueAdminSession(repo, config, req, res, admin.id, false);

    repo.insertAuditLog({
      adminId: admin.id,
      username: admin.username,
      action: "admin.setup",
      targetType: "admin",
      targetId: String(admin.id),
      status: "success",
      detail: "完成系统首次超级管理员初始化",
      ipAddress: ip,
    });

    res.status(201).json({
      admin: toPublicAdmin(repo.findAdminById(admin.id) ?? admin),
      sessionId,
      expiresAt,
    });
  });

  router.post("/login", (req, res) => {
    if (repo.countAdmins() === 0) {
      res.status(409).json({
        error: "NOT_INITIALIZED",
        message: "系统尚未初始化管理员账号，请先完成首次初始化设置",
      });
      return;
    }

    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "请输入用户名和密码",
      });
      return;
    }

    const ip = getClientIp(req);
    const username = parsed.data.username;
    const ipKey = `ip:${ip}`;
    const userKey = `user:${username.toLowerCase()}`;

    const ipCheck = rateLimiter.check(ipKey);
    const userCheck = rateLimiter.check(userKey);
    if (!ipCheck.allowed || !userCheck.allowed) {
      const retryAfterSec = Math.max(ipCheck.retryAfterSec ?? 0, userCheck.retryAfterSec ?? 0);
      res.status(429).json({
        error: "TOO_MANY_ATTEMPTS",
        message: `登录失败次数过多，请在 ${Math.ceil(retryAfterSec / 60)} 分钟后重试`,
        retryAfterSec,
      });
      return;
    }

    const admin = repo.findAdminByUsername(username);
    const passwordOk = admin ? verifyPassword(parsed.data.password, admin.password_hash) : false;

    if (!admin || !passwordOk || admin.disabled !== 0 || admin.role !== "admin") {
      const failState = rateLimiter.recordFailure(ipKey);
      rateLimiter.recordFailure(userKey);
      repo.insertAuditLog({
        adminId: admin?.id ?? null,
        username,
        action: "admin.login",
        targetType: "session",
        status: "failure",
        detail: admin?.disabled ? "管理员账号已禁用" : "用户名或密码错误",
        ipAddress: ip,
      });

      res.status(401).json({
        error: "INVALID_CREDENTIALS",
        message: failState.locked
          ? "连续登录失败次数过多，账号已临时锁定 10 分钟"
          : `管理员账号或密码错误（剩余 ${failState.remainingAttempts} 次机会）`,
      });
      return;
    }

    rateLimiter.reset(ipKey);
    rateLimiter.reset(userKey);
    repo.updateAdminLoginMeta(admin.id, ip);

    const { sessionId, expiresAt } = issueAdminSession(
      repo,
      config,
      req,
      res,
      admin.id,
      parsed.data.rememberMe,
    );

    repo.insertAuditLog({
      adminId: admin.id,
      username: admin.username,
      action: "admin.login",
      targetType: "session",
      targetId: sessionId,
      status: "success",
      detail: parsed.data.rememberMe ? "管理员登录（保持 7 天会话）" : "管理员登录成功",
      ipAddress: ip,
    });

    res.json({
      admin: toPublicAdmin(repo.findAdminById(admin.id) ?? admin),
      sessionId,
      expiresAt,
    });
  });

  router.post("/logout", (req, res) => {
    const auth = resolveAdminAuth(repo, req);
    if (auth) {
      repo.deleteSessionById(auth.session.id);
      repo.insertAuditLog({
        adminId: auth.admin.id,
        username: auth.admin.username,
        action: "admin.logout",
        targetType: "session",
        targetId: auth.session.id,
        status: "success",
        detail: "管理员主动退出登录",
        ipAddress: getClientIp(req),
      });
    }
    clearAdminSessionCookie(config, res);
    res.json({ ok: true });
  });

  router.get("/me", requireAdmin, (req, res) => {
    const auth = req.adminAuth!;
    res.json({
      admin: toPublicAdmin(auth.admin),
      sessionId: auth.session.id,
    });
  });

  router.patch("/profile", requireAdmin, (req, res) => {
    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "参数校验失败",
      });
      return;
    }

    const auth = req.adminAuth!;
    const updated = repo.updateAdminProfile(auth.admin.id, parsed.data.displayName);
    repo.insertAuditLog({
      adminId: auth.admin.id,
      username: auth.admin.username,
      action: "admin.profile.update",
      targetType: "admin",
      targetId: String(auth.admin.id),
      status: "success",
      detail: `更新管理员显示名称为「${parsed.data.displayName}」`,
      ipAddress: getClientIp(req),
    });

    res.json({ admin: toPublicAdmin(updated ?? auth.admin) });
  });

  router.post("/password", requireAdmin, (req, res) => {
    const parsed = changePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "参数校验失败",
      });
      return;
    }

    const auth = req.adminAuth!;
    if (!verifyPassword(parsed.data.currentPassword, auth.admin.password_hash)) {
      repo.insertAuditLog({
        adminId: auth.admin.id,
        username: auth.admin.username,
        action: "admin.password.change",
        targetType: "admin",
        targetId: String(auth.admin.id),
        status: "failure",
        detail: "原密码校验不通过",
        ipAddress: getClientIp(req),
      });
      res.status(400).json({
        error: "INVALID_CURRENT_PASSWORD",
        message: "当前密码不正确",
      });
      return;
    }

    const strengthError = validatePasswordStrength(parsed.data.newPassword);
    if (strengthError) {
      res.status(400).json({ error: "WEAK_PASSWORD", message: strengthError });
      return;
    }

    repo.updateAdminPassword(auth.admin.id, hashPassword(parsed.data.newPassword));
    let revokedCount = 0;
    if (parsed.data.revokeOtherSessions) {
      revokedCount = repo.deleteOtherSessions(auth.admin.id, auth.session.id);
    }

    repo.insertAuditLog({
      adminId: auth.admin.id,
      username: auth.admin.username,
      action: "admin.password.change",
      targetType: "admin",
      targetId: String(auth.admin.id),
      status: "success",
      detail:
        revokedCount > 0
          ? `修改管理员密码并下线其他 ${revokedCount} 个会话`
          : "修改管理员登录密码",
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true, revokedOtherSessions: revokedCount });
  });

  router.get("/sessions", requireAdmin, (req, res) => {
    const auth = req.adminAuth!;
    const sessions = repo.listSessionsForAdmin(auth.admin.id).map((s) => ({
      id: s.id,
      ipAddress: s.ip_address,
      userAgent: s.user_agent,
      rememberMe: s.remember_me === 1,
      expiresAt: s.expires_at,
      lastActiveAt: s.last_active_at,
      createdAt: s.created_at,
      isCurrent: s.id === auth.session.id,
    }));
    res.json({ sessions });
  });

  router.delete("/sessions/:sessionId", requireAdmin, (req, res) => {
    const auth = req.adminAuth!;
    const targetId = String(req.params.sessionId);
    const sessions = repo.listSessionsForAdmin(auth.admin.id);
    const owned = sessions.find((s) => s.id === targetId);
    if (!owned) {
      res.status(404).json({ error: "NOT_FOUND", message: "会话不存在" });
      return;
    }
    repo.deleteSessionById(targetId);
    if (targetId === auth.session.id) {
      clearAdminSessionCookie(config, res);
    }
    repo.insertAuditLog({
      adminId: auth.admin.id,
      username: auth.admin.username,
      action: "admin.session.revoke",
      targetType: "session",
      targetId,
      status: "success",
      detail: targetId === auth.session.id ? "注销当前登录会话" : "下线指定历史会话",
      ipAddress: getClientIp(req),
    });
    res.json({ ok: true });
  });

  router.post("/sessions/revoke-others", requireAdmin, (req, res) => {
    const auth = req.adminAuth!;
    const revoked = repo.deleteOtherSessions(auth.admin.id, auth.session.id);
    repo.insertAuditLog({
      adminId: auth.admin.id,
      username: auth.admin.username,
      action: "admin.session.revoke_others",
      targetType: "session",
      status: "success",
      detail: `强制下线其他 ${revoked} 个登录会话`,
      ipAddress: getClientIp(req),
    });
    res.json({ ok: true, revoked });
  });

  return router;
}
