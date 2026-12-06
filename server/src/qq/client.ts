import type { QQBotRow, Repository } from "../db/repositories.js";
import { QQ_TOKEN_ERROR_CODES } from "./constants.js";

export type FetchLike = typeof fetch;

export interface QQAccessTokenResult {
  accessToken: string;
  expiresIn: number;
  expiresAt: string;
  fromCache: boolean;
  latencyMs: number;
}

export interface QQBotProfile {
  id: string;
  username: string;
  avatar?: string;
  union_openid?: string;
  union_user_account?: string;
}

export interface QQGatewayBotInfo {
  url: string;
  shards: number;
  session_start_limit?: {
    total: number;
    remaining: number;
    reset_after: number;
    max_concurrency: number;
  };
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

export class QQApiError extends Error {
  public readonly statusCode: number;
  public readonly errCode?: number;
  public readonly traceId?: string;

  constructor(message: string, opts: { statusCode: number; errCode?: number; traceId?: string }) {
    super(message);
    this.name = "QQApiError";
    this.statusCode = opts.statusCode;
    this.errCode = opts.errCode;
    this.traceId = opts.traceId;
  }
}

export class QQBotApiClient {
  private readonly fetchImpl: FetchLike;
  private readonly inflightTokenRequests = new Map<string, Promise<QQAccessTokenResult>>();

  constructor(
    private readonly repo: Repository,
    fetchImpl?: FetchLike,
  ) {
    this.fetchImpl = fetchImpl ?? globalThis.fetch.bind(globalThis);
  }

  getApiBaseUrl(bot: QQBotRow): string {
    const settings = this.repo.getSettings();
    return bot.environment === "sandbox" ? settings.sandboxApiBase : settings.productionApiBase;
  }

  async getAccessToken(bot: QQBotRow, forceRefresh = false): Promise<QQAccessTokenResult> {
    if (!forceRefresh && bot.cached_access_token_enc && bot.token_expires_at) {
      const expiresAtMs = new Date(bot.token_expires_at).getTime();
      // Official QQ API v2 spec: refresh within 60 seconds before expiration
      if (expiresAtMs - Date.now() > 60_000) {
        const cached = this.repo.decryptBotAccessToken(bot);
        if (cached) {
          return {
            accessToken: cached,
            expiresIn: Math.max(1, Math.floor((expiresAtMs - Date.now()) / 1000)),
            expiresAt: bot.token_expires_at,
            fromCache: true,
            latencyMs: 0,
          };
        }
      }
    }

    const existingPromise = this.inflightTokenRequests.get(bot.id);
    if (existingPromise) {
      return existingPromise;
    }

    const promise = this.requestFreshAccessToken(bot).finally(() => {
      this.inflightTokenRequests.delete(bot.id);
    });
    this.inflightTokenRequests.set(bot.id, promise);
    return promise;
  }

