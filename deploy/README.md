# 生产部署与运维指南

本目录提供个人博客系统在 Linux（推荐 Debian / Ubuntu）下的生产部署配置、Nginx 站点模板、维护脚本和 systemd 定时任务示例。

完整首次部署步骤见根目录 [`README.md`](../README.md)；本文件重点说明各部署组件的用法、自定义方式和日常运维操作。

---

## 目录结构

```text
deploy/
├── docker-compose.yml        核心服务编排（Nginx、FastAPI、MySQL 8.4、Redis 7.4、Certbot）
├── docker-compose.prod.yml   生产端口映射（80/443）与自动重启策略
├── env/                      环境变量模板（backend / mysql / nginx）
├── nginx/                    前端构建 + Nginx 生产镜像及站点模板
├── scripts/                  数据库备份/恢复/升级、上传目录备份/恢复、证书续期脚本
└── systemd/                  定期备份与后台清理的 systemd service/timer 示例
```

> **安全边界**：公网只暴露 `80/443`。MySQL、Redis 与后端应用仅运行在 Docker 内部网络，上传目录不向 Nginx 暴露静态路径。

---

## 环境变量配置

首次部署时先复制三份模板并填入真实值（真实 `.env` 已被 `.gitignore` 忽略，切勿提交）：

```bash
cp deploy/env/backend.env.example deploy/env/backend.env
cp deploy/env/mysql.env.example deploy/env/mysql.env
cp deploy/env/nginx.env.example deploy/env/nginx.env
```

- **`backend.env`**：应用密钥、数据库与 Redis 连接、公网域名（`BLOG_PUBLIC_BASE_URL` / `BLOG_ALLOWED_HOSTS` / `BLOG_CORS_ORIGINS`）、`BLOG_TRUSTED_PROXY_HOSTS`、限流参数、时区（默认 `Asia/Shanghai`）及可选遥测配置。
- **`mysql.env`**：MySQL 库名、业务账号密码与 root 密码。
- **`nginx.env`**：对外域名 `BLOG_DOMAIN`、容器内证书路径 `BLOG_SSL_CERTIFICATE` / `BLOG_SSL_CERTIFICATE_KEY` 与 `LETSENCRYPT_EMAIL`。

---

## 两种部署方式

### 方式 A：使用内置 Nginx 容器（推荐）

默认 Compose 挂载 `deploy/certs/letsencrypt` 到容器 `/etc/letsencrypt`。如果使用宿主机已有证书（例如 `/etc/nginx/ssl`），创建本地覆盖文件 `deploy/docker-compose.local.yml`（已被 `.gitignore` 忽略）：

```yaml
services:
  nginx:
    volumes:
      - /etc/nginx/ssl:/etc/nginx/ssl:ro
```

检查配置并启动：

```bash
docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.prod.yml -f deploy/docker-compose.local.yml config --quiet
docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.prod.yml -f deploy/docker-compose.local.yml up -d --build
```

### 方式 B：复用宿主机已有 Nginx

如果服务器已有宿主机 Nginx，可仅启动 `backend`、`mysql` 和 `redis`，并在 `deploy/docker-compose.local.yml` 中把后端映射到本地回环地址：

```yaml
services:
  backend:
    ports:
      - "127.0.0.1:18080:8000"
```

启动后端与数据服务：

```bash
docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.prod.yml -f deploy/docker-compose.local.yml up -d --build backend mysql redis
```

从镜像导出最新前端静态文件到宿主机目录（例如 `/var/www/blog`）：

```bash
docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.prod.yml build nginx
CID=$(docker create blog-nginx)
sudo rm -rf /var/www/blog/*
sudo docker cp "$CID":/usr/share/nginx/html/. /var/www/blog/
docker rm "$CID"
```

宿主机 Nginx 站点配置需参考 `deploy/nginx/templates/blog.conf.template`，确保满足以下要点：

