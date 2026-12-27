import * as React from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Hash,
  Image as ImageIcon,
  Loader2,
  MessageSquareText,
  Pencil,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  User,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { ChannelMonitorFormDialog } from "@/components/monitors/ChannelMonitorFormDialog";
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
  type ChannelMonitorBeat,
  type ChannelMonitorImageTheme,
  type ChannelMonitorRunView,
  type ChannelMonitorTargetType,
  type ChannelMonitorTaskView,
  type ChannelMonitoringSnapshot,
  type QQBotView,
  type RenderedImageMeta,
} from "@/lib/api";
import { formatDateTime, formatRelativeTime } from "@/lib/utils";

const TARGET_TYPE_LABELS: Record<ChannelMonitorTargetType, string> = {
  group: "QQ 群聊",
  c2c: "QQ 单聊",
  channel: "频道子频道",
};

const TRIGGER_SOURCE_LABELS: Record<string, string> = {
  schedule: "定时发送",
  keyword: "关键词触发",
  manual: "手动推送",
  preview: "图片预览",
};

function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatSampleInterval(seconds: number): string {
  const sec = Math.max(1, Math.round(seconds));
  if (sec >= 3600 && sec % 3600 === 0) return `每 ${sec / 3600} 小时`;
  if (sec >= 60 && sec % 60 === 0) return `每 ${sec / 60} 分钟`;
  return `每 ${sec} 秒`;
}

function formatWindowSpan(sampleWindowSeconds: number, beatLimit: number): string {
  const totalSec = Math.max(1, Math.round(sampleWindowSeconds * beatLimit));
  if (totalSec >= 86_400 && totalSec % 86_400 === 0) return `${totalSec / 86_400}天`;
  if (totalSec >= 3600) {
    const h = totalSec / 3600;
    return Number.isInteger(h) ? `${h}小时` : `${h.toFixed(1)}小时`;
  }
  if (totalSec >= 60) return `${Math.round(totalSec / 60)}分钟`;
  return `${totalSec}秒`;
}

