import type { FetchLike } from "../qq/client.js";

export type ChannelMonitorHealthStatus = "up" | "degraded" | "down" | "unknown";

export interface ChannelMonitorBeat {
  ts: number;
  status: number; // 1 = Normal, 2 = Slow, 3 = Failed, 0 = Unknown
  ttft_ms: number;
  request_total?: number;
  request_up?: number;
  request_slow?: number;
  request_down?: number;
  ttft_sum_ms?: number;
  ttft_count?: number;
}

export interface ChannelMonitorItem {
  id: string;
  name: string;
  model: string;
  icon: string;
  status: ChannelMonitorHealthStatus;
  avg_ttft_ms: number;
  ping_ms: number;
  uptime: number | null;
  beats: ChannelMonitorBeat[];
}

export interface ChannelMonitoringStats {
  total: number;
  up: number;
  degraded: number;
  down: number;
  unknown: number;
  avgUptime: number | null;
  avgTtftMs: number | null;
  avgPingMs: number | null;
}

export interface ChannelMonitoringSnapshot {
  pageUrl: string;
  apiUrl: string;
  siteName: string;
  newApiVersion?: string;
  enabled: boolean;
  sampleWindowSeconds: number;
  beatLimit: number;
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
    const ttft = Number(b.ttft_ms ?? 0);
    result.push({
      ts: Number.isFinite(ts) ? ts : 0,
      status: Number.isFinite(status) ? status : 0,
      ttft_ms: Number.isFinite(ttft) ? ttft : 0,
      request_total: typeof b.request_total === "number" ? b.request_total : undefined,
      request_up: typeof b.request_up === "number" ? b.request_up : undefined,
      request_slow: typeof b.request_slow === "number" ? b.request_slow : undefined,
      request_down: typeof b.request_down === "number" ? b.request_down : undefined,
      ttft_sum_ms: typeof b.ttft_sum_ms === "number" ? b.ttft_sum_ms : undefined,
      ttft_count: typeof b.ttft_count === "number" ? b.ttft_count : undefined,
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
    const pingNum = typeof m.ping_ms === "number" && Number.isFinite(m.ping_ms) ? m.ping_ms : 0;

    items.push({
      id: typeof m.id === "string" && m.id.trim() ? m.id.trim() : `monitor_${i + 1}`,
      name: typeof m.name === "string" && m.name.trim() ? m.name.trim() : `渠道 #${i + 1}`,
      model: typeof m.model === "string" ? m.model.trim() : "",
      icon: typeof m.icon === "string" ? m.icon.trim() : "",
      status: normalizeStatus(m.status),
      avg_ttft_ms: Math.max(0, Math.round(avgTtftNum)),
      ping_ms: Math.max(0, Math.round(pingNum)),
      uptime: uptimeNum === null ? null : Math.max(0, Math.min(100, uptimeNum)),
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
  let pingSum = 0;
  let pingCount = 0;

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
    if (item.ping_ms > 0) {
      pingSum += item.ping_ms;
      pingCount += 1;
    }
  }

  return {
    total: monitors.length,
    up,
    degraded,
    down,
    unknown,
    avgUptime: uptimeCount > 0 ? Number((uptimeSum / uptimeCount).toFixed(2)) : null,
    avgTtftMs: ttftCount > 0 ? Math.round(ttftSum / ttftCount) : null,
    avgPingMs: pingCount > 0 ? Math.round(pingSum / pingCount) : null,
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
  const sampleWindowSeconds = Number(dataObj.sample_window_seconds ?? 20);
  const beatLimit = Number(dataObj.beat_limit ?? 60);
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
    sampleWindowSeconds: Number.isFinite(sampleWindowSeconds) && sampleWindowSeconds > 0 ? sampleWindowSeconds : 20,
    beatLimit: Number.isFinite(beatLimit) && beatLimit > 0 ? beatLimit : 60,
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
  const statusParts: string[] = [`正常 ${stats.up}`];
  if (stats.degraded > 0) statusParts.push(`波动 ${stats.degraded}`);
  if (stats.down > 0) statusParts.push(`异常 ${stats.down}`);
  if (stats.unknown > 0) statusParts.push(`无数据 ${stats.unknown}`);

  const uptimeText = stats.avgUptime !== null ? `${stats.avgUptime.toFixed(2)}%` : "--";
  const timeText = formatTimeInTimezone(snapshot.fetchedAt, opts.timeZone ?? "Asia/Shanghai");
  const abnormalTag = opts.onlyAbnormal ? "（仅异常视图）" : "";

  return `【${snapshot.siteName} 渠道监控${abnormalTag}】共 ${stats.total} 个渠道（${statusParts.join(" · ")}）｜平均可用率 ${uptimeText}｜采样时间 ${timeText}`;
}
