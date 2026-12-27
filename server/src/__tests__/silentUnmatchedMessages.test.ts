import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { WebSocketServer } from "ws";
import { createApp, type AppInstance } from "../app.js";
import type { FetchLike } from "../qq/client.js";
import { signQQWebhookPayload } from "../qq/crypto.js";
import { dispatchIncomingQQEvent, type QQDispatchPayload } from "../qq/eventProcessor.js";

function buildMinimalMonitorResponse() {
  const windowStartTs = Math.floor(Date.now() / 1000) - 47 * 300;
  return {
    success: true,
    message: "",
    data: {
      enabled: true,
      show_cache_rate: true,
      sample_window_seconds: 300,
      beat_limit: 48,
      window_start_ts: windowStartTs,
      monitors: [
        {
          id: "mon_1",
          name: "OpenAI 监控",
          icon: "OpenAI",
          status: "up",
          avg_ttft_ms: 820,
          uptime: 99.9,
          cache_rate: 85.4,
          beats: [{ ts: windowStartTs + 47 * 300, status: 1, success_rate: 100 }],
        },
      ],
    },
  };
}

describe("Silent Handling for Non-Matching QQ Conversations", () => {
  let tmpDir: string;
  let instance: AppInstance | null = null;

  afterEach(() => {
    instance?.close();
    instance = null;
    if (tmpDir && fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  function setupTestEnv() {
    const outgoingRequests: Array<{ url: string; method: string; bodyText?: string }> = [];

    const mockFetch: FetchLike = async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = init?.method ?? "GET";
      const bodyText = typeof init?.body === "string" ? init.body : undefined;
      outgoingRequests.push({ url, method, bodyText });

      if (url === "https://esa.ezaigc.cn/api/channel-monitoring/status") {
        return new Response(JSON.stringify(buildMinimalMonitorResponse()), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url === "https://esa.ezaigc.cn/api/status") {
        return new Response(
          JSON.stringify({ success: true, data: { system_name: "AIGC Pro", version: "v1.0.0" } }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/app/getAppAccessToken")) {
        return new Response(
          JSON.stringify({ access_token: "mock_silent_test_token", expires_in: 7200 }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/files")) {
        return new Response(
          JSON.stringify({ file_uuid: "uuid_1", file_info: "file_info_abc", ttl: 3600 }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/messages")) {
        return new Response(
          JSON.stringify({ id: `msg_reply_${outgoingRequests.length}`, timestamp: new Date().toISOString() }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      return new Response("Not Found", { status: 404 });
    };

    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "newapibot-silent-test-"));
    instance = createApp({
      config: {
        dataDir: tmpDir,
        databasePath: path.join(tmpDir, "test.db"),
        adminUsername: "admin",
        adminPassword: "AdminPassword2026",
        enableBackgroundWorkers: false,
        webDistDir: path.join(tmpDir, "nonexistent-web"),
      },
      fetchImpl: mockFetch,
    });

    const bot = instance.repo.createBot({
      name: "静默测试 Bot",
      appId: "102099887",
      clientSecret: "DG5g3B4j9X2KOErG",
      environment: "production",
      connectionMode: "websocket",
      enabled: true,
      intents: 1 << 25,
      shardIndex: 0,
      shardCount: 1,
      autoReplyEnabled: false,
      autoReplyKeyword: "/ping",
      autoReplyText: "pong!",
    });

    const task = instance.repo.createChannelMonitorTask({
      name: "AIGC 渠道监控",
      botId: bot.id,
      monitorPageUrl: "https://esa.ezaigc.cn/channel-monitoring",
      apiEndpointUrl: "https://esa.ezaigc.cn/api/channel-monitoring/status",
      enabled: true,
      imageTheme: "light",
      columns: 2,
      onlyAbnormal: false,
      includeTextSummary: false,
      keywordTriggerEnabled: true,
      triggerKeywordsText: "渠道监控, 渠道状态, /monitor",
      keywordMatchMode: "contains",
      keywordCooldownSeconds: 30,
      keywordScope: "all",
      scheduleEnabled: false,
      scheduleType: "interval",
      scheduleIntervalMinutes: 60,
      scheduleCron: "0 */1 * * *",
      scheduleTimezone: "Asia/Shanghai",
      scheduleOnlyOnAlert: false,
      nextRunAt: null,
      targets: [
        {
          id: "tgt_1",
          targetType: "group",
          targetId: "GRP_ALLOWED_1",
          label: "允许群",
          enabled: true,
        },
      ],
    });

    return { ...instance, bot, task, outgoingRequests };
  }

  it("sends zero replies and zero external requests for all unmatched chat message types", async () => {
    const { repo, qqClient, monitorService, bot, outgoingRequests } = setupTestEnv();

    const unmatchedPayloads: Array<{ payload: QQDispatchPayload; expectedReason: string }> = [
      {
        payload: {
          op: 0,
          t: "C2C_MESSAGE_CREATE",
          d: { id: "m1", content: "你好", author: { user_openid: "USER_1", bot: false } },
        },
        expectedReason: "unmatched_silent",
      },
      {
        payload: {
          op: 0,
          t: "GROUP_AT_MESSAGE_CREATE",
          d: { id: "m2", content: "<@!102099887> 今天天气怎么样", group_openid: "GRP_1" },
        },
        expectedReason: "unmatched_silent",
      },
      {
        payload: {
          op: 0,
          t: "GROUP_AT_MESSAGE_CREATE",
          d: { id: "m3", content: "<@!102099887>   ", group_openid: "GRP_1" },
        },
        expectedReason: "empty_content",
      },
      {
        payload: {
          op: 0,
          t: "GROUP_MESSAGE_CREATE",
          d: { id: "m4", content: "大家晚上好", group_openid: "GRP_1" },
        },
        expectedReason: "unmatched_silent",
      },
      {
        payload: {
          op: 0,
          t: "AT_MESSAGE_CREATE",
          d: { id: "m5", content: "<@!102099887> 随便聊聊", channel_id: "CHN_1" },
        },
        expectedReason: "unmatched_silent",
      },
      {
        payload: {
          op: 0,
          t: "MESSAGE_CREATE",
          d: { id: "m6", content: "频道普通闲聊", channel_id: "CHN_1" },
        },
        expectedReason: "unmatched_silent",
      },
      {
        payload: {
          op: 0,
          t: "DIRECT_MESSAGE_CREATE",
          d: { id: "m7", content: "私信闲聊", guild_id: "GLD_1" },
        },
        expectedReason: "unmatched_silent",
      },
      {
        payload: {
          op: 0,
          t: "C2C_MESSAGE_CREATE",
          d: { id: "m8", content: "/ping", author: { user_openid: "USER_1", bot: false } },
        },
        expectedReason: "unmatched_silent",
      },
    ];

    for (const item of unmatchedPayloads) {
      const eventLogId = repo.insertEventLog({
        botId: bot.id,
        source: "websocket",
        opCode: 0,
        eventType: item.payload.t!,
        status: "ok",
        summary: "测试事件",
        payload: item.payload,
      });

      const outcome = await dispatchIncomingQQEvent({
        bot,
        payload: item.payload,
        client: qqClient,
        repo,
        monitorService,
        eventLogId,
        baseSummary: "测试事件",
      });

      expect(outcome).toMatchObject({ replied: false, reason: item.expectedReason });
    }

    expect(outgoingRequests).toHaveLength(0);

    const logs = repo.listEventLogs({ botId: bot.id, limit: 20, offset: 0 }).items;
    expect(logs.every((l) => l.summary.includes("静默不回复"))).toBe(true);
  });

  it("ignores bot-authored messages, disabled bots, disabled tasks, out-of-scope targets, and cooldown repeats silently", async () => {
    const { repo, qqClient, monitorService, bot, task, outgoingRequests } = setupTestEnv();

    // 1) Bot-authored message containing trigger keyword must NOT reply
    const botAuthorOutcome = await dispatchIncomingQQEvent({
      bot,
      payload: {
        op: 0,
        t: "C2C_MESSAGE_CREATE",
        d: { id: "mb1", content: "渠道监控", author: { user_openid: "BOT_SELF", bot: true } },
      },
      client: qqClient,
      repo,
      monitorService,
    });
    expect(botAuthorOutcome).toEqual({ replied: false, reason: "bot_author" });
    expect(outgoingRequests).toHaveLength(0);

    // 2) Targets-only scope rejects non-whitelisted group silently
    repo.updateChannelMonitorTask(task.id, { keywordScope: "targets_only" });
    const outOfScopeOutcome = await dispatchIncomingQQEvent({
      bot,
      payload: {
        op: 0,
        t: "GROUP_AT_MESSAGE_CREATE",
        d: { id: "mb2", content: "渠道监控", group_openid: "GRP_NOT_IN_LIST" },
      },
      client: qqClient,
      repo,
      monitorService,
    });
    expect(outOfScopeOutcome).toEqual({ replied: false, reason: "unmatched_silent" });
    expect(outgoingRequests).toHaveLength(0);

    // 3) Disabled keyword trigger ignores keyword silently
    repo.updateChannelMonitorTask(task.id, { keywordScope: "all", keywordTriggerEnabled: false });
    const kwDisabledOutcome = await dispatchIncomingQQEvent({
      bot,
      payload: {
        op: 0,
        t: "GROUP_AT_MESSAGE_CREATE",
        d: { id: "mb3", content: "渠道监控", group_openid: "GRP_ALLOWED_1" },
      },
      client: qqClient,
      repo,
      monitorService,
    });
    expect(kwDisabledOutcome).toEqual({ replied: false, reason: "unmatched_silent" });
    expect(outgoingRequests).toHaveLength(0);

    // 4) Disabled monitor task ignores keyword silently
    repo.updateChannelMonitorTask(task.id, { keywordTriggerEnabled: true, enabled: false });
    const taskDisabledOutcome = await dispatchIncomingQQEvent({
      bot,
      payload: {
        op: 0,
        t: "GROUP_AT_MESSAGE_CREATE",
        d: { id: "mb4", content: "渠道监控", group_openid: "GRP_ALLOWED_1" },
      },
      client: qqClient,
      repo,
      monitorService,
    });
    expect(taskDisabledOutcome).toEqual({ replied: false, reason: "unmatched_silent" });
    expect(outgoingRequests).toHaveLength(0);

    // 5) Disabled bot ignores everything silently
    repo.updateChannelMonitorTask(task.id, { enabled: true });
    const disabledBot = repo.updateBot(bot.id, { enabled: false })!;
    const botDisabledOutcome = await dispatchIncomingQQEvent({
      bot: disabledBot,
      payload: {
        op: 0,
        t: "C2C_MESSAGE_CREATE",
        d: { id: "mb5", content: "渠道监控", author: { user_openid: "USER_1" } },
      },
      client: qqClient,
      repo,
      monitorService,
    });
    expect(botDisabledOutcome).toEqual({ replied: false, reason: "bot_disabled" });
    expect(outgoingRequests).toHaveLength(0);

    // 6) Re-enable bot & enable auto-reply with same keyword: cooldown repeat must stay silent and NOT fall through
    const activeBot = repo.updateBot(bot.id, {
      enabled: true,
      autoReplyEnabled: true,
      autoReplyKeyword: "渠道监控",
      autoReplyText: "fallback should not fire",
    })!;

    const firstHit = await dispatchIncomingQQEvent({
      bot: activeBot,
      payload: {
        op: 0,
        t: "C2C_MESSAGE_CREATE",
        d: { id: "mb6", content: "渠道监控", author: { user_openid: "USER_COOL" } },
      },
      client: qqClient,
      repo,
      monitorService,
    });
    expect(firstHit).toEqual({
      replied: true,
      feature: "channel_monitor",
      matchedKeyword: "渠道监控",
    });

    outgoingRequests.length = 0;
    const cooldownRepeat = await dispatchIncomingQQEvent({
      bot: activeBot,
      payload: {
        op: 0,
        t: "C2C_MESSAGE_CREATE",
        d: { id: "mb7", content: "渠道监控", author: { user_openid: "USER_COOL" } },
      },
      client: qqClient,
      repo,
      monitorService,
    });
    expect(cooldownRepeat).toEqual({
      replied: false,
      reason: "cooldown_skipped",
      matchedKeyword: "渠道监控",
    });
    expect(outgoingRequests).toHaveLength(0);
  });

  it("enforces exact keyword matching for optional bot auto-reply and stays silent on partial or unrelated messages", async () => {
    const { repo, qqClient, monitorService, bot, outgoingRequests } = setupTestEnv();
    const botWithPing = repo.updateBot(bot.id, {
      autoReplyEnabled: true,
      autoReplyKeyword: "/ping",
      autoReplyText: "pong!",
    })!;

    // Unrelated chat -> silent
    const casual = await dispatchIncomingQQEvent({
      bot: botWithPing,
      payload: {
        op: 0,
        t: "C2C_MESSAGE_CREATE",
        d: { id: "p1", content: "你好，请问在吗", author: { user_openid: "U1" } },
      },
      client: qqClient,
      repo,
      monitorService,
    });
    expect(casual).toEqual({ replied: false, reason: "unmatched_silent" });

    // Substring mention of /ping inside normal prose -> silent
    const partial = await dispatchIncomingQQEvent({
      bot: botWithPing,
      payload: {
        op: 0,
        t: "C2C_MESSAGE_CREATE",
        d: { id: "p2", content: "文档里写着 /ping 可以测试连通", author: { user_openid: "U1" } },
      },
      client: qqClient,
      repo,
      monitorService,
    });
    expect(partial).toEqual({ replied: false, reason: "unmatched_silent" });
    expect(outgoingRequests).toHaveLength(0);

    // Exact match (with mention + uppercase) -> replies once
    const exactHit = await dispatchIncomingQQEvent({
      bot: botWithPing,
      payload: {
        op: 0,
        t: "GROUP_AT_MESSAGE_CREATE",
        d: { id: "p3", content: "<@!102099887>   /PING  ", group_openid: "GRP_PING" },
      },
      client: qqClient,
      repo,
      monitorService,
    });
    expect(exactHit).toEqual({ replied: true, feature: "auto_reply", matchedKeyword: "/ping" });
    expect(outgoingRequests.filter((r) => r.url.endsWith("/messages"))).toHaveLength(1);
  });

  it("keeps Webhook endpoint silent for unmatched messages while still returning required OpCode 12 ACK", async () => {
    const { app, repo, bot, outgoingRequests } = setupTestEnv();

    const body = JSON.stringify({
      id: "evt_unmatched_wh",
      op: 0,
      s: 42,
      t: "C2C_MESSAGE_CREATE",
      d: {
        id: "msg_wh_1",
        content: "你好，今天吃什么",
        author: { user_openid: "USER_WH_1", bot: false },
      },
    });
    const ts = "1796573000";
    const sig = signQQWebhookPayload("DG5g3B4j9X2KOErG", ts, body);

    const res = await request(app)
      .post(`/api/qq/webhook/${bot.id}`)
      .set("Content-Type", "application/json")
      .set("X-Signature-Timestamp", ts)
      .set("X-Signature-Ed25519", sig)
      .send(body)
      .expect(200);

    expect(res.body).toEqual({ op: 12, d: 0 });

    await new Promise((r) => setTimeout(r, 250));
    expect(outgoingRequests).toHaveLength(0);

    const logs = repo.listEventLogs({ botId: bot.id, limit: 5, offset: 0 }).items;
    expect(logs[0]?.summary).toContain("未命中平台功能提示词，已静默不回复");
  });

  it("does not trigger chat replies for non-chat dispatch events", async () => {
    const { repo, qqClient, monitorService, bot, outgoingRequests } = setupTestEnv();

    for (const eventType of ["READY", "RESUMED", "FRIEND_ADD", "GROUP_ADD_ROBOT", "INTERACTION_CREATE"]) {
      const outcome = await dispatchIncomingQQEvent({
        bot,
        payload: { op: 0, t: eventType, d: { content: "渠道监控" } },
        client: qqClient,
        repo,
        monitorService,
      });
      expect(outcome).toEqual({ replied: false, reason: "not_chat_message" });
    }
    expect(outgoingRequests).toHaveLength(0);
  });

  it("handles real WebSocket Gateway frames silently when unmatched and replies only when matched", async () => {
    const wss = new WebSocketServer({ host: "127.0.0.1", port: 0 });
    await new Promise<void>((resolve, reject) => {
      wss.once("listening", () => resolve());
      wss.once("error", reject);
    });
    const addr = wss.address();
    if (!addr || typeof addr === "string") {
      wss.close();
      throw new Error("Failed to bind ephemeral WebSocketServer");
    }
    const wsUrl = `ws://127.0.0.1:${addr.port}`;

    const outgoingRequests: Array<{ url: string; method: string; bodyText?: string }> = [];
    const mockFetch: FetchLike = async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = init?.method ?? "GET";
      const bodyText = typeof init?.body === "string" ? init.body : undefined;
      outgoingRequests.push({ url, method, bodyText });

      if (url.includes("/app/getAppAccessToken")) {
        return new Response(
          JSON.stringify({ access_token: "mock_ws_e2e_token", expires_in: 7200 }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/gateway/bot")) {
        return new Response(JSON.stringify({ url: wsUrl, shards: 1 }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url === "https://esa.ezaigc.cn/api/channel-monitoring/status") {
        return new Response(JSON.stringify(buildMinimalMonitorResponse()), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url === "https://esa.ezaigc.cn/api/status") {
        return new Response(
          JSON.stringify({ success: true, data: { system_name: "AIGC Pro", version: "v1.0.0" } }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/files")) {
        return new Response(
          JSON.stringify({ file_uuid: "uuid_ws", file_info: "file_info_ws", ttl: 3600 }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/messages")) {
        return new Response(
          JSON.stringify({ id: "msg_ws_reply_1", timestamp: new Date().toISOString() }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("Not Found", { status: 404 });
    };

    try {
      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "newapibot-ws-silent-test-"));
      instance = createApp({
        config: {
          dataDir: tmpDir,
          databasePath: path.join(tmpDir, "test.db"),
          adminUsername: "admin",
          adminPassword: "AdminPassword2026",
          enableBackgroundWorkers: false,
          webDistDir: path.join(tmpDir, "nonexistent-web"),
        },
        fetchImpl: mockFetch,
      });

      const { repo, gatewayManager } = instance;
      const bot = repo.createBot({
        name: "WS 静默测试 Bot",
        appId: "102099888",
        clientSecret: "DG5g3B4j9X2KOErG",
        environment: "production",
        connectionMode: "websocket",
        enabled: true,
        intents: 1 << 25,
        shardIndex: 0,
        shardCount: 1,
        autoReplyEnabled: false,
      });

      repo.createChannelMonitorTask({
        name: "WS 渠道监控",
        botId: bot.id,
        monitorPageUrl: "https://esa.ezaigc.cn/channel-monitoring",
        apiEndpointUrl: "https://esa.ezaigc.cn/api/channel-monitoring/status",
        enabled: true,
        imageTheme: "light",
        columns: 2,
        onlyAbnormal: false,
        includeTextSummary: false,
        keywordTriggerEnabled: true,
        triggerKeywordsText: "渠道监控",
        keywordMatchMode: "contains",
        keywordCooldownSeconds: 30,
        keywordScope: "all",
        scheduleEnabled: false,
        scheduleType: "interval",
        scheduleIntervalMinutes: 60,
        scheduleCron: "0 */1 * * *",
        scheduleTimezone: "Asia/Shanghai",
        scheduleOnlyOnAlert: false,
        nextRunAt: null,
        targets: [],
      });

      const serverSocketPromise = new Promise<import("ws").WebSocket>((resolve) => {
        wss.once("connection", (socket) => {
          socket.send(JSON.stringify({ op: 10, d: { heartbeat_interval: 30000 } }));
          socket.once("message", () => {
            socket.send(
              JSON.stringify({
                op: 0,
                s: 1,
                t: "READY",
                d: { session_id: "sess_ws_e2e", user: { id: "999", username: "WSBot" } },
              }),
            );
            resolve(socket);
          });
        });
      });

      await gatewayManager.connectBot(bot.id);
      const serverSocket = await serverSocketPromise;
      await new Promise((r) => setTimeout(r, 100));

      // Clear token & gateway handshake requests before sending chat messages
      outgoingRequests.length = 0;

      // Send unmatched C2C message over live WebSocket
      serverSocket.send(
        JSON.stringify({
          op: 0,
          s: 2,
          t: "C2C_MESSAGE_CREATE",
          id: "evt_ws_unmatched",
          d: {
            id: "msg_ws_unmatched",
            content: "你好，在干嘛呢",
            author: { user_openid: "USR_WS_1", bot: false },
          },
        }),
      );
      await new Promise((r) => setTimeout(r, 250));
      expect(outgoingRequests).toHaveLength(0);

      const logsAfterUnmatched = repo.listEventLogs({ botId: bot.id, limit: 5, offset: 0 }).items;
      expect(logsAfterUnmatched[0]?.summary).toContain("未命中平台功能提示词，已静默不回复");

      // Send matched C2C message over live WebSocket -> must reply with image
      serverSocket.send(
        JSON.stringify({
          op: 0,
          s: 3,
          t: "C2C_MESSAGE_CREATE",
          id: "evt_ws_matched",
          d: {
            id: "msg_ws_matched",
            content: "帮我看下渠道监控",
            author: { user_openid: "USR_WS_1", bot: false },
          },
        }),
      );
      await new Promise((r) => setTimeout(r, 1200));

      const replyReq = outgoingRequests.find((r) => r.url.includes("/v2/users/USR_WS_1/messages"));
      expect(replyReq).toBeDefined();
      expect(JSON.parse(replyReq!.bodyText!)).toMatchObject({
        msg_type: 7,
        msg_id: "msg_ws_matched",
      });

      const logsAfterMatched = repo.listEventLogs({ botId: bot.id, limit: 5, offset: 0 }).items;
      expect(logsAfterMatched[0]?.summary).toContain("命中「渠道监控」，已回复渠道监控");

      gatewayManager.disconnectBot(bot.id, false);
    } finally {
      await new Promise<void>((resolve) => wss.close(() => resolve()));
    }
  }, 15_000);
});
