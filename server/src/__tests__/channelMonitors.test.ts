import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { createApp, type AppInstance } from "../app.js";
import {
  buildChannelMonitoringSvg,
  renderChannelMonitoringImage,
} from "../monitor/imageRenderer.js";
import {
  matchMonitorKeywords,
  validateAndComputeNextRunAt,
} from "../monitor/monitorService.js";
import {
  alignMonitorBeats,
  buildChannelMonitoringCaption,
  computeChannelMonitoringStats,
  resolveChannelMonitoringEndpoints,
  resolveVendorLabel,
  type ChannelMonitoringSnapshot,
} from "../monitor/newApiClient.js";
import type { FetchLike } from "../qq/client.js";
import { signQQWebhookPayload } from "../qq/crypto.js";

function buildSampleMonitorApiPayload(
  opts: { includeDown?: boolean; showCacheRate?: boolean } = {},
) {
  const step = 300;
  const beatLimit = 48;
  const windowStartTs = 1798348500;
  const makeSparseBeats = (
    overrides: Record<number, { status: number; success_rate: number } | null> = {},
  ) => {
    const beats: Array<{ ts: number; status: number; success_rate: number }> = [];
    for (let i = 0; i < beatLimit; i += 1) {
      if (Object.prototype.hasOwnProperty.call(overrides, i)) {
        const entry = overrides[i];
        if (entry) {
          beats.push({
            ts: windowStartTs + i * step,
            status: entry.status,
            success_rate: entry.success_rate,
          });
        }
        continue;
      }
      beats.push({
        ts: windowStartTs + i * step,
        status: 1,
        success_rate: 100,
      });
    }
    return beats;
  };

  return {
    success: true,
    message: "",
    data: {
      enabled: true,
      show_cache_rate: opts.showCacheRate ?? true,
      sample_window_seconds: step,
      beat_limit: beatLimit,
      window_start_ts: windowStartTs,
      monitors: [
        {
          id: "mon_openai",
          name: "gpt混池监控",
          icon: "OpenAI",
          status: "up",
          avg_ttft_ms: 4712,
          uptime: 99.86,
          cache_rate: 96.46,
          beats: makeSparseBeats({ 31: { status: 2, success_rate: 95.45 } }),
        },
        {
          id: "mon_claude",
          name: "kiro渠道监控",
          icon: "Claude.Color",
          status: "up",
          avg_ttft_ms: 1189,
          uptime: 100,
          cache_rate: null,
          beats: makeSparseBeats(),
        },
        {
          id: "mon_minimax",
          name: "国模【官key】",
          icon: "Minimax.Color",
          status: "up",
          avg_ttft_ms: 8282,
          uptime: 97.03,
          cache_rate: 84.77,
          beats: makeSparseBeats({
            20: null, // internal empty gap
            32: { status: 3, success_rate: 0 },
            41: { status: 3, success_rate: 0 },
            46: { status: 2, success_rate: 83.33 },
          }),
        },
        {
          id: "mon_gemini",
          name: "gemini分组 <test & alert>",
          icon: "Gemini.Color",
          status: opts.includeDown ? "down" : "up",
          avg_ttft_ms: opts.includeDown ? 0 : 5452,
          uptime: opts.includeDown ? 86.67 : 100,
          cache_rate: 0, // 0.0% should display on card, but be excluded from avgCacheRate
          beats: makeSparseBeats(
            opts.includeDown
              ? {
                  45: { status: 3, success_rate: 0 },
                  46: { status: 3, success_rate: 0 },
                  47: null, // trailing gap
                }
              : { 47: null },
          ),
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

  it("normalizes vendor labels, aligns sparse beats by window_start_ts, and excludes 0%/null from avgCacheRate", () => {
    expect(resolveVendorLabel("OpenAI")).toBe("OpenAI");
    expect(resolveVendorLabel("Claude.Color")).toBe("Claude");
    expect(resolveVendorLabel("DeepSeek.Color")).toBe("DeepSeek");
    expect(resolveVendorLabel("XAI")).toBe("xAI");
    expect(resolveVendorLabel("Zhipu.Color")).toBe("Zhipu GLM");
    expect(resolveVendorLabel("Gemini.Color")).toBe("Gemini");
    expect(resolveVendorLabel("Minimax.Color")).toBe("MiniMax");

    const windowStartTs = 1798348500;
    const slots = alignMonitorBeats(
      [
        { ts: windowStartTs, status: 1, success_rate: 100 },
        { ts: windowStartTs + 2 * 300, status: 2, success_rate: 95.5 },
        { ts: windowStartTs + 46 * 300, status: 3, success_rate: 0 },
      ],
      { windowStartTs, sampleWindowSeconds: 300, beatLimit: 48 },
    );

    expect(slots).toHaveLength(48);
    expect(slots[0]!.beat?.success_rate).toBe(100);
    expect(slots[1]!.beat).toBeNull(); // internal gap preserved
    expect(slots[2]!.beat?.success_rate).toBe(95.5);
    expect(slots[46]!.beat?.status).toBe(3);
    expect(slots[47]!.beat).toBeNull(); // trailing gap preserved

    const payload = buildSampleMonitorApiPayload({ includeDown: true }).data;
    const monitors = payload.monitors.map((m) => ({
      ...m,
      vendor: resolveVendorLabel(m.icon),
      status: m.status as "up" | "degraded" | "down" | "unknown",
    }));
    const stats = computeChannelMonitoringStats(monitors);

    expect(stats.total).toBe(4);
    expect(stats.up).toBe(3);
    expect(stats.down).toBe(1);
    expect(stats.anomalies).toBe(1);
    // Only mon_openai (96.46) and mon_minimax (84.77) have cache_rate > 0;
    // mon_claude (null) and mon_gemini (0) must be excluded.
    expect(stats.cacheRateSampleCount).toBe(2);
    expect(stats.avgCacheRate).toBeCloseTo((96.46 + 84.77) / 2, 1);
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

  it("renders crisp PNG monitor cards for light/dark themes, showCacheRate toggles, and XML-escapes special characters", () => {
    const payload = buildSampleMonitorApiPayload({ includeDown: true }).data;
    const monitors = payload.monitors.map((m) => ({
      ...m,
      vendor: resolveVendorLabel(m.icon),
      status: m.status as "up" | "degraded" | "down" | "unknown",
    }));
    const snapshot: ChannelMonitoringSnapshot = {
      pageUrl: "https://esa.ezaigc.cn/channel-monitoring",
      apiUrl: "https://esa.ezaigc.cn/api/channel-monitoring/status",
      siteName: "AIGC Pro <Prod>",
      newApiVersion: "v1.0.0-rc.50",
      enabled: true,
      showCacheRate: true,
      sampleWindowSeconds: 300,
      beatLimit: 48,
      windowStartTs: payload.window_start_ts,
      fetchedAt: "2026-12-27T09:14:06.000Z",
      monitors,
      stats: computeChannelMonitoringStats(monitors),
    };

    const lightImg = renderChannelMonitoringImage(snapshot, { theme: "light", columns: 3 });
    expect(lightImg.pngBuffer.subarray(0, 4).toString("hex")).toBe("89504e47");
    expect(lightImg.width).toBeGreaterThan(1000);
    expect(lightImg.height).toBeGreaterThan(400);
    expect(lightImg.displayedMonitors).toBe(4);
    expect(lightImg.svg).toContain("平均缓存率");
    expect(lightImg.svg).toContain("缓存率");
    expect(lightImg.svg).toContain("4小时前");
    expect(lightImg.svg).toContain("MiniMax");
    // Degraded beat (95.45%) renders lime #84cc16 instead of 100% green
    expect(lightImg.svg).toContain("#84cc16");

    const captionWithCache = buildChannelMonitoringCaption(snapshot);
    expect(captionWithCache).toContain("在线 3/4");
    expect(captionWithCache).toContain("异常 1");
    expect(captionWithCache).toContain("首字延迟");
    expect(captionWithCache).toContain("缓存率 90.6%");

    // When showCacheRate=false, card hides cache rate box and 4th KPI switches to 异常情况
    const noCacheSnapshot: ChannelMonitoringSnapshot = { ...snapshot, showCacheRate: false };
    const noCacheSvg = buildChannelMonitoringSvg(noCacheSnapshot, { theme: "light", columns: 3 });
    expect(noCacheSvg.svg).not.toContain("平均缓存率");
    expect(noCacheSvg.svg).toContain("异常情况");
    expect(buildChannelMonitoringCaption(noCacheSnapshot)).not.toContain("缓存率");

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
            "x-new-api-version": "v1.0.0-rc.50",
          },
        });
      }
      if (url === "https://esa.ezaigc.cn/api/status") {
        return new Response(
          JSON.stringify({ success: true, data: { system_name: "AIGC Pro", version: "v1.0.0-rc.50" } }),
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
    expect(probeRes.body.snapshot.showCacheRate).toBe(true);
    expect(probeRes.body.snapshot.stats.total).toBe(4);
    expect(probeRes.body.snapshot.stats.down).toBe(1);
    expect(probeRes.body.snapshot.stats.cacheRateSampleCount).toBe(2);
    expect(probeRes.body.snapshot.stats.avgCacheRate).toBeCloseTo(90.62, 1);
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
