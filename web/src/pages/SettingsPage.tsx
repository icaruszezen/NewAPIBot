import * as React from "react";
import { AlertTriangle, Loader2, RotateCcw, Save } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { api, ApiClientError, type PlatformSettings } from "@/lib/api";
import { parseWebhookUrlWarning } from "@/lib/utils";

const OFFICIAL_QQ_ENDPOINTS = {
  tokenEndpoint: "https://api.bot.qq.com/app/getAppAccessToken",
  productionApiBase: "https://api.bot.qq.com",
  sandboxApiBase: "https://sandbox.api.sgroup.qq.com",
};

export function SettingsPage() {
  const [settings, setSettings] = React.useState<PlatformSettings | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    void (async () => {
      try {
        const res = await api.getSettings();
        setSettings(res.settings);
      } catch {
        toast.error("加载平台设置失败");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    try {
      const res = await api.updateSettings(settings);
      setSettings(res.settings);
      toast.success("平台全局设置已保存");
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "保存失败");
    } finally {
      setSaving(false);
    }
  };

  if (loading || !settings) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const domainWarning = settings.publicBaseUrl
    ? parseWebhookUrlWarning(settings.publicBaseUrl)
    : null;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">平台全局设置</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          配置用于生成 QQ 开放平台 Webhook 回调地址的公网域名，以及官方 API v2 基础端点。
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">公网回调域名</CardTitle>
            <CardDescription>
              当单个 QQ Bot 未配置独立域名时，系统使用此处域名拼接完整的 Webhook 回调地址。
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-2">
              <Label htmlFor="settings-public-url">公网基础地址 (Public Base URL)</Label>
              <Input
                id="settings-public-url"
                className="font-mono"
                placeholder="https://bot.yourdomain.com"
                value={settings.publicBaseUrl}
                onChange={(e) =>
                  setSettings((prev) => (prev ? { ...prev, publicBaseUrl: e.target.value } : prev))
                }
              />
              <p className="text-xs text-muted-foreground">
                QQ 开放平台要求 Webhook 地址启用 HTTPS 且仅支持端口{" "}
                <code className="font-mono">80 / 443 / 8080 / 8443</code>。
              </p>
            </div>

            {domainWarning && (
              <Alert variant="warning">
                <AlertTriangle className="size-4" />
                <AlertDescription className="text-xs">{domainWarning}</AlertDescription>
              </Alert>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base">QQ 开放平台 API v2 端点配置</CardTitle>
              <CardDescription>
                默认指向 QQ 机器人官方 API v2 正式与沙箱地址，如部署了内网代理网关可在此自定义。
              </CardDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                setSettings((prev) => (prev ? { ...prev, ...OFFICIAL_QQ_ENDPOINTS } : prev))
              }
            >
              <RotateCcw className="size-3.5" />
              恢复官方默认
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="settings-token-url">获取 AccessToken 接口地址</Label>
              <Input
                id="settings-token-url"
                className="font-mono text-xs"
                value={settings.tokenEndpoint}
                onChange={(e) =>
                  setSettings((prev) => (prev ? { ...prev, tokenEndpoint: e.target.value } : prev))
                }
                required
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="settings-prod-url">正式环境 OpenAPI 基础地址</Label>
                <Input
                  id="settings-prod-url"
                  className="font-mono text-xs"
                  value={settings.productionApiBase}
                  onChange={(e) =>
                    setSettings((prev) =>
                      prev ? { ...prev, productionApiBase: e.target.value } : prev,
                    )
                  }
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="settings-sandbox-url">沙箱环境 OpenAPI 基础地址</Label>
                <Input
                  id="settings-sandbox-url"
                  className="font-mono text-xs"
                  value={settings.sandboxApiBase}
                  onChange={(e) =>
                    setSettings((prev) =>
                      prev ? { ...prev, sandboxApiBase: e.target.value } : prev,
                    )
                  }
                  required
                />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">会话与日志保留策略</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="settings-session-hours">默认管理员会话时长（小时）</Label>
              <Input
                id="settings-session-hours"
                type="number"
                min={1}
                max={168}
                value={settings.sessionHours}
                onChange={(e) =>
                  setSettings((prev) =>
                    prev ? { ...prev, sessionHours: Number(e.target.value) } : prev,
                  )
                }
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="settings-retention-days">事件日志保留天数</Label>
              <Input
                id="settings-retention-days"
                type="number"
                min={1}
                max={365}
                value={settings.eventRetentionDays}
                onChange={(e) =>
                  setSettings((prev) =>
                    prev ? { ...prev, eventRetentionDays: Number(e.target.value) } : prev,
                  )
                }
              />
            </div>
          </CardContent>
        </Card>

        <div className="flex justify-end">
          <Button type="submit" disabled={saving}>
            {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
            保存全部设置
          </Button>
        </div>
      </form>
    </div>
  );
}
