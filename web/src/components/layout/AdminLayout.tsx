import * as React from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Activity,
  Bot,
  ExternalLink,
  HeartPulse,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Settings,
  ShieldCheck,
  Sun,
  Terminal,
} from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useAuth } from "@/contexts/AuthContext";
import { useTheme } from "@/components/layout/ThemeProvider";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { to: "/", label: "概览控制台", icon: LayoutDashboard, exact: true },
  { to: "/bots", label: "QQ Bot 接入", icon: Bot, exact: false },
  { to: "/channel-monitors", label: "NewAPI 渠道监控", icon: HeartPulse, exact: false },
  { to: "/events", label: "事件回调日志", icon: Activity, exact: false },
  { to: "/security", label: "管理员与安全", icon: ShieldCheck, exact: false },
  { to: "/settings", label: "平台设置", icon: Settings, exact: false },
];

function getPageTitle(pathname: string): string {
  if (pathname === "/") return "概览控制台";
  if (pathname.startsWith("/bots/")) return "QQ Bot 详情与诊断";
  if (pathname.startsWith("/bots")) return "QQ 开放平台 Bot 管理";
  if (pathname.startsWith("/channel-monitors/")) return "渠道监控详情与图片预览";
  if (pathname.startsWith("/channel-monitors")) return "NewAPI 渠道监控";
  if (pathname.startsWith("/events")) return "Webhook / WebSocket 事件日志";
  if (pathname.startsWith("/security")) return "管理员账号与安全中心";
  if (pathname.startsWith("/settings")) return "平台全局设置";
  return "NewAPIBot 管理后台";
}

export function AdminLayout() {
  const { admin, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);

  const handleLogout = async () => {
    await logout();
    toast.success("已安全退出管理员登录");
    navigate("/login", { replace: true });
  };

  const isNavActive = (to: string, exact: boolean) =>
    exact ? location.pathname === to : location.pathname.startsWith(to);

  const renderNavLinks = (onNavigate?: () => void) => (
    <nav className="flex flex-col gap-1 px-3 py-3" aria-label="主导航">
      <div className="px-2.5 pb-1.5 text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
        核心管理
      </div>
      {NAV_ITEMS.slice(0, 4).map((item) => {
        const Icon = item.icon;
        const active = isNavActive(item.to, item.exact);
        return (
          <Link
            key={item.to}
            to={item.to}
            onClick={onNavigate}
            className={cn(
              "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors",
              active
                ? "bg-sidebar-accent text-sidebar-accent-foreground shadow-2xs"
                : "text-muted-foreground hover:bg-sidebar-accent/70 hover:text-sidebar-foreground",
            )}
          >
            <Icon className="size-4 shrink-0" />
            <span>{item.label}</span>
          </Link>
        );
      })}

      <Separator className="my-2.5" />

      <div className="px-2.5 pb-1.5 text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
        系统与安全
      </div>
      {NAV_ITEMS.slice(4).map((item) => {
        const Icon = item.icon;
        const active = isNavActive(item.to, item.exact);
        return (
          <Link
            key={item.to}
            to={item.to}
            onClick={onNavigate}
            className={cn(
              "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors",
              active
                ? "bg-sidebar-accent text-sidebar-accent-foreground shadow-2xs"
                : "text-muted-foreground hover:bg-sidebar-accent/70 hover:text-sidebar-foreground",
            )}
          >
            <Icon className="size-4 shrink-0" />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );

  const initials = (admin?.displayName || admin?.username || "AD").slice(0, 2).toUpperCase();

  return (
    <div className="flex min-h-screen w-full bg-background">
      {/* Desktop Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-sidebar-border bg-sidebar lg:flex">
        <div className="flex h-14 items-center gap-2.5 border-b border-sidebar-border px-4">
          <div className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs">
            <Terminal className="size-4" />
          </div>
          <div className="flex flex-col">
            <span className="text-sm font-semibold tracking-tight leading-none">NewAPIBot</span>
            <span className="mt-1 text-[11px] text-muted-foreground leading-none">
              Admin Console
            </span>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">{renderNavLinks()}</div>

        <div className="border-t border-sidebar-border p-3">
          <div className="rounded-lg border bg-background/80 p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium">QQ Bot API v2</span>
              <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                Ed25519
              </Badge>
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground leading-relaxed">
              支持 OAuth2 AccessToken 自动续期、Webhook 回调验签与 WebSocket 网关。
            </p>
            <a
              href="https://bot.q.qq.com/wiki/develop/api-v2/"
              target="_blank"
              rel="noreferrer"
              className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-foreground hover:underline"
            >
              官方 API v2 文档
              <ExternalLink className="size-3" />
            </a>
          </div>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
        <SheetContent side="left" className="p-0">
          <SheetHeader className="border-b px-4 py-4">
            <SheetTitle className="flex items-center gap-2 text-sm">
              <Terminal className="size-4" />
              NewAPIBot 管理后台
            </SheetTitle>
          </SheetHeader>
          {renderNavLinks(() => setMobileMenuOpen(false))}
        </SheetContent>
      </Sheet>

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b bg-background/95 px-4 backdrop-blur-xs sm:px-6">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="打开菜单"
            >
              <Menu className="size-4" />
            </Button>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-semibold tracking-tight sm:text-base">
                {getPageTitle(location.pathname)}
              </h1>
              <Badge variant="secondary" className="hidden sm:inline-flex text-[11px]">
                仅管理员可见
              </Badge>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              onClick={toggleTheme}
              aria-label="切换明暗主题"
              title={theme === "dark" ? "切换浅色模式" : "切换深色模式"}
            >
              {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="h-9 gap-2 px-2.5">
                  <Avatar className="size-6">
                    <AvatarFallback className="text-[11px] bg-primary text-primary-foreground">
                      {initials}
                    </AvatarFallback>
                  </Avatar>
                  <span className="hidden max-w-28 truncate text-xs font-medium sm:inline">
                    {admin?.displayName || admin?.username}
                  </span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuLabel>
                  <div className="flex flex-col gap-0.5">
                    <span className="text-xs font-semibold text-foreground">
                      {admin?.displayName}
                    </span>
                    <span className="font-mono text-[11px] text-muted-foreground">
                      @{admin?.username} · 超级管理员
                    </span>
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => navigate("/security")}>
                  <ShieldCheck />
                  账号与安全设置
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate("/settings")}>
                  <Settings />
                  平台全局配置
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onClick={handleLogout}>
                  <LogOut />
                  退出登录
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto w-full max-w-6xl">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
