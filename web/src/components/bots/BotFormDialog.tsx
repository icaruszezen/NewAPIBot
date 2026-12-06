import * as React from "react";
import { AlertTriangle, Eye, EyeOff, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
import { BotIntentsSelector } from "@/components/bots/BotIntentsSelector";
import {
  api,
  ApiClientError,
  type QQBotConnectionMode,
  type QQBotEnvironment,
  type QQBotView,
} from "@/lib/api";
import { DEFAULT_INTENTS_VALUE } from "@/lib/qqIntents";
import { parseWebhookUrlWarning } from "@/lib/utils";

interface BotFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingBot?: QQBotView | null;
  onSaved: (bot: QQBotView) => void;
}

export function BotFormDialog({ open, onOpenChange, editingBot, onSaved }: BotFormDialogProps) {
  const isEdit = Boolean(editingBot);

  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [appId, setAppId] = React.useState("");
  const [clientSecret, setClientSecret] = React.useState("");
  const [showSecret, setShowSecret] = React.useState(false);
  const [environment, setEnvironment] = React.useState<QQBotEnvironment>("production");
  const [connectionMode, setConnectionMode] = React.useState<QQBotConnectionMode>("webhook");
  const [enabled, setEnabled] = React.useState(true);
  const [intents, setIntents] = React.useState(DEFAULT_INTENTS_VALUE);
  const [shardIndex, setShardIndex] = React.useState(0);
  const [shardCount, setShardCount] = React.useState(1);
  const [publicBaseUrl, setPublicBaseUrl] = React.useState("");
  const [autoReplyEnabled, setAutoReplyEnabled] = React.useState(false);
  const [autoReplyKeyword, setAutoReplyKeyword] = React.useState("/ping");
  const [autoReplyText, setAutoReplyText] = React.useState(
    "pong! NewAPIBot QQ 开放平台 v2 连通正常。",
  );
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setError(null);
    setShowSecret(false);
    if (editingBot) {
      setName(editingBot.name);
      setDescription(editingBot.description);
      setAppId(editingBot.appId);
      setClientSecret("");
      setEnvironment(editingBot.environment);
      setConnectionMode(editingBot.connectionMode);
      setEnabled(editingBot.enabled);
      setIntents(editingBot.intents);
      setShardIndex(editingBot.shardIndex);
      setShardCount(editingBot.shardCount);
      setPublicBaseUrl(editingBot.publicBaseUrl);
      setAutoReplyEnabled(editingBot.autoReplyEnabled);
      setAutoReplyKeyword(editingBot.autoReplyKeyword);
      setAutoReplyText(editingBot.autoReplyText);
    } else {
      setName("");
      setDescription("");
      setAppId("");
      setClientSecret("");
      setEnvironment("production");
      setConnectionMode("webhook");
      setEnabled(true);
      setIntents(DEFAULT_INTENTS_VALUE);
      setShardIndex(0);
      setShardCount(1);
      setPublicBaseUrl("");
      setAutoReplyEnabled(false);
      setAutoReplyKeyword("/ping");
      setAutoReplyText("pong! NewAPIBot QQ 开放平台 v2 连通正常。");
    }
  }, [open, editingBot]);

  const webhookWarning =
    connectionMode === "webhook" && publicBaseUrl
      ? parseWebhookUrlWarning(publicBaseUrl)
      : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      if (isEdit && editingBot) {
        const res = await api.updateBot(editingBot.id, {
          name,
          description,
          appId,
          ...(clientSecret.trim() ? { clientSecret: clientSecret.trim() } : {}),
          environment,
          connectionMode,
          enabled,
          intents,
          shardIndex,
          shardCount,
          publicBaseUrl,
          autoReplyEnabled,
          autoReplyKeyword,
          autoReplyText,
        });
        toast.success(`已保存 QQ Bot「${res.bot.name}」配置`);
        onSaved(res.bot);
        onOpenChange(false);
      } else {
        const res = await api.createBot({
          name,
          description,
          appId,
          clientSecret,
          environment,
          connectionMode,
          enabled,
          intents,
          shardIndex,
          shardCount,
          publicBaseUrl,
          autoReplyEnabled,
          autoReplyKeyword,
          autoReplyText,
        });
        toast.success(`已接入 QQ Bot「${res.bot.name}」`);
        onSaved(res.bot);
        onOpenChange(false);
      }
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : "保存失败，请检查表单项";
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{isEdit ? "编辑 QQ 开放平台机器人" : "接入新的 QQ 开放平台 Bot"}</DialogTitle>
          <DialogDescription>
            依据 QQ 机器人官方文档 API v2（OAuth2 AccessToken + Ed25519 签名）配置接入凭证与事件订阅。
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <Alert variant="destructive">
              <AlertTriangle className="size-4" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <Tabs defaultValue="credentials">
            <TabsList className="grid w-full grid-cols-3">
              <TabsTrigger value="credentials">基础与凭证</TabsTrigger>
              <TabsTrigger value="transport">事件接入方式</TabsTrigger>
              <TabsTrigger value="intents">订阅 Intents</TabsTrigger>
            </TabsList>

            <TabsContent value="credentials" className="space-y-4 pt-2">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="bot-name">机器人显示名称 *</Label>
                  <Input
                    id="bot-name"
                    placeholder="例如：研发运维群助手"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="bot-env">运行环境</Label>
                  <Select
                    value={environment}
                    onValueChange={(v) => setEnvironment(v as QQBotEnvironment)}
                  >
                    <SelectTrigger id="bot-env">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="production">正式环境 (api.bot.qq.com)</SelectItem>
                      <SelectItem value="sandbox">沙箱环境 (sandbox.api.sgroup.qq.com)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="bot-appid">QQ 开放平台 AppID *</Label>
                  <Input
                    id="bot-appid"
                    className="font-mono"
                    placeholder="例如：102099887"
                    value={appId}
                    onChange={(e) => setAppId(e.target.value)}
                    required
                  />
                  <p className="text-xs text-muted-foreground">
                    在 QQ 开放平台「开发管理 → 开发设置」获取。
                  </p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="bot-secret">
                    AppSecret (ClientSecret) {isEdit ? "（留空保持不变）" : "*"}
                  </Label>
                  <div className="relative">
                    <Input
                      id="bot-secret"
                      type={showSecret ? "text" : "password"}
                      className="pr-9 font-mono"
                      placeholder={
                        isEdit
                          ? `当前已加密存储：${editingBot?.clientSecretMasked}`
                          : "粘贴机器人 AppSecret"
                      }
                      value={clientSecret}
                      onChange={(e) => setClientSecret(e.target.value)}
                      required={!isEdit}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="absolute top-0 right-0 size-9"
                      onClick={() => setShowSecret((prev) => !prev)}
                      aria-label={showSecret ? "隐藏密钥" : "显示密钥"}
                    >
                      {showSecret ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    使用 AES-256-GCM 加密落盘，同时用于换取 AccessToken 与 Ed25519 验签。
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="bot-desc">用途备注</Label>
                <Textarea
                  id="bot-desc"
                  rows={2}
                  placeholder="记录该机器人绑定的业务场景、QQ 群或频道用途..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>

              <div className="flex items-center justify-between rounded-lg border px-4 py-3">
                <div className="space-y-0.5">
                  <Label htmlFor="bot-enabled">立即启用该机器人</Label>
                  <p className="text-xs text-muted-foreground">
                    停用后将暂停接收 Webhook 回调并断开 WebSocket 网关连接。
                  </p>
                </div>
                <Switch id="bot-enabled" checked={enabled} onCheckedChange={setEnabled} />
              </div>
            </TabsContent>

            <TabsContent value="transport" className="space-y-4 pt-2">
              <div className="space-y-2">
                <Label htmlFor="bot-mode">事件订阅与接收模式</Label>
                <Select
                  value={connectionMode}
                  onValueChange={(v) => setConnectionMode(v as QQBotConnectionMode)}
                >
                  <SelectTrigger id="bot-mode">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="webhook">
                      Webhook HTTP 回调模式（API v2 官方推荐，Ed25519 验签）
                    </SelectItem>
                    <SelectItem value="websocket">
                      WebSocket Gateway 长连接模式（支持自动心跳与 Resume 恢复）
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {connectionMode === "webhook" ? (
                <div className="space-y-3 rounded-lg border bg-muted/30 p-4">
                  <div className="space-y-2">
                    <Label htmlFor="bot-public-url">自定义公网回调域名（可选）</Label>
                    <Input
                      id="bot-public-url"
                      className="font-mono"
                      placeholder="https://bot.yourdomain.com（留空则使用平台全局域名）"
                      value={publicBaseUrl}
                      onChange={(e) => setPublicBaseUrl(e.target.value)}
                    />
                    <p className="text-xs text-muted-foreground">
                      QQ 开放平台 Webhook 要求 HTTPS 且仅允许端口{" "}
                      <code className="font-mono">80 / 443 / 8080 / 8443</code>。保存后可在详情页一键复制完整回调地址。
                    </p>
                  </div>
                  {webhookWarning && (
                    <Alert variant="warning">
                      <AlertTriangle className="size-4" />
                      <AlertDescription>{webhookWarning}</AlertDescription>
                    </Alert>
                  )}
                </div>
              ) : (
                <div className="grid gap-4 rounded-lg border bg-muted/30 p-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="bot-shard-idx">当前分片索引 (Shard ID)</Label>
                    <Input
                      id="bot-shard-idx"
                      type="number"
                      min={0}
                      max={63}
                      value={shardIndex}
                      onChange={(e) => setShardIndex(Number(e.target.value))}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="bot-shard-count">分片总数 (Total Shards)</Label>
                    <Input
                      id="bot-shard-count"
                      type="number"
                      min={1}
                      max={64}
                      value={shardCount}
                      onChange={(e) => setShardCount(Number(e.target.value))}
                    />
                  </div>
                  <p className="text-xs text-muted-foreground sm:col-span-2">
                    单实例无需分片时保持默认 <code className="font-mono">[0, 1]</code> 即可。
                  </p>
                </div>
              )}

              <div className="space-y-3 rounded-lg border p-4">
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label htmlFor="bot-autoreply">开启连通测试关键词自动回复</Label>
                    <p className="text-xs text-muted-foreground">
                      仅在收到精确匹配触发关键词的单聊、群聊 @消息或频道 @消息时回复确认消息；未命中平台功能提示词的对话直接静默，不回复任何内容。
                    </p>
                  </div>
                  <Switch
                    id="bot-autoreply"
                    checked={autoReplyEnabled}
                    onCheckedChange={setAutoReplyEnabled}
                  />
                </div>
                {autoReplyEnabled && (
                  <div className="grid gap-3 pt-2 sm:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="bot-keyword">触发关键词</Label>
                      <Input
                        id="bot-keyword"
                        className="font-mono"
                        value={autoReplyKeyword}
                        onChange={(e) => setAutoReplyKeyword(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5 sm:col-span-2">
                      <Label htmlFor="bot-reply-text">回复文本内容</Label>
                      <Input
                        id="bot-reply-text"
                        value={autoReplyText}
                        onChange={(e) => setAutoReplyText(e.target.value)}
                      />
                    </div>
                  </div>
                )}
              </div>
            </TabsContent>

            <TabsContent value="intents" className="pt-2">
              <BotIntentsSelector value={intents} onChange={setIntents} />
            </TabsContent>
          </Tabs>

          <DialogFooter className="pt-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              取消
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting && <Loader2 className="size-4 animate-spin" />}
              {isEdit ? "保存配置修改" : "确认接入机器人"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
