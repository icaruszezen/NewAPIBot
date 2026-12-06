import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { createApp, type AppInstance } from "../app.js";

describe("Admin-Only Authentication & Access Control", () => {
  let tmpDir: string;
  let instance: AppInstance | null = null;

  function bootApp(extraConfig: Record<string, unknown> = {}) {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "newapibot-auth-test-"));
    instance = createApp({
      config: {
        dataDir: tmpDir,
        databasePath: path.join(tmpDir, "test.db"),
        enableBackgroundWorkers: false,
        webDistDir: path.join(tmpDir, "nonexistent-web"),
        ...extraConfig,
      },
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

  it("enforces one-time admin initialization and permanently blocks subsequent registration", async () => {
    const { app } = bootApp();

    const statusBefore = await request(app).get("/api/auth/status").expect(200);
    expect(statusBefore.body.initialized).toBe(false);
    expect(statusBefore.body.authenticated).toBe(false);
    expect(statusBefore.body.registrationEnabled).toBe(false);

    // Protected admin endpoints must reject unauthenticated callers
    await request(app).get("/api/admin/bots").expect(401);
    await request(app).get("/api/admin/overview").expect(401);
    await request(app).get("/api/admin/settings").expect(401);

    // Weak password rejected
    await request(app)
      .post("/api/auth/setup")
      .send({ username: "admin", password: "short" })
      .expect(400);

    // First-time setup creates the sole admin and issues HttpOnly session cookie
    const agent = request.agent(app);
    const setupRes = await agent
      .post("/api/auth/setup")
      .send({ username: "rootadmin", displayName: "系统管理员", password: "AdminPassword2026" })
      .expect(201);
    expect(setupRes.body.admin.username).toBe("rootadmin");
    expect(setupRes.body.admin.role).toBe("admin");

    // Second setup attempt must be permanently blocked (403)
    const secondSetup = await request(app)
      .post("/api/auth/setup")
      .send({ username: "attacker", password: "AttackerPassword123" })
      .expect(403);
    expect(secondSetup.body.error).toBe("SETUP_ALREADY_COMPLETED");

    // Authenticated admin can access protected routes
    const overviewRes = await agent.get("/api/admin/overview").expect(200);
    expect(overviewRes.body.metrics.totalBots).toBe(0);

    // Logout revokes the session immediately
    await agent.post("/api/auth/logout").expect(200);
    await agent.get("/api/admin/overview").expect(401);
  });

  it("supports password change, session revocation, and brute-force rate limiting", async () => {
    const { app } = bootApp({
      adminUsername: "admin",
      adminPassword: "InitPassword2026",
    });

    const agent1 = request.agent(app);
    const agent2 = request.agent(app);

    await agent1
      .post("/api/auth/login")
      .send({ username: "admin", password: "InitPassword2026" })
      .expect(200);
    await agent2
      .post("/api/auth/login")
      .send({ username: "admin", password: "InitPassword2026", rememberMe: true })
      .expect(200);

    const sessionsRes = await agent1.get("/api/auth/sessions").expect(200);
    expect(sessionsRes.body.sessions).toHaveLength(2);

    // Change password and revoke other sessions
    await agent1
      .post("/api/auth/password")
      .send({
        currentPassword: "InitPassword2026",
        newPassword: "NewStrongPassword99",
        revokeOtherSessions: true,
      })
      .expect(200);

    // agent2 must now be unauthorized while agent1 stays valid
    await agent2.get("/api/auth/me").expect(401);
    await agent1.get("/api/auth/me").expect(200);

    // Brute-force lock after 5 failed attempts
    for (let i = 0; i < 5; i += 1) {
      await request(app)
        .post("/api/auth/login")
        .send({ username: "admin", password: "WrongPassword123" })
        .expect(401);
    }

    const lockedRes = await request(app)
      .post("/api/auth/login")
      .send({ username: "admin", password: "NewStrongPassword99" })
      .expect(429);
    expect(lockedRes.body.error).toBe("TOO_MANY_ATTEMPTS");
  });
});
