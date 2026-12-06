import fs from "node:fs";
import path from "node:path";
import cookieParser from "cookie-parser";
import express, { type Express, type NextFunction, type Request, type Response } from "express";
import helmet from "helmet";
import { loadConfig, type AppConfig } from "./config.js";
import { openDatabase } from "./db/database.js";
import { Repository } from "./db/repositories.js";
import { createRequireAdminMiddleware } from "./middleware/auth.js";
import { ChannelMonitorService } from "./monitor/monitorService.js";
import { QQBotApiClient, type FetchLike } from "./qq/client.js";
import { QQGatewayManager } from "./qq/gatewayManager.js";
import { createAuthRouter } from "./routes/auth.js";
import { createBotsRouter } from "./routes/bots.js";
import { createChannelMonitorsRouter } from "./routes/channelMonitors.js";
import { createEventsRouter } from "./routes/events.js";
import { createQQWebhookRouter } from "./routes/qqWebhook.js";
import { createSettingsRouter } from "./routes/settings.js";
import { SecretCipher } from "./security/encryption.js";
import { hashPassword } from "./security/password.js";
import { LoginRateLimiter } from "./security/rateLimit.js";

export interface AppInstance {
  app: Express;
  config: AppConfig;
  repo: Repository;
  qqClient: QQBotApiClient;
  gatewayManager: QQGatewayManager;
  monitorService: ChannelMonitorService;
  close: () => void;
}

export interface CreateAppOptions {
  config?: Partial<AppConfig>;
  fetchImpl?: FetchLike;
}

export function createApp(options: CreateAppOptions = {}): AppInstance {
  const config = loadConfig(options.config);
  const db = openDatabase(config.databasePath);
  const cipher = SecretCipher.fromConfig(config.dataDir, config.encryptionKey);
  const repo = new Repository(db, cipher);
  const qqClient = new QQBotApiClient(repo, options.fetchImpl);
  const monitorService = new ChannelMonitorService(repo, qqClient, options.fetchImpl);
  const gatewayManager = new QQGatewayManager(repo, qqClient, monitorService);
  const rateLimiter = new LoginRateLimiter();

  // Optional environment-driven bootstrap for headless/container deployments
  if (repo.countAdmins() === 0 && config.adminUsername && config.adminPassword) {
    const admin = repo.createAdmin({
      username: config.adminUsername,
      displayName: "超级管理员",
      passwordHash: hashPassword(config.adminPassword),
    });
    repo.insertAuditLog({
      adminId: admin.id,
      username: admin.username,
      action: "admin.bootstrap",
      targetType: "admin",
      targetId: String(admin.id),
      status: "success",
      detail: "通过环境变量自动初始化超级管理员账号",
      ipAddress: "system",
    });
  }

  if (config.publicBaseUrl) {
    const currentSettings = repo.getSettings();
    if (!currentSettings.publicBaseUrl) {
      repo.saveSettings({ publicBaseUrl: config.publicBaseUrl });
    }
  }

  const app = express();
  if (config.trustProxy) {
    app.set("trust proxy", 1);
  }

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
    }),
  );
  app.use(cookieParser());
  app.use(
    express.json({
      limit: "2mb",
      verify: (req, _res, buf) => {
        (req as Request).rawBody = Buffer.from(buf);
      },
    }),
  );

  app.get("/api/health", (_req, res) => {
    res.json({
      status: "ok",
      service: "NewAPIBot",
      initialized: repo.countAdmins() > 0,
      timestamp: new Date().toISOString(),
    });
  });

  // Short-lived public PNG delivery endpoint (random 144-bit token, 5-min TTL) for optional QQ URL fallback
  app.get("/api/public/media/:filename", (req, res) => {
    const filename = req.params.filename;
    const match = /^([a-f0-9]{36})\.png$/.exec(filename);
    if (!match) {
      res.status(404).end();
      return;
    }
    const png = monitorService.getEphemeralImage(match[1]!);
    if (!png) {
      res.status(404).end();
      return;
    }
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "private, max-age=60");
    res.send(png);
  });

  // Public auth endpoints (login, one-time setup, status, logout) + authenticated profile/session subroutes
  app.use("/api/auth", createAuthRouter(repo, config, rateLimiter));

  // Public QQ Open Platform Bot API v2 Webhook receiver (verified via Ed25519 signature)
  app.use("/api/qq/webhook", createQQWebhookRouter(repo, qqClient, monitorService));

  // Strictly Admin-Only Management API
  const requireAdmin = createRequireAdminMiddleware(repo);
  app.use("/api/admin/bots", requireAdmin, createBotsRouter(repo, qqClient, gatewayManager));
  app.use(
    "/api/admin/channel-monitors",
    requireAdmin,
    createChannelMonitorsRouter(repo, monitorService),
  );
  app.use("/api/admin/settings", requireAdmin, createSettingsRouter(repo));
  app.use("/api/admin", requireAdmin, createEventsRouter(repo));

  // Unknown /api routes return clean JSON 404
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "NOT_FOUND", message: "接口不存在" });
  });

  // Serve compiled shadcn/ui React SPA in production/standalone mode
  const indexHtmlPath = path.join(config.webDistDir, "index.html");
  if (fs.existsSync(indexHtmlPath)) {
    app.use(express.static(config.webDistDir, { index: false }));
    app.get("/{*splat}", (_req, res) => {
      res.sendFile(indexHtmlPath);
    });
  }

  // Centralized error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = err instanceof Error ? err.message : "服务器内部错误";
    res.status(500).json({
      error: "INTERNAL_ERROR",
      message: config.nodeEnv === "production" ? "服务器内部错误" : message,
    });
  });

  if (config.enableBackgroundWorkers) {
    gatewayManager.startBackgroundLoops();
    monitorService.startScheduler();
  }

  return {
    app,
    config,
    repo,
    qqClient,
    gatewayManager,
    monitorService,
    close: () => {
      monitorService.stopScheduler();
      gatewayManager.shutdownAll();
      db.close();
    },
  };
}
