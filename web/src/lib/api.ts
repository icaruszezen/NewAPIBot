export interface AdminUser {
  id: number;
  username: string;
  displayName: string;
  role: "admin";
  lastLoginAt: string | null;
  lastLoginIp: string | null;
  createdAt: string;
}

export interface AuthStatusResponse {
  initialized: boolean;
  authenticated: boolean;
  admin: AdminUser | null;
  registrationEnabled: boolean;
}

export interface AdminSession {
  id: string;
  ipAddress: string | null;
  userAgent: string | null;
  rememberMe: boolean;
  expiresAt: string;
  lastActiveAt: string;
  createdAt: string;
  isCurrent: boolean;
}

export type QQBotEnvironment = "production" | "sandbox";
export type QQBotConnectionMode = "webhook" | "websocket";
export type QQBotConnectionStatus =
  | "disconnected"
  | "connecting"
  | "connected"
  | "webhook_ready"
  | "error";

export interface QQBotView {
  id: string;
  name: string;
  description: string;
  appId: string;
  clientSecretMasked: string;
  ed25519PublicKeyHex: string;
  environment: QQBotEnvironment;
  apiBaseUrl: string;
  connectionMode: QQBotConnectionMode;
  enabled: boolean;
  intents: number;
  shardIndex: number;
  shardCount: number;
  publicBaseUrl: string;
  webhookPath: string;
  autoReplyEnabled: boolean;
  autoReplyKeyword: string;
  autoReplyText: string;
  hasCachedToken: boolean;
  tokenExpiresAt: string | null;
  tokenLastRefreshedAt: string | null;
  botUin: string | null;
  botUsername: string | null;
  botAvatar: string | null;
  connectionStatus: QQBotConnectionStatus;
  lastError: string | null;
  lastTraceId: string | null;
  webhookVerifiedAt: string | null;
  lastEventAt: string | null;
  wsSessionId: string | null;
  wsLastSeq: number | null;
  wsLatencyMs: number | null;
  eventCount24h: number;
  createdAt: string;
  updatedAt: string;
}

export interface QQIntentDefinition {
  key: string;
  name: string;
  bit: number;
  value: number;
  category: "group_c2c" | "guild_public" | "guild_private" | "interaction";
  requiresApproval: boolean;
  description: string;
  events: string[];
}

export interface QQDiagnosticStep {
  step: "access_token" | "bot_profile" | "gateway_bot";
  label: string;
  ok: boolean;
  latencyMs: number;
  message: string;
  errCode?: number;
  traceId?: string;
  data?: Record<string, unknown>;
}

export interface QQConnectivityReport {
  ok: boolean;
  testedAt: string;
  environment: string;
  apiBaseUrl: string;
  tokenEndpoint: string;
  steps: QQDiagnosticStep[];
}

export interface QQEventLog {
  id: number;
  bot_id: string;
  bot_name?: string;
  bot_app_id?: string;
  source: "webhook" | "websocket" | "diagnostic";
  op_code: number;
  event_type: string;
  event_id: string | null;
  signature_valid: number | null;
  status: "ok" | "rejected" | "error";
  summary: string;
  headers_json: string | null;
  payload_json: string;
  response_json: string | null;
  created_at: string;
}

export interface AuditLog {
  id: number;
  admin_id: number | null;
  username: string;
  action: string;
  target_type: string | null;
  target_id: string | null;
  status: "success" | "failure";
  detail: string | null;
  ip_address: string | null;
  created_at: string;
}

export interface PlatformSettings {
  publicBaseUrl: string;
  tokenEndpoint: string;
  productionApiBase: string;
  sandboxApiBase: string;
  eventRetentionDays: number;
  sessionHours: number;
}

export type ChannelMonitorImageTheme = "light" | "dark";
export type ChannelMonitorKeywordMatchMode = "contains" | "exact" | "prefix";
export type ChannelMonitorKeywordScope = "all" | "targets_only";
export type ChannelMonitorScheduleType = "interval" | "cron";
export type ChannelMonitorTargetType = "group" | "c2c" | "channel";
export type ChannelMonitorTaskStatus = "idle" | "ok" | "error";
export type ChannelMonitorRunTriggerSource = "schedule" | "keyword" | "manual" | "preview";
export type ChannelMonitorRunStatus = "success" | "partial" | "error" | "skipped";

