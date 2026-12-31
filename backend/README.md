# 后端指南（FastAPI）

本目录是个人博客系统的后端工程，基于 **Python 3.12 + FastAPI + SQLAlchemy 2 + Alembic + MySQL 8 + Redis**，使用 `uv` 管理依赖。

项目总览与完整 Docker 部署见根目录 [`README.md`](../README.md)。

---

## 快速启动

### 前置条件

- Python 3.12+ 与 [uv](https://docs.astral.sh/uv/)
- MySQL 8（需提前创建空库，例如 `blog`）
- Redis 7（本地开发可选，默认使用内存模式；生产环境必须启用）

### 安装与运行

```bash
cd backend
uv sync
cp .env.example .env
```

修改 `.env` 中的 `BLOG_DATABASE_URL` 指向本地 MySQL 后，执行数据库迁移、创建首个管理员并启动服务：

```bash
uv run alembic upgrade head
uv run python -m app.cli create-admin \
  --username admin \
  --email admin@example.com \
  --display-name 管理员
uv run python main.py
```

默认监听 `http://127.0.0.1:18080`。开发环境默认开启接口文档（`BLOG_DOCS_ENABLED=true`），可访问 `http://127.0.0.1:18080/docs`。

> 请在 `backend/` 目录下使用 `uv run python main.py` 启动，不要直接使用系统全局 Python。

---

## 目录结构

```text
backend/
├── app/
│   ├── api/
│   │   ├── public/         公开接口（文章、页面、分类/标签、评论、文件、友链、导航、RSS/Sitemap）
│   │   └── admin/          后台管理接口（认证、内容、评论审核、文件、友链、导航、设置、日志）
│   ├── services/           业务用例与领域规则
│   ├── repositories/       数据库访问层
│   ├── models/             SQLAlchemy 数据模型
│   ├── schemas/            Pydantic 请求与响应模型
│   ├── core/               配置、数据库、安全、限流、日志与存储基础设施
│   ├── tasks/              后台维护与清理任务
│   └── cli.py              命令行管理入口
├── migrations/             Alembic 数据库迁移脚本
├── scripts/                联调与端到端校验脚本
├── tests/                  自动化测试
├── main.py                 本地开发入口
└── .env.example            本地环境变量模板
```

---

## 核心配置说明

完整变量清单见 `.env.example`（本地）和 `../deploy/env/backend.env.example`（生产），常用配置如下：

| 配置项 | 说明 |
| --- | --- |
| `BLOG_DATABASE_URL` | MySQL 异步连接串，使用 `mysql+aiomysql://...` |
| `BLOG_SECRET_KEY` | 应用密钥，生产环境必须使用 32 位以上强随机值 |
| `BLOG_PUBLIC_BASE_URL` | 对外访问根地址，用于生成 RSS、sitemap、robots.txt 和签名链接 |
| `BLOG_ALLOWED_HOSTS` / `BLOG_CORS_ORIGINS` | 允许的 Host 与 CORS 来源白名单 |
| `BLOG_RATE_LIMIT_BACKEND` / `BLOG_REDIS_URL` | 限流、日志去重与动态 salt 后端；本地可用 `memory`，生产须设为 `redis` |
| `BLOG_TRUSTED_PROXY_HOSTS` | 可信反向代理 IP/CIDR 列表，用于解析真实访客 IP |
| `BLOG_UPLOAD_ROOT` / `BLOG_UPLOAD_MAX_SIZE_BYTES` | 本地上传根目录与单文件体积上限（默认 20 MB，需与 Nginx 对齐） |
| `BLOG_COMMENT_AUTO_PUBLISH` | 匿名评论是否自动发布（默认 `false`，先审后发） |
| `BLOG_TELEMETRY_ENABLED` / `_ENDPOINT` / `_API_KEY` | 可选服务端遥测上报开关与凭据（默认关闭） |

---

## 认证、安全与内容机制

- **后台认证**：使用 Argon2id 校验密码、HttpOnly Cookie 保存短期 Access Token 与轮换 Refresh Token，写操作校验 `X-CSRF-Token` 与细粒度权限。
- **应用层加密**：后台管理与公开内容接口采用 ECDH 会话协商（`X-Encryption-Session` + 会话隔离 `esid` Cookie + WebSocket 一次性动态 salt），后台登录使用独立的加密信封。
- **Markdown、代码沙箱与文件访问**：正文经 `markdown-it-py` 渲染（保留 LaTeX 与 `::embed[key]` 占位节点）并由 `bleach` 净化 HTML；文章额外支持本文私有 `embeds`、跨文章共享组件库（`code_components`，正文未定义同名私有组件时自动解析合并，修改后全站同步）与 `content_mode="html"` 整篇原生模式，原始代码仅在前端无同源隔离沙箱中运行，不写入 `content_html`；上传文件校验扩展名、MIME、文件头与图片尺寸上限；上传目录不对外静态暴露，文章图片（含代码组件与原生文档中的站内图片引用）、缩略图、公开/私有下载及远程头像缓存均走后端签名接口。
- **匿名互动与防刷**：文章浏览去重、匿名点赞防刷、二级楼层匿名评论与评论审核均接入可配置限流与风控规则，详见 [`../docs/anonymous-comments-design.md`](../docs/anonymous-comments-design.md)。
- **订阅与 SEO**：根路径直接提供 `/rss.xml`、`/sitemap.xml`、`/robots.txt`，支持 ETag 与短时缓存，供订阅器与搜索引擎抓取。

---

## CLI 运维命令

所有维护任务通过 `uv run python -m app.cli` 执行（不开放公开 HTTP 触发入口）：

| 命令 | 说明 |
| --- | --- |
| `create-admin` | 创建初始后台管理员（省略 `--password` 时交互输入） |
| `cleanup-encryption-sessions` | 清理已过期的应用层加密会话 |
| `cleanup-deleted-files` | 物理清理超期且无引用的软删除文件（默认 `--older-than-days 7 --limit 100`） |
| `cleanup-orphan-files` | 扫描上传目录孤儿文件；默认演练模式，确认后再加 `--delete` |
| `check-friend-links` | 检查已通过友链的 HTTP 状态（拒绝内网/保留地址，不改动人工审核结果） |
| `cleanup-logs` | 按保留天数清理历史日志（默认访问日志 30 天，审计/登录/安全事件 180 天，传 `0` 跳过） |
| `record-deployment-finished` | 在启用遥测时上报部署完成事件 |

查看全部参数帮助：

```bash
uv run python -m app.cli --help
```

---

## 测试与检查

```bash
cd backend
uv run ruff check .
uv run pytest
```

- **Redis 集成测试**（默认跳过）：设置 `BLOG_TEST_REDIS_URL=redis://127.0.0.1:6379/15` 后运行 `uv run pytest tests/test_rate_limit_redis_integration.py`。
- **迁移 SQL 预演**：`uv run alembic upgrade head --sql`。
- **端到端验证脚本**（需同时启动本地前后端）：
  - `scripts/verify_runtime_publish_flow.py`：完整内容发布、文件、友链、导航与 SEO 闭环验证。
  - `scripts/verify_public_page_pagination.py`：公开列表分页与移动端布局回归检查。
