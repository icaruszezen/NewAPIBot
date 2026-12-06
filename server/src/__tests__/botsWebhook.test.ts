import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { createApp, type AppInstance } from "../app.js";
import type { FetchLike } from "../qq/client.js";
import { signQQWebhookPayload } from "../qq/crypto.js";

describe("QQ Bot API v2 Management, Encryption, Webhook & Connectivity", () => {
  let tmpDir: string;
  let instance: AppInstance | null = null;

  function bootApp(fetchImpl?: FetchLike) {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "newapibot-qq-test-"));
    instance = createApp({
      config: {
        dataDir: tmpDir,
        databasePath: path.join(tmpDir, "test.db"),
        adminUsername: "admin",
        adminPassword: "AdminPassword2026",
        enableBackgroundWorkers: false,
        webDistDir: path.join(tmpDir, "nonexistent-web"),
      },
      fetchImpl,
    });
    return instance;
  }

  afterEach(() => {
    instance?.close();
    instance = null;
    if (tmpDir && fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("encrypts AppSecret at rest, handles OpCode 13 callback verification, and verifies OpCode 0 Ed25519 webhooks", async () => {
    const { app, repo } = bootApp();
    const agent = request.agent(app);

    await agent
      .post("/api/auth/login")
      .send({ username: "admin", password: "AdminPassword2026" })
      .expect(200);

    // Create a QQ Bot using official doc test vector secret
    const createRes = await agent
      .post("/api/admin/bots")
      .send({
        name: "客服测试机器人",
        description: "QQ 开放平台 v2 Webhook 接入测试",
        appId: "11111111",
        clientSecret: "DG5g3B4j9X2KOErG",
        environment: "production",
        connectionMode: "webhook",
        enabled: true,
        publicBaseUrl: "https://bot.example.com",
      })
      .expect(201);

    const botId = createRes.body.bot.id as string;
    expect(createRes.body.bot.clientSecretMasked).toBe("DG5g••••••••OErG");
    expect(createRes.body.bot.clientSecret).toBeUndefined();

    // Verify secret is AES-256-GCM encrypted in SQLite
    const rawRow = repo.findBotRowById(botId)!;
    expect(rawRow.client_secret_enc).toMatch(/^v1:/);
    expect(rawRow.client_secret_enc).not.toContain("DG5g3B4j9X2KOErG");

    // Duplicate AppID must fail with 409
    await agent
      .post("/api/admin/bots")
      .send({
        name: "重复机器人",
        appId: "11111111",
        clientSecret: "AnotherSecret9999",
      })
      .expect(409);

    // 1) Official QQ OpCode 13 Callback URL Validation via per-bot Webhook route
    const op13Res = await request(app)
      .post(`/api/qq/webhook/${botId}`)
      .set("User-Agent", "QQBot-Callback")
      .set("X-Bot-Appid", "11111111")
      .send({
        op: 13,
        d: {
          plain_token: "Arq0D5A61EgUu4OxUvOp",
          event_ts: "1725442341",
        },
      })
      .expect(200);

    expect(op13Res.body).toEqual({
      plain_token: "Arq0D5A61EgUu4OxUvOp",
      signature:
        "87befc99c42c651b3aac0278e71ada338433ae26fcb24307bdc5ad38c1adc2d01bcfcadc0842edac85e85205028a1132afe09280305f13aa6909ffc2d652c706",
    });

    // 2) Signed OpCode 0 Dispatch event via shared X-Bot-Appid route
    const dispatchBody = JSON.stringify({
      id: "evt_001",
      op: 0,
      s: 12,
      t: "GROUP_AT_MESSAGE_CREATE",
      d: {
        id: "msg_001",
        content: "你好，测试群聊消息",
        group_openid: "GRP_OPENID_123",
      },
    });
    const ts = "1730001234";
    const validSig = signQQWebhookPayload("DG5g3B4j9X2KOErG", ts, dispatchBody);

    const dispatchRes = await request(app)
      .post("/api/qq/webhook")
      .set("Content-Type", "application/json")
      .set("X-Bot-Appid", "11111111")
      .set("X-Signature-Timestamp", ts)
      .set("X-Signature-Ed25519", validSig)
      .send(dispatchBody)
      .expect(200);

    expect(dispatchRes.body).toEqual({ op: 12, d: 0 });

    // 3) Invalid Ed25519 signature must be rejected with 401 and logged
    await request(app)
      .post(`/api/qq/webhook/${botId}`)
      .set("Content-Type", "application/json")
      .set("X-Signature-Timestamp", ts)
      .set("X-Signature-Ed25519", "00".repeat(64))
      .send(dispatchBody)
      .expect(401);

    // Confirm all 3 events were recorded cleanly
    const eventsRes = await agent.get(`/api/admin/events?botId=${botId}`).expect(200);
    expect(eventsRes.body.total).toBe(3);
    expect(eventsRes.body.items[0].status).toBe("rejected");
    expect(eventsRes.body.items[1].event_type).toBe("GROUP_AT_MESSAGE_CREATE");
    expect(eventsRes.body.items[2].event_type).toBe("WEBHOOK_VALIDATION");

    // 4) Built-in admin Webhook self-test simulator
    const simRes = await agent
      .post(`/api/admin/bots/${botId}/simulate-webhook`)
      .send({ mode: "validation" })
      .expect(200);
    expect(simRes.body.ok).toBe(true);
    expect(simRes.body.responsePayload.signature).toHaveLength(128);
  });

  it("tests QQ Open Platform v2 connectivity (AccessToken + /users/@me + /gateway/bot) and handles HTTP 200 error codes", async () => {
    let failToken = false;
    const mockFetch: FetchLike = async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/app/getAppAccessToken")) {
        if (failToken) {
          // QQ API v2 quirk: returns HTTP 200 with business error code
          return new Response(
            JSON.stringify({ code: 100016, message: "invalid appid or secret" }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({ access_token: "mock_qq_access_token_xyz", expires_in: "7200" }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/users/@me")) {
        return new Response(
          JSON.stringify({
            id: "1900123456",
            username: "NewAPIBot 官方助手",
            avatar: "https://q.qlogo.cn/qqapp/102000001/avatar/100",
          }),
          {
            status: 200,
            headers: {
              "Content-Type": "application/json",
              "X-Tps-trace-ID": "trace-abc-001",
            },
          },
        );
      }
      if (url.endsWith("/gateway/bot")) {
        return new Response(
          JSON.stringify({
            url: "wss://api.bot.qq.com/websocket",
            shards: 1,
            session_start_limit: {
              total: 1000,
              remaining: 998,
              reset_after: 86400000,
              max_concurrency: 1,
            },
          }),
          {
            status: 200,
            headers: {
              "Content-Type": "application/json",
              "X-Tps-trace-ID": "trace-abc-002",
            },
          },
        );
      }
      return new Response("Not Found", { status: 404 });
    };

    const { app } = bootApp(mockFetch);
    const agent = request.agent(app);
    await agent
      .post("/api/auth/login")
      .send({ username: "admin", password: "AdminPassword2026" })
      .expect(200);

    const createRes = await agent
      .post("/api/admin/bots")
      .send({
        name: "生产群聊机器人",
        appId: "102099887",
        clientSecret: "SecretForTest123456",
        environment: "production",
        connectionMode: "webhook",
      })
      .expect(201);

    const botId = createRes.body.bot.id as string;

    // Success path
    const testRes = await agent.post(`/api/admin/bots/${botId}/test`).expect(200);
    expect(testRes.body.report.ok).toBe(true);
    expect(testRes.body.report.steps).toHaveLength(3);
    expect(testRes.body.bot.botUsername).toBe("NewAPIBot 官方助手");
    expect(testRes.body.bot.hasCachedToken).toBe(true);
    expect(testRes.body.bot.lastTraceId).toBe("trace-abc-001");

    // Business error path (HTTP 200 with code 100016)
    failToken = true;
    const failRes = await agent.post(`/api/admin/bots/${botId}/test`).expect(200);
    expect(failRes.body.report.ok).toBe(false);
    expect(failRes.body.report.steps[0].errCode).toBe(100016);
    expect(failRes.body.report.steps[0].message).toContain("AppID 或 AppSecret");
    expect(failRes.body.bot.connectionStatus).toBe("error");
  });
});
