import * as React from "react";
import { useSearchParams } from "react-router-dom";
import { Activity, RefreshCw, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { api, type QQBotView, type QQEventLog } from "@/lib/api";
import { formatDateTime } from "@/lib/utils";

function prettyJson(raw: string | null): string {
  if (!raw) return "无";
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

export function EventsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [bots, setBots] = React.useState<QQBotView[]>([]);
  const [events, setEvents] = React.useState<QQEventLog[]>([]);
  const [total, setTotal] = React.useState(0);
  const [loading, setLoading] = React.useState(true);

  const [botId, setBotId] = React.useState(searchParams.get("botId") || "all");
  const [source, setSource] = React.useState("all");
  const [status, setStatus] = React.useState("all");
  const [search, setSearch] = React.useState("");
  const [selectedEvent, setSelectedEvent] = React.useState<QQEventLog | null>(null);

  const loadData = React.useCallback(async () => {
    setLoading(true);
    try {
      const [botsRes, eventsRes] = await Promise.all([
        api.listBots(),
        api.listEvents({
          botId: botId === "all" ? undefined : botId,
          source: source === "all" ? undefined : source,
          status: status === "all" ? undefined : status,
          search: search.trim() || undefined,
          limit: 80,
          offset: 0,
        }),
      ]);
      setBots(botsRes.bots);
      setEvents(eventsRes.items);
      setTotal(eventsRes.total);
    } catch {
      toast.error("加载事件日志失败");
    } finally {
      setLoading(false);
    }
  }, [botId, source, status, search]);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleBotFilterChange = (val: string) => {
    setBotId(val);
    if (val === "all") {
      searchParams.delete("botId");
    } else {
      searchParams.set("botId", val);
    }
    setSearchParams(searchParams, { replace: true });
  };

  const handleClear = async () => {
    try {
      const res = await api.clearEvents(botId === "all" ? undefined : botId);
      toast.success(`已清理 ${res.deleted} 条事件日志`);
      void loadData();
    } catch {
      toast.error("清理日志失败");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">事件回调与推送日志</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            实时审查 QQ 开放平台 Webhook 回调、Ed25519 验签拦截与 WebSocket 网关下发事件。
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void loadData()}>
            <RefreshCw className="size-3.5" />
            刷新
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={events.length === 0}
            onClick={() => void handleClear()}
          >
            <Trash2 className="size-3.5" />
            清空当前日志
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <CardTitle className="text-base">事件流记录</CardTitle>
              <CardDescription>匹配共 {total} 条记录 · 点击任意行查看完整 JSON Payload</CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-52">
                <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="检索事件类型或内容..."
                  className="pl-8"
                />
              </div>
              <Select value={botId} onValueChange={handleBotFilterChange}>
                <SelectTrigger className="w-40">
                  <SelectValue placeholder="筛选 Bot" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部 QQ Bot</SelectItem>
                  {bots.map((b) => (
                    <SelectItem key={b.id} value={b.id}>
                      {b.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={source} onValueChange={setSource}>
                <SelectTrigger className="w-32">
                  <SelectValue placeholder="来源" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部来源</SelectItem>
                  <SelectItem value="webhook">Webhook</SelectItem>
                  <SelectItem value="websocket">WebSocket</SelectItem>
                  <SelectItem value="diagnostic">自检模拟</SelectItem>
                </SelectContent>
              </Select>
              <Select value={status} onValueChange={setStatus}>
                <SelectTrigger className="w-28">
                  <SelectValue placeholder="状态" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部状态</SelectItem>
                  <SelectItem value="ok">正常</SelectItem>
                  <SelectItem value="rejected">验签拦截</SelectItem>
                  <SelectItem value="error">处理异常</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>

        <CardContent>
          {loading ? (
            <div className="space-y-2.5">
              <Skeleton className="h-11 w-full" />
              <Skeleton className="h-11 w-full" />
              <Skeleton className="h-11 w-full" />
            </div>
          ) : events.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed py-12 text-center">
              <Activity className="size-8 text-muted-foreground/60" />
              <p className="mt-3 text-sm font-medium">暂无匹配的事件记录</p>
              <p className="mt-1 text-xs text-muted-foreground">
                当 QQ 开放平台向 Webhook 推送事件，或在 Bot 详情页执行验签自检时，将在此实时展示。
              </p>
            </div>
          ) : (
            <div className="rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>时间</TableHead>
                    <TableHead>所属 Bot</TableHead>
                    <TableHead>来源 / Op</TableHead>
                    <TableHead>事件类型</TableHead>
                    <TableHead>验签 / 结果</TableHead>
                    <TableHead>事件摘要</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {events.map((evt) => (
                    <TableRow
                      key={evt.id}
                      onClick={() => setSelectedEvent(evt)}
                      className="cursor-pointer"
                    >
                      <TableCell className="text-xs text-muted-foreground tabular-nums">
                        {formatDateTime(evt.created_at)}
                      </TableCell>
                      <TableCell className="text-xs font-medium">
                        {evt.bot_name || evt.bot_id}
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
                            ? "Ed25519 通过"
                            : evt.signature_valid === 0
                              ? "Ed25519 拦截"
                              : evt.status === "ok"
                                ? "正常"
                                : "异常"}
                        </Badge>
                      </TableCell>
                      <TableCell className="max-w-sm truncate text-xs text-muted-foreground">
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

      {/* Event Payload Inspector Sheet */}
      <Sheet open={Boolean(selectedEvent)} onOpenChange={(o) => !o && setSelectedEvent(null)}>
        <SheetContent side="right" className="p-0">
          {selectedEvent && (
            <>
              <SheetHeader className="border-b pb-4">
                <div className="flex items-center gap-2 pr-6">
                  <SheetTitle className="font-mono text-sm">{selectedEvent.event_type}</SheetTitle>
                  <Badge
                    variant={selectedEvent.status === "ok" ? "success" : "destructive"}
                  >
                    {selectedEvent.status === "ok" ? "处理成功" : "已拦截 / 异常"}
                  </Badge>
                </div>
                <SheetDescription className="text-xs">
                  Bot: {selectedEvent.bot_name || selectedEvent.bot_id} · OpCode{" "}
                  {selectedEvent.op_code} · {formatDateTime(selectedEvent.created_at)}
                </SheetDescription>
              </SheetHeader>

              <ScrollArea className="flex-1 px-6 py-4">
                <div className="space-y-5 pb-6">
                  <div>
                    <div className="text-xs font-medium text-muted-foreground">事件摘要</div>
                    <p className="mt-1 text-sm">{selectedEvent.summary}</p>
                  </div>

                  {selectedEvent.headers_json && (
                    <div className="space-y-1.5">
                      <div className="text-xs font-medium text-muted-foreground">
                        请求头 (Headers)
                      </div>
                      <pre className="overflow-x-auto rounded-lg border bg-muted/40 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap break-all">
                        {prettyJson(selectedEvent.headers_json)}
                      </pre>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-muted-foreground">
                      事件负载 (Request Payload)
                    </div>
                    <pre className="overflow-x-auto rounded-lg border bg-muted/40 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap break-all">
                      {prettyJson(selectedEvent.payload_json)}
                    </pre>
                  </div>

                  {selectedEvent.response_json && (
                    <div className="space-y-1.5">
                      <div className="text-xs font-medium text-muted-foreground">
                        服务端响应 (Response)
                      </div>
                      <pre className="overflow-x-auto rounded-lg border bg-muted/40 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap break-all">
                        {prettyJson(selectedEvent.response_json)}
                      </pre>
                    </div>
                  )}
                </div>
              </ScrollArea>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
