import { Router } from "express";
import { z } from "zod";
import type { Repository } from "../db/repositories.js";
import { getClientIp } from "../security/session.js";

const httpUrlSchema = z
  .string()
  .trim()
  .refine(
    (val) => {
      try {
        const u = new URL(val);
        return u.protocol === "https:" || u.protocol === "http:";
      } catch {
        return false;
      }
    },
    { message: "请输入合法的 http:// 或 https:// 地址" },
  );

const updateSettingsSchema = z.object({
  publicBaseUrl: z
    .string()
    .trim()
    .refine(
      (val) => {
        if (!val) return true;
        try {
          const u = new URL(val);
          return u.protocol === "https:" || u.protocol === "http:";
        } catch {
          return false;
        }
      },
      { message: "公网回调基础域名格式不正确" },
    )
    .optional(),
  tokenEndpoint: httpUrlSchema.optional(),
  productionApiBase: httpUrlSchema.optional(),
  sandboxApiBase: httpUrlSchema.optional(),
  eventRetentionDays: z.number().int().min(1).max(365).optional(),
  sessionHours: z.number().int().min(1).max(168).optional(),
});

export function createSettingsRouter(repo: Repository): Router {
  const router = Router();

  router.get("/", (_req, res) => {
    res.json({ settings: repo.getSettings() });
  });

  router.patch("/", (req, res) => {
    const parsed = updateSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "系统设置校验失败",
      });
      return;
    }

    const updated = repo.saveSettings(parsed.data);
    const auth = req.adminAuth!;
    repo.insertAuditLog({
      adminId: auth.admin.id,
      username: auth.admin.username,
      action: "system.settings.update",
      targetType: "settings",
      status: "success",
      detail: "更新平台基础域名与 QQ 开放平台 API 端点配置",
      ipAddress: getClientIp(req),
    });

    res.json({ settings: updated });
  });

  return router;
}
