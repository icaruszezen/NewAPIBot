import WebSocket from "ws";
import type { Repository } from "../db/repositories.js";
import type { ChannelMonitorService } from "../monitor/monitorService.js";
import type { QQBotApiClient } from "./client.js";
import { QQ_OPCODES, QQ_WS_CLOSE_CODES } from "./constants.js";
import { dispatchIncomingQQEvent, summarizeQQEvent, type QQDispatchPayload } from "./eventProcessor.js";

interface ManagedSocket {
  botId: string;
  ws: WebSocket | null;
  heartbeatTimer: NodeJS.Timeout | null;
  reconnectTimer: NodeJS.Timeout | null;
  lastHeartbeatSentAt: number | null;
  sessionId: string | null;
  lastSeq: number | null;
  shouldResume: boolean;
  stopped: boolean;
  backoffMs: number;
}

export class QQGatewayManager {
  private readonly connections = new Map<string, ManagedSocket>();
  private tokenRefreshTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly repo: Repository,
    private readonly client: QQBotApiClient,
    private readonly monitorService?: ChannelMonitorService,
  ) {}

  startBackgroundLoops(): void {
    // Auto-connect enabled WebSocket-mode bots
    const bots = this.repo.listBotRows();
    for (const bot of bots) {
      if (bot.enabled === 1 && bot.connection_mode === "websocket") {
        void this.connectBot(bot.id);
      }
    }

    // Periodic AccessToken refresher (checks every 60s, refreshes tokens expiring within 120s)
    this.tokenRefreshTimer = setInterval(() => {
      void this.refreshExpiringTokens();
    }, 60_000);
    this.tokenRefreshTimer.unref();
  }

  private async refreshExpiringTokens(): Promise<void> {
    const bots = this.repo.listBotRows();
    const now = Date.now();
    for (const bot of bots) {
      if (bot.enabled !== 1 || !bot.token_expires_at) continue;
      const expiresAt = new Date(bot.token_expires_at).getTime();
      if (expiresAt - now <= 120_000) {
        try {
          await this.client.getAccessToken(bot, true);
        } catch {
          // Recorded on bot runtime by client or ignored until next cycle
        }
      }
    }
  }

  async connectBot(botId: string): Promise<void> {
    const bot = this.repo.findBotRowById(botId);
    if (!bot) throw new Error("Bot 不存在");
    if (bot.connection_mode !== "websocket") {
      throw new Error("当前 Bot 处于 Webhook 回调模式，请先切换为 WebSocket 模式");
    }

    this.disconnectBot(botId, false);

    const state: ManagedSocket = {
      botId,
      ws: null,
      heartbeatTimer: null,
      reconnectTimer: null,
      lastHeartbeatSentAt: null,
      sessionId: bot.ws_session_id,
      lastSeq: bot.ws_last_seq,
      shouldResume: false,
      stopped: false,
      backoffMs: 2000,
    };
    this.connections.set(botId, state);

    await this.openSocket(state);
  }

  private async openSocket(state: ManagedSocket): Promise<void> {
    if (state.stopped) return;
    const bot = this.repo.findBotRowById(state.botId);
    if (!bot || bot.enabled !== 1 || bot.connection_mode !== "websocket") {
      this.disconnectBot(state.botId, true);
      return;
    }

    this.repo.updateBotRuntime(bot.id, {
      connectionStatus: "connecting",
      lastError: null,
    });

    let accessToken: string;
    let gatewayUrl: string;
    try {
      const tokenRes = await this.client.getAccessToken(bot);
      accessToken = tokenRes.accessToken;
      const gwRes = await this.client.fetchGatewayBot(bot, accessToken);
      gatewayUrl = gwRes.data.url;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "获取 WebSocket 网关地址失败";
      this.repo.updateBotRuntime(bot.id, {
        connectionStatus: "error",
        lastError: msg,
      });
      this.scheduleReconnect(state, false);
      return;
    }

    const ws = new WebSocket(gatewayUrl);
    state.ws = ws;

    ws.on("message", (raw) => {
      if (state.stopped) return;
      try {
        const payload = JSON.parse(raw.toString("utf8")) as QQDispatchPayload;
        void this.handleGatewayPayload(state, accessToken, payload).catch((err) => {
          const message = err instanceof Error ? err.message : "WebSocket 事件处理异常";
          this.repo.updateBotRuntime(state.botId, { lastError: `事件处理异常: ${message}` });
        });
      } catch {
        // Ignore malformed frame
      }
    });

    ws.on("close", (code, reasonBuf) => {
      this.clearHeartbeat(state);
      if (state.stopped) return;

      const reason = reasonBuf.toString("utf8");
      const known = QQ_WS_CLOSE_CODES[code];
      const errMsg = known
        ? `WebSocket 关闭 (${code}): ${known.message}`
        : `WebSocket 连接断开 (${code}${reason ? `: ${reason}` : ""})`;

      this.repo.updateBotRuntime(state.botId, {
        connectionStatus: known && !known.canIdentify && !known.canResume ? "error" : "disconnected",
        lastError: errMsg,
      });

      if (known && !known.canIdentify && !known.canResume) {
        // Fatal error (4014 unauthorized intents, 4914/4915 banned/delisted) — stop reconnecting
        state.stopped = true;
        return;
      }

      const canResume = known ? known.canResume : code === 4009;
      this.scheduleReconnect(state, canResume && Boolean(state.sessionId));
    });

    ws.on("error", (err) => {
      if (state.stopped) return;
      this.repo.updateBotRuntime(state.botId, {
        connectionStatus: "error",
        lastError: `WebSocket 错误: ${err.message}`,
      });
    });
  }

  private async handleGatewayPayload(
    state: ManagedSocket,
    accessToken: string,
    payload: QQDispatchPayload,
  ): Promise<void> {
    const bot = this.repo.findBotRowById(state.botId);
    if (!bot) return;

    if (typeof payload.s === "number") {
      state.lastSeq = payload.s;
    }

    switch (payload.op) {
      case QQ_OPCODES.HELLO: {
        const interval = Number(payload.d?.heartbeat_interval ?? 45_000);
        this.startHeartbeat(state, interval);
        if (state.shouldResume && state.sessionId && state.lastSeq !== null) {
          state.ws?.send(
            JSON.stringify({
              op: QQ_OPCODES.RESUME,
              d: {
                token: `QQBot ${accessToken}`,
                session_id: state.sessionId,
                seq: state.lastSeq,
              },
            }),
          );
        } else {
          state.ws?.send(
            JSON.stringify({
              op: QQ_OPCODES.IDENTIFY,
              d: {
                token: `QQBot ${accessToken}`,
                intents: bot.intents,
                shard: [bot.shard_index, bot.shard_count],
                properties: {
                  $os: process.platform,
                  $browser: "NewAPIBot",
                  $device: "NewAPIBot",
                },
              },
            }),
          );
        }
        break;
      }

      case QQ_OPCODES.HEARTBEAT_ACK: {
        const latencyMs = state.lastHeartbeatSentAt ? Date.now() - state.lastHeartbeatSentAt : null;
        this.repo.updateBotRuntime(bot.id, {
          wsLatencyMs: latencyMs,
          wsLastSeq: state.lastSeq,
        });
        break;
      }

      case QQ_OPCODES.RECONNECT: {
        state.shouldResume = true;
        state.ws?.close(4009, "Server requested reconnect");
        break;
      }

      case QQ_OPCODES.INVALID_SESSION: {
        state.sessionId = null;
        state.lastSeq = null;
        state.shouldResume = false;
        state.ws?.close(4006, "Invalid session");
        break;
      }

      case QQ_OPCODES.DISPATCH: {
        const eventType = payload.t ?? "UNKNOWN";
        const now = new Date().toISOString();

        if (eventType === "READY") {
          state.backoffMs = 2000;
          state.sessionId =
            typeof payload.d?.session_id === "string" ? payload.d.session_id : state.sessionId;
          const user = payload.d?.user as Record<string, unknown> | undefined;
          this.repo.updateBotRuntime(bot.id, {
            connectionStatus: "connected",
            lastError: null,
            wsSessionId: state.sessionId,
            wsLastSeq: state.lastSeq,
            lastEventAt: now,
            botUin: typeof user?.id === "string" ? user.id : bot.bot_uin,
            botUsername: typeof user?.username === "string" ? user.username : bot.bot_username,
          });
        } else if (eventType === "RESUMED") {
          state.backoffMs = 2000;
          this.repo.updateBotRuntime(bot.id, {
            connectionStatus: "connected",
            lastError: null,
            wsLastSeq: state.lastSeq,
            lastEventAt: now,
          });
        } else {
          this.repo.updateBotRuntime(bot.id, {
            wsLastSeq: state.lastSeq,
            lastEventAt: now,
          });
        }

        const baseSummary = summarizeQQEvent(eventType, payload.d);
        const eventLogId = this.repo.insertEventLog({
          botId: bot.id,
          source: "websocket",
          opCode: payload.op,
          eventType,
          eventId: payload.id ?? null,
          signatureValid: null,
          status: "ok",
          summary: baseSummary,
          payload,
        });

        await dispatchIncomingQQEvent({
          bot,
          payload,
          client: this.client,
          repo: this.repo,
          monitorService: this.monitorService,
          eventLogId,
          baseSummary,
        });
        break;
      }
    }
  }

  private startHeartbeat(state: ManagedSocket, intervalMs: number): void {
    this.clearHeartbeat(state);
    state.heartbeatTimer = setInterval(() => {
      if (state.ws && state.ws.readyState === WebSocket.OPEN) {
        state.lastHeartbeatSentAt = Date.now();
        state.ws.send(
          JSON.stringify({
            op: QQ_OPCODES.HEARTBEAT,
            d: state.lastSeq,
          }),
        );
      }
    }, Math.max(intervalMs, 5_000));
    state.heartbeatTimer.unref();
  }

  private clearHeartbeat(state: ManagedSocket): void {
    if (state.heartbeatTimer) {
      clearInterval(state.heartbeatTimer);
      state.heartbeatTimer = null;
    }
  }

  private scheduleReconnect(state: ManagedSocket, shouldResume: boolean): void {
    if (state.stopped) return;
    if (state.reconnectTimer) {
      clearTimeout(state.reconnectTimer);
    }
    state.shouldResume = shouldResume;
    const delay = state.backoffMs;
    state.backoffMs = Math.min(state.backoffMs * 2, 60_000);
    state.reconnectTimer = setTimeout(() => {
      void this.openSocket(state);
    }, delay);
    state.reconnectTimer.unref();
  }

  disconnectBot(botId: string, markDisconnected = true): void {
    const state = this.connections.get(botId);
    if (state) {
      state.stopped = true;
      this.clearHeartbeat(state);
      if (state.reconnectTimer) {
        clearTimeout(state.reconnectTimer);
        state.reconnectTimer = null;
      }
      if (state.ws) {
        try {
          state.ws.close(1000, "Disconnected by admin");
        } catch {
          // Ignore close errors
        }
        state.ws = null;
      }
      this.connections.delete(botId);
    }

    if (markDisconnected) {
      const bot = this.repo.findBotRowById(botId);
      if (bot && bot.connection_mode === "websocket") {
        this.repo.updateBotRuntime(botId, {
          connectionStatus: "disconnected",
          wsLatencyMs: null,
        });
      }
    }
  }

  shutdownAll(): void {
    if (this.tokenRefreshTimer) {
      clearInterval(this.tokenRefreshTimer);
      this.tokenRefreshTimer = null;
    }
    for (const botId of Array.from(this.connections.keys())) {
      this.disconnectBot(botId, false);
    }
  }
}
