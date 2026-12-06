import * as React from "react";
import { KeyRound, Laptop, Loader2, LogOut, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAuth } from "@/contexts/AuthContext";
import { api, ApiClientError, type AdminSession, type AuditLog } from "@/lib/api";
import { formatDateTime } from "@/lib/utils";

export function SecurityPage() {
  const { admin, setAuthenticatedAdmin, refreshAuth } = useAuth();
  const [displayName, setDisplayName] = React.useState(admin?.displayName ?? "");
  const [savingProfile, setSavingProfile] = React.useState(false);

  const [currentPassword, setCurrentPassword] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [revokeOthersOnPw, setRevokeOthersOnPw] = React.useState(true);
  const [savingPassword, setSavingPassword] = React.useState(false);

  const [sessions, setSessions] = React.useState<AdminSession[]>([]);
  const [audits, setAudits] = React.useState<AuditLog[]>([]);

  const loadSecurityData = React.useCallback(async () => {
    try {
      const [sessionsRes, auditsRes] = await Promise.all([api.listSessions(), api.listAudits(40, 0)]);
      setSessions(sessionsRes.sessions);
      setAudits(auditsRes.items);
    } catch {
      toast.error("加载安全会话与审计记录失败");
    }
  }, []);

  React.useEffect(() => {
    void loadSecurityData();
  }, [loadSecurityData]);

  React.useEffect(() => {
    if (admin?.displayName) setDisplayName(admin.displayName);
  }, [admin?.displayName]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await api.updateProfile(displayName);
      setAuthenticatedAdmin(res.admin);
      toast.success("管理员显示名称已更新");
      void loadSecurityData();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "更新失败");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      toast.error("两次输入的新密码不一致");
      return;
    }
    setSavingPassword(true);
    try {
      const res = await api.changePassword({
        currentPassword,
        newPassword,
        revokeOtherSessions: revokeOthersOnPw,
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast.success(
        res.revokedOtherSessions > 0
          ? `密码修改成功，并已强制下线其他 ${res.revokedOtherSessions} 个会话`
          : "管理员登录密码已更新",
      );
      void loadSecurityData();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "修改密码失败");
    } finally {
      setSavingPassword(false);
    }
  };

  const handleRevokeSession = async (session: AdminSession) => {
    try {
      await api.revokeSession(session.id);
      toast.success(session.isCurrent ? "当前会话已注销" : "已强制下线该会话");
      if (session.isCurrent) {
        await refreshAuth();
      } else {
        void loadSecurityData();
      }
    } catch {
      toast.error("撤销会话失败");
    }
  };

  const handleRevokeOthers = async () => {
    try {
      const res = await api.revokeOtherSessions();
      toast.success(`已强制下线其他 ${res.revoked} 个会话`);
      void loadSecurityData();
    } catch {
      toast.error("操作失败");
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">管理员账号与安全中心</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          本系统采用严格单角色超级管理员架构，管理密码轮换、活跃登录会话与操作审计日志。
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Profile Card */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="size-4" />
              管理员身份信息
            </CardTitle>
            <CardDescription>
              账号名 <code className="font-mono">@{admin?.username}</code> · 最近登录{" "}
              {formatDateTime(admin?.lastLoginAt)} ({admin?.lastLoginIp || "—"})
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="admin-display-name">显示名称</Label>
                <Input
                  id="admin-display-name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  required
                />
              </div>
              <div className="rounded-lg border bg-muted/30 p-3 text-xs text-muted-foreground space-y-1">
                <div className="font-medium text-foreground">访问控制策略</div>
                <div>· 公开注册与普通用户登录入口已彻底关闭</div>
                <div>· 所有管理接口均强制校验 HttpOnly 服务端会话与管理员角色</div>
                <div>· QQ Bot AppSecret 使用 AES-256-GCM 独立主密钥加密存储</div>
              </div>
              <Button type="submit" size="sm" disabled={savingProfile}>
                {savingProfile && <Loader2 className="size-3.5 animate-spin" />}
                保存资料
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Change Password Card */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <KeyRound className="size-4" />
              修改管理员密码
            </CardTitle>
            <CardDescription>建议使用不少于 12 位的强密码，支持同步下线其他终端会话</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleChangePassword} className="space-y-3.5">
              <div className="space-y-1.5">
                <Label htmlFor="pw-current">当前密码</Label>
                <Input
                  id="pw-current"
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="pw-new">新密码</Label>
                  <Input
                    id="pw-new"
                    type="password"
                    placeholder="至少 8 位字母+数字"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pw-confirm">确认新密码</Label>
                  <Input
                    id="pw-confirm"
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                  />
                </div>
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                <Checkbox
                  checked={revokeOthersOnPw}
                  onCheckedChange={(c) => setRevokeOthersOnPw(c === true)}
                />
                <span>修改密码后自动下线其他设备的登录会话</span>
              </label>
              <Button type="submit" size="sm" disabled={savingPassword}>
                {savingPassword && <Loader2 className="size-3.5 animate-spin" />}
                更新登录密码
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* Active Sessions */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Laptop className="size-4" />
              活跃登录会话 ({sessions.length})
            </CardTitle>
            <CardDescription>查看当前有效的管理员浏览器会话，可随时强制撤销</CardDescription>
          </div>
          <Button
            variant="outline"
            size="sm"
            disabled={sessions.length <= 1}
            onClick={() => void handleRevokeOthers()}
          >
            <LogOut className="size-3.5" />
            下线其他全部会话
          </Button>
        </CardHeader>
        <CardContent>
          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>状态</TableHead>
                  <TableHead>来源 IP</TableHead>
                  <TableHead>客户端信息</TableHead>
                  <TableHead>最近活跃</TableHead>
                  <TableHead>到期时间</TableHead>
                  <TableHead className="text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sessions.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell>
                      {s.isCurrent ? (
                        <Badge variant="success">当前会话</Badge>
                      ) : (
                        <Badge variant="secondary">其他终端</Badge>
                      )}
                    </TableCell>
                    <TableCell className="font-mono text-xs">{s.ipAddress || "—"}</TableCell>
                    <TableCell className="max-w-xs truncate text-xs text-muted-foreground">
                      {s.userAgent || "未知客户端"}
                    </TableCell>
                    <TableCell className="text-xs tabular-nums">
                      {formatDateTime(s.lastActiveAt)}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground tabular-nums">
                      {formatDateTime(s.expiresAt)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-destructive hover:text-destructive"
                        onClick={() => void handleRevokeSession(s)}
                      >
                        {s.isCurrent ? "退出" : "下线"}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Audit Logs */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">安全审计日志</CardTitle>
          <CardDescription>记录近期管理员登录、密码变更及 QQ Bot 配置修改轨迹</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>时间</TableHead>
                  <TableHead>操作者</TableHead>
                  <TableHead>动作</TableHead>
                  <TableHead>结果</TableHead>
                  <TableHead>详情</TableHead>
                  <TableHead>来源 IP</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {audits.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell className="text-xs text-muted-foreground tabular-nums">
                      {formatDateTime(a.created_at)}
                    </TableCell>
                    <TableCell className="font-mono text-xs">{a.username}</TableCell>
                    <TableCell className="font-mono text-xs">{a.action}</TableCell>
                    <TableCell>
                      <Badge variant={a.status === "success" ? "success" : "destructive"}>
                        {a.status === "success" ? "成功" : "失败"}
                      </Badge>
                    </TableCell>
                    <TableCell className="max-w-md truncate text-xs text-muted-foreground">
                      {a.detail || "—"}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {a.ip_address || "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
