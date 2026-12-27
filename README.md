# NewAPIBot

**NewAPIBot** 是一个严格面向管理员的机器人管理后台，基于 **React + TypeScript + shadcn/ui** 与 **Node.js + Express + SQLite** 构建，原生完整实现 **QQ 开放平台机器人 API v2**（[官方文档](https://bot.q.qq.com/wiki/develop/api-v2/)）接入与运维管理。

## 核心能力

### 1. 仅限管理员登录的安全后台
- **关闭公开注册**：无任何公开注册与普通用户角色；首次启动通过一次性 `/setup` 向导创建唯一超级管理员，初始化完成后接口永久锁定（返回 `403`）。也支持通过环境变量 `ADMIN_USERNAME` / `ADMIN_PASSWORD` 自动预置。
- **强密码与防爆破**：使用 Node.js 原生 `crypto.scrypt` 加随机盐哈希与 `timingSafeEqual` 校验，内置登录失败滑动窗口限频与自动锁定机制。
- **服务端会话控制**：基于 SQLite 的 `HttpOnly` + `SameSite=Lax` 会话 Cookie，支持在「管理员与安全」页面查看活跃终端、单点/全量强制下线、密码轮换与操作审计日志。

### 2. QQ 开放平台 Bot API v2 完整接入
- **多 Bot 配置管理**：支持同时接入多个正式环境（`https://api.bot.qq.com`）与沙箱环境（`https://sandbox.api.sgroup.qq.com`）QQ 机器人。
- **AppSecret 静态加密**：`AppSecret`（ClientSecret）及缓存的 `access_token` 使用 **AES-256-GCM** 加密存储，管理接口仅返回脱敏掩码。
- **OAuth2 AccessToken 自动管理**：调用 `POST https://api.bot.qq.com/app/getAppAccessToken`，兼容 QQ v2 的 HTTP 200 业务 `code` 错误识别，自动缓存并在 7200 秒到期前提前续期，调用 OpenAPI 统一携带 `Authorization: QQBot {ACCESS_TOKEN}`。
- **Webhook HTTP 回调模式（官方推荐）**：
  - 自动生成专属回调地址 `/api/qq/webhook/:botId` 与基于 `X-Bot-Appid` 路由的通用地址 `/api/qq/webhook`，并校验 QQ 允许端口（`80 / 443 / 8080 / 8443`）。
  - 基于 `AppSecret` 按官方规范派生 32 字节 Ed25519 密钥对，自动响应 `OpCode 13` 回调地址验证（`plain_token` + `signature`）。
  - 对所有事件推送严格验证 `X-Signature-Ed25519` + `X-Signature-Timestamp` 签名，校验通过后返回 `OpCode 12` HTTP Callback ACK，非法请求拦截记录。
- **WebSocket Gateway 长连接模式**：支持 `/gateway/bot` 获取接入点与分片建议，内置 `OpCode 10 Hello`、`OpCode 2 Identify`、心跳保活与延迟监测、`OpCode 6 Resume` 断线恢复，以及可视化 Intents 位掩码勾选器。
- **内置诊断与自检工具**：一键执行 API v2 三步连通测试（AccessToken → `GET /users/@me` → `GET /gateway/bot`，展示 `err_code` 与 `X-Tps-trace-ID`），并支持在后台直接模拟 `OpCode 13` 回调验证与 `OpCode 0` 签名事件推送。

### 3. NewAPI 渠道监控与 QQ 图片推送
- **渠道监控页面直连解析**：直接填入任意 New API 的公开渠道监控页面地址（如 `https://esa.ezaigc.cn/channel-monitoring`），系统自动解析对应的 `/api/channel-monitoring/status` 与站点元数据，支持在新建表单内实时探测与效果预览。
- **高分屏渠道监控卡片图渲染**：内置轻量级 SVG→PNG 引擎（`@resvg/resvg-js`），无需启动 Chromium，精准复刻新版 New API（`v1.0.0-rc.50+`）渠道卡片（厂商圆角图标、状态标签、大号成功率、首字延迟、缓存率、48 格按时间戳对齐的等高可用性趋势条及顶部 4 项总览 KPI），支持浅色 / 暗黑双主题、2/3/4 列布局及「仅渲染异常渠道」模式。
- **QQ 富媒体图片推送**：完整实现 QQ Bot API v2 群聊 / 单聊两步富媒体直传（`POST /v2/groups|users/{openid}/files` + `msg_type: 7`）以及频道子频道 `multipart/form-data` `file_image` 上传，同时提供临时签名 URL 兜底机制与从 Bot 事件日志自动发现推送目标。
- **定时发送 + 关键词触发**：支持固定分钟间隔与标准 5 段 Cron 表达式（支持 `Asia/Shanghai` 等 IANA 时区及「仅异常时推送」开关）；支持在群聊 @、单聊及频道中配置多关键词（包含/精确/前缀匹配）与防刷屏冷却，即发即回最新监控图。

### 4. 现代化 shadcn/ui 管理界面
- 基于 Tailwind CSS v4 + Radix UI + shadcn/ui（New York 风格），支持浅色 / 深色主题切换与移动端响应式侧边栏。

## 快速开始

### 环境要求
- **Node.js >= 22.13**（直接复用 Node 22 内置 `node:sqlite` 与 `node:crypto` Ed25519，无需 C++ 编译环境）

### 本地开发

```bash
cp .env.example .env
npm install
npm run dev
```

- 前端开发服务器：`http://localhost:5173`（自动代理 `/api` 至后端）
- 后端 API 服务：`http://localhost:3000`

### 生产构建与启动

```bash
npm run build
npm start
```

生产模式下，后端单进程监听 `PORT`（默认 `3000`），同时提供管理后台静态页面、管理 API 与 QQ Webhook 回调入口。

### 运行自动化测试

```bash
npm run typecheck
npm test
```

测试套件覆盖：
- QQ 官方文档 API v2 Ed25519 签名与 OpCode 13 回调验证标准测试向量
- 仅管理员初始化锁定、未登录 `401` 拦截、密码修改、会话撤销与防爆破限频
- Bot 凭证 AES-256-GCM 加密、Webhook 回调验签与拒绝非法签名、AccessToken 与 OpenAPI 连通诊断

## Docker 部署与 GitHub Actions 自动构建

项目已配置 [`.github/workflows/docker.yml`](.github/workflows/docker.yml) 自动构建流水线，支持 `linux/amd64` 与 `linux/arm64` 多架构镜像：

- **每次 PR 合并时自动触发（`pull_request: [closed]` 且 `merged == true`）**：
  - 自动跳过未合并直接关闭的 PR，仅在 PR 成功合并后触发，并检出目标分支的精确合并提交（`merge_commit_sha`）；
  - 并行执行 TypeScript 类型检查（`npm run typecheck`）、单元测试（`npm test`）与 Docker 镜像构建（启用 GitHub Actions Buildx 缓存）；
  - 启动真实容器执行冒烟测试（验证 `/api/health`、`GET /` SPA 静态页面与容器 `HEALTHCHECK`）；
  - 校验通过后自动推送 `linux/amd64,linux/arm64` 多架构镜像至 GHCR（`ghcr.io/icaruszezen/newapibot`）：合并到默认分支 `main` 时推送 `main`、`latest`、`sha-<commit>` 标签，合并到其他目标分支时推送 `<目标分支>` 与 `sha-<commit>` 标签（不覆盖 `latest`）；
  - 按目标分支排队执行并发控制（`cancel-in-progress: false`），避免连续合并 PR 时镜像标签互相抢占。
- **推送 `v*.*.*` 版本标签**：自动构建并推送多架构 SemVer 标签镜像（`<major>.<minor>.<patch>`、`<major>.<minor>`、`sha-<commit>`）。
- **手动触发**：支持在 GitHub Actions 页面通过 `workflow_dispatch` 手动触发构建与可选推送。

### 使用预构建镜像运行

```bash
docker pull ghcr.io/icaruszezen/newapibot:latest
docker run -d \
  --name newapibot \
  --restart unless-stopped \
  -p 8080:3000 \
  -v newapibot_data:/app/data \
  ghcr.io/icaruszezen/newapibot:latest
```

或使用 Docker Compose 本地构建运行：

```bash
docker compose up -d --build
```

## QQ 开放平台接入步骤

1. 访问 [QQ 开放平台](https://q.qq.com/) 创建机器人，在「开发管理 → 开发设置」获取 `AppID` 与 `AppSecret`。
2. 登录 NewAPIBot 管理后台，进入 **「平台设置」** 配置公网 HTTPS 回调域名（端口须为 `80 / 443 / 8080 / 8443`）。
3. 进入 **「QQ Bot 接入」** 点击 **「接入新 QQ Bot」**，填入 `AppID`、`AppSecret`、运行环境与事件订阅模式。
4. 进入该机器人详情页：
   - 点击 **「测试 API v2 连通性」** 验证凭据与 `X-Tps-trace-ID`；
   - 复制专属 Webhook 回调地址填入 QQ 开放平台回调配置；
   - 可随时点击 **「Webhook 验签自检」** 或查看 **「事件回调日志」** 排查报文详情。
