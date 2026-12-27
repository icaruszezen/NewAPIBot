import type { FetchLike } from "../qq/client.js";

export type ChannelMonitorHealthStatus = "up" | "degraded" | "down" | "unknown";

export interface ChannelMonitorBeat {
  ts: number;
  status: number; // 1 = Normal, 2 = Degraded, 3 = Abnormal/Failed, 0 = Unknown
  success_rate: number | null;
}

export interface AlignedChannelMonitorSlot {
  index: number;
  ts: number;
  beat: ChannelMonitorBeat | null;
}

export interface ChannelMonitorItem {
  id: string;
  name: string;
  icon: string;
  vendor: string;
  status: ChannelMonitorHealthStatus;
  avg_ttft_ms: number;
  uptime: number | null;
  cache_rate: number | null;
  beats: ChannelMonitorBeat[];
}

export interface ChannelMonitoringStats {
  total: number;
  up: number;
  degraded: number;
  down: number;
  unknown: number;
  anomalies: number;
  avgUptime: number | null;
  avgTtftMs: number | null;
  avgCacheRate: number | null;
  cacheRateSampleCount: number;
}

export interface ChannelMonitoringSnapshot {
  pageUrl: string;
  apiUrl: string;
  siteName: string;
  newApiVersion?: string;
  enabled: boolean;
  showCacheRate: boolean;
  sampleWindowSeconds: number;
  beatLimit: number;
  windowStartTs: number | null;
  fetchedAt: string;
  monitors: ChannelMonitorItem[];
  stats: ChannelMonitoringStats;
}

export interface ResolvedChannelMonitoringEndpoints {
  normalizedPageUrl: string;
  statusApiUrl: string;
  siteStatusApiUrl: string;
  hostname: string;
  displayPath: string;
}

export class ChannelMonitoringFetchError extends Error {
  public readonly statusCode: number;
  public readonly retryAfterSeconds?: number;

  constructor(message: string, opts: { statusCode: number; retryAfterSeconds?: number }) {
    super(message);
    this.name = "ChannelMonitoringFetchError";
    this.statusCode = opts.statusCode;
    this.retryAfterSeconds = opts.retryAfterSeconds;
  }
}

/**
 * Resolves any user-provided New API channel monitoring URL (such as
 * `https://esa.ezaigc.cn/channel-monitoring`, `https://esa.ezaigc.cn/`,
 * `https://example.com/subpath/channel-monitoring`, or directly
 * `https://esa.ezaigc.cn/api/channel-monitoring/status`) into canonical
 * page and API endpoint URLs.
 */
export function resolveChannelMonitoringEndpoints(
  rawUrl: string,
): ResolvedChannelMonitoringEndpoints {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error("请填写 NewAPI 渠道监控页面地址");
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("渠道监控页面地址格式不正确，请以 https:// 或 http:// 开头");
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("渠道监控页面地址仅支持 http:// 或 https:// 协议");
  }

  const cleanPath = parsed.pathname.replace(/\/+$/, "");
  let basePath = "";

  if (cleanPath.endsWith("/api/channel-monitoring/status")) {
    basePath = cleanPath.slice(0, -"/api/channel-monitoring/status".length);
  } else if (cleanPath.endsWith("/channel-monitoring")) {
    basePath = cleanPath.slice(0, -"/channel-monitoring".length);
  } else if (cleanPath === "" || cleanPath === "/") {
    basePath = "";
  } else {
    basePath = cleanPath;
  }

  const originWithBase = `${parsed.origin}${basePath}`;
  const normalizedPageUrl = `${originWithBase}/channel-monitoring`;
  const statusApiUrl = `${originWithBase}/api/channel-monitoring/status`;
  const siteStatusApiUrl = `${originWithBase}/api/status`;
  const displayPath = `${parsed.host}${basePath}/channel-monitoring`;

  return {
    normalizedPageUrl,
    statusApiUrl,
    siteStatusApiUrl,
    hostname: parsed.host,
    displayPath,
  };
}

