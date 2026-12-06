import crypto from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import type { Repository } from "../db/repositories.js";
import type { QQBotApiClient } from "../qq/client.js";
import {
  DEFAULT_QQ_INTENTS,
  QQ_ALLOWED_WEBHOOK_PORTS,
  QQ_API_V2_URLS,
  QQ_INTENTS,
  QQ_OPCODES,
} from "../qq/constants.js";
import {
  signQQCallbackValidation,
  signQQWebhookPayload,
  verifyQQWebhookSignature,
} from "../qq/crypto.js";
import { summarizeQQEvent } from "../qq/eventProcessor.js";
import type { QQGatewayManager } from "../qq/gatewayManager.js";
import { getClientIp } from "../security/session.js";

const optionalUrlSchema = z
  .string()
  .trim()
  .refine(
    (val) => {
      if (!val) return true;
      try {
        const parsed = new URL(val);
        return parsed.protocol === "https:" || parsed.protocol === "http:";
      } catch {
        return false;
      }
    },
    { message: "回调域名必须是合法的 http:// 或 https:// 地址" },
  );

const createBotSchema = z
  .object({
    name: z.string().trim().min(1, "请填写机器人名称").max(60, "名称最多 60 个字符"),
    description: z.string().trim().max(240, "备注最多 240 个字符").optional().default(""),
    appId: z
      .string()
      .trim()
      .min(4, "请填写 QQ 开放平台 AppID")
      .max(64)
      .regex(/^[0-9A-Za-z_-]+$/, "AppID 格式不正确"),
    clientSecret: z.string().trim().min(8, "请填写完整的 AppSecret（ClientSecret）").max(256),
    environment: z.enum(["production", "sandbox"]).default("production"),
    connectionMode: z.enum(["webhook", "websocket"]).default("webhook"),
    enabled: z.boolean().default(true),
    intents: z.number().int().min(0).default(DEFAULT_QQ_INTENTS),
    shardIndex: z.number().int().min(0).default(0),
    shardCount: z.number().int().min(1).max(64).default(1),
    publicBaseUrl: optionalUrlSchema.optional().default(""),
    autoReplyEnabled: z.boolean().optional().default(false),
    autoReplyKeyword: z.string().trim().max(64).optional().default("/ping"),
    autoReplyText: z
      .string()
      .trim()
      .max(500)
      .optional()
      .default("pong! NewAPIBot QQ 开放平台 v2 连通正常。"),
  })
  .refine((v) => v.shardIndex < v.shardCount, {
    message: "分片索引 shardIndex 必须小于分片总数 shardCount",
    path: ["shardIndex"],
  });

const updateBotSchema = z
  .object({
    name: z.string().trim().min(1, "机器人名称不能为空").max(60).optional(),
    description: z.string().trim().max(240).optional(),
    appId: z
      .string()
      .trim()
      .min(4, "AppID 格式不正确")
      .max(64)
      .regex(/^[0-9A-Za-z_-]+$/, "AppID 格式不正确")
      .optional(),
    clientSecret: z.string().trim().max(256).optional(),
    environment: z.enum(["production", "sandbox"]).optional(),
    connectionMode: z.enum(["webhook", "websocket"]).optional(),
    enabled: z.boolean().optional(),
    intents: z.number().int().min(0).optional(),
    shardIndex: z.number().int().min(0).optional(),
    shardCount: z.number().int().min(1).max(64).optional(),
    publicBaseUrl: optionalUrlSchema.optional(),
    autoReplyEnabled: z.boolean().optional(),
    autoReplyKeyword: z.string().trim().max(64).optional(),
    autoReplyText: z.string().trim().max(500).optional(),
  })
  .refine(
    (v) =>
      v.shardIndex === undefined || v.shardCount === undefined || v.shardIndex < v.shardCount,
    {
      message: "分片索引 shardIndex 必须小于分片总数 shardCount",
      path: ["shardIndex"],
    },
  );

const simulateWebhookSchema = z.object({
  mode: z.enum(["validation", "c2c_message", "group_at_message", "guild_at_message"]).default("validation"),
  sampleContent: z.string().trim().max(200).optional(),
});

