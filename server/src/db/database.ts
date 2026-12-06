import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

export type AppDatabase = DatabaseSync;

export function openDatabase(databasePath: string): AppDatabase {
  if (databasePath !== ":memory:") {
    fs.mkdirSync(path.dirname(databasePath), { recursive: true });
  }

  const db = new DatabaseSync(databasePath);
  if (databasePath !== ":memory:") {
    db.exec("PRAGMA journal_mode = WAL;");
  }
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA busy_timeout = 5000;");

  migrateSchema(db);
  return db;
}

function migrateSchema(db: AppDatabase): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'admin' CHECK (role = 'admin'),
      disabled INTEGER NOT NULL DEFAULT 0,
      last_login_at TEXT,
      last_login_ip TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      admin_id INTEGER NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      ip_address TEXT,
      user_agent TEXT,
      remember_me INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      last_active_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (admin_id) REFERENCES admins(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_admin_id ON sessions(admin_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

    CREATE TABLE IF NOT EXISTS qq_bots (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      app_id TEXT NOT NULL UNIQUE,
      client_secret_enc TEXT NOT NULL,
      environment TEXT NOT NULL DEFAULT 'production' CHECK (environment IN ('production', 'sandbox')),
      connection_mode TEXT NOT NULL DEFAULT 'webhook' CHECK (connection_mode IN ('webhook', 'websocket')),
      enabled INTEGER NOT NULL DEFAULT 1,
      intents INTEGER NOT NULL DEFAULT 1107296256,
      shard_index INTEGER NOT NULL DEFAULT 0,
      shard_count INTEGER NOT NULL DEFAULT 1,
      public_base_url TEXT NOT NULL DEFAULT '',
      auto_reply_enabled INTEGER NOT NULL DEFAULT 0,
      auto_reply_keyword TEXT NOT NULL DEFAULT '/ping',
      auto_reply_text TEXT NOT NULL DEFAULT 'pong! NewAPIBot QQ 开放平台 v2 连通正常。',
      cached_access_token_enc TEXT,
      token_expires_at TEXT,
      token_last_refreshed_at TEXT,
      bot_uin TEXT,
      bot_username TEXT,
      bot_avatar TEXT,
      connection_status TEXT NOT NULL DEFAULT 'disconnected',
      last_error TEXT,
      last_trace_id TEXT,
      webhook_verified_at TEXT,
      last_event_at TEXT,
      ws_session_id TEXT,
      ws_last_seq INTEGER,
      ws_latency_ms INTEGER,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_qq_bots_app_id ON qq_bots(app_id);

    CREATE TABLE IF NOT EXISTS qq_event_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bot_id TEXT NOT NULL,
      source TEXT NOT NULL CHECK (source IN ('webhook', 'websocket', 'diagnostic')),
      op_code INTEGER NOT NULL,
      event_type TEXT NOT NULL,
      event_id TEXT,
      signature_valid INTEGER,
      status TEXT NOT NULL CHECK (status IN ('ok', 'rejected', 'error')),
      summary TEXT NOT NULL DEFAULT '',
      headers_json TEXT,
      payload_json TEXT NOT NULL,
      response_json TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (bot_id) REFERENCES qq_bots(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_qq_event_logs_bot_created ON qq_event_logs(bot_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_qq_event_logs_created ON qq_event_logs(created_at DESC);

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_id INTEGER,
      username TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT,
      target_id TEXT,
      status TEXT NOT NULL CHECK (status IN ('success', 'failure')),
      detail TEXT,
      ip_address TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);

    CREATE TABLE IF NOT EXISTS system_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS channel_monitor_tasks (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      bot_id TEXT NOT NULL,
      monitor_page_url TEXT NOT NULL,
      api_endpoint_url TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      site_title TEXT NOT NULL DEFAULT '',
      image_theme TEXT NOT NULL DEFAULT 'light' CHECK (image_theme IN ('light', 'dark')),
      columns INTEGER NOT NULL DEFAULT 3,
      only_abnormal INTEGER NOT NULL DEFAULT 0,
      include_text_summary INTEGER NOT NULL DEFAULT 1,
      keyword_trigger_enabled INTEGER NOT NULL DEFAULT 1,
      trigger_keywords TEXT NOT NULL DEFAULT '渠道监控,渠道状态,/monitor',
      keyword_match_mode TEXT NOT NULL DEFAULT 'contains' CHECK (keyword_match_mode IN ('contains', 'exact', 'prefix')),
      keyword_cooldown_seconds INTEGER NOT NULL DEFAULT 30,
      keyword_scope TEXT NOT NULL DEFAULT 'all' CHECK (keyword_scope IN ('all', 'targets_only')),
      schedule_enabled INTEGER NOT NULL DEFAULT 0,
      schedule_type TEXT NOT NULL DEFAULT 'interval' CHECK (schedule_type IN ('interval', 'cron')),
      schedule_interval_minutes INTEGER NOT NULL DEFAULT 60,
      schedule_cron TEXT NOT NULL DEFAULT '0 */1 * * *',
      schedule_timezone TEXT NOT NULL DEFAULT 'Asia/Shanghai',
      schedule_only_on_alert INTEGER NOT NULL DEFAULT 0,
      next_run_at TEXT,
      targets_json TEXT NOT NULL DEFAULT '[]',
      last_fetched_at TEXT,
      last_sent_at TEXT,
      last_status TEXT NOT NULL DEFAULT 'idle' CHECK (last_status IN ('idle', 'ok', 'error')),
      last_error TEXT,
      last_summary_json TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (bot_id) REFERENCES qq_bots(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_channel_monitor_tasks_bot_id ON channel_monitor_tasks(bot_id);
    CREATE INDEX IF NOT EXISTS idx_channel_monitor_tasks_schedule ON channel_monitor_tasks(enabled, schedule_enabled, next_run_at);

    CREATE TABLE IF NOT EXISTS channel_monitor_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_id TEXT NOT NULL,
      bot_id TEXT NOT NULL,
      trigger_source TEXT NOT NULL CHECK (trigger_source IN ('schedule', 'keyword', 'manual', 'preview')),
      trigger_detail TEXT NOT NULL DEFAULT '',
      target_type TEXT,
      target_id TEXT,
      status TEXT NOT NULL CHECK (status IN ('success', 'partial', 'error', 'skipped')),
      monitor_total INTEGER NOT NULL DEFAULT 0,
      monitor_up INTEGER NOT NULL DEFAULT 0,
      monitor_degraded INTEGER NOT NULL DEFAULT 0,
      monitor_down INTEGER NOT NULL DEFAULT 0,
      image_width INTEGER,
      image_height INTEGER,
      image_bytes INTEGER,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      error_message TEXT,
      delivery_results_json TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (task_id) REFERENCES channel_monitor_tasks(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_channel_monitor_runs_task_created ON channel_monitor_runs(task_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_channel_monitor_runs_created ON channel_monitor_runs(created_at DESC);
  `);
}