/**
 * Normalizes a NewAPI channel `icon` identifier (e.g. `Claude.Color`, `Zhipu.Color`,
 * `Minimax.Color`, `XAI`, `OpenAI`) into a clean display vendor label matching the
 * upstream channel-monitoring page.
 */
export function resolveVendorLabel(icon: string): string {
  const base = icon.trim().split(".")[0] ?? "";
  const lower = base.toLowerCase();
  if (!lower) return "其他";
  if (lower.includes("openai")) return "OpenAI";
  if (lower.includes("claude") || lower.includes("anthropic")) return "Claude";
  if (lower.includes("deepseek")) return "DeepSeek";
  if (lower === "xai" || lower.includes("grok")) return "xAI";
  if (lower.includes("zhipu") || lower.includes("glm")) return "Zhipu GLM";
  if (lower.includes("gemini") || lower.includes("google") || lower.includes("vertex")) {
    return "Gemini";
  }
  if (lower.includes("minimax")) return "MiniMax";
  if (lower.includes("qwen") || lower.includes("alibaba") || lower.includes("tongyi")) {
    return "Qwen";
  }
  if (lower.includes("moonshot") || lower.includes("kimi")) return "Moonshot";
  if (lower.includes("doubao") || lower.includes("bytedance") || lower.includes("volc")) {
    return "豆包";
  }
  if (lower.includes("mistral")) return "Mistral";
  if (lower.includes("meta") || lower.includes("llama")) return "Meta";
  if (lower.includes("cohere")) return "Cohere";
  if (lower.includes("perplexity")) return "Perplexity";
  if (lower.includes("openrouter")) return "OpenRouter";
  if (lower.includes("silicon")) return "SiliconFlow";
  if (lower.includes("hunyuan") || lower.includes("tencent")) return "混元";
  if (lower.includes("stepfun")) return "阶跃星辰";
  return base;
}

export function formatSampleIntervalLabel(sampleWindowSeconds: number): string {
  const sec = Math.max(1, Math.round(sampleWindowSeconds));
  if (sec >= 3600 && sec % 3600 === 0) {
    return `每 ${sec / 3600} 小时`;
  }
  if (sec >= 60 && sec % 60 === 0) {
    return `每 ${sec / 60} 分钟`;
  }
  return `每 ${sec} 秒`;
}

export function formatWindowSpanLabel(sampleWindowSeconds: number, beatLimit: number): string {
  const totalSec = Math.max(1, Math.round(sampleWindowSeconds * beatLimit));
  if (totalSec >= 86_400 && totalSec % 86_400 === 0) {
    return `${totalSec / 86_400}天`;
  }
  if (totalSec >= 3600) {
    const hours = totalSec / 3600;
    return Number.isInteger(hours) ? `${hours}小时` : `${hours.toFixed(1)}小时`;
  }
  if (totalSec >= 60) {
    return `${Math.round(totalSec / 60)}分钟`;
  }
  return `${totalSec}秒`;
}

/**
 * Aligns sparse channel monitoring beats onto an exact chronological grid of `beatLimit`
 * slots starting at `windowStartTs` with spacing `sampleWindowSeconds`.
 * Missing buckets (no traffic during that interval) remain `beat: null` at their true timestamp.
 */
