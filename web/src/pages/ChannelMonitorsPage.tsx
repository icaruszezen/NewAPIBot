import * as React from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  Bot,
  Clock,
  Download,
  ExternalLink,
  Eye,
  HeartPulse,
  Loader2,
  MessageSquareText,
  Pencil,
  Plus,
  RefreshCw,
  Send,
  Settings2,
  Trash2,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { ChannelMonitorFormDialog } from "@/components/monitors/ChannelMonitorFormDialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  api,
  ApiClientError,
  type ChannelMonitorImageTheme,
  type ChannelMonitorTaskView,
  type ChannelMonitoringSnapshot,
  type QQBotView,
  type RenderedImageMeta,
} from "@/lib/api";
import { formatDateTime, formatRelativeTime } from "@/lib/utils";

function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ChannelMonitorsPage() {
  const navigate = useNavigate();
  const [tasks, setTasks] = React.useState<ChannelMonitorTaskView[]>([]);
  const [bots, setBots] = React.useState<QQBotView[]>([]);
  const [loading, setLoading] = React.useState(true);

  const [formOpen, setFormOpen] = React.useState(false);
  const [editingTask, setEditingTask] = React.useState<ChannelMonitorTaskView | null>(null);
  const [deletingTask, setDeletingTask] = React.useState<ChannelMonitorTaskView | null>(null);

  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [sendingId, setSendingId] = React.useState<string | null>(null);

  // Quick Image Preview Modal state
  const [previewTask, setPreviewTask] = React.useState<ChannelMonitorTaskView | null>(null);
  const [previewTheme, setPreviewTheme] = React.useState<ChannelMonitorImageTheme>("light");
  const [previewLoading, setPreviewLoading] = React.useState(false);
  const [previewData, setPreviewData] = React.useState<{
    snapshot: ChannelMonitoringSnapshot;
    caption: string;
    image: RenderedImageMeta;
  } | null>(null);
  const [previewError, setPreviewError] = React.useState<string | null>(null);

  const loadData = React.useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [tasksRes, botsRes] = await Promise.all([
        api.listChannelMonitors(),
        api.listBots(),
      ]);
      setTasks(tasksRes.tasks);
      setBots(botsRes.bots);
    } catch {
      toast.error("加载渠道监控任务列表失败");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleToggleEnabled = async (task: ChannelMonitorTaskView, checked: boolean) => {
    setBusyId(task.id);
    try {
      const res = await api.updateChannelMonitor(task.id, { enabled: checked });
      setTasks((prev) => prev.map((t) => (t.id === task.id ? res.task : t)));
      toast.success(checked ? `已启用「${task.name}」` : `已暂停「${task.name}」`);
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "状态更新失败");
    } finally {
      setBusyId(null);
    }
  };

  const loadPreviewImage = async (
    task: ChannelMonitorTaskView,
    themeOverride?: ChannelMonitorImageTheme,
  ) => {
    const targetTheme = themeOverride ?? task.imageTheme;
    setPreviewTheme(targetTheme);
    setPreviewLoading(true);
    setPreviewError(null);
    try {
      const res = await api.renderChannelMonitor(task.id, {
        theme: targetTheme,
        columns: task.columns,
        onlyAbnormal: task.onlyAbnormal,
        forceRefresh: true,
      });
      setPreviewData({
        snapshot: res.snapshot,
        caption: res.caption,
        image: res.image,
      });
      setTasks((prev) => prev.map((t) => (t.id === task.id ? res.task : t)));
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : "生成渠道监控图片失败";
      setPreviewError(msg);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleOpenPreview = (task: ChannelMonitorTaskView) => {
    setPreviewTask(task);
    setPreviewData(null);
    void loadPreviewImage(task, task.imageTheme);
  };

  const handleManualSend = async (task: ChannelMonitorTaskView) => {
    const enabledTargets = task.targets.filter((t) => t.enabled);
    if (enabledTargets.length === 0) {
      toast.warning("该任务尚未配置 QQ 推送目标，请先编辑任务添加 QQ 群、单聊或频道目标");
      return;
    }
    setSendingId(task.id);
    try {
      const res = await api.sendChannelMonitor(task.id, {});
      setTasks((prev) => prev.map((t) => (t.id === task.id ? res.task : t)));
      if (res.ok) {
        toast.success(
          `已向 ${res.deliveryResults.length} 个 QQ 目标发送「${task.name}」监控图片`,
        );
      } else {
        const errText = res.run.errorMessage ?? "部分或全部目标推送失败";
        toast.error(`推送未全部成功：${errText}`);
      }
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "立即推送失败");
    } finally {
      setSendingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingTask) return;
    setBusyId(deletingTask.id);
    try {
      await api.deleteChannelMonitor(deletingTask.id);
      setTasks((prev) => prev.filter((t) => t.id !== deletingTask.id));
      toast.success(`已删除渠道监控任务「${deletingTask.name}」`);
      setDeletingTask(null);
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "删除失败");
    } finally {
      setBusyId(null);
    }
  };

  const scheduledCount = tasks.filter((t) => t.enabled && t.scheduleEnabled).length;
  const keywordCount = tasks.filter((t) => t.enabled && t.keywordTriggerEnabled).length;
  const totalRuns24h = tasks.reduce((acc, t) => acc + t.runCount24h, 0);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">NewAPI 渠道监控</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            接入 New API 公开渠道监控页面，自动渲染高清状态卡片图片，支持 QQ 定时推送与关键词触发回复。
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void loadData(true)}>
            <RefreshCw className="size-3.5" />
            刷新
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setEditingTask(null);
              setFormOpen(true);
            }}
          >
            <Plus className="size-4" />
            新建渠道监控
          </Button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="py-4">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1">
            <CardDescription className="text-xs font-medium">渠道监控任务</CardDescription>
            <HeartPulse className="size-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-8 w-16" />
            ) : (
              <>
                <div className="text-2xl font-semibold tabular-nums">{tasks.length}</div>
                <p className="mt-1 text-xs text-muted-foreground">
                  已启用 {tasks.filter((t) => t.enabled).length} 个监控配置
                </p>
              </>
            )}
          </CardContent>
        </Card>

        <Card className="py-4">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1">
            <CardDescription className="text-xs font-medium">定时推送任务</CardDescription>
            <Clock className="size-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-8 w-16" />
            ) : (
              <>
                <div className="text-2xl font-semibold tabular-nums">{scheduledCount}</div>
                <p className="mt-1 text-xs text-muted-foreground">
                  支持固定间隔与标准 Cron 表达式
                </p>
              </>
            )}
          </CardContent>
        </Card>

        <Card className="py-4">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1">
            <CardDescription className="text-xs font-medium">关键词触发规则</CardDescription>
            <MessageSquareText className="size-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-8 w-16" />
            ) : (
              <>
                <div className="text-2xl font-semibold tabular-nums">{keywordCount}</div>
                <p className="mt-1 text-xs text-muted-foreground">
                  群聊 @ / 单聊 / 频道即发即回监控图
                </p>
              </>
            )}
          </CardContent>
        </Card>

        <Card className="py-4">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1">
            <CardDescription className="text-xs font-medium">近 24h 执行次数</CardDescription>
            <Activity className="size-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-8 w-16" />
            ) : (
              <>
                <div className="text-2xl font-semibold tabular-nums">{totalRuns24h}</div>
                <p className="mt-1 text-xs text-muted-foreground">
                  包含定时推送、关键词触发与手动发送
                </p>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* No bots warning */}
      {!loading && bots.length === 0 && (
        <Alert variant="warning">
          <AlertTriangle className="size-4" />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span>尚未接入任何 QQ Bot，请先接入一个 QQ 开放平台机器人，才能将监控图片发送至 QQ。</span>
            <Button variant="outline" size="sm" asChild>
              <Link to="/bots">前往接入 QQ Bot</Link>
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* Task List */}
      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-44 w-full" />
          <Skeleton className="h-44 w-full" />
        </div>
      ) : tasks.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-14 text-center">
            <div className="flex size-12 items-center justify-center rounded-xl bg-muted">
              <HeartPulse className="size-6 text-muted-foreground" />
            </div>
            <h3 className="mt-4 text-base font-semibold">尚未配置 NewAPI 渠道监控任务</h3>
            <p className="mt-1.5 max-w-md text-xs text-muted-foreground leading-relaxed">
              填入 New API 渠道监控页面地址（例如{" "}
              <code className="font-mono">https://esa.ezaigc.cn/channel-monitoring</code>
              ），即可一键生成高清渠道状态卡片图，并设置定时发送或 QQ 关键词自动回复。
            </p>
            <Button
              size="sm"
              className="mt-5"
              onClick={() => {
                setEditingTask(null);
                setFormOpen(true);
              }}
            >
              <Plus className="size-4" />
              创建第一个渠道监控任务
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4">
          {tasks.map((task) => {
            const enabledTargetsCount = task.targets.filter((t) => t.enabled).length;
            const summary = task.lastSummary;

            return (
              <Card key={task.id} className="overflow-hidden">
                <CardHeader className="pb-3">
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => navigate(`/channel-monitors/${task.id}`)}
                          className="text-left text-base font-semibold hover:underline cursor-pointer"
                        >
                          {task.name}
                        </button>
                        <Badge
                          variant={
                            !task.enabled
                              ? "secondary"
                              : task.lastStatus === "error"
                                ? "destructive"
                                : "success"
                          }
                        >
                          {!task.enabled
                            ? "已暂停"
                            : task.lastStatus === "error"
                              ? "最近异常"
                              : task.lastStatus === "ok"
                                ? "运行正常"
                                : "待首次抓取"}
                        </Badge>
                        <Badge variant="outline" className="gap-1 text-[11px]">
                          <Bot className="size-3" />
                          {task.botName}
                        </Badge>
                        <Badge variant="outline" className="text-[11px]">
                          {task.imageTheme === "dark" ? "暗黑图" : "浅色图"} · {task.columns} 列
                        </Badge>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        <a
                          href={task.monitorPageUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-mono hover:text-foreground hover:underline"
                        >
                          {task.monitorPageUrl}
                          <ExternalLink className="size-3" />
                        </a>
                        {task.description && <span>· {task.description}</span>}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <div className="flex items-center gap-2 pr-1">
                        <span className="text-xs text-muted-foreground">
                          {task.enabled ? "已启用" : "已停用"}
                        </span>
                        <Switch
                          checked={task.enabled}
                          disabled={busyId === task.id}
                          onCheckedChange={(checked) => void handleToggleEnabled(task, checked)}
                          aria-label={`切换 ${task.name} 启用状态`}
                        />
                      </div>
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  {/* Live Status Snapshot Strip */}
                  <div className="grid gap-3 sm:grid-cols-3">
                    {/* Channel Health */}
                    <div className="rounded-lg border bg-muted/25 p-3 space-y-1.5">
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>最新渠道状态</span>
                        <span className="tabular-nums">
                          {summary ? formatRelativeTime(summary.fetchedAt) : "未抓取"}
                        </span>
                      </div>
                      {summary ? (
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant="success" className="text-[11px] tabular-nums">
                              在线 {summary.up}/{summary.total}
                            </Badge>
                            {summary.degraded > 0 && (
                              <Badge variant="warning" className="text-[11px] tabular-nums">
                                波动 {summary.degraded}
                              </Badge>
                            )}
                            {summary.down > 0 && (
                              <Badge variant="destructive" className="text-[11px] tabular-nums">
                                异常 {summary.down}
                              </Badge>
                            )}
                          </div>
                          <div className="text-[11px] text-muted-foreground tabular-nums">
                            可用率{" "}
                            <span className="font-medium text-foreground">
                              {summary.avgUptime !== null ? `${summary.avgUptime.toFixed(2)}%` : "--"}
                            </span>
                            {summary.avgTtftMs !== null && ` · 首字 ${summary.avgTtftMs} ms`}
                            {summary.showCacheRate &&
                              summary.avgCacheRate !== null &&
                              ` · 缓存 ${summary.avgCacheRate.toFixed(1)}%`}
                          </div>
                        </div>
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          点击下方「预览监控图」立即拉取实时数据。
                        </p>
                      )}
                    </div>

                    {/* Keyword Trigger */}
                    <div className="rounded-lg border bg-muted/25 p-3 space-y-1.5">
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span className="flex items-center gap-1">
                          <MessageSquareText className="size-3.5" />
                          关键词触发
                        </span>
                        <Badge
                          variant={task.keywordTriggerEnabled ? "secondary" : "outline"}
                          className="text-[10px]"
                        >
                          {task.keywordTriggerEnabled ? "已开启" : "未开启"}
                        </Badge>
                      </div>
                      {task.keywordTriggerEnabled ? (
                        <div className="space-y-1">
                          <div className="flex flex-wrap gap-1">
                            {task.triggerKeywords.slice(0, 4).map((kw) => (
                              <Badge
                                key={kw}
                                variant="outline"
                                className="bg-background font-mono text-[11px]"
                              >
                                {kw}
                              </Badge>
                            ))}
                            {task.triggerKeywords.length > 4 && (
                              <span className="text-[11px] text-muted-foreground">
                                +{task.triggerKeywords.length - 4}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {task.keywordMatchMode === "contains"
                              ? "包含匹配"
                              : task.keywordMatchMode === "exact"
                                ? "完全匹配"
                                : "前缀匹配"}{" "}
                            · 冷却 {task.keywordCooldownSeconds}s
                          </div>
                        </div>
                      ) : (
                        <p className="text-xs text-muted-foreground">仅支持定时或手动发送</p>
                      )}
                    </div>

                    {/* Schedule & Targets */}
                    <div className="rounded-lg border bg-muted/25 p-3 space-y-1.5">
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span className="flex items-center gap-1">
                          <Clock className="size-3.5" />
                          定时推送
                        </span>
                        <Badge
                          variant={task.scheduleEnabled ? "secondary" : "outline"}
                          className="text-[10px]"
                        >
                          {task.scheduleEnabled
                            ? task.scheduleType === "cron"
                              ? `Cron: ${task.scheduleCron}`
                              : `每 ${task.scheduleIntervalMinutes} 分钟`
                            : "未开启"}
                        </Badge>
                      </div>
                      <div className="space-y-1 text-xs">
                        <div className="flex items-center gap-1.5 text-foreground">
                          <Users className="size-3.5 text-muted-foreground" />
                          <span>
                            已配置 <strong className="tabular-nums">{enabledTargetsCount}</strong> 个活跃 QQ 目标
                          </span>
                        </div>
                        <div className="text-[11px] text-muted-foreground tabular-nums">
                          {task.scheduleEnabled && task.nextRunAt
                            ? `下次推送：${formatDateTime(task.nextRunAt)}`
                            : task.lastSentAt
                              ? `最近推送：${formatRelativeTime(task.lastSentAt)}`
                              : "尚未执行过推送"}
                        </div>
                      </div>
                    </div>
                  </div>

                  {task.lastError && (
                    <Alert variant="destructive" className="py-2.5">
                      <AlertTriangle className="size-4" />
                      <AlertDescription className="text-xs">{task.lastError}</AlertDescription>
                    </Alert>
                  )}

                  {/* Action Footer */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="text-xs text-muted-foreground tabular-nums">
                      近 24h 执行 {task.runCount24h} 次 · 更新于 {formatRelativeTime(task.updatedAt)}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleOpenPreview(task)}
                      >
                        <Eye className="size-3.5" />
                        预览监控图
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={sendingId === task.id}
                        onClick={() => void handleManualSend(task)}
                      >
                        {sendingId === task.id ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : (
                          <Send className="size-3.5" />
                        )}
                        立即发送至 QQ
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => navigate(`/channel-monitors/${task.id}`)}
                      >
                        <Settings2 className="size-3.5" />
                        详情与记录
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => {
                          setEditingTask(task);
                          setFormOpen(true);
                        }}
                        aria-label="编辑监控任务"
                      >
                        <Pencil className="size-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-muted-foreground hover:text-destructive"
                        onClick={() => setDeletingTask(task)}
                        aria-label="删除监控任务"
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create / Edit Dialog */}
      <ChannelMonitorFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        bots={bots}
        editingTask={editingTask}
        onSaved={() => void loadData(true)}
      />

      {/* Quick Image Preview Lightbox Dialog */}
      <Dialog
        open={Boolean(previewTask)}
        onOpenChange={(o) => {
          if (!o) {
            setPreviewTask(null);
            setPreviewData(null);
            setPreviewError(null);
          }
        }}
      >
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              <span>{previewTask?.name} · 实时监控图片预览</span>
              {previewData && (
                <Badge variant="outline" className="font-mono text-[11px]">
                  {previewData.image.width} × {previewData.image.height} ·{" "}
                  {formatBytes(previewData.image.bytes)}
                </Badge>
              )}
            </DialogTitle>
            <DialogDescription className="font-mono text-xs">
              {previewTask?.monitorPageUrl}
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant={previewTheme === "light" ? "default" : "outline"}
                disabled={previewLoading || !previewTask}
                onClick={() => previewTask && void loadPreviewImage(previewTask, "light")}
              >
                浅色卡片
              </Button>
              <Button
                size="sm"
                variant={previewTheme === "dark" ? "default" : "outline"}
                disabled={previewLoading || !previewTask}
                onClick={() => previewTask && void loadPreviewImage(previewTask, "dark")}
              >
                暗黑卡片
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={previewLoading || !previewTask}
                onClick={() => previewTask && void loadPreviewImage(previewTask, previewTheme)}
              >
                <RefreshCw className={`size-3.5 ${previewLoading ? "animate-spin" : ""}`} />
                重新拉取
              </Button>
            </div>

            <div className="flex items-center gap-2">
              {previewData && (
                <Button size="sm" variant="outline" asChild>
                  <a
                    href={previewData.image.dataUrl}
                    download={`channel-monitor-${previewTask?.id ?? "preview"}.png`}
                  >
                    <Download className="size-3.5" />
                    下载 PNG
                  </a>
                </Button>
              )}
              {previewTask && (
                <Button
                  size="sm"
                  disabled={sendingId === previewTask.id}
                  onClick={() => void handleManualSend(previewTask)}
                >
                  {sendingId === previewTask.id ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Send className="size-3.5" />
                  )}
                  发送此监控图至 QQ
                </Button>
              )}
            </div>
          </div>

          {previewError && (
            <Alert variant="destructive">
              <AlertTriangle className="size-4" />
              <AlertDescription>{previewError}</AlertDescription>
            </Alert>
          )}

          {previewLoading ? (
            <div className="flex min-h-72 flex-col items-center justify-center gap-3 rounded-lg border bg-muted/20">
              <Loader2 className="size-6 animate-spin text-muted-foreground" />
              <p className="text-xs text-muted-foreground">
                正在抓取 New API 渠道监控数据并渲染高分屏 PNG 图片...
              </p>
            </div>
          ) : previewData ? (
            <div className="space-y-3">
              <div className="rounded-md border bg-muted/25 px-3 py-2 text-xs text-muted-foreground">
                <strong className="text-foreground">附带摘要文本：</strong>
                {previewData.caption}
              </div>
              <div className="overflow-hidden rounded-lg border bg-muted/15 p-2">
                <img
                  src={previewData.image.dataUrl}
                  alt="NewAPI 渠道监控生成图片"
                  className="mx-auto max-h-[62vh] w-auto rounded-md object-contain shadow-sm"
                />
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={Boolean(deletingTask)} onOpenChange={(o) => !o && setDeletingTask(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>确认删除渠道监控任务？</DialogTitle>
            <DialogDescription>
              将永久删除「{deletingTask?.name}」的配置与历史推送记录，且不再响应对应的定时任务与 QQ 关键词触发。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeletingTask(null)}>
              取消
            </Button>
            <Button
              variant="destructive"
              disabled={busyId === deletingTask?.id}
              onClick={() => void handleConfirmDelete()}
            >
              确认删除
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
