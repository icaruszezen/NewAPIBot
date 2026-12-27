import * as React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Globe,
  Hash,
  Image as ImageIcon,
  Loader2,
  Plus,
  Radio,
  Sparkles,
  Trash2,
  User,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  api,
  ApiClientError,
  type ChannelMonitorImageTheme,
  type ChannelMonitorKeywordMatchMode,
  type ChannelMonitorKeywordScope,
  type ChannelMonitorScheduleType,
  type ChannelMonitorTarget,
  type ChannelMonitorTargetType,
  type ChannelMonitorTaskView,
  type DiscoveredQQTarget,
  type QQBotView,
} from "@/lib/api";

interface ChannelMonitorFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  bots: QQBotView[];
  editingTask?: ChannelMonitorTaskView | null;
  onSaved: (task: ChannelMonitorTaskView) => void;
}

const INTERVAL_PRESETS = [
  { label: "15 分钟", value: 15 },
  { label: "30 分钟", value: 30 },
  { label: "1 小时", value: 60 },
  { label: "2 小时", value: 120 },
  { label: "6 小时", value: 360 },
];

const CRON_PRESETS = [
  { label: "每小时整点", value: "0 * * * *" },
  { label: "每天 09:00", value: "0 9 * * *" },
  { label: "早晚 09:00 & 18:00", value: "0 9,18 * * *" },
  { label: "工作日每 2 小时", value: "0 */2 * * 1-5" },
];

const TARGET_TYPE_LABELS: Record<ChannelMonitorTargetType, string> = {
  group: "QQ 群聊",
  c2c: "QQ 单聊",
  channel: "频道子频道",
};

function parseKeywordsPreview(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[\n,，;；]+/)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  );
}

