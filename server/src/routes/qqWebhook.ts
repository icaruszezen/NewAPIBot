import { Router, type Request, type Response } from "express";
import type { QQBotRow, Repository } from "../db/repositories.js";
import type { ChannelMonitorService } from "../monitor/monitorService.js";
import type { QQBotApiClient } from "../qq/client.js";
import { QQ_OPCODES } from "../qq/constants.js";
import { signQQCallbackValidation, verifyQQWebhookSignature } from "../qq/crypto.js";
import {
  dispatchIncomingQQEvent,
  summarizeQQEvent,
  type QQDispatchPayload,
} from "../qq/eventProcessor.js";

function extractRelevantHeaders(req: Request): Record<string, string> {
  const keys = [
    "user-agent",
    "x-bot-appid",
    "x-signature-timestamp",
    "x-signature-ed25519",
    "x-tps-trace-id",
  ];
  const result: Record<string, string> = {};
  for (const key of keys) {
    const val = req.headers[key];
    if (typeof val === "string") {
      result[key] = val;
    }
  }
  return result;
}

export function createQQWebhookRouter(
  repo: Repository,
  qqClient: QQBotApiClient,
  monitorService?: ChannelMonitorService,
): Router {
  const router = Router();

  const handleWebhook = (req: Request, res: Response, bot: QQBotRow | null): void => {
    if (!bot) {
      res.status(404).json({ error: "BOT_NOT_FOUND", message: "未匹配到对应的 QQ 机器人配置" });
      return;
    }

    if (bot.enabled !== 1) {
      res.status(503).json({ error: "BOT_DISABLED", message: "该 QQ 机器人已在管理后台停用" });
      return;
    }

    const rawBody =
      req.rawBody ??
      Buffer.from(typeof req.body === "string" ? req.body : JSON.stringify(req.body ?? {}), "utf8");

    let payload: QQDispatchPayload;
    try {
      payload = JSON.parse(rawBody.toString("utf8")) as QQDispatchPayload;
    } catch {
      res.status(400).json({ error: "INVALID_JSON", message: "请求体不是有效的 JSON" });
      return;
    }

    const headers = extractRelevantHeaders(req);
    const botSecret = repo.decryptBotSecret(bot);
    const nowIso = new Date().toISOString();

    // OpCode 13: QQ Open Platform Webhook Callback URL Validation
    if (payload.op === QQ_OPCODES.CALLBACK_VALIDATION) {
      const plainToken = typeof payload.d?.plain_token === "string" ? payload.d.plain_token : "";
      const eventTs = typeof payload.d?.event_ts === "string" ? payload.d.event_ts : "";
      if (!plainToken || !eventTs) {
        res.status(400).json({ error: "INVALID_VALIDATION_PAYLOAD", message: "缺少 plain_token 或 event_ts" });
        return;
      }

      const validationResponse = signQQCallbackValidation(botSecret, eventTs, plainToken);
      repo.updateBotRuntime(bot.id, {
        webhookVerifiedAt: nowIso,
        lastEventAt: nowIso,
        connectionStatus: "webhook_ready",
        lastError: null,
      });

      repo.insertEventLog({
        botId: bot.id,
        source: "webhook",
        opCode: QQ_OPCODES.CALLBACK_VALIDATION,
        eventType: "WEBHOOK_VALIDATION",
        signatureValid: true,
        status: "ok",
        summary: "收到 QQ 开放平台 OpCode 13 回调地址验证请求并已完成 Ed25519 签名响应",
        headers,
        payload,
        response: validationResponse,
      });

      res.status(200).json(validationResponse);
      return;
    }

    // All non-op13 webhook deliveries MUST pass Ed25519 signature verification
    const signatureHeader =
      typeof req.headers["x-signature-ed25519"] === "string"
        ? req.headers["x-signature-ed25519"]
        : undefined;
    const timestampHeader =
      typeof req.headers["x-signature-timestamp"] === "string"
        ? req.headers["x-signature-timestamp"]
        : undefined;

    const signatureValid = verifyQQWebhookSignature(
      botSecret,
      timestampHeader,
      rawBody,
      signatureHeader,
    );

    if (!signatureValid) {
      repo.insertEventLog({
        botId: bot.id,
        source: "webhook",
        opCode: Number(payload.op ?? -1),
        eventType: payload.t ?? "SIGNATURE_REJECTED",
        eventId: payload.id ?? null,
        signatureValid: false,
        status: "rejected",
        summary: "Webhook Ed25519 签名校验失败，请求已被安全拦截",
        headers,
        payload,
        response: { error: "INVALID_SIGNATURE" },
      });

      res.status(401).json({
        error: "INVALID_SIGNATURE",
        message: "Ed25519 签名校验失败",
      });
      return;
    }

    const ack = { op: QQ_OPCODES.HTTP_CALLBACK_ACK, d: 0 };
    const eventType = payload.t ?? `OP_${payload.op}`;

    repo.updateBotRuntime(bot.id, {
      lastEventAt: nowIso,
      connectionStatus: "webhook_ready",
      lastError: null,
    });

    const baseSummary = summarizeQQEvent(eventType, payload.d);
    const eventLogId = repo.insertEventLog({
      botId: bot.id,
      source: "webhook",
      opCode: Number(payload.op ?? 0),
      eventType,
      eventId: payload.id ?? null,
      signatureValid: true,
      status: "ok",
      summary: baseSummary,
      headers,
      payload,
      response: ack,
    });

    // Respond immediately with OpCode 12 HTTP Callback ACK, then dispatch matched feature handlers asynchronously.
    // Non-matching conversations are ignored silently without sending any QQ message.
    res.status(200).json(ack);

    if (payload.op === QQ_OPCODES.DISPATCH) {
      void dispatchIncomingQQEvent({
        bot,
        payload,
        client: qqClient,
        repo,
        monitorService,
        eventLogId,
        baseSummary,
      }).catch((err) => {
        const message = err instanceof Error ? err.message : "Webhook 事件处理异常";
        repo.updateBotRuntime(bot.id, { lastError: `事件处理异常: ${message}` });
      });
    }
  };

  // Dedicated per-bot Webhook endpoint: POST /api/qq/webhook/:botId
  router.post("/:botId", (req, res) => {
    const bot = repo.findBotRowById(req.params.botId);
    handleWebhook(req, res, bot);
  });

  // Shared Webhook endpoint matching X-Bot-Appid header: POST /api/qq/webhook
  router.post("/", (req, res) => {
    const appIdHeader = req.headers["x-bot-appid"];
    const appId = typeof appIdHeader === "string" ? appIdHeader.trim() : "";
    const bot = appId ? repo.findBotRowByAppId(appId) : null;
    handleWebhook(req, res, bot);
  });

  return router;
}