export function alignMonitorBeats(
  beats: ChannelMonitorBeat[],
  opts: {
    windowStartTs: number | null;
    sampleWindowSeconds: number;
    beatLimit: number;
  },
): AlignedChannelMonitorSlot[] {
  const slotCount = Math.max(1, Math.min(96, Math.round(opts.beatLimit || 48)));
  const step = Math.max(1, Math.round(opts.sampleWindowSeconds || 300));

  let startTs: number | null =
    opts.windowStartTs !== null && Number.isFinite(opts.windowStartTs) && opts.windowStartTs > 0
      ? Math.floor(opts.windowStartTs)
      : null;

  if (startTs === null) {
    let maxTs = 0;
    for (const b of beats) {
      if (Number.isFinite(b.ts) && b.ts > maxTs) {
        maxTs = b.ts;
      }
    }
    if (maxTs > 0) {
      startTs = Math.floor(maxTs) - (slotCount - 1) * step;
    }
  }

  const baseTs = startTs ?? Math.floor(Date.now() / 1000) - (slotCount - 1) * step;
  const slots: AlignedChannelMonitorSlot[] = Array.from({ length: slotCount }, (_, idx) => ({
    index: idx,
    ts: baseTs + idx * step,
    beat: null,
  }));

  if (startTs !== null) {
    for (const beat of beats) {
      if (!Number.isFinite(beat.ts) || beat.ts <= 0) continue;
      const idx = Math.round((beat.ts - startTs) / step);
      if (idx >= 0 && idx < slotCount) {
        slots[idx]!.beat = beat;
      }
    }
  } else {
    const recent = beats.slice(-slotCount);
    const offset = Math.max(0, slotCount - recent.length);
    for (let i = 0; i < recent.length; i += 1) {
      slots[offset + i]!.beat = recent[i]!;
    }
  }

  return slots;
}

function normalizeStatus(value: unknown): ChannelMonitorHealthStatus {
  if (value === "up" || value === "degraded" || value === "down" || value === "unknown") {
    return value;
  }
  return "unknown";
}

function normalizeBeats(rawBeats: unknown): ChannelMonitorBeat[] {
  if (!Array.isArray(rawBeats)) return [];
  const result: ChannelMonitorBeat[] = [];
  for (const item of rawBeats) {
    if (!item || typeof item !== "object") continue;
    const b = item as Record<string, unknown>;
    const ts = Number(b.ts ?? 0);
    const status = Number(b.status ?? 0);
    const rawRate =
      typeof b.success_rate === "number" && Number.isFinite(b.success_rate)
        ? Math.max(0, Math.min(100, b.success_rate))
        : null;
    result.push({
      ts: Number.isFinite(ts) ? ts : 0,
      status: Number.isFinite(status) ? status : 0,
      success_rate: rawRate,
    });
  }
  return result;
}

function normalizeMonitors(rawMonitors: unknown): ChannelMonitorItem[] {
  if (!Array.isArray(rawMonitors)) return [];
  const items: ChannelMonitorItem[] = [];
  for (let i = 0; i < rawMonitors.length; i += 1) {
    const raw = rawMonitors[i];
    if (!raw || typeof raw !== "object") continue;
    const m = raw as Record<string, unknown>;
    const uptimeNum = typeof m.uptime === "number" && Number.isFinite(m.uptime) ? m.uptime : null;
    const avgTtftNum =
      typeof m.avg_ttft_ms === "number" && Number.isFinite(m.avg_ttft_ms) ? m.avg_ttft_ms : 0;
    const cacheRateNum =
      typeof m.cache_rate === "number" && Number.isFinite(m.cache_rate)
        ? Math.max(0, Math.min(100, m.cache_rate))
        : null;
    const icon = typeof m.icon === "string" ? m.icon.trim() : "";

    items.push({
      id: typeof m.id === "string" && m.id.trim() ? m.id.trim() : `monitor_${i + 1}`,
      name: typeof m.name === "string" && m.name.trim() ? m.name.trim() : `渠道 #${i + 1}`,
      icon,
      vendor: resolveVendorLabel(icon),
      status: normalizeStatus(m.status),
      avg_ttft_ms: Math.max(0, Math.round(avgTtftNum)),
      uptime: uptimeNum === null ? null : Math.max(0, Math.min(100, uptimeNum)),
      cache_rate: cacheRateNum,
      beats: normalizeBeats(m.beats),
    });
  }
  return items;
}