  private async requestFreshAccessToken(bot: QQBotRow): Promise<QQAccessTokenResult> {
    const settings = this.repo.getSettings();
    const clientSecret = this.repo.decryptBotSecret(bot);
    const started = Date.now();

    let response: Response;
    try {
      response = await this.fetchImpl(settings.tokenEndpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          appId: bot.app_id,
          clientSecret,
        }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "网络请求失败";
      throw new QQApiError(`无法连接 QQ 访问凭证接口 (${settings.tokenEndpoint}): ${msg}`, {
        statusCode: 0,
      });
    }

    const latencyMs = Date.now() - started;
    const traceId = response.headers.get("x-tps-trace-id") ?? undefined;
    const rawText = await response.text();
    let body: Record<string, unknown> = {};
    try {
      body = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
    } catch {
      throw new QQApiError(`QQ 访问凭证接口返回非 JSON 内容 (HTTP ${response.status})`, {
        statusCode: response.status,
        traceId,
      });
    }

    // Per QQ API v2 docs: business errors may still return HTTP 200 with body.code
    const businessCode =
      typeof body.code === "number"
        ? body.code
        : typeof body.err_code === "number"
          ? body.err_code
          : undefined;

    if (!response.ok || (businessCode !== undefined && businessCode !== 0)) {
      const hint =
        businessCode !== undefined && QQ_TOKEN_ERROR_CODES[businessCode]
          ? QQ_TOKEN_ERROR_CODES[businessCode]
          : typeof body.message === "string"
            ? body.message
            : `HTTP ${response.status}`;
      throw new QQApiError(hint, {
        statusCode: response.status,
        errCode: businessCode,
        traceId: (typeof body.trace_id === "string" ? body.trace_id : undefined) ?? traceId,
      });
    }

    const accessToken = typeof body.access_token === "string" ? body.access_token : "";
    const expiresIn = Number(body.expires_in ?? 7200);
    if (!accessToken || !Number.isFinite(expiresIn) || expiresIn <= 0) {
      throw new QQApiError("QQ 接口未返回有效的 access_token 或 expires_in", {
        statusCode: response.status,
        traceId,
      });
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + expiresIn * 1000).toISOString();
    this.repo.updateBotRuntime(bot.id, {
      cachedAccessToken: accessToken,
      tokenExpiresAt: expiresAt,
      tokenLastRefreshedAt: now.toISOString(),
      lastError: null,
      lastTraceId: traceId ?? null,
    });

    return {
      accessToken,
      expiresIn,
      expiresAt,
      fromCache: false,
      latencyMs,
    };
  }

  async requestOpenApi<T>(
    bot: QQBotRow,
    path: string,
    opts: { method?: string; body?: unknown; accessToken?: string } = {},
  ): Promise<{ data: T; latencyMs: number; traceId?: string }> {
    const token = opts.accessToken ?? (await this.getAccessToken(bot)).accessToken;
    const baseUrl = this.getApiBaseUrl(bot).replace(/\/+$/, "");
    const url = `${baseUrl}${path.startsWith("/") ? path : `/${path}`}`;
    const started = Date.now();

    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        method: opts.method ?? "GET",
        headers: {
          Authorization: `QQBot ${token}`,
          "Content-Type": "application/json; charset=utf-8",
        },
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        signal: AbortSignal.timeout(10_000),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "网络请求失败";
      throw new QQApiError(`调用 QQ OpenAPI 失败 (${path}): ${msg}`, { statusCode: 0 });
    }

    const latencyMs = Date.now() - started;
    const headerTraceId = response.headers.get("x-tps-trace-id") ?? undefined;
    const rawText = await response.text();
    let parsed: Record<string, unknown> = {};
    if (rawText) {
      try {
        parsed = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        throw new QQApiError(`QQ OpenAPI 返回非 JSON 响应 (HTTP ${response.status})`, {
          statusCode: response.status,
          traceId: headerTraceId,
        });
      }
    }

    const traceId = (typeof parsed.trace_id === "string" ? parsed.trace_id : undefined) ?? headerTraceId;
    const errCode =
      typeof parsed.err_code === "number"
        ? parsed.err_code
        : typeof parsed.code === "number"
          ? parsed.code
          : undefined;

    if (!response.ok || (errCode !== undefined && errCode !== 0)) {
      const message =
        typeof parsed.message === "string" && parsed.message
          ? parsed.message
          : `QQ OpenAPI 调用失败 (HTTP ${response.status})`;
      throw new QQApiError(message, {
        statusCode: response.status,
        errCode,
        traceId,
      });
    }

    return {
      data: parsed as T,
      latencyMs,
      traceId,
    };
  }

