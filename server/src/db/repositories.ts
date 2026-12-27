import crypto from "node:crypto";
import type { AppDatabase } from "../db/database.js";
import { maskSecret, type SecretCipher } from "../security/encryption.js";
import { QQ_API_V2_URLS } from "../qq/constants.js";
import { deriveQQEd25519KeyPair } from "../qq/crypto.js";

export interface AdminRecord {
  id: number;
  username: string;
  display_name: string;
  password_hash: string;
  role: "admin";
  disabled: number;
  last_login_at: string | null;
  last_login_ip: string | null;
  created_at: string;
  updated_at: string;
}

export interface SessionRecord {
  id: string;
  admin_id: number;
  token_hash: string;
  ip_address: string | null;
  user_agent: string | null;
  remember_me: number;
  expires_at: string;
  last_active_at: string;
  created_at: string;
}

export type QQBotEnvironment = "production" | "sandbox";
export type QQBotConnectionMode = "webhook" | "websocket";
export type QQBotConnectionStatus =
  | "disconnected"
  | "connecting"
  | "connected"
  | "webhook_ready"
  | "error";

export interface QQBotRow {
  id: string;
  name: string;
  description: string;
  app_id: string;
  client_secret_enc: string;
  environment: QQBotEnvironment;
  connection_mode: QQBotConnectionMode;
  enabled: number;
  intents: number;
  shard_index: number;
  shard_count: number;
  public_base_url: string;
  auto_reply_enabled: number;
  auto_reply_keyword: string;
  auto_reply_text: string;
  cached_access_token_enc: string | null;
  token_expires_at: string | null;
  token_last_refreshed_at: string | null;
  bot_uin: string | null;
  bot_username: string | null;
  bot_avatar: string | null;
  connection_status: QQBotConnectionStatus;
  last_error: string | null;
  last_trace_id: string | null;
  webhook_verified_at: string | null;
  last_event_at: string | null;
  ws_session_id: string | null;
  ws_last_seq: number | null;
  ws_latency_ms: number | null;
  created_at: string;
  updated_at: string;
}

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

