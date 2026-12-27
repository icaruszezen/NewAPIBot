import crypto from "node:crypto";
import { Cron } from "croner";
import {
  parseTriggerKeywords,
  type ChannelMonitorDeliveryResult,
  type ChannelMonitorImageTheme,
  type ChannelMonitorKeywordMatchMode,
  type ChannelMonitorRunView,
  type ChannelMonitorScheduleType,
  type ChannelMonitorSummary,
  type ChannelMonitorTarget,
  type ChannelMonitorTaskRow,
  type QQBotRow,
  type Repository,
} from "../db/repositories.js";
import type { FetchLike, QQBotApiClient } from "../qq/client.js";
import {
  isBotAuthorPayload,
  stripQQMessageMentions,
  type QQDispatchPayload,
} from "../qq/eventProcessor.js";
import {
  renderChannelMonitoringImage,
  type RenderedMonitorImage,
} from "./imageRenderer.js";
import {
  buildChannelMonitoringCaption,
  fetchChannelMonitoringSnapshot,
  type ChannelMonitoringSnapshot,
} from "./newApiClient.js";

export interface ScheduleConfigInput {
  scheduleEnabled: boolean;
  scheduleType: ChannelMonitorScheduleType;
  scheduleIntervalMinutes: number;
  scheduleCron: string;
  scheduleTimezone: string;
}

