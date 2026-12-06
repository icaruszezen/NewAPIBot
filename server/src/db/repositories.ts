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

  getOverviewMetrics(): {
    totalBots: number;
    enabledBots: number;
    healthyBots: number;
    validTokens: number;
    events24h: number;
    rejectedEvents24h: number;
    activeSessions: number;
  } {
    const bots = this.listBotRows();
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
    };
  }
}