export function computeChannelMonitoringStats(
  monitors: ChannelMonitorItem[],
): ChannelMonitoringStats {
  let up = 0;
  let degraded = 0;
  let down = 0;
  let unknown = 0;
  let uptimeSum = 0;
  let uptimeCount = 0;
  let ttftSum = 0;
  let ttftCount = 0;
  let cacheRateSum = 0;
  let cacheRateSampleCount = 0;

  for (const item of monitors) {
    if (item.status === "up") up += 1;
    else if (item.status === "degraded") degraded += 1;
    else if (item.status === "down") down += 1;
    else unknown += 1;

    if (item.uptime !== null && Number.isFinite(item.uptime)) {
      uptimeSum += item.uptime;
      uptimeCount += 1;
    }
    if (item.avg_ttft_ms > 0) {
      ttftSum += item.avg_ttft_ms;
      ttftCount += 1;
    }
    // Only include channels with cache_rate > 0 so providers without prompt caching (0.0%) or null do not drag down the average
    if (item.cache_rate !== null && Number.isFinite(item.cache_rate) && item.cache_rate > 0) {
      cacheRateSum += item.cache_rate;
      cacheRateSampleCount += 1;
    }
  }

  return {
    total: monitors.length,
    up,
    degraded,
    down,
    unknown,
    anomalies: degraded + down,
    avgUptime: uptimeCount > 0 ? Number((uptimeSum / uptimeCount).toFixed(2)) : null,
    avgTtftMs: ttftCount > 0 ? Math.round(ttftSum / ttftCount) : null,
    avgCacheRate:
      cacheRateSampleCount > 0 ? Number((cacheRateSum / cacheRateSampleCount).toFixed(2)) : null,
    cacheRateSampleCount,
  };
}

export async function fetchChannelMonitoringSnapshot(
  monitorPageUrl: string,
  opts: {
    fetchImpl?: FetchLike;
    siteTitleOverride?: string;
    timeoutMs?: number;
  } = {},
): Promise<ChannelMonitoringSnapshot> {
  const fetchImpl = opts.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const timeoutMs = opts.timeoutMs ?? 15_000;
  const resolved = resolveChannelMonitoringEndpoints(monitorPageUrl);

  const headers = {
    Accept: "application/json",
    "User-Agent": "NewAPIBot/1.0 (+channel-monitoring)",
  };

  // Best-effort site metadata fetch in parallel (never fails the monitor fetch)
  const siteMetaPromise = (async (): Promise<{ systemName?: string; version?: string }> => {
    try {
      const res = await fetchImpl(resolved.siteStatusApiUrl, {
        method: "GET",
        headers,
        signal: AbortSignal.timeout(Math.min(timeoutMs, 6_000)),
      });
      if (!res.ok) return {};
      const body = (await res.json()) as { data?: Record<string, unknown> };
      const data = body?.data;
      if (!data || typeof data !== "object") return {};
      return {
        systemName: typeof data.system_name === "string" ? data.system_name.trim() : undefined,
        version: typeof data.version === "string" ? data.version.trim() : undefined,
      };
    } catch {
      return {};
    }
  })();

  let statusRes: Response | null = null;
  let lastNetworkErr: unknown = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      statusRes = await fetchImpl(resolved.statusApiUrl, {
        method: "GET",
        headers,
        signal: AbortSignal.timeout(timeoutMs),
      });
      lastNetworkErr = null;
      break;
    } catch (err) {
      lastNetworkErr = err;
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 600));
      }
    }
  }

  if (!statusRes) {
    const msg = lastNetworkErr instanceof Error ? lastNetworkErr.message : "网络请求超时或失败";
    throw new ChannelMonitoringFetchError(
      `无法连接渠道监控接口 (${resolved.statusApiUrl}): ${msg}`,
      { statusCode: 0 },
    );
  }

  if (statusRes.status === 429) {
    const retryHeader = statusRes.headers.get("retry-after");
    const retrySec = retryHeader && Number.isFinite(Number(retryHeader)) ? Number(retryHeader) : 60;
    throw new ChannelMonitoringFetchError(
      `上游渠道监控接口触发限流 (HTTP 429)，请在 ${retrySec} 秒后重试`,
      { statusCode: 429, retryAfterSeconds: retrySec },
    );
  }

  const rawText = await statusRes.text();
  let json: Record<string, unknown>;
  try {
    json = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
  } catch {
    throw new ChannelMonitoringFetchError(
      `渠道监控接口未返回有效 JSON (HTTP ${statusRes.status})，请确认该地址为 New API 渠道监控页面`,
      { statusCode: statusRes.status },
    );
  }

  if (!statusRes.ok) {
    const msg =
      typeof json.message === "string" && json.message
        ? json.message
        : `渠道监控接口请求失败 (HTTP ${statusRes.status})`;
    throw new ChannelMonitoringFetchError(msg, { statusCode: statusRes.status });
  }

  if (json.success === false) {
    const msg =
      typeof json.message === "string" && json.message
        ? json.message
        : "上游 New API 返回渠道监控查询失败";
    throw new ChannelMonitoringFetchError(msg, { statusCode: statusRes.status });
  }

  const dataObj = (
    json.data && typeof json.data === "object" ? json.data : json
  ) as Record<string, unknown>;
  const enabled = dataObj.enabled !== false;
  const showCacheRate = dataObj.show_cache_rate === true;
  const sampleWindowSeconds = Number(dataObj.sample_window_seconds ?? 300);
  const beatLimit = Number(dataObj.beat_limit ?? 48);
  const rawWindowStart =
    typeof dataObj.window_start_ts === "number" &&
    Number.isFinite(dataObj.window_start_ts) &&
    dataObj.window_start_ts > 0
      ? Math.floor(dataObj.window_start_ts)
      : null;

  const monitors = normalizeMonitors(dataObj.monitors);
  const stats = computeChannelMonitoringStats(monitors);
  const siteMeta = await siteMetaPromise;
  const versionFromHeader = statusRes.headers.get("x-new-api-version") ?? undefined;

  const siteName =
    opts.siteTitleOverride?.trim() || siteMeta.systemName || resolved.hostname || "New API";

  return {
    pageUrl: resolved.normalizedPageUrl,
    apiUrl: resolved.statusApiUrl,
    siteName,
    newApiVersion: siteMeta.version || versionFromHeader,
    enabled,
    showCacheRate,
    sampleWindowSeconds:
      Number.isFinite(sampleWindowSeconds) && sampleWindowSeconds > 0 ? sampleWindowSeconds : 300,
    beatLimit: Number.isFinite(beatLimit) && beatLimit > 0 ? beatLimit : 48,
    windowStartTs: rawWindowStart,
    fetchedAt: new Date().toISOString(),
    monitors,
    stats,
  };
}

