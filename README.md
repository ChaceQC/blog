# 个人博客系统

一个面向公网自托管场景设计的现代个人博客与轻量 CMS，基于 **FastAPI + React + TypeScript + MySQL 8 + Redis** 构建。

> **在线预览**：[https://blog.chacewebsite.cn/](https://blog.chacewebsite.cn/)

---

## 核心特性

### 内容与阅读体验
- **文章写作与发布**：支持 Markdown、LaTeX 数学公式（KaTeX 渲染）、隔离沙箱交互代码组件（HTML/CSS/JS + 外部 CDN，支持文章私有组件与跨文章共享组件库，正文统一 `::embed[标识]` 引用）与整篇原生 HTML/CSS/JS 模式，以及草稿箱、定时发布、封面图、摘要、分类与标签归档、自定义 SEO 信息。
- **独立页面**：支持自由创建“关于”“项目”等独立展示页面。
- **互动能力**：支持匿名浏览统计、匿名点赞与二级楼层匿名评论（默认先审后发，支持本地找回待审状态与作者自删）。
- **订阅与 SEO**：开箱提供 `/rss.xml`、`/sitemap.xml`、`/robots.txt`、canonical 与 Open Graph 元信息，以及稳定的分类/标签 URL。
- **纸墨风格前台**：低对比留白设计、本地自托管字体、底部浮动导航，适配桌面与移动端阅读。

### 站点工具与后台管理
- **文件管理**：支持公开/私有图片与 PDF 上传、文件头与 MIME 校验、文章稳定图片引用、短时签名下载、引用追踪与软删除清理。
- **友链管理**：支持友链分组、公开申请入口、后台审核、头像本地缓存以及定时可用性检查。
- **小网站导航**：按分组收藏和展示个人项目、常用工具或自建服务，支持自定义图标、标签、打开方式与点击统计。
- **站点设置与日志审计**：可维护站点标题、简介、头像、首页碎念和社交链接；后台提供操作审计、访问日志、登录日志和安全事件查询。

### 公网安全设计
- **最小公网暴露**：生产环境仅由 Nginx 暴露 `80/443`，后端、MySQL、Redis 与上传目录均位于内网隔离环境。
- **强认证与会话隔离**：Argon2id 密码哈希、HttpOnly Cookie 会话、CSRF 防护、权限细分，并内置基于 ECDH 与动态一次性 salt 的应用层加密传输。
- **防刷与风控**：基于 Redis 的可配置限流、防重放与敏感信息脱敏日志；可选接入外部遥测服务（默认关闭）。

---

## 技术栈

| 层级 | 技术选型 |
| --- | --- |
| 前端 | React 19、TypeScript、Vite、TanStack Query、React Router、KaTeX |
| 后端 | Python 3.12、FastAPI、SQLAlchemy 2、Alembic、uv |
| 数据与缓存 | MySQL 8、Redis 7（本地开发可回落内存模式） |
| 生产部署 | Docker Compose、Nginx、HTTPS 证书（Let's Encrypt 或自有证书） |

---

## 快速开始（Docker 生产部署）

以下流程适用于 Linux（推荐 Debian / Ubuntu），假设项目部署在 `/home/project/blog`。

### 1. 环境准备

安装 Git 与 Docker（含 Compose 插件）：

```bash
sudo apt update
sudo apt install -y ca-certificates curl gnupg git openssl
# 安装 Docker Engine 与 docker-compose-plugin，完成后确认：
docker --version
docker compose version
```

### 2. 获取代码与准备目录

```bash
git clone https://github.com/ChaceQC/blog.git /home/project/blog
cd /home/project/blog
sudo mkdir -p /data/blog/uploads /data/blog/backups/mysql /data/blog/backups/uploads
```

### 3. 配置环境变量

复制模板并按实际域名和密码修改：

```bash
cp deploy/env/backend.env.example deploy/env/backend.env
cp deploy/env/mysql.env.example deploy/env/mysql.env
cp deploy/env/nginx.env.example deploy/env/nginx.env
```

使用 `openssl rand -hex 32` 生成强随机密钥，重点修改以下配置：

- **`deploy/env/mysql.env`**：设置 `MYSQL_PASSWORD` 和 `MYSQL_ROOT_PASSWORD`。
- **`deploy/env/backend.env`**：
  - `BLOG_SECRET_KEY`：32 位以上强随机密钥。
  - `BLOG_PUBLIC_BASE_URL`、`BLOG_ALLOWED_HOSTS`、`BLOG_CORS_ORIGINS`：替换为你的公网 HTTPS 域名。
  - `BLOG_DATABASE_URL`：使用 `mysql+aiomysql://`，密码与 `mysql.env` 中的 `MYSQL_PASSWORD` 保持一致。
  - `BLOG_TRUSTED_PROXY_HOSTS`：填写反向代理所在网段或 IP（Docker 内置网络通常为 `["172.16.0.0/12"]`），用于准确记录访客 IP 与限流。
- **`deploy/env/nginx.env`**：设置 `BLOG_DOMAIN` 及容器内 SSL 证书路径 `BLOG_SSL_CERTIFICATE`、`BLOG_SSL_CERTIFICATE_KEY`。

> 如使用宿主机已有 SSL 证书（如 `/etc/nginx/ssl`），可创建本地覆盖文件 `deploy/docker-compose.local.yml`（已被 `.gitignore` 忽略）挂载证书目录：
>
> ```yaml
> services:
>   nginx:
>     volumes:
>       - /etc/nginx/ssl:/etc/nginx/ssl:ro
> ```
>
> 若使用宿主机自带 Nginx，可跳过 Compose 的 `nginx` 服务，仅启动 `backend mysql redis`，详细配置见 [`deploy/README.md`](deploy/README.md)。

### 4. 启动服务与初始化

```bash
# 如创建了 docker-compose.local.yml，请在命令中追加 -f deploy/docker-compose.local.yml
docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.prod.yml up -d --build
```

修正上传目录权限（避免容器内非 root 用户无法写入）：

```bash
APP_UID=$(docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.prod.yml exec -T backend id -u)
APP_GID=$(docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.prod.yml exec -T backend id -g)
sudo chown -R "${APP_UID}:${APP_GID}" /data/blog/uploads
```

执行数据库迁移并创建首个管理员账号（密码将交互式输入）：

```bash
docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.prod.yml exec -T backend uv run alembic upgrade head
docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.prod.yml exec backend uv run python -m app.cli create-admin \
  --username admin \
  --email admin@example.com \
  --display-name 管理员
```

### 5. 验证访问

部署完成后，访问你的站点并检查核心入口：

- 前台首页：`https://你的域名/`
- 后台管理：`https://你的域名/admin/login`
- 健康检查：`curl -fsS https://你的域名/api/public/status`
- 订阅与 SEO：`/rss.xml`、`/sitemap.xml`、`/robots.txt`

---

## 日常运维与升级

### 更新版本

```bash
cd /home/project/blog
git pull --ff-only
docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.prod.yml up -d --build
docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.prod.yml exec -T backend uv run alembic upgrade head
```

也可使用内置脚本自动完成“备份 MySQL → 构建后端镜像 → 执行迁移”：

```bash
bash deploy/scripts/upgrade_backend_db.sh
```

### 备份与恢复

脚本位于 `deploy/scripts/`，建议配合外部存储定期备份数据库、上传目录及 `.env` 配置文件：

```bash
# 备份
bash deploy/scripts/backup_mysql.sh
bash deploy/scripts/backup_uploads.sh

# 恢复
bash deploy/scripts/restore_mysql.sh /data/blog/backups/mysql/blog-YYYYMMDDTHHMMSSZ.sql.gz
CONFIRM_RESTORE_UPLOADS=yes bash deploy/scripts/restore_uploads.sh /data/blog/backups/uploads/uploads-YYYYMMDDTHHMMSSZ.tar.gz
```

### 维护任务（CLI / systemd）

系统内置后台维护命令，可手动执行或通过 `deploy/systemd/` 中的定时任务自动调度：

| 命令 | 用途 |
| --- | --- |
| `cleanup-encryption-sessions` | 清理过期的加密会话 |
| `cleanup-deleted-files` | 物理清理超过保留期且无引用的软删除文件 |
| `cleanup-orphan-files` | 扫描本地孤儿文件（默认演练模式，追加 `--delete` 后真实删除） |
| `check-friend-links` | 检查已通过友链的 HTTP 可访问状态 |
| `cleanup-logs` | 按保留天数清理访问、审计、登录与安全事件日志 |

示例：

```bash
docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.prod.yml exec -T backend uv run python -m app.cli cleanup-logs
```

---

## 本地开发

本地开发环境默认使用非冲突端口：前端 `15173`、前端预览 `14173`、后端 `18080`。

### 前置依赖

- Python 3.12+ 与 [uv](https://docs.astral.sh/uv/)
- Node.js 20+ 与 npm
- MySQL 8（Redis 本地开发可选，默认使用内存模式）

### 启动后端

```bash
cd backend
uv sync
cp .env.example .env   # 按本机 MySQL 配置修改 BLOG_DATABASE_URL
uv run alembic upgrade head
uv run python -m app.cli create-admin --username admin --email admin@example.com --display-name 管理员
uv run python main.py
```

### 启动前端

```bash
cd frontend
npm install
npm run dev
```

启动后访问 `http://127.0.0.1:15173`，前端开发服务器会自动将 `/api` 代理至本地后端。

### 运行测试与检查

```bash
# 后端
cd backend
uv run ruff check .
uv run pytest

# 前端
cd frontend
npm test
npm run lint
npm run build
```

---

## 项目结构

```text
├── backend/         FastAPI 后端（API、服务、仓储、模型、Alembic 迁移与 CLI）
├── frontend/        React + TypeScript 前端（前台阅读页与后台管理工作台）
├── deploy/          Docker Compose、Nginx 模板、环境变量示例、备份脚本与 systemd timer
├── docs/            匿名评论、遥测上报等专题设计文档
└── VERSION          当前版本号
```

## 更多文档

- 部署细节与宿主机 Nginx 方案：[`deploy/README.md`](deploy/README.md)
- 后端接口、认证与维护任务说明：[`backend/README.md`](backend/README.md)
- 前端目录结构与 UI 约定：[`frontend/README.md`](frontend/README.md)
- 专题设计文档：[`docs/anonymous-comments-design.md`](docs/anonymous-comments-design.md)、[`docs/telemetry-reporting-design.md`](docs/telemetry-reporting-design.md)