export function validateAndComputeNextRunAt(
  input: ScheduleConfigInput,
  fromDate = new Date(),
): string | null {
  const tz = (input.scheduleTimezone || "Asia/Shanghai").trim() || "Asia/Shanghai";

  // Validate timezone regardless of scheduleEnabled so invalid timezones fail fast
  try {
    new Intl.DateTimeFormat("zh-CN", { timeZone: tz }).format(fromDate);
  } catch {
    throw new Error(`无效的 IANA 时区名称：${tz}`);
  }

  if (input.scheduleType === "interval") {
    const minutes = Math.round(input.scheduleIntervalMinutes);
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > 10_080) {
      throw new Error("定时间隔必须在 1 到 10080 分钟（7 天）之间");
    }
    if (!input.scheduleEnabled) return null;
    return new Date(fromDate.getTime() + minutes * 60_000).toISOString();
  }

  const expr = input.scheduleCron.trim();
  const fields = expr.split(/\s+/).filter(Boolean);
  if (fields.length !== 5) {
    throw new Error("Cron 表达式必须为标准 5 段格式（分 时 日 月 周），例如 0 */1 * * *");
  }

  let job: Cron;
  try {
    job = new Cron(expr, { timezone: tz, paused: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "格式无效";
    throw new Error(`Cron 表达式无效 (${expr}): ${msg}`);
  }

  const next = job.nextRun(fromDate);
  job.stop();

  if (!next) {
    throw new Error(`Cron 表达式 (${expr}) 无法计算出未来的触发时间`);
  }

  return input.scheduleEnabled ? next.toISOString() : null;
}

export { stripQQMessageMentions };

export function matchMonitorKeywords(
  rawContent: string,
  keywordsRaw: string,
  mode: ChannelMonitorKeywordMatchMode,
): { matched: boolean; matchedKeyword: string | null; cleanedContent: string } {
  const cleaned = stripQQMessageMentions(rawContent);
  if (!cleaned) {
    return { matched: false, matchedKeyword: null, cleanedContent: "" };
  }

  const normalizedContent = cleaned.toLowerCase();
  const keywords = parseTriggerKeywords(keywordsRaw);

  for (const kw of keywords) {
    const normalizedKw = kw.toLowerCase();
    if (!normalizedKw) continue;
    if (mode === "exact" && normalizedContent === normalizedKw) {
      return { matched: true, matchedKeyword: kw, cleanedContent: cleaned };
    }
    if (mode === "prefix" && normalizedContent.startsWith(normalizedKw)) {
      return { matched: true, matchedKeyword: kw, cleanedContent: cleaned };
    }
    if (mode === "contains" && normalizedContent.includes(normalizedKw)) {
      return { matched: true, matchedKeyword: kw, cleanedContent: cleaned };
    }
  }

  return { matched: false, matchedKeyword: null, cleanedContent: cleaned };
}

export interface ChannelMonitorEventDispatchResult {
  matched: boolean;
  replied: boolean;
  skippedByCooldown: boolean;
  matchedKeywords: string[];
}

interface IncomingQQTargetContext {
  targetType: "group" | "c2c" | "channel" | "dms";
  targetId: string;
  msgId?: string;
  content: string;
}

function extractIncomingTargetContext(payload: QQDispatchPayload): IncomingQQTargetContext | null {
  if (!payload.t || !payload.d) return null;
  if (isBotAuthorPayload(payload.d)) return null;
  const content = typeof payload.d.content === "string" ? payload.d.content : "";
  if (!stripQQMessageMentions(content)) return null;
  const msgId = typeof payload.d.id === "string" ? payload.d.id : undefined;

  if (payload.t === "GROUP_AT_MESSAGE_CREATE" || payload.t === "GROUP_MESSAGE_CREATE") {
    const groupOpenId =
      typeof payload.d.group_openid === "string" ? payload.d.group_openid.trim() : "";
    if (!groupOpenId) return null;
    return { targetType: "group", targetId: groupOpenId, msgId, content };
  }

  if (payload.t === "C2C_MESSAGE_CREATE") {
    const author = payload.d.author as Record<string, unknown> | undefined;
    const openId =
      typeof author?.user_openid === "string" ? author.user_openid.trim() : "";
    if (!openId) return null;
    return { targetType: "c2c", targetId: openId, msgId, content };
  }

  if (payload.t === "AT_MESSAGE_CREATE" || payload.t === "MESSAGE_CREATE") {
    const channelId = typeof payload.d.channel_id === "string" ? payload.d.channel_id.trim() : "";
    if (!channelId) return null;
    return { targetType: "channel", targetId: channelId, msgId, content };
  }

  if (payload.t === "DIRECT_MESSAGE_CREATE") {
    const guildId = typeof payload.d.guild_id === "string" ? payload.d.guild_id.trim() : "";
    if (!guildId) return null;
    return { targetType: "dms", targetId: guildId, msgId, content };
  }

  return null;
}

function snapshotToSummary(snapshot: ChannelMonitoringSnapshot): ChannelMonitorSummary {
  return {
    siteName: snapshot.siteName,
    total: snapshot.stats.total,
    up: snapshot.stats.up,
    degraded: snapshot.stats.degraded,
    down: snapshot.stats.down,
    unknown: snapshot.stats.unknown,
    avgUptime: snapshot.stats.avgUptime,
    avgTtftMs: snapshot.stats.avgTtftMs,
    avgCacheRate: snapshot.stats.avgCacheRate,
    showCacheRate: snapshot.showCacheRate,
    fetchedAt: snapshot.fetchedAt,
  };
}

interface EphemeralImageEntry {
  buffer: Buffer;
  expiresAt: number;
}

interface CachedSnapshotEntry {
  snapshot: ChannelMonitoringSnapshot;
  expiresAt: number;
}

export class ChannelMonitorService {
  private readonly fetchImpl?: FetchLike;
  private readonly snapshotCache = new Map<string, CachedSnapshotEntry>();
  private readonly ephemeralMedia = new Map<string, EphemeralImageEntry>();
  private readonly keywordCooldowns = new Map<string, number>();
  private readonly runningScheduledTasks = new Set<string>();
  private schedulerTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly repo: Repository,
    private readonly qqClient: QQBotApiClient,
    fetchImpl?: FetchLike,
  ) {
    this.fetchImpl = fetchImpl;
  }

  startScheduler(): void {
    if (this.schedulerTimer) return;
    // Ensure enabled scheduled tasks with missing next_run_at are initialized cleanly
    const allTasks = this.repo.listChannelMonitorTaskRows();
    for (const task of allTasks) {
      if (task.enabled === 1 && task.schedule_enabled === 1 && !task.next_run_at) {
        try {
          const nextRunAt = validateAndComputeNextRunAt({
            scheduleEnabled: true,
            scheduleType: task.schedule_type,
            scheduleIntervalMinutes: task.schedule_interval_minutes,
            scheduleCron: task.schedule_cron,
            scheduleTimezone: task.schedule_timezone,
          });
          this.repo.updateChannelMonitorTaskRuntime(task.id, { nextRunAt });
        } catch {
          // Leave untouched if schedule config was invalid
        }
      }
    }

    this.schedulerTimer = setInterval(() => {
      this.pruneEphemeralMedia();
      void this.tickScheduler();
    }, 15_000);
    this.schedulerTimer.unref();
  }

  stopScheduler(): void {
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    this.ephemeralMedia.clear();
  }

  private pruneEphemeralMedia(): void {
    const now = Date.now();
    for (const [token, entry] of this.ephemeralMedia.entries()) {
      if (entry.expiresAt <= now) {
        this.ephemeralMedia.delete(token);
      }
    }
  }

  registerEphemeralImage(bot: QQBotRow, pngBuffer: Buffer): string | undefined {
    const settings = this.repo.getSettings();
    const baseUrl = (bot.public_base_url || settings.publicBaseUrl || "").trim().replace(/\/+$/, "");
    if (!baseUrl || !/^https?:\/\//i.test(baseUrl)) {
      return undefined;
    }
    this.pruneEphemeralMedia();
    const token = crypto.randomBytes(18).toString("hex");
    this.ephemeralMedia.set(token, {
      buffer: pngBuffer,
      expiresAt: Date.now() + 5 * 60_000,
    });
    return `${baseUrl}/api/public/media/${token}.png`;
  }

  getEphemeralImage(token: string): Buffer | null {
    const entry = this.ephemeralMedia.get(token);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      this.ephemeralMedia.delete(token);
      return null;
    }
    return entry.buffer;
  }

  async fetchSnapshot(
    monitorPageUrl: string,
    opts: { siteTitleOverride?: string; forceRefresh?: boolean } = {},
  ): Promise<ChannelMonitoringSnapshot> {
    const cacheKey = `${monitorPageUrl.trim()}|${(opts.siteTitleOverride ?? "").trim()}`;
    const cached = this.snapshotCache.get(cacheKey);
    if (!opts.forceRefresh && cached && cached.expiresAt > Date.now()) {
      return cached.snapshot;
    }

    const snapshot = await fetchChannelMonitoringSnapshot(monitorPageUrl, {
      fetchImpl: this.fetchImpl,
      siteTitleOverride: opts.siteTitleOverride,
    });

    this.snapshotCache.set(cacheKey, {
      snapshot,
      expiresAt: Date.now() + 10_000,
    });

    return snapshot;
  }

  async probeAndRender(input: {
    monitorPageUrl: string;
    siteTitle?: string;
    imageTheme?: ChannelMonitorImageTheme;
    columns?: number;
    onlyAbnormal?: boolean;
    timeZone?: string;
  }): Promise<{
    snapshot: ChannelMonitoringSnapshot;
    rendered: RenderedMonitorImage;
    caption: string;
  }> {
    const snapshot = await this.fetchSnapshot(input.monitorPageUrl, {
      siteTitleOverride: input.siteTitle,
      forceRefresh: true,
    });
    const rendered = renderChannelMonitoringImage(snapshot, {
      theme: input.imageTheme ?? "light",
      columns: input.columns ?? 3,
      onlyAbnormal: input.onlyAbnormal ?? false,
      timeZone: input.timeZone ?? "Asia/Shanghai",
    });
    const caption = buildChannelMonitoringCaption(snapshot, {
      timeZone: input.timeZone ?? "Asia/Shanghai",
      onlyAbnormal: input.onlyAbnormal ?? false,
    });
    return { snapshot, rendered, caption };
  }

  async renderTaskPreview(
    taskId: string,
    overrides: {
      theme?: ChannelMonitorImageTheme;
      columns?: number;
      onlyAbnormal?: boolean;
      forceRefresh?: boolean;
    } = {},
  ): Promise<{
    task: ChannelMonitorTaskRow;
    snapshot: ChannelMonitoringSnapshot;
    rendered: RenderedMonitorImage;
    caption: string;
  }> {
    const task = this.repo.findChannelMonitorTaskRowById(taskId);
    if (!task) {
      throw new Error("未找到指定的渠道监控任务");
    }

    const snapshot = await this.fetchSnapshot(task.monitor_page_url, {
      siteTitleOverride: task.site_title || undefined,
      forceRefresh: overrides.forceRefresh ?? true,
    });

    const theme = overrides.theme ?? task.image_theme;
    const columns = overrides.columns ?? task.columns;
    const onlyAbnormal = overrides.onlyAbnormal ?? task.only_abnormal === 1;

    const rendered = renderChannelMonitoringImage(snapshot, {
      theme,
      columns,
      onlyAbnormal,
      timeZone: task.schedule_timezone || "Asia/Shanghai",
    });

    const caption = buildChannelMonitoringCaption(snapshot, {
      timeZone: task.schedule_timezone || "Asia/Shanghai",
      onlyAbnormal,
    });

    this.repo.updateChannelMonitorTaskRuntime(task.id, {
      lastFetchedAt: snapshot.fetchedAt,
      lastStatus: "ok",
      lastError: null,
      lastSummary: snapshotToSummary(snapshot),
    });

    return {
      task: this.repo.findChannelMonitorTaskRowById(task.id) ?? task,
      snapshot,
      rendered,
      caption,
    };
  }

  private parseTaskTargets(task: ChannelMonitorTaskRow): ChannelMonitorTarget[] {
    try {
      const parsed = JSON.parse(task.targets_json || "[]");
      return Array.isArray(parsed) ? (parsed as ChannelMonitorTarget[]) : [];
    } catch {
      return [];
    }
  }

  async dispatchTaskToTargets(
    task: ChannelMonitorTaskRow,
    opts: {
      triggerSource: "schedule" | "manual";
      triggerDetail: string;
      targetsOverride?: ChannelMonitorTarget[];
      respectOnlyOnAlert?: boolean;
    },
  ): Promise<{
    run: ChannelMonitorRunView;
    snapshot?: ChannelMonitoringSnapshot;
    deliveryResults: ChannelMonitorDeliveryResult[];
  }> {
    const started = Date.now();
    const bot = this.repo.findBotRowById(task.bot_id);
    if (!bot) {
      const errMsg = "绑定的 QQ Bot 不存在或已被删除";
      const run = this.repo.insertChannelMonitorRun({
        taskId: task.id,
        botId: task.bot_id,
        triggerSource: opts.triggerSource,
        triggerDetail: opts.triggerDetail,
        status: "error",
        durationMs: Date.now() - started,
        errorMessage: errMsg,
      });
      this.repo.updateChannelMonitorTaskRuntime(task.id, {
        lastStatus: "error",
        lastError: errMsg,
      });
      return { run, deliveryResults: [] };
    }

    if (bot.enabled !== 1) {
      const errMsg = `绑定的 QQ Bot「${bot.name}」当前处于停用状态`;
      const run = this.repo.insertChannelMonitorRun({
        taskId: task.id,
        botId: bot.id,
        triggerSource: opts.triggerSource,
        triggerDetail: opts.triggerDetail,
        status: "error",
        durationMs: Date.now() - started,
        errorMessage: errMsg,
      });
      this.repo.updateChannelMonitorTaskRuntime(task.id, {
        lastStatus: "error",
        lastError: errMsg,
      });
      return { run, deliveryResults: [] };
    }

    const targets = (opts.targetsOverride ?? this.parseTaskTargets(task)).filter((t) => t.enabled);
    if (targets.length === 0) {
      const errMsg = "尚未配置任何已启用的 QQ 推送目标（群聊 / 单聊 / 频道）";
      const run = this.repo.insertChannelMonitorRun({
        taskId: task.id,
        botId: bot.id,
        triggerSource: opts.triggerSource,
        triggerDetail: opts.triggerDetail,
        status: "skipped",
        durationMs: Date.now() - started,
        errorMessage: errMsg,
      });
      this.repo.updateChannelMonitorTaskRuntime(task.id, {
        lastError: opts.triggerSource === "schedule" ? errMsg : null,
      });
      return { run, deliveryResults: [] };
    }

    let snapshot: ChannelMonitoringSnapshot;
    try {
      snapshot = await this.fetchSnapshot(task.monitor_page_url, {
        siteTitleOverride: task.site_title || undefined,
        forceRefresh: true,
      });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : "抓取渠道监控数据失败";
      const run = this.repo.insertChannelMonitorRun({
        taskId: task.id,
        botId: bot.id,
        triggerSource: opts.triggerSource,
        triggerDetail: opts.triggerDetail,
        status: "error",
        durationMs: Date.now() - started,
        errorMessage: errMsg,
      });
      this.repo.updateChannelMonitorTaskRuntime(task.id, {
        lastStatus: "error",
        lastError: errMsg,
      });
      return { run, deliveryResults: [] };
    }

    const summary = snapshotToSummary(snapshot);

    if (
      opts.respectOnlyOnAlert &&
      task.schedule_only_on_alert === 1 &&
      snapshot.stats.down === 0 &&
      snapshot.stats.degraded === 0
    ) {
      const run = this.repo.insertChannelMonitorRun({
        taskId: task.id,
        botId: bot.id,
        triggerSource: opts.triggerSource,
        triggerDetail: `${opts.triggerDetail}（全部渠道正常，已按仅异常告警跳过）`,
        status: "skipped",
        monitorTotal: snapshot.stats.total,
        monitorUp: snapshot.stats.up,
        monitorDegraded: snapshot.stats.degraded,
        monitorDown: snapshot.stats.down,
        durationMs: Date.now() - started,
      });
      this.repo.updateChannelMonitorTaskRuntime(task.id, {
        lastFetchedAt: snapshot.fetchedAt,
        lastStatus: "ok",
        lastError: null,
        lastSummary: summary,
      });
      return { run, snapshot, deliveryResults: [] };
    }

    const rendered = renderChannelMonitoringImage(snapshot, {
      theme: task.image_theme,
      columns: task.columns,
      onlyAbnormal: task.only_abnormal === 1,
      timeZone: task.schedule_timezone || "Asia/Shanghai",
    });

    const caption =
      task.include_text_summary === 1
        ? buildChannelMonitoringCaption(snapshot, {
            timeZone: task.schedule_timezone || "Asia/Shanghai",
            onlyAbnormal: task.only_abnormal === 1,
          })
        : "";

    const fallbackImageUrl = this.registerEphemeralImage(bot, rendered.pngBuffer);
    const deliveryResults: ChannelMonitorDeliveryResult[] = [];

    for (const target of targets) {
      try {
        const res = await this.qqClient.sendTargetImage(
          bot,
          { targetType: target.targetType, targetId: target.targetId },
          rendered.pngBuffer,
          {
            caption,
            fileName: `channel-monitor-${task.id}.png`,
            fallbackImageUrl,
          },
        );
        deliveryResults.push({
          targetType: target.targetType,
          targetId: target.targetId,
          label: target.label || undefined,
          ok: true,
          messageId: res.data.id,
          traceId: res.traceId,
        });
      } catch (err) {
        deliveryResults.push({
          targetType: target.targetType,
          targetId: target.targetId,
          label: target.label || undefined,
          ok: false,
          error: err instanceof Error ? err.message : "发送至 QQ 失败",
        });
      }
    }

    const okCount = deliveryResults.filter((r) => r.ok).length;
    const status =
      okCount === deliveryResults.length
        ? "success"
        : okCount > 0
          ? "partial"
          : "error";
    const firstErr = deliveryResults.find((r) => !r.ok)?.error ?? null;

    const run = this.repo.insertChannelMonitorRun({
      taskId: task.id,
      botId: bot.id,
      triggerSource: opts.triggerSource,
      triggerDetail: opts.triggerDetail,
      targetType: targets.length === 1 ? targets[0]!.targetType : "multi",
      targetId: targets.length === 1 ? targets[0]!.targetId : `${targets.length} targets`,
      status,
      monitorTotal: snapshot.stats.total,
      monitorUp: snapshot.stats.up,
      monitorDegraded: snapshot.stats.degraded,
      monitorDown: snapshot.stats.down,
      imageWidth: rendered.width,
      imageHeight: rendered.height,
      imageBytes: rendered.pngBuffer.length,
      durationMs: Date.now() - started,
      errorMessage: firstErr,
      deliveryResults,
    });

    this.repo.updateChannelMonitorTaskRuntime(task.id, {
      lastFetchedAt: snapshot.fetchedAt,
      lastSentAt: okCount > 0 ? new Date().toISOString() : undefined,
      lastStatus: okCount > 0 ? "ok" : "error",
      lastError: firstErr,
      lastSummary: summary,
    });

    return { run, snapshot, deliveryResults };
  }

  async executeManualPush(
    taskId: string,
    opts: { targetId?: string; targetType?: "group" | "c2c" | "channel" } = {},
  ) {
    const task = this.repo.findChannelMonitorTaskRowById(taskId);
    if (!task) {
      throw new Error("未找到指定的渠道监控任务");
    }

    let targetsOverride: ChannelMonitorTarget[] | undefined;
    if (opts.targetId) {
      const configured = this.parseTaskTargets(task);
      const existing = configured.find(
        (t) =>
          t.targetId === opts.targetId &&
          (!opts.targetType || t.targetType === opts.targetType),
      );
      if (existing) {
        targetsOverride = [{ ...existing, enabled: true }];
      } else if (opts.targetType) {
        targetsOverride = [
          {
            id: "adhoc",
            targetType: opts.targetType,
            targetId: opts.targetId,
            label: "单次测试推送",
            enabled: true,
          },
        ];
      }
    }

    return this.dispatchTaskToTargets(task, {
      triggerSource: "manual",
      triggerDetail: opts.targetId
        ? `管理员手动推送至指定目标 (${opts.targetId})`
        : "管理员手动触发全目标推送",
      targetsOverride,
      respectOnlyOnAlert: false,
    });
  }

  async tickScheduler(): Promise<number> {
    const now = new Date();
    const dueTasks = this.repo.listDueScheduledChannelMonitorTasks(now.toISOString());
    let executed = 0;

    for (const task of dueTasks) {
      if (this.runningScheduledTasks.has(task.id)) continue;
      this.runningScheduledTasks.add(task.id);
      executed += 1;

      try {
        // Compute and advance next_run_at first so a slow execution cannot double-fire
        let nextRunAt: string | null = null;
        try {
          nextRunAt = validateAndComputeNextRunAt(
            {
              scheduleEnabled: task.schedule_enabled === 1,
              scheduleType: task.schedule_type,
              scheduleIntervalMinutes: task.schedule_interval_minutes,
              scheduleCron: task.schedule_cron,
              scheduleTimezone: task.schedule_timezone,
            },
            now,
          );
        } catch {
          nextRunAt = new Date(now.getTime() + 60 * 60_000).toISOString();
        }
        this.repo.updateChannelMonitorTaskRuntime(task.id, { nextRunAt });

        const scheduleLabel =
          task.schedule_type === "cron"
            ? `Cron (${task.schedule_cron} · ${task.schedule_timezone})`
            : `每 ${task.schedule_interval_minutes} 分钟`;

        await this.dispatchTaskToTargets(task, {
          triggerSource: "schedule",
          triggerDetail: `定时推送：${scheduleLabel}`,
          respectOnlyOnAlert: true,
        });
      } finally {
        this.runningScheduledTasks.delete(task.id);
      }
    }

    return executed;
  }

  /**
   * Handles incoming QQ messages (Webhook or WebSocket) and checks whether any
   * enabled Channel Monitor task matches the configured trigger keywords.
   * Non-matching messages are ignored silently with zero outgoing QQ API calls.
   */
  async handleIncomingQQEvent(
    bot: QQBotRow,
    payload: QQDispatchPayload,
  ): Promise<ChannelMonitorEventDispatchResult> {
    const emptyResult: ChannelMonitorEventDispatchResult = {
      matched: false,
      replied: false,
      skippedByCooldown: false,
      matchedKeywords: [],
    };
    if (bot.enabled !== 1) return emptyResult;
    const ctx = extractIncomingTargetContext(payload);
    if (!ctx) return emptyResult;

    const tasks = this.repo.listChannelMonitorTasksByBot(bot.id);
    let anyMatched = false;
    let repliedCount = 0;
    let skippedByCooldownCount = 0;
    const matchedKeywords: string[] = [];

    for (const task of tasks) {
      if (task.enabled !== 1 || task.keyword_trigger_enabled !== 1) continue;

      const match = matchMonitorKeywords(
        ctx.content,
        task.trigger_keywords,
        task.keyword_match_mode,
      );
      if (!match.matched || !match.matchedKeyword) continue;

      // Check target scope restriction if configured
      if (task.keyword_scope === "targets_only") {
        const targets = this.parseTaskTargets(task);
        const allowed = targets.some(
          (t) => t.enabled && t.targetType === ctx.targetType && t.targetId === ctx.targetId,
        );
        if (!allowed) continue;
      }

      anyMatched = true;
      if (!matchedKeywords.includes(match.matchedKeyword)) {
        matchedKeywords.push(match.matchedKeyword);
      }

      // Enforce per-(task, target) cooldown
      const cooldownSec = Math.max(0, Number(task.keyword_cooldown_seconds ?? 0));
      const cooldownKey = `${task.id}:${ctx.targetType}:${ctx.targetId}`;
      const nowMs = Date.now();
      const lastTriggeredAt = this.keywordCooldowns.get(cooldownKey) ?? 0;
      if (cooldownSec > 0 && nowMs - lastTriggeredAt < cooldownSec * 1000) {
        skippedByCooldownCount += 1;
        const remaining = Math.ceil((cooldownSec * 1000 - (nowMs - lastTriggeredAt)) / 1000);
        this.repo.insertChannelMonitorRun({
          taskId: task.id,
          botId: bot.id,
          triggerSource: "keyword",
          triggerDetail: `关键词「${match.matchedKeyword}」触发冷却中（剩余 ${remaining}s）`,
          targetType: ctx.targetType,
          targetId: ctx.targetId,
          status: "skipped",
          durationMs: 0,
        });
        continue;
      }
      this.keywordCooldowns.set(cooldownKey, nowMs);

      const started = Date.now();
      try {
        const snapshot = await this.fetchSnapshot(task.monitor_page_url, {
          siteTitleOverride: task.site_title || undefined,
          forceRefresh: false,
        });
        const rendered = renderChannelMonitoringImage(snapshot, {
          theme: task.image_theme,
          columns: task.columns,
          onlyAbnormal: task.only_abnormal === 1,
          timeZone: task.schedule_timezone || "Asia/Shanghai",
        });
        const caption =
          task.include_text_summary === 1
            ? buildChannelMonitoringCaption(snapshot, {
                timeZone: task.schedule_timezone || "Asia/Shanghai",
                onlyAbnormal: task.only_abnormal === 1,
              })
            : "";

        const fallbackImageUrl = this.registerEphemeralImage(bot, rendered.pngBuffer);
        const sendRes = await this.qqClient.sendTargetImage(
          bot,
          { targetType: ctx.targetType, targetId: ctx.targetId },
          rendered.pngBuffer,
          {
            caption,
            fileName: `channel-monitor-${task.id}.png`,
            msgId: ctx.msgId,
            msgSeq: 1,
            fallbackImageUrl,
          },
        );

        const delivery: ChannelMonitorDeliveryResult = {
          targetType: ctx.targetType,
          targetId: ctx.targetId,
          ok: true,
          messageId: sendRes.data.id,
          traceId: sendRes.traceId,
        };

        this.repo.insertChannelMonitorRun({
          taskId: task.id,
          botId: bot.id,
          triggerSource: "keyword",
          triggerDetail: `关键词「${match.matchedKeyword}」触发回复`,
          targetType: ctx.targetType,
          targetId: ctx.targetId,
          status: "success",
          monitorTotal: snapshot.stats.total,
          monitorUp: snapshot.stats.up,
          monitorDegraded: snapshot.stats.degraded,
          monitorDown: snapshot.stats.down,
          imageWidth: rendered.width,
          imageHeight: rendered.height,
          imageBytes: rendered.pngBuffer.length,
          durationMs: Date.now() - started,
          deliveryResults: [delivery],
        });

        repliedCount += 1;

        this.repo.updateChannelMonitorTaskRuntime(task.id, {
          lastFetchedAt: snapshot.fetchedAt,
          lastSentAt: new Date().toISOString(),
          lastStatus: "ok",
          lastError: null,
          lastSummary: snapshotToSummary(snapshot),
        });
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : "关键词触发渠道监控发送失败";
        this.repo.insertChannelMonitorRun({
          taskId: task.id,
          botId: bot.id,
          triggerSource: "keyword",
          triggerDetail: `关键词「${match.matchedKeyword}」触发失败`,
          targetType: ctx.targetType,
          targetId: ctx.targetId,
          status: "error",
          durationMs: Date.now() - started,
          errorMessage: errMsg,
          deliveryResults: [
            {
              targetType: ctx.targetType,
              targetId: ctx.targetId,
              ok: false,
              error: errMsg,
            },
          ],
        });
        this.repo.updateChannelMonitorTaskRuntime(task.id, {
          lastStatus: "error",
          lastError: errMsg,
        });
        this.repo.updateBotRuntime(bot.id, {
          lastError: `渠道监控回复失败: ${errMsg}`,
        });
      }
    }

    return {
      matched: anyMatched,
      replied: repliedCount > 0,
      skippedByCooldown: anyMatched && repliedCount === 0 && skippedByCooldownCount > 0,
      matchedKeywords,
    };
  }
}
