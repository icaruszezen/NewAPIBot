import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { createApp, type AppInstance } from "../app.js";
import { renderChannelMonitoringImage } from "../monitor/imageRenderer.js";
import {
  matchMonitorKeywords,
  validateAndComputeNextRunAt,
} from "../monitor/monitorService.js";
import {
  computeChannelMonitoringStats,
  resolveChannelMonitoringEndpoints,
  type ChannelMonitoringSnapshot,
} from "../monitor/newApiClient.js";
import type { FetchLike } from "../qq/client.js";
import { signQQWebhookPayload } from "../qq/crypto.js";

function buildSampleMonitorApiPayload(opts: { includeDown?: boolean } = {}) {
  const nowSec = Math.floor(Date.now() / 1000);
  const makeBeats = (statuses: number[]) =>
    statuses.map((status, idx) => ({
      ts: nowSec - (statuses.length - idx) * 20,
      status,
      ttft_ms: status === 3 ? 0 : 1020 + idx * 5,
      request_total: 1,
      request_up: status === 1 ? 1 : 0,
      request_slow: status === 2 ? 1 : 0,
      request_down: status === 3 ? 1 : 0,
    }));

  return {
    success: true,
    message: "",
    data: {
      enabled: true,
      sample_window_seconds: 20,
      beat_limit: 60,
      monitors: [
        {
          id: "mon_openai",
          name: "gpt混池监控",
          model: "gpt-6.1-sol",
          icon: "OpenAI",
          status: "up",
          avg_ttft_ms: 1023,
          ping_ms: 4,
          uptime: 98.63,
          beats: makeBeats([1, 1, 1, 1, 1, 1, 1, 1, 1, 1]),
        },
        {
          id: "mon_claude",
          name: "ccmax渠道监控",
          model: "claude-sonnet-5-5",
          icon: "Claude.Color",
          status: "up",
          avg_ttft_ms: 1420,
          ping_ms: 35,
          uptime: 99.78,
          beats: makeBeats([1, 1, 2, 1, 1, 1, 1, 1, 1, 1]),
        },
        {
          id: "mon_gemini",
          name: "gemini分组 <test & alert>",
          model: "gemini-4-neon",
          icon: "Gemini.Color",
          status: opts.includeDown ? "down" : "up",
          avg_ttft_ms: opts.includeDown ? 0 : 2100,
          ping_ms: 76,
          uptime: opts.includeDown ? 86.67 : 100,
          beats: makeBeats(opts.includeDown ? [1, 1, 3, 1, 3, 3] : [1, 1, 1, 1, 1, 1]),
        },
      ],
    },
  };
}

