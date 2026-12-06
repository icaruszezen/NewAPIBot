import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(d);
}

export function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return "暂无记录";
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms)) return "—";
  if (ms < 0) {
    const absSec = Math.round(Math.abs(ms) / 1000);
    if (absSec < 60) return `${absSec} 秒后`;
    const mins = Math.round(absSec / 60);
    if (mins < 60) return `${mins} 分钟后`;
    const hours = Math.round(mins / 60);
    return `${hours} 小时后`;
  }
  const sec = Math.floor(ms / 1000);
  if (sec < 60) return `${Math.max(1, sec)} 秒前`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} 分钟前`;
  const hour = Math.floor(min / 60);
  if (hour < 24) return `${hour} 小时前`;
  const day = Math.floor(hour / 24);
  return `${day} 天前`;
}

export function formatTokenRemaining(expiresAt: string | null | undefined): {
  valid: boolean;
  label: string;
  percent: number;
} {
  if (!expiresAt) {
    return { valid: false, label: "尚未换取", percent: 0 };
  }
  const remainingSec = Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000);
  if (remainingSec <= 0) {
    return { valid: false, label: "已过期", percent: 0 };
  }
  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  const percent = Math.min(100, Math.max(2, Math.round((remainingSec / 7200) * 100)));
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;
    return { valid: true, label: `剩余 ${hrs}h ${remMins}m`, percent };
  }
  return { valid: true, label: `剩余 ${mins}m ${secs}s`, percent };
}

export function parseWebhookUrlWarning(url: string): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") {
      return "QQ 开放平台正式 Webhook 回调要求使用 HTTPS 协议";
    }
    const port = parsed.port ? Number(parsed.port) : 443;
    if (![80, 443, 8080, 8443].includes(port)) {
      return `端口 ${port} 不在 QQ 开放平台允许列表（仅支持 80、443、8080、8443）`;
    }
    return null;
  } catch {
    return "URL 格式无效";
  }
}
