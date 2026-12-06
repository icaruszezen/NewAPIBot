import { Router } from "express";
import { z } from "zod";
import {
  normalizeMonitorTargets,
  parseTriggerKeywords,
  type Repository,
} from "../db/repositories.js";
import {
  matchMonitorKeywords,
  validateAndComputeNextRunAt,
  type ChannelMonitorService,
} from "../monitor/monitorService.js";
import {
  ChannelMonitoringFetchError,
  resolveChannelMonitoringEndpoints,
} from "../monitor/newApiClient.js";
import { getClientIp } from "../security/session.js";

const targetSchema = z.object({
  id: z.string().trim().max(64).optional(),
  targetType: z.enum(["group", "c2c", "channel"]),
  targetId: z.string().trim().min(1, "请填写 QQ 目标 ID").max(128),
  label: z.string().trim().max(60).optional().default(""),
  enabled: z.boolean().optional().default(true),
});

const createMonitorSchema = z.object({
  name: z.string().trim().min(1, "请填写监控任务名称").max(80, "任务名称最多 80 个字符"),
  description: z.string().trim().max(240).optional().default(""),
  botId: z.string().trim().min(1, "请选择绑定的 QQ Bot"),
  monitorPageUrl: z.string().trim().min(1, "请填写 NewAPI 渠道监控页面地址").max(500),
  enabled: z.boolean().optional().default(true),
  siteTitle: z.string().trim().max(80).optional().default(""),
  imageTheme: z.enum(["light", "dark"]).optional().default("light"),
  columns: z.number().int().min(1).max(4).optional().default(3),
  onlyAbnormal: z.boolean().optional().default(false),
  includeTextSummary: z.boolean().optional().default(true),
  keywordTriggerEnabled: z.boolean().optional().default(true),
  triggerKeywordsText: z
    .string()
    .trim()
    .max(500)
    .optional()
    .default("渠道监控,渠道状态,/monitor"),
  keywordMatchMode: z.enum(["contains", "exact", "prefix"]).optional().default("contains"),
  keywordCooldownSeconds: z.number().int().min(0).max(3600).optional().default(30),
  keywordScope: z.enum(["all", "targets_only"]).optional().default("all"),
  scheduleEnabled: z.boolean().optional().default(false),
  scheduleType: z.enum(["interval", "cron"]).optional().default("interval"),
  scheduleIntervalMinutes: z.number().int().min(1).max(10_080).optional().default(60),
  scheduleCron: z.string().trim().max(64).optional().default("0 */1 * * *"),
  scheduleTimezone: z.string().trim().max(64).optional().default("Asia/Shanghai"),
  scheduleOnlyOnAlert: z.boolean().optional().default(false),
  targets: z.array(targetSchema).max(50).optional().default([]),
});

const updateMonitorSchema = createMonitorSchema.partial();

const probeSchema = z.object({
  monitorPageUrl: z.string().trim().min(1, "请填写渠道监控页面地址").max(500),
  siteTitle: z.string().trim().max(80).optional(),
  imageTheme: z.enum(["light", "dark"]).optional().default("light"),
  columns: z.number().int().min(1).max(4).optional().default(3),
  onlyAbnormal: z.boolean().optional().default(false),
  timeZone: z.string().trim().max(64).optional().default("Asia/Shanghai"),
});

const manualSendSchema = z.object({
  targetId: z.string().trim().max(128).optional(),
  targetType: z.enum(["group", "c2c", "channel"]).optional(),
});

const renderSchema = z.object({
  theme: z.enum(["light", "dark"]).optional(),
  columns: z.number().int().min(1).max(4).optional(),
  onlyAbnormal: z.boolean().optional(),
  forceRefresh: z.boolean().optional().default(true),
});

const testKeywordSchema = z.object({
  sampleText: z.string().max(300),
});