export function createBotsRouter(
  repo: Repository,
  qqClient: QQBotApiClient,
  gatewayManager: QQGatewayManager,
): Router {
  const router = Router();

  router.get("/meta", (_req, res) => {
    res.json({
      intents: QQ_INTENTS,
      defaultIntents: DEFAULT_QQ_INTENTS,
      allowedWebhookPorts: QQ_ALLOWED_WEBHOOK_PORTS,
      urls: QQ_API_V2_URLS,
    });
  });

  router.get("/", (_req, res) => {
    const bots = repo.listBots();
    res.json({ bots });
  });

  router.post("/", (req, res) => {
    const parsed = createBotSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "机器人配置校验失败",
      });
      return;
    }

    const existing = repo.findBotRowByAppId(parsed.data.appId);
    if (existing) {
      res.status(409).json({
        error: "DUPLICATE_APP_ID",
        message: `AppID ${parsed.data.appId} 已存在，请勿重复接入同一个 QQ 机器人`,
      });
      return;
    }

    const created = repo.createBot(parsed.data);
    const auth = req.adminAuth!;
    repo.insertAuditLog({
      adminId: auth.admin.id,
      username: auth.admin.username,
      action: "qq_bot.create",
      targetType: "qq_bot",
      targetId: created.id,
      status: "success",
      detail: `新增 QQ Bot「${created.name}」(AppID: ${created.app_id}, 模式: ${created.connection_mode})`,
      ipAddress: getClientIp(req),
    });

    res.status(201).json({ bot: repo.toBotView(created) });
  });

  router.get("/:id", (req, res) => {
    const row = repo.findBotRowById(req.params.id);
    if (!row) {
      res.status(404).json({ error: "NOT_FOUND", message: "未找到指定的 QQ Bot" });
      return;
    }
    const recentEvents = repo.listEventLogs({ botId: row.id, limit: 20, offset: 0 });
    res.json({
      bot: repo.toBotView(row),
      recentEvents: recentEvents.items,
    });
  });

  router.patch("/:id", (req, res) => {
    const existing = repo.findBotRowById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: "NOT_FOUND", message: "未找到指定的 QQ Bot" });
      return;
    }

    const parsed = updateBotSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "参数校验失败",
      });
      return;
    }

    if (parsed.data.clientSecret && parsed.data.clientSecret.length > 0 && parsed.data.clientSecret.length < 8) {
      res.status(400).json({
        error: "VALIDATION_ERROR",
        message: "更新 AppSecret 时长度不能少于 8 位",
      });
      return;
    }

    if (parsed.data.appId && parsed.data.appId !== existing.app_id) {
      const clash = repo.findBotRowByAppId(parsed.data.appId);
      if (clash && clash.id !== existing.id) {
        res.status(409).json({
          error: "DUPLICATE_APP_ID",
          message: `AppID ${parsed.data.appId} 已被其他机器人占用`,
        });
        return;
      }
    }

    const nextShardIdx = parsed.data.shardIndex ?? existing.shard_index;
    const nextShardCount = parsed.data.shardCount ?? existing.shard_count;
    if (nextShardIdx >= nextShardCount) {
      res.status(400).json({
        error: "VALIDATION_ERROR",
        message: "分片索引 shardIndex 必须小于分片总数 shardCount",
      });
      return;
    }

    const updated = repo.updateBot(existing.id, parsed.data)!;

    if (updated.enabled === 0 || updated.connection_mode !== "websocket") {
      gatewayManager.disconnectBot(updated.id, updated.connection_mode === "websocket");
    }

    const auth = req.adminAuth!;
    const secretRotated = Boolean(parsed.data.clientSecret && parsed.data.clientSecret.length > 0);
    repo.insertAuditLog({
      adminId: auth.admin.id,
      username: auth.admin.username,
      action: "qq_bot.update",
      targetType: "qq_bot",
      targetId: updated.id,
      status: "success",
      detail: `更新 QQ Bot「${updated.name}」配置${secretRotated ? "（已轮换 AppSecret）" : ""}`,
      ipAddress: getClientIp(req),
    });

    res.json({ bot: repo.toBotView(repo.findBotRowById(updated.id) ?? updated) });
  });

  router.delete("/:id", (req, res) => {
    const existing = repo.findBotRowById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: "NOT_FOUND", message: "未找到指定的 QQ Bot" });
      return;
    }

    gatewayManager.disconnectBot(existing.id, false);
    repo.deleteBot(existing.id);

    const auth = req.adminAuth!;
    repo.insertAuditLog({
      adminId: auth.admin.id,
      username: auth.admin.username,
      action: "qq_bot.delete",
      targetType: "qq_bot",
      targetId: existing.id,
      status: "success",
      detail: `删除 QQ Bot「${existing.name}」(AppID: ${existing.app_id})`,
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true });
  });

  router.post("/:id/test", async (req, res) => {
    const existing = repo.findBotRowById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: "NOT_FOUND", message: "未找到指定的 QQ Bot" });
      return;
    }

    const report = await qqClient.testBotConnectivity(existing.id);
    const auth = req.adminAuth!;
    repo.insertAuditLog({
      adminId: auth.admin.id,
      username: auth.admin.username,
      action: "qq_bot.test",
      targetType: "qq_bot",
      targetId: existing.id,
      status: report.ok ? "success" : "failure",
      detail: report.ok
        ? `QQ Bot「${existing.name}」API v2 连通性测试全部通过`
        : `QQ Bot「${existing.name}」连通性测试存在异常：${report.steps.find((s) => !s.ok)?.message ?? ""}`,
      ipAddress: getClientIp(req),
    });

    res.json({
      report,
      bot: repo.toBotView(repo.findBotRowById(existing.id)!),
    });
  });

  router.post("/:id/refresh-token", async (req, res) => {
    const existing = repo.findBotRowById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: "NOT_FOUND", message: "未找到指定的 QQ Bot" });
      return;
    }

    try {
      const token = await qqClient.getAccessToken(existing, true);
      const auth = req.adminAuth!;
      repo.insertAuditLog({
        adminId: auth.admin.id,
        username: auth.admin.username,
        action: "qq_bot.token_refresh",
        targetType: "qq_bot",
        targetId: existing.id,
        status: "success",
        detail: `手动刷新「${existing.name}」AccessToken 成功（有效期 ${token.expiresIn}s）`,
        ipAddress: getClientIp(req),
      });
      res.json({
        ok: true,
        expiresIn: token.expiresIn,
        expiresAt: token.expiresAt,
        latencyMs: token.latencyMs,
        bot: repo.toBotView(repo.findBotRowById(existing.id)!),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "刷新 AccessToken 失败";
      res.status(502).json({
        error: "QQ_TOKEN_ERROR",
        message,
        bot: repo.toBotView(repo.findBotRowById(existing.id)!),
      });
    }
  });

  router.post("/:id/ws/connect", async (req, res) => {
    const existing = repo.findBotRowById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: "NOT_FOUND", message: "未找到指定的 QQ Bot" });
      return;
    }
    if (existing.connection_mode !== "websocket") {
      res.status(400).json({
        error: "INVALID_MODE",
        message: "当前机器人为 Webhook 模式，请先切换为 WebSocket 模式再发起网关连接",
      });
      return;
    }

    if (existing.enabled !== 1) {
      repo.updateBot(existing.id, { enabled: true });
    }

    void gatewayManager.connectBot(existing.id);

    const auth = req.adminAuth!;
    repo.insertAuditLog({
      adminId: auth.admin.id,
      username: auth.admin.username,
      action: "qq_bot.ws_connect",
      targetType: "qq_bot",
      targetId: existing.id,
      status: "success",
      detail: `手动发起「${existing.name}」WebSocket 网关连接`,
      ipAddress: getClientIp(req),
    });

    res.json({
      ok: true,
      bot: repo.toBotView(repo.findBotRowById(existing.id)!),
    });
  });

  router.post("/:id/ws/disconnect", (req, res) => {
    const existing = repo.findBotRowById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: "NOT_FOUND", message: "未找到指定的 QQ Bot" });
      return;
    }

    gatewayManager.disconnectBot(existing.id, true);

    const auth = req.adminAuth!;
    repo.insertAuditLog({
      adminId: auth.admin.id,
      username: auth.admin.username,
      action: "qq_bot.ws_disconnect",
      targetType: "qq_bot",
      targetId: existing.id,
      status: "success",
      detail: `手动断开「${existing.name}」WebSocket 网关连接`,
      ipAddress: getClientIp(req),
    });

    res.json({
      ok: true,
      bot: repo.toBotView(repo.findBotRowById(existing.id)!),
    });
  });

  // Self-test Webhook Ed25519 signing & verification pipeline without leaving the console
  router.post("/:id/simulate-webhook", (req, res) => {
    const existing = repo.findBotRowById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: "NOT_FOUND", message: "未找到指定的 QQ Bot" });
      return;
    }

    const parsed = simulateWebhookSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: "VALIDATION_ERROR", message: "模拟参数无效" });
      return;
    }

    const secret = repo.decryptBotSecret(existing);
    const eventTs = String(Math.floor(Date.now() / 1000));
    const nowIso = new Date().toISOString();

    if (parsed.data.mode === "validation") {
      const plainToken = crypto.randomBytes(12).toString("base64url");
      const requestPayload = {
        op: QQ_OPCODES.CALLBACK_VALIDATION,
        d: { plain_token: plainToken, event_ts: eventTs },
      };
      const signedResponse = signQQCallbackValidation(secret, eventTs, plainToken);
      const verified = verifyQQWebhookSignature(
        secret,
        eventTs,
        Buffer.from(plainToken, "utf8"),
        signedResponse.signature,
      );

      repo.updateBotRuntime(existing.id, {
        webhookVerifiedAt: nowIso,
        lastEventAt: nowIso,
        connectionStatus: existing.enabled === 1 ? "webhook_ready" : existing.connection_status,
      });

      const logId = repo.insertEventLog({
        botId: existing.id,
        source: "diagnostic",
        opCode: QQ_OPCODES.CALLBACK_VALIDATION,
        eventType: "WEBHOOK_VALIDATION",
        signatureValid: verified,
        status: verified ? "ok" : "error",
        summary: "自检模拟：OpCode 13 Webhook 回调地址 Ed25519 验签通过",
        headers: {
          "User-Agent": "QQBot-Callback (SelfTest)",
          "X-Bot-Appid": existing.app_id,
        },
        payload: requestPayload,
        response: signedResponse,
      });

      res.json({
        ok: verified,
        mode: "validation",
        eventLogId: logId,
        requestPayload,
        responsePayload: signedResponse,
        bot: repo.toBotView(repo.findBotRowById(existing.id)!),
      });
      return;
    }

    const eventTypeMap = {
      c2c_message: "C2C_MESSAGE_CREATE",
      group_at_message: "GROUP_AT_MESSAGE_CREATE",
      guild_at_message: "AT_MESSAGE_CREATE",
    } as const;
    const eventType = eventTypeMap[parsed.data.mode];
    const content = parsed.data.sampleContent || "/ping 测试 QQ 开放平台 v2 Webhook 签名验签";
    const eventId = `evt_sim_${crypto.randomBytes(6).toString("hex")}`;

    const requestPayload = {
      id: eventId,
      op: QQ_OPCODES.DISPATCH,
      s: 1,
      t: eventType,
      d: {
        id: `msg_sim_${crypto.randomBytes(4).toString("hex")}`,
        content,
        timestamp: nowIso,
        ...(parsed.data.mode === "c2c_message"
          ? { author: { user_openid: "SIM_USER_OPENID_001" } }
          : parsed.data.mode === "group_at_message"
            ? {
                group_openid: "SIM_GROUP_OPENID_001",
                author: { member_openid: "SIM_MEMBER_OPENID_001" },
              }
            : {
                channel_id: "SIM_CHANNEL_001",
                guild_id: "SIM_GUILD_001",
                author: { id: "SIM_USER_001", username: "测试管理员" },
              }),
      },
    };

    const rawBody = Buffer.from(JSON.stringify(requestPayload), "utf8");
    const signature = signQQWebhookPayload(secret, eventTs, rawBody);
    const verified = verifyQQWebhookSignature(secret, eventTs, rawBody, signature);
    const ackPayload = { op: QQ_OPCODES.HTTP_CALLBACK_ACK, d: 0 };

    repo.updateBotRuntime(existing.id, { lastEventAt: nowIso });
    const logId = repo.insertEventLog({
      botId: existing.id,
      source: "diagnostic",
      opCode: QQ_OPCODES.DISPATCH,
      eventType,
      eventId,
      signatureValid: verified,
      status: verified ? "ok" : "rejected",
      summary: `自检模拟：${summarizeQQEvent(eventType, requestPayload.d)}`,
      headers: {
        "User-Agent": "QQBot-Callback (SelfTest)",
        "X-Bot-Appid": existing.app_id,
        "X-Signature-Timestamp": eventTs,
        "X-Signature-Ed25519": signature,
      },
      payload: requestPayload,
      response: ackPayload,
    });

    res.json({
      ok: verified,
      mode: parsed.data.mode,
      eventLogId: logId,
      signature,
      timestamp: eventTs,
      requestPayload,
      responsePayload: ackPayload,
      bot: repo.toBotView(repo.findBotRowById(existing.id)!),
    });
  });

  return router;
}
