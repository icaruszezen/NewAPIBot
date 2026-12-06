import * as React from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  Bot,
  CheckCircle2,
  ExternalLink,
  HeartPulse,
  KeyRound,
  Plus,
  RefreshCw,
  ShieldCheck,
  Webhook,
} from "lucide-react";
import { toast } from "sonner";
import { BotFormDialog } from "@/components/bots/BotFormDialog";
import {
  BotEnvironmentBadge,
  BotModeBadge,
  BotStatusBadge,
} from "@/components/bots/BotStatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { api, type OverviewResponse } from "@/lib/api";
import { formatRelativeTime, formatTokenRemaining } from "@/lib/utils";

export function DashboardPage() {
  const navigate = useNavigate();
  const [data, setData] = React.useState<OverviewResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [createOpen, setCreateOpen] = React.useState(false);

  const loadOverview = React.useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await api.getOverview();
      setData(res);
    } catch {
      toast.error("加载概览数据失败");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const metrics = data?.metrics;

  return (
    <div className="space-y-6">
      {/* Top Action Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">控制平面概览</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            统一管理 QQ 开放平台 API v2 机器人凭证、Webhook Ed25519 验签与事件流状态。
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void loadOverview(true)}>
            <RefreshCw className="size-3.5" />
            刷新状态
          </Button>
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="size-4" />
            接入 QQ Bot
          </Button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="py-4">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1">
            <CardDescription className="text-xs font-medium">已配置 QQ Bot</CardDescription>
            <Bot className="size-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-8 w-16" />
            ) : (
              <>
                <div className="text-2xl font-semibold tabular-nums">{metrics?.totalBots ?? 0}</div>
                <p className="mt-1 text-xs text-muted-foreground">
                  已启用 {metrics?.enabledBots ?? 0} 个 · 运行就绪 {metrics?.healthyBots ?? 0} 个
                </p>
              </>
            )}
          </CardContent>
        </Card>

        <Card className="py-4">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1">
            <CardDescription className="text-xs font-medium">AccessToken 有效凭证</CardDescription>
            <KeyRound className="size-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-8 w-16" />
            ) : (
              <>
                <div className="text-2xl font-semibold tabular-nums">
                  {metrics?.validTokens ?? 0}
                  <span className="ml-1 text-sm font-normal text-muted-foreground">
                    / {metrics?.totalBots ?? 0}
                  </span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  OAuth2 凭证每 7200 秒提前 60 秒自动续期
                </p>
              </>
            )}
          </CardContent>
        </Card>

        <Card className="py-4">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1">
            <CardDescription className="text-xs font-medium">近 24h 接收事件</CardDescription>
            <Activity className="size-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-8 w-16" />
            ) : (
              <>
                <div className="text-2xl font-semibold tabular-nums">{metrics?.events24h ?? 0}</div>
                <p className="mt-1 text-xs text-muted-foreground">
                  拦截异常/验签失败 {metrics?.rejectedEvents24h ?? 0} 次
                </p>
              </>
            )}
          </CardContent>
        </Card>

        <Card className="py-4">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1">
            <CardDescription className="text-xs font-medium">管理员活跃会话</CardDescription>
            <ShieldCheck className="size-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-8 w-16" />
            ) : (
              <>
                <div className="text-2xl font-semibold tabular-nums">
                  {metrics?.activeSessions ?? 1}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  公开注册已关闭 · 仅管理员凭据可访问
                </p>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Main Content Split */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Left 2 Columns: Bots List + Channel Monitoring */}
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base">QQ 开放平台机器人实例</CardTitle>
                <CardDescription>点击任意机器人查看 Webhook 回调地址、令牌状态与在线诊断</CardDescription>
              </div>
              <Button variant="ghost" size="sm" asChild>
                <Link to="/bots">
                  全部管理
                  <ArrowRight className="size-3.5" />
                </Link>
              </Button>
            </CardHeader>
            <CardContent>
              {loading ? (
                <div className="space-y-3">
                  <Skeleton className="h-16 w-full" />
                  <Skeleton className="h-16 w-full" />
                </div>
              ) : !data?.bots.length ? (
                <div className="flex flex-col items-center justify-center rounded-lg border border-dashed py-10 text-center">
                  <Bot className="size-8 text-muted-foreground/60" />
                  <p className="mt-3 text-sm font-medium">尚未接入任何 QQ 机器人</p>
                  <p className="mt-1 max-w-sm text-xs text-muted-foreground">
                    准备好 QQ 开放平台的 AppID 与 AppSecret，几秒钟即可完成 API v2 Webhook 回调或 WebSocket 网关接入。
                  </p>
                  <Button size="sm" className="mt-4" onClick={() => setCreateOpen(true)}>
                    <Plus className="size-4" />
                    立即接入第一个 QQ Bot
                  </Button>
                </div>
              ) : (
                <div className="divide-y rounded-lg border">
                  {data.bots.map((bot) => {
                    const tokenInfo = formatTokenRemaining(bot.tokenExpiresAt);
                    return (
                      <div
                        key={bot.id}
                        onClick={() => navigate(`/bots/${bot.id}`)}
                        className="flex cursor-pointer flex-col justify-between gap-3 p-4 transition-colors hover:bg-muted/40 sm:flex-row sm:items-center"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium text-sm truncate">{bot.name}</span>
                            <BotStatusBadge status={bot.connectionStatus} enabled={bot.enabled} />
                            <BotModeBadge mode={bot.connectionMode} />
                            <BotEnvironmentBadge environment={bot.environment} />
                          </div>
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                            <span className="font-mono">AppID: {bot.appId}</span>
                            {bot.botUsername && <span>开放平台名称: {bot.botUsername}</span>}
                            <span>24h 事件: {bot.eventCount24h}</span>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-3">
                          <div className="text-right">
                            <div className="text-xs font-medium tabular-nums">
                              Token: {tokenInfo.label}
                            </div>
                            <div className="mt-1 h-1.5 w-24 overflow-hidden rounded-full bg-muted">
                              <div
                                className="h-full rounded-full bg-emerald-500 transition-all"
                                style={{ width: `${tokenInfo.percent}%` }}
                              />
                            </div>
                          </div>
                          <ArrowRight className="size-4 text-muted-foreground" />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <HeartPulse className="size-4" />
                  NewAPI 渠道监控推送
                </CardTitle>
                <CardDescription>
                  已配置 {metrics?.totalMonitors ?? 0} 个任务 · 定时推送 {metrics?.scheduledMonitors ?? 0} 个 · 近 24h 执行 {metrics?.monitorRuns24h ?? 0} 次
                </CardDescription>
              </div>
              <Button variant="ghost" size="sm" asChild>
                <Link to="/channel-monitors">
                  管理监控
                  <ArrowRight className="size-3.5" />
                </Link>
              </Button>
            </CardHeader>
            <CardContent>
              {loading ? (
                <Skeleton className="h-16 w-full" />
              ) : !data?.channelMonitors?.length ? (
                <div className="flex flex-col items-center justify-center rounded-lg border border-dashed py-8 text-center">
                  <HeartPulse className="size-7 text-muted-foreground/60" />
                  <p className="mt-2.5 text-sm font-medium">尚未配置 NewAPI 渠道监控</p>
                  <p className="mt-1 max-w-md text-xs text-muted-foreground">
                    填入 New API 渠道监控页面地址，机器人即可生成高清监控卡片图并定时发送或响应 QQ 关键词触发。
                  </p>
                  <Button variant="outline" size="sm" className="mt-3.5" asChild>
                    <Link to="/channel-monitors">前往配置渠道监控</Link>
                  </Button>
                </div>
              ) : (
                <div className="divide-y rounded-lg border">
                  {data.channelMonitors.slice(0, 4).map((task) => (
                    <div
                      key={task.id}
                      onClick={() => navigate(`/channel-monitors/${task.id}`)}
                      className="flex cursor-pointer flex-col justify-between gap-2.5 p-3.5 transition-colors hover:bg-muted/40 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium truncate">{task.name}</span>
                          <Badge variant={task.enabled ? "success" : "secondary"} className="text-[11px]">
                            {task.enabled ? "启用中" : "已暂停"}
                          </Badge>
                          {task.scheduleEnabled && (
                            <Badge variant="outline" className="text-[11px] font-mono">
                              {task.scheduleType === "cron"
                                ? task.scheduleCron
                                : `每 ${task.scheduleIntervalMinutes}m`}
                            </Badge>
                          )}
                          {task.keywordTriggerEnabled && (
                            <Badge variant="outline" className="text-[11px]">
                              关键词: {task.triggerKeywords.slice(0, 2).join(" / ")}
                            </Badge>
                          )}
                        </div>
                        <div className="truncate font-mono text-xs text-muted-foreground">
                          {task.monitorPageUrl}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2 text-xs">
                        {task.lastSummary && (
                          <span className="tabular-nums text-muted-foreground">
                            正常 {task.lastSummary.up}/{task.lastSummary.total}
                          </span>
                        )}
                        <ArrowRight className="size-4 text-muted-foreground" />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Quick Setup Checklist + Recent Events */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Webhook className="size-4" />
                QQ Bot API v2 接入指引
              </CardTitle>
              <CardDescription>严格遵循 QQ 机器人官方 API v2 协议</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="flex items-start gap-2.5">
                <Badge variant="outline" className="mt-0.5 size-5 justify-center p-0 font-mono">
                  1
                </Badge>
                <div className="space-y-0.5">
                  <div className="font-medium text-foreground">获取 AppID 与 AppSecret</div>
                  <p className="text-muted-foreground">
                    登录 QQ 开放平台管理端，在「开发设置」复制机器人 AppID 与 AppSecret（旧版 Token 鉴权已废弃）。
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <Badge variant="outline" className="mt-0.5 size-5 justify-center p-0 font-mono">
                  2
                </Badge>
                <div className="space-y-0.5">
                  <div className="font-medium text-foreground">在本后台录入并测试凭证</div>
                  <p className="text-muted-foreground">
                    系统自动调用 <code className="font-mono">/app/getAppAccessToken</code> 换取 AccessToken 并通过 <code className="font-mono">/users/@me</code> 校验身份。
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <Badge variant="outline" className="mt-0.5 size-5 justify-center p-0 font-mono">
                  3
                </Badge>
                <div className="space-y-0.5">
                  <div className="font-medium text-foreground">配置 Webhook 回调或 WSS 网关</div>
                  <p className="text-muted-foreground">
                    将生成的 HTTPS 回调地址（端口 80/443/8080/8443）填入开放平台，本后台自动响应 OpCode 13 Ed25519 验签。
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 pt-1">
                <Button variant="outline" size="sm" className="w-full" asChild>
                  <a
                    href="https://bot.q.qq.com/wiki/develop/api-v2/"
                    target="_blank"
                    rel="noreferrer"
                  >
                    查看 QQ 官方文档
                    <ExternalLink className="size-3.5" />
                  </a>
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-base">最近事件动态</CardTitle>
              <Button variant="ghost" size="sm" asChild>
                <Link to="/events">查看全部</Link>
              </Button>
            </CardHeader>
            <CardContent>
              {loading ? (
                <div className="space-y-2">
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                </div>
              ) : !data?.recentEvents.length ? (
                <p className="py-4 text-center text-xs text-muted-foreground">
                  暂无事件记录，可在 Bot 详情页执行 Webhook 自检模拟。
                </p>
              ) : (
                <div className="space-y-2.5">
                  {data.recentEvents.slice(0, 5).map((evt) => (
                    <div
                      key={evt.id}
                      className="flex items-start justify-between gap-2 rounded-md border bg-muted/20 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5">
                          <CheckCircle2
                            className={
                              evt.status === "ok"
                                ? "size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                                : "size-3.5 shrink-0 text-destructive"
                            }
                          />
                          <span className="font-mono font-medium truncate">{evt.event_type}</span>
                        </div>
                        <p className="truncate text-muted-foreground">{evt.summary}</p>
                      </div>
                      <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
                        {formatRelativeTime(evt.created_at)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <BotFormDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onSaved={(bot) => {
          void loadOverview(true);
          navigate(`/bots/${bot.id}`);
        }}
      />
    </div>
  );
}