  async requestOpenApiMultipart<T>(
    bot: QQBotRow,
    path: string,
    formData: FormData,
    opts: { accessToken?: string } = {},
  ): Promise<{ data: T; latencyMs: number; traceId?: string }> {
    const token = opts.accessToken ?? (await this.getAccessToken(bot)).accessToken;
    const baseUrl = this.getApiBaseUrl(bot).replace(/\/+$/, "");
    const url = `${baseUrl}${path.startsWith("/") ? path : `/${path}`}`;
    const started = Date.now();

    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        method: "POST",
        headers: {
          Authorization: `QQBot ${token}`,
        },
        body: formData,
        signal: AbortSignal.timeout(25_000),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "网络请求失败";
      throw new QQApiError(`调用 QQ OpenAPI 上传失败 (${path}): ${msg}`, { statusCode: 0 });
    }

    const latencyMs = Date.now() - started;
    const headerTraceId = response.headers.get("x-tps-trace-id") ?? undefined;
    const rawText = await response.text();
    let parsed: Record<string, unknown> = {};
    if (rawText) {
      try {
        parsed = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        throw new QQApiError(`QQ OpenAPI 返回非 JSON 响应 (HTTP ${response.status})`, {
          statusCode: response.status,
          traceId: headerTraceId,
        });
      }
    }

    const traceId = (typeof parsed.trace_id === "string" ? parsed.trace_id : undefined) ?? headerTraceId;
    const errCode =
      typeof parsed.err_code === "number"
        ? parsed.err_code
        : typeof parsed.code === "number"
          ? parsed.code
          : undefined;

    if (!response.ok || (errCode !== undefined && errCode !== 0)) {
      const message =
        typeof parsed.message === "string" && parsed.message
          ? parsed.message
          : `QQ OpenAPI 上传调用失败 (HTTP ${response.status})`;
      throw new QQApiError(message, {
        statusCode: response.status,
        errCode,
        traceId,
      });
    }