1. 将 `/api/`、`/rss.xml`、`/sitemap.xml`、`/robots.txt` 反代到 `http://127.0.0.1:18080`，其余路径回落到 `/index.html`。
2. 为 `/api/(public|admin)/encryption/salts` 启用 WebSocket 升级头（`Upgrade` / `Connection`）。
3. 传递真实客户端头 `X-Real-IP`、`X-Forwarded-For`、`X-Forwarded-Proto`，并在 `backend.env` 的 `BLOG_TRUSTED_PROXY_HOSTS` 中包含后端看到的代理/Docker 网关网段（如 `["172.16.0.0/12"]`）。
4. 保持 `client_max_body_size 20m` 与后端 `BLOG_UPLOAD_MAX_SIZE_BYTES` 一致，开启 `gzip_static on`。
5. **不要**把上传文件目录映射为 Nginx 静态路径，所有文件与图片访问均由后端签名接口授权。
6. 为 `/embed-sandbox.html` 单独配置 `X-Frame-Options: SAMEORIGIN` 与沙箱专用 CSP（`frame-ancestors 'self'` 并放行沙箱内联脚本与 `https:` CDN），主站保持 `X-Frame-Options: DENY`、严格 CSP 并显式包含 `frame-src 'self'`。

---

## 运维脚本

脚本均位于 `deploy/scripts/`：

| 脚本 | 用途 |
| --- | --- |
| `upgrade_backend_db.sh` | 一键备份 MySQL、构建后端镜像并执行 Alembic 迁移（启用遥测时自动上报部署事件） |
| `backup_mysql.sh` | 导出并压缩 MySQL 数据库至 `/data/blog/backups/mysql` |
| `restore_mysql.sh` | 从 `.sql.gz` 备份恢复 MySQL 数据库 |
| `backup_uploads.sh` | 打包压缩上传目录 `/data/blog/uploads` 至 `/data/blog/backups/uploads` |
| `restore_uploads.sh` | 恢复上传目录（需显式传入 `CONFIRM_RESTORE_UPLOADS=yes`，不删除现有额外文件） |
| `renew_cert.sh` | Let's Encrypt 证书续期示例 |

常用示例：

```bash
# 带备份升级后端与数据库
bash deploy/scripts/upgrade_backend_db.sh

# 如已手动备份或已构建镜像，可跳过对应步骤
RUN_BACKUP=no BUILD_BACKEND=no bash deploy/scripts/upgrade_backend_db.sh

# 复用本地 Compose 覆盖文件
COMPOSE_EXTRA_FILES=deploy/docker-compose.local.yml bash deploy/scripts/upgrade_backend_db.sh

# 手动备份与恢复
bash deploy/scripts/backup_mysql.sh
bash deploy/scripts/backup_uploads.sh
bash deploy/scripts/restore_mysql.sh /data/blog/backups/mysql/blog-YYYYMMDDTHHMMSSZ.sql.gz
CONFIRM_RESTORE_UPLOADS=yes bash deploy/scripts/restore_uploads.sh /data/blog/backups/uploads/uploads-YYYYMMDDTHHMMSSZ.tar.gz
```

> 建议定期将数据库备份、上传文件备份、`.env` 配置和证书同步至服务器外部存储，并抽检恢复流程。

---

## systemd 定时任务

`deploy/systemd/` 提供了一套开箱即用的定时任务模板（默认项目路径为 `/opt/blog`，如部署在其他目录，请先替换各 `.service` 中的 `WorkingDirectory`）：

| Timer | 周期与作用 |
| --- | --- |
| `blog-backup-mysql.timer` | 每日备份 MySQL |
| `blog-backup-uploads.timer` | 每日备份上传目录 |
| `blog-cleanup-encryption-sessions.timer` | 每小时清理过期加密会话 |
| `blog-cleanup-deleted-files.timer` | 每日物理清理超期且无引用的软删除文件 |
| `blog-cleanup-logs.timer` | 每日清理超期访问/审计/登录/安全事件日志 |
| `blog-scan-orphan-files.timer` | 每周演练扫描本地孤儿文件（仅输出报告，不自动删除） |
| `blog-check-friend-links.timer` | 每日巡检已通过友链的 HTTP 状态 |

启用方式：

```bash
sudo cp deploy/systemd/*.service deploy/systemd/*.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now \
  blog-backup-mysql.timer \
  blog-backup-uploads.timer \
  blog-cleanup-encryption-sessions.timer \
  blog-cleanup-deleted-files.timer \
  blog-cleanup-logs.timer \
  blog-scan-orphan-files.timer \
  blog-check-friend-links.timer
systemctl list-timers 'blog-*'
```

孤儿文件清理需在确认扫描报告后再手动执行删除：

```bash
docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.prod.yml exec -T backend \
  uv run python -m app.cli cleanup-orphan-files --limit 1000 --delete
```
