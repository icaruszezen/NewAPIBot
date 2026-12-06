import path from "node:path";
import { fileURLToPath } from "node:url";

export interface AppConfig {
  port: number;
  host: string;
  nodeEnv: string;
  dataDir: string;
  databasePath: string;
  encryptionKey?: string;
  adminUsername?: string;
  adminPassword?: string;
  publicBaseUrl?: string;
  trustProxy: boolean;
  cookieSecure: boolean;
  webDistDir: string;
  enableBackgroundWorkers: boolean;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");

function parseBool(val: string | undefined, fallback = false): boolean {
  if (val === undefined) return fallback;
  return ["1", "true", "yes", "on"].includes(val.toLowerCase());
}

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  const dataDir = overrides.dataDir ?? process.env.DATA_DIR ?? path.resolve(REPO_ROOT, "data");
  const databasePath =
    overrides.databasePath ?? process.env.DATABASE_PATH ?? path.join(dataDir, "newapibot.db");
  const webDistDir = overrides.webDistDir ?? path.resolve(REPO_ROOT, "web", "dist");

  return {
    port: overrides.port ?? Number(process.env.PORT ?? 3000),
    host: overrides.host ?? process.env.HOST ?? "0.0.0.0",
    nodeEnv: overrides.nodeEnv ?? process.env.NODE_ENV ?? "development",
    dataDir,
    databasePath,
    encryptionKey: overrides.encryptionKey ?? process.env.APP_ENCRYPTION_KEY,
    adminUsername: overrides.adminUsername ?? process.env.ADMIN_USERNAME,
    adminPassword: overrides.adminPassword ?? process.env.ADMIN_PASSWORD,
    publicBaseUrl: overrides.publicBaseUrl ?? process.env.PUBLIC_BASE_URL,
    trustProxy: overrides.trustProxy ?? parseBool(process.env.TRUST_PROXY, false),
    cookieSecure: overrides.cookieSecure ?? parseBool(process.env.COOKIE_SECURE, false),
    webDistDir,
    enableBackgroundWorkers: overrides.enableBackgroundWorkers ?? true,
  };
}