export function ChannelMonitorFormDialog({
  open,
  onOpenChange,
  bots,
  editingTask,
  onSaved,
}: ChannelMonitorFormDialogProps) {
  const isEdit = Boolean(editingTask);

  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [botId, setBotId] = React.useState("");
  const [monitorPageUrl, setMonitorPageUrl] = React.useState(
    "https://esa.ezaigc.cn/channel-monitoring",
  );
  const [enabled, setEnabled] = React.useState(true);
  const [siteTitle, setSiteTitle] = React.useState("");
  const [imageTheme, setImageTheme] = React.useState<ChannelMonitorImageTheme>("light");
  const [columns, setColumns] = React.useState(3);
  const [onlyAbnormal, setOnlyAbnormal] = React.useState(false);
  const [includeTextSummary, setIncludeTextSummary] = React.useState(true);

  const [keywordTriggerEnabled, setKeywordTriggerEnabled] = React.useState(true);
  const [triggerKeywordsText, setTriggerKeywordsText] = React.useState(
    "渠道监控, 渠道状态, /monitor",
  );
  const [keywordMatchMode, setKeywordMatchMode] =
    React.useState<ChannelMonitorKeywordMatchMode>("contains");
  const [keywordCooldownSeconds, setKeywordCooldownSeconds] = React.useState(30);
  const [keywordScope, setKeywordScope] = React.useState<ChannelMonitorKeywordScope>("all");

  const [scheduleEnabled, setScheduleEnabled] = React.useState(false);
  const [scheduleType, setScheduleType] = React.useState<ChannelMonitorScheduleType>("interval");
  const [scheduleIntervalMinutes, setScheduleIntervalMinutes] = React.useState(60);
  const [scheduleCron, setScheduleCron] = React.useState("0 */1 * * *");
  const [scheduleTimezone, setScheduleTimezone] = React.useState("Asia/Shanghai");
  const [scheduleOnlyOnAlert, setScheduleOnlyOnAlert] = React.useState(false);

  const [targets, setTargets] = React.useState<ChannelMonitorTarget[]>([]);
  const [newTargetType, setNewTargetType] = React.useState<ChannelMonitorTargetType>("group");
  const [newTargetId, setNewTargetId] = React.useState("");
  const [newTargetLabel, setNewTargetLabel] = React.useState("");

  const [probing, setProbing] = React.useState(false);
  const [probeInfo, setProbeInfo] = React.useState<{
    siteName: string;
    total: number;
    up: number;
    degraded: number;
    down: number;
    avgUptime: number | null;
    avgTtftMs: number | null;
    avgCacheRate: number | null;
    showCacheRate: boolean;
    imageDataUrl: string;
    apiUrl: string;
  } | null>(null);

  const [discovering, setDiscovering] = React.useState(false);
  const [discoveredTargets, setDiscoveredTargets] = React.useState<DiscoveredQQTarget[]>([]);

  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setError(null);
    setProbeInfo(null);
    setDiscoveredTargets([]);
    setNewTargetId("");
    setNewTargetLabel("");

    if (editingTask) {
      setName(editingTask.name);
      setDescription(editingTask.description);
      setBotId(editingTask.botId);
      setMonitorPageUrl(editingTask.monitorPageUrl);
      setEnabled(editingTask.enabled);
      setSiteTitle(editingTask.siteTitle);
      setImageTheme(editingTask.imageTheme);
      setColumns(editingTask.columns);
      setOnlyAbnormal(editingTask.onlyAbnormal);
      setIncludeTextSummary(editingTask.includeTextSummary);
      setKeywordTriggerEnabled(editingTask.keywordTriggerEnabled);
      setTriggerKeywordsText(editingTask.triggerKeywordsText);
      setKeywordMatchMode(editingTask.keywordMatchMode);
      setKeywordCooldownSeconds(editingTask.keywordCooldownSeconds);
      setKeywordScope(editingTask.keywordScope);
      setScheduleEnabled(editingTask.scheduleEnabled);
      setScheduleType(editingTask.scheduleType);
      setScheduleIntervalMinutes(editingTask.scheduleIntervalMinutes);
      setScheduleCron(editingTask.scheduleCron);
      setScheduleTimezone(editingTask.scheduleTimezone);
      setScheduleOnlyOnAlert(editingTask.scheduleOnlyOnAlert);
      setTargets(editingTask.targets);
    } else {
      setName("");
      setDescription("");
      setBotId(bots[0]?.id ?? "");
      setMonitorPageUrl("https://esa.ezaigc.cn/channel-monitoring");
      setEnabled(true);
      setSiteTitle("");
      setImageTheme("light");
      setColumns(3);
      setOnlyAbnormal(false);
      setIncludeTextSummary(true);
      setKeywordTriggerEnabled(true);
      setTriggerKeywordsText("渠道监控, 渠道状态, /monitor");
      setKeywordMatchMode("contains");
      setKeywordCooldownSeconds(30);
      setKeywordScope("all");
      setScheduleEnabled(false);
      setScheduleType("interval");
      setScheduleIntervalMinutes(60);
      setScheduleCron("0 */1 * * *");
      setScheduleTimezone("Asia/Shanghai");
      setScheduleOnlyOnAlert(false);
      setTargets([]);
    }
  }, [open, editingTask, bots]);

  const keywordsPreview = React.useMemo(
    () => parseKeywordsPreview(triggerKeywordsText),
    [triggerKeywordsText],
  );

  const handleProbe = async () => {
    if (!monitorPageUrl.trim()) {
      toast.error("请先输入 NewAPI 渠道监控页面地址");
      return;
    }
    setProbing(true);
    setError(null);
    try {
      const res = await api.probeChannelMonitor({
        monitorPageUrl: monitorPageUrl.trim(),
        siteTitle: siteTitle.trim() || undefined,
        imageTheme,
        columns,
        onlyAbnormal,
        timeZone: scheduleTimezone,
      });
      setProbeInfo({
        siteName: res.snapshot.siteName,
        total: res.snapshot.stats.total,
        up: res.snapshot.stats.up,
        degraded: res.snapshot.stats.degraded,
        down: res.snapshot.stats.down,
        avgUptime: res.snapshot.stats.avgUptime,
        avgTtftMs: res.snapshot.stats.avgTtftMs,
        avgCacheRate: res.snapshot.stats.avgCacheRate,
        showCacheRate: res.snapshot.showCacheRate,
        imageDataUrl: res.image.dataUrl,
        apiUrl: res.endpoints.statusApiUrl,
      });
      if (!name.trim()) {
        setName(`${res.snapshot.siteName} 渠道监控`);
      }
      if (!siteTitle.trim()) {
        setSiteTitle(res.snapshot.siteName);
      }
      toast.success(`探测成功：读取到 ${res.snapshot.stats.total} 个监控渠道`);
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : "探测渠道监控页面失败";
      setError(msg);
      toast.error(msg);
    } finally {
      setProbing(false);
    }
  };

  const handleAddTarget = () => {
    const cleanId = newTargetId.trim();
    if (!cleanId) {
      toast.error("请输入 QQ 群 OpenID、用户 OpenID 或子频道 ID");
      return;
    }
    const exists = targets.some(
      (t) => t.targetType === newTargetType && t.targetId === cleanId,
    );
    if (exists) {
      toast.warning("该推送目标已在列表中");
      return;
    }
    setTargets((prev) => [
      ...prev,
      {
        id: `draft_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        targetType: newTargetType,
        targetId: cleanId,
        label: newTargetLabel.trim(),
        enabled: true,
      },
    ]);
    setNewTargetId("");
    setNewTargetLabel("");
  };

  const handleDiscoverTargets = async () => {
    if (!botId) {
      toast.error("请先在「监控源与图片」标签页选择绑定的 QQ Bot");
      return;
    }
    setDiscovering(true);
    try {
      const res = await api.discoverBotTargets(botId);
      setDiscoveredTargets(res.targets);
      if (res.targets.length === 0) {
        toast.info("该 Bot 暂无近期事件记录，可先在 QQ 中 @机器人 或手动填写目标 ID");
      } else {
        toast.success(`从近期事件日志中发现 ${res.targets.length} 个可用目标`);
      }
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "自动发现目标失败");
    } finally {
      setDiscovering(false);
    }
  };

  const handleImportDiscovered = (item: DiscoveredQQTarget) => {
    const exists = targets.some(
      (t) => t.targetType === item.targetType && t.targetId === item.targetId,
    );
    if (exists) {
      toast.info("该目标已在推送列表中");
      return;
    }
    setTargets((prev) => [
      ...prev,
      {
        id: `disc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        targetType: item.targetType,
        targetId: item.targetId,
        label: `${TARGET_TYPE_LABELS[item.targetType]} (${item.targetId.slice(0, 8)})`,
        enabled: true,
      },
    ]);
    toast.success("已导入至推送目标列表");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!botId) {
      setError("请先选择一个已接入的 QQ Bot");
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        name: name.trim(),
        description: description.trim(),
        botId,
        monitorPageUrl: monitorPageUrl.trim(),
        enabled,
        siteTitle: siteTitle.trim(),
        imageTheme,
        columns,
        onlyAbnormal,
        includeTextSummary,
        keywordTriggerEnabled,
        triggerKeywordsText,
        keywordMatchMode,
        keywordCooldownSeconds,
        keywordScope,
        scheduleEnabled,
        scheduleType,
        scheduleIntervalMinutes,
        scheduleCron: scheduleCron.trim(),
        scheduleTimezone,
        scheduleOnlyOnAlert,
        targets,
      };

      const res =
        isEdit && editingTask
          ? await api.updateChannelMonitor(editingTask.id, payload)
          : await api.createChannelMonitor(payload);

      toast.success(
        isEdit
          ? `已更新渠道监控任务「${res.task.name}」`
          : `已创建渠道监控任务「${res.task.name}」`,
      );
      onSaved(res.task);
      onOpenChange(false);
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : "保存渠道监控任务失败";
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            {isEdit ? "编辑 NewAPI 渠道监控任务" : "新建 NewAPI 渠道监控任务"}
          </DialogTitle>
          <DialogDescription>
            填入 New API 公开渠道监控页面地址，机器人将自动拉取实时数据、渲染高清监控图并通过关键词回复或定时任务发送给 QQ。
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <Alert variant="destructive">
              <AlertTriangle className="size-4" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          {bots.length === 0 && (
            <Alert variant="warning">
              <AlertTriangle className="size-4" />
              <AlertDescription>
                当前尚未接入任何 QQ Bot，请先前往「QQ Bot 接入」页面添加至少一个机器人后再创建监控任务。
              </AlertDescription>
            </Alert>
          )}

          <Tabs defaultValue="source">
            <TabsList className="grid w-full grid-cols-3">
              <TabsTrigger value="source">监控源与图片</TabsTrigger>
              <TabsTrigger value="keyword">关键词触发</TabsTrigger>
              <TabsTrigger value="schedule">定时发送与 QQ 目标</TabsTrigger>
            </TabsList>

            {/* Tab 1: Monitor Source & Image Options */}
            <TabsContent value="source" className="space-y-4 pt-2">
              <div className="space-y-2">
                <Label htmlFor="cm-url">NewAPI 渠道监控页面地址 *</Label>
                <div className="flex gap-2">
                  <Input
                    id="cm-url"
                    className="font-mono text-xs"
                    placeholder="https://esa.ezaigc.cn/channel-monitoring"
                    value={monitorPageUrl}
                    onChange={(e) => setMonitorPageUrl(e.target.value)}
                    required
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={probing}
                    onClick={() => void handleProbe()}
                  >
                    {probing ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <Globe className="size-4" />
                    )}
                    测试抓取
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  填入任意 New API 的 <code className="font-mono">/channel-monitoring</code> 页面 URL（自动解析对应{" "}
                  <code className="font-mono">/api/channel-monitoring/status</code> 接口）。
                </p>
              </div>

              {probeInfo && (
                <div className="rounded-lg border bg-muted/25 p-3 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 font-medium text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="size-4 shrink-0" />
                      <span>
                        已读取「{probeInfo.siteName}」在线 {probeInfo.up}/{probeInfo.total}
                        {probeInfo.degraded > 0 ? ` · 波动 ${probeInfo.degraded}` : ""}
                        {probeInfo.down > 0 ? ` · 异常 ${probeInfo.down}` : ""}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {probeInfo.avgUptime !== null && (
                        <Badge variant="outline" className="font-mono text-[11px]">
                          可用率 {probeInfo.avgUptime.toFixed(2)}%
                        </Badge>
                      )}
                      {probeInfo.avgTtftMs !== null && (
                        <Badge variant="outline" className="font-mono text-[11px]">
                          首字 {probeInfo.avgTtftMs} ms
                        </Badge>
                      )}
                      {probeInfo.showCacheRate && probeInfo.avgCacheRate !== null && (
                        <Badge variant="outline" className="font-mono text-[11px]">
                          缓存率 {probeInfo.avgCacheRate.toFixed(1)}%
                        </Badge>
                      )}
                    </div>
                  </div>
                  <div className="overflow-hidden rounded-md border bg-background">
                    <img
                      src={probeInfo.imageDataUrl}
                      alt="渠道监控渲染预览"
                      className="max-h-64 w-full object-contain"
                    />
                  </div>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="cm-name">监控任务名称 *</Label>
                  <Input
                    id="cm-name"
                    placeholder="例如：AIGC Pro 渠道监控"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="cm-bot">绑定 QQ Bot *</Label>
                  <Select value={botId} onValueChange={setBotId}>
                    <SelectTrigger id="cm-bot">
                      <SelectValue placeholder="请选择用于发送监控图的 QQ Bot" />
                    </SelectTrigger>
                    <SelectContent>
                      {bots.map((bot) => (
                        <SelectItem key={bot.id} value={bot.id}>
                          {bot.name} (AppID: {bot.appId})
                          {!bot.enabled ? " [已停用]" : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-2">
                  <Label htmlFor="cm-site-title">监控图标题（留空自动识别）</Label>
                  <Input
                    id="cm-site-title"
                    placeholder="例如：AIGC Pro"
                    value={siteTitle}
                    onChange={(e) => setSiteTitle(e.target.value)}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="cm-theme">监控图主题风格</Label>
                  <Select
                    value={imageTheme}
                    onValueChange={(v) => setImageTheme(v as ChannelMonitorImageTheme)}
                  >
                    <SelectTrigger id="cm-theme">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="light">浅色精致卡片 (Light)</SelectItem>
                      <SelectItem value="dark">深色暗黑卡片 (Dark)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="cm-columns">每行卡片列数</Label>
                  <Select
                    value={String(columns)}
                    onValueChange={(v) => setColumns(Number(v))}
                  >
                    <SelectTrigger id="cm-columns">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="2">2 列（手机端更醒目）</SelectItem>
                      <SelectItem value="3">3 列（默认均衡布局）</SelectItem>
                      <SelectItem value="4">4 列（多渠道紧凑视图）</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="cm-desc">任务备注</Label>
                <Input
                  id="cm-desc"
                  placeholder="可选：说明监控对象、通知群用途等"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex items-center justify-between rounded-lg border px-3.5 py-2.5">
                  <div className="space-y-0.5 pr-2">
                    <Label htmlFor="cm-summary" className="text-xs font-medium">
                      发送图片时附带文字摘要
                    </Label>
                    <p className="text-[11px] text-muted-foreground">
                      在图片消息旁附带正常/异常数量与平均可用率文本。
                    </p>
                  </div>
                  <Switch
                    id="cm-summary"
                    checked={includeTextSummary}
                    onCheckedChange={setIncludeTextSummary}
                  />
                </div>

                <div className="flex items-center justify-between rounded-lg border px-3.5 py-2.5">
                  <div className="space-y-0.5 pr-2">
                    <Label htmlFor="cm-abnormal" className="text-xs font-medium">
                      仅渲染异常/波动渠道
                    </Label>
                    <p className="text-[11px] text-muted-foreground">
                      开启后图片仅列出非正常状态渠道，减少视觉噪音。
                    </p>
                  </div>
                  <Switch
                    id="cm-abnormal"
                    checked={onlyAbnormal}
                    onCheckedChange={setOnlyAbnormal}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between rounded-lg border px-4 py-3">
                <div className="space-y-0.5">
                  <Label htmlFor="cm-enabled">启用该监控任务</Label>
                  <p className="text-xs text-muted-foreground">
                    停用后将同时暂停定时推送与 QQ 关键词自动触发。
                  </p>
                </div>
                <Switch id="cm-enabled" checked={enabled} onCheckedChange={setEnabled} />
              </div>
            </TabsContent>

            {/* Tab 2: Keyword Trigger */}
            <TabsContent value="keyword" className="space-y-4 pt-2">
              <div className="flex items-center justify-between rounded-lg border px-4 py-3">
                <div className="space-y-0.5">
                  <Label htmlFor="cm-kw-enabled">开启 QQ 关键词触发回复监控图</Label>
                  <p className="text-xs text-muted-foreground">
                    群聊 @机器人、单聊或频道 @机器人 发送匹配关键词时，自动拉取最新渠道监控并回复图片；未命中平台已有功能提示词的对话将保持静默，不回复任何内容。
                  </p>
                </div>
                <Switch
                  id="cm-kw-enabled"
                  checked={keywordTriggerEnabled}
                  onCheckedChange={setKeywordTriggerEnabled}
                />
              </div>

              {keywordTriggerEnabled && (
                <div className="space-y-4 rounded-lg border bg-muted/20 p-4">
                  <div className="space-y-2">
                    <Label htmlFor="cm-keywords">触发关键词（支持逗号或换行分隔多个） *</Label>
                    <Textarea
                      id="cm-keywords"
                      rows={3}
                      className="font-mono text-xs"
                      placeholder="渠道监控, 渠道状态, /monitor"
                      value={triggerKeywordsText}
                      onChange={(e) => setTriggerKeywordsText(e.target.value)}
                    />
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <span className="text-xs text-muted-foreground">已识别关键词：</span>
                      {keywordsPreview.length === 0 ? (
                        <span className="text-xs text-destructive">至少填写一个关键词</span>
                      ) : (
                        keywordsPreview.map((kw) => (
                          <Badge key={kw} variant="secondary" className="font-mono text-xs">
                            {kw}
                          </Badge>
                        ))
                      )}
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <div className="space-y-2">
                      <Label htmlFor="cm-kw-mode">匹配方式</Label>
                      <Select
                        value={keywordMatchMode}
                        onValueChange={(v) =>
                          setKeywordMatchMode(v as ChannelMonitorKeywordMatchMode)
                        }
                      >
                        <SelectTrigger id="cm-kw-mode">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="contains">包含关键词（推荐）</SelectItem>
                          <SelectItem value="exact">完全一致</SelectItem>
                          <SelectItem value="prefix">前缀匹配</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="cm-kw-cooldown">冷却时间（秒）</Label>
                      <Input
                        id="cm-kw-cooldown"
                        type="number"
                        min={0}
                        max={3600}
                        value={keywordCooldownSeconds}
                        onChange={(e) => setKeywordCooldownSeconds(Number(e.target.value))}
                      />
                      <p className="text-[11px] text-muted-foreground">
                        同一群/用户防刷屏间隔，建议 15~60 秒。
                      </p>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="cm-kw-scope">响应会话范围</Label>
                      <Select
                        value={keywordScope}
                        onValueChange={(v) => setKeywordScope(v as ChannelMonitorKeywordScope)}
                      >
                        <SelectTrigger id="cm-kw-scope">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">所有会话均可触发</SelectItem>
                          <SelectItem value="targets_only">仅限下方目标白名单</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>
              )}
            </TabsContent>

            {/* Tab 3: Schedule & QQ Targets */}
            <TabsContent value="schedule" className="space-y-4 pt-2">
              <div className="flex items-center justify-between rounded-lg border px-4 py-3">
                <div className="space-y-0.5">
                  <Label htmlFor="cm-sched-enabled" className="flex items-center gap-1.5">
                    <Clock className="size-3.5" />
                    开启定时发送渠道监控图
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    按固定间隔或 Cron 计划自动抓取渠道监控并生成图片推送至下方配置的 QQ 目标。
                  </p>
                </div>
                <Switch
                  id="cm-sched-enabled"
                  checked={scheduleEnabled}
                  onCheckedChange={setScheduleEnabled}
                />
              </div>

              {scheduleEnabled && (
                <div className="space-y-4 rounded-lg border bg-muted/20 p-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="cm-sched-type">定时调度模式</Label>
                      <Select
                        value={scheduleType}
                        onValueChange={(v) => setScheduleType(v as ChannelMonitorScheduleType)}
                      >
                        <SelectTrigger id="cm-sched-type">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="interval">固定时间间隔（每 N 分钟）</SelectItem>
                          <SelectItem value="cron">标准 5 段 Cron 表达式</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="cm-sched-tz">时区 (IANA)</Label>
                      <Select value={scheduleTimezone} onValueChange={setScheduleTimezone}>
                        <SelectTrigger id="cm-sched-tz">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Asia/Shanghai">Asia/Shanghai (北京时间 UTC+8)</SelectItem>
                          <SelectItem value="Asia/Hong_Kong">Asia/Hong_Kong (UTC+8)</SelectItem>
                          <SelectItem value="Asia/Tokyo">Asia/Tokyo (UTC+9)</SelectItem>
                          <SelectItem value="UTC">UTC (世界协调时)</SelectItem>
                          <SelectItem value="America/Los_Angeles">America/Los_Angeles</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {scheduleType === "interval" ? (
                    <div className="space-y-2">
                      <Label htmlFor="cm-interval">发送间隔（分钟）</Label>
                      <div className="flex flex-wrap items-center gap-2">
                        <Input
                          id="cm-interval"
                          type="number"
                          min={1}
                          max={10080}
                          className="w-32 font-mono"
                          value={scheduleIntervalMinutes}
                          onChange={(e) => setScheduleIntervalMinutes(Number(e.target.value))}
                        />
                        {INTERVAL_PRESETS.map((p) => (
                          <Button
                            key={p.value}
                            type="button"
                            size="sm"
                            variant={scheduleIntervalMinutes === p.value ? "default" : "outline"}
                            className="h-8 text-xs"
                            onClick={() => setScheduleIntervalMinutes(p.value)}
                          >
                            {p.label}
                          </Button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <Label htmlFor="cm-cron">5 段 Cron 表达式（分 时 日 月 周）</Label>
                      <Input
                        id="cm-cron"
                        className="font-mono"
                        placeholder="0 */1 * * *"
                        value={scheduleCron}
                        onChange={(e) => setScheduleCron(e.target.value)}
                      />
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {CRON_PRESETS.map((p) => (
                          <Button
                            key={p.value}
                            type="button"
                            size="sm"
                            variant={scheduleCron === p.value ? "default" : "outline"}
                            className="h-7 text-xs"
                            onClick={() => setScheduleCron(p.value)}
                          >
                            {p.label} ({p.value})
                          </Button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between rounded-md border bg-background px-3.5 py-2.5">
                    <div className="space-y-0.5 pr-2">
                      <Label htmlFor="cm-only-alert" className="text-xs font-medium">
                        仅在存在异常 / 波动渠道时推送
                      </Label>
                      <p className="text-[11px] text-muted-foreground">
                        若全部渠道状态均为「正常」，则自动跳过本次定时推送，避免群聊打扰。
                      </p>
                    </div>
                    <Switch
                      id="cm-only-alert"
                      checked={scheduleOnlyOnAlert}
                      onCheckedChange={setScheduleOnlyOnAlert}
                    />
                  </div>
                </div>
              )}

              {/* QQ Push Targets Section */}
              <div className="space-y-3 rounded-lg border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <Label className="text-sm font-medium">QQ 定时推送目标列表</Label>
                    <p className="text-xs text-muted-foreground">
                      定时发送与手动推送会向下方启用的 QQ 群、单聊用户或频道子频道发送监控图片。
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={discovering || !botId}
                    onClick={() => void handleDiscoverTargets()}
                  >
                    {discovering ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="size-3.5" />
                    )}
                    从事件日志自动发现
                  </Button>
                </div>

                {discoveredTargets.length > 0 && (
                  <div className="rounded-md border bg-muted/30 p-3 space-y-2">
                    <div className="text-xs font-medium text-muted-foreground">
                      近期收到过消息的 QQ 目标（点击即可一键加入）：
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {discoveredTargets.map((item) => (
                        <Button
                          key={`${item.targetType}:${item.targetId}`}
                          type="button"
                          variant="secondary"
                          size="sm"
                          className="h-7 gap-1.5 text-xs font-mono"
                          onClick={() => handleImportDiscovered(item)}
                        >
                          <Plus className="size-3" />
                          <span>[{TARGET_TYPE_LABELS[item.targetType]}]</span>
                          <span>{item.targetId.slice(0, 16)}{item.targetId.length > 16 ? "…" : ""}</span>
                        </Button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="grid gap-2 sm:grid-cols-12">
                  <div className="sm:col-span-3">
                    <Select
                      value={newTargetType}
                      onValueChange={(v) => setNewTargetType(v as ChannelMonitorTargetType)}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="group">QQ 群 (group_openid)</SelectItem>
                        <SelectItem value="c2c">QQ 单聊 (user_openid)</SelectItem>
                        <SelectItem value="channel">子频道 (channel_id)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="sm:col-span-5">
                    <Input
                      className="font-mono text-xs"
                      placeholder={
                        newTargetType === "group"
                          ? "粘贴 group_openid"
                          : newTargetType === "c2c"
                            ? "粘贴 user_openid"
                            : "粘贴 channel_id"
                      }
                      value={newTargetId}
                      onChange={(e) => setNewTargetId(e.target.value)}
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <Input
                      placeholder="备注名（可选）"
                      value={newTargetLabel}
                      onChange={(e) => setNewTargetLabel(e.target.value)}
                    />
                  </div>
                  <div className="sm:col-span-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="w-full"
                      onClick={handleAddTarget}
                      aria-label="添加 QQ 推送目标"
                    >
                      <Plus className="size-4" />
                    </Button>
                  </div>
                </div>

                {targets.length === 0 ? (
                  <div className="rounded-md border border-dashed py-4 text-center text-xs text-muted-foreground">
                    暂未配置定时推送目标（仅使用关键词触发时可留空，机器人会自动回复到触发消息所在会话）。
                  </div>
                ) : (
                  <div className="divide-y rounded-md border">
                    {targets.map((tgt) => (
                      <div
                        key={tgt.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <Badge variant="outline" className="shrink-0 gap-1 text-[11px]">
                            {tgt.targetType === "group" ? (
                              <Users className="size-3" />
                            ) : tgt.targetType === "c2c" ? (
                              <User className="size-3" />
                            ) : (
                              <Hash className="size-3" />
                            )}
                            {TARGET_TYPE_LABELS[tgt.targetType]}
                          </Badge>
                          <div className="min-w-0">
                            {tgt.label && (
                              <div className="font-medium truncate">{tgt.label}</div>
                            )}
                            <div className="font-mono text-[11px] text-muted-foreground truncate">
                              {tgt.targetId}
                            </div>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <Switch
                            checked={tgt.enabled}
                            onCheckedChange={(checked) =>
                              setTargets((prev) =>
                                prev.map((item) =>
                                  item.id === tgt.id ? { ...item, enabled: checked } : item,
                                ),
                              )
                            }
                            aria-label="切换推送目标启用状态"
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="size-7 text-muted-foreground hover:text-destructive"
                            onClick={() =>
                              setTargets((prev) => prev.filter((item) => item.id !== tgt.id))
                            }
                            aria-label="删除推送目标"
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </TabsContent>
          </Tabs>

          <DialogFooter className="pt-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              取消
            </Button>
            <Button type="submit" disabled={submitting || bots.length === 0}>
              {submitting ? (
                <Loader2 className="size-4 animate-spin" />
              ) : isEdit ? (
                <ImageIcon className="size-4" />
              ) : (
                <Radio className="size-4" />
              )}
              {isEdit ? "保存监控配置" : "创建渠道监控任务"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
