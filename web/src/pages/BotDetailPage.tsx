import * as React from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  Pencil,
  Play,
  Plug,
  PlugZap,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { BotFormDialog } from "@/components/bots/BotFormDialog";
import { BotIntentsSelector } from "@/components/bots/BotIntentsSelector";
import {
  BotEnvironmentBadge,
  BotModeBadge,
  BotStatusBadge,
} from "@/components/bots/BotStatusBadge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  api,
  ApiClientError,
  type PlatformSettings,
  type QQBotView,
  type QQConnectivityReport,
  type QQEventLog,
} from "@/lib/api";
import {
  formatDateTime,
  formatRelativeTime,
  formatTokenRemaining,
  parseWebhookUrlWarning,
} from "@/lib/utils";

export function BotDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [bot, setBot] = React.useState<QQBotView | null>(null);
  const [recentEvents, setRecentEvents] = React.useState<QQEventLog[]>([]);
  const [settings, setSettings] = React.useState<PlatformSettings | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [editOpen, setEditOpen] = React.useState(false);

  const [testing, setTesting] = React.useState(false);
  const [refreshingToken, setRefreshingToken] = React.useState(false);
  const [wsBusy, setWsBusy] = React.useState(false);
  const [report, setReport] = React.useState<QQConnectivityReport | null>(null);

  const [simMode, setSimMode] = React.useState<
    "validation" | "c2c_message" | "group_at_message" | "guild_at_message"
  >("validation");
  const [simContent, setSimContent] = React.useState("/ping 测试 QQ 开放平台 v2 Webhook 验签");
  const [simRunning, setSimRunning] = React.useState(false);
  const [simResult, setSimResult] = React.useState<{
    ok: boolean;
    mode: string;
    requestPayload: Record<string, unknown>;
    responsePayload: Record<string, unknown>;
    signature?: string;
    timestamp?: string;
  } | null>(null);

  const [intentsDraft, setIntentsDraft] = React.useState(0);
  const [savingIntents, setSavingIntents] = React.useState(false);
  const [copiedKey, setCopiedKey] = React.useState<string | null>(null);

  const loadDetail = React.useCallback(
    async (silent = false) => {
      if (!id) return;
      if (!silent) setLoading(true);
      try {
        const [botRes, settingsRes] = await Promise.all([api.getBot(id), api.getSettings()]);
        setBot(botRes.bot);
        setRecentEvents(botRes.recentEvents);
        setIntentsDraft(botRes.bot.intents);
        setSettings(settingsRes.settings);
      } catch {
        toast.error("未找到该 QQ Bot 配置");
        navigate("/bots", { replace: true });
      } finally {
        setLoading(false);
      }
    },
    [id, navigate],
  );

  React.useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      toast.success("已复制到剪贴板");
      setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 1800);
    } catch {
      toast.error("复制失败，请手动选中复制");
    }
  };

  const handleTestConnectivity = async () => {
    if (!bot) return;
    setTesting(true);
    try {
      const res = await api.testBot(bot.id);
      setReport(res.report);
      setBot(res.bot);
      if (res.report.ok) {
        toast.success("QQ 开放平台 API v2 全链路连通校验通过");
      } else {
        toast.error("连通校验未完全通过，请查看诊断步骤详情");
      }
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "连通测试失败");
    } finally {
      setTesting(false);
    }
  };

  const handleRefreshToken = async () => {
    if (!bot) return;
    setRefreshingToken(true);
    try {
      const res = await api.refreshBotToken(bot.id);
      setBot(res.bot);
      toast.success(`AccessToken 刷新成功（有效期 ${res.expiresIn} 秒）`);
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "刷新 AccessToken 失败");
    } finally {
      setRefreshingToken(false);
    }
  };

  const handleWsToggle = async (connect: boolean) => {
    if (!bot) return;
    setWsBusy(true);
    try {
      const res = connect ? await api.connectBotWs(bot.id) : await api.disconnectBotWs(bot.id);
      setBot(res.bot);
      toast.success(connect ? "已发起 WebSocket 网关连接" : "已断开 WebSocket 网关连接");
      setTimeout(() => void loadDetail(true), 1200);
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "操作失败");
    } finally {
      setWsBusy(false);
    }
  };

  const handleSimulateWebhook = async () => {
    if (!bot) return;
    setSimRunning(true);
    try {
      const res = await api.simulateWebhook(bot.id, {
        mode: simMode,
        sampleContent: simMode === "validation" ? undefined : simContent,
      });
      setSimResult(res);
      setBot(res.bot);
      toast.success(
        res.mode === "validation"
          ? "OpCode 13 回调验证签名自检通过"
          : "OpCode 0 签名事件验签自检通过",
      );
      void loadDetail(true);
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "模拟测试失败");
    } finally {
      setSimRunning(false);
    }
  };

  const handleSaveIntents = async () => {
    if (!bot) return;
    setSavingIntents(true);
    try {
      const res = await api.updateBot(bot.id, { intents: intentsDraft });
      setBot(res.bot);
      toast.success("事件订阅 Intents 已更新");
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "保存 Intents 失败");
    } finally {
      setSavingIntents(false);
    }
  };

  if (loading || !bot) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const resolvedBaseUrl =
    bot.publicBaseUrl || settings?.publicBaseUrl || window.location.origin;
  const fullWebhookUrl = `${resolvedBaseUrl.replace(/\/+$/, "")}${bot.webhookPath}`;
  const sharedWebhookUrl = `${resolvedBaseUrl.replace(/\/+$/, "")}/api/qq/webhook`;
  const webhookWarning = parseWebhookUrlWarning(fullWebhookUrl);
  const tokenInfo = formatTokenRemaining(bot.tokenExpiresAt);

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div className="space-y-2">
          <Button variant="ghost" size="sm" className="-ml-2 h-7 px-2 text-muted-foreground" asChild>
            <Link to="/bots">
              <ArrowLeft className="size-3.5" />
              返回 QQ Bot 列表
            </Link>
          </Button>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-2xl font-semibold tracking-tight">{bot.name}</h2>
            <BotStatusBadge status={bot.connectionStatus} enabled={bot.enabled} />
            <BotModeBadge mode={bot.connectionMode} />
            <BotEnvironmentBadge environment={bot.environment} />
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span className="font-mono">AppID: {bot.appId}</span>
            <span className="font-mono">AppSecret: {bot.clientSecretMasked}</span>
            {bot.botUsername && <span>平台昵称: {bot.botUsername}</span>}
            {bot.botUin && <span className="font-mono">Bot ID: {bot.botUin}</span>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
            <Pencil className="size-3.5" />
            编辑配置
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={refreshingToken}
            onClick={() => void handleRefreshToken()}
          >
            {refreshingToken ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <KeyRound className="size-3.5" />
            )}
            刷新 Token
          </Button>
          {bot.connectionMode === "websocket" && (
            <Button
              variant="outline"
              size="sm"
              disabled={wsBusy}
              onClick={() =>
                void handleWsToggle(
                  bot.connectionStatus !== "connected" && bot.connectionStatus !== "connecting",
                )
              }
            >
              {bot.connectionStatus === "connected" || bot.connectionStatus === "connecting" ? (
                <>
                  <Plug className="size-3.5" />
                  断开 WS
                </>
              ) : (
                <>
                  <PlugZap className="size-3.5" />
                  连接 WS 网关
                </>
              )}
            </Button>
          )}
          <Button size="sm" disabled={testing} onClick={() => void handleTestConnectivity()}>
            {testing ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <RefreshCw className="size-3.5" />
            )}
            测试 API v2 连通性
          </Button>
        </div>
      </div>

      {bot.lastError && (
        <Alert variant="destructive">
          <AlertTriangle className="size-4" />
          <AlertTitle>最近一次异常诊断</AlertTitle>
          <AlertDescription className="text-xs">
            <span>{bot.lastError}</span>
            {bot.lastTraceId && (
              <span className="font-mono">QQ TraceID: {bot.lastTraceId}</span>
            )}
          </AlertDescription>
        </Alert>
      )}

      <Tabs defaultValue="connection">
        <TabsList className="w-full justify-start sm:w-fit">
          <TabsTrigger value="connection">接入配置与诊断</TabsTrigger>
          <TabsTrigger value="simulator">Webhook 验签自检</TabsTrigger>
          <TabsTrigger value="intents">订阅 Intents</TabsTrigger>
          <TabsTrigger value="events">最近事件 ({recentEvents.length})</TabsTrigger>
        </TabsList>

        {/* Tab 1: Connection & Diagnostics */}
        <TabsContent value="connection" className="space-y-6 pt-2">
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Webhook Endpoint Card */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Webhook 回调与 Ed25519 安全配置</CardTitle>
                <CardDescription>
                  在 QQ 开放平台「开发管理 → 回调配置」粘贴下方地址，系统自动处理 OpCode 13 验证与签名校验。
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">专属回调地址（推荐）</Label>
                  <div className="flex gap-2">
                    <Input readOnly value={fullWebhookUrl} className="font-mono text-xs" />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={() => void copyText("webhook", fullWebhookUrl)}
                      aria-label="复制专属回调地址"
                    >
                      {copiedKey === "webhook" ? (
                        <Check className="size-4 text-emerald-600" />
                      ) : (
                        <Copy className="size-4" />
                      )}
                    </Button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">
                    多 Bot 通用回调地址（按 Header <code className="font-mono">X-Bot-Appid</code> 自动路由）
                  </Label>
                  <div className="flex gap-2">
                    <Input readOnly value={sharedWebhookUrl} className="font-mono text-xs" />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={() => void copyText("shared", sharedWebhookUrl)}
                      aria-label="复制通用回调地址"
                    >
                      {copiedKey === "shared" ? (
                        <Check className="size-4 text-emerald-600" />
                      ) : (
                        <Copy className="size-4" />
                      )}
                    </Button>
                  </div>
                </div>

                {webhookWarning && (
                  <Alert variant="warning">
                    <AlertTriangle className="size-4" />
                    <AlertDescription className="text-xs">
                      {webhookWarning}。建议在「平台设置」中配置公网 HTTPS 回调域名。
                    </AlertDescription>
                  </Alert>
                )}

                <Separator />

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs text-muted-foreground">
                      Ed25519 派生公钥 (Hex · 由 AppSecret 自动计算)
                    </Label>
                    <Badge variant="outline" className="text-[10px]">
                      RFC 8032 / API v2
                    </Badge>
                  </div>
                  <div className="flex gap-2">
                    <Input
                      readOnly
                      value={bot.ed25519PublicKeyHex}
                      className="font-mono text-[11px]"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={() => void copyText("pubkey", bot.ed25519PublicKeyHex)}
                      aria-label="复制 Ed25519 公钥"
                    >
                      {copiedKey === "pubkey" ? (
                        <Check className="size-4 text-emerald-600" />
                      ) : (
                        <Copy className="size-4" />
                      )}
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/30 p-3 text-xs">
                  <div>
                    <div className="text-muted-foreground">最近回调验证 (OpCode 13)</div>
                    <div className="mt-1 font-medium tabular-nums">
                      {formatDateTime(bot.webhookVerifiedAt)}
                    </div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">最近收到事件</div>
                    <div className="mt-1 font-medium tabular-nums">
                      {formatRelativeTime(bot.lastEventAt)}
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* AccessToken & Runtime Card */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base">OAuth2 AccessToken 与运行态</CardTitle>
                <CardDescription>
                  调用地址：<code className="font-mono text-xs">{bot.apiBaseUrl}</code>
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="rounded-lg border p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium">AccessToken 缓存状态</span>
                    <Badge variant={tokenInfo.valid ? "success" : "secondary"}>
                      {tokenInfo.label}
                    </Badge>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-emerald-500 transition-all"
                      style={{ width: `${tokenInfo.percent}%` }}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1 text-xs text-muted-foreground">
                    <div>
                      最近刷新：<span className="text-foreground tabular-nums">{formatDateTime(bot.tokenLastRefreshedAt)}</span>
                    </div>
                    <div>
                      过期时间：<span className="text-foreground tabular-nums">{formatDateTime(bot.tokenExpiresAt)}</span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-lg border bg-muted/25 p-3">
                    <div className="text-muted-foreground">鉴权 Header 格式</div>
                    <div className="mt-1 font-mono text-foreground">
                      Authorization: QQBot &lt;token&gt;
                    </div>
                  </div>
                  <div className="rounded-lg border bg-muted/25 p-3">
                    <div className="text-muted-foreground">最近 QQ TraceID</div>
                    <div className="mt-1 font-mono text-foreground truncate">
                      {bot.lastTraceId || "暂无记录"}
                    </div>
                  </div>
                  <div className="rounded-lg border bg-muted/25 p-3">
                    <div className="text-muted-foreground">WebSocket 分片配置</div>
                    <div className="mt-1 font-mono text-foreground">
                      [{bot.shardIndex}, {bot.shardCount}]
                    </div>
                  </div>
                  <div className="rounded-lg border bg-muted/25 p-3">
                    <div className="text-muted-foreground">自动测试回复 (/ping)</div>
                    <div className="mt-1 font-medium text-foreground">
                      {bot.autoReplyEnabled ? `已开启 (${bot.autoReplyKeyword})` : "未开启"}
                    </div>
                  </div>
                </div>

                {bot.connectionMode === "websocket" && (
                  <div className="rounded-lg border bg-muted/25 p-3 text-xs space-y-1">
                    <div className="font-medium text-foreground">WebSocket 会话详情</div>
                    <div className="grid grid-cols-3 gap-2 pt-1 text-muted-foreground">
                      <div>
                        Session:{" "}
                        <span className="font-mono text-foreground">
                          {bot.wsSessionId ? `${bot.wsSessionId.slice(0, 12)}...` : "—"}
                        </span>
                      </div>
                      <div>
                        最新 Seq:{" "}
                        <span className="font-mono text-foreground tabular-nums">
                          {bot.wsLastSeq ?? "—"}
                        </span>
                      </div>
                      <div>
                        心跳延迟:{" "}
                        <span className="font-mono text-foreground tabular-nums">
                          {bot.wsLatencyMs !== null ? `${bot.wsLatencyMs} ms` : "—"}
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Connectivity Diagnostic Report */}
          {report && (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <ShieldCheck className="size-4" />
                    API v2 连通性诊断报告
                  </CardTitle>
                  <CardDescription>
                    检测时间：{formatDateTime(report.testedAt)} · 凭证接口：{report.tokenEndpoint}
                  </CardDescription>
                </div>
                <Badge variant={report.ok ? "success" : "destructive"}>
                  {report.ok ? "全部通过" : "存在异常"}
                </Badge>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {report.steps.map((step) => (
                  <div
                    key={step.step}
                    className="flex flex-col justify-between gap-2 rounded-lg border p-3.5 sm:flex-row sm:items-center"
                  >
                    <div className="flex items-start gap-2.5">
                      {step.ok ? (
                        <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <XCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
                      )}
                      <div className="space-y-0.5">
                        <div className="text-sm font-medium">{step.label}</div>
                        <div className="text-xs text-muted-foreground">{step.message}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 font-mono text-xs text-muted-foreground">
                      {step.errCode !== undefined && (
                        <Badge variant="destructive" className="font-mono">
                          code: {step.errCode}
                        </Badge>
                      )}
                      {step.traceId && <span>trace: {step.traceId}</span>}
                      <span className="tabular-nums">{step.latencyMs} ms</span>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* Tab 2: Webhook Ed25519 Self-Test Simulator */}
        <TabsContent value="simulator" className="space-y-4 pt-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Sparkles className="size-4" />
                QQ Webhook Ed25519 签名与回调自检工具
              </CardTitle>
              <CardDescription>
                无需公网穿透即可在本地完整验证当前 Bot 的 AppSecret 密钥派生、OpCode 13 回调签名与 OpCode 0 事件验签链路。
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-2">
                  <Label>模拟回调场景</Label>
                  <Select
                    value={simMode}
                    onValueChange={(v) => setSimMode(v as typeof simMode)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="validation">
                        OpCode 13 回调地址验证 (plain_token 签名)
                      </SelectItem>
                      <SelectItem value="group_at_message">
                        OpCode 0 群聊 @消息 (GROUP_AT_MESSAGE_CREATE)
                      </SelectItem>
                      <SelectItem value="c2c_message">
                        OpCode 0 单聊消息 (C2C_MESSAGE_CREATE)
                      </SelectItem>
                      <SelectItem value="guild_at_message">
                        OpCode 0 频道 @消息 (AT_MESSAGE_CREATE)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {simMode !== "validation" && (
                  <div className="space-y-2 sm:col-span-2">
                    <Label>模拟消息文本内容</Label>
                    <Input
                      value={simContent}
                      onChange={(e) => setSimContent(e.target.value)}
                      placeholder="输入模拟消息正文..."
                    />
                  </div>
                )}
              </div>

              <Button disabled={simRunning} onClick={() => void handleSimulateWebhook()}>
                {simRunning ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Play className="size-4" />
                )}
                执行 Ed25519 验签自检
              </Button>

              {simResult && (
                <div className="grid gap-4 pt-2 lg:grid-cols-2">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-medium">
                      <span>模拟请求 Payload（含 Ed25519 签名头）</span>
                      <Badge variant={simResult.ok ? "success" : "destructive"}>
                        {simResult.ok ? "Ed25519 验签通过" : "验签失败"}
                      </Badge>
                    </div>
                    <pre className="max-h-72 overflow-auto rounded-lg border bg-muted/40 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap break-all">
                      {JSON.stringify(simResult.requestPayload, null, 2)}
                    </pre>
                  </div>
                  <div className="space-y-1.5">
                    <div className="text-xs font-medium">服务端回包 Payload</div>
                    <pre className="max-h-72 overflow-auto rounded-lg border bg-muted/40 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap break-all">
                      {JSON.stringify(simResult.responsePayload, null, 2)}
                    </pre>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 3: Intents Configuration */}
        <TabsContent value="intents" className="pt-2">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-4">
              <div>
                <CardTitle className="text-base">事件订阅 Intents 位掩码</CardTitle>
                <CardDescription>
                  请仅勾选 QQ 开放平台已授权的事件类型，避免 WebSocket 鉴权时触发 4014 无权限断开。
                </CardDescription>
              </div>
              <Button
                size="sm"
                disabled={savingIntents || intentsDraft === bot.intents}
                onClick={() => void handleSaveIntents()}
              >
                {savingIntents && <Loader2 className="size-3.5 animate-spin" />}
                保存 Intents 配置
              </Button>
            </CardHeader>
            <CardContent>
              <BotIntentsSelector value={intentsDraft} onChange={setIntentsDraft} />
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 4: Recent Events */}
        <TabsContent value="events" className="pt-2">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base">该机器人最近事件记录</CardTitle>
                <CardDescription>展示最近 20 条 Webhook / WebSocket 与诊断自检记录</CardDescription>
              </div>
              <Button variant="outline" size="sm" asChild>
                <Link to={`/events?botId=${bot.id}`}>前往完整事件日志</Link>
              </Button>
            </CardHeader>
            <CardContent>
              {recentEvents.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  暂无事件记录，可前往「Webhook 验签自检」发起一次模拟测试。
                </p>
              ) : (
                <div className="rounded-lg border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>时间</TableHead>
                        <TableHead>来源 / OpCode</TableHead>
                        <TableHead>事件类型</TableHead>
                        <TableHead>验签状态</TableHead>
                        <TableHead>摘要</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {recentEvents.map((evt) => (
                        <TableRow key={evt.id}>
                          <TableCell className="text-xs text-muted-foreground tabular-nums">
                            {formatDateTime(evt.created_at)}
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className="font-mono text-[11px]">
                              {evt.source} · op:{evt.op_code}
                            </Badge>
                          </TableCell>
                          <TableCell className="font-mono text-xs font-medium">
                            {evt.event_type}
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={
                                evt.status === "ok"
                                  ? "success"
                                  : evt.status === "rejected"
                                    ? "destructive"
                                    : "warning"
                              }
                            >
                              {evt.signature_valid === 1
                                ? "验签通过"
                                : evt.signature_valid === 0
                                  ? "验签拒绝"
                                  : evt.status === "ok"
                                    ? "正常"
                                    : "异常"}
                            </Badge>
                          </TableCell>
                          <TableCell className="max-w-xs truncate text-xs text-muted-foreground">
                            {evt.summary}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <BotFormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        editingBot={bot}
        onSaved={(updated) => {
          setBot(updated);
          setIntentsDraft(updated.intents);
        }}
      />
    </div>
  );
}