export interface ChannelMonitorTarget {
  id: string;
  targetType: ChannelMonitorTargetType;
  targetId: string;
  label: string;
  enabled: boolean;
}

export interface ChannelMonitorSummary {
  siteName: string;
  total: number;
  up: number;
  degraded: number;
  down: number;
  unknown: number;
  avgUptime: number | null;
  avgTtftMs: number | null;
  avgCacheRate: number | null;
  showCacheRate: boolean;
  fetchedAt: string;
}

export interface ChannelMonitorDeliveryResult {
  targetType: ChannelMonitorTargetType | "dms";
  targetId: string;
  label?: string;
  ok: boolean;
  messageId?: string;
  traceId?: string;
  error?: string;
}

export interface ChannelMonitorTaskView {
  id: string;
  name: string;
  description: string;
  botId: string;
  botName: string;
  botAppId: string;
  botEnabled: boolean;
  monitorPageUrl: string;
  apiEndpointUrl: string;
  enabled: boolean;
  siteTitle: string;
  imageTheme: ChannelMonitorImageTheme;
  columns: number;
  onlyAbnormal: boolean;
  includeTextSummary: boolean;
  keywordTriggerEnabled: boolean;
  triggerKeywords: string[];
  triggerKeywordsText: string;
  keywordMatchMode: ChannelMonitorKeywordMatchMode;
  keywordCooldownSeconds: number;
  keywordScope: ChannelMonitorKeywordScope;
  scheduleEnabled: boolean;
  scheduleType: ChannelMonitorScheduleType;
  scheduleIntervalMinutes: number;
  scheduleCron: string;
  scheduleTimezone: string;
  scheduleOnlyOnAlert: boolean;
  nextRunAt: string | null;
  targets: ChannelMonitorTarget[];
  lastFetchedAt: string | null;
  lastSentAt: string | null;
  lastStatus: ChannelMonitorTaskStatus;
  lastError: string | null;
  lastSummary: ChannelMonitorSummary | null;
  runCount24h: number;
  createdAt: string;
  updatedAt: string;
}

export interface ChannelMonitorRunView {
  id: number;
  taskId: string;
  botId: string;
  triggerSource: ChannelMonitorRunTriggerSource;
  triggerDetail: string;
  targetType: string | null;
  targetId: string | null;
  status: ChannelMonitorRunStatus;
  monitorTotal: number;
  monitorUp: number;
  monitorDegraded: number;
  monitorDown: number;
  imageWidth: number | null;
  imageHeight: number | null;
  imageBytes: number | null;
  durationMs: number;
  errorMessage: string | null;
  deliveryResults: ChannelMonitorDeliveryResult[];
  createdAt: string;
}

export interface ChannelMonitorBeat {
  ts: number;
  status: number;
  success_rate: number | null;
}

export interface ChannelMonitorItem {
  id: string;
  name: string;
  icon: string;
  vendor: string;
  status: "up" | "degraded" | "down" | "unknown";
  avg_ttft_ms: number;
  uptime: number | null;
  cache_rate: number | null;
  beats: ChannelMonitorBeat[];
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
  stats: {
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
  };
}

export interface RenderedImageMeta {
  dataUrl: string;
  width: number;
  height: number;
  bytes: number;
  displayedMonitors: number;
}

export interface DiscoveredQQTarget {
  targetType: ChannelMonitorTargetType;
  targetId: string;
  lastEventType: string;
  lastSeenAt: string;
  sampleSummary: string;
}

