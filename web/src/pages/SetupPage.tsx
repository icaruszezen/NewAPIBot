import * as React from "react";
import { useNavigate } from "react-router-dom";
import { AlertCircle, CheckCircle2, Loader2, ShieldAlert, Terminal } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
import { useAuth } from "@/contexts/AuthContext";
import { api, ApiClientError } from "@/lib/api";

export function SetupPage() {
  const { setAuthenticatedAdmin } = useAuth();
  const navigate = useNavigate();

  const [username, setUsername] = React.useState("admin");
  const [displayName, setDisplayName] = React.useState("超级管理员");
  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password !== confirmPassword) {
      setError("两次输入的密码不一致");
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.setupAdmin({ username, displayName, password });
      setAuthenticatedAdmin(res.admin);
      toast.success("超级管理员账号初始化成功，注册入口已永久关闭");
      navigate("/", { replace: true });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "初始化失败，请重试");
    } finally {
      setSubmitting(false);
    }
  };

  const hasLength = password.length >= 8;
  const hasMixed = /[A-Za-z]/.test(password) && /[0-9]/.test(password);

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-muted/30 px-4 py-12">
      <div className="w-full max-w-[460px] space-y-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="flex size-11 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
            <Terminal className="size-5" />
          </div>
          <div className="space-y-1">
            <h1 className="text-xl font-semibold tracking-tight">初始化 NewAPIBot 管理员</h1>
            <p className="text-sm text-muted-foreground">
              首次启动引导 · 创建唯一的系统超级管理员凭据
            </p>
          </div>
        </div>

        <Card className="shadow-sm">
          <CardHeader className="space-y-1.5">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base">首次安全初始化</CardTitle>
              <Badge variant="warning">仅执行一次</Badge>
            </div>
            <CardDescription>
              完成初始化后，系统将永久关闭初始化接口，仅允许该管理员凭据登录管理后台。
            </CardDescription>
          </CardHeader>

          <form onSubmit={handleSubmit}>
            <CardContent className="space-y-4">
              {error && (
                <Alert variant="destructive">
                  <AlertCircle className="size-4" />
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="setup-username">管理员用户名 *</Label>
                  <Input
                    id="setup-username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="admin"
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="setup-display-name">显示名称</Label>
                  <Input
                    id="setup-display-name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="超级管理员"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="setup-password">设置登录密码 *</Label>
                <Input
                  id="setup-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="至少 8 位，需同时包含字母和数字"
                  required
                />
                <div className="flex flex-wrap gap-3 pt-0.5 text-xs">
                  <span
                    className={
                      hasLength
                        ? "inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400"
                        : "inline-flex items-center gap-1 text-muted-foreground"
                    }
                  >
                    <CheckCircle2 className="size-3.5" />
                    不少于 8 位
                  </span>
                  <span
                    className={
                      hasMixed
                        ? "inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400"
                        : "inline-flex items-center gap-1 text-muted-foreground"
                    }
                  >
                    <CheckCircle2 className="size-3.5" />
                    同时包含字母和数字
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="setup-confirm">确认登录密码 *</Label>
                <Input
                  id="setup-confirm"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="再次输入密码"
                  required
                />
              </div>

              <Alert>
                <ShieldAlert className="size-4" />
                <AlertDescription className="text-xs">
                  如需自动化部署，也可在启动前通过环境变量{" "}
                  <code className="font-mono">ADMIN_USERNAME</code> 与{" "}
                  <code className="font-mono">ADMIN_PASSWORD</code> 预置管理员账号。
                </AlertDescription>
              </Alert>

              <Button type="submit" className="w-full" disabled={submitting}>
                {submitting && <Loader2 className="size-4 animate-spin" />}
                创建管理员并进入控制台
              </Button>
            </CardContent>
          </form>
        </Card>
      </div>
    </div>
  );
}
