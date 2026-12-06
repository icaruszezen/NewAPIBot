import { Badge } from "@/components/ui/badge";
import type {
  QQBotConnectionMode,
  QQBotConnectionStatus,
  QQBotEnvironment,
} from "@/lib/api";

export function BotStatusBadge({
  status,
  enabled,
}: {
  status: QQBotConnectionStatus;
  enabled: boolean;
}) {
  if (!enabled) {
    return (
      <Badge variant="secondary" className="gap-1.5">
        <span className="size-1.5 rounded-full bg-muted-foreground/60" />
        已停用
      </Badge>
    );
  }

  switch (status) {
    case "connected":
      return (
        <Badge variant="success" className="gap-1.5">
          <span className="size-1.5 rounded-full bg-emerald-500" />
          WS 已在线
        </Badge>
      );
    case "webhook_ready":
      return (
        <Badge variant="success" className="gap-1.5">
          <span className="size-1.5 rounded-full bg-emerald-500" />
          Webhook 就绪
        </Badge>
      );
    case "connecting":
      return (
        <Badge variant="warning" className="gap-1.5">
          <span className="size-1.5 rounded-full bg-amber-500 animate-pulse" />
          连接中
        </Badge>
      );
    case "error":
      return (
        <Badge variant="destructive" className="gap-1.5">
          <span className="size-1.5 rounded-full bg-destructive" />
          配置或连接异常
        </Badge>
      );
    default:
      return (
        <Badge variant="outline" className="gap-1.5">
          <span className="size-1.5 rounded-full bg-muted-foreground/70" />
          待连接
        </Badge>
      );
  }
}

export function BotEnvironmentBadge({ environment }: { environment: QQBotEnvironment }) {
  if (environment === "sandbox") {
    return <Badge variant="warning">沙箱环境</Badge>;
  }
  return <Badge variant="outline">正式环境</Badge>;
}

export function BotModeBadge({ mode }: { mode: QQBotConnectionMode }) {
  if (mode === "webhook") {
    return <Badge variant="info">Webhook 回调</Badge>;
  }
  return <Badge variant="secondary">WebSocket 网关</Badge>;
}