export function formatTimeInTimezone(iso: string, timeZone = "Asia/Shanghai"): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat("zh-CN", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat("zh-CN", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(date);
  }
}

export function buildChannelMonitoringCaption(
  snapshot: ChannelMonitoringSnapshot,
  opts: { timeZone?: string; onlyAbnormal?: boolean } = {},
): string {
  const { stats } = snapshot;
  const issueParts: string[] = [];
  if (stats.down > 0) issueParts.push(`异常 ${stats.down}`);
  if (stats.degraded > 0) issueParts.push(`波动 ${stats.degraded}`);
  if (stats.unknown > 0) issueParts.push(`无数据 ${stats.unknown}`);
  const issueText = issueParts.length > 0 ? issueParts.join(" · ") : "异常 0";

  const uptimeText = stats.avgUptime !== null ? `${stats.avgUptime.toFixed(2)}%` : "--";
  const ttftText = stats.avgTtftMs !== null ? `${stats.avgTtftMs}ms` : "--";
  const timeText = formatTimeInTimezone(snapshot.fetchedAt, opts.timeZone ?? "Asia/Shanghai");
  const abnormalTag = opts.onlyAbnormal ? "（仅异常视图）" : "";

  const segments = [
    `【${snapshot.siteName} 渠道监控${abnormalTag}】在线 ${stats.up}/${stats.total}（${issueText}）`,
    `平均可用率 ${uptimeText}`,
    `首字延迟 ${ttftText}`,
  ];

  if (snapshot.showCacheRate && stats.avgCacheRate !== null) {
    segments.push(`缓存率 ${stats.avgCacheRate.toFixed(1)}%`);
  }

  segments.push(`采样时间 ${timeText}`);
  return segments.join("｜");
}