export interface OverviewResponse {
  metrics: {
    totalBots: number;
    enabledBots: number;
    healthyBots: number;
    validTokens: number;
    events24h: number;
    rejectedEvents24h: number;
    activeSessions: number;
    totalMonitors: number;
    enabledMonitors: number;
    scheduledMonitors: number;
    monitorRuns24h: number;
  };
  bots: QQBotView[];
  channelMonitors: ChannelMonitorTaskView[];
  recentEvents: QQEventLog[];
  recentAudits: AuditLog[];
  settings: PlatformSettings;
}

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
  }
}

async function requestJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    credentials: "include",
    ...init,
    headers: {
      ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(init.headers ?? {}),
    },
  });

  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = { message: text };
    }
  }

  if (!res.ok) {
    const msg =
      typeof data.message === "string" && data.message ? data.message : `请求失败 (${res.status})`;
    const code = typeof data.error === "string" ? data.error : undefined;
    throw new ApiClientError(msg, res.status, code);
  }

  return data as T;
}

export const api = {
  // Auth
  getAuthStatus: () => requestJson<AuthStatusResponse>("/api/auth/status"),
  setupAdmin: (payload: { username: string; displayName: string; password: string }) =>
    requestJson<{ admin: AdminUser }>("/api/auth/setup", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  login: (payload: { username: string; password: string; rememberMe: boolean }) =>
    requestJson<{ admin: AdminUser }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  logout: () => requestJson<{ ok: boolean }>("/api/auth/logout", { method: "POST" }),
  updateProfile: (displayName: string) =>
    requestJson<{ admin: AdminUser }>("/api/auth/profile", {
      method: "PATCH",
      body: JSON.stringify({ displayName }),
    }),
  changePassword: (payload: {
    currentPassword: string;
    newPassword: string;
    revokeOtherSessions: boolean;
  }) =>
    requestJson<{ ok: boolean; revokedOtherSessions: number }>("/api/auth/password", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listSessions: () => requestJson<{ sessions: AdminSession[] }>("/api/auth/sessions"),
  revokeSession: (sessionId: string) =>
    requestJson<{ ok: boolean }>(`/api/auth/sessions/${encodeURIComponent(sessionId)}`, {
      method: "DELETE",
    }),
  revokeOtherSessions: () =>
    requestJson<{ ok: boolean; revoked: number }>("/api/auth/sessions/revoke-others", {
      method: "POST",
    }),

  // Overview & Logs
  getOverview: () => requestJson<OverviewResponse>("/api/admin/overview"),
  listEvents: (params: {
    botId?: string;
    source?: string;
    status?: string;
    search?: string;
    limit?: number;
    offset?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params.botId) qs.set("botId", params.botId);
    if (params.source) qs.set("source", params.source);
    if (params.status) qs.set("status", params.status);
    if (params.search) qs.set("search", params.search);
    if (params.limit !== undefined) qs.set("limit", String(params.limit));
    if (params.offset !== undefined) qs.set("offset", String(params.offset));
    return requestJson<{ items: QQEventLog[]; total: number }>(`/api/admin/events?${qs.toString()}`);
  },
  clearEvents: (botId?: string) => {
    const qs = botId ? `?botId=${encodeURIComponent(botId)}` : "";
    return requestJson<{ ok: boolean; deleted: number }>(`/api/admin/events${qs}`, {
      method: "DELETE",
    });
  },
  listAudits: (limit = 50, offset = 0) =>
    requestJson<{ items: AuditLog[]; total: number }>(
      `/api/admin/audits?limit=${limit}&offset=${offset}`,
    ),

  // QQ Bots
  getBotsMeta: () =>
    requestJson<{
      intents: QQIntentDefinition[];
      defaultIntents: number;
      allowedWebhookPorts: number[];
      urls: Record<string, string>;
    }>("/api/admin/bots/meta"),
  listBots: () => requestJson<{ bots: QQBotView[] }>("/api/admin/bots"),
  getBot: (id: string) =>
    requestJson<{ bot: QQBotView; recentEvents: QQEventLog[] }>(
      `/api/admin/bots/${encodeURIComponent(id)}`,
    ),
  createBot: (payload: {
    name: string;
    description: string;
    appId: string;
    clientSecret: string;
    environment: QQBotEnvironment;
    connectionMode: QQBotConnectionMode;
    enabled: boolean;
    intents: number;
    shardIndex: number;
    shardCount: number;
    publicBaseUrl: string;
    autoReplyEnabled: boolean;
    autoReplyKeyword: string;
    autoReplyText: string;
  }) =>
    requestJson<{ bot: QQBotView }>("/api/admin/bots", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateBot: (
    id: string,
    payload: Partial<{
      name: string;
      description: string;
      appId: string;
      clientSecret: string;
      environment: QQBotEnvironment;
      connectionMode: QQBotConnectionMode;
      enabled: boolean;
      intents: number;
      shardIndex: number;
      shardCount: number;
      publicBaseUrl: string;
      autoReplyEnabled: boolean;
      autoReplyKeyword: string;
      autoReplyText: string;
    }>,
  ) =>
    requestJson<{ bot: QQBotView }>(`/api/admin/bots/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteBot: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/admin/bots/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
  testBot: (id: string) =>
    requestJson<{ report: QQConnectivityReport; bot: QQBotView }>(
      `/api/admin/bots/${encodeURIComponent(id)}/test`,
      { method: "POST" },
    ),
  refreshBotToken: (id: string) =>
    requestJson<{ ok: boolean; expiresIn: number; expiresAt: string; latencyMs: number; bot: QQBotView }>(
      `/api/admin/bots/${encodeURIComponent(id)}/refresh-token`,
      { method: "POST" },
    ),
  connectBotWs: (id: string) =>
    requestJson<{ ok: boolean; bot: QQBotView }>(
      `/api/admin/bots/${encodeURIComponent(id)}/ws/connect`,
      { method: "POST" },
    ),
  disconnectBotWs: (id: string) =>
    requestJson<{ ok: boolean; bot: QQBotView }>(
      `/api/admin/bots/${encodeURIComponent(id)}/ws/disconnect`,
      { method: "POST" },
    ),
  simulateWebhook: (
    id: string,
    payload: {
      mode: "validation" | "c2c_message" | "group_at_message" | "guild_at_message";
      sampleContent?: string;
    },
  ) =>
    requestJson<{
      ok: boolean;
      mode: string;
      eventLogId: number;
      signature?: string;
      timestamp?: string;
      requestPayload: Record<string, unknown>;
      responsePayload: Record<string, unknown>;
      bot: QQBotView;
    }>(`/api/admin/bots/${encodeURIComponent(id)}/simulate-webhook`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Channel Monitors
  listChannelMonitors: () =>
    requestJson<{ tasks: ChannelMonitorTaskView[] }>("/api/admin/channel-monitors"),
  getChannelMonitor: (id: string) =>
    requestJson<{
      task: ChannelMonitorTaskView;
      recentRuns: ChannelMonitorRunView[];
      totalRuns: number;
    }>(`/api/admin/channel-monitors/${encodeURIComponent(id)}`),
  probeChannelMonitor: (payload: {
    monitorPageUrl: string;
    siteTitle?: string;
    imageTheme?: ChannelMonitorImageTheme;
    columns?: number;
    onlyAbnormal?: boolean;
    timeZone?: string;
  }) =>
    requestJson<{
      endpoints: {
        normalizedPageUrl: string;
        statusApiUrl: string;
        siteStatusApiUrl: string;
        hostname: string;
        displayPath: string;
      };
      snapshot: ChannelMonitoringSnapshot;
      caption: string;
      image: RenderedImageMeta;
    }>("/api/admin/channel-monitors/probe", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  createChannelMonitor: (payload: {
    name: string;
    description?: string;
    botId: string;
    monitorPageUrl: string;
    enabled: boolean;
    siteTitle?: string;
    imageTheme: ChannelMonitorImageTheme;
    columns: number;
    onlyAbnormal: boolean;
    includeTextSummary: boolean;
    keywordTriggerEnabled: boolean;
    triggerKeywordsText: string;
    keywordMatchMode: ChannelMonitorKeywordMatchMode;
    keywordCooldownSeconds: number;
    keywordScope: ChannelMonitorKeywordScope;
    scheduleEnabled: boolean;
    scheduleType: ChannelMonitorScheduleType;
    scheduleIntervalMinutes: number;
    scheduleCron: string;
    scheduleTimezone: string;
    scheduleOnlyOnAlert: boolean;
    targets: Array<{
      id?: string;
      targetType: ChannelMonitorTargetType;
      targetId: string;
      label: string;
      enabled: boolean;
    }>;
  }) =>
    requestJson<{ task: ChannelMonitorTaskView }>("/api/admin/channel-monitors", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateChannelMonitor: (
    id: string,
    payload: Partial<{
      name: string;
      description: string;
      botId: string;
      monitorPageUrl: string;
      enabled: boolean;
      siteTitle: string;
      imageTheme: ChannelMonitorImageTheme;
      columns: number;
      onlyAbnormal: boolean;
      includeTextSummary: boolean;
      keywordTriggerEnabled: boolean;
      triggerKeywordsText: string;
      keywordMatchMode: ChannelMonitorKeywordMatchMode;
      keywordCooldownSeconds: number;
      keywordScope: ChannelMonitorKeywordScope;
      scheduleEnabled: boolean;
      scheduleType: ChannelMonitorScheduleType;
      scheduleIntervalMinutes: number;
      scheduleCron: string;
      scheduleTimezone: string;
      scheduleOnlyOnAlert: boolean;
      targets: Array<{
        id?: string;
        targetType: ChannelMonitorTargetType;
        targetId: string;
        label: string;
        enabled: boolean;
      }>;
    }>,
  ) =>
    requestJson<{ task: ChannelMonitorTaskView }>(
      `/api/admin/channel-monitors/${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      },
    ),
  deleteChannelMonitor: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/admin/channel-monitors/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
  renderChannelMonitor: (
    id: string,
    payload: {
      theme?: ChannelMonitorImageTheme;
      columns?: number;
      onlyAbnormal?: boolean;
      forceRefresh?: boolean;
    } = {},
  ) =>
    requestJson<{
      task: ChannelMonitorTaskView;
      snapshot: ChannelMonitoringSnapshot;
      caption: string;
      image: RenderedImageMeta;
    }>(`/api/admin/channel-monitors/${encodeURIComponent(id)}/render`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  sendChannelMonitor: (
    id: string,
    payload: { targetId?: string; targetType?: ChannelMonitorTargetType } = {},
  ) =>
    requestJson<{
      ok: boolean;
      run: ChannelMonitorRunView;
      deliveryResults: ChannelMonitorDeliveryResult[];
      task: ChannelMonitorTaskView;
    }>(`/api/admin/channel-monitors/${encodeURIComponent(id)}/send`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  testChannelMonitorKeyword: (id: string, sampleText: string) =>
    requestJson<{
      matched: boolean;
      matchedKeyword: string | null;
      cleanedContent: string;
      keywordTriggerEnabled: boolean;
      matchMode: ChannelMonitorKeywordMatchMode;
    }>(`/api/admin/channel-monitors/${encodeURIComponent(id)}/test-keyword`, {
      method: "POST",
      body: JSON.stringify({ sampleText }),
    }),
  listChannelMonitorRuns: (id: string, limit = 30, offset = 0) =>
    requestJson<{ items: ChannelMonitorRunView[]; total: number }>(
      `/api/admin/channel-monitors/${encodeURIComponent(id)}/runs?limit=${limit}&offset=${offset}`,
    ),
  discoverBotTargets: (botId: string) =>
    requestJson<{ botId: string; botName: string; targets: DiscoveredQQTarget[] }>(
      `/api/admin/channel-monitors/discover-targets/${encodeURIComponent(botId)}`,
    ),

  // Settings
  getSettings: () => requestJson<{ settings: PlatformSettings }>("/api/admin/settings"),
  updateSettings: (payload: Partial<PlatformSettings>) =>
    requestJson<{ settings: PlatformSettings }>("/api/admin/settings", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
};
