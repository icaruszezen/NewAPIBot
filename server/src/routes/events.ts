import { Router } from "express";
import type { Repository } from "../db/repositories.js";
import { getClientIp } from "../security/session.js";

export function createEventsRouter(repo: Repository): Router {
  const router = Router();

  router.get("/overview", (_req, res) => {
    const metrics = repo.getOverviewMetrics();
    const bots = repo.listBots();
    const channelMonitors = repo.listChannelMonitorTasks();
    const recentEvents = repo.listEventLogs({ limit: 8, offset: 0 }).items;
    const recentAudits = repo.listAuditLogs(8, 0).items;
    const settings = repo.getSettings();

    res.json({
      metrics,
      bots,
      channelMonitors,
      recentEvents,
      recentAudits,
      settings,
    });
  });

  router.get("/events", (req, res) => {
    const botId = typeof req.query.botId === "string" && req.query.botId ? req.query.botId : undefined;
    const source = typeof req.query.source === "string" && req.query.source ? req.query.source : undefined;
    const status = typeof req.query.status === "string" && req.query.status ? req.query.status : undefined;
    const eventType =
      typeof req.query.eventType === "string" && req.query.eventType ? req.query.eventType : undefined;
    const search = typeof req.query.search === "string" ? req.query.search : undefined;
    const limit = Number(req.query.limit ?? 50);
    const offset = Number(req.query.offset ?? 0);

    const data = repo.listEventLogs({
      botId,
      source,
      status,
      eventType,
      search,
      limit: Number.isFinite(limit) ? limit : 50,
      offset: Number.isFinite(offset) ? offset : 0,
    });

    res.json(data);
  });

  router.delete("/events", (req, res) => {
    const botId = typeof req.query.botId === "string" && req.query.botId ? req.query.botId : undefined;
    const deleted = repo.clearEventLogs(botId);

    const auth = req.adminAuth!;
    repo.insertAuditLog({
      adminId: auth.admin.id,
      username: auth.admin.username,
      action: "qq_events.clear",
      targetType: botId ? "qq_bot" : "qq_events",
      targetId: botId ?? null,
      status: "success",
      detail: botId
        ? `清空机器人 ${botId} 的 ${deleted} 条事件日志`
        : `清空全部 ${deleted} 条 QQ 事件日志`,
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true, deleted });
  });

  router.get("/audits", (req, res) => {
    const limit = Number(req.query.limit ?? 50);
    const offset = Number(req.query.offset ?? 0);
    const data = repo.listAuditLogs(
      Number.isFinite(limit) ? limit : 50,
      Number.isFinite(offset) ? offset : 0,
    );
    res.json(data);
  });

  return router;
}