    return {
      data: parsed as T,
      latencyMs,
      traceId,
    };
  }

  async fetchBotProfile(bot: QQBotRow, accessToken?: string) {
    return this.requestOpenApi<QQBotProfile>(bot, "/users/@me", { accessToken });
  }

  async fetchGatewayBot(bot: QQBotRow, accessToken?: string) {
    return this.requestOpenApi<QQGatewayBotInfo>(bot, "/gateway/bot", { accessToken });
  }

  async uploadC2CMedia(
    bot: QQBotRow,
    openId: string,
    payload: {
      file_type: 1 | 2 | 3 | 4;
      file_name?: string;
      file_data?: string;
      url?: string;
      srv_send_msg?: boolean;
    },
  ) {
    return this.requestOpenApi<{
      file_uuid?: string;
      file_info: string;
      ttl?: number;
      id?: string;
    }>(bot, `/v2/users/${encodeURIComponent(openId)}/files`, {
      method: "POST",
      body: {
        file_type: payload.file_type,
        srv_send_msg: payload.srv_send_msg ?? false,
        ...(payload.file_name ? { file_name: payload.file_name } : {}),
        ...(payload.file_data ? { file_data: payload.file_data } : {}),
        ...(payload.url ? { url: payload.url } : {}),
      },
    });
  }

  async uploadGroupMedia(
    bot: QQBotRow,
    groupOpenId: string,
    payload: {
      file_type: 1 | 2 | 3 | 4;
      file_name?: string;
      file_data?: string;
      url?: string;
      srv_send_msg?: boolean;
    },
  ) {
    return this.requestOpenApi<{
      file_uuid?: string;
      file_info: string;
      ttl?: number;
      id?: string;
    }>(bot, `/v2/groups/${encodeURIComponent(groupOpenId)}/files`, {
      method: "POST",
      body: {
        file_type: payload.file_type,
        srv_send_msg: payload.srv_send_msg ?? false,
        ...(payload.file_name ? { file_name: payload.file_name } : {}),
        ...(payload.file_data ? { file_data: payload.file_data } : {}),
        ...(payload.url ? { url: payload.url } : {}),
      },
    });
  }

  async sendC2CMessage(
    bot: QQBotRow,
    openId: string,
    payload: {
      content?: string;
      msg_type?: number;
      media?: { file_info: string };
      msg_id?: string;
      event_id?: string;
      msg_seq?: number;
    },
  ) {
    return this.requestOpenApi<{ id: string; timestamp: string }>(
      bot,
      `/v2/users/${encodeURIComponent(openId)}/messages`,
      {
        method: "POST",
        body: {
          content: payload.content ?? "",
          msg_type: payload.msg_type ?? 0,
          ...(payload.media ? { media: payload.media } : {}),
          ...(payload.msg_id ? { msg_id: payload.msg_id } : {}),
          ...(payload.event_id ? { event_id: payload.event_id } : {}),
          msg_seq: payload.msg_seq ?? 1,
        },
      },
    );
  }

  async sendGroupMessage(
    bot: QQBotRow,
    groupOpenId: string,
    payload: {
      content?: string;
      msg_type?: number;
      media?: { file_info: string };
      msg_id?: string;
      event_id?: string;
      msg_seq?: number;
    },
  ) {
    return this.requestOpenApi<{ id: string; timestamp: string }>(
      bot,
      `/v2/groups/${encodeURIComponent(groupOpenId)}/messages`,
      {
        method: "POST",
        body: {
          content: payload.content ?? "",
          msg_type: payload.msg_type ?? 0,
          ...(payload.media ? { media: payload.media } : {}),
          ...(payload.msg_id ? { msg_id: payload.msg_id } : {}),
          ...(payload.event_id ? { event_id: payload.event_id } : {}),
          msg_seq: payload.msg_seq ?? 1,
        },
      },
    );
  }

  async sendChannelMessage(
    bot: QQBotRow,
    channelId: string,
    payload: { content: string; msg_id?: string; image?: string },
  ) {
    return this.requestOpenApi<{ id: string; timestamp: string }>(
      bot,
      `/channels/${encodeURIComponent(channelId)}/messages`,
      {
        method: "POST",
        body: payload,
      },
    );
  }

  async sendC2CImage(
    bot: QQBotRow,
    openId: string,
    imageBuffer: Buffer,
    opts: {
      caption?: string;
      fileName?: string;
      msgId?: string;
      msgSeq?: number;
      fallbackImageUrl?: string;
    } = {},
  ) {
    const fileName = opts.fileName ?? "channel-monitoring.png";
    let fileInfo = "";
    try {
      const upload = await this.uploadC2CMedia(bot, openId, {
        file_type: 1,
        file_name: fileName,
        file_data: imageBuffer.toString("base64"),
        srv_send_msg: false,
      });
      fileInfo = upload.data.file_info;
    } catch (err) {
      if (!opts.fallbackImageUrl) throw err;
      const upload = await this.uploadC2CMedia(bot, openId, {
        file_type: 1,
        url: opts.fallbackImageUrl,
        srv_send_msg: false,
      });
      fileInfo = upload.data.file_info;
    }

    if (!fileInfo) {
      throw new QQApiError("QQ 单聊富媒体上传未返回有效的 file_info", { statusCode: 502 });
    }

    return this.sendC2CMessage(bot, openId, {
      content: opts.caption ?? "",
      msg_type: 7,
      media: { file_info: fileInfo },
      msg_id: opts.msgId,
      msg_seq: opts.msgSeq ?? 1,
    });
  }

  async sendGroupImage(
    bot: QQBotRow,
    groupOpenId: string,
    imageBuffer: Buffer,
    opts: {
      caption?: string;
      fileName?: string;
      msgId?: string;
      msgSeq?: number;
      fallbackImageUrl?: string;
    } = {},
  ) {
    const fileName = opts.fileName ?? "channel-monitoring.png";
    let fileInfo = "";
    try {
      const upload = await this.uploadGroupMedia(bot, groupOpenId, {
        file_type: 1,
        file_name: fileName,
        file_data: imageBuffer.toString("base64"),
        srv_send_msg: false,
      });
      fileInfo = upload.data.file_info;
    } catch (err) {
      if (!opts.fallbackImageUrl) throw err;
      const upload = await this.uploadGroupMedia(bot, groupOpenId, {
        file_type: 1,
        url: opts.fallbackImageUrl,
        srv_send_msg: false,
      });
      fileInfo = upload.data.file_info;
    }

    if (!fileInfo) {
      throw new QQApiError("QQ 群聊富媒体上传未返回有效的 file_info", { statusCode: 502 });
    }

    return this.sendGroupMessage(bot, groupOpenId, {
      content: opts.caption ?? "",
      msg_type: 7,
      media: { file_info: fileInfo },
      msg_id: opts.msgId,
      msg_seq: opts.msgSeq ?? 1,
    });
  }

  async sendChannelImage(
    bot: QQBotRow,
    channelId: string,
    imageBuffer: Buffer,
    opts: { caption?: string; fileName?: string; msgId?: string } = {},
  ) {
    const form = new FormData();
    form.append(
      "file_image",
      new Blob([Uint8Array.from(imageBuffer)], { type: "image/png" }),
      opts.fileName ?? "channel-monitoring.png",
    );
    if (opts.caption) {
      form.append("content", opts.caption);
    }
    if (opts.msgId) {
      form.append("msg_id", opts.msgId);
    }
    return this.requestOpenApiMultipart<{ id: string; timestamp?: string }>(
      bot,
      `/channels/${encodeURIComponent(channelId)}/messages`,
      form,
    );
  }

  async sendGuildDirectImage(
    bot: QQBotRow,
    guildId: string,
    imageBuffer: Buffer,
    opts: { caption?: string; fileName?: string; msgId?: string } = {},
  ) {
    const form = new FormData();
    form.append(
      "file_image",
      new Blob([Uint8Array.from(imageBuffer)], { type: "image/png" }),
      opts.fileName ?? "channel-monitoring.png",
    );
    if (opts.caption) {
      form.append("content", opts.caption);
    }
    if (opts.msgId) {
      form.append("msg_id", opts.msgId);
    }
    return this.requestOpenApiMultipart<{ id: string; timestamp?: string }>(
      bot,
      `/dms/${encodeURIComponent(guildId)}/messages`,
      form,
    );
  }

  async sendTargetImage(
    bot: QQBotRow,
    target: { targetType: "group" | "c2c" | "channel" | "dms"; targetId: string },
    imageBuffer: Buffer,
    opts: {
      caption?: string;
      fileName?: string;
      msgId?: string;
      msgSeq?: number;
      fallbackImageUrl?: string;
    } = {},
  ) {
    switch (target.targetType) {
      case "group":
        return this.sendGroupImage(bot, target.targetId, imageBuffer, opts);
      case "c2c":
        return this.sendC2CImage(bot, target.targetId, imageBuffer, opts);
      case "channel":
        return this.sendChannelImage(bot, target.targetId, imageBuffer, opts);
      case "dms":
        return this.sendGuildDirectImage(bot, target.targetId, imageBuffer, opts);
    }
  }

  async testBotConnectivity(botId: string): Promise<QQConnectivityReport> {
    const bot = this.repo.findBotRowById(botId);
    if (!bot) {
      throw new Error("Bot not found");
    }

    const settings = this.repo.getSettings();
    const apiBaseUrl = this.getApiBaseUrl(bot);
    const steps: QQDiagnosticStep[] = [];

    // Step 1: Fetch Access Token
    let tokenResult: QQAccessTokenResult;
    try {
      tokenResult = await this.getAccessToken(bot, true);
      steps.push({
        step: "access_token",
        label: "获取 OAuth2 AccessToken",
        ok: true,
        latencyMs: tokenResult.latencyMs,
        message: `成功换取访问凭证，有效期 ${tokenResult.expiresIn} 秒`,
        data: {
          expiresIn: tokenResult.expiresIn,
          expiresAt: tokenResult.expiresAt,
        },
      });
    } catch (err) {
      const apiErr = err instanceof QQApiError ? err : null;
      const message = err instanceof Error ? err.message : "获取 AccessToken 失败";
      steps.push({
        step: "access_token",
        label: "获取 OAuth2 AccessToken",
        ok: false,
        latencyMs: 0,
        message,
        errCode: apiErr?.errCode,
        traceId: apiErr?.traceId,
      });
      this.repo.updateBotRuntime(bot.id, {
        lastError: message,
        lastTraceId: apiErr?.traceId ?? null,
        connectionStatus: "error",
      });
      return {
        ok: false,
        testedAt: new Date().toISOString(),
        environment: bot.environment,
        apiBaseUrl,
        tokenEndpoint: settings.tokenEndpoint,
        steps,
      };
    }

    // Step 2: Fetch Bot Profile (/users/@me)
    let profileOk = false;
    try {
      const profileRes = await this.fetchBotProfile(bot, tokenResult.accessToken);
      profileOk = true;
      this.repo.updateBotRuntime(bot.id, {
        botUin: profileRes.data.id ?? null,
        botUsername: profileRes.data.username ?? null,
        botAvatar: profileRes.data.avatar ?? null,
        lastError: null,
        lastTraceId: profileRes.traceId ?? null,
        connectionStatus:
          bot.connection_mode === "webhook" && bot.enabled === 1
            ? "webhook_ready"
            : bot.connection_status === "error"
              ? "disconnected"
              : bot.connection_status,
      });
      steps.push({
        step: "bot_profile",
        label: "校验机器人身份 (GET /users/@me)",
        ok: true,
        latencyMs: profileRes.latencyMs,
        traceId: profileRes.traceId,
        message: `已验证机器人：${profileRes.data.username || "未命名"} (ID: ${profileRes.data.id})`,
        data: {
          id: profileRes.data.id,
          username: profileRes.data.username,
          avatar: profileRes.data.avatar,
        },
      });
    } catch (err) {
      const apiErr = err instanceof QQApiError ? err : null;
      const message = err instanceof Error ? err.message : "查询机器人信息失败";
      steps.push({
        step: "bot_profile",
        label: "校验机器人身份 (GET /users/@me)",
        ok: false,
        latencyMs: 0,
        message,
        errCode: apiErr?.errCode,
        traceId: apiErr?.traceId,
      });
      this.repo.updateBotRuntime(bot.id, {
        lastError: message,
        lastTraceId: apiErr?.traceId ?? null,
      });
    }

    // Step 3: Fetch Gateway Info (/gateway/bot)
    let gatewayOk = false;
    try {
      const gwRes = await this.fetchGatewayBot(bot, tokenResult.accessToken);
      gatewayOk = true;
      steps.push({
        step: "gateway_bot",
        label: "获取 WSS 接入点与分片配额 (GET /gateway/bot)",
        ok: true,
        latencyMs: gwRes.latencyMs,
        traceId: gwRes.traceId,
        message: `网关就绪：${gwRes.data.url}（建议分片 ${gwRes.data.shards}）`,
        data: {
          url: gwRes.data.url,
          shards: gwRes.data.shards,
          sessionStartLimit: gwRes.data.session_start_limit,
        },
      });
    } catch (err) {
      const apiErr = err instanceof QQApiError ? err : null;
      const message = err instanceof Error ? err.message : "获取 WSS 接入点失败";
      steps.push({
        step: "gateway_bot",
        label: "获取 WSS 接入点与分片配额 (GET /gateway/bot)",
        ok: false,
        latencyMs: 0,
        message,
        errCode: apiErr?.errCode,
        traceId: apiErr?.traceId,
      });
    }

    return {
      ok: profileOk && gatewayOk,
      testedAt: new Date().toISOString(),
      environment: bot.environment,
      apiBaseUrl,
      tokenEndpoint: settings.tokenEndpoint,
      steps,
    };
  }
}