export interface QQEventLogRecord {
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

export interface AuditLogRecord {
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

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  publicBaseUrl: "",
  tokenEndpoint: QQ_API_V2_URLS.tokenEndpoint,
  productionApiBase: QQ_API_V2_URLS.productionApiBase,
  sandboxApiBase: QQ_API_V2_URLS.sandboxApiBase,
  eventRetentionDays: 30,
  sessionHours: 24,
};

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

export interface ChannelMonitorTaskRow {
  id: string;
  name: string;
  description: string;
  bot_id: string;
  monitor_page_url: string;
  api_endpoint_url: string;
  enabled: number;
  site_title: string;
  image_theme: ChannelMonitorImageTheme;
  columns: number;
  only_abnormal: number;
  include_text_summary: number;
  keyword_trigger_enabled: number;
  trigger_keywords: string;
  keyword_match_mode: ChannelMonitorKeywordMatchMode;
  keyword_cooldown_seconds: number;
  keyword_scope: ChannelMonitorKeywordScope;
  schedule_enabled: number;
  schedule_type: ChannelMonitorScheduleType;
  schedule_interval_minutes: number;
  schedule_cron: string;
  schedule_timezone: string;
  schedule_only_on_alert: number;
  next_run_at: string | null;
  targets_json: string;
  last_fetched_at: string | null;
  last_sent_at: string | null;
  last_status: ChannelMonitorTaskStatus;
  last_error: string | null;
  last_summary_json: string | null;
  created_at: string;
  updated_at: string;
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

export interface ChannelMonitorRunRow {
  id: number;
  task_id: string;
  bot_id: string;
  trigger_source: ChannelMonitorRunTriggerSource;
  trigger_detail: string;
  target_type: string | null;
  target_id: string | null;
  status: ChannelMonitorRunStatus;
  monitor_total: number;
  monitor_up: number;
  monitor_degraded: number;
  monitor_down: number;
  image_width: number | null;
  image_height: number | null;
  image_bytes: number | null;
  duration_ms: number;
  error_message: string | null;
  delivery_results_json: string | null;
  created_at: string;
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

export interface DiscoveredQQTarget {
  targetType: ChannelMonitorTargetType;
  targetId: string;
  lastEventType: string;
  lastSeenAt: string;
  sampleSummary: string;
}

export function parseTriggerKeywords(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[\n,，;；]+/)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  );
}

export function normalizeMonitorTargets(raw: unknown): ChannelMonitorTarget[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: ChannelMonitorTarget[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const targetType = obj.targetType;
    if (targetType !== "group" && targetType !== "c2c" && targetType !== "channel") continue;
    const targetId = typeof obj.targetId === "string" ? obj.targetId.trim() : "";
    if (!targetId) continue;
    const key = `${targetType}:${targetId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({
      id:
        typeof obj.id === "string" && obj.id.trim()
          ? obj.id.trim()
          : `tgt_${crypto.randomBytes(5).toString("hex")}`,
      targetType,
      targetId,
      label: typeof obj.label === "string" ? obj.label.trim().slice(0, 60) : "",
      enabled: obj.enabled !== false,
    });
  }
  return result;
}

function plain<T>(row: unknown): T {
  return { ...(row as Record<string, unknown>) } as T;
}

function nowIso(): string {
  return new Date().toISOString();
}

export class Repository {
  constructor(
    public readonly db: AppDatabase,
    public readonly cipher: SecretCipher,
  ) {}

  // -------- Admins --------

  countAdmins(): number {
    const row = this.db.prepare("SELECT COUNT(*) AS count FROM admins").get() as { count: number };
    return Number(row.count);
  }

  findAdminByUsername(username: string): AdminRecord | null {
    const row = this.db
      .prepare("SELECT * FROM admins WHERE LOWER(username) = LOWER(?) LIMIT 1")
      .get(username);
    return row ? plain<AdminRecord>(row) : null;
  }

  findAdminById(id: number): AdminRecord | null {
    const row = this.db.prepare("SELECT * FROM admins WHERE id = ? LIMIT 1").get(id);
    return row ? plain<AdminRecord>(row) : null;
  }

  createAdmin(input: {
    username: string;
    displayName: string;
    passwordHash: string;
  }): AdminRecord {
    const now = nowIso();
    const res = this.db
      .prepare(
        `INSERT INTO admins (username, display_name, password_hash, role, disabled, created_at, updated_at)
         VALUES (?, ?, ?, 'admin', 0, ?, ?)`,
      )
      .run(input.username.trim(), input.displayName.trim(), input.passwordHash, now, now);
    const created = this.findAdminById(Number(res.lastInsertRowid));
    if (!created) {
      throw new Error("Failed to load newly created admin");
    }
    return created;
  }

  updateAdminLoginMeta(adminId: number, ip: string | null): void {
    const now = nowIso();
    this.db
      .prepare("UPDATE admins SET last_login_at = ?, last_login_ip = ?, updated_at = ? WHERE id = ?")
      .run(now, ip, now, adminId);
  }

  updateAdminPassword(adminId: number, passwordHash: string): void {
    const now = nowIso();
    this.db
      .prepare("UPDATE admins SET password_hash = ?, updated_at = ? WHERE id = ?")
      .run(passwordHash, now, adminId);
  }

  updateAdminProfile(adminId: number, displayName: string): AdminRecord | null {
    const now = nowIso();
    this.db
      .prepare("UPDATE admins SET display_name = ?, updated_at = ? WHERE id = ?")
      .run(displayName.trim(), now, adminId);
    return this.findAdminById(adminId);
  }

  // -------- Sessions --------

  createSession(input: {
    adminId: number;
    tokenHash: string;
    ipAddress: string | null;
    userAgent: string | null;
    rememberMe: boolean;
    expiresAt: string;
  }): SessionRecord {
    const id = `sess_${crypto.randomBytes(12).toString("hex")}`;
    const now = nowIso();
    this.db
      .prepare(
        `INSERT INTO sessions (id, admin_id, token_hash, ip_address, user_agent, remember_me, expires_at, last_active_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        input.adminId,
        input.tokenHash,
        input.ipAddress,
        input.userAgent,
        input.rememberMe ? 1 : 0,
        input.expiresAt,
        now,
        now,
      );
    const row = this.db.prepare("SELECT * FROM sessions WHERE id = ?").get(id);
    return plain<SessionRecord>(row);
  }

  findSessionByTokenHash(tokenHash: string): (SessionRecord & { admin: AdminRecord }) | null {
    const row = this.db
      .prepare("SELECT * FROM sessions WHERE token_hash = ? LIMIT 1")
      .get(tokenHash);
    if (!row) return null;
    const session = plain<SessionRecord>(row);
    if (new Date(session.expires_at).getTime() <= Date.now()) {
      this.deleteSessionById(session.id);
      return null;
    }
    const admin = this.findAdminById(session.admin_id);
    if (!admin || admin.disabled !== 0 || admin.role !== "admin") {
      return null;
    }
    return { ...session, admin };
  }

  touchSession(sessionId: string): void {
    this.db
      .prepare("UPDATE sessions SET last_active_at = ? WHERE id = ?")
      .run(nowIso(), sessionId);
  }

  listSessionsForAdmin(adminId: number): SessionRecord[] {
    const now = nowIso();
    this.db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(now);
    const rows = this.db
      .prepare("SELECT * FROM sessions WHERE admin_id = ? ORDER BY last_active_at DESC")
      .all(adminId);
    return rows.map((r) => plain<SessionRecord>(r));
  }

  deleteSessionById(sessionId: string): boolean {
    const res = this.db.prepare("DELETE FROM sessions WHERE id = ?").run(sessionId);
    return Number(res.changes) > 0;
  }

  deleteOtherSessions(adminId: number, keepSessionId: string): number {
    const res = this.db
      .prepare("DELETE FROM sessions WHERE admin_id = ? AND id != ?")
      .run(adminId, keepSessionId);
    return Number(res.changes);
  }

  // -------- QQ Bots --------

  toBotView(row: QQBotRow, settings?: PlatformSettings): QQBotView {
    const effectiveSettings = settings ?? this.getSettings();
    let secretPlain = "";
    let ed25519PublicKeyHex = "";
    try {
      secretPlain = this.cipher.decrypt(row.client_secret_enc);
      ed25519PublicKeyHex = deriveQQEd25519KeyPair(secretPlain).publicKeyHex;
    } catch {
      secretPlain = "";
      ed25519PublicKeyHex = "";
    }

    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const countRow = this.db
      .prepare("SELECT COUNT(*) AS count FROM qq_event_logs WHERE bot_id = ? AND created_at >= ?")
      .get(row.id, since) as { count: number };

    const apiBaseUrl =
      row.environment === "sandbox"
        ? effectiveSettings.sandboxApiBase
        : effectiveSettings.productionApiBase;

    const hasValidToken =
      Boolean(row.cached_access_token_enc && row.token_expires_at) &&
      new Date(row.token_expires_at as string).getTime() > Date.now();

    return {
      id: row.id,
      name: row.name,
      description: row.description,
      appId: row.app_id,
      clientSecretMasked: maskSecret(secretPlain),
      ed25519PublicKeyHex,
      environment: row.environment,
      apiBaseUrl,
      connectionMode: row.connection_mode,
      enabled: row.enabled === 1,
      intents: Number(row.intents),
      shardIndex: Number(row.shard_index),
      shardCount: Number(row.shard_count),
      publicBaseUrl: row.public_base_url,
      webhookPath: `/api/qq/webhook/${row.id}`,
      autoReplyEnabled: row.auto_reply_enabled === 1,
      autoReplyKeyword: row.auto_reply_keyword,
      autoReplyText: row.auto_reply_text,
      hasCachedToken: hasValidToken,
      tokenExpiresAt: row.token_expires_at,
      tokenLastRefreshedAt: row.token_last_refreshed_at,
      botUin: row.bot_uin,
      botUsername: row.bot_username,
      botAvatar: row.bot_avatar,
      connectionStatus: row.connection_status,
      lastError: row.last_error,
      lastTraceId: row.last_trace_id,
      webhookVerifiedAt: row.webhook_verified_at,
      lastEventAt: row.last_event_at,
      wsSessionId: row.ws_session_id,
      wsLastSeq: row.ws_last_seq === null ? null : Number(row.ws_last_seq),
      wsLatencyMs: row.ws_latency_ms === null ? null : Number(row.ws_latency_ms),
      eventCount24h: Number(countRow.count),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  decryptBotSecret(row: QQBotRow): string {
    return this.cipher.decrypt(row.client_secret_enc);
  }

  decryptBotAccessToken(row: QQBotRow): string | null {
    if (!row.cached_access_token_enc) return null;
    try {
      return this.cipher.decrypt(row.cached_access_token_enc);
    } catch {
      return null;
    }
  }

  listBotRows(): QQBotRow[] {
    const rows = this.db.prepare("SELECT * FROM qq_bots ORDER BY created_at DESC").all();
    return rows.map((r) => plain<QQBotRow>(r));
  }

  listBots(): QQBotView[] {
    const settings = this.getSettings();
    return this.listBotRows().map((r) => this.toBotView(r, settings));
  }

  findBotRowById(id: string): QQBotRow | null {
    const row = this.db.prepare("SELECT * FROM qq_bots WHERE id = ? LIMIT 1").get(id);
    return row ? plain<QQBotRow>(row) : null;
  }

  findBotRowByAppId(appId: string): QQBotRow | null {
    const row = this.db.prepare("SELECT * FROM qq_bots WHERE app_id = ? LIMIT 1").get(appId);
    return row ? plain<QQBotRow>(row) : null;
  }

  createBot(input: {
    name: string;
    description?: string;
    appId: string;
    clientSecret: string;
    environment: QQBotEnvironment;
    connectionMode: QQBotConnectionMode;
    enabled: boolean;
    intents: number;
    shardIndex: number;
    shardCount: number;
    publicBaseUrl?: string;
    autoReplyEnabled?: boolean;
    autoReplyKeyword?: string;
    autoReplyText?: string;
  }): QQBotRow {
    const id = `bot_${crypto.randomBytes(6).toString("hex")}`;
    const now = nowIso();
    const initialStatus: QQBotConnectionStatus =
      input.enabled && input.connectionMode === "webhook" ? "webhook_ready" : "disconnected";

    this.db
      .prepare(
        `INSERT INTO qq_bots (
          id, name, description, app_id, client_secret_enc, environment, connection_mode,
          enabled, intents, shard_index, shard_count, public_base_url,
          auto_reply_enabled, auto_reply_keyword, auto_reply_text,
          connection_status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        input.name.trim(),
        (input.description ?? "").trim(),
        input.appId.trim(),
        this.cipher.encrypt(input.clientSecret.trim()),
        input.environment,
        input.connectionMode,
        input.enabled ? 1 : 0,
        input.intents,
        input.shardIndex,
        input.shardCount,
        (input.publicBaseUrl ?? "").trim().replace(/\/+$/, ""),
        input.autoReplyEnabled ? 1 : 0,
        (input.autoReplyKeyword ?? "/ping").trim() || "/ping",
        (input.autoReplyText ?? "pong! NewAPIBot QQ 开放平台 v2 连通正常。").trim(),
        initialStatus,
        now,
        now,
      );

    const created = this.findBotRowById(id);
    if (!created) throw new Error("Failed to load newly created bot");
    return created;
  }

  updateBot(
    id: string,
    patch: {
      name?: string;
      description?: string;
      appId?: string;
      clientSecret?: string;
      environment?: QQBotEnvironment;
      connectionMode?: QQBotConnectionMode;
      enabled?: boolean;
      intents?: number;
      shardIndex?: number;
      shardCount?: number;
      publicBaseUrl?: string;
      autoReplyEnabled?: boolean;
      autoReplyKeyword?: string;
      autoReplyText?: string;
    },
  ): QQBotRow | null {
    const existing = this.findBotRowById(id);
    if (!existing) return null;

    const nextAppId = patch.appId !== undefined ? patch.appId.trim() : existing.app_id;
    const credentialsChanged =
      (patch.appId !== undefined && nextAppId !== existing.app_id) ||
      (patch.clientSecret !== undefined && patch.clientSecret.trim().length > 0);
    const nextSecretEnc =
      patch.clientSecret !== undefined && patch.clientSecret.trim().length > 0
        ? this.cipher.encrypt(patch.clientSecret.trim())
        : existing.client_secret_enc;
    const nextMode = patch.connectionMode ?? existing.connection_mode;
    const nextEnabled = patch.enabled !== undefined ? (patch.enabled ? 1 : 0) : existing.enabled;

    let nextStatus = existing.connection_status;
    if (nextEnabled === 0) {
      nextStatus = "disconnected";
    } else if (nextMode === "webhook" && existing.connection_status === "disconnected") {
      nextStatus = "webhook_ready";
    } else if (nextMode === "websocket" && existing.connection_status === "webhook_ready") {
      nextStatus = "disconnected";
    }

    const now = nowIso();
    this.db
      .prepare(
        `UPDATE qq_bots SET
          name = ?,
          description = ?,
          app_id = ?,
          client_secret_enc = ?,
          environment = ?,
          connection_mode = ?,
          enabled = ?,
          intents = ?,
          shard_index = ?,
          shard_count = ?,
          public_base_url = ?,
          auto_reply_enabled = ?,
          auto_reply_keyword = ?,
          auto_reply_text = ?,
          cached_access_token_enc = ?,
          token_expires_at = ?,
          connection_status = ?,
          updated_at = ?
        WHERE id = ?`,
      )
      .run(
        patch.name !== undefined ? patch.name.trim() : existing.name,
        patch.description !== undefined ? patch.description.trim() : existing.description,
        nextAppId,
        nextSecretEnc,
        patch.environment ?? existing.environment,
        nextMode,
        nextEnabled,
        patch.intents ?? existing.intents,
        patch.shardIndex ?? existing.shard_index,
        patch.shardCount ?? existing.shard_count,
        patch.publicBaseUrl !== undefined
          ? patch.publicBaseUrl.trim().replace(/\/+$/, "")
          : existing.public_base_url,
        patch.autoReplyEnabled !== undefined
          ? patch.autoReplyEnabled
            ? 1
            : 0
          : existing.auto_reply_enabled,
        patch.autoReplyKeyword !== undefined
          ? patch.autoReplyKeyword.trim() || "/ping"
          : existing.auto_reply_keyword,
        patch.autoReplyText !== undefined ? patch.autoReplyText.trim() : existing.auto_reply_text,
        credentialsChanged ? null : existing.cached_access_token_enc,
        credentialsChanged ? null : existing.token_expires_at,
        nextStatus,
        now,
        id,
      );

    return this.findBotRowById(id);
  }

  updateBotRuntime(
    id: string,
    patch: {
      cachedAccessToken?: string | null;
      tokenExpiresAt?: string | null;
      tokenLastRefreshedAt?: string | null;
      botUin?: string | null;
      botUsername?: string | null;
      botAvatar?: string | null;
      connectionStatus?: QQBotConnectionStatus;
      lastError?: string | null;
      lastTraceId?: string | null;
      webhookVerifiedAt?: string | null;
      lastEventAt?: string | null;
      wsSessionId?: string | null;
      wsLastSeq?: number | null;
      wsLatencyMs?: number | null;
    },
  ): void {
    const existing = this.findBotRowById(id);
    if (!existing) return;

    const cachedEnc =
      patch.cachedAccessToken === undefined
        ? existing.cached_access_token_enc
        : patch.cachedAccessToken === null
          ? null
          : this.cipher.encrypt(patch.cachedAccessToken);

    this.db
      .prepare(
        `UPDATE qq_bots SET
          cached_access_token_enc = ?,
          token_expires_at = ?,
          token_last_refreshed_at = ?,
          bot_uin = ?,
          bot_username = ?,
          bot_avatar = ?,
          connection_status = ?,
          last_error = ?,
          last_trace_id = ?,
          webhook_verified_at = ?,
          last_event_at = ?,
          ws_session_id = ?,
          ws_last_seq = ?,
          ws_latency_ms = ?,
          updated_at = ?
        WHERE id = ?`,
      )
      .run(
        cachedEnc,
        patch.tokenExpiresAt !== undefined ? patch.tokenExpiresAt : existing.token_expires_at,
        patch.tokenLastRefreshedAt !== undefined
          ? patch.tokenLastRefreshedAt
          : existing.token_last_refreshed_at,
        patch.botUin !== undefined ? patch.botUin : existing.bot_uin,
        patch.botUsername !== undefined ? patch.botUsername : existing.bot_username,
        patch.botAvatar !== undefined ? patch.botAvatar : existing.bot_avatar,
        patch.connectionStatus ?? existing.connection_status,
        patch.lastError !== undefined ? patch.lastError : existing.last_error,
        patch.lastTraceId !== undefined ? patch.lastTraceId : existing.last_trace_id,
        patch.webhookVerifiedAt !== undefined
          ? patch.webhookVerifiedAt
          : existing.webhook_verified_at,
        patch.lastEventAt !== undefined ? patch.lastEventAt : existing.last_event_at,
        patch.wsSessionId !== undefined ? patch.wsSessionId : existing.ws_session_id,
        patch.wsLastSeq !== undefined ? patch.wsLastSeq : existing.ws_last_seq,
        patch.wsLatencyMs !== undefined ? patch.wsLatencyMs : existing.ws_latency_ms,
        nowIso(),
        id,
      );
  }

  deleteBot(id: string): boolean {
    const res = this.db.prepare("DELETE FROM qq_bots WHERE id = ?").run(id);
    return Number(res.changes) > 0;
  }

  // -------- QQ Event Logs --------

  insertEventLog(input: {
    botId: string;
    source: "webhook" | "websocket" | "diagnostic";
    opCode: number;
    eventType: string;
    eventId?: string | null;
    signatureValid?: boolean | null;
    status: "ok" | "rejected" | "error";
    summary: string;
    headers?: Record<string, unknown> | null;
    payload: unknown;
    response?: unknown;
  }): number {
    const now = nowIso();
    const res = this.db
      .prepare(
        `INSERT INTO qq_event_logs (
          bot_id, source, op_code, event_type, event_id, signature_valid,
          status, summary, headers_json, payload_json, response_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.botId,
        input.source,
        input.opCode,
        input.eventType,
        input.eventId ?? null,
        input.signatureValid === undefined || input.signatureValid === null
          ? null
          : input.signatureValid
            ? 1
            : 0,
        input.status,
        input.summary,
        input.headers ? JSON.stringify(input.headers) : null,
        typeof input.payload === "string" ? input.payload : JSON.stringify(input.payload),
        input.response === undefined || input.response === null
          ? null
          : typeof input.response === "string"
            ? input.response
            : JSON.stringify(input.response),
        now,
      );
    return Number(res.lastInsertRowid);
  }

  updateEventLogSummary(id: number, summary: string): void {
    this.db.prepare("UPDATE qq_event_logs SET summary = ? WHERE id = ?").run(summary, id);
  }

  listEventLogs(filters: {
    botId?: string;
    source?: string;
    status?: string;
    eventType?: string;
    search?: string;
    limit?: number;
    offset?: number;
  }): { items: QQEventLogRecord[]; total: number } {
    const clauses: string[] = [];
    const params: Array<string | number> = [];

    if (filters.botId) {
      clauses.push("e.bot_id = ?");
      params.push(filters.botId);
    }
    if (filters.source) {
      clauses.push("e.source = ?");
      params.push(filters.source);
    }
    if (filters.status) {
      clauses.push("e.status = ?");
      params.push(filters.status);
    }
    if (filters.eventType) {
      clauses.push("e.event_type = ?");
      params.push(filters.eventType);
    }
    if (filters.search && filters.search.trim()) {
      clauses.push("(e.summary LIKE ? OR e.event_type LIKE ? OR e.payload_json LIKE ? OR b.name LIKE ?)");
      const like = `%${filters.search.trim()}%`;
      params.push(like, like, like, like);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
    const limit = Math.min(Math.max(filters.limit ?? 50, 1), 200);
    const offset = Math.max(filters.offset ?? 0, 0);

    const totalRow = this.db
      .prepare(
        `SELECT COUNT(*) AS count
         FROM qq_event_logs e
         LEFT JOIN qq_bots b ON b.id = e.bot_id
         ${where}`,
      )
      .get(...params) as { count: number };

    const rows = this.db
      .prepare(
        `SELECT e.*, b.name AS bot_name, b.app_id AS bot_app_id
         FROM qq_event_logs e
         LEFT JOIN qq_bots b ON b.id = e.bot_id
         ${where}
         ORDER BY e.id DESC
         LIMIT ? OFFSET ?`,
      )
      .all(...params, limit, offset);

    return {
      items: rows.map((r) => plain<QQEventLogRecord>(r)),
      total: Number(totalRow.count),
    };
  }

  clearEventLogs(botId?: string): number {
    if (botId) {
      const res = this.db.prepare("DELETE FROM qq_event_logs WHERE bot_id = ?").run(botId);
      return Number(res.changes);
    }
    const res = this.db.prepare("DELETE FROM qq_event_logs").run();
    return Number(res.changes);
  }

  // -------- Audit Logs --------

  insertAuditLog(input: {
    adminId?: number | null;
    username: string;
    action: string;
    targetType?: string | null;
    targetId?: string | null;
    status: "success" | "failure";
    detail?: string | null;
    ipAddress?: string | null;
  }): void {
    this.db
      .prepare(
        `INSERT INTO audit_logs (admin_id, username, action, target_type, target_id, status, detail, ip_address, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.adminId ?? null,
        input.username,
        input.action,
        input.targetType ?? null,
        input.targetId ?? null,
        input.status,
        input.detail ?? null,
        input.ipAddress ?? null,
        nowIso(),
      );
  }

  listAuditLogs(limit = 50, offset = 0): { items: AuditLogRecord[]; total: number } {
    const safeLimit = Math.min(Math.max(limit, 1), 200);
    const safeOffset = Math.max(offset, 0);
    const totalRow = this.db.prepare("SELECT COUNT(*) AS count FROM audit_logs").get() as {
      count: number;
    };
    const rows = this.db
      .prepare("SELECT * FROM audit_logs ORDER BY id DESC LIMIT ? OFFSET ?")
      .all(safeLimit, safeOffset);
    return {
      items: rows.map((r) => plain<AuditLogRecord>(r)),
      total: Number(totalRow.count),
    };
  }

  // -------- Settings --------

  getSettings(): PlatformSettings {
    const rows = this.db.prepare("SELECT key, value FROM system_settings").all() as Array<{
      key: string;
      value: string;
    }>;
    const map = new Map(rows.map((r) => [r.key, r.value]));
    return {
      publicBaseUrl: map.get("publicBaseUrl") ?? DEFAULT_PLATFORM_SETTINGS.publicBaseUrl,
      tokenEndpoint: map.get("tokenEndpoint") ?? DEFAULT_PLATFORM_SETTINGS.tokenEndpoint,
      productionApiBase: map.get("productionApiBase") ?? DEFAULT_PLATFORM_SETTINGS.productionApiBase,
      sandboxApiBase: map.get("sandboxApiBase") ?? DEFAULT_PLATFORM_SETTINGS.sandboxApiBase,
      eventRetentionDays: Number(
        map.get("eventRetentionDays") ?? DEFAULT_PLATFORM_SETTINGS.eventRetentionDays,
      ),
      sessionHours: Number(map.get("sessionHours") ?? DEFAULT_PLATFORM_SETTINGS.sessionHours),
    };
  }

  saveSettings(patch: Partial<PlatformSettings>): PlatformSettings {
    const now = nowIso();
    const stmt = this.db.prepare(
      `INSERT INTO system_settings (key, value, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    );

    const entries: Array<[string, string]> = [];
    if (patch.publicBaseUrl !== undefined) {
      entries.push(["publicBaseUrl", patch.publicBaseUrl.trim().replace(/\/+$/, "")]);
    }
    if (patch.tokenEndpoint !== undefined) {
      entries.push(["tokenEndpoint", patch.tokenEndpoint.trim().replace(/\/+$/, "")]);
    }
    if (patch.productionApiBase !== undefined) {
      entries.push(["productionApiBase", patch.productionApiBase.trim().replace(/\/+$/, "")]);
    }
    if (patch.sandboxApiBase !== undefined) {
      entries.push(["sandboxApiBase", patch.sandboxApiBase.trim().replace(/\/+$/, "")]);
    }
    if (patch.eventRetentionDays !== undefined) {
      entries.push(["eventRetentionDays", String(patch.eventRetentionDays)]);
    }
    if (patch.sessionHours !== undefined) {
      entries.push(["sessionHours", String(patch.sessionHours)]);
    }

    for (const [k, v] of entries) {
      stmt.run(k, v, now);
    }

    return this.getSettings();
  }

  // -------- Channel Monitors --------

  toChannelMonitorTaskView(row: ChannelMonitorTaskRow): ChannelMonitorTaskView {
    const bot = this.findBotRowById(row.bot_id);
    let targets: ChannelMonitorTarget[] = [];
    try {
      targets = normalizeMonitorTargets(JSON.parse(row.targets_json || "[]"));
    } catch {
      targets = [];
    }

    let lastSummary: ChannelMonitorSummary | null = null;
    if (row.last_summary_json) {
      try {
        const parsed = JSON.parse(row.last_summary_json) as Record<string, unknown>;
        if (parsed && typeof parsed === "object") {
          lastSummary = {
            siteName: typeof parsed.siteName === "string" ? parsed.siteName : "",
            total: typeof parsed.total === "number" ? parsed.total : 0,
            up: typeof parsed.up === "number" ? parsed.up : 0,
            degraded: typeof parsed.degraded === "number" ? parsed.degraded : 0,
            down: typeof parsed.down === "number" ? parsed.down : 0,
            unknown: typeof parsed.unknown === "number" ? parsed.unknown : 0,
            avgUptime: typeof parsed.avgUptime === "number" ? parsed.avgUptime : null,
            avgTtftMs: typeof parsed.avgTtftMs === "number" ? parsed.avgTtftMs : null,
            avgCacheRate: typeof parsed.avgCacheRate === "number" ? parsed.avgCacheRate : null,
            showCacheRate: parsed.showCacheRate === true,
            fetchedAt: typeof parsed.fetchedAt === "string" ? parsed.fetchedAt : "",
          };
        }
      } catch {
        lastSummary = null;
      }
    }

    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const runCountRow = this.db
      .prepare(
        "SELECT COUNT(*) AS count FROM channel_monitor_runs WHERE task_id = ? AND created_at >= ?",
      )
      .get(row.id, since24h) as { count: number };

    return {
      id: row.id,
      name: row.name,
      description: row.description,
      botId: row.bot_id,
      botName: bot?.name ?? "已删除机器人",
      botAppId: bot?.app_id ?? "",
      botEnabled: bot?.enabled === 1,
      monitorPageUrl: row.monitor_page_url,
      apiEndpointUrl: row.api_endpoint_url,
      enabled: row.enabled === 1,
      siteTitle: row.site_title,
      imageTheme: row.image_theme,
      columns: Number(row.columns),
      onlyAbnormal: row.only_abnormal === 1,
      includeTextSummary: row.include_text_summary === 1,
      keywordTriggerEnabled: row.keyword_trigger_enabled === 1,
      triggerKeywords: parseTriggerKeywords(row.trigger_keywords),
      triggerKeywordsText: row.trigger_keywords,
      keywordMatchMode: row.keyword_match_mode,
      keywordCooldownSeconds: Number(row.keyword_cooldown_seconds),
      keywordScope: row.keyword_scope,
      scheduleEnabled: row.schedule_enabled === 1,
      scheduleType: row.schedule_type,
      scheduleIntervalMinutes: Number(row.schedule_interval_minutes),
      scheduleCron: row.schedule_cron,
      scheduleTimezone: row.schedule_timezone,
      scheduleOnlyOnAlert: row.schedule_only_on_alert === 1,
      nextRunAt: row.next_run_at,
      targets,
      lastFetchedAt: row.last_fetched_at,
      lastSentAt: row.last_sent_at,
      lastStatus: row.last_status,
      lastError: row.last_error,
      lastSummary,
      runCount24h: Number(runCountRow.count ?? 0),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  toChannelMonitorRunView(row: ChannelMonitorRunRow): ChannelMonitorRunView {
    let deliveryResults: ChannelMonitorDeliveryResult[] = [];
    if (row.delivery_results_json) {
      try {
        const parsed = JSON.parse(row.delivery_results_json);
        if (Array.isArray(parsed)) {
          deliveryResults = parsed as ChannelMonitorDeliveryResult[];
        }
      } catch {
        deliveryResults = [];
      }
    }

    return {
      id: Number(row.id),
      taskId: row.task_id,
      botId: row.bot_id,
      triggerSource: row.trigger_source,
      triggerDetail: row.trigger_detail,
      targetType: row.target_type,
      targetId: row.target_id,
      status: row.status,
      monitorTotal: Number(row.monitor_total ?? 0),
      monitorUp: Number(row.monitor_up ?? 0),
      monitorDegraded: Number(row.monitor_degraded ?? 0),
      monitorDown: Number(row.monitor_down ?? 0),
      imageWidth: row.image_width === null ? null : Number(row.image_width),
      imageHeight: row.image_height === null ? null : Number(row.image_height),
      imageBytes: row.image_bytes === null ? null : Number(row.image_bytes),
      durationMs: Number(row.duration_ms ?? 0),
      errorMessage: row.error_message,
      deliveryResults,
      createdAt: row.created_at,
    };
  }

  listChannelMonitorTaskRows(): ChannelMonitorTaskRow[] {
    const rows = this.db
      .prepare("SELECT * FROM channel_monitor_tasks ORDER BY created_at DESC")
      .all();
    return rows.map((r) => plain<ChannelMonitorTaskRow>(r));
  }

  listChannelMonitorTasks(): ChannelMonitorTaskView[] {
    return this.listChannelMonitorTaskRows().map((r) => this.toChannelMonitorTaskView(r));
  }

  listChannelMonitorTasksByBot(botId: string): ChannelMonitorTaskRow[] {
    const rows = this.db
      .prepare("SELECT * FROM channel_monitor_tasks WHERE bot_id = ? ORDER BY created_at DESC")
      .all(botId);
    return rows.map((r) => plain<ChannelMonitorTaskRow>(r));
  }

  listDueScheduledChannelMonitorTasks(nowIsoStr = nowIso()): ChannelMonitorTaskRow[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM channel_monitor_tasks
         WHERE enabled = 1 AND schedule_enabled = 1 AND next_run_at IS NOT NULL AND next_run_at <= ?
         ORDER BY next_run_at ASC`,
      )
      .all(nowIsoStr);
    return rows.map((r) => plain<ChannelMonitorTaskRow>(r));
  }

  findChannelMonitorTaskRowById(id: string): ChannelMonitorTaskRow | null {
    const row = this.db
      .prepare("SELECT * FROM channel_monitor_tasks WHERE id = ? LIMIT 1")
      .get(id);
    return row ? plain<ChannelMonitorTaskRow>(row) : null;
  }

  createChannelMonitorTask(input: {
    name: string;
    description?: string;
    botId: string;
    monitorPageUrl: string;
    apiEndpointUrl: string;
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
    nextRunAt: string | null;
    targets: ChannelMonitorTarget[];
  }): ChannelMonitorTaskRow {
    const id = `cm_${crypto.randomBytes(6).toString("hex")}`;
    const now = nowIso();
    const normalizedTargets = normalizeMonitorTargets(input.targets);

    this.db
      .prepare(
        `INSERT INTO channel_monitor_tasks (
          id, name, description, bot_id, monitor_page_url, api_endpoint_url, enabled,
          site_title, image_theme, columns, only_abnormal, include_text_summary,
          keyword_trigger_enabled, trigger_keywords, keyword_match_mode, keyword_cooldown_seconds, keyword_scope,
          schedule_enabled, schedule_type, schedule_interval_minutes, schedule_cron, schedule_timezone, schedule_only_on_alert, next_run_at,
          targets_json, last_status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'idle', ?, ?)`,
      )
      .run(
        id,
        input.name.trim(),
        (input.description ?? "").trim(),
        input.botId,
        input.monitorPageUrl.trim(),
        input.apiEndpointUrl.trim(),
        input.enabled ? 1 : 0,
        (input.siteTitle ?? "").trim(),
        input.imageTheme,
        input.columns,
        input.onlyAbnormal ? 1 : 0,
        input.includeTextSummary ? 1 : 0,
        input.keywordTriggerEnabled ? 1 : 0,
        input.triggerKeywordsText.trim(),
        input.keywordMatchMode,
        input.keywordCooldownSeconds,
        input.keywordScope,
        input.scheduleEnabled ? 1 : 0,
        input.scheduleType,
        input.scheduleIntervalMinutes,
        input.scheduleCron.trim(),
        input.scheduleTimezone.trim() || "Asia/Shanghai",
        input.scheduleOnlyOnAlert ? 1 : 0,
        input.nextRunAt,
        JSON.stringify(normalizedTargets),
        now,
        now,
      );

    const created = this.findChannelMonitorTaskRowById(id);
    if (!created) throw new Error("Failed to load newly created channel monitor task");
    return created;
  }

  updateChannelMonitorTask(
    id: string,
    patch: Partial<{
      name: string;
      description: string;
      botId: string;
      monitorPageUrl: string;
      apiEndpointUrl: string;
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
      nextRunAt: string | null;
      targets: ChannelMonitorTarget[];
    }>,
  ): ChannelMonitorTaskRow | null {
    const existing = this.findChannelMonitorTaskRowById(id);
    if (!existing) return null;

    const now = nowIso();
    const nextTargetsJson =
      patch.targets !== undefined
        ? JSON.stringify(normalizeMonitorTargets(patch.targets))
        : existing.targets_json;

    this.db
      .prepare(
        `UPDATE channel_monitor_tasks SET
          name = ?,
          description = ?,
          bot_id = ?,
          monitor_page_url = ?,
          api_endpoint_url = ?,
          enabled = ?,
          site_title = ?,
          image_theme = ?,
          columns = ?,
          only_abnormal = ?,
          include_text_summary = ?,
          keyword_trigger_enabled = ?,
          trigger_keywords = ?,
          keyword_match_mode = ?,
          keyword_cooldown_seconds = ?,
          keyword_scope = ?,
          schedule_enabled = ?,
          schedule_type = ?,
          schedule_interval_minutes = ?,
          schedule_cron = ?,
          schedule_timezone = ?,
          schedule_only_on_alert = ?,
          next_run_at = ?,
          targets_json = ?,
          updated_at = ?
        WHERE id = ?`,
      )
      .run(
        patch.name !== undefined ? patch.name.trim() : existing.name,
        patch.description !== undefined ? patch.description.trim() : existing.description,
        patch.botId ?? existing.bot_id,
        patch.monitorPageUrl !== undefined ? patch.monitorPageUrl.trim() : existing.monitor_page_url,
        patch.apiEndpointUrl !== undefined ? patch.apiEndpointUrl.trim() : existing.api_endpoint_url,
        patch.enabled !== undefined ? (patch.enabled ? 1 : 0) : existing.enabled,
        patch.siteTitle !== undefined ? patch.siteTitle.trim() : existing.site_title,
        patch.imageTheme ?? existing.image_theme,
        patch.columns ?? existing.columns,
        patch.onlyAbnormal !== undefined ? (patch.onlyAbnormal ? 1 : 0) : existing.only_abnormal,
        patch.includeTextSummary !== undefined
          ? patch.includeTextSummary
            ? 1
            : 0
          : existing.include_text_summary,
        patch.keywordTriggerEnabled !== undefined
          ? patch.keywordTriggerEnabled
            ? 1
            : 0
          : existing.keyword_trigger_enabled,
        patch.triggerKeywordsText !== undefined
          ? patch.triggerKeywordsText.trim()
          : existing.trigger_keywords,
        patch.keywordMatchMode ?? existing.keyword_match_mode,
        patch.keywordCooldownSeconds ?? existing.keyword_cooldown_seconds,
        patch.keywordScope ?? existing.keyword_scope,
        patch.scheduleEnabled !== undefined
          ? patch.scheduleEnabled
            ? 1
            : 0
          : existing.schedule_enabled,
        patch.scheduleType ?? existing.schedule_type,
        patch.scheduleIntervalMinutes ?? existing.schedule_interval_minutes,
        patch.scheduleCron !== undefined ? patch.scheduleCron.trim() : existing.schedule_cron,
        patch.scheduleTimezone !== undefined
          ? patch.scheduleTimezone.trim() || "Asia/Shanghai"
          : existing.schedule_timezone,
        patch.scheduleOnlyOnAlert !== undefined
          ? patch.scheduleOnlyOnAlert
            ? 1
            : 0
          : existing.schedule_only_on_alert,
        patch.nextRunAt !== undefined ? patch.nextRunAt : existing.next_run_at,
        nextTargetsJson,
        now,
        id,
      );

    return this.findChannelMonitorTaskRowById(id);
  }

  updateChannelMonitorTaskRuntime(
    id: string,
    patch: {
      lastFetchedAt?: string | null;
      lastSentAt?: string | null;
      lastStatus?: ChannelMonitorTaskStatus;
      lastError?: string | null;
      lastSummary?: ChannelMonitorSummary | null;
      nextRunAt?: string | null;
    },
  ): void {
    const existing = this.findChannelMonitorTaskRowById(id);
    if (!existing) return;

    this.db
      .prepare(
        `UPDATE channel_monitor_tasks SET
          last_fetched_at = ?,
          last_sent_at = ?,
          last_status = ?,
          last_error = ?,
          last_summary_json = ?,
          next_run_at = ?,
          updated_at = ?
        WHERE id = ?`,
      )
      .run(
        patch.lastFetchedAt !== undefined ? patch.lastFetchedAt : existing.last_fetched_at,
        patch.lastSentAt !== undefined ? patch.lastSentAt : existing.last_sent_at,
        patch.lastStatus ?? existing.last_status,
        patch.lastError !== undefined ? patch.lastError : existing.last_error,
        patch.lastSummary !== undefined
          ? patch.lastSummary
            ? JSON.stringify(patch.lastSummary)
            : null
          : existing.last_summary_json,
        patch.nextRunAt !== undefined ? patch.nextRunAt : existing.next_run_at,
        nowIso(),
        id,
      );
  }

  deleteChannelMonitorTask(id: string): boolean {
    const res = this.db.prepare("DELETE FROM channel_monitor_tasks WHERE id = ?").run(id);
    return Number(res.changes) > 0;
  }

  insertChannelMonitorRun(input: {
    taskId: string;
    botId: string;
    triggerSource: ChannelMonitorRunTriggerSource;
    triggerDetail: string;
    targetType?: string | null;
    targetId?: string | null;
    status: ChannelMonitorRunStatus;
    monitorTotal?: number;
    monitorUp?: number;
    monitorDegraded?: number;
    monitorDown?: number;
    imageWidth?: number | null;
    imageHeight?: number | null;
    imageBytes?: number | null;
    durationMs?: number;
    errorMessage?: string | null;
    deliveryResults?: ChannelMonitorDeliveryResult[];
  }): ChannelMonitorRunView {
    const now = nowIso();
    const res = this.db
      .prepare(
        `INSERT INTO channel_monitor_runs (
          task_id, bot_id, trigger_source, trigger_detail, target_type, target_id, status,
          monitor_total, monitor_up, monitor_degraded, monitor_down,
          image_width, image_height, image_bytes, duration_ms, error_message, delivery_results_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.taskId,
        input.botId,
        input.triggerSource,
        input.triggerDetail,
        input.targetType ?? null,
        input.targetId ?? null,
        input.status,
        input.monitorTotal ?? 0,
        input.monitorUp ?? 0,
        input.monitorDegraded ?? 0,
        input.monitorDown ?? 0,
        input.imageWidth ?? null,
        input.imageHeight ?? null,
        input.imageBytes ?? null,
        input.durationMs ?? 0,
        input.errorMessage ?? null,
        input.deliveryResults ? JSON.stringify(input.deliveryResults) : null,
        now,
      );

    const row = this.db
      .prepare("SELECT * FROM channel_monitor_runs WHERE id = ?")
      .get(Number(res.lastInsertRowid));
    return this.toChannelMonitorRunView(plain<ChannelMonitorRunRow>(row));
  }

  listChannelMonitorRuns(filters: {
    taskId?: string;
    limit?: number;
    offset?: number;
  }): { items: ChannelMonitorRunView[]; total: number } {
    const limit = Math.min(Math.max(filters.limit ?? 30, 1), 200);
    const offset = Math.max(filters.offset ?? 0, 0);
    const where = filters.taskId ? "WHERE task_id = ?" : "";
    const params: Array<string | number> = filters.taskId ? [filters.taskId] : [];

    const totalRow = this.db
      .prepare(`SELECT COUNT(*) AS count FROM channel_monitor_runs ${where}`)
      .get(...params) as { count: number };

    const rows = this.db
      .prepare(
        `SELECT * FROM channel_monitor_runs ${where} ORDER BY id DESC LIMIT ? OFFSET ?`,
      )
      .all(...params, limit, offset);

    return {
      items: rows.map((r) => this.toChannelMonitorRunView(plain<ChannelMonitorRunRow>(r))),
      total: Number(totalRow.count ?? 0),
    };
  }

  discoverQQTargetsForBot(botId: string, scanLimit = 300): DiscoveredQQTarget[] {
    const rows = this.db
      .prepare(
        `SELECT event_type, summary, payload_json, created_at
         FROM qq_event_logs
         WHERE bot_id = ? AND status = 'ok'
         ORDER BY id DESC
         LIMIT ?`,
      )
      .all(botId, scanLimit) as Array<{
      event_type: string;
      summary: string;
      payload_json: string;
      created_at: string;
    }>;

    const seen = new Map<string, DiscoveredQQTarget>();
    for (const row of rows) {
      let parsed: Record<string, unknown> | null = null;
      try {
        parsed = JSON.parse(row.payload_json) as Record<string, unknown>;
      } catch {
        continue;
      }
      const d = (parsed?.d ?? parsed) as Record<string, unknown> | undefined;
      if (!d || typeof d !== "object") continue;

      const groupOpenId = typeof d.group_openid === "string" ? d.group_openid.trim() : "";
      if (groupOpenId) {
        const key = `group:${groupOpenId}`;
        if (!seen.has(key)) {
          seen.set(key, {
            targetType: "group",
            targetId: groupOpenId,
            lastEventType: row.event_type,
            lastSeenAt: row.created_at,
            sampleSummary: row.summary,
          });
        }
      }

      const author = d.author as Record<string, unknown> | undefined;
      const userOpenId =
        (typeof author?.user_openid === "string" ? author.user_openid.trim() : "") ||
        (typeof d.openid === "string" ? d.openid.trim() : "");
      if (userOpenId) {
        const key = `c2c:${userOpenId}`;
        if (!seen.has(key)) {
          seen.set(key, {
            targetType: "c2c",
            targetId: userOpenId,
            lastEventType: row.event_type,
            lastSeenAt: row.created_at,
            sampleSummary: row.summary,
          });
        }
      }

      const channelId = typeof d.channel_id === "string" ? d.channel_id.trim() : "";
      if (channelId) {
        const key = `channel:${channelId}`;
        if (!seen.has(key)) {
          seen.set(key, {
            targetType: "channel",
            targetId: channelId,
            lastEventType: row.event_type,
            lastSeenAt: row.created_at,
            sampleSummary: row.summary,
          });
        }
      }
    }

    return Array.from(seen.values());
  }

  getOverviewMetrics(): {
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
  } {
    const bots = this.listBotRows();
    const monitors = this.listChannelMonitorTaskRows();
    const nowMs = Date.now();
    const since24h = new Date(nowMs - 24 * 60 * 60 * 1000).toISOString();

    const eventsRow = this.db
      .prepare(
        `SELECT
          COUNT(*) AS total,
          SUM(CASE WHEN status != 'ok' THEN 1 ELSE 0 END) AS failed
         FROM qq_event_logs WHERE created_at >= ?`,
      )
      .get(since24h) as { total: number; failed: number | null };

    const sessionsRow = this.db
      .prepare("SELECT COUNT(*) AS count FROM sessions WHERE expires_at > ?")
      .get(new Date(nowMs).toISOString()) as { count: number };

    const monitorRunsRow = this.db
      .prepare("SELECT COUNT(*) AS count FROM channel_monitor_runs WHERE created_at >= ?")
      .get(since24h) as { count: number };

    return {
      totalBots: bots.length,
      enabledBots: bots.filter((b) => b.enabled === 1).length,
      healthyBots: bots.filter(
        (b) =>
          b.enabled === 1 &&
          (b.connection_status === "connected" || b.connection_status === "webhook_ready"),
      ).length,
      validTokens: bots.filter(
        (b) =>
          b.cached_access_token_enc &&
          b.token_expires_at &&
          new Date(b.token_expires_at).getTime() > nowMs,
      ).length,
      events24h: Number(eventsRow.total ?? 0),
      rejectedEvents24h: Number(eventsRow.failed ?? 0),
      activeSessions: Number(sessionsRow.count ?? 0),
      totalMonitors: monitors.length,
      enabledMonitors: monitors.filter((m) => m.enabled === 1).length,
      scheduledMonitors: monitors.filter((m) => m.enabled === 1 && m.schedule_enabled === 1).length,
      monitorRuns24h: Number(monitorRunsRow.count ?? 0),
    };
  }
}
