import * as React from "react";
import { useNavigate } from "react-router-dom";
import {
  Bot,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Settings2,
  Trash2,
  Wifi,
} from "lucide-react";
import { toast } from "sonner";
import { BotFormDialog } from "@/components/bots/BotFormDialog";
import {
  BotEnvironmentBadge,
  BotModeBadge,
  BotStatusBadge,
} from "@/components/bots/BotStatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { api, ApiClientError, type QQBotView } from "@/lib/api";
import { countSelectedIntents } from "@/lib/qqIntents";
import { formatTokenRemaining } from "@/lib/utils";

export function BotsPage() {
  const navigate = useNavigate();
  const [bots, setBots] = React.useState<QQBotView[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [search, setSearch] = React.useState("");
  const [modeFilter, setModeFilter] = React.useState<string>("all");
  const [envFilter, setEnvFilter] = React.useState<string>("all");

  const [formOpen, setFormOpen] = React.useState(false);
  const [editingBot, setEditingBot] = React.useState<QQBotView | null>(null);
  const [deletingBot, setDeletingBot] = React.useState<QQBotView | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const loadBots = React.useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await api.listBots();
      setBots(res.bots);
    } catch {
      toast.error("加载 QQ Bot 列表失败");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadBots();
  }, [loadBots]);

  const filteredBots = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return bots.filter((bot) => {
      if (modeFilter !== "all" && bot.connectionMode !== modeFilter) return false;
      if (envFilter !== "all" && bot.environment !== envFilter) return false;
      if (!q) return true;
      return (
        bot.name.toLowerCase().includes(q) ||
        bot.appId.toLowerCase().includes(q) ||
        (bot.botUsername ?? "").toLowerCase().includes(q) ||
        bot.description.toLowerCase().includes(q)
      );
    });
  }, [bots, search, modeFilter, envFilter]);

  const handleToggleEnabled = async (bot: QQBotView, checked: boolean) => {
    setBusyId(bot.id);
    try {
      const res = await api.updateBot(bot.id, { enabled: checked });
      setBots((prev) => prev.map((b) => (b.id === bot.id ? res.bot : b)));
      toast.success(checked ? `已启用「${bot.name}」` : `已停用「${bot.name}」`);
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "状态更新失败");
    } finally {
      setBusyId(null);
    }
  };

  const handleQuickTest = async (bot: QQBotView) => {
    setBusyId(bot.id);
    try {
      const res = await api.testBot(bot.id);
      setBots((prev) => prev.map((b) => (b.id === bot.id ? res.bot : b)));
      if (res.report.ok) {
        toast.success(`「${bot.name}」API v2 连通性校验通过`);
      } else {
        const firstErr = res.report.steps.find((s) => !s.ok)?.message ?? "测试未通过";
        toast.error(`「${bot.name}」连通测试失败：${firstErr}`);
      }
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "连通测试请求失败");
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingBot) return;
    setBusyId(deletingBot.id);
    try {
      await api.deleteBot(deletingBot.id);
      setBots((prev) => prev.filter((b) => b.id !== deletingBot.id));
      toast.success(`已删除 QQ Bot「${deletingBot.name}」`);
      setDeletingBot(null);
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "删除失败");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">QQ 开放平台 Bot 管理</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            管理接入 QQ 开放平台（API v2）的机器人账号、加密凭证、Webhook 回调与事件订阅 Intents。
          </p>
        </div>
        <Button
          onClick={() => {
            setEditingBot(null);
            setFormOpen(true);
          }}
        >
          <Plus className="size-4" />
          接入新 QQ Bot
        </Button>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base">机器人列表</CardTitle>
              <CardDescription>共 {bots.length} 个已配置的 QQ 开放平台机器人</CardDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-56">
                <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="搜索名称或 AppID..."
                  className="pl-8"
                />
              </div>
              <Select value={modeFilter} onValueChange={setModeFilter}>
                <SelectTrigger className="w-32">
                  <SelectValue placeholder="接入方式" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部模式</SelectItem>
                  <SelectItem value="webhook">Webhook</SelectItem>
                  <SelectItem value="websocket">WebSocket</SelectItem>
                </SelectContent>
              </Select>
              <Select value={envFilter} onValueChange={setEnvFilter}>
                <SelectTrigger className="w-32">
                  <SelectValue placeholder="环境" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部环境</SelectItem>
                  <SelectItem value="production">正式环境</SelectItem>
                  <SelectItem value="sandbox">沙箱环境</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>

        <CardContent>
          {loading ? (
            <div className="space-y-3">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : filteredBots.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed py-12 text-center">
              <Bot className="size-9 text-muted-foreground/60" />
              <p className="mt-3 text-sm font-medium">
                {bots.length === 0 ? "尚未添加任何 QQ 开放平台 Bot" : "没有符合筛选条件的机器人"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {bots.length === 0
                  ? "点击右上角「接入新 QQ Bot」配置 AppID、AppSecret 与回调事件。"
                  : "尝试清空搜索关键字或调整筛选条件。"}
              </p>
            </div>
          ) : (
            <div className="rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>机器人名称 / AppID</TableHead>
                    <TableHead>接入方式与环境</TableHead>
                    <TableHead>状态</TableHead>
                    <TableHead>Token 凭证</TableHead>
                    <TableHead>订阅 Intents</TableHead>
                    <TableHead className="text-center">启用</TableHead>
                    <TableHead className="text-right">操作</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredBots.map((bot) => {
                    const token = formatTokenRemaining(bot.tokenExpiresAt);
                    return (
                      <TableRow key={bot.id}>
                        <TableCell>
                          <button
                            type="button"
                            onClick={() => navigate(`/bots/${bot.id}`)}
                            className="text-left group cursor-pointer"
                          >
                            <div className="font-medium text-foreground group-hover:underline">
                              {bot.name}
                            </div>
                            <div className="mt-0.5 flex items-center gap-2 font-mono text-xs text-muted-foreground">
                              <span>{bot.appId}</span>
                              {bot.botUsername && (
                                <span className="font-sans text-[11px]">· {bot.botUsername}</span>
                              )}
                            </div>
                          </button>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <BotModeBadge mode={bot.connectionMode} />
                            <BotEnvironmentBadge environment={bot.environment} />
                          </div>
                        </TableCell>
                        <TableCell>
                          <BotStatusBadge status={bot.connectionStatus} enabled={bot.enabled} />
                        </TableCell>
                        <TableCell>
                          <div className="text-xs font-medium tabular-nums">{token.label}</div>
                          <div className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                            {bot.clientSecretMasked}
                          </div>
                        </TableCell>
                        <TableCell>
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {countSelectedIntents(bot.intents)} 项 ({bot.eventCount24h} 事件/24h)
                          </span>
                        </TableCell>
                        <TableCell className="text-center">
                          <Switch
                            checked={bot.enabled}
                            disabled={busyId === bot.id}
                            onCheckedChange={(c) => void handleToggleEnabled(bot, c)}
                            aria-label={`切换 ${bot.name} 启用状态`}
                          />
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => navigate(`/bots/${bot.id}`)}
                            >
                              <Settings2 className="size-3.5" />
                              配置与诊断
                            </Button>
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon" aria-label="更多操作">
                                  <MoreHorizontal className="size-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem
                                  onClick={() => {
                                    setEditingBot(bot);
                                    setFormOpen(true);
                                  }}
                                >
                                  <Pencil />
                                  编辑基本配置
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  disabled={busyId === bot.id}
                                  onClick={() => void handleQuickTest(bot)}
                                >
                                  <Wifi />
                                  测试 API v2 连通性
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  variant="destructive"
                                  onClick={() => setDeletingBot(bot)}
                                >
                                  <Trash2 />
                                  删除机器人
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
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

      <BotFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        editingBot={editingBot}
        onSaved={() => void loadBots(true)}
      />

      <Dialog open={Boolean(deletingBot)} onOpenChange={(o) => !o && setDeletingBot(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>确认删除 QQ Bot？</DialogTitle>
            <DialogDescription>
              将永久删除机器人「{deletingBot?.name}」(AppID: {deletingBot?.appId})
              的加密凭据及关联的历史事件日志，此操作不可撤销。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeletingBot(null)}>
              取消
            </Button>
            <Button
              variant="destructive"
              disabled={busyId === deletingBot?.id}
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