export function createChannelMonitorsRouter(
  repo: Repository,
  monitorService: ChannelMonitorService,
): Router {
  const router = Router();

  router.get("/", (_req, res) => {
    const tasks = repo.listChannelMonitorTasks();
    res.json({ tasks });
  });

  router.post("/probe", async (req, res) => {
    const parsed = probeSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "探测参数无效",
      });
      return;
    }

    let endpoints;
    try {
      endpoints = resolveChannelMonitoringEndpoints(parsed.data.monitorPageUrl);
    } catch (err) {
      res.status(400).json({
        error: "INVALID_URL",
        message: err instanceof Error ? err.message : "渠道监控地址无效",
      });
      return;
    }

    try {
      const { snapshot, rendered, caption } = await monitorService.probeAndRender({
        monitorPageUrl: endpoints.normalizedPageUrl,
        siteTitle: parsed.data.siteTitle,
        imageTheme: parsed.data.imageTheme,
        columns: parsed.data.columns,
        onlyAbnormal: parsed.data.onlyAbnormal,
        timeZone: parsed.data.timeZone,
      });

      res.json({
        endpoints,
        snapshot,
        caption,
        image: {
          dataUrl: `data:image/png;base64,${rendered.pngBuffer.toString("base64")}`,
          width: rendered.width,
          height: rendered.height,
          bytes: rendered.pngBuffer.length,
          displayedMonitors: rendered.displayedMonitors,
        },
      });
    } catch (err) {
      const status =
        err instanceof ChannelMonitoringFetchError && err.statusCode === 429 ? 429 : 502;
      res.status(status).json({
        error: "MONITOR_FETCH_FAILED",
        message: err instanceof Error ? err.message : "读取渠道监控页面失败",
      });
    }
  });

  router.get("/discover-targets/:botId", (req, res) => {
    const bot = repo.findBotRowById(req.params.botId);
    if (!bot) {
      res.status(404).json({ error: "NOT_FOUND", message: "未找到指定的 QQ Bot" });
      return;
    }
    const targets = repo.discoverQQTargetsForBot(bot.id);
    res.json({ botId: bot.id, botName: bot.name, targets });
  });

  router.post("/", (req, res) => {
    const parsed = createMonitorSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "监控配置校验失败",
      });
      return;
    }

    const data = parsed.data;
    const bot = repo.findBotRowById(data.botId);
    if (!bot) {
      res.status(400).json({ error: "BOT_NOT_FOUND", message: "所选 QQ Bot 不存在" });
      return;
    }

    let endpoints;
    try {
      endpoints = resolveChannelMonitoringEndpoints(data.monitorPageUrl);
    } catch (err) {
      res.status(400).json({
        error: "INVALID_URL",
        message: err instanceof Error ? err.message : "渠道监控页面地址无效",
      });
      return;
    }

    if (data.keywordTriggerEnabled && parseTriggerKeywords(data.triggerKeywordsText).length === 0) {
      res.status(400).json({
        error: "VALIDATION_ERROR",
        message: "开启关键词触发时，请至少填写一个触发关键词",
      });
      return;
    }

    let nextRunAt: string | null = null;
    try {
      nextRunAt = validateAndComputeNextRunAt({
        scheduleEnabled: data.enabled && data.scheduleEnabled,
        scheduleType: data.scheduleType,
        scheduleIntervalMinutes: data.scheduleIntervalMinutes,
        scheduleCron: data.scheduleCron,
        scheduleTimezone: data.scheduleTimezone,
      });
    } catch (err) {
      res.status(400).json({
        error: "INVALID_SCHEDULE",
        message: err instanceof Error ? err.message : "定时规则校验失败",
      });
      return;
    }

    const created = repo.createChannelMonitorTask({
      ...data,
      monitorPageUrl: endpoints.normalizedPageUrl,
      apiEndpointUrl: endpoints.statusApiUrl,
      nextRunAt,
      targets: normalizeMonitorTargets(data.targets),
    });

    const auth = req.adminAuth!;
    repo.insertAuditLog({
      adminId: auth.admin.id,
      username: auth.admin.username,
      action: "channel_monitor.create",
      targetType: "channel_monitor",
      targetId: created.id,
      status: "success",
      detail: `新建渠道监控任务「${created.name}」(${endpoints.normalizedPageUrl} → Bot: ${bot.name})`,
      ipAddress: getClientIp(req),
    });

    res.status(201).json({ task: repo.toChannelMonitorTaskView(created) });
  });

  router.get("/:id", (req, res) => {
    const row = repo.findChannelMonitorTaskRowById(req.params.id);
    if (!row) {
      res.status(404).json({ error: "NOT_FOUND", message: "未找到指定的渠道监控任务" });
      return;
    }
    const recentRuns = repo.listChannelMonitorRuns({ taskId: row.id, limit: 30, offset: 0 });
    res.json({
      task: repo.toChannelMonitorTaskView(row),
      recentRuns: recentRuns.items,
      totalRuns: recentRuns.total,
    });
  });

  router.patch("/:id", (req, res) => {
    const existing = repo.findChannelMonitorTaskRowById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: "NOT_FOUND", message: "未找到指定的渠道监控任务" });
      return;
    }

    const parsed = updateMonitorSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "参数校验失败",
      });
      return;
    }

    const patch = parsed.data;
    if (patch.botId && patch.botId !== existing.bot_id) {
      const bot = repo.findBotRowById(patch.botId);
      if (!bot) {
        res.status(400).json({ error: "BOT_NOT_FOUND", message: "所选 QQ Bot 不存在" });
        return;
      }
    }

    let nextMonitorPageUrl = existing.monitor_page_url;
    let nextApiEndpointUrl = existing.api_endpoint_url;
    if (patch.monitorPageUrl !== undefined) {
      try {
        const endpoints = resolveChannelMonitoringEndpoints(patch.monitorPageUrl);
        nextMonitorPageUrl = endpoints.normalizedPageUrl;
        nextApiEndpointUrl = endpoints.statusApiUrl;
      } catch (err) {
        res.status(400).json({
          error: "INVALID_URL",
          message: err instanceof Error ? err.message : "渠道监控页面地址无效",
        });
        return;
      }
    }

    const nextKeywordEnabled =
      patch.keywordTriggerEnabled !== undefined
        ? patch.keywordTriggerEnabled
        : existing.keyword_trigger_enabled === 1;
    const nextKeywordsText =
      patch.triggerKeywordsText !== undefined
        ? patch.triggerKeywordsText
        : existing.trigger_keywords;
    if (nextKeywordEnabled && parseTriggerKeywords(nextKeywordsText).length === 0) {
      res.status(400).json({
        error: "VALIDATION_ERROR",
        message: "开启关键词触发时，请至少填写一个触发关键词",
      });
      return;
    }

    const nextEnabled = patch.enabled !== undefined ? patch.enabled : existing.enabled === 1;
    const nextScheduleEnabled =
      patch.scheduleEnabled !== undefined
        ? patch.scheduleEnabled
        : existing.schedule_enabled === 1;
    const nextScheduleType = patch.scheduleType ?? existing.schedule_type;
    const nextInterval = patch.scheduleIntervalMinutes ?? existing.schedule_interval_minutes;
    const nextCron = patch.scheduleCron ?? existing.schedule_cron;
    const nextTz = patch.scheduleTimezone ?? existing.schedule_timezone;

    const scheduleChanged =
      patch.enabled !== undefined ||
      patch.scheduleEnabled !== undefined ||
      patch.scheduleType !== undefined ||
      patch.scheduleIntervalMinutes !== undefined ||
      patch.scheduleCron !== undefined ||
      patch.scheduleTimezone !== undefined;

    let nextRunAt = existing.next_run_at;
    if (scheduleChanged || (nextEnabled && nextScheduleEnabled && !existing.next_run_at)) {
      try {
        nextRunAt = validateAndComputeNextRunAt({
          scheduleEnabled: nextEnabled && nextScheduleEnabled,
          scheduleType: nextScheduleType,
          scheduleIntervalMinutes: nextInterval,
          scheduleCron: nextCron,
          scheduleTimezone: nextTz,
        });
      } catch (err) {
        res.status(400).json({
          error: "INVALID_SCHEDULE",
          message: err instanceof Error ? err.message : "定时规则校验失败",
        });
        return;
      }
    }

    const { targets: rawTargets, ...restPatch } = patch;
    const updated = repo.updateChannelMonitorTask(existing.id, {
      ...restPatch,
      monitorPageUrl: nextMonitorPageUrl,
      apiEndpointUrl: nextApiEndpointUrl,
      nextRunAt,
      ...(rawTargets !== undefined ? { targets: normalizeMonitorTargets(rawTargets) } : {}),
    })!;

    const auth = req.adminAuth!;
    repo.insertAuditLog({
      adminId: auth.admin.id,
      username: auth.admin.username,
      action: "channel_monitor.update",
      targetType: "channel_monitor",
      targetId: updated.id,
      status: "success",
      detail: `更新渠道监控任务「${updated.name}」配置`,
      ipAddress: getClientIp(req),
    });

    res.json({ task: repo.toChannelMonitorTaskView(updated) });
  });

  router.delete("/:id", (req, res) => {
    const existing = repo.findChannelMonitorTaskRowById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: "NOT_FOUND", message: "未找到指定的渠道监控任务" });
      return;
    }

    repo.deleteChannelMonitorTask(existing.id);

    const auth = req.adminAuth!;
    repo.insertAuditLog({
      adminId: auth.admin.id,
      username: auth.admin.username,
      action: "channel_monitor.delete",
      targetType: "channel_monitor",
      targetId: existing.id,
      status: "success",
      detail: `删除渠道监控任务「${existing.name}」`,
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true });
  });

  router.get("/:id/preview.png", async (req, res) => {
    const row = repo.findChannelMonitorTaskRowById(req.params.id);
    if (!row) {
      res.status(404).json({ error: "NOT_FOUND", message: "未找到指定的渠道监控任务" });
      return;
    }

    const themeParam =
      req.query.theme === "dark" || req.query.theme === "light" ? req.query.theme : undefined;
    const colsNum = req.query.columns !== undefined ? Number(req.query.columns) : undefined;
    const onlyAbnormal =
      req.query.onlyAbnormal === "true"
        ? true
        : req.query.onlyAbnormal === "false"
          ? false
          : undefined;
    const forceRefresh = req.query.refresh === "1" || req.query.refresh === "true";

    try {
      const { rendered } = await monitorService.renderTaskPreview(row.id, {
        theme: themeParam,
        columns:
          colsNum && Number.isInteger(colsNum) && colsNum >= 1 && colsNum <= 4
            ? colsNum
            : undefined,
        onlyAbnormal,
        forceRefresh,
      });

      res.setHeader("Content-Type", "image/png");
      res.setHeader("Cache-Control", "no-store");
      res.send(rendered.pngBuffer);
    } catch (err) {
      res.status(502).json({
        error: "RENDER_FAILED",
        message: err instanceof Error ? err.message : "生成渠道监控图片失败",
      });
    }
  });

  router.post("/:id/render", async (req, res) => {
    const row = repo.findChannelMonitorTaskRowById(req.params.id);
    if (!row) {
      res.status(404).json({ error: "NOT_FOUND", message: "未找到指定的渠道监控任务" });
      return;
    }

    const parsed = renderSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: "VALIDATION_ERROR", message: "渲染参数无效" });
      return;
    }

    try {
      const { task, snapshot, rendered, caption } = await monitorService.renderTaskPreview(row.id, {
        theme: parsed.data.theme,
        columns: parsed.data.columns,
        onlyAbnormal: parsed.data.onlyAbnormal,
        forceRefresh: parsed.data.forceRefresh,
      });

      res.json({
        task: repo.toChannelMonitorTaskView(task),
        snapshot,
        caption,
        image: {
          dataUrl: `data:image/png;base64,${rendered.pngBuffer.toString("base64")}`,
          width: rendered.width,
          height: rendered.height,
          bytes: rendered.pngBuffer.length,
          displayedMonitors: rendered.displayedMonitors,
        },
      });
    } catch (err) {
      const status =
        err instanceof ChannelMonitoringFetchError && err.statusCode === 429 ? 429 : 502;
      res.status(status).json({
        error: "RENDER_FAILED",
        message: err instanceof Error ? err.message : "生成渠道监控图片失败",
      });
    }
  });

  router.post("/:id/send", async (req, res) => {
    const row = repo.findChannelMonitorTaskRowById(req.params.id);
    if (!row) {
      res.status(404).json({ error: "NOT_FOUND", message: "未找到指定的渠道监控任务" });
      return;
    }

    const parsed = manualSendSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: "VALIDATION_ERROR", message: "推送参数无效" });
      return;
    }

    try {
      const result = await monitorService.executeManualPush(row.id, parsed.data);
      const updatedTask = repo.findChannelMonitorTaskRowById(row.id) ?? row;

      const auth = req.adminAuth!;
      repo.insertAuditLog({
        adminId: auth.admin.id,
        username: auth.admin.username,
        action: "channel_monitor.manual_send",
        targetType: "channel_monitor",
        targetId: row.id,
        status: result.run.status === "success" ? "success" : "failure",
        detail:
          result.run.status === "success"
            ? `手动推送渠道监控图「${row.name}」至 ${result.deliveryResults.length} 个 QQ 目标成功`
            : `手动推送渠道监控图「${row.name}」状态：${result.run.status}（${result.run.errorMessage ?? "请检查目标与 Bot 配置"}）`,
        ipAddress: getClientIp(req),
      });

      res.json({
        ok: result.run.status === "success",
        run: result.run,
        deliveryResults: result.deliveryResults,
        task: repo.toChannelMonitorTaskView(updatedTask),
      });
    } catch (err) {
      res.status(500).json({
        error: "SEND_FAILED",
        message: err instanceof Error ? err.message : "执行手动推送失败",
      });
    }
  });

  router.post("/:id/test-keyword", (req, res) => {
    const row = repo.findChannelMonitorTaskRowById(req.params.id);
    if (!row) {
      res.status(404).json({ error: "NOT_FOUND", message: "未找到指定的渠道监控任务" });
      return;
    }
    const parsed = testKeywordSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: "VALIDATION_ERROR", message: "请填写测试消息内容" });
      return;
    }
    const result = matchMonitorKeywords(
      parsed.data.sampleText,
      row.trigger_keywords,
      row.keyword_match_mode,
    );
    res.json({
      ...result,
      keywordTriggerEnabled: row.keyword_trigger_enabled === 1,
      matchMode: row.keyword_match_mode,
    });
  });

  router.get("/:id/runs", (req, res) => {
    const row = repo.findChannelMonitorTaskRowById(req.params.id);
    if (!row) {
      res.status(404).json({ error: "NOT_FOUND", message: "未找到指定的渠道监控任务" });
      return;
    }
    const limit = Number(req.query.limit ?? 30);
    const offset = Number(req.query.offset ?? 0);
    const data = repo.listChannelMonitorRuns({
      taskId: row.id,
      limit: Number.isFinite(limit) ? limit : 30,
      offset: Number.isFinite(offset) ? offset : 0,
    });
    res.json(data);
  });

  return router;
}