function formatBucketClock(tsSec: number): string {
  if (!tsSec || !Number.isFinite(tsSec)) return "";
  const d = new Date(tsSec * 1000);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

function resolveBeatBarColor(beat: ChannelMonitorBeat | null): string {
  if (!beat) return "";
  let rate =
    beat.success_rate !== null && Number.isFinite(beat.success_rate) ? beat.success_rate : null;
  if (rate === null) {
    if (beat.status === 1) rate = 100;
    else if (beat.status === 2) rate = 80;
    else if (beat.status === 3) rate = 0;
  }
  if (rate === null) return "";
  if (beat.status === 3 || rate <= 0) return "#ef4343";
  if (rate >= 99.5 && beat.status !== 2) return "#16a34a";
  if (rate >= 95) return "#84cc16";
  if (rate >= 88) return "#a3e635";
  if (rate >= 75) return "#eab308";
  if (rate >= 55) return "#f59e0b";
  if (rate >= 25) return "#f97316";
  return "#f87171";
}

function alignBeatSlots(
  beats: ChannelMonitorBeat[],
  windowStartTs: number | null,
  sampleWindowSeconds: number,
  beatLimit: number,
): Array<{ ts: number; beat: ChannelMonitorBeat | null }> {
  const slotCount = Math.max(1, Math.min(96, Math.round(beatLimit || 48)));
  const step = Math.max(1, Math.round(sampleWindowSeconds || 300));

  let startTs: number | null =
    windowStartTs !== null && Number.isFinite(windowStartTs) && windowStartTs > 0
      ? Math.floor(windowStartTs)
      : null;

  if (startTs === null) {
    let maxTs = 0;
    for (const b of beats) {
      if (Number.isFinite(b.ts) && b.ts > maxTs) maxTs = b.ts;
    }
    if (maxTs > 0) {
      startTs = Math.floor(maxTs) - (slotCount - 1) * step;
    }
  }

  const baseTs = startTs ?? Math.floor(Date.now() / 1000) - (slotCount - 1) * step;
  const slots: Array<{ ts: number; beat: ChannelMonitorBeat | null }> = Array.from(
    { length: slotCount },
    (_, i) => ({
      ts: baseTs + i * step,
      beat: null,
    }),
  );

  if (startTs !== null) {
    for (const beat of beats) {
      if (!Number.isFinite(beat.ts) || beat.ts <= 0) continue;
      const idx = Math.round((beat.ts - startTs) / step);
      if (idx >= 0 && idx < slotCount) {
        slots[idx]!.beat = beat;
      }
    }
  } else {
    const recent = beats.slice(-slotCount);
    const offset = Math.max(0, slotCount - recent.length);
    for (let i = 0; i < recent.length; i += 1) {
      slots[offset + i]!.beat = recent[i]!;
    }
  }

  return slots;
}

function MiniBeatSparkline({
  beats,
  windowStartTs,
  sampleWindowSeconds,
  beatLimit,
}: {
  beats: ChannelMonitorBeat[];
  windowStartTs: number | null;
  sampleWindowSeconds: number;
  beatLimit: number;
}) {
  const slots = React.useMemo(
    () => alignBeatSlots(beats, windowStartTs, sampleWindowSeconds, beatLimit),
    [beats, windowStartTs, sampleWindowSeconds, beatLimit],
  );

  const step = Math.max(1, Math.round(sampleWindowSeconds || 300));

  return (
    <div className="flex h-5 w-48 items-stretch gap-[2px]" aria-label="近期可用性趋势">
      {slots.map((slot, idx) => {
        const rangeText = `${formatBucketClock(slot.ts)}–${formatBucketClock(slot.ts + step)}`;
        const beat = slot.beat;
        const fill = resolveBeatBarColor(beat);
        const title = beat
          ? `${beat.status === 1 ? "正常" : beat.status === 2 ? "波动" : beat.status === 3 ? "异常" : "未知"} · ${rangeText}${beat.success_rate !== null ? ` · 成功率 ${beat.success_rate.toFixed(1)}%` : ""}`
          : `无采样数据 · ${rangeText}`;

        return (
          <div
            key={`${slot.ts}-${idx}`}
            className={`h-full min-w-0 flex-1 rounded-[1.5px] ${!fill ? "bg-muted-foreground/20" : ""}`}
            style={fill ? { backgroundColor: fill } : undefined}
            title={title}
          />
        );
      })}
    </div>
  );
}

export function ChannelMonitorDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [task, setTask] = React.useState<ChannelMonitorTaskView | null>(null);
  const [runs, setRuns] = React.useState<ChannelMonitorRunView[]>([]);
  const [bots, setBots] = React.useState<QQBotView[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [editOpen, setEditOpen] = React.useState(false);

  // Live render preview controls
  const [renderTheme, setRenderTheme] = React.useState<ChannelMonitorImageTheme>("light");
  const [renderColumns, setRenderColumns] = React.useState<number>(3);
  const [rendering, setRendering] = React.useState(false);
  const [renderError, setRenderError] = React.useState<string | null>(null);
  const [snapshot, setSnapshot] = React.useState<ChannelMonitoringSnapshot | null>(null);
  const [caption, setCaption] = React.useState<string>("");
  const [imageMeta, setImageMeta] = React.useState<RenderedImageMeta | null>(null);

  // Live channel table filters (mirroring new NewAPI channel-monitoring UI)
  const [statusFilter, setStatusFilter] = React.useState<"all" | "abnormal">("all");
  const [vendorFilter, setVendorFilter] = React.useState<string>("all");
  const [searchQuery, setSearchQuery] = React.useState<string>("");

  // Manual push state
  const [sendingTargetKey, setSendingTargetKey] = React.useState<string | null>(null);

  // Keyword dry-run tester
  const [sampleMessage, setSampleMessage] = React.useState("<@!102088990> 查一下渠道监控");
  const [testingKw, setTestingKw] = React.useState(false);
  const [kwTestResult, setKwTestResult] = React.useState<{
    matched: boolean;
    matchedKeyword: string | null;
    cleanedContent: string;
    keywordTriggerEnabled: boolean;
    matchMode: string;
  } | null>(null);

  const loadDetail = React.useCallback(
    async (silent = false) => {
      if (!id) return;
      if (!silent) setLoading(true);
      try {
        const [detailRes, botsRes] = await Promise.all([
          api.getChannelMonitor(id),
          api.listBots(),
        ]);
        setTask(detailRes.task);
        setRuns(detailRes.recentRuns);
        setBots(botsRes.bots);
        if (!silent) {
          setRenderTheme(detailRes.task.imageTheme);
          setRenderColumns(detailRes.task.columns);
        }
      } catch {
        toast.error("未找到该渠道监控任务");
        navigate("/channel-monitors", { replace: true });
      } finally {
        setLoading(false);
      }
    },
    [id, navigate],
  );

  const triggerRender = React.useCallback(
    async (
      taskId: string,
      opts: { theme?: ChannelMonitorImageTheme; columns?: number; forceRefresh?: boolean } = {},
    ) => {
      setRendering(true);
      setRenderError(null);
      try {
        const res = await api.renderChannelMonitor(taskId, {
          theme: opts.theme,
          columns: opts.columns,
          forceRefresh: opts.forceRefresh ?? true,
        });
        setTask(res.task);
        setSnapshot(res.snapshot);
        setCaption(res.caption);
        setImageMeta(res.image);
      } catch (err) {
        const msg = err instanceof ApiClientError ? err.message : "抓取并渲染监控图失败";
        setRenderError(msg);
      } finally {
        setRendering(false);
      }
    },
    [],
  );

  React.useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  // Auto-render live preview on first load
  const initialRenderedRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (task && initialRenderedRef.current !== task.id) {
      initialRenderedRef.current = task.id;
      void triggerRender(task.id, {
        theme: task.imageTheme,
        columns: task.columns,
        forceRefresh: true,
      });
    }
  }, [task, triggerRender]);

  const handleSend = async (target?: { targetType: ChannelMonitorTargetType; targetId: string }) => {
    if (!task) return;
    const key = target ? `${target.targetType}:${target.targetId}` : "__all__";
    setSendingTargetKey(key);
    try {
      const res = await api.sendChannelMonitor(
        task.id,
        target ? { targetType: target.targetType, targetId: target.targetId } : {},
      );
      setTask(res.task);
      setRuns((prev) => [res.run, ...prev.slice(0, 29)]);
      if (res.ok) {
        toast.success(
          target
            ? `已成功发送渠道监控图至 ${target.targetId}`
            : `已成功向 ${res.deliveryResults.length} 个 QQ 目标推送监控图`,
        );
      } else {
        toast.error(`推送存在异常：${res.run.errorMessage ?? "请查看推送记录详情"}`);
      }
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "发送至 QQ 失败");
    } finally {
      setSendingTargetKey(null);
    }
  };

  const handleTestKeyword = async () => {
    if (!task) return;
    setTestingKw(true);
    try {
      const res = await api.testChannelMonitorKeyword(task.id, sampleMessage);
      setKwTestResult(res);
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "关键词测试失败");
    } finally {
      setTestingKw(false);
    }
  };

  const availableVendors = React.useMemo(() => {
    if (!snapshot) return [];
    const seen = new Set<string>();
    const list: string[] = [];
    for (const item of snapshot.monitors) {
      const v = item.vendor || "其他";
      if (!seen.has(v)) {
        seen.add(v);
        list.push(v);
      }
    }
    return list;
  }, [snapshot]);

  React.useEffect(() => {
    if (vendorFilter !== "all" && availableVendors.length > 0 && !availableVendors.includes(vendorFilter)) {
      setVendorFilter("all");
    }
  }, [availableVendors, vendorFilter]);

  const filteredMonitors = React.useMemo(() => {
    if (!snapshot) return [];
    const q = searchQuery.trim().toLowerCase();
    return snapshot.monitors.filter((m) => {
      if (statusFilter === "abnormal" && m.status === "up") return false;
      if (vendorFilter !== "all" && (m.vendor || "其他") !== vendorFilter) return false;
      if (q) {
        const hay = `${m.name} ${m.vendor}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [snapshot, statusFilter, vendorFilter, searchQuery]);

  const hasActiveFilters =
    statusFilter !== "all" || vendorFilter !== "all" || searchQuery.trim().length > 0;

  const resetFilters = () => {
    setStatusFilter("all");
    setVendorFilter("all");
    setSearchQuery("");
  };

  if (loading || !task) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div className="space-y-2">
          <Button variant="ghost" size="sm" className="-ml-2 h-7 px-2 text-muted-foreground" asChild>
            <Link to="/channel-monitors">
              <ArrowLeft className="size-3.5" />
              返回渠道监控列表
            </Link>
          </Button>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-2xl font-semibold tracking-tight">{task.name}</h2>
            <Badge
              variant={
                !task.enabled
                  ? "secondary"
                  : task.lastStatus === "error"
                    ? "destructive"
                    : "success"
              }
            >
              {!task.enabled ? "已暂停" : task.lastStatus === "error" ? "最近异常" : "运行中"}
            </Badge>
            <Badge variant="outline" className="gap-1">
              <Bot className="size-3" />
              {task.botName}
            </Badge>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <a
              href={task.monitorPageUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-mono hover:text-foreground hover:underline"
            >
              {task.monitorPageUrl}
              <ExternalLink className="size-3" />
            </a>
            <span className="font-mono">API: {task.apiEndpointUrl}</span>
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
            disabled={rendering}
            onClick={() =>
              void triggerRender(task.id, {
                theme: renderTheme,
                columns: renderColumns,
                forceRefresh: true,
              })
            }
          >
            {rendering ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <RefreshCw className="size-3.5" />
            )}
            刷新监控图
          </Button>
          <Button
            size="sm"
            disabled={sendingTargetKey !== null}
            onClick={() => void handleSend()}
          >
            {sendingTargetKey === "__all__" ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Send className="size-3.5" />
            )}
            立即推送给 QQ
          </Button>
        </div>
      </div>

      {task.lastError && (
        <Alert variant="destructive">
          <AlertTriangle className="size-4" />
          <AlertTitle>最近一次执行存在异常</AlertTitle>
          <AlertDescription className="text-xs">{task.lastError}</AlertDescription>
        </Alert>
      )}

      <Tabs defaultValue="preview">
        <TabsList className="w-full justify-start sm:w-fit">
          <TabsTrigger value="preview">监控图片与实时状态</TabsTrigger>
          <TabsTrigger value="schedule">
            定时发送与目标 ({task.targets.filter((t) => t.enabled).length})
          </TabsTrigger>
          <TabsTrigger value="keyword">关键词触发</TabsTrigger>
          <TabsTrigger value="runs">推送记录 ({runs.length})</TabsTrigger>
        </TabsList>

        {/* Tab 1: Live Rendered Image + Parsed Channels Table */}
        <TabsContent value="preview" className="space-y-6 pt-2">
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <ImageIcon className="size-4" />
                  实时渲染监控卡片图（发往 QQ 的真实成品图）
                </CardTitle>
                <CardDescription>
                  {imageMeta
                    ? `输出分辨率 ${imageMeta.width} × ${imageMeta.height} px · 文件体积 ${formatBytes(imageMeta.bytes)} · 展示 ${imageMeta.displayedMonitors} 个渠道`
                    : "实时抓取 New API 渠道监控接口并生成高清 PNG 图片"}
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Select
                  value={renderTheme}
                  onValueChange={(v) => {
                    const nextTheme = v as ChannelMonitorImageTheme;
                    setRenderTheme(nextTheme);
                    void triggerRender(task.id, {
                      theme: nextTheme,
                      columns: renderColumns,
                      forceRefresh: false,
                    });
                  }}
                >
                  <SelectTrigger className="h-8 w-28 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="light">浅色主题</SelectItem>
                    <SelectItem value="dark">暗黑主题</SelectItem>
                  </SelectContent>
                </Select>

                <Select
                  value={String(renderColumns)}
                  onValueChange={(v) => {
                    const nextCols = Number(v);
                    setRenderColumns(nextCols);
                    void triggerRender(task.id, {
                      theme: renderTheme,
                      columns: nextCols,
                      forceRefresh: false,
                    });
                  }}
                >
                  <SelectTrigger className="h-8 w-24 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="2">2 列</SelectItem>
                    <SelectItem value="3">3 列</SelectItem>
                    <SelectItem value="4">4 列</SelectItem>
                  </SelectContent>
                </Select>

                {imageMeta && (
                  <Button variant="outline" size="sm" className="h-8" asChild>
                    <a
                      href={imageMeta.dataUrl}
                      download={`channel-monitor-${task.id}.png`}
                    >
                      <Download className="size-3.5" />
                      下载 PNG
                    </a>
                  </Button>
                )}
              </div>
            </CardHeader>

            <CardContent className="space-y-4">
              {renderError && (
                <Alert variant="destructive">
                  <AlertTriangle className="size-4" />
                  <AlertDescription className="text-xs">{renderError}</AlertDescription>
                </Alert>
              )}

              {rendering && !imageMeta ? (
                <div className="flex min-h-80 flex-col items-center justify-center gap-3 rounded-lg border bg-muted/20">
                  <Loader2 className="size-6 animate-spin text-muted-foreground" />
                  <span className="text-xs text-muted-foreground">
                    正在抓取实时数据并渲染高清渠道监控 PNG...
                  </span>
                </div>
              ) : imageMeta ? (
                <>
                  {caption && (
                    <div className="rounded-md border bg-muted/25 px-3.5 py-2 text-xs text-muted-foreground">
                      <span className="font-medium text-foreground">QQ 消息附带摘要：</span>
                      {caption}
                    </div>
                  )}
                  <div className="relative overflow-hidden rounded-xl border bg-muted/15 p-3">
                    {rendering && (
                      <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/60 backdrop-blur-[1px]">
                        <div className="flex items-center gap-2 rounded-full border bg-background px-4 py-2 text-xs font-medium shadow-sm">
                          <Loader2 className="size-3.5 animate-spin" />
                          正在重新渲染监控图...
                        </div>
                      </div>
                    )}
                    <img
                      src={imageMeta.dataUrl}
                      alt={`${task.name} 渠道监控图片`}
                      className="mx-auto max-h-[680px] w-auto rounded-lg object-contain shadow-sm"
                    />
                  </div>
                </>
              ) : null}
            </CardContent>
          </Card>

          {/* Parsed Live Channel Table */}
          {snapshot && (
            <Card>
              <CardHeader className="space-y-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <CardTitle className="text-base">
                      实时渠道指标明细（{snapshot.siteName} · 在线 {snapshot.stats.up}/
                      {snapshot.stats.total}）
                    </CardTitle>
                    <CardDescription>
                      {formatSampleInterval(snapshot.sampleWindowSeconds)}采样 · 近{" "}
                      {formatWindowSpan(snapshot.sampleWindowSeconds, snapshot.beatLimit)}（
                      {snapshot.beatLimit} 节点） · 采集时间 {formatDateTime(snapshot.fetchedAt)}
                    </CardDescription>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <Badge variant="outline" className="font-mono">
                      可用率{" "}
                      {snapshot.stats.avgUptime !== null
                        ? `${snapshot.stats.avgUptime.toFixed(2)}%`
                        : "--"}
                    </Badge>
                    <Badge variant="outline" className="font-mono">
                      首字{" "}
                      {snapshot.stats.avgTtftMs !== null
                        ? `${snapshot.stats.avgTtftMs} ms`
                        : "--"}
                    </Badge>
                    {snapshot.showCacheRate && (
                      <Badge variant="outline" className="font-mono">
                        缓存率{" "}
                        {snapshot.stats.avgCacheRate !== null
                          ? `${snapshot.stats.avgCacheRate.toFixed(1)}%`
                          : "--"}
                      </Badge>
                    )}
                  </div>
                </div>

                {/* Filter Bar: Status + Vendors + Search */}
                {snapshot.monitors.length > 0 && (
                  <div className="flex flex-col gap-2.5 pt-1 lg:flex-row lg:items-center lg:justify-between">
                    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="筛选渠道">
                      <Button
                        type="button"
                        size="sm"
                        variant={statusFilter === "all" ? "default" : "outline"}
                        className="h-7 px-2.5 text-xs"
                        onClick={() => setStatusFilter("all")}
                      >
                        全部渠道 ({snapshot.stats.total})
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={statusFilter === "abnormal" ? "default" : "outline"}
                        className="h-7 px-2.5 text-xs"
                        onClick={() => setStatusFilter("abnormal")}
                      >
                        仅异常 ({snapshot.stats.anomalies})
                      </Button>
                      {availableVendors.length > 0 && (
                        <>
                          <span className="mx-1 hidden h-4 w-px bg-border sm:inline-block" />
                          {availableVendors.map((vendor) => {
                            const active = vendorFilter === vendor;
                            return (
                              <Button
                                key={vendor}
                                type="button"
                                size="sm"
                                variant={active ? "secondary" : "outline"}
                                className={`h-7 px-2.5 text-xs ${active ? "ring-1 ring-primary/40 font-medium" : ""}`}
                                onClick={() => setVendorFilter(active ? "all" : vendor)}
                              >
                                {vendor}
                              </Button>
                            );
                          })}
                        </>
                      )}
                    </div>

                    <div className="relative w-full lg:w-60">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="搜索渠道名称..."
                        aria-label="搜索渠道"
                        className="h-8 pl-8 pr-7 text-xs"
                      />
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={() => setSearchQuery("")}
                          aria-label="清空搜索"
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                        >
                          <X className="size-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </CardHeader>
              <CardContent>
                {snapshot.monitors.length === 0 ? (
                  <p className="py-6 text-center text-xs text-muted-foreground">
                    当前站点未返回任何监控渠道条目。
                  </p>
                ) : filteredMonitors.length === 0 ? (
                  <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed py-10 text-center">
                    <p className="text-sm font-medium">未找到匹配的渠道</p>
                    <p className="text-xs text-muted-foreground">
                      请调整状态筛选、厂商选择或搜索关键词后重试。
                    </p>
                    {hasActiveFilters && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="mt-1 h-7 text-xs"
                        onClick={resetFilters}
                      >
                        <RotateCcw className="size-3" />
                        重置筛选
                      </Button>
                    )}
                  </div>
                ) : (
                  <div className="rounded-lg border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>渠道名称</TableHead>
                          <TableHead>厂商</TableHead>
                          <TableHead>状态</TableHead>
                          <TableHead className="text-right">成功率</TableHead>
                          <TableHead className="text-right">首字延迟</TableHead>
                          {snapshot.showCacheRate && (
                            <TableHead className="text-right">缓存率</TableHead>
                          )}
                          <TableHead>
                            可用性趋势（近{" "}
                            {formatWindowSpan(snapshot.sampleWindowSeconds, snapshot.beatLimit)}）
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredMonitors.map((m) => (
                          <TableRow key={m.id}>
                            <TableCell className="font-medium text-sm">{m.name}</TableCell>
                            <TableCell>
                              <Badge variant="outline" className="font-normal text-[11px]">
                                {m.vendor || "其他"}
                              </Badge>
                            </TableCell>
                            <TableCell>
                              <Badge
                                variant={
                                  m.status === "up"
                                    ? "success"
                                    : m.status === "degraded"
                                      ? "warning"
                                      : m.status === "down"
                                        ? "destructive"
                                        : "secondary"
                                }
                              >
                                {m.status === "up"
                                  ? "正常"
                                  : m.status === "degraded"
                                    ? "波动"
                                    : m.status === "down"
                                      ? "异常"
                                      : "无数据"}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-right font-mono text-xs font-semibold tabular-nums">
                              {m.uptime !== null ? `${m.uptime.toFixed(2)}%` : "--"}
                            </TableCell>
                            <TableCell className="text-right font-mono text-xs tabular-nums">
                              {m.avg_ttft_ms > 0 ? `${m.avg_ttft_ms} ms` : "--"}
                            </TableCell>
                            {snapshot.showCacheRate && (
                              <TableCell className="text-right font-mono text-xs tabular-nums">
                                {m.cache_rate !== null ? `${m.cache_rate.toFixed(1)}%` : "--"}
                              </TableCell>
                            )}
                            <TableCell>
                              <MiniBeatSparkline
                                beats={m.beats}
                                windowStartTs={snapshot.windowStartTs}
                                sampleWindowSeconds={snapshot.sampleWindowSeconds}
                                beatLimit={snapshot.beatLimit}
                              />
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* Tab 2: Schedule & QQ Targets */}
        <TabsContent value="schedule" className="space-y-6 pt-2">
          <div className="grid gap-6 lg:grid-cols-3">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Clock className="size-4" />
                  定时发送计划
                </CardTitle>
                <CardDescription>后台调度器按配置自动拉取并推送监控图</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="flex items-center justify-between rounded-md border bg-muted/25 px-3 py-2">
                  <span className="text-muted-foreground">定时开关</span>
                  <Badge variant={task.scheduleEnabled ? "success" : "secondary"}>
                    {task.scheduleEnabled ? "已开启" : "未开启"}
                  </Badge>
                </div>
                <div className="flex items-center justify-between rounded-md border bg-muted/25 px-3 py-2">
                  <span className="text-muted-foreground">调度规则</span>
                  <span className="font-mono font-medium">
                    {task.scheduleType === "cron"
                      ? task.scheduleCron
                      : `每 ${task.scheduleIntervalMinutes} 分钟`}
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-md border bg-muted/25 px-3 py-2">
                  <span className="text-muted-foreground">时区</span>
                  <span className="font-mono">{task.scheduleTimezone}</span>
                </div>
                <div className="flex items-center justify-between rounded-md border bg-muted/25 px-3 py-2">
                  <span className="text-muted-foreground">仅异常时推送</span>
                  <span>{task.scheduleOnlyOnAlert ? "是（全正常则跳过）" : "否（每次必发）"}</span>
                </div>
                <div className="flex items-center justify-between rounded-md border bg-muted/25 px-3 py-2">
                  <span className="text-muted-foreground">下次计划触发</span>
                  <span className="font-mono tabular-nums">
                    {task.scheduleEnabled && task.nextRunAt
                      ? formatDateTime(task.nextRunAt)
                      : "—"}
                  </span>
                </div>
                <Button variant="outline" size="sm" className="w-full" onClick={() => setEditOpen(true)}>
                  <Pencil className="size-3.5" />
                  修改定时规则与推送目标
                </Button>
              </CardContent>
            </Card>

            <Card className="lg:col-span-2">
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="text-base">QQ 推送目标列表</CardTitle>
                  <CardDescription>
                    支持向 QQ 群聊、单聊用户、频道子频道推送图片（支持单目标独立测试）
                  </CardDescription>
                </div>
                <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
                  管理目标
                </Button>
              </CardHeader>
              <CardContent>
                {task.targets.length === 0 ? (
                  <div className="flex flex-col items-center justify-center rounded-lg border border-dashed py-10 text-center">
                    <Users className="size-7 text-muted-foreground/60" />
                    <p className="mt-2.5 text-sm font-medium">尚未配置 QQ 推送目标</p>
                    <p className="mt-1 max-w-sm text-xs text-muted-foreground">
                      点击「管理目标」手动添加 group_openid / user_openid / channel_id，或从 Bot 事件日志中一键自动发现。
                    </p>
                  </div>
                ) : (
                  <div className="rounded-lg border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>类型</TableHead>
                          <TableHead>备注 / 目标 ID</TableHead>
                          <TableHead>状态</TableHead>
                          <TableHead className="text-right">操作</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {task.targets.map((tgt) => {
                          const key = `${tgt.targetType}:${tgt.targetId}`;
                          return (
                            <TableRow key={tgt.id}>
                              <TableCell>
                                <Badge variant="outline" className="gap-1 text-[11px]">
                                  {tgt.targetType === "group" ? (
                                    <Users className="size-3" />
                                  ) : tgt.targetType === "c2c" ? (
                                    <User className="size-3" />
                                  ) : (
                                    <Hash className="size-3" />
                                  )}
                                  {TARGET_TYPE_LABELS[tgt.targetType]}
                                </Badge>
                              </TableCell>
                              <TableCell>
                                {tgt.label && <div className="text-sm font-medium">{tgt.label}</div>}
                                <div className="font-mono text-xs text-muted-foreground">
                                  {tgt.targetId}
                                </div>
                              </TableCell>
                              <TableCell>
                                <Badge variant={tgt.enabled ? "success" : "secondary"}>
                                  {tgt.enabled ? "启用" : "停用"}
                                </Badge>
                              </TableCell>
                              <TableCell className="text-right">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  disabled={sendingTargetKey !== null}
                                  onClick={() =>
                                    void handleSend({
                                      targetType: tgt.targetType,
                                      targetId: tgt.targetId,
                                    })
                                  }
                                >
                                  {sendingTargetKey === key ? (
                                    <Loader2 className="size-3.5 animate-spin" />
                                  ) : (
                                    <Send className="size-3.5" />
                                  )}
                                  测试推送
                                </Button>
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* Tab 3: Keyword Trigger Rules & Dry-Run Tester */}
        <TabsContent value="keyword" className="space-y-6 pt-2">
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <MessageSquareText className="size-4" />
                  关键词触发策略
                </CardTitle>
                <CardDescription>
                  支持 QQ 群聊 @机器人、单聊及频道消息自动识别并被动回复最新监控图
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                <div className="flex items-center justify-between rounded-md border bg-muted/25 px-3 py-2">
                  <span className="text-muted-foreground">功能状态</span>
                  <Badge variant={task.keywordTriggerEnabled ? "success" : "secondary"}>
                    {task.keywordTriggerEnabled ? "已开启" : "已关闭"}
                  </Badge>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">触发关键词列表</Label>
                  <div className="flex flex-wrap gap-1.5 rounded-md border bg-muted/20 p-3">
                    {task.triggerKeywords.length === 0 ? (
                      <span className="text-muted-foreground">未配置关键词</span>
                    ) : (
                      task.triggerKeywords.map((kw) => (
                        <Badge key={kw} variant="secondary" className="font-mono">
                          {kw}
                        </Badge>
                      ))
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-md border bg-muted/25 p-2.5">
                    <div className="text-muted-foreground">匹配方式</div>
                    <div className="mt-1 font-medium">
                      {task.keywordMatchMode === "contains"
                        ? "包含关键词"
                        : task.keywordMatchMode === "exact"
                          ? "完全一致"
                          : "前缀匹配"}
                    </div>
                  </div>
                  <div className="rounded-md border bg-muted/25 p-2.5">
                    <div className="text-muted-foreground">冷却防刷屏</div>
                    <div className="mt-1 font-mono font-medium">
                      {task.keywordCooldownSeconds} 秒
                    </div>
                  </div>
                  <div className="rounded-md border bg-muted/25 p-2.5">
                    <div className="text-muted-foreground">触发范围</div>
                    <div className="mt-1 font-medium">
                      {task.keywordScope === "all" ? "任意会话" : "仅目标白名单"}
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">在线模拟关键词匹配测试</CardTitle>
                <CardDescription>
                  输入模拟的 QQ 群聊或单聊消息内容（自动过滤 <code className="font-mono">&lt;@!BotID&gt;</code> 艾特前缀），验证是否命中本监控任务。
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="kw-sample">模拟收到的 QQ 消息</Label>
                  <div className="flex gap-2">
                    <Input
                      id="kw-sample"
                      value={sampleMessage}
                      onChange={(e) => setSampleMessage(e.target.value)}
                      placeholder="例如：<@!102088990> 查一下渠道监控"
                    />
                    <Button
                      type="button"
                      disabled={testingKw}
                      onClick={() => void handleTestKeyword()}
                    >
                      {testingKw ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <Play className="size-4" />
                      )}
                      测试匹配
                    </Button>
                  </div>
                </div>

                {kwTestResult && (
                  <div className="rounded-lg border bg-muted/25 p-4 space-y-2 text-xs">
                    <div className="flex items-center gap-2 font-medium">
                      {kwTestResult.matched ? (
                        <>
                          <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400" />
                          <span className="text-emerald-700 dark:text-emerald-400">
                            命中触发规则！将自动生成渠道监控图片并被动回复该会话
                          </span>
                        </>
                      ) : (
                        <>
                          <XCircle className="size-4 text-muted-foreground" />
                          <span>未命中当前任务的触发关键词（非命中平台功能提示词的对话将直接静默，不回复任何内容）</span>
                        </>
                      )}
                    </div>
                    <div className="text-muted-foreground">
                      清洗后正文：<code className="font-mono text-foreground">{kwTestResult.cleanedContent || "(空)"}</code>
                    </div>
                    {kwTestResult.matchedKeyword && (
                      <div className="text-muted-foreground">
                        命中关键词：<Badge variant="secondary" className="font-mono">{kwTestResult.matchedKeyword}</Badge>
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* Tab 4: Run History */}
        <TabsContent value="runs" className="pt-2">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base">推送与触发执行记录</CardTitle>
                <CardDescription>记录每次定时发送、关键词触发回复与管理员手动推送的详细状态</CardDescription>
              </div>
              <Button variant="outline" size="sm" onClick={() => void loadDetail(true)}>
                <RefreshCw className="size-3.5" />
                刷新记录
              </Button>
            </CardHeader>
            <CardContent>
              {runs.length === 0 ? (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  暂无推送执行记录，可点击右上角「立即推送给 QQ」发起首次推送。
                </p>
              ) : (
                <div className="rounded-lg border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>执行时间</TableHead>
                        <TableHead>触发方式</TableHead>
                        <TableHead>状态</TableHead>
                        <TableHead>渠道健康快照</TableHead>
                        <TableHead>图片规格</TableHead>
                        <TableHead>耗时</TableHead>
                        <TableHead>说明 / 错误信息</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {runs.map((run) => (
                        <TableRow key={run.id}>
                          <TableCell className="text-xs text-muted-foreground tabular-nums">
                            <div>{formatDateTime(run.createdAt)}</div>
                            <div className="text-[11px]">{formatRelativeTime(run.createdAt)}</div>
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className="text-[11px]">
                              {TRIGGER_SOURCE_LABELS[run.triggerSource] ?? run.triggerSource}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={
                                run.status === "success"
                                  ? "success"
                                  : run.status === "partial"
                                    ? "warning"
                                    : run.status === "skipped"
                                      ? "secondary"
                                      : "destructive"
                              }
                            >
                              {run.status === "success"
                                ? "发送成功"
                                : run.status === "partial"
                                  ? "部分成功"
                                  : run.status === "skipped"
                                    ? "已跳过"
                                    : "执行失败"}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs tabular-nums">
                            {run.monitorTotal > 0 ? (
                              <span>
                                共 {run.monitorTotal} ·{" "}
                                <span className="text-emerald-600 dark:text-emerald-400">
                                  正常 {run.monitorUp}
                                </span>
                                {run.monitorDown > 0 && (
                                  <span className="text-destructive"> · 异常 {run.monitorDown}</span>
                                )}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </TableCell>
                          <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">
                            {run.imageWidth && run.imageHeight
                              ? `${run.imageWidth}×${run.imageHeight} (${formatBytes(run.imageBytes)})`
                              : "—"}
                          </TableCell>
                          <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">
                            {run.durationMs} ms
                          </TableCell>
                          <TableCell className="max-w-xs text-xs">
                            <div className="truncate text-foreground">{run.triggerDetail}</div>
                            {run.errorMessage && (
                              <div className="truncate text-destructive">{run.errorMessage}</div>
                            )}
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

      <ChannelMonitorFormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        bots={bots}
        editingTask={task}
        onSaved={(updated) => {
          setTask(updated);
          setRenderTheme(updated.imageTheme);
          setRenderColumns(updated.columns);
          void triggerRender(updated.id, {
            theme: updated.imageTheme,
            columns: updated.columns,
            forceRefresh: true,
          });
        }}
      />
    </div>
  );
}