describe("NewAPI Channel Monitoring — Parser, Renderer, Keyword Trigger & Scheduler", () => {
  let tmpDir: string;
  let instance: AppInstance | null = null;

  afterEach(() => {
    instance?.close();
    instance = null;
    if (tmpDir && fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("resolves canonical NewAPI channel monitoring URLs and rejects invalid URLs", () => {
    expect(
      resolveChannelMonitoringEndpoints("https://esa.ezaigc.cn/channel-monitoring"),
    ).toMatchObject({
      normalizedPageUrl: "https://esa.ezaigc.cn/channel-monitoring",
      statusApiUrl: "https://esa.ezaigc.cn/api/channel-monitoring/status",
      siteStatusApiUrl: "https://esa.ezaigc.cn/api/status",
    });

    expect(
      resolveChannelMonitoringEndpoints("https://esa.ezaigc.cn/channel-monitoring/"),
    ).toMatchObject({
      statusApiUrl: "https://esa.ezaigc.cn/api/channel-monitoring/status",
    });

    expect(resolveChannelMonitoringEndpoints("https://esa.ezaigc.cn")).toMatchObject({
      normalizedPageUrl: "https://esa.ezaigc.cn/channel-monitoring",
      statusApiUrl: "https://esa.ezaigc.cn/api/channel-monitoring/status",
    });

    expect(
      resolveChannelMonitoringEndpoints("https://gateway.example.com/sub/channel-monitoring"),
    ).toMatchObject({
      normalizedPageUrl: "https://gateway.example.com/sub/channel-monitoring",
      statusApiUrl: "https://gateway.example.com/sub/api/channel-monitoring/status",
    });

    expect(
      resolveChannelMonitoringEndpoints("https://esa.ezaigc.cn/api/channel-monitoring/status"),
    ).toMatchObject({
      normalizedPageUrl: "https://esa.ezaigc.cn/channel-monitoring",
      statusApiUrl: "https://esa.ezaigc.cn/api/channel-monitoring/status",
    });

    expect(() => resolveChannelMonitoringEndpoints("ftp://esa.ezaigc.cn")).toThrow();
    expect(() => resolveChannelMonitoringEndpoints("not-a-url")).toThrow();
  });

  it("validates cron & interval schedules and matches QQ trigger keywords cleanly", () => {
    const baseDate = new Date("2026-12-06T12:00:00.000Z");
    const nextInterval = validateAndComputeNextRunAt(
      {
        scheduleEnabled: true,
        scheduleType: "interval",
        scheduleIntervalMinutes: 30,
        scheduleCron: "0 */1 * * *",
        scheduleTimezone: "Asia/Shanghai",
      },
      baseDate,
    );
    expect(nextInterval).toBe("2026-12-06T12:30:00.000Z");

    const nextCron = validateAndComputeNextRunAt(
      {
        scheduleEnabled: true,
        scheduleType: "cron",
        scheduleIntervalMinutes: 60,
        scheduleCron: "0 21 * * *",
        scheduleTimezone: "Asia/Shanghai",
      },
      baseDate,
    );
    // 21:00 Asia/Shanghai == 13:00 UTC
    expect(nextCron).toBe("2026-12-06T13:00:00.000Z");

    expect(() =>
      validateAndComputeNextRunAt({
        scheduleEnabled: true,
        scheduleType: "cron",
        scheduleIntervalMinutes: 60,
        scheduleCron: "bad cron",
        scheduleTimezone: "Asia/Shanghai",
      }),
    ).toThrow();

    // Keyword matching strips QQ mention markup and handles Chinese/English commas
    expect(
      matchMonitorKeywords("<@!123456> 帮我看下渠道监控", "渠道监控，/monitor", "contains"),
    ).toEqual({
      matched: true,
      matchedKeyword: "渠道监控",
      cleanedContent: "帮我看下渠道监控",
    });

    expect(
      matchMonitorKeywords("<@!999> /MONITOR", "渠道监控,/monitor", "exact"),
    ).toMatchObject({
      matched: true,
      matchedKeyword: "/monitor",
    });

    expect(
      matchMonitorKeywords("今天天气不错", "渠道监控,/monitor", "contains").matched,
    ).toBe(false);
  });

  it("renders crisp PNG monitor cards for both light/dark themes and XML-escapes special characters", () => {
    const payload = buildSampleMonitorApiPayload({ includeDown: true }).data;
    const monitors = payload.monitors.map((m) => ({
      ...m,
      status: m.status as "up" | "degraded" | "down" | "unknown",
    }));
    const snapshot: ChannelMonitoringSnapshot = {
      pageUrl: "https://esa.ezaigc.cn/channel-monitoring",
      apiUrl: "https://esa.ezaigc.cn/api/channel-monitoring/status",
      siteName: "AIGC Pro <Prod>",
      newApiVersion: "v1.0.0-rc.43",
      enabled: true,
      sampleWindowSeconds: 20,
      beatLimit: 60,
      fetchedAt: "2026-12-06T14:00:00.000Z",
      monitors,
      stats: computeChannelMonitoringStats(monitors),
    };

    const lightImg = renderChannelMonitoringImage(snapshot, { theme: "light", columns: 3 });
    expect(lightImg.pngBuffer.subarray(0, 4).toString("hex")).toBe("89504e47");
    expect(lightImg.width).toBeGreaterThan(1000);
    expect(lightImg.height).toBeGreaterThan(400);
    expect(lightImg.displayedMonitors).toBe(3);

    const darkAbnormal = renderChannelMonitoringImage(snapshot, {
      theme: "dark",
      columns: 2,
      onlyAbnormal: true,
    });
    expect(darkAbnormal.pngBuffer.subarray(0, 4).toString("hex")).toBe("89504e47");
    expect(darkAbnormal.displayedMonitors).toBe(1);
  });

  it("supports end-to-end probe, CRUD, manual QQ push, webhook keyword reply with cooldown, scheduled dispatch, and target discovery", async () => {
    let includeDown = true;
    const qqRequests: Array<{ url: string; method: string; bodyText?: string; isMultipart: boolean }> =
      [];

    const mockFetch: FetchLike = async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = init?.method ?? "GET";

      // Mock NewAPI endpoints
      if (url === "https://esa.ezaigc.cn/api/channel-monitoring/status") {
        return new Response(JSON.stringify(buildSampleMonitorApiPayload({ includeDown })), {
          status: 200,
          headers: {
            "Content-Type": "application/json",
            "x-new-api-version": "v1.0.0-rc.43",
          },
        });
      }
      if (url === "https://esa.ezaigc.cn/api/status") {
        return new Response(
          JSON.stringify({ success: true, data: { system_name: "AIGC Pro", version: "v1.0.0-rc.43" } }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      // Mock QQ Open Platform v2 endpoints
      if (url.includes("/app/getAppAccessToken")) {
        return new Response(
          JSON.stringify({ access_token: "mock_token_channel_monitor", expires_in: 7200 }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      const isMultipart = init?.body instanceof FormData;
      const bodyText = typeof init?.body === "string" ? init.body : undefined;
      qqRequests.push({ url, method, bodyText, isMultipart });

      if (url.includes("/v2/groups/") && url.endsWith("/files")) {
        return new Response(
          JSON.stringify({ file_uuid: "uuid_grp_1", file_info: "file_info_grp_123", ttl: 3600 }),
          { status: 200, headers: { "Content-Type": "application/json", "x-tps-trace-id": "tr-g-up" } },
        );
      }
      if (url.includes("/v2/users/") && url.endsWith("/files")) {
        return new Response(
          JSON.stringify({ file_uuid: "uuid_usr_1", file_info: "file_info_usr_456", ttl: 3600 }),
          { status: 200, headers: { "Content-Type": "application/json", "x-tps-trace-id": "tr-u-up" } },
        );
      }
      if (url.endsWith("/messages")) {
        return new Response(
          JSON.stringify({ id: `msg_sent_${qqRequests.length}`, timestamp: new Date().toISOString() }),
          { status: 200, headers: { "Content-Type": "application/json", "x-tps-trace-id": "tr-msg" } },
        );
      }

      return new Response("Not Found", { status: 404 });
    };

    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "newapibot-monitor-test-"));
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

    const { app, repo, monitorService } = instance;

    // 1) Unauthenticated guard
    await request(app).get("/api/admin/channel-monitors").expect(401);

    const agent = request.agent(app);
    await agent
      .post("/api/auth/login")
      .send({ username: "admin", password: "AdminPassword2026" })
      .expect(200);

    // 2) Create a QQ Bot
    const botRes = await agent
      .post("/api/admin/bots")
      .send({
        name: "AIGC 监控播报机器人",
        appId: "102088990",
        clientSecret: "DG5g3B4j9X2KOErG",
        environment: "production",
        connectionMode: "webhook",
        enabled: true,
      })
      .expect(201);
    const botId = botRes.body.bot.id as string;

    // 3) Probe live channel monitoring URL before creating task
    const probeRes = await agent
      .post("/api/admin/channel-monitors/probe")
      .send({
        monitorPageUrl: "https://esa.ezaigc.cn/channel-monitoring",
        imageTheme: "light",
        columns: 3,
      })
      .expect(200);

    expect(probeRes.body.snapshot.siteName).toBe("AIGC Pro");
    expect(probeRes.body.snapshot.stats.total).toBe(3);
    expect(probeRes.body.snapshot.stats.down).toBe(1);
    expect(probeRes.body.image.dataUrl).toMatch(/^data:image\/png;base64,/);

    // 4) Create monitor task with group, c2c, and channel targets + keyword trigger + schedule
    const createTaskRes = await agent
      .post("/api/admin/channel-monitors")
      .send({
        name: "AIGC Pro 渠道监控",
        botId,
        monitorPageUrl: "https://esa.ezaigc.cn/channel-monitoring",
        enabled: true,
        imageTheme: "light",
        columns: 3,
        includeTextSummary: true,
        keywordTriggerEnabled: true,
        triggerKeywordsText: "渠道监控,/monitor",
        keywordMatchMode: "contains",
        keywordCooldownSeconds: 60,
        keywordScope: "all",
        scheduleEnabled: true,
        scheduleType: "interval",
        scheduleIntervalMinutes: 30,
        scheduleTimezone: "Asia/Shanghai",
        scheduleOnlyOnAlert: true,
        targets: [
          { targetType: "group", targetId: "GRP_OPENID_MAIN", label: "核心通知群", enabled: true },
          { targetType: "c2c", targetId: "USR_OPENID_ADMIN", label: "管理员私聊", enabled: true },
          { targetType: "channel", targetId: "CHN_ID_STATUS", label: "状态子频道", enabled: true },
        ],
      })
      .expect(201);

    const taskId = createTaskRes.body.task.id as string;
    expect(createTaskRes.body.task.apiEndpointUrl).toBe(
      "https://esa.ezaigc.cn/api/channel-monitoring/status",
    );
    expect(createTaskRes.body.task.nextRunAt).toBeTruthy();

    // 5) Preview PNG endpoint returns valid binary PNG
    const pngRes = await agent.get(`/api/admin/channel-monitors/${taskId}/preview.png`).expect(200);
    expect(pngRes.headers["content-type"]).toContain("image/png");
    expect(Buffer.from(pngRes.body).subarray(0, 4).toString("hex")).toBe("89504e47");

    // 6) Manual send delivers to group (2-step base64), c2c (2-step base64), and channel (multipart)
    qqRequests.length = 0;
    const manualRes = await agent
      .post(`/api/admin/channel-monitors/${taskId}/send`)
      .send({})
      .expect(200);

    expect(manualRes.body.ok).toBe(true);
    expect(manualRes.body.deliveryResults).toHaveLength(3);
    expect(manualRes.body.deliveryResults.every((r: { ok: boolean }) => r.ok)).toBe(true);

    // Group upload + send
    const grpUpload = qqRequests.find((r) => r.url.includes("/v2/groups/GRP_OPENID_MAIN/files"));
    expect(grpUpload).toBeDefined();
    expect(JSON.parse(grpUpload!.bodyText!)).toMatchObject({
      file_type: 1,
      srv_send_msg: false,
    });
    const grpMsg = qqRequests.find((r) => r.url.includes("/v2/groups/GRP_OPENID_MAIN/messages"));
    expect(JSON.parse(grpMsg!.bodyText!)).toMatchObject({
      msg_type: 7,
      media: { file_info: "file_info_grp_123" },
    });

    // C2C upload + send
    const usrMsg = qqRequests.find((r) => r.url.includes("/v2/users/USR_OPENID_ADMIN/messages"));
    expect(JSON.parse(usrMsg!.bodyText!)).toMatchObject({
      msg_type: 7,
      media: { file_info: "file_info_usr_456" },
    });

    // Guild channel multipart image upload
    const chnMsg = qqRequests.find((r) => r.url.includes("/channels/CHN_ID_STATUS/messages"));
    expect(chnMsg?.isMultipart).toBe(true);

    // 7) Keyword trigger via signed QQ Webhook (passive reply with msg_id)
    qqRequests.length = 0;
    const webhookBody = JSON.stringify({
      id: "evt_kw_1",
      op: 0,
      s: 99,
      t: "GROUP_AT_MESSAGE_CREATE",
      d: {
        id: "msg_from_qq_user_1",
        content: "<@!102088990> 查一下渠道监控",
        group_openid: "GRP_DISCOVERED_999",
        author: { member_openid: "MEM_001" },
      },
    });
    const ts = "1796565500";
    const sig = signQQWebhookPayload("DG5g3B4j9X2KOErG", ts, webhookBody);

    await request(app)
      .post(`/api/qq/webhook/${botId}`)
      .set("Content-Type", "application/json")
      .set("X-Signature-Timestamp", ts)
      .set("X-Signature-Ed25519", sig)
      .send(webhookBody)
      .expect(200);

    // Wait briefly for async keyword handler to finish rendering & sending
    await new Promise((r) => setTimeout(r, 1500));

    const kwMsg = qqRequests.find((r) => r.url.includes("/v2/groups/GRP_DISCOVERED_999/messages"));
    expect(kwMsg).toBeDefined();
    expect(JSON.parse(kwMsg!.bodyText!)).toMatchObject({
      msg_type: 7,
      msg_id: "msg_from_qq_user_1",
      media: { file_info: "file_info_grp_123" },
    });

    // Repeat keyword immediately should be skipped by 60s cooldown
    qqRequests.length = 0;
    const webhookBody2 = JSON.stringify({
      id: "evt_kw_2",
      op: 0,
      s: 100,
      t: "GROUP_AT_MESSAGE_CREATE",
      d: {
        id: "msg_from_qq_user_2",
        content: "/monitor",
        group_openid: "GRP_DISCOVERED_999",
      },
    });
    const sig2 = signQQWebhookPayload("DG5g3B4j9X2KOErG", ts, webhookBody2);
    await request(app)
      .post(`/api/qq/webhook/${botId}`)
      .set("Content-Type", "application/json")
      .set("X-Signature-Timestamp", ts)
      .set("X-Signature-Ed25519", sig2)
      .send(webhookBody2)
      .expect(200);

    await new Promise((r) => setTimeout(r, 400));
    expect(qqRequests).toHaveLength(0);

    // 8) Target discovery extracts GRP_DISCOVERED_999 from logged webhook events
    const discoverRes = await agent
      .get(`/api/admin/channel-monitors/discover-targets/${botId}`)
      .expect(200);
    expect(discoverRes.body.targets).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          targetType: "group",
          targetId: "GRP_DISCOVERED_999",
        }),
      ]),
    );

    // 9) Scheduled tick: skips when scheduleOnlyOnAlert=true & all up, sends when down exists
    includeDown = false;
    qqRequests.length = 0;
    repo.updateChannelMonitorTaskRuntime(taskId, {
      nextRunAt: new Date(Date.now() - 1000).toISOString(),
    });
    const ranSkipped = await monitorService.tickScheduler();
    expect(ranSkipped).toBe(1);
    expect(qqRequests).toHaveLength(0);

    includeDown = true;
    repo.updateChannelMonitorTaskRuntime(taskId, {
      nextRunAt: new Date(Date.now() - 1000).toISOString(),
    });
    const ranSent = await monitorService.tickScheduler();
    expect(ranSent).toBe(1);
    expect(qqRequests.length).toBeGreaterThanOrEqual(5); // 2 grp + 2 c2c + 1 channel

    // Verify runs history includes manual, keyword (success + cooldown skipped), and schedule (skipped + success)
    const runsRes = await agent.get(`/api/admin/channel-monitors/${taskId}/runs`).expect(200);
    expect(runsRes.body.total).toBeGreaterThanOrEqual(5);
  }, 30_000);
});
