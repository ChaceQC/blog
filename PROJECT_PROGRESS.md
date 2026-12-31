# 项目进度

## 2026-12-31（定时发布状态转正修复）

### 已完成

- 修复定时发布文章到期后后台列表和编辑态仍停留在「定时」状态的问题：
  - **后端自动转正**：在 `backend/app/services/content_post_helpers.py` 统一 UTC naive/aware 时间比较并新增 `is_scheduled_post_due` / `effective_post_status` / `normalize_published_at`；在 `ContentRepository` 新增单语句条件更新 `promote_due_scheduled_posts`（保留原 `published_at` 与 `updated_at`，无命中时不提交写事务）；在 `ContentService` 后台读取与写入口自动转正（公开高频读维持只读无锁），并在创建/更新已到期定时文章时直接存为 `published`。
  - **前端到点自动刷新**：新增 `frontend/src/features/content/scheduledRefresh.ts`，在 `useAdminPostEditor.ts` 与 `AdminDashboardPage.tsx` 针对最近到期定时文章注册自动刷新定时器（含 1 秒缓冲与 1 小时分段续约上限），到点自动刷新列表与仪表盘统计；选中文章自动转正时仅同步表单 `status` 为 `'published'`，不覆盖未保存编辑内容。
  - **自动化测试**：补充后端定时转正/时区比较单测 6 项，前端 `scheduledRefresh.test.ts` 与 `useAdminPostEditor.test.tsx` 11 项。

### 状态

- 已完成修复、全量测试与生产构建，提交推送 `dev` 并合并发布到 `main`。

### 阻塞与风险

- 若本地或线上后台在到点前已缓存页面，升级部署后到点 1 秒左右自动刷新生效；若文章定时时间早已过去，首次打开后台列表即会自动转正落库。

### 下一步

- 部署更新到线上并在 0 点验证定时文章前后台状态同步切换为「已发布」。

### 验证

- 后端 `uv run ruff check`：通过。
- 后端 `uv run pytest -q`：361 passed, 2 skipped。
- 前端 `npm run lint`：0 错误、0 警告。
- 前端 `npm test`：15 个测试文件、76 条用例全部通过。
- 前端 `npm run build`：`tsc -b && vite build && gzip-dist` 通过。

## 2026-12-31

### 已完成

- 为文章模块（`posts`）实现 HTML / CSS / JS 渲染能力与后台双模式写作体验（独立页面 `pages` 暂不动）：
  - **后端数据与接口**：新增 Alembic 迁移 `20261231_0016_post_code_embeds.py`（`posts` 新增 `content_mode`、`embeds_json`、`raw_doc_json`），新增 `backend/app/schemas/content_embeds.py` 与 `backend/app/services/content_embeds.py`，更新文章 CRUD、预览接口、公开详情接口、审计日志脱敏白名单、文章字数统计（`count_html_words`）及站内图片引用/签名链路。
  - **Markdown 占位符解析**：在 `backend/app/providers/markdown.py` 注册 `::embed[key]` 自定义块级规则（忽略代码块内文本），通过 `bleach` 白名单与 `_PostEmbedSlotAttributeFilter` 仅成对放行合法占位 `div`，普通正文清洗强度不降。
  - **隔离沙箱与 Nginx CSP**：新增无构建混淆的独立沙箱页 `frontend/public/embed-sandbox.html` 与容器组件 `frontend/src/components/CodeEmbedFrame.tsx`（强制无 `allow-same-origin` 权限、`postMessage` 握手渲染、主题变量注入、自动撑高、运行报错上报、站内相对图片路径补全与重置重建）；在 `deploy/nginx/templates/blog.conf.template` 中主站保留严格 CSP 并显式补充 `frame-src 'self'`，仅对 `/embed-sandbox.html` 单独放行 `X-Frame-Options: SAMEORIGIN` 与沙箱 CSP（含 `https:` 外链 CDN）。
  - **前台渲染**：升级 `frontend/src/components/MathHtml.tsx` 通过 React Portal 挂载 `.post-embed-slot` 组件；升级 `frontend/src/routes/public/PostDetailPage.tsx` 支持整篇原生 `html` 模式纯净无悬浮条展示及 Markdown 内嵌组件卡片/无边框展示。
  - **后台写作工作台**：新增共享类型 `frontend/src/features/content/embedTypes.ts`、可复用代码工作台 `CodeWorkbench.tsx`（HTML/CSS/JS/外部 CDN 标签页、ES Module 开关、常用 CDN 快捷预设、高度模式、主题继承开关、350ms 防抖实时预览与运行报错条）及代码组件库抽屉 `PostEmbedsDrawer.tsx`（新建/复制/删除、引用状态徽标、一键插入 `::embed[key]`、改名同步替换正文占位符）；接入 `AdminPostsPage.tsx`、`useAdminPostEditor.ts` 与 `postForm.ts` 双模式无损切换及完整预览弹窗。
  - **跨文章共享代码组件库（`code_components`）**：
    - 后端新增 Alembic 迁移 `20261231_0017_code_components.py`、`CodeComponent` 模型、`/api/admin/code-components` CRUD 加密接口（复用 `post:read` / `post:write`、CSRF 与脱敏审计日志）、软删除释放 `key` 与精确 `usage_count` 统计；`GET /api/public/posts/{slug}` 与 `POST /api/admin/posts/preview` 自动按正文 `::embed[key]` 补齐共享组件（本文私有同 `key` 优先，且不污染文章自身的 `embeds_json`）。
    - 前端侧边栏「内容」分组下新增独立「组件库」管理页（`/admin/components`，`AdminCodeComponentsPage.tsx`），支持搜索、分类筛选、引用数展示、删除前引用数量确认与实时沙箱编辑；文章编辑页 `PostEmbedsDrawer` 升级为「本文组件 / 共享组件库」双标签，支持本文组件一键「存入共享库」、共享组件「直接引用」或「复制到本文」；新增统一纸墨风下拉/组合选择组件 `PaperSelectField.tsx` 替换原生 `<datalist>` 与 `<select>`，并关闭代码编辑器与源码面板的等宽字体连字。
- 同步更新 `README.md`、`backend/README.md`、`frontend/README.md`、`deploy/README.md` 与 `PROJECT_PLAN.md`。

### 状态

- 已完成全部前后端实现、本地实操联调、样式收尾、文档同步与最终测试构建；已关闭临时演示服务并释放 `15173` / `18080` 端口，提交推送 `dev` 并合并到 `main`。

### 阻塞与风险

- 生产环境若复用宿主机 Nginx，需按 `deploy/nginx/templates/blog.conf.template` 同步补充 `/embed-sandbox.html` 的独立 CSP 与 `X-Frame-Options: SAMEORIGIN`。
- 本机 MySQL 服务当前未启动，线上或本地切回 MySQL 时需先执行 `uv run alembic upgrade head` 应用 `20261231_0016` 与 `20261231_0017` 迁移。

### 下一步

- 部署更新到生产环境时执行 `uv run alembic upgrade head` 并同步 Nginx 配置，抽检文章 Markdown 嵌入组件、整篇原生 HTML 模式与跨文章共享组件库的线上表现。

### 验证

- 后端 `uv run ruff check`：通过。
- 后端 `uv run pytest -q`：355 passed, 2 skipped（含 24 项 `test_frontend_contract.py` 契约测试全部通过）。
- 后端 Alembic 迁移：`uv run alembic heads` 单 head `20261231_0017 (head)`，MySQL DDL 预演与临时 SQLite `upgrade`/`downgrade` 通过。
- 前端 `npm run lint`：0 错误、0 警告。
- 前端 `npm test`：13 个测试文件、65 条用例全部通过。
- 前端 `npm run build`：`tsc -b && vite build && gzip-dist` 通过，`dist/embed-sandbox.html` 产物就绪。

## 2026-11-29

### 本轮计划

- 修复前后端匿名访客浏览器指纹容易因小版本升级、外接显示器/DPI 缩放、蓝牙耳机/声卡切换或浏览器反指纹 Canvas 噪点而漂移的问题。
- 将点赞主身份与易变环境特征解耦，并为既有 `post_likes` 的 `web-v1` 存量记录提供无缝查询兼容与写入迁移。

### 已完成

- 前端 `frontend/src/features/posts/visitorFingerprint.ts` 升级为 `web-v2`：
  - `browser_hash` 不再混入完整 `navigator.userAgent` 与多语言列表顺序，改为归一化浏览器族、系统族、主语言、时区、分桶 `hardwareConcurrency` 与触控布尔值。
  - `device_hash` 移除 `screen.width x screen.height` 与实时 `AudioContext.sampleRate`，改为双采样防噪点自检的几何 Canvas 探针（命中随机噪点自动降级为稳定标记 `canvas:randomized`）与去除驱动构建号的 WebGL 归一化标识。
  - `composite_hash` 仅由稳定环境信号生成；若浏览器已有本地 `visitor_id`，附带最多 2 条 `legacy_fingerprints`（`web-v1` 两种历史算法）供后端平滑迁移存量点赞。
  - 清理 `frontend/src/routes/public/PostDetailPage.tsx` 中原有的 `429` 旧算法 fallback 重试分支。
- 后端新增 `backend/app/services/visitor_fingerprint.py`，统一 `PostInteractionService` 与 `CommentIdentityService` 的指纹/风险特征归一化逻辑：
  - `web-v2` 下 `PostInteractionService` 的 `visitor_hash` 仅由 `visitor_id` HMAC 派生，避免环境变化导致点赞状态丢失；查询和更新 `post_likes` 时支持通过 `fallback_visitor_hashes` 命中并自动迁移 `web-v1` 存量记录。
  - `risk_hash` 在 `web-v2` 下改用归一化 UA 族、主 `Accept-Language`、`ip_prefix` 与去除 `screen` 的稳定环境摘要，兼顾稳定性与无痕窗口防刷能力；同时完整保留 `web-v1` 请求的兼容窗口。
- 补充并更新前后端单元测试：`frontend/src/features/posts/visitorFingerprint.test.ts` 与 `backend/tests/test_post_interactions.py`，并同步更新 `PROJECT_PLAN.md`。

### 状态

- 已完成代码重构、文档同步与全量前后端测试、lint、build 校验。

### 阻塞与风险

- 仅当存量用户在本次升级前的旧环境未发生漂移时，`legacy_fingerprints` 才能命中其 `web-v1` 历史点赞记录并完成原地迁移；若用户在升级前环境已变化导致旧 `web-v1` 哈希早已改变，则无法反推出旧哈希（这是纯匿名无登录方案的固有边界）。

### 下一步

- 部署验证线上文章详情页的浏览去重、既有 `web-v1` 点赞记录自动迁移，以及切屏/浏览器升级后点赞状态保持稳定。

### 验证

- 已运行后端 `uv run pytest`，322 passed, 2 skipped（Redis 集成测试默认跳过）。
- 已运行后端 `uv run ruff check app tests`，通过。
- 已运行前端 `npm.cmd run test`，9 个文件 38 个测试通过。
- 已运行前端 `npm.cmd run lint`，通过。
- 已运行前端 `npm.cmd run build`，通过。
- 已运行 `git diff --check`，通过。

## 2026-06-29

### 本轮计划

- 修复公开评论列表一次只取前 100 条导致“显示更多”无法完整展示、回复被截断的问题。
- 修复父评论被标记为垃圾或拒绝后，仍公开的回复失去父楼层上下文的问题。
- 修复评论审核/删除后文章详情头部评论数缓存不随评论区一起刷新的问题。
- 修复本地最多保存 200 条 receipt 但 owned 接口最多接受 50 条导致找回失败的问题。
- 修复后台评论分页在最后一页条目被处理后页码越界的问题。
- 收紧匿名昵称冲突处理的并发边界，尽量保证不同匿名作者不会得到同一展示昵称。

### 已完成

- 进度已先行记录，准备按审计发现逐项修复。

### 状态

- 正在修复审计发现的评论功能一致性问题。

### 阻塞与风险

- 公开评论分页需要兼容当前 `limit/offset` API，并避免一次性拉取过量评论。
- 昵称唯一性在缺少现成映射表的情况下需要用数据库约束或重试策略收紧，并保留同一匿名作者复用同一昵称的规则。

### 下一步

- 修改公开评论查询、前端分页加载、后台审核状态迁移和相关回归测试。

### 验证

- 待运行后端评论相关测试、前端 lint/build 与 receipt 单测。

## 2026-06-29

### 本轮计划

- 修复公开评论区展示密度：顶层评论默认展示 5 条，剩余通过“显示更多”继续展开。
- 修复二级回复展示密度：每个顶层楼层下的回复默认展示 3 条，剩余通过较小的“显示更多”继续展开。
- 修复长评论正文直接撑开页面的问题：默认折叠过长正文，点击“展开”后显示完整内容。
- 修复回复评论时表单位置不符合语义的问题：顶部表单只用于顶层评论，回复表单显示在被回复评论附近。
- 修复后台评论审核列表没有分页的问题，避免评论量增加后一次性展示过多。

### 已完成

- 公开评论区改为按顶层楼层展示：默认展示 5 条顶层评论，剩余通过“显示更多评论”继续展开。
- 每个顶层楼层下默认展示 3 条回复，剩余通过小号“显示更多回复”继续展开；本地持有 receipt 的评论会强制展示，避免提交者看不到自己的审核中评论。
- 顶部评论表单只用于顶层评论；点击任意已发布评论的“回复”后，在该评论附近显示内联回复表单。
- 过长评论正文默认折叠为预览文本，点击“展开”后显示完整纯文本内容。
- 后台评论审核列表接入分页，按 `limit=10` 和 `offset=page * 10` 请求，并复用 `ListPager`。
- 同步更新 `README.md`、`PROJECT_PLAN.md` 和 `docs/anonymous-comments-design.md`。

### 状态

- 已完成代码、文档和本轮验证，等待提交推送 `dev`、快进合并到 `main`，然后切回 `dev`。

### 阻塞与风险

- 需要保证本轮只改变展示分页/折叠行为，不改变评论审核、删除凭证、XSS 纯文本渲染和二级回复数据语义。

### 下一步

- 提交并推送本轮前端评论展示优化；部署后用真实文章评论区检查移动端内联回复表单和后台评论分页。

### 验证

- 已运行 `npm.cmd run lint`，通过。
- 已运行 `npm.cmd run build`，通过；仍有既有混淆插件耗时和大 chunk 提醒。
- 已运行 `npm.cmd run test -- src/features/posts/commentReceipts.test.ts`，3 passed。
- 已运行 `git diff --check`，通过。

## 2026-06-29

### 本轮计划

- 修复 `comments/owned` 找回审核中评论时容易触发 429 的限流配置问题。
- 保留评论创建和删除接口的严格限流，避免放宽写入口防刷强度。

### 已完成

- 新增 `BLOG_COMMENT_OWNED_RATE_LIMIT_MAX_ATTEMPTS` / `BLOG_COMMENT_OWNED_RATE_LIMIT_WINDOW_SECONDS`，默认 `60/600s`。
- `POST /api/public/posts/{slug}/comments/owned` 改用 owned 独立限流；评论创建和作者删除继续使用 `BLOG_COMMENT_RATE_LIMIT_MAX_ATTEMPTS` / `BLOG_COMMENT_RATE_LIMIT_WINDOW_SECONDS`，默认 `5/600s`。
- 同步更新 `backend/.env.example`、`deploy/env/backend.env.example`、`README.md` 和 `PROJECT_PLAN.md`。
- 新增回归测试覆盖同一客户端连续 6 次调用 `comments/owned` 仍返回 200，避免再被旧的 `5/600s` 写接口限流误伤。

### 状态

- 已完成代码、文档和本轮验证；等待提交推送 `dev`、快进合并到 `main`，然后切回 `dev`。

### 阻塞与风险

- 生产环境如果已有 `deploy/env/backend.env`，需要同步新增 owned 限流变量；不配置时应用会使用默认 `60/600s`。

### 下一步

- 部署后观察生产日志中 `POST /comments/owned` 的 429 是否消失；如仍有异常高频访问，再单独调低 owned 限额或增加前端轮询退避。

### 验证

- 已运行 `uv run ruff check app tests`，通过。
- 已运行 `uv run pytest tests/test_public_comments_api.py tests/test_comment_service.py -q`，16 passed，1 个既有 Starlette 弃用警告。
- 已运行 `git diff --check`，通过。

## 2026-06-29

### 本轮计划

- 修复评论区不能回复二级回复的问题。
- 修复同一人多条回复时删除一条不应影响其它回复的问题。
- 补充 `parent_id` 根评论被删除、`reply_to_id` 目标被删除和昵称冲突规则的后端边界。

### 已完成

- 将评论模型调整为常见二级展示：`parent_id` 表示顶层楼层，新增 `reply_to_id` 表示实际回复目标，新增 `reply_to_display_name` 保存回复目标昵称快照；前端可对任意已发布评论点击“回复”，但二级回复仍归入同一个顶层楼层，不继续增加第三层缩进。
- 新增迁移 `20260629_0014_comment_reply_targets.py`，为 `post_comments` 增加 `reply_to_id`、`reply_to_display_name` 和 `display_name_base`。
- 修复删除边界：删除根评论但仍有回复时保留顶层 `评论已删除` 占位；删除被 `reply_to_id` 引用的二级评论时，只清空该评论并保留占位，后续回复继续显示创建时保存的“回复 @某某”。
- 修复同一作者多次回复删除误伤问题：作者删除只按单条 `comment_id + delete_token` 清空当前评论，并只扣当前评论所属根楼层和实际回复目标的 `reply_count`，不会按作者或父楼层批量删除其它回复。
- 调整昵称冲突规则：同一篇文章中不同匿名作者同名时后端自动追加 4 到 8 位字母数字后缀；同一匿名作者重复使用同一基础昵称不视为冲突，并复用自己的展示名。
- 同步更新 `README.md`、`PROJECT_PLAN.md` 和 `docs/anonymous-comments-design.md`。

### 状态

- 已完成代码、文档和本轮验证；本轮收口范围包括提交推送 `dev`、快进合并到 `main`，然后切回 `dev`。

### 阻塞与风险

- 本轮新增字段需要执行数据库迁移；生产发布前必须先备份数据库再升级。

### 下一步

- 生产发布前备份数据库并执行本轮新增迁移；后续可继续做匿名评论真实页面级端到端联调。

### 验证

- 已运行 `uv run ruff check app tests`，通过。
- 已运行 `uv run pytest tests/test_comment_service.py tests/test_public_comments_api.py tests/test_admin_comments_api.py tests/test_public_content_api.py tests/test_post_interactions.py -q`，40 passed，2 个既有 Starlette 弃用警告。
- 已运行 `uv run alembic upgrade head --sql`，迁移 SQL 可生成。
- 已运行 `npm.cmd run lint`，通过。
- 已运行 `npm.cmd run build`，通过；仍有既有混淆插件耗时和大 chunk 提醒。
- 已运行 `npm.cmd run test -- src/features/posts/commentReceipts.test.ts`，3 passed。
- 已运行 `git diff --check`，通过。
- 删除隐私字段清理补丁后已重新运行 `uv run ruff check app tests`、上述 40 个后端相关 pytest 和 `git diff --check`，均通过。

## 2026-06-29

### 本轮计划

- 按 `docs/anonymous-comments-design.md` 实施匿名评论功能。
- 确保没有公开登录系统时，提交者仍能在当前浏览器看到自己的评论处于“审核中”。
- 覆盖 XSS、删除凭证、日志/遥测脱敏、后台审核和文档同步。

### 已完成

- 新增 `post_comments` 数据模型和 Alembic 迁移，给 `posts` 增加 `comment_count`，并插入 `comment:review` 权限；评论开关复用既有 `posts.allow_comment`，没有新增重复的 `comments_enabled` 字段。
- 新增评论 schema、Repository、Service 和匿名身份服务：删除 token 使用 CSPRNG 生成，数据库只保存 HMAC；作者删除后清空正文、昵称和 token hash；审核通过、拒绝、垃圾、作者删除和管理员删除都会维护 `comment_count` / `reply_count`。
- 新增公开评论 API：公开列表、提交评论、owned receipt 找回、作者删除；所有公开写接口使用 public scope `content-v1` 加密请求体，删除 token 不出现在 URL 或日志字段中。
- 新增后台评论审核 API 与页面：管理员可按状态分页查看评论，执行通过、拒绝、标记垃圾和删除；写操作需要 `comment:review`、CSRF 和后台内容加密会话，审计日志只记录状态、动作、原因分类和实体 id。
- 前台文章详情页接入评论区：评论默认待审核；创建成功后保存 localStorage receipt，刷新后通过 `comments/owned` 找回自己的待审核评论并显示“审核中”；只有本地持有 receipt 的评论显示删除按钮。
- 评论正文和昵称均按纯文本处理；前台评论区和后台审核页使用 React 文本渲染，不使用 `dangerouslySetInnerHTML` 展示评论字段；第一版不支持评论 Markdown、HTML、图片、头像 URL 或自动链接。
- 评论限流与反垃圾配置写入后端 `.env.example` 和部署环境示例，覆盖 IP、风险桶、匿名作者、重复正文窗口、待审核队列上限和自动发布开关。
- 评论创建、审核、删除接入遥测计数，payload 只包含低基数字段和实体 id，不上报正文、昵称、slug、fingerprint、删除 token 或 `author_secret_proof`。
- 同步更新 `README.md`、`PROJECT_PLAN.md` 和 `docs/anonymous-comments-design.md`，记录 API、数据表、安全边界、当前实现取舍和 v1 范围。
- 代码审计后额外收紧 `author_secret_proof` 与删除 token 格式校验，并让公开评论总数只统计已发布评论，不把有回复的删除占位计入“已发布”数量。

### 进行中

- 匿名评论功能已完成代码、文档和本轮验证，等待提交并推送。

### 阻塞与风险

- 无公开登录系统时无法支持跨设备恢复删除权；用户清理浏览器数据或丢失 receipt 后，只能联系管理员处理。
- 生产多进程/多容器部署的限流和一次性 salt lease 仍要求使用 Redis；内存后端仅适合本地开发和单进程测试。

### 下一步

- 将本轮匿名评论实现提交并推送到 `origin/dev`，随后按分支规则同步到 `main` 并切回 `dev`。

### 验证

- 已运行 `uv run ruff check app tests`，通过。
- 已运行 `uv run pytest tests/test_comment_service.py tests/test_public_comments_api.py tests/test_admin_comments_api.py tests/test_public_content_api.py tests/test_post_interactions.py -q`，36 个测试通过；仍有 FastAPI/Starlette TestClient 与 HTTP 422 常量的上游弃用警告。
- 已运行 `uv run alembic upgrade head --sql`，迁移升级 SQL 可生成。
- 已运行 `npm.cmd run test -- src/features/posts/commentReceipts.test.ts`，3 个测试通过。
- 已运行 `npm.cmd run test`，8 个测试文件、30 个测试通过。
- 已运行 `npm.cmd run lint`，通过。
- 已运行 `npm.cmd run build`，通过；仍有既有混淆插件耗时与大 chunk 提醒。
- 已运行 `git diff --check`，未发现空白或行尾问题。

## 2026-06-29

### 本轮计划

- 设计无公开登录系统下的匿名评论、展示和删除方案。
- 将设计文档写入 `docs` 目录，并同步项目进度。

### 已完成

- 新增 `docs/anonymous-comments-design.md`，明确评论系统不模拟公开账号，而是拆分为展示身份、风险身份和单条评论删除凭证。
- 设计匿名身份模型：本地 `comment.author_secret` 只用于派生匿名作者，公开展示使用按文章隔离的 `author_public_id`，删除使用每条评论独立 `delete_token`。
- 设计公开 API、后台审核 API、数据表、状态机、前端 receipt 管理、反垃圾限流、日志/遥测脱敏和测试清单。
- 补充评论安全威胁模型：明确 XSS/DOM XSS、CSRF/重放、IDOR、删除 token 爆破、刷评论/DoS、SQL 注入、日志注入、隐私关联和第三方资源 SSRF 的实现约束。

### 进行中

- 评论功能目前处于设计阶段，尚未实现数据库迁移、后端 API 或前端 UI。

### 阻塞与风险

- 无登录系统无法支持可靠跨设备找回删除权；用户清理浏览器数据或丢失删除凭证后，只能联系管理员删除。

### 下一步

- 若确认该方案，先实现 `post_comments` 迁移、评论 Service 和公开创建/删除 API，并把安全威胁模型中的 XSS、越权删除、限流和脱敏测试作为第一批回归测试。

### 验证

- 本轮为设计文档更新，未修改运行代码，未运行后端或前端测试。
- 已运行 `git diff --check`，未发现空白或行尾问题。

## 2026-06-29

### 本轮计划

- 修复继续审计发现的生产 Nginx access log 记录完整请求行导致临时 token 进入入口日志的问题。
- 同步安全文档和项目进度。

### 已完成

- 将 `deploy/nginx/nginx.conf` 的 `log_format main` 从完整 `$request` 调整为 `$request_method $uri $server_protocol`，入口日志不再记录 query 中的 `token`、`expires` 等签名参数。
- 将 Nginx access log 中的 referrer 字段固定为 `-`，避免带签名参数的来源 URL 被间接写入 `/var/log/nginx/access.log`。
- 同步更新 `README.md` 和 `PROJECT_PLAN.md`，明确生产 Nginx 入口日志不记录 query/referrer。

### 进行中

- 继续进行上线前安全审计和部署配置复核。

### 阻塞与风险

- 如果生产环境使用宿主机自维护 Nginx 配置，需要把同样的 log_format 调整同步到服务器真实站点配置；仓库内模板变更不会自动覆盖宿主机现有配置。

### 下一步

- 在服务器执行 Nginx 配置测试并 reload，随后用带 `?token=` 的公开文件下载或文章图片地址确认 access log 只出现路径、不出现查询串。

### 验证

- 已运行 `rg "\$request|\$request_uri|http_referer|token" deploy/nginx/nginx.conf deploy/nginx/templates/blog.conf.template README.md PROJECT_PLAN.md PROJECT_PROGRESS.md`，确认生产 Nginx 配置不再使用完整 `$request`、`$request_uri` 或 referrer 记录入口日志。
- 已运行 `docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.prod.yml config --quiet`，通过。
- 已运行 `git diff --check`，未发现空白或行尾问题。

## 2026-06-28

### 本轮计划

- 修复再次全面审计发现的遥测配置、漏报、事件契约和模块体量问题。
- 补充回归测试，确认配置错误会 fail fast，且加密限流、salt lease 拒绝和维护任务事件符合设计契约。

### 已完成

- 在 `Settings` 中增加遥测配置校验：启用遥测时必须提供绝对 endpoint 和 Project API Key；生产环境启用遥测时 endpoint 必须为 HTTPS，避免明文发送 `X-API-Key`。
- 修复加密会话被通用限流拒绝时未记录 `blog.encryption.session.rejected.count` 的漏报；admin/public 加密会话路由均已覆盖。
- 修复 salt WebSocket 已成功解密但业务校验失败的 lease 请求未记录 `stage=rejected` 的漏报。
- 调整 `blog.task.completed` 事件 payload，增加 `deleted_count`、`healthy_count`、`unhealthy_count`、`skipped_count` 等稳定汇总字段，并保留明细对象。
- 将过大的 `app.api.telemetry` 拆分为 `telemetry_common.py`、`telemetry_http.py`、`telemetry_content.py`、`telemetry_files.py`、`telemetry_links.py`、`telemetry_security.py`、`telemetry_business.py` 和 `telemetry_tasks.py`，原 `telemetry.py` 保持兼容导出入口。
- 补充生产遥测配置校验、加密限流 rejected、salt lease rejected 和任务事件稳定字段测试。

### 下一步

- 在生产启用遥测前，用真实 Project API Key 和 HTTPS 摄入端完成一次部署链路验证，确认 `blog.http.server.*`、`blog.encryption.*`、`blog.task.completed` 和 `blog.deployment.finished` 均被接收。

### 验证

- 已运行 `uv run ruff check app tests`，通过。
- 已运行 `uv run pytest tests/test_admin_security.py tests/test_public_encryption_api.py tests/test_encryption_salts.py tests/test_telemetry.py -q`，37 个测试通过；仍有 FastAPI/Starlette TestClient 上游弃用警告。
- 已运行 `uv run pytest tests/test_telemetry.py tests/test_health.py tests/test_rate_limit.py tests/test_log_service.py tests/test_post_interactions.py tests/test_admin_encryption_api.py tests/test_public_encryption_api.py tests/test_admin_files_api.py tests/test_public_files_api.py tests/test_public_links_api.py tests/test_admin_links_api.py tests/test_admin_content_api.py tests/test_encryption_salts.py tests/test_file_cleanup.py tests/test_link_health.py tests/test_admin_security.py -q`，126 个测试通过；仍有 FastAPI/Starlette TestClient、per-request cookies 和 HTTP 413 常量的上游弃用警告。

## 2026-06-28

### 本轮计划

- 根据代码审计结果修复遥测实现中的收尾、安全脱敏和重试边界问题。
- 补充回归测试，确认遥测失败不影响主流程，且不会因配置错误留下后台 worker。

### 已完成

- 修复 `TelemetryService.stop()` 在 401/403/422 永久禁用后提前返回的问题；现在永久错误后仍会设置停止信号、投递停止标记并 join worker。
- 将遥测重试等待改为可被停止信号打断，并将 `Retry-After` 上限限制为 30 秒，避免关闭阶段被超长服务端重试时间拖住。
- 调整后台审计遥测输入，复用已脱敏的审计 payload，避免审计落库与遥测外发使用两套独立白名单后续漂移。
- 调整限流遥测输入，复用安全事件脱敏 detail，并仅额外允许低基数 `action` 字段；用户名、路径、IP 等不会进入遥测 payload。
- 强化 `changed_fields` 边界处理，类型不正确时不会作为字符串外发，也不会按字符数计算变更字段数量。

### 下一步

- 在生产启用遥测前，用真实 Project API Key 进行一次部署流程验证，确认错误 API Key、429 `Retry-After` 和正常 202 Accepted 三种路径都不会影响业务进程退出。

### 验证

- 已运行 `uv run ruff check app tests`，通过。
- 已运行 `uv run pytest tests/test_telemetry.py tests/test_rate_limit.py -q`，19 个测试通过；仍有 FastAPI/Starlette TestClient 上游弃用警告。
- 已运行 `uv run pytest tests/test_telemetry.py tests/test_health.py tests/test_rate_limit.py tests/test_log_service.py tests/test_post_interactions.py tests/test_admin_encryption_api.py tests/test_public_encryption_api.py tests/test_admin_files_api.py tests/test_public_files_api.py tests/test_public_links_api.py tests/test_admin_links_api.py tests/test_admin_content_api.py tests/test_encryption_salts.py tests/test_file_cleanup.py tests/test_link_health.py -q`，110 个测试通过；仍有 FastAPI/Starlette TestClient、per-request cookies 和 HTTP 413 常量的上游弃用警告。
- 已运行 `uv run python -m app.cli --help`，确认 CLI 可加载。
- 已运行 `C:\Program Files\Git\bin\bash.exe -n deploy/scripts/upgrade_backend_db.sh`，通过。
- 已运行 `docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.prod.yml config --quiet`，通过。
- 已运行 `git diff --check`，未发现空白或行尾问题。

## 2026-06-28

### 本轮计划

- 补充根目录 `VERSION` 文件，并将项目显式版本统一到 `1.0.0`。
- 同步后端、前端、部署示例和遥测文档里的版本示例，避免配置与文档继续停留在旧版号。
- 按 `docs/telemetry-reporting-design.md` 完成服务端遥测上报实现，且上传开关和 Project API Key 均由后端 `.env` 控制。

### 已完成

- 新增根目录 `VERSION`，内容为 `1.0.0`，无 BOM。
- 已将 `backend/.env.example`、`deploy/env/backend.env.example`、`backend/.env`、`backend/pyproject.toml`、`backend/uv.lock`、`frontend/package.json`、`frontend/package-lock.json`、`PROJECT_PLAN.md` 和 `docs/telemetry-reporting-design.md` 中的版本口径统一为 `1.0.0`。
- 新增后端 `TelemetryService` adapter，读取 `BLOG_TELEMETRY_ENABLED`、`BLOG_TELEMETRY_ENDPOINT` 和 `BLOG_TELEMETRY_API_KEY`；默认关闭，启用时使用 `X-API-Key` 发送 UTF-8 JSON，支持内存队列、100 条/256 KB 切块、单条 event payload 64 KB 限制、429 `Retry-After` 和 5xx 短重试。
- 接入 HTTP middleware、限流、后台审计、后台登录、加密会话、salt WSS/lease、公开文章浏览/点赞、文件上传/删除/短时链接、文件/站点访问日志、公开友链申请、后台友链审核和维护任务遥测。
- 新增部署完成事件：`deploy/scripts/upgrade_backend_db.sh` 退出时尽力调用 `python -m app.cli record-deployment-finished`，在启用遥测时上报 `blog.deployment.finished`，上报失败不改变脚本退出码。
- 已同步 `README.md`、`backend/README.md`、`deploy/README.md`、`PROJECT_PLAN.md` 和 `docs/telemetry-reporting-design.md`，明确 Project API Key 只放后端/部署 env，前端不持有，且不上报正文、slug、完整 URL/query、签名 token、Cookie、加密材料、文件名、MIME、外部 URL 或完整设置值。

### 下一步

- 如需开启生产遥测，在服务器 `deploy/env/backend.env` 中显式填写 `BLOG_TELEMETRY_ENABLED=true`、`BLOG_TELEMETRY_ENDPOINT` 和 Project API Key，并用真实部署流程验证摄入端收到 `blog.http.server.*` 与 `blog.deployment.finished`。

### 验证

- 已检查根目录 `VERSION` 为纯文本 `1.0.0`。
- 已运行 `uv run ruff check app tests`，通过。
- 已运行 `uv run pytest tests/test_telemetry.py tests/test_health.py tests/test_rate_limit.py tests/test_log_service.py tests/test_post_interactions.py tests/test_admin_encryption_api.py tests/test_public_encryption_api.py tests/test_admin_files_api.py tests/test_public_files_api.py tests/test_public_links_api.py tests/test_admin_links_api.py tests/test_admin_content_api.py tests/test_encryption_salts.py tests/test_file_cleanup.py tests/test_link_health.py -q`，106 个测试通过；仍有 FastAPI/Starlette TestClient 与 HTTP 413 常量的上游弃用警告。
- 已运行 `uv run python -m app.cli --help`，确认 `record-deployment-finished` 命令可加载。
- 已运行 `C:\Program Files\Git\bin\bash.exe -n deploy/scripts/upgrade_backend_db.sh`，通过。
- 已运行 `docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.prod.yml config --quiet`，通过。
- 已运行 `npm.cmd run lint`，通过。
- 已运行 `npm.cmd run build`，通过；Vite/Rolldown 仍提示既有混淆插件耗时较高。
- 已运行 `git diff --check`，未发现空白或行尾问题。

## 2026-06-27

### 本轮计划

- 根据遥测摄入 API 说明，为本博客项目设计合适的服务端遥测上报数据。
- 结合当前后端路由、日志、限流、加密会话、文件、公开文章互动和维护任务代码，明确具体上报指标、事件、日志和 trace，而不是套用通用模板。

### 已完成

- 新增 `docs/telemetry-reporting-design.md`，明确遥测摄入使用 Project API Key，不使用后台登录 token，不由第三方应用传 `project_id`。
- 设计了通用低基数 tags、metrics、events、logs、trace spans 和采样策略，覆盖 HTTP 耗时/错误、限流、加密会话、salt WSS、后台审计、公开文章浏览/点赞、文件上传/访问、友链申请、站点跳转和 CLI 维护任务。
- 明确遥测安全边界：第一阶段只允许后端、维护任务和部署脚本持有 Project API Key；浏览器前端不得内置 API Key；不上报正文、slug、完整 URL/query、签名 token、Cookie、加密材料、原始 IP、完整 UA、文件名、MIME、外部 URL 或完整设置值。
- 已在 `README.md`、`PROJECT_PLAN.md` 和 `backend/README.md` 中补充遥测设计入口与接入边界。

### 下一步

- 实现 `TelemetryClient` adapter，读取 `BLOG_TELEMETRY_ENDPOINT`、`BLOG_TELEMETRY_API_KEY` 和 `BLOG_TELEMETRY_ENABLED`，并先接入 HTTP middleware、`record_admin_audit()` 与 `enforce_rate_limit()` 三个低侵入挂载点。

### 验证

- 本轮为设计文档和项目说明更新，未修改运行代码，未运行后端或前端测试。

## 2026-06-26

### 本轮计划

- 修复公开文章互动指纹在前端本地身份漂移或上一版前端身份算法变化后，点赞持续返回 429 的问题。
- 只调整前端指纹计算，不修改后端身份、风控和点赞状态机逻辑。

### 已完成

- 已恢复 `composite_hash` 与后端当前点赞身份派生逻辑兼容，避免已有 `post_likes.visitor_hash` 存量记录被前端算法变化断开。
- 已为本地匿名 `visitor_id` 增加 localStorage 与同站 Cookie 双写恢复；Cookie 优先作为身份锚点，localStorage 丢失或漂移时会自动恢复旧 ID，减少同一浏览器被算成新点赞身份的概率。
- 已在点赞 `liked=true` 命中明确的 `post interaction risk limited` 429 时，使用上一版稳定设备身份算法做一次迁移兜底重试；普通访问限流和加密会话限流不会触发额外重试。
- 已新增 `visitorFingerprint.test.ts`，覆盖 Cookie 恢复、localStorage 漂移恢复和上一版稳定身份 fallback。

### 验证

- 已运行 `npm.cmd run test -- src/features/posts/visitorFingerprint.test.ts`，通过。
- 已运行 `npm.cmd run test`，25 个前端测试通过。
- 已运行 `npm.cmd run lint`，通过。
- 已运行 `npm.cmd run build`，通过；Vite/Rolldown 仍提示既有混淆插件耗时较高。
- 已运行 `git diff --check`，未发现空白或行尾问题。

## 2026-06-26

### 本轮计划

- 调整文章详情页右侧悬浮浏览/点赞操作区，让桌面端位置落在文章右边一点，不遮挡正文阅读区域。
- 保持移动端现有展示方式不变。

### 已完成

- 已将 `.post-detail-actions` 的桌面端位置改为根据正文宽度、按钮宽度和 24px 间距计算，优先放在文章正文右侧外缘。
- 已保留原有 `@media (max-width: 640px)` 移动端规则，手机端仍沿用底部悬浮布局。

### 验证

- 已运行 `npm.cmd run lint`，通过。
- 已运行 `npm.cmd run build`，通过；Vite/Rolldown 仍提示既有大 chunk 输出。
- 已运行 `git diff --check`，未发现空白或行尾问题。

## 2026-06-26

### 本轮计划

- 基于当前线上 Nginx 配置，先完成重要请求、媒体图片和大文件下载的路径分类，为后续宿主机 TC QoS 打标做准备。
- 同步更新仓库 Nginx 模板，但不在本轮直接下发或执行 TC 动态带宽抢占规则。

### 已完成

- 已按线上 `blog.chacewebsite.cn.conf` 和 `blog_limit_zones.conf` 给出完整修改版配置：保留现有域名、证书、CSP、bad UA、页面/API/WSS/login 限流，新增 `high`、`media`、`bulk` 三类 `X-Blog-Traffic-Class` 上游标记。
- 已将公开/后台文件下载归入 `bulk`，文章图片渲染、文章缩略图、后台预览/缩略图和公开头像缓存归入 `media`，其余页面、API、RSS/sitemap/robots、登录和 salt WSS 归入 `high`。
- 已给 `media` 和 `bulk` 增加独立 `limit_req_zone` 与 `limit_conn_zone`，作为 Nginx 层请求速率和并发兜底；真正“重要请求抢占下载带宽”仍需要后续宿主机 TC/HTB/CAKE 根据分类打标实现。
- 已同步 `deploy/nginx/templates/blog.conf.template` 和 `PROJECT_PLAN.md`。

### 下一步

- 在服务器上使用 `nginx -t` 验证修改后的线上配置；确认 reload 后资源路径命中 `media/bulk` 分类，再设计并人工执行 TC QoS 脚本。

### 验证

- 已运行 `docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.prod.yml config --quiet`，通过。
- 已运行 `git diff --check`，未发现空白或行尾问题。

## 2026-06-26

### 本轮计划

- 修复线上 `BLOG_ENCRYPTION_SESSION_RATE_LIMIT_MAX_ATTEMPTS=30` 时，salt WSS 命中 `1008` 策略关闭后，返回文章列表会由多个公开加密请求逐个新建 `/encryption/salts` 连接的问题。
- 只调整前端 salt socket 的限流后冷却与排队请求熔断，不修改文章 UI、后端限流规则或一次性 salt 协议。

### 已完成

- 已确认线上 30/min 配置会让 salt WSS 在短时间多次请求后断开；本轮为同一加密 session 的 salt socket 增加基于最近消息窗口的动态冷却，冷却期内不再批量重建 WSS。
- 已将 salt WSS `1008` 策略关闭与公开加密 session 协商 `429` 统一映射为公开端限流错误，前台页面展示“您的访问太频繁，请稍后重试”。
- 已在公开布局订阅公开端查询与操作错误，除各页面局部错误态外，命中限流时还会显示全局提示，避免整个公开站点不可访问时只有泛化失败文案。

### 下一步

- 部署后用线上真实配置复测 `/api/public/encryption/salts` 在 30/min 命中后不会出现多条并发 WSS 重建，并确认公开首页、文章列表、详情、友链、文件和导航页都显示限流提示。

### 验证

- 已运行 `npm.cmd run test -- src/api/encryption.test.ts`，12 个测试通过。
- 已运行 `npm.cmd run lint`，通过。
- 已运行 `npm.cmd run build`，通过；Vite/Rolldown 仍提示混淆插件耗时较高和既有大 chunk 输出。
- 已运行 `git diff --check`，未发现空白或行尾问题。

## 2026-06-24

### 本轮计划

- 检查 WSS salt 通道现有连接和消息处理路径，确认可复用的后端限流服务。
- 只为 `/api/{scope}/encryption/salts` 增加消息级限流，不扩展其他功能。
- 运行加密和限流相关后端测试，并检查文档同步。

### 已完成

- 在 WSS salt 通道每条已解析消息进入 session 查询和解密前，复用现有 `RateLimitService` 执行消息级限流。
- 限流维度同时覆盖 `scope + client_ip` 和 `scope + session_id`，任一维度超限时关闭 WebSocket，避免有效会话持续高频请求 salt lease 或 ping 帧。
- 限流窗口沿用现有加密会话协商限流配置，避免新增环境变量和部署配置面。
- 前端 salt WebSocket 已识别服务端 `1008` 策略关闭，不再自动重连，并将 pending salt 请求以不可重试错误结束。
- 已同步 README 与项目计划中关于 WSS 消息级限流的安全说明。

### 进行中

- 本轮 WSS 消息级限流与前端 `1008` 处理已完成，等待确认是否按项目约束提交并推送。

### 阻塞与风险

- 当前 WSS 超限只关闭连接，未额外写入安全事件日志；如需审计 WSS 消息滥用，需要后续给 WebSocket 路径接入日志服务或单独事件记录。
- 本轮没有引入新的独立 WSS 限流配置，消息级限流会跟随现有加密协商限流窗口调整。

### 下一步

- 确认是否需要为 WSS 消息限流补充独立配置项和安全事件记录。

### 验证

- 已运行 `uv run pytest tests/test_admin_encryption_api.py tests/test_public_encryption_api.py tests/test_encryption_salts.py tests/test_rate_limit.py`，29 个测试通过；仍存在 FastAPI/Starlette TestClient 上游弃用警告。
- 已运行 `uv run ruff check .`，通过。
- 已运行 `npm.cmd run test -- src/api/encryption.test.ts`，8 个测试通过。
- 已运行 `npm.cmd run lint`，通过。
- 已运行 `npm.cmd run build`，通过；Vite/Rolldown 仍提示混淆插件耗时较高。

## 2026-06-24

### 本轮计划

- 为后台页面、文章、友链和导航补齐删除功能，包含后端删除接口、权限校验、审计日志、前端按钮与删除后列表刷新。
- 优先沿用现有软删除模型：文章和页面使用 `deleted_at` 隐藏；友链和导航若无软删除字段，则按现有数据模型安全删除记录。
- 补充对应后端 API 测试与前端类型/构建验证，确保公开列表不会继续展示已删除内容。

### 本轮进度

- 已完成后台文章、页面、友链和导航条目的删除链路：新增后端 `DELETE` 接口、CSRF 与既有权限校验、加密响应、审计日志和前端删除按钮。
- 文章和页面沿用软删除模型，删除时写入 `deleted_at` 并将 slug 改为 `*-deleted-{id}`，避免后续重新创建同 slug 时撞数据库唯一索引；文章删除会同步清空 `file_usages` 引用。
- 友链和导航条目当前数据模型没有软删除字段，本轮按现有模型执行物理删除记录；公开友链和导航列表会随记录删除自然消失。
- 前端已补齐 `apiDeleteEncrypted` 业务封装，删除成功后会从后台列表缓存移除当前项，并失效对应公开页面缓存。
- 审计日志清洗白名单已允许 `deleted` 字段，删除动作会保留明确的审计标记。

### 阻塞与风险

- 友链和导航本轮为物理删除；如果后续需要可恢复、回收站或历史追踪，需要新增软删除字段和迁移。
- 前端删除确认暂使用浏览器原生 `confirm`，后续若统一后台交互风格，可改为现有后台模态确认框。

### 下一步

- 在真实后端数据环境下登录后台，逐项复查文章、页面、友链和导航删除后的列表刷新、公开页缓存刷新和审计日志展示。

### 验证

- 已运行 `uv run ruff check .`，通过。
- 已运行 `uv run pytest tests/test_admin_content_api.py tests/test_admin_links_api.py tests/test_admin_site_nav_api.py tests/test_content_service.py -q`，25 个测试通过；仍存在 FastAPI/Starlette TestClient 与 HTTP 状态常量的上游弃用警告。
- 已运行 `npm.cmd run lint`，通过。
- 已运行 `npm.cmd run build`，通过；生产构建仍提示混淆插件耗时较高。
- 已运行 `git diff --check`，未发现空白或行尾问题。

## 2026-06-24

### 本轮计划

- 收敛前端核心 crypto path 中可静态抠出的可读协议上下文字符串：`blog-cms:*`、`blog-login-v2:*`、JSON AAD/profile 拼接和 esid HMAC stream label 不再直接作为 WebCrypto HKDF `info` / AES-GCM `additionalData` 输入。
- 保留 WebCrypto primitive 名称的现实边界：`HKDF`、`AES-GCM`、`HMAC`、`SHA-256`、`AES-CTR` 这类算法名浏览器运行时必须可见，本轮只降低静态协议语义识别成本，不把隐藏 primitive 当作密码学安全边界。
- 新增加密会话级随机 `context_seed`，由后端在 `/api/{scope}/encryption/sessions` 下发并保存到 `encryption_sessions`，后续请求由后端查表复用同一 seed。
- 前后端统一使用二进制上下文构造：`context_seed + version/opcode + scope_id + profile_id + purpose_id + session_hash/lease_hash/challenge_hash`，替代可读字符串拼接的 HKDF info 和 AAD。
- 将 JSON 信封、WSS salt 包裹、`esid` key/stream、Login Capsule v2 key 派生切到二进制上下文；HTTP schema 中现有 `profile` / `purpose` 业务字段暂保留，用于后端路由校验和日志语义，不进入核心 crypto 派生字符串。
- 不兼容旧 session、旧 `esid` 或旧上下文派生；迁移上线后旧短期加密会话直接失效，浏览器刷新后重新协商。
- 同步迁移、文档和测试，确认生产 build 仍可完成混淆与 gzip。

### 本轮进度

- 已完成现状审计：可读协议字符串集中在 `frontend/src/api/encryptionEnvelope.ts`、`encryptionSaltSocket.ts`、`encryptionEsid.ts`、`loginCapsule.ts` 及后端 `app/core/encryption.py`、`encryption_sid.py`、`login_capsule.py`、`services/encryption_salts.py`。
- 已确认本轮需要数据库迁移新增 `encryption_sessions.context_seed`；新 session 必须写入 32 字节随机 seed，旧未携带 seed 的短期 session 不做兼容。
- 已新增前后端二进制 crypto context：JSON 信封、WSS salt 包裹、`esid` key/stream 和 Login Capsule key 派生均改为使用 `context_seed + opcode + scope/profile/purpose id + session/challenge/lease hash`。
- 已同步后端 schema、repository、service、迁移、运行流验证脚本和前后端测试桩；前端加密单测、前端 lint/build、后端全量 pytest、ruff、Alembic SQL 生成、Docker Compose config 与 diff check 均已通过。

### 阻塞与风险

- WebCrypto 算法名仍会在运行时出现，逆向者也可动态 hook `crypto.subtle`；本轮目标是移除静态可读协议语义，不替代 HTTPS、一次性 salt、Redis 原子消费和服务端校验。
- `context_seed` 新增迁移上线后需要重启/重建后端，旧 active encryption session 会失效。

## 2026-06-24

### 本轮计划

- 优先修复冷缓存打开页面时“只有 `/encryption/sessions` 请求能发出，WSS 和后续业务请求没有启动”的加载阻塞问题。
- 保留多业务 chunk + 源码 chunk 混淆策略，不把构建分包重新收敛成少量大 JS；冷缓存请求压力通过增大 Nginx/API/WSS 限流余量、静态资源长期缓存和请求链路顺序修复处理。
- 调整 WSS salt 启动顺序：业务请求创建加密请求头时必须先建立 WSS 并拿到一次性 salt，再执行 `esid` Cookie 生成，避免 `esid` 动态 chunk、WASM 或混淆执行异常导致 WSS 根本不启动。
- 为同一加密 session 的 salt socket 创建增加 promise 级复用，首屏多个公开查询并发时只建立一个 WSS；同一 HTTP 请求需要的 `esid` 和 `response` salt 通过一次批量 WSS 请求获取。
- 同步生产 CSP、Nginx WSS location、API/WSS 限流和 session 协商限流默认值，避免 WSS 被 CSP/代理/limit 拦住。

### 本轮进度

- 已将 `createEncryptionRequestHeaders()` 顺序改为先通过 WSS 获取 `purpose=esid` 与 `purpose=response` salt，再调用 `ensureEncryptionSidCookie()`；如果 `esid` 生成异常，至少 WSS 已经启动，便于定位且不会出现“WSS 根本没发起”的静默阻塞。
- 已为 `SaltLeaseSocket` 增加连接建立超时，避免 CSP、代理或网络异常时请求无限等待；同时保留应用层加密心跳与指数退避重连。
- 已给加密 session 增加 `saltSocketOpening`，并发请求会复用同一个 socket 创建过程，避免冷缓存首屏多查询同时打开多个 WSS。
- 已新增 WSS `salt_batch_request`：前端可一次请求多个 salt lease，后端按请求顺序下发多个加密 frame；公开 GET 请求现在一次 WSS 往返即可拿到 `esid` 与 `response` salt。
- 已同步 CSP：后端与 Nginx 均允许 `script-src 'wasm-unsafe-eval'` 和 `connect-src 'self' ws: wss:`。
- 已调整 Nginx 模板：`api_limit` 提高到 `60r/s`、普通 `/api/` burst 提高到 `240`；新增 WSS 专用 `wss_limit` 与 `/api/(public|admin)/encryption/salts` location，配置 WebSocket upgrade 头和 120 秒读写超时；`/assets/` 使用 1 年缓存以减少 hash chunk 重复请求。
- 已提高后端默认加密 session 限流余量：协商限流 `120/分钟`，后台/公开活跃 session 单 IP 上限分别为 `30` 和 `60`；登录限流保持严格。

### 阻塞与风险

- 如果公网前面还有宿主机 Nginx、CDN 或面板网关，它们也必须同步放开 WSS upgrade、CSP `connect-src`、API/WSS 限流和静态资源缓存；仓库内模板只能覆盖 Docker Nginx。
- WSS 和 WASM 仍依赖浏览器安全策略；本轮已加建连超时和 CSP 放行，但线上仍需要用真实浏览器网络面板确认 `/api/public/encryption/salts` 返回 101。

### 验证

- 已运行 `npm.cmd test -- src/api/encryption.test.ts`，7 个前端加密会话/WSS 顺序测试通过。
- 已运行 `npm.cmd run lint`，通过。
- 已运行 `npm.cmd run build`，通过；生产构建仍输出多个纯 hash JS chunk，gzip 预压缩正常生成，仍提示混淆插件耗时较高。
- 已运行 `uv run ruff check .`，通过。
- 已运行 `uv run pytest tests/test_encryption_salts.py tests/test_admin_encryption_api.py tests/test_public_encryption_api.py tests/test_rate_limit_redis_integration.py -q`，23 个测试通过、2 个 Redis 集成测试因未设置 `BLOG_TEST_REDIS_URL` 跳过。
- 已运行 `uv run pytest -q`，248 个测试通过，2 个 Redis 集成测试因未设置 `BLOG_TEST_REDIS_URL` 跳过；仍存在 FastAPI/Starlette TestClient 上游弃用警告。
- 已运行 `docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.prod.yml config --quiet`，通过。
- 已运行 `git diff --check`，未发现空白或行尾问题。

## 2026-06-24

### 本轮计划

- 加强前端生产构建防逆向：提高字符串加密、控制流混淆和死代码注入强度，并保留“只混淆项目源码、不混淆第三方 vendor”的边界。
- 将加密协议状态机从单个 `encryption.ts` 拆成多个异步 chunk：WSS salt lease 状态机、`esid` 生成/变换、JSON 请求/响应信封分别动态加载，降低静态分析时的一次性可见性。
- 把 `esid` 可逆数组变换中的字节置换核心迁移到一个前端 WASM 模块，TS 侧只保留密钥派生、HMAC 和协议编排；WASM 仍只作为防逆向成本提升，不替代服务端校验。
- 同步更新文档和测试，确保生产 build 继续输出纯 hash 文件名、gzip 预压缩产物和可运行的加密请求链路。

### 本轮进度

- 已确认当前混淆插件已有字符串数组、控制流、死代码、字符串拆分和 self-defending，但阈值偏保守，且核心加密状态机仍主要集中在 `frontend/src/api/encryption.ts`。
- 已确认本轮不改变后端协议字段和校验语义，安全边界继续依赖服务端 `key_material`、一次性 salt lease、HMAC、Redis 原子消费和 HTTPS。
- 已将 `frontend/src/api/encryption.ts` 收敛为薄协调层，并拆出 `encryptionSaltSocket.ts`、`encryptionEnvelope.ts`、`encryptionEsid.ts`、`encryptionWasm.ts`、`encryptionCore.ts` 和 `encryptionTypes.ts`；WSS salt 状态机、JSON 信封和 `esid` 生成都通过动态 import 异步加载。
- 已把 `esid` 字节混合/旋转核心放入前端 WASM 字节模块，TS 侧只负责 HKDF/HMAC、随机 nonce、payload 编排和 Cookie 写入。
- 已增强生产构建混淆参数：提高控制流混淆阈值，启用 debug protection、console 输出禁用、更强字符串数组包装、base64 字符串编码、对象 key 变换和死代码注入；仍只混淆项目源码 chunk，第三方 vendor 不混淆。

### 阻塞与风险

- WASM、混淆和动态 chunk 只能提升逆向成本，无法阻止浏览器端代码被下载和动态调试；上线后仍必须依赖后端状态和 HTTPS。
- 提高混淆强度可能增加 build 时间与 JS 体积，需通过 `npm.cmd run build` 复查输出大小和 gzip 结果。

### 验证

- 已运行 `npm.cmd test -- src/api/encryption.test.ts`，5 个前端加密会话测试通过。
- 已运行 `npm.cmd run lint`，通过。
- 已运行 `npm.cmd run build`，通过；生产 build 完成异步 chunk 拆分、源码 chunk 混淆和 `.gz` 预压缩，最大 JS chunk 约 847.73 kB，仍提示混淆插件耗时较高。
- 已运行 `uv run ruff check .`，通过。
- 已运行 `uv run pytest tests/test_encryption.py tests/test_admin_encryption_api.py -q`，21 个测试通过；仍存在 FastAPI/Starlette TestClient 上游弃用警告。
- 已运行 `git diff --check`，未发现空白或行尾问题。

## 2026-06-24

### 已完成

- 修复公开页并发请求偶发 400 的后续方案已从 `esid` bundle 改为小型稳定 `esid` Cookie + 每请求一次性 `purpose=esid` salt lease：Cookie 不再按请求增长，也不再被并发请求反复覆盖。
- 前端在加密会话创建后只写入一次当前 session/scope 绑定的稳定 `esid` Cookie；每个 HTTP 请求仍通过 WSS 获取新的 `X-Encryption-Esid-Salt`，并与响应 salt 分开携带。
- 后端保留 `X-Encryption-Esid-Salt` 的 Redis/内存原子消费，消费通过后再用数据库会话 `key_material` 校验稳定 `esid` 的 HMAC、session、scope 和过期时间；固定 Cookie 单独不能放行请求。
- 移除 `esid` bundle 解析和最多 8 个在途 sid 的 Cookie 编码，避免高并发时 Cookie 体积急剧增大。

### 阻塞与风险

- 本轮未直接连线上服务器抓取真实浏览器网络包；已根据 `esid` Cookie 增长与并发请求顺序问题补充前后端回归测试。

### 下一步

- 推送 `dev` 并合并到 `main` 后，在服务器重新部署前端和后端，复查首页首屏 public posts、site-profile、site-items、files 等并发请求不再出现 400，且 `esid` Cookie 长度不随请求数增加。

### 验证

- 已运行 `uv run pytest tests/test_encryption.py tests/test_admin_encryption_api.py -q`，21 个测试通过；仍存在 FastAPI/Starlette TestClient 上游弃用警告。
- 已运行 `uv run pytest -q`，248 个测试通过，2 个 Redis 集成测试因未设置 `BLOG_TEST_REDIS_URL` 跳过；仍存在 FastAPI/Starlette TestClient 与 HTTP 状态常量的上游弃用警告。
- 已运行 `uv run ruff check .`，通过。
- 已运行 `npm.cmd test -- src/api/encryption.test.ts`，5 个前端加密会话测试通过。
- 已运行 `npm.cmd run lint`，通过。
- 已运行 `npm.cmd run build`，通过；生产 build 完成混淆和 `.gz` 预压缩，仍提示混淆插件耗时较高。
- 已运行 `git diff --check`，未发现空白或行尾问题。

## 2026-06-24

### 本轮计划

- 将应用层加密中前后端写死的 HKDF salt 改为通过 WSS 下发的一次性动态 salt lease，覆盖 AES-GCM JSON 信封、`esid` Cookie 绑定和 `Login Capsule v2` 三类固定 salt。
- 新增 `/api/{scope}/encryption/salts` WSS 协议：前端完成 P-256 ECDH 加密会话协商后建立 WSS，后端以 ECDH shared secret 派生包裹密钥并加密下发 salt lease；前端只缓存未过期未使用 lease。
- 所有 salt lease 都按用途隔离并一次性消费：`esid` 用作每个 HTTP 请求的会话新鲜度校验，`login_capsule` 只用于一次登录 capsule，`request` 只用于一次加密请求体，`response` 只用于一次加密响应体。
- 后端 salt lease 共享状态采用 Redis 优先：签发时写入 Redis，HTTP 消费时用 Lua 脚本原子读取并删除，确保多 worker、多容器、WSS 与 HTTP 落到不同进程时仍不可重放；仅本地开发和测试允许 memory fallback。
- 更新前端加密客户端，让所有需要 HKDF salt 的派生都从 WSS salt lease 取得，并在 HTTP 头或信封字段携带 `lease_id` 供后端消费。
- 为 `/api/{scope}/encryption/salts` 长连接补充应用层加密心跳和自动重连：前端定时发送加密 `ping`，后端返回加密 `pong`，前端连续丢失响应后关闭并按指数退避重连，重连时清理未绑定 HTTP 请求的本地 salt 状态。

### 本轮进度

- 已确认用户指向的 salt 是 AES-GCM JSON 信封中的 `blog-cms-encryption-v1`，并进一步确认本轮要把 `blog-login-capsule-v2` 纳入 WSS 一次性 salt 协议；`esid` 改为稳定小 Cookie 配合每请求一次性 `purpose=esid` lease。
- 已按要求先更新 `PROJECT_PLAN.md`，明确 WSS salt lease 的协议边界、一次性用途、Redis 共享与原子消费要求。
- 已进一步补充 `PROJECT_PLAN.md`，明确 WSS 长连接必须使用加密 `ping` / `pong` 心跳、服务端空闲超时关闭、前端指数退避重连和断线 salt 缓存处理规则。
- 已完成后端 WSS salt 通道心跳：收到加密 `ping` 后使用同一 AES-GCM 包裹格式返回加密 `pong`，并在 90 秒没有收到有效加密帧时关闭连接。
- 已完成前端 `SaltLeaseSocket` 状态机增强：建立连接后每 25 秒发送加密 `ping`，连续 2 次未收到匹配 `pong` 会关闭连接，并按指数退避加抖动自动重连。
- 已补充前后端测试，覆盖 WSS 心跳帧加密、加密 `ping` / `pong` 解析、前端收到 `pong` 后保持连接、丢失心跳响应后自动重连。

### 阻塞与风险

- WSS 动态 salt 需要浏览器与反向代理支持 WebSocket 转发；Nginx 生产配置必须确认 `/api/*/encryption/salts` 的 `Upgrade` / `Connection` 头正确传递。
- 生产多 worker 或多容器必须使用 Redis 共享 salt lease；如果 Redis 不可用却启用动态 salt，不能退回固定 salt，应拒绝加密会话或登录，避免安全边界静默降低。
- `esid` Cookie 本身保持 session/scope 绑定的小型稳定 token；HTTP 请求必须额外携带并消费一次性 `X-Encryption-Esid-Salt`，避免固定 Cookie 独立放行。
- 动态 salt 仍不能替代 HTTPS；WSS 必须走 `wss://`，且所有明文、salt、lease、密钥材料和解密失败细节都不能进入日志。
- 浏览器无法主动发送底层 WebSocket ping frame，因此必须依赖应用层加密心跳；Nginx `proxy_read_timeout` 只能减少代理误断，不能替代前端断线感知和重连。

### 下一步

- 推送 `dev`，再将已验证改动合并到 `main` 并推送远端。

### 验证

- 已运行 `uv run ruff check .`，通过。
- 已运行 `uv run pytest -q`，245 个测试通过，2 个 Redis 集成测试因未设置 `BLOG_TEST_REDIS_URL` 跳过；仍存在 FastAPI/Starlette TestClient 上游弃用警告。
- 已运行 `npm.cmd test -- src/api/encryption.test.ts`，4 个前端加密会话测试通过。
- 已运行 `npm.cmd run lint`，通过。
- 已运行 `npm.cmd run build`，通过；生产 build 完成混淆和 `.gz` 预压缩，仍提示混淆插件耗时较高。
- 已运行 `git diff --check`，未发现空白或行尾问题。

## 2026-06-23

### 本轮计划

- 设计并实现后台登录专用 `Login Capsule v2`，让 `POST /api/admin/auth/login` 的用户名和密码不再以明文 JSON 传输，也不只是复用现有 `sensitive-v1` AES-GCM 请求信封。
- 后台加密会话协商返回一次性 `login_challenge`；登录请求通过 AES-CTR + HMAC-SHA256 + 固定分桶 padding + path/method/session/challenge/nonce 绑定完成加密和认证。
- 后端在登录前校验 `X-Encryption-Session`、`esid`、challenge 未过期未使用、HMAC、时间窗口和 nonce，解密后再执行现有 IP/用户名限流与认证流程。
- 本轮不再调整 admin chunk 访问边界、构建产物命名或 gzip 预压缩，这些内容已在前一轮完成。

### 本轮进度

- 已确认当前分支为 `dev`，并按本轮范围只推进 `Login Capsule v2`，不再调整已完成的 admin chunk 访问边界、构建产物命名或 gzip 预压缩。
- 已读取现有前端加密会话、后端 `encryption_sid`、认证登录路由和加密会话服务，确认登录请求需要独立于 `sensitive-v1` AES-GCM 请求信封。
- 已完成后台加密会话一次性 `login_challenge` 下发、数据库字段与 Alembic 迁移、前端 `loginCapsule.ts`、后端解密校验链路和登录接口接入。
- 已更新 `PROJECT_PLAN.md` 和 `README.md`，记录 `Login Capsule v2` 的协议边界、challenge、AES-CTR、HMAC、padding 与 HTTPS 关系。

### 已完成

- 修复生产后端运行访问日志的代理 IP 与时间戳问题：新增 `python -m app.server` 容器启动入口，读取 `BLOG_TRUSTED_PROXY_HOSTS` 后传给 Uvicorn 的 `forwarded_allow_ips`，让 `docker compose logs backend` 中的 access log 按可信 `X-Forwarded-For` 显示真实访客 IP。
- 后端运行日志格式已补充时间戳，Uvicorn 默认日志和访问日志都会输出 `YYYY-MM-DDTHH:MM:SS+0000` 形式时间，便于直接查看终端/物理 Docker 日志时定位请求时间。
- 后端 Dockerfile 已改为通过项目启动入口启动 Uvicorn，避免生产容器绕开项目配置。
- 同步 README、后端 README、部署 README 和计划书，明确数据库访问日志与终端运行日志都依赖 `BLOG_TRUSTED_PROXY_HOSTS`，修改配置或升级启动入口后需要重建 backend 镜像。
- 后端镜像已补充 `tzdata` 和默认 UTF-8 环境变量：`TZ` 默认 `Asia/Shanghai` 且可通过真实 `backend.env` 覆盖，`PYTHONUTF8=1`、`PYTHONIOENCODING=utf-8`、`LANG=C.UTF-8` 和 `LC_ALL=C.UTF-8` 作为容器默认值，运行日志时间戳遵循容器时区而不是应用代码硬编码时区。
- 后端 Dockerfile 已在安装 `tzdata` 前写入腾讯云 Debian trixie、trixie-updates 和 trixie-security 源，避免生产镜像构建时继续访问默认 `deb.debian.org`。
- 继续修正后端镜像 Debian 源配置：`python:3.12-slim` 默认使用 `/etc/apt/sources.list.d/debian.sources`，仅写 `/etc/apt/sources.list` 会与官方源并存；当前已改为删除旧 `sources.list` 并覆盖 deb822 格式的 `debian.sources` 为腾讯云源。
- 后端镜像构建缓存已补强：apt、pip 和 uv 下载目录接入 BuildKit cache mount，`uv sync --frozen --no-dev` 显式使用 `UV_DEFAULT_INDEX`，避免普通重建时反复下载 Pillow 等依赖；若执行 `--no-cache` 仍会按 Docker 语义跳过构建缓存并重新下载。
- 后端锁文件下载源已重锁到腾讯云 PyPI 镜像：保持依赖版本不变，仅将 `uv.lock` 中的 registry 与包文件 URL 从 `pypi.org` / `files.pythonhosted.org` 改为 `mirrors.cloud.tencent.com`，避免 `uv sync --frozen` 按锁文件继续访问官方文件域名；`UV_CONCURRENT_DOWNLOADS=1` 保持不变。
- 加密会话新增 `esid` Cookie 绑定：前端在 `/api/{scope}/encryption/sessions` 协商后使用 ECDH shared secret、`session_id`、scope 和过期时间做可逆数组变换并写入 `esid`，后端后续根据 `X-Encryption-Session` 查表取得 `key_material`，逆运算并校验 HMAC、session、scope 和过期时间，缺少或篡改 `esid` 会在认证或业务查询前返回 400。
- 前端开发服务器已改为同源 `/api` 代理到 `config/development.json` 的后端地址，避免跨端口开发时浏览器无法为后端 API 写入 `esid` Cookie。
- 前端生产 build 新增 JavaScript chunk 混淆后处理，提升前端 `esid` 生成算法的阅读和复刻成本；安全边界仍以后端数据库会话密钥和 HMAC 校验为准。
- 修复 nginx 镜像 frontend-build 阶段 `npm ci` 因 lock 缺少 Linux/optional peer 依赖失败的问题：显式锁定 `@emnapi/core@1.11.1` 与 `@emnapi/runtime@1.11.1` 为前端 dev 依赖，使 `package.json` 与 `package-lock.json` 在 clean install 下保持同步。
- 修复从后台返回首页后公开请求 400 的前端会话串扰问题：`esid` Cookie 改为按 `/api/public` 与 `/api/admin` 路径写入，并在复用已缓存加密 session 时重新写入当前 scope 的 `esid`，避免 public/admin scope 互相覆盖。
- 前端生产构建改为先按 vendor、公开业务、后台业务和加密请求模块拆分 JavaScript chunk，再只混淆包含 `src/` 项目源码的非第三方 chunk，避免第三方库被混淆后膨胀成单个超大 JS。
- 前端 build 后新增 `.gz` 预压缩静态资源生成步骤，Nginx 开启 `gzip_static` 与 `gzip_vary`，浏览器支持 gzip 时优先传输预压缩 JS/CSS/HTML/SVG/JSON/XML/TXT。
- 前端生产产物文件名改为纯 hash，去掉 `app-*`、`vendor-*` 等可识别业务含义的命名。
- 后台工作区路由改为登录校验通过后动态加载：`/admin/login` 登录页和鉴权入口仍在初始包，后台总览、文章、页面、文件、友链、导航、日志和设置页面集中到 `AdminWorkspaceRoutes` 异步 chunk。
- 拆分前端公开 API 与后台 API：`files`、`links`、`settings` 的公开接口保留在原 `api.ts`，后台 CRUD、上传、日志相关调用迁移到 `adminApi.ts`，避免公开页或登录页 import 时顺带打入后台管理接口代码。
- 后台登录已接入 `Login Capsule v2`：`/api/admin/encryption/sessions` 对 admin scope 返回一次性 `login_challenge`，前端每次登录都新建 admin 加密会话，用 AES-CTR 加密带固定分桶 padding 的用户名/密码载荷，并用 HMAC-SHA256 绑定 scheme、session、challenge、方法、路径、时间戳、nonce 和 ciphertext；后端验证 `X-Encryption-Session`、`esid`、challenge 未过期未使用、时间窗口和 tag 后才解密，并在解密成功后原子标记 challenge 已使用。
- 新增迁移 `20260623_0010_login_capsule_challenge.py`，为 `encryption_sessions` 增加 `login_challenge_id`、`login_challenge_salt`、`login_challenge_expires_at` 和 `login_challenge_used_at` 字段。
- 后端登录限流保持在 capsule 解密之后执行，用户名级限流仍使用解密后的用户名；IP 级限流继续覆盖不同用户名轮换尝试，测试已改为每次登录使用新 challenge。
- 修复生产环境后台登录 500：MySQL `DATETIME` 回传无时区 UTC 时间，`Login Capsule v2` 登录校验曾直接与带时区 `datetime.now(UTC)` 比较，触发 Python naive/aware datetime 比较异常；现在加密会话服务统一以 naive UTC 写入和查询数据库，API 响应与 `esid` 校验再转换为 UTC aware 时间。
- 后台加密会话测试仓库已模拟 MySQL 的 naive UTC 时间存储，并兼容测试中传入的 aware UTC 时间，覆盖登录 capsule challenge 过期判断和消费路径，避免同类时间比较问题再次变成 500。

### 进行中

- 当前 `Login Capsule v2` 生产登录 500 修复已完成本地代码验证，等待服务器拉取最新 `main` 后重建 backend，并用真实浏览器复核 `/api/admin/auth/login` 返回 200。

### 阻塞与风险

- 本机未启动生产容器做端到端日志截图验证；已通过单元测试覆盖 Uvicorn 可信代理配置和日志格式，并通过 Compose 配置展开检查。后端镜像新增 `tzdata` 和 Debian 镜像源配置，需要服务器或 Docker 可用环境在构建时拉取 Debian 包。
- 服务器真实 `deploy/env/backend.env` 仍必须保留后端看到的代理 IP/CIDR，例如宿主机 Nginx 场景常用 `BLOG_TRUSTED_PROXY_HOSTS=["172.16.0.0/12"]`；如果配置为空或不匹配，运行日志仍会显示 Docker 网关地址。
- `esid` 由前端 JavaScript 写入，不能设置 `HttpOnly`；因此已用 ECDH shared secret 派生密钥和 HMAC 防伪，前端混淆仅作为门槛提升，不作为密码学安全边界。当前生产 build 已按第三方和项目源码分包，纯第三方 vendor chunk 不混淆，包含 `src/` 的项目源码 chunk 会混淆。
- `Login Capsule v2` 能避免登录载荷明文传输并降低重放风险，但不能替代 HTTPS；前端 JS 仍可被下载，安全边界依赖每次协商的 ECDH shared secret、一次性 challenge、`esid` 校验、HMAC 和服务端状态。
- 本机 Docker Desktop 仍未运行，无法在本机完成 Linux nginx 镜像构建复验；已用 `npm.cmd ci` 验证 lock 与 package 在 clean install 下同步，服务器或 Docker 可用环境仍需重新执行 nginx 镜像构建确认。
- 本次 500 修复未改变数据库结构、前端协议或部署配置；服务器仍需确认已执行 `20260623_0010_login_capsule_challenge.py` 迁移，否则登录 challenge 字段缺失会导致登录不可用。

### 下一步

- 在服务器拉取最新代码后重建 backend，复查 `/api/admin/encryption/sessions` 和 `/api/admin/auth/login`：登录请求应只发送 `login-capsule-v2` capsule，成功登录返回 200，失败重试返回业务错误而不是 500，并确认返回首页公开请求仍正常。

### 验证

- 已运行 `uv run ruff check app/server.py tests/test_server.py`，通过。
- 已运行 `uv run pytest tests/test_server.py tests/test_request_client_ip.py`，12 个测试通过。
- 已运行 `uv lock --default-index https://mirrors.cloud.tencent.com/pypi/simple`，未升级依赖版本，`uv.lock` 中不再包含 `files.pythonhosted.org` 或 `https://pypi.org/simple`。
- 已运行 `uv lock --check --default-index https://mirrors.cloud.tencent.com/pypi/simple`，锁文件状态有效。
- 已运行 `uv sync --frozen --no-dev --default-index https://mirrors.cloud.tencent.com/pypi/simple`，生产依赖安装验证通过；该命令会移除本地 dev 依赖，随后已运行 `uv sync --default-index https://mirrors.cloud.tencent.com/pypi/simple` 恢复本地开发依赖。
- 已运行 `docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.prod.yml config --quiet`，通过。
- 尝试运行 `docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.prod.yml build backend` 验证镜像内腾讯云 Debian 源、`tzdata` 安装、UTF-8 默认环境和 BuildKit 依赖缓存，本机 Docker Desktop 未运行，无法连接 `dockerDesktopLinuxEngine`；服务器或 Docker 可用环境仍需执行 backend 镜像构建确认，并观察 `apt-get update` 不再出现 `deb.debian.org`。
- 已运行 `uv run python -m py_compile app\core\encryption_sid.py app\services\encryption.py app\api\encrypted_response.py`，通过。
- 已运行 `uv run pytest tests\test_admin_encryption_api.py tests\test_public_encryption_api.py tests\test_admin_content_api.py tests\test_public_content_api.py tests\test_admin_settings_api.py tests\test_admin_logs_api.py -q`，44 个测试通过；仍存在 FastAPI/Starlette TestClient 与 HTTP 状态常量的上游弃用警告。
- 已运行 `npm.cmd test -- src/api/encryption.test.ts`，1 个前端加密会话测试通过。
- 已运行 `npm.cmd run build`，通过；生产 build 已执行混淆插件，Vite 提示混淆插件耗时较高且主 JS chunk 超过 500 kB。
- 已运行 `npm.cmd ci`，通过，确认新增前端 lock 依赖后 clean install 不再提示 `package.json` 与 `package-lock.json` 不同步。
- 修复 `npm ci` lock 后重新运行 `npm.cmd run build`，通过；仍存在混淆插件耗时和主 JS chunk 超过 500 kB 提示。
- 尝试运行 `docker compose -f deploy\docker-compose.yml -f deploy\docker-compose.prod.yml build nginx` 复验 Docker 内 Linux `npm ci`，本机 Docker Desktop 未运行，无法连接 `dockerDesktopLinuxEngine`；服务器或 Docker 可用环境仍需执行构建确认。
- 已运行 `npm.cmd test -- src/api/encryption.test.ts`，2 个前端加密会话测试通过，覆盖单个协商被取消时共享请求仍继续、public/admin scope 切换后复用 session 会重新写入对应路径 `esid`。
- 已运行 `npm.cmd run build`，通过；构建输出已拆为多个 JS chunk，最大 JS chunk 约 257.50 kB，并生成 `.gz` 预压缩文件供 Nginx `gzip_static` 返回。
- 已运行 `npm.cmd run lint`，通过。
- 已再次运行 `npm.cmd test -- src/api/encryption.test.ts`，2 个前端加密会话测试通过。
- 已再次运行 `npm.cmd run build`，通过；构建输出文件名为纯 hash，生成 `.gz` 预压缩文件，后台工作区动态 chunk 未出现在 `dist/index.html` 初始资源列表中，登录页文本仍保留在入口 chunk。
- 已运行 `uv run ruff check .`，通过。
- 已运行 `uv run pytest tests/test_admin_encryption_api.py tests/test_admin_security.py tests/test_rate_limit_redis_integration.py`，25 个测试通过，2 个 Redis 集成测试因未设置 `BLOG_TEST_REDIS_URL` 跳过；仍存在 FastAPI/Starlette TestClient 上游弃用警告。
- 已运行 `npm.cmd run lint`，通过。
- 已运行 `npm.cmd run build`，通过；生产 build 完成混淆和 `.gz` 预压缩，仍提示混淆插件耗时较高。
- 修复登录 500 后已运行 `uv run pytest tests/test_admin_encryption_api.py -q`，14 个测试通过，覆盖模拟 MySQL naive UTC 时间的登录 capsule 路径；仍存在 FastAPI/Starlette TestClient 上游弃用警告。
- 修复登录 500 后已运行 `uv run ruff check .`，通过。
- 修复登录 500 后已运行 `uv run pytest tests/test_admin_encryption_api.py tests/test_admin_security.py tests/test_rate_limit_redis_integration.py`，25 个测试通过，2 个 Redis 集成测试因未设置 `BLOG_TEST_REDIS_URL` 跳过；仍存在 FastAPI/Starlette TestClient 上游弃用警告。

## 2026-06-20

### 已完成

- 修复公开友链列表不展示头像的问题：`FriendLinkList` 现在会渲染友链 `avatar_url`，未配置头像时使用本地默认头像资源 `/default-avatar.svg`。
- 公开友链头像统一改为圆形展示，并补充移动端响应式布局，避免头像、文本和右侧外链图标在窄屏下挤压错位。
- 新增前端组件测试，覆盖“有头像用配置头像、无头像用默认头像”的回归场景。
- 新增公开头像本地缓存：公开站点资料头像和公开友链头像会在响应中改写为 `/api/public/avatar-cache/{token}` 签名缓存地址，后端保存到 `BLOG_UPLOAD_ROOT/avatar-cache`，默认 1 小时内复用本地文件，过期后由下一次访问触发重新拉取。
- 头像缓存拉取补充 SSRF 与内容边界：token 只能由后端按已配置头像 URL 生成，接口不接受任意 URL 查询；远程拉取前拒绝 localhost、内网、链路本地和保留地址，限制头像大小、图片格式、MIME 与像素数量。
- 前端首页默认头像从 GitHub 外链切换为本地 `/default-avatar.svg`，首页头像和友链头像加载失败时会回落到本地默认头像，避免首屏短暂访问原站头像或出现破图。
- 新增头像缓存配置项 `BLOG_AVATAR_CACHE_TTL_SECONDS`、`BLOG_AVATAR_CACHE_MAX_SIZE_BYTES` 和 `BLOG_AVATAR_CACHE_REQUEST_TIMEOUT_SECONDS`，并同步本地与部署环境变量模板、README、后端 README 和计划书。
- 头像缓存远程拉取已增加失败重试：新增 `BLOG_AVATAR_CACHE_RETRY_ATTEMPTS`，默认失败后重试 2 次；若仍失败且存在旧缓存，会继续回落使用旧缓存。
- 前端首页头像和友链头像已接入 `CachedAvatarImage`，会优先读取浏览器 Cache Storage 中 1 小时内的新鲜头像响应；未命中时再请求后端头像缓存地址并写入前端缓存，失败时回落到本地默认头像。

### 进行中

- 当前公开头像本地缓存功能已完成，等待真实前后端环境复查首页头像和友链头像缓存命中情况。

### 阻塞与风险

- 本次未启动真实后端服务读取线上头像；缓存签名、TTL、SSRF 拒绝、公开响应改写和前端兜底已通过单元测试、lint 和生产构建验证。
- 前端生产构建仍存在既有 Vite 大 chunk 提醒，暂不影响本次头像缓存优化。

### 下一步

- 在本地前后端联调环境下打开 `/` 与 `/links`，使用真实头像 URL 复查首次拉取、本地缓存文件生成、1 小时内复用和移动端列表对齐。

### 验证

- 已运行 `uv run ruff check app/api/public/avatar_cache.py app/api/public/links.py app/api/public/settings.py app/api/dependencies.py app/core/config.py app/services/avatar_cache.py app/services/avatar_cache_fetch.py app/services/avatar_cache_tokens.py app/services/link_records.py app/services/settings.py tests/test_avatar_cache.py tests/test_public_links_api.py tests/test_public_settings_api.py`，通过。
- 已运行 `uv run pytest tests/test_avatar_cache.py tests/test_public_links_api.py tests/test_public_settings_api.py tests/test_link_health.py`，22 个测试通过；仍存在 FastAPI/Starlette TestClient 上游弃用警告。
- 已运行 `npm.cmd test -- CachedAvatarImage FriendLinkList`，4 个组件测试通过。
- 已运行 `npm.cmd run lint`，通过。
- 已运行 `npm.cmd run build`，通过；Vite 仍提示主 chunk 大于 500 kB。

## 2026-06-19

### 已完成

- 基于最新安全审计结论确认本轮修复边界：生产流量默认经 Nginx，后端不直接暴露公网；文件上传、图片上传、友链和站点 URL 通过管理员操作或审核后才进入公开链路。
- 梳理待修复安全项优先级：优先处理公开加密会话应用层限流、公开 RSS/sitemap 高成本 GET 缓存与日志压力、加密信封和 Markdown 正文字段长度上限；随后处理管理员配置 URL 统一校验、友链健康检查 SSRF 防御纵深、上传大小配置一致性和图片像素限制。
- 明确数据库迁移检查要求：本轮修复若新增或修改数据库字段、索引、约束或默认值，必须同步评估并补充 Alembic 迁移脚本；仅调整 Pydantic schema、Service 逻辑、配置示例或 Nginx 模板时不新增迁移。
- 公开加密会话已接入应用层限流和单 IP 活跃会话上限：`backend/app/api/public/encryption.py` 现在会复用后台限流服务，并在 `encryption_sessions` 中记录 `client_ip`，以限制同 IP 的 public scope 活跃 session 数量。
- 新增 Alembic 迁移 `20260619_0007_encryption_session_client_ip.py`，为 `encryption_sessions` 增加 `client_ip` 字段和组合索引 `scope/client_ip/expires_at`，用于公开加密会话活跃上限统计。
- RSS、sitemap 和 robots.txt 已补充 `Cache-Control` / `ETag`；当客户端命中 `If-None-Match` 时返回 `304`，并跳过应用层访问日志写入，减少公开高成本 GET 的重复开销。
- 加密信封和 Markdown 正文已补充业务长度上限：`session_id`、`nonce`、`ciphertext`、`content_md` 都加了最大长度校验，避免解密、JSON、Markdown 渲染和 sanitize 的无界输入。
- 友链与站点相关 URL 已统一校验：友链 URL 只允许 `http/https`，站点导航和站点资料社交入口允许 `http/https/mailto/站内路径`，并在保存与回读时过滤危险协议。
- 友链健康检查已补充 SSRF 防御纵深：会拒绝解析到 localhost、内网、链路本地、multicast、reserved 和 unspecified 地址的目标，并在重定向链路上重复校验。
- 文件上传已统一到 Nginx 的 20m 限制：后端默认/示例上传上限改为 `20971520`，前端上传提示同步改为 20MB，并补充图片像素与 Pillow 解压炸弹防护。
- 补充后端与前端测试：新增公开加密会话限流、公开加密会话活跃上限、feed 304、站点资料 URL 过滤、友链/站点 URL 校验、SSRF 私网拒绝、Markdown/密文长度和图片像素限制回归测试。
- 修复 `asyncmy 0.2.11` 依赖级风险：后端运行依赖切换为 `aiomysql`，`uv.lock`、本地/部署环境示例、Alembic 示例连接串和 README 均改为 `mysql+aiomysql://`；配置层会临时把旧 `mysql+asyncmy://` 前缀归一化到 `aiomysql`，避免本地遗留 `.env` 直接导致启动失败。
- 公开 `content-v1` 加密 GET 已增加业务查询前置会话校验：公开分类、标签、文章、页面、站点资料、友链、站点目录和公开文件列表/短链接口会先验证 public scope 加密会话，缺少或无效 `X-Encryption-Session` 时不再先触发数据库列表、详情或总数查询。
- `client_ip()` 已改为仅信任配置内反向代理：新增 `BLOG_TRUSTED_PROXY_HOSTS`，支持 IP 和 CIDR，只有直接连接来源属于可信代理时才读取 `X-Forwarded-For` / `X-Real-IP`；后端直连会使用连接 IP，降低伪造代理头绕过限流或污染日志的风险。
- 公开访问日志压力已收敛：原先按类型跳过高频成功访问的策略已调整为 `BLOG_ACCESS_LOG_DEDUPE_SECONDS` 短时去重；同一 IP 在窗口内重复 `GET/HEAD` 同一 path 只写入第一条 `access_logs`，不把 query、临时 token 或签名参数纳入去重 key，生产 Redis 可用时使用 Redis `SET NX EX`，否则回落进程内缓存；错误访问、写操作和公开友链申请仍逐条记录，后台短时链接和后台下载等成功 `GET/HEAD` 也遵循同一短时去重策略。
- 公开和后台列表分页已增加统一 `offset` 业务上限：新增 `PAGE_OFFSET_MAX = 10000` 并接入公开内容、公开文件、后台内容、后台文件、后台友链/导航和后台日志列表接口，避免超大 offset 造成深分页压力。
- 按最新部署决策删除仓库内 `deploy/docker-compose.host-nginx.yml`；宿主机 Nginx 场景改为使用服务器本地 `deploy/docker-compose.local.yml` 覆盖文件绑定后端回环端口，避免把机器特定端口策略提交进仓库。
- 继续全量审计后补充管理员刷新令牌边界：`POST /api/admin/auth/refresh` 不再接受 JSON body 中的 `refresh_token`，只读取 HttpOnly Cookie，减少刷新令牌进入前端 JS/请求体日志的兼容面。
- 继续全量审计后补充后台设置和公开站点资料边界：后台设置 `key_name` 增加路径参数格式限制，`value_json` 增加 32KiB 业务体积上限，`site_profile` 保存和公开读取时会截断长字符串、限制碎念/社交链接数量，并过滤不适合图片源的头像协议。
- 继续全量审计后补充上传读取内存边界：后台 multipart 上传现在只读取 `BLOG_UPLOAD_MAX_SIZE_BYTES + 1` 字节并提前返回 413，避免后端被绕过 Nginx 时先把超大文件完整读入内存。
- 修正同 SHA256 上传复用语义：仅当旧文件 active 且可见性、公开列表状态、原始文件名、MIME、扩展名和 alt 文案都与本次上传一致时才复用，避免私有/公开元数据被旧记录“串用”。
- 生产配置新增启动期校验：生产环境 `BLOG_PUBLIC_BASE_URL` 必须是带 host 的 `https://` 绝对地址，防止 RSS、sitemap、robots.txt 和 canonical/签名链接因误配置输出危险或畸形 URL。
- 宿主机 Nginx 维护脚本补齐：`backup_mysql.sh`、`restore_mysql.sh` 和 `upgrade_backend_db.sh` 支持通过 `COMPOSE_EXTRA_FILES` 追加服务器本地覆盖文件，文档已同步 `deploy/docker-compose.local.yml` 示例。
- 前端后台友链和站点导航编辑页的“打开链接”预览按钮新增协议白名单，只允许 `http/https/mailto/站内路径`，未保存的危险协议会降级为 `#`。
- 修复公开 API 反向依赖后台模块的架构问题：新增 `backend/app/api/dependencies.py`、`backend/app/api/encrypted_response.py` 和 `backend/app/api/limits.py` 作为 admin/public 共享 API 层，公开路由不再从 `app.api.admin.*` 引入服务依赖、加密响应或限流工具；后台路由也改为直接引用共享层，`app.api.admin.dependencies` 仅保留后台认证、CSRF、权限和后台专属依赖。
- 拆分公开路由职责：`backend/app/api/public/router.py` 缩减为子路由聚合器，新增 `common.py`、`taxonomy.py`、`posts.py`、`settings.py` 和 `links.py`，分别承载公开共享校验/日志、分类标签、文章页面、站点资料、友链与站点导航逻辑；公开 URL、响应模型和错误码保持不变。
- 拆分 `FileService` 的横向职责：新增 `backend/app/services/file_errors.py`、`file_tokens.py`、`file_uploads.py` 和 `file_storage.py`，分别承载文件异常、临时 token/文章图片 URL 签名、上传校验/文件头/图片尺寸、存储路径/缩略图/引用校验；`backend/app/services/files.py` 缩减为文件用例编排，并保留原公开导入出口兼容现有 API 和测试。
- 公开读取接口已引入 Service read model 边界：新增 `backend/app/services/content_read_models.py` 和 `file_read_models.py`，公开文章列表/详情、公开页面、公开分类标签和公开文件列表由 Service 返回只读 DTO，API 层不再直接依赖这些公开链路的 ORM 模型字段；文章图片渲染仍通过公开文章 detail read model 提供引用校验所需正文摘要字段。
- Service 更新入口已改为显式命令对象：新增 `backend/app/services/update_commands.py`，`ContentService`、`LinkService` 和 `LinkGroupService` 的更新方法改为接收 `UpdatePostCommand`、`UpdatePageCommand`、`UpdateFriendLinkCommand`、`UpdateSiteNavItemCommand`、`UpdateFriendLinkGroupCommand` 和 `UpdateSiteNavGroupCommand`，保留 PATCH 未传字段不更新、显式 `null` 清空字段的语义，并移除业务更新中的 `dict + setattr` 模式。
- 后台链接路由已按资源职责拆分：`backend/app/api/admin/links.py` 缩减为聚合器，新增 `links_common.py`、`link_groups.py`、`friend_links.py` 和 `site_nav.py`，分别承载共享加密/校验/异常/audit helper、分组 CRUD、友链 CRUD/审核和站点导航 CRUD；原 `/api/admin/friend-link-groups`、`/site-groups`、`/friend-links`、`/site-items` URL 和响应保持不变。
- 后台文章和页面编辑状态已从路由组件抽出：新增 `useAdminPostEditor` 和 `useAdminPageEditor`，将列表查询、分页、选中态、表单态、保存/发布 mutation、预览状态和缓存失效收敛到 feature hook，`AdminPostsPage` 与 `AdminPagesPage` 只保留页面编排和 JSX。
- API 共享依赖缓存已从模块全局状态迁移到 `FastAPI app.state`：新增 `backend/app/api/state.py`，在 `create_app()` 初始化访问日志去重 backend 和限流服务，dependency 按配置签名从当前 app state 懒加载，避免多 app 实例、测试覆盖或热切换配置时复用错误全局实例。
- 前端重复分页、查询页码和空字符串归一化已抽为共享工具：新增 `usePagedItems`、`useQueryPage` 和 `utils/formText.ts`，后台文件/日志/文章/页面/友链/站点导航与公开文件/友链/站点/文章归档复用统一分页和 page query 逻辑，移除多处局部 `parsePage`、`emptyToNull/nullableText` 和手写 `safeListPage + slice`。
- 后台设置页状态和表单转换已从路由组件抽出：新增 `siteProfileForm.ts` 和 `useAdminSiteProfileEditor`，将站点资料加载、表单归一化、分区状态、保存 mutation 和缓存失效移入 settings feature；`AdminSettingsPage` 缩减为页面布局、表单 JSX 和预览渲染。
- 后台友链和站点导航面板状态职责已抽出：新增 `useAdminFriendLinksEditor`、`useAdminSiteNavEditor` 和 `siteNavForm.ts`，将列表查询、分页、选中态、表单态、保存/审核 mutation、缓存失效和表单转换移入 links feature hook；面板文件保留 JSX 编排和展示逻辑。
- 后端管理端读取边界已收敛到 Service read model：内容与文件服务新增管理端 DTO/read 方法，日志服务返回只读日志 DTO，设置服务新增后台设置 DTO 和公开站点资料 DTO；后台内容、文件、日志、设置 API 不再直接从 ORM/record 自行扫字段，公开站点资料清洗也从路由搬入 `SettingService`。
- 前后端类型手写镜像已补充契约测试：新增 `backend/tests/test_frontend_contract.py`，按字段名、可空性、数组和对象形状校验后端 Pydantic 响应 schema 与前端 `features/*/types.ts` 的主要响应类型，降低后续手写类型漂移风险。
- 全局 CSS 已按职责拆分：`frontend/src/index.css` 改为聚合导入，新增 `frontend/src/styles/base.css`、`public.css`、`prose.css`、`components.css`、`admin.css`、`forms.css` 和 `responsive.css`，保持原有规则顺序和视觉行为不变。
- 修复宿主机 Nginx + Docker 后端场景下访问日志 IP 易显示为 Docker 网关的问题：`client_ip()` 在可信代理连接下会从 `X-Forwarded-For` 右侧开始跳过可信代理，取第一个非可信客户端 IP，避免简单取最左值被伪造头污染；部署示例将 `BLOG_TRUSTED_PROXY_HOSTS` 调整为 Docker bridge CIDR 示例，并补充 `172.23.0.1` 类网关地址的配置说明。
- P1 上传静态暴露已修复：删除 Compose 内置 Nginx 的 `/uploads/` 静态 location、删除 nginx 服务对 `/data/blog/uploads/public` 的只读挂载，并移除 nginx 镜像内上传目录创建；README、部署 README 和计划书同步明确上传目录不能挂到 Nginx 静态目录，公开文件、文章图片和后台预览必须继续走后端签名接口。该修复不涉及数据库迁移。
- 高优先级文章资源加载浪费已修复：公开文章、页面、归档和分类/标签查询会透传 React Query 的 `AbortSignal`，切换页面时会取消仍在等待的数据请求；`MathHtml` 会先在离线 `template` 中改写 `/api/...` 资源地址再插入 DOM，并在卸载或内容切换时移除 `img/iframe/video/audio` 的加载源，减少无效带宽消耗。
- 文章资源临时 token 已支持浏览器缓存复用：文章正文图片、封面缩略图和后台预览图片的签名 URL 会在半个有效期时间窗内保持稳定，响应增加 `Cache-Control: private, max-age=..., immutable`、`ETag` 和 `X-Content-Type-Options: nosniff`；同一文件在时间窗内重复访问可命中浏览器缓存，过期后仍会自动换签名。
- P2 RSS/sitemap 高成本 GET 已收敛：最近渲染的 RSS 和 sitemap 会短时缓存在应用进程内，缓存未过期时可在业务查询和 XML 渲染前处理 `If-None-Match` 并直接返回 `304`；缓存命中 `200` 仍保留访问日志，缓存命中 `304` 继续跳过访问日志。
- P2 公开站点跳转写放大已收敛：`/api/public/site-items/{item_id}/visit` 会先只读确认公开站点项，再用现有 Redis/内存去重后端按 `IP + item_id` 和 `BLOG_ACCESS_LOG_DEDUPE_SECONDS` 短窗口判断是否递增点击计数、写访问日志；窗口内重复访问仍正常返回 `302`，但不重复写 `click_count` 和 `access_logs`，访问日志不再记录 `click_count/open_target` 明细。
- P2 日志保留清理任务已补齐：新增 `cleanup-logs` CLI、`blog-cleanup-logs.service/timer`、日志保留 Service 和四张日志表按 `created_at` 批量删除能力；默认访问日志保留 30 天，审计/登录/安全事件保留 180 天，每张表单次最多删除 5000 条，天数传 `0` 可跳过对应表。新增 Alembic 迁移 `20260619_0008_log_retention_indexes.py`，为 `audit_logs`、`login_logs` 和 `security_events` 补 `created_at` 索引，`access_logs` 已有索引。
- P2 公开友链申请 URL/域名去重和待审上限已补齐：公开申请入口改用 `create_public_friend_link_application()`，会规范化 URL、拒绝与现有 `pending/healthy` 友链重复的 URL，并限制全站待审数量和同域待审数量；公开申请成功日志不再记录申请 name/url 明细。新增 Alembic 迁移 `20260619_0009_friend_link_status_index.py`，为 `friend_links.status` 补查询索引；未添加 URL 唯一约束，避免历史重复数据阻塞迁移。
- P3 后台 `/api/admin/auth/me` 已前置校验加密会话：新增 `EncryptedCurrentAdminUserDependency`，会先验证 admin scope 的 `sensitive-v1` session，再解析 Access Token 和查询当前用户；缺少或无效 `X-Encryption-Session` 不再触发认证查询。该修复不涉及数据库迁移或服务器环境变量。
- P3 logout 刷新令牌边界已收敛：`POST /api/admin/auth/logout` 不再声明或读取请求体中的 `refresh_token`，只从 HttpOnly `blog_admin_refresh` Cookie 读取并吊销；请求体里携带的 token 会被忽略。该修复不涉及数据库迁移或服务器环境变量。
- P3 公开 href 敏感路径边界已收敛：统一 URL validator 会拒绝公开站内链接指向 `/admin` 和 `/api/admin` 管理入口，前端后台友链/站点导航的未保存链接预览也同步降级危险站内路径为 `#`。该修复不涉及数据库迁移或服务器环境变量。
- P3 访问日志策略漂移已修正：删除后端配置中已不再使用的 `access_log_skip_types` 字段和测试假配置残留，文档统一以 `BLOG_ACCESS_LOG_DEDUPE_SECONDS` 短时去重为准。该修复不涉及数据库迁移；生产不需要新增配置，若曾设置旧 `BLOG_ACCESS_LOG_SKIP_TYPES` 可删除。
- P3 访问日志和审计日志 payload 已最小化：公开访问日志不再写入列表数量、limit/offset、slug、文件名、MIME 或临时链接过期时间；后台审计日志会在写入和读取时按 allowlist 清洗，只保留状态类摘要与 `changed_fields`，过滤标题、slug、URL、文件名、MIME、完整设置值和旧历史 payload 中的敏感字段；登录限流安全事件不再记录具体用户名。该修复不涉及数据库迁移或新增服务器配置。
- P4 后台日志页已改为后端真分页：前端不再固定拉每类前 50 条后本地分页，而是按当前 tab 和页码请求 `limit=pageSize+1`、`offset=page*pageSize`，用额外一条探测是否还有下一页；日志超过 50 条时可继续翻页。该修复不涉及数据库迁移或服务器配置。
- P4 文件服务返回边界已显式化：删除 `FileWithUsage.__getattr__` 动态代理，文件列表、上传和删除用例直接返回 `AdminFileRead`，API 层不再依赖“半 ORM、半 DTO”的隐式属性透传。该修复不涉及数据库迁移或服务器配置。
- P4 前端自动化测试基础已补齐：新增 Vitest、Testing Library 和 jsdom，提供 `npm.cmd test`，并补充 URL 白名单、分页纯函数和后台日志 API `limit/offset` 参数测试，先覆盖本轮安全与分页回归点。该修复不涉及数据库迁移或服务器配置。
- P4 前端 CSS 大文件已继续拆分：`public.css`、`forms.css`、`admin.css` 和 `base.css` 改为职责聚合入口，新增 public、forms、admin、base 分层 CSS 文件；当前 `frontend/src/styles` 下已无 400 行以上 CSS 文件。该修复不涉及数据库迁移或服务器配置。
- P4 `FileService` 大文件已继续拆分：新增 `file_downloads.py` 承载公开/后台下载、文章图片渲染、缩略图和预览访问策略，新增 `file_maintenance.py` 承载软删除文件清理与孤儿文件扫描；`files.py` 降到 379 行，保留文件用例编排和对外兼容导出。该修复不涉及数据库迁移或服务器配置。
- P4 `LogService` 大文件已继续拆分：新增 `access_log_dedupe.py` 承载访问日志短时去重后端和 Redis/内存策略，新增 `log_sanitizers.py` 承载日志 JSON allowlist 清洗；`logs.py` 降到 316 行，并通过 `__all__` 保持旧导入路径兼容。该修复不涉及数据库迁移或服务器配置。
- P4 `ContentService` 大文件已继续拆分：新增 `content_commands.py`、`content_errors.py`、`content_protocols.py` 和 `content_post_helpers.py`，分别承载内容命令对象、异常、Repository 协议和文章文件引用/发布时间/标签归一化 helper；`content.py` 降到 380 行，并通过 `__all__` 保持旧导入路径兼容。该修复不涉及数据库迁移或服务器配置。
- P4 `LinkService` 大文件已继续拆分：新增 `link_commands.py`、`link_constants.py`、`link_errors.py`、`link_protocols.py`、`link_records.py` 和 `link_url.py`，分别承载链接命令、常量、异常、Repository 协议、只读记录和友链 URL 规范化；`links.py` 降到 381 行，旧的 `app.services.links` 具名导入保持兼容。该修复不涉及数据库迁移或服务器配置。
- P4 后台内容路由已按资源职责拆分：`backend/app/api/admin/content.py` 缩减为聚合器，新增 `content_common.py`、`content_posts.py` 和 `content_pages.py`，分别承载内容加密/权限/校验 helper、文章 CRUD/预览/发布、页面 CRUD；原 `/api/admin/posts`、`/api/admin/pages` URL、权限和加密响应契约保持不变。该修复不涉及数据库迁移或服务器配置。
- P4 内容 Repository 已按查询职责拆分：新增 `content_public.py` 承载公开文章、公开页面、feed、分类和标签查询 mixin，新增 `content_helpers.py` 承载标签归一化、slug 生成、公开文章过滤和 taxonomy 映射 helper；`content.py` 降到 247 行，Repository 对外方法签名和返回形状保持不变。该修复不涉及数据库迁移或服务器配置。
- P4 RSS/sitemap 路由已按职责拆分：`feeds.py` 缩减为公开端点编排，新增 `feed_cache.py` 承载短时缓存、ETag 和 Cache-Control 响应，新增 `feed_renderers.py` 承载 RSS、sitemap、robots.txt XML/文本渲染；公开 URL、缓存头、304 短路和访问日志策略保持不变。该修复不涉及数据库迁移或服务器配置。
- P4 `FileService` 剩余体量已继续收敛：新增 `file_access.py` 承载临时文件访问 DTO，新增 `file_protocols.py` 承载文件 Repository 协议；`files.py` 降到 352 行，旧的 `app.services.files` 具名导入保持兼容。该修复不涉及数据库迁移或服务器配置。
- P4 前台文章归档页已按展示职责拆分：新增 `TaxonomyFilters.tsx` 承载分类/标签筛选与更多弹窗，新增 `archiveHelpers.ts` 承载归档标题、SEO path 和筛选文案 helper；`PublicPostArchivePage.tsx` 降到 153 行，只保留数据查询、SEO 和页面编排。该修复不涉及数据库迁移或服务器配置。
- P4 后台文件路由已按访问职责拆分：`backend/app/api/admin/files.py` 缩减为聚合器，新增 `files_common.py` 承载权限/表单/响应/下载日志 helper，新增 `file_management.py` 承载列表、上传、删除和临时 URL，新增 `file_access.py` 承载后台下载、预览和缩略图；原 `/api/admin/files*` URL、权限和响应契约保持不变。该修复不涉及数据库迁移或服务器配置。
- 修复生产 Linux 镜像 `npm ci` 锁文件缺口：`frontend/package-lock.json` 补齐 `@napi-rs/wasm-runtime` 在 Linux/optional 依赖解析时需要的顶层 `@emnapi/core@1.11.1` 和 `@emnapi/runtime@1.11.1` 条目；同时在 `AGENT.md` 明确后续前端依赖变更必须考虑 Linux 镜像内 `npm ci`，避免 Windows 本地通过但 Docker 构建失败。
- 修复后台日志分页总页数显示：四类后台日志列表接口现在返回真实 `total`，前端日志页改为每页请求 10 条并使用真实总数计算“第 X / Y 页”；日志页即使只有一页也会显示分页条，且当日志清理导致当前页越界时会自动回到最后一页。该修复不涉及数据库迁移或服务器配置。
- 优化后台文件上传选择控件：文件上传表单不再展示浏览器默认 `input[type=file]` 框，改为与后台表单系统一致的自定义选择区域，包含上传图标、选择/重新选择操作、文件名、大小和 MIME 摘要，并补充窄屏换行样式。该修复不涉及数据库迁移或服务器配置。
- 修复移动端笔刷选区效果：`SelectionHighlight` 不再因 `(pointer: fine)` 只在桌面启用，移动端触摸选区会通过 `selectionchange`、`touchend/touchcancel` 和 `visualViewport` 滚动/缩放事件重新计算笔刷覆盖层；选区透明样式也改为组件启用时全端生效，同时保留输入框、文本域和隐藏元素的原生选区背景。该修复不涉及数据库迁移或服务器配置。
- 还原前台导航栏 Liquid Glass 试验提交：通过 `git revert` 回退 `fb17194`、`4761f22` 和 `968544a` 三个导航玻璃折射相关提交，删除 `LiquidGlassFilter` 和 `public-nav-glass.css`，公开导航恢复到此前毛玻璃效果。该还原不涉及数据库迁移、服务器环境变量或 Nginx 配置。
- 继续全量审计当前代码：复查公开入口、后台认证/CSRF/加密会话、文件上传下载、日志写入、URL/跳转、SSRF 防御、部署暴露面、前端危险 sink、查询取消、测试覆盖和工程体量；本轮只写入审计结果，未修改业务代码。
- 本轮再次按 CTF/红队思路进行只读审计，新增后台登录限流、认证时序、临时 token 长度、友链健康检查 DNS rebinding、前端加密协商取消链路、Markdown 外链资源和测试体量等待修复项；除更新本进度文件外未修改业务代码。
- P2 后台登录限流与账号枚举时序问题已修复：登录入口新增 IP 级总限流，再保留 IP+用户名组合限流，避免随机用户名绕过；内存限流器增加 key 容量上限，降低 Redis 不可用回落内存时的一次性 key 写放大；认证服务对不存在用户使用固定 dummy Argon2 hash 校验，减少用户名存在性时序差异。该修复不涉及数据库字段、索引或服务器环境变量变化，不需要新增 Alembic 迁移。
- P2 临时访问 token 和加密 session header 长度上限已补齐：公开下载 token、文章图片 token、后台预览 token 统一限制到 2048 字符以内，`X-Encryption-Session` 头与加密信封 `session_id` 一样限制到 128 字符以内，超长值会在进入 HMAC/base64/数据库比较前被拒绝。该修复不涉及数据库字段、索引或服务器环境变量变化，不需要新增 Alembic 迁移。
- P3 友链健康检查 DNS rebinding 防御已补齐：健康检查先解析并校验目标地址，再固定连接到已校验 IP，同时保留原始 Host/SNI；重定向目标会重新解析和校验，避免“检查时公网、连接时内网”的 TOCTOU/重绑定绕过。该修复不涉及数据库字段、索引或服务器环境变量变化，不需要新增 Alembic 迁移。
- P3 前端加密会话协商取消链路已修复：共享的 `pendingSessions` 不再绑定某个页面请求的 `AbortSignal`，单个页面切换只取消自己的等待结果，不会 abort 同 scope 下仍在复用的底层协商；新增回归测试覆盖首个调用 abort 后第二个调用继续成功的场景。该修复不涉及数据库字段、索引或服务器环境变量变化，不需要新增 Alembic 迁移。
- P3 Markdown 正文外链图片策略已收紧：`MarkdownRenderer` 对 `img[src]` 单独校验，只允许站内 `/api/public/posts/{slug}/files/{id}/render` 文章资源路径，外部 `http/https`、协议相对 URL 和其他站内路径都会在渲染阶段剥离 `src`；普通链接仍保留 `http/https/mailto` 白名单。该修复不涉及数据库字段、索引或服务器环境变量变化，不需要新增 Alembic 迁移；历史已保存 `content_html` 需要重新保存内容才会被重渲染清理。
- P4 `client_ip()` 代理头格式校验已补齐：可信代理场景下 `X-Real-IP` 只有合法 IP 才会被采用，无效值回退连接 IP；`X-Forwarded-For` 会先过滤非法片段，且当链路里只剩可信代理 IP 时不再返回代理地址，而是继续回退到合法 `X-Real-IP` 或连接 IP，避免非 IP 字符串污染限流和日志 key。该修复不涉及数据库字段、索引或服务器环境变量变化，不需要新增 Alembic 迁移。
- P4 访问日志短时去重文档口径已同步：确认当前实现按用户此前确定的 `IP + method + path` 短窗口策略处理所有成功 `GET/HEAD`，包括后台短时链接和后台文件下载；错误、写操作和公开友链申请仍逐条记录。已同步 `backend/README.md` 与本进度文件，不改运行逻辑、不涉及数据库迁移或服务器配置。
- P4 大体量测试文件已按领域拆分：`test_public_content_api.py` 拆出公开加密、feed/SEO、公开链接和公开设置测试，原文件从 1421 行降到 377 行；`test_admin_links_api.py` 拆出分组和站点导航测试，原文件从 893 行降到 151 行；`test_admin_files_api.py` 拆出公开文件、后台文件访问和文章图片测试，原文件从 865 行降到 165 行；共享 fake/override 收敛到 helper 模块。该调整不改业务逻辑、不涉及数据库迁移或服务器配置。
- 本轮待修复项收尾全量验证已完成：后端 lint/pytest、Alembic SQL、前端 lint/test/build 和 Compose 配置展开均通过；当前待修复清单已清空。
- 已按项目分支规则将 `dev` 快进合并到 `main` 并推送，`dev`、`main`、`origin/dev` 和 `origin/main` 当前均指向同一收尾提交。服务器侧可按发布流程拉取 `main` 后重新构建后端与前端静态产物。
- P2 日志字段长度边界已修复：新增统一日志字段裁剪 helper，`LogService` 写入 access/audit/security 日志、`AuthService` 写入登录日志前都会按数据库列宽截断 `ip`、`path` 和 `user_agent`，避免超长 UA、异常代理头或长路径让日志记录本身触发数据库错误。该修复不涉及数据库字段变化，不需要新增 Alembic 迁移。
- P2 后台加密 GET 前置会话校验已补齐：新增后台 `content-v1` / `sensitive-v1` 加密 session 预校验 dependency，内容、页面、文件列表/临时链接、友链、站点导航、设置和日志的加密 GET 会在业务列表、详情、计数或临时链接创建前先验证 `X-Encryption-Session`。该修复不涉及数据库迁移或服务器环境变量。
- P3 后台加密会话单 IP 活跃上限已补齐：`/api/admin/encryption/sessions` 现在会向 `EncryptionSessionManager` 传入后台 scope 的活跃 session 上限，超过阈值返回 `429` 并写入 `security_events`；新增 `BLOG_ADMIN_ENCRYPTION_SESSION_ACTIVE_LIMIT_PER_IP`，默认 `10`，已同步本地/部署 env 示例、README 和计划文档。该修复不涉及数据库迁移。
- P3 WebP 上传阶段尺寸读取已补齐：`read_image_size()` 对 `image/webp` 使用 Pillow 在 warning-as-error 模式下读取宽高，并复用现有单边和总像素限制；无效 WebP 或解压炸弹警告会在上传校验阶段转为文件类型错误。该修复不涉及数据库迁移或服务器配置。
- P3 站点导航 `icon_url` 校验边界已修复：`SiteNavItemCreateRequest` 和 `SiteNavItemUpdateRequest` 的 `url` 继续使用公开 href validator，`icon_url` 改用公开图片源 validator，只允许 `http/https/站内公开路径`，不再允许 `mailto:` 进入前端 `<img src>`。该修复不涉及数据库迁移或服务器配置。
- P3 前端公开非文章查询取消链路已补齐：底层 `apiGet` / `apiPost` 会把 `AbortSignal` 传入 fetch，加密会话协商 fetch 也接收 signal；公开文件、友链、站点目录、站点资料 API 以及对应页面/SEO/标题查询会透传 React Query 的 signal，切换页面时可取消仍在等待的公开请求。该修复不涉及数据库迁移或服务器配置。
- P4 文章分类/标签请求单项长度上限已补齐：`category_names` 和 `tag_names` 的数组元素在 Pydantic schema 层限制为 1 到 64 字符，和 Service/Repository 的 taxonomy 名称归一化上限保持一致，避免超长单项进入业务层。该修复不涉及数据库迁移或服务器配置。
- P4 FastAPI 根路径环境信息已最小化：`GET /` 只返回 `service` 和 `version`，不再返回 `environment`，降低后端端口误暴露时的环境信息泄露面。该修复不涉及数据库迁移或服务器配置。
- P4 前端页面和面板体量已收敛：后台日志浏览器抽为 `AdminLogBrowser`，后台文件上传表单抽为 `AdminFileUploadPanel`，`AdminLogsPage` 和 `AdminFilesPage` 回到页面编排职责；当前 `frontend/src` 下未发现 400 行以上源码文件。该重构不涉及数据库迁移或服务器配置。

### 待修复清单

- 当前待修复清单已清空。

### 进行中

- 本轮待修复清单已处理完成，全量验证已通过，`dev` 已合并并推送到 `main`。

### 阻塞与风险

- 今日新增的 `encryption_sessions.client_ip`、日志保留索引和友链状态索引需要生产库执行 Alembic 迁移到 head；当前最新迁移为 `20260619_0009_friend_link_status_index.py`。
- 上传上限已从 30MB 收敛到 20MB，服务器上的后端环境变量需要同步为 `BLOG_UPLOAD_MAX_SIZE_BYTES=20971520`，否则会与 Nginx 配置不一致。
- 本次依赖切换需要服务器真实 `deploy/env/backend.env` 同步改为 `BLOG_DATABASE_URL=mysql+aiomysql://...`；代码会临时兼容旧 `mysql+asyncmy://` 前缀，但不建议生产长期保留旧写法。
- 宿主机 Nginx 反代场景需要设置 `BLOG_TRUSTED_PROXY_HOSTS` 为后端看到的宿主机/网关直连 IP 或 CIDR；若日志里显示 `172.23.0.1` 这类 Docker 网关地址，服务器真实 `backend.env` 可填 `BLOG_TRUSTED_PROXY_HOSTS=["172.16.0.0/12"]` 或只填实际网关 IP。
- 生产环境现在会强制校验 `BLOG_PUBLIC_BASE_URL` 为 `https://` 绝对地址；服务器真实 `backend.env` 不能再使用 `http://`、相对路径或占位值。
- 访问日志和公开站点跳转去重窗口可通过 `BLOG_ACCESS_LOG_DEDUPE_SECONDS=60` 显式配置；不配置时默认 60 秒，生产 Redis 已启用时会复用 `BLOG_REDIS_URL`。
- 本机 ignored 的 `deploy/env/backend.env` 仍可能保留旧连接串，`docker compose config` 只能证明配置展开语法有效；生产发布前必须按上面的真实 env 项显式更新。
- P1 修复会影响服务器 Nginx/Compose 部署：如果服务器宿主机 Nginx 手动配置了 `/uploads/` 或等价 alias，需要同步删除；如果使用 Compose 内置 Nginx，需要重建 nginx 镜像并重新展开 Compose 配置。
- 本次文章资源中断加载和签名缓存修复不涉及数据库字段、索引或约束变化，不需要新增 Alembic 迁移；也没有新增、删除或改名服务器环境变量。部署侧只需要发布新的后端代码和前端静态构建产物。
- 本机 Docker Desktop 当前未运行，无法在本地直接执行 `node:24-alpine` 容器内 `npm ci`；本次已按服务器报错补齐 Linux optional 依赖 lock 条目，并在 Windows 本地通过 `npm.cmd ci --ignore-scripts`、lint 和 build 验证。服务器重新拉取后仍需重跑 `docker compose ... build nginx` 确认。
- 本次前台导航还原只影响前端静态资源，不涉及数据库字段、Alembic 迁移、后端环境变量或 Nginx 配置；服务器发布时重新构建并复制最新前端静态产物即可。
- 本次后台加密会话活跃上限新增 `BLOG_ADMIN_ENCRYPTION_SESSION_ACTIVE_LIMIT_PER_IP`，默认值为 `10`；服务器可不配置并使用默认值，但建议在真实 `deploy/env/backend.env` 显式填入 `BLOG_ADMIN_ENCRYPTION_SESSION_ACTIVE_LIMIT_PER_IP=10`，方便后续调参和排障。

### 下一步

- 下一步在已部署服务器按发布流程拉取 `main`，重新构建后端和前端静态产物，执行 Alembic 到 head，并复核 `/api/health`、后台登录、公开文章资源缓存、日志 IP 和访问日志短时去重效果。

### 验证

- 本轮追加只读审计已运行 `rg` 扫描限流 key、认证时序、临时 token/header 长度、SSRF 解析与跳转、Markdown sanitize、前端危险 sink、AbortSignal、依赖配置、部署端口和源码/测试体量；新增问题已写入“待修复清单”。
- 本轮追加已运行 `npm.cmd audit --json` 和 `npm.cmd audit --omit=dev --json`，前端生产依赖与全量依赖均为 0 个已知漏洞。
- 本轮追加已运行 `docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.prod.yml config --quiet`，Compose 配置可展开。
- 本轮追加未运行 `pip-audit`，避免再次触发本机杀软对 Python 审计工具缓存的误报；未运行 pytest/lint/build，因为本次按要求只更新审计文档、未修改业务代码。
- P2 后台登录限流与时序修复后已运行 `uv run ruff check app/api/admin/auth.py app/services/auth.py app/services/rate_limit.py tests/test_auth_service.py tests/test_rate_limit.py tests/test_admin_encryption_api.py`，通过。
- P2 后台登录限流与时序修复后已运行 `uv run pytest tests/test_auth_service.py tests/test_rate_limit.py tests/test_admin_encryption_api.py tests/test_rate_limit_redis_integration.py`，25 个测试通过，2 个 Redis 集成测试因未设置 `BLOG_TEST_REDIS_URL` 跳过；仍存在 1 个 FastAPI/Starlette TestClient 上游弃用警告。
- P2 token/header 长度上限修复后已运行 `uv run ruff check app/api/encrypted_response.py app/api/public/files.py app/api/admin/files_common.py app/schemas/files.py tests/test_admin_files_api.py tests/test_admin_encryption_api.py`，通过。
- P2 token/header 长度上限修复后已运行 `uv run pytest tests/test_admin_files_api.py tests/test_admin_encryption_api.py`，30 个测试通过；仍存在 5 个 FastAPI/Starlette 上游弃用警告。
- P3 友链健康检查 DNS rebinding 修复后已运行 `uv run ruff check app/tasks/links.py tests/test_link_health.py`，通过。
- P3 友链健康检查 DNS rebinding 修复后已运行 `uv run pytest tests/test_link_health.py`，5 个测试通过。
- P3 前端加密会话协商取消链路修复后已运行 `npm.cmd run lint -- src/api/encryption.ts src/api/encryption.test.ts`，通过。
- P3 前端加密会话协商取消链路修复后已运行 `npm.cmd test`，4 个测试文件 7 个测试通过。
- P3 前端加密会话协商取消链路修复后已运行 `npm.cmd run build`，通过；Vite 仍提示单个主 chunk 超过 500 kB 的既有体积告警。
- P3 Markdown 正文外链图片策略收紧后已运行 `uv run ruff check app/providers/markdown.py tests/test_markdown_provider.py`，通过。
- P3 Markdown 正文外链图片策略收紧后已运行 `uv run pytest tests/test_markdown_provider.py`，7 个测试通过。
- P3 Markdown 正文外链图片策略收紧后已运行 `uv run ruff check tests/test_content_service.py tests/test_public_content_api.py tests/test_admin_content_api.py`，通过。
- P3 Markdown 正文外链图片策略收紧后已运行 `uv run pytest tests/test_content_service.py tests/test_public_content_api.py tests/test_admin_content_api.py`，45 个测试通过；仍存在 FastAPI/Starlette TestClient 上游弃用警告。
- P4 `client_ip()` 代理头格式校验修复后已运行 `uv run ruff check app/core/request.py tests/test_request_client_ip.py`，通过。
- P4 `client_ip()` 代理头格式校验修复后已运行 `uv run pytest tests/test_request_client_ip.py`，8 个测试通过。
- P4 访问日志短时去重文档口径同步后已运行 `rg "后台短时链接|后台下载|逐条记录|短时去重|BLOG_ACCESS_LOG_DEDUPE_SECONDS" README.md backend/README.md PROJECT_PLAN.md PROJECT_PROGRESS.md`，确认文档统一描述为成功 `GET/HEAD` 按 IP、方法和 path 短时去重，错误和写操作逐条记录。
- P4 大体量测试文件拆分后已运行 `uv run ruff check tests/test_public_content_api.py tests/test_public_encryption_api.py tests/test_public_feeds_api.py tests/test_public_links_api.py tests/test_public_settings_api.py tests/public_content_api_helpers.py tests/test_admin_links_api.py tests/test_admin_link_groups_api.py tests/test_admin_site_nav_api.py tests/admin_links_api_helpers.py tests/test_admin_files_api.py tests/test_public_files_api.py tests/test_admin_file_access_api.py tests/test_post_file_images_api.py tests/admin_files_api_helpers.py`，通过。
- P4 大体量测试文件拆分后已运行 `uv run pytest tests/test_public_content_api.py tests/test_public_encryption_api.py tests/test_public_feeds_api.py tests/test_public_links_api.py tests/test_public_settings_api.py tests/test_admin_links_api.py tests/test_admin_link_groups_api.py tests/test_admin_site_nav_api.py tests/test_admin_files_api.py tests/test_public_files_api.py tests/test_admin_file_access_api.py tests/test_post_file_images_api.py`，66 个测试通过；仍存在 FastAPI/Starlette TestClient、HTTP 状态常量和 per-request cookies 的上游弃用警告。
- P4 大体量测试文件拆分后已运行测试文件体量扫描，三个待修复目标文件分别降为 `test_public_content_api.py` 377 行、`test_admin_links_api.py` 151 行、`test_admin_files_api.py` 165 行。
- 本轮待修复项收尾后已运行 `uv run ruff check .`，通过。
- 本轮待修复项收尾后已运行 `uv run pytest`，226 个测试通过、2 个 Redis 集成测试因未设置 `BLOG_TEST_REDIS_URL` 跳过；仍存在 7 个 FastAPI/Starlette 上游弃用警告。
- 本轮待修复项收尾后已运行 `uv run alembic upgrade head --sql`，可正常生成从空库到 `20260619_0009` 的 MySQL 迁移 SQL。
- 本轮待修复项收尾后已运行 `npm.cmd run lint`，通过。
- 本轮待修复项收尾后已运行 `npm.cmd test`，4 个测试文件 7 个测试通过。
- 本轮待修复项收尾后已运行 `npm.cmd run build`，通过；Vite 仍提示单个主 chunk 超过 500 kB 的既有体积告警。
- 本轮待修复项收尾后已运行 `docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.prod.yml config --quiet`，通过。
- 本轮待修复项收尾后已执行 `git merge --ff-only dev` 并推送 `main`；随后切回 `dev` 并确认 `dev`、`main`、`origin/dev`、`origin/main` 均包含收尾提交。
- 本轮按 CTF/红队思路执行只读静态审计，覆盖公开入口、后台认证/会话、文件上传下载、URL/跳转、日志写入、部署暴露面、Markdown/前端危险 sink、配置漂移和工程体量；除写入 `PROJECT_PROGRESS.md` 外未修改业务代码。
- 本轮未运行 `pip-audit` 等依赖扫描命令，避免再次触发本机杀软对审计工具缓存的误报；未启动本地前后端服务。
- 本轮继续全量审计已运行 `rg` 静态扫描危险调用、路由写操作、SQLAlchemy 查询、前端 sink、事件监听、AbortSignal、文件体量和测试覆盖；未发现命令执行、用户输入拼接原生 SQL、静态上传目录重新暴露或 token/cookie 写入 localStorage/sessionStorage。
- 本轮继续全量审计已确认 `backend/migrations/versions/__pycache__` 只是本地 ignored 产物，未被 Git 追踪。
- 本轮继续全量审计已运行 `uv run ruff check .`，通过。
- 本轮继续全量审计已运行 `uv run pytest`，210 个测试通过，2 个 Redis 集成测试因未设置 `BLOG_TEST_REDIS_URL` 跳过；仍存在 7 个 FastAPI/Starlette 上游弃用警告。
- 本轮继续全量审计已运行 `npm.cmd run lint`，通过。
- 本轮继续全量审计已运行 `npm.cmd test`，3 个测试文件 6 个测试通过。
- 本轮继续全量审计已运行 `docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.prod.yml config --quiet`，通过。
- 日志字段长度修复后已运行 `uv run ruff check app/services/log_sanitizers.py app/services/logs.py app/services/auth.py tests/test_log_service.py tests/test_auth_service.py`，通过。
- 日志字段长度修复后已运行 `uv run pytest tests/test_log_service.py tests/test_auth_service.py`，20 个测试通过。
- 后台加密 GET 前置校验修复后已运行 `uv run ruff check app/api/admin/dependencies.py app/api/admin/content_posts.py app/api/admin/content_pages.py app/api/admin/file_management.py app/api/admin/friend_links.py app/api/admin/link_groups.py app/api/admin/site_nav.py app/api/admin/settings.py app/api/admin/logs.py tests/test_admin_content_api.py tests/test_admin_files_api.py tests/test_admin_links_api.py tests/test_admin_settings_api.py tests/test_admin_logs_api.py`，通过。
- 后台加密 GET 前置校验修复后已运行 `uv run pytest tests/test_admin_content_api.py tests/test_admin_files_api.py tests/test_admin_links_api.py tests/test_admin_settings_api.py tests/test_admin_logs_api.py tests/test_admin_encryption_api.py`，53 个测试通过；仍存在 FastAPI/Starlette TestClient 上游弃用警告。
- 后台加密会话活跃上限修复后已运行 `uv run ruff check app/api/admin/encryption.py app/core/config.py tests/test_admin_encryption_api.py tests/test_rate_limit_redis_integration.py`，通过。
- 后台加密会话活跃上限修复后已运行 `uv run pytest tests/test_admin_encryption_api.py tests/test_rate_limit_redis_integration.py tests/test_public_content_api.py`，44 个测试通过，2 个 Redis 集成测试因未设置 `BLOG_TEST_REDIS_URL` 跳过；仍存在 FastAPI/Starlette TestClient 上游弃用警告。
- WebP 上传尺寸读取修复后已运行 `uv run ruff check app/services/file_uploads.py tests/test_file_cleanup.py`，通过。
- WebP 上传尺寸读取修复后已运行 `uv run pytest tests/test_file_cleanup.py tests/test_admin_files_api.py`，27 个测试通过；仍存在 FastAPI/Starlette TestClient 上游弃用警告。
- 站点导航 `icon_url` 校验修复后已运行 `uv run ruff check app/schemas/links.py tests/test_url_validation.py tests/test_admin_links_api.py`，通过。
- 站点导航 `icon_url` 校验修复后已运行 `uv run pytest tests/test_url_validation.py tests/test_admin_links_api.py`，32 个测试通过；仍存在 FastAPI/Starlette TestClient 上游弃用警告。
- 站点导航 `icon_url` 校验修复后已运行 `npm.cmd test -- urls.test.ts`，1 个测试文件 2 个测试通过。
- 前端公开查询取消链路修复后已运行 `npm.cmd run lint`，通过。
- 前端公开查询取消链路修复后已运行 `npm.cmd test`，3 个测试文件 6 个测试通过。
- 前端公开查询取消链路修复后已运行 `npm.cmd run build`，通过；Vite 仍提示单个主 chunk 超过 500 kB 的既有体积告警。
- 文章分类/标签单项长度修复后已运行 `uv run ruff check app/schemas/content.py tests/test_url_validation.py tests/test_content_service.py tests/test_admin_content_api.py`，通过。
- 文章分类/标签单项长度修复后已运行 `uv run pytest tests/test_url_validation.py tests/test_content_service.py tests/test_admin_content_api.py`，30 个测试通过；仍存在 FastAPI/Starlette TestClient 上游弃用警告。
- FastAPI 根路径环境信息最小化后已运行 `uv run ruff check app/main.py tests/test_health.py tests/test_admin_security.py`，通过。
- FastAPI 根路径环境信息最小化后已运行 `uv run pytest tests/test_health.py tests/test_admin_security.py`，17 个测试通过；仍存在 FastAPI/Starlette TestClient 上游弃用警告。
- 前端页面和面板体量收敛后已运行源码体量扫描，`frontend/src` 下未发现 400 行以上源码文件；当前最高为 `AdminPostsPage.tsx` 333 行，`AdminFilesPage.tsx` 253 行，`AdminLogBrowser.tsx` 252 行。
- 前端页面和面板体量收敛后已运行 `npm.cmd run lint`，通过。
- 前端页面和面板体量收敛后已运行 `npm.cmd test`，3 个测试文件 6 个测试通过。
- 前端页面和面板体量收敛后已运行 `npm.cmd run build`，通过；Vite 仍提示单个主 chunk 超过 500 kB 的既有体积告警。
- 本轮待修复项收尾后已运行源码体量扫描，`backend/app` 与 `frontend/src` 下未发现 400 行以上源码文件；当前最高为 `backend/app/api/public/files.py` 353 行、`backend/app/services/links.py` 347 行、`backend/app/services/logs.py` 345 行和 `backend/app/services/content.py` 340 行。
- 本轮待修复项收尾后已运行 `uv run ruff check .`，通过。
- 本轮待修复项收尾后已运行 `uv run pytest`，217 个测试通过、2 个 Redis 集成测试因未设置 `BLOG_TEST_REDIS_URL` 跳过；仍存在 7 个 FastAPI/Starlette 上游弃用警告。
- 本轮待修复项收尾后已运行 `uv run alembic upgrade head --sql`，可正常生成从空库到 `20260619_0009` 的 MySQL 迁移 SQL。
- 本轮待修复项收尾后已运行 `npm.cmd run lint`，通过。
- 本轮待修复项收尾后已运行 `npm.cmd test`，3 个测试文件 6 个测试通过。
- 本轮待修复项收尾后已运行 `npm.cmd run build`，通过；Vite 仍提示单个主 chunk 超过 500 kB 的既有体积告警。
- 本轮待修复项收尾后已运行 `docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.prod.yml config --quiet`，通过。
- 本轮待修复项收尾后已运行 `git diff --check`，未发现空白或行尾问题。
- P1 上传静态暴露修复后已运行文本检查，确认 `deploy/nginx/templates/blog.conf.template`、`deploy/docker-compose.yml` 和 `deploy/nginx/Dockerfile` 不再包含 `/uploads/` 静态 location、上传目录挂载或 nginx 镜像内上传目录创建。
- 已运行 `uv run ruff check .`，通过。
- 已运行 `uv run pytest tests/test_public_content_api.py tests/test_admin_files_api.py tests/test_request_client_ip.py tests/test_log_service.py tests/test_admin_logs_api.py`，53 个测试通过；仍存在 FastAPI/Starlette TestClient 与 per-request cookies 的上游弃用警告。
- 已运行 `uv run pytest`，141 个测试通过、2 个 Redis 集成测试因未设置 `BLOG_TEST_REDIS_URL` 跳过；仍存在 4 个 FastAPI/Starlette 上游弃用警告。
- 已运行 `uv run alembic upgrade head --sql`，可正常生成从空库到当前 head 的 MySQL 迁移 SQL。
- 已运行 `npm.cmd run lint`，通过。
- 已运行 `npm.cmd run build`，通过；Vite 仍提示单个主 chunk 超过 500 kB 的既有体积告警。
- 已运行 `docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.prod.yml config`，配置可展开；本机真实 ignored env 仍需按服务器配置项更新旧数据库连接串。
- 已按当时临时覆盖文件思路验证过 host-nginx 覆盖可展开；随后根据最新要求删除仓库内 `deploy/docker-compose.host-nginx.yml`，后续宿主机 Nginx 部署使用服务器本地 `deploy/docker-compose.local.yml`。
- 尝试运行 Docker 镜像构建时，本机 Docker Desktop 未运行，连接 `dockerDesktopLinuxEngine` 失败；服务器或 Docker 正常运行环境仍需执行构建命令生成最新静态前端镜像。
- 继续全量审计新增修复后已运行 `uv run pytest tests/test_admin_files_api.py tests/test_admin_security.py tests/test_admin_settings_api.py tests/test_public_content_api.py tests/test_url_validation.py`，64 个测试通过；仍存在 FastAPI/Starlette TestClient、per-request cookies 和 HTTP 状态常量的上游弃用警告。
- 继续全量审计新增修复后已运行 `uv run ruff check .`，通过。
- 继续全量审计新增修复后已运行 `npm.cmd run lint`，通过。
- 继续全量审计新增部署脚本后已使用 Git for Windows Bash 运行 `bash -n deploy/scripts/backup_mysql.sh deploy/scripts/restore_mysql.sh deploy/scripts/upgrade_backend_db.sh`，通过；PowerShell 中直接调用 `bash` 会落到当前不可用的 WSL，已改用 `C:\Program Files\Git\bin\bash.exe` 验证。
- 继续全量审计新增修复后已运行 `uv run pytest`，150 个测试通过，2 个 Redis 集成测试因未设置 `BLOG_TEST_REDIS_URL` 跳过；仍存在 7 个 FastAPI/Starlette 上游弃用警告。
- Linux `npm ci` 锁文件缺口修复后已运行 `npm.cmd ci --ignore-scripts`，通过并提示 0 个漏洞。
- Linux `npm ci` 锁文件缺口修复后已运行 `npm.cmd run lint`，通过。
- 后台日志分页总页数修复后已运行 `uv run pytest tests/test_admin_logs_api.py tests/test_log_service.py`，16 个测试通过；仍存在 FastAPI/Starlette TestClient 的上游弃用警告。
- 后台日志分页总页数修复后已运行 `npm.cmd test -- src/features/logs/api.test.ts`，2 个测试通过。
- 后台日志分页总页数修复后已运行 `uv run ruff check .`，通过。
- 后台日志分页总页数修复后已运行 `npm.cmd run lint`，通过。
- 后台日志分页总页数修复后已运行 `npm.cmd run build`，通过；Vite 仍提示单个主 chunk 超过 500 kB 的既有体积告警。
- 后台日志分页总页数修复后已运行 `uv run pytest`，210 个测试通过，2 个 Redis 集成测试因未设置 `BLOG_TEST_REDIS_URL` 跳过；仍存在 7 个 FastAPI/Starlette 上游弃用警告。
- 后台日志分页总页数修复后已运行 `npm.cmd test`，6 个测试通过。
- 后台文件上传选择控件视觉修复后已运行 `npm.cmd run lint`，通过；npm 仅提示可升级小版本。
- 后台文件上传选择控件视觉修复后已运行 `npm.cmd run build`，通过；Vite 仍提示单个主 chunk 超过 500 kB 的既有体积告警，npm 仅提示可升级小版本。
- 移动端笔刷选区效果修复后已运行 `npm.cmd run lint`，通过；npm 仅提示可升级小版本。
- 移动端笔刷选区效果修复后已运行 `npm.cmd run build`，通过；Vite 仍提示单个主 chunk 超过 500 kB 的既有体积告警，npm 仅提示可升级小版本。
- 前台导航栏 Liquid Glass 提交还原后已运行 `git diff --check` 和 `git diff --cached --check`，未发现空白或行尾问题。
- 前台导航栏 Liquid Glass 提交还原后已运行 `npm.cmd run lint`，通过。
- 前台导航栏 Liquid Glass 提交还原后已运行 `npm.cmd run build`，通过；Vite 仍提示单个主 chunk 超过 500 kB 的既有体积告警。
- Linux `npm ci` 锁文件缺口修复后已运行 `npm.cmd run build`，通过；Vite 仍提示单个主 chunk 超过 500 kB 的既有体积告警。
- 尝试使用 Docker 验证 `node:24-alpine` 时，本机 Docker Desktop 未运行，无法连接 `dockerDesktopLinuxEngine`；Linux 容器内 `npm ci` 需在服务器或 Docker 可用环境复核。
- 继续全量审计新增修复后已运行 `uv run alembic upgrade head --sql`，可正常生成从空库到 `20260619_0007` 的 MySQL 迁移 SQL；本轮新增修复未产生新迁移文件。
- 继续全量审计新增修复后已运行 `npm.cmd run build`，通过；Vite 仍提示单个主 chunk 超过 500 kB 的既有体积告警。
- 继续全量审计新增修复后已运行 `docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.prod.yml config --quiet`，通过。
- 继续全量审计新增修复后已运行 `docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.prod.yml config --quiet`，通过；仓库内 host-nginx 覆盖文件已删除，不再作为提交内容验证。
- 继续尝试运行 `docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.prod.yml build nginx`，本机 Docker Desktop 仍未运行，无法连接 `dockerDesktopLinuxEngine`；服务器或 Docker 正常运行环境仍需执行构建并复制静态文件。
- 访问日志短时去重调整后已运行 `uv run ruff check .`，通过。
- 访问日志短时去重调整后已运行 `uv run pytest tests/test_log_service.py tests/test_public_content_api.py tests/test_admin_files_api.py`，51 个测试通过；仍存在 FastAPI/Starlette TestClient、per-request cookies 和 HTTP 状态常量的上游弃用警告。
- 访问日志短时去重调整后已运行 `uv run pytest`，154 个测试通过，2 个 Redis 集成测试因未设置 `BLOG_TEST_REDIS_URL` 跳过；仍存在 7 个 FastAPI/Starlette 上游弃用警告。
- `ContentService` 拆分后已运行 `uv run ruff check app/services/content.py app/services/content_commands.py app/services/content_errors.py app/services/content_protocols.py app/services/content_post_helpers.py`，通过。
- `ContentService` 拆分后已运行 `uv run pytest tests/test_content_service.py tests/test_admin_content_api.py tests/test_public_content_api.py`，45 个测试通过；仍存在 FastAPI/Starlette TestClient 上游弃用警告。
- `LinkService` 拆分后已运行 `uv run ruff check app/services/links.py app/services/link_commands.py app/services/link_constants.py app/services/link_errors.py app/services/link_protocols.py app/services/link_records.py app/services/link_url.py`，通过。
- `LinkService` 拆分后已运行 `uv run pytest tests/test_link_service.py tests/test_admin_links_api.py tests/test_public_content_api.py`，54 个测试通过；仍存在 FastAPI/Starlette TestClient 和 HTTP 状态常量上游弃用警告。
- 后台内容路由拆分后已运行 `uv run ruff check app/api/admin/content.py app/api/admin/content_common.py app/api/admin/content_posts.py app/api/admin/content_pages.py`，通过。
- 后台内容路由拆分后已运行 `uv run pytest tests/test_admin_content_api.py tests/test_content_service.py tests/test_frontend_contract.py`，34 个测试通过；仍存在 FastAPI/Starlette TestClient 上游弃用警告。
- 内容 Repository 拆分后已运行 `uv run ruff check app/repositories/content.py app/repositories/content_helpers.py app/repositories/content_public.py`，通过。
- 内容 Repository 拆分后已运行 `uv run pytest tests/test_content_service.py tests/test_public_content_api.py tests/test_admin_content_api.py`，45 个测试通过；仍存在 FastAPI/Starlette TestClient 上游弃用警告。
- RSS/sitemap 路由拆分后已运行 `uv run ruff check app/api/public/feeds.py app/api/public/feed_cache.py app/api/public/feed_renderers.py`，通过。
- RSS/sitemap 路由拆分后已运行 `uv run pytest tests/test_public_content_api.py`，34 个测试通过；仍存在 FastAPI/Starlette TestClient 上游弃用警告。
- `FileService` 剩余体量收敛后已运行 `uv run ruff check app/services/files.py app/services/file_access.py app/services/file_protocols.py`，通过。
- `FileService` 剩余体量收敛后已运行 `uv run pytest tests/test_admin_files_api.py tests/test_file_cleanup.py tests/test_public_content_api.py`，60 个测试通过；仍存在 FastAPI/Starlette TestClient、per-request cookies 和 HTTP 状态常量上游弃用警告。
- 前台文章归档页拆分后已运行 `npm.cmd run lint`，通过。
- 前台文章归档页拆分后已运行 `npm.cmd test`，3 个测试文件 6 个测试通过。
- 前台文章归档页拆分后已运行 `npm.cmd run build`，通过；Vite 仍提示单个主 chunk 超过 500 kB 的既有体积告警。
- 后台文件路由拆分后已运行 `uv run ruff check app/api/admin/files.py app/api/admin/files_common.py app/api/admin/file_management.py app/api/admin/file_access.py`，通过。
- 后台文件路由拆分后已运行 `uv run pytest tests/test_admin_files_api.py tests/test_file_cleanup.py`，26 个测试通过；仍存在 FastAPI/Starlette TestClient、per-request cookies 和 HTTP 状态常量上游弃用警告。
- P4 收尾后已运行源码体量扫描，`backend/app` 与 `frontend/src` 下未发现 400 行以上源码文件；剩余 330 行以上文件最高为 `backend/app/services/links.py` 381 行、`backend/app/services/content.py` 380 行和 `backend/app/api/public/files.py` 374 行。
- P4 收尾后已运行 `uv run ruff check .`，通过。
- P4 收尾后已运行 `uv run pytest`，209 个测试通过、2 个 Redis 集成测试因未设置 `BLOG_TEST_REDIS_URL` 跳过；仍存在 7 个 FastAPI/Starlette 上游弃用警告。
- P4 收尾后已运行 `uv run alembic upgrade head --sql`，可正常生成从空库到 `20260619_0009` 的 MySQL 迁移 SQL。
- P4 收尾后已运行 `npm.cmd run lint`，通过。
- P4 收尾后已运行 `npm.cmd test`，3 个测试文件 6 个测试通过。
- P4 收尾后已运行 `npm.cmd run build`，通过；Vite 仍提示单个主 chunk 超过 500 kB 的既有体积告警。
- P4 收尾后已运行 `docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.prod.yml config --quiet`，通过。
- P4 收尾后已运行 `git diff --check`，未发现空白或行尾问题。
- `FileService` 拆分后已运行 `uv run ruff check app/services/file_errors.py app/services/file_tokens.py app/services/file_uploads.py app/services/file_storage.py app/services/files.py tests/test_admin_files_api.py tests/test_file_cleanup.py`，通过。
- `FileService` 拆分后已运行 `uv run pytest tests/test_admin_files_api.py tests/test_file_cleanup.py tests/test_public_content_api.py tests/test_content_service.py`，60 个测试通过；仍存在 FastAPI/Starlette TestClient、per-request cookies 和 HTTP 状态常量的上游弃用警告。
- 公开读取 read model 边界调整后已运行 `uv run ruff check app/schemas/content.py app/services/content_read_models.py app/services/file_read_models.py app/services/content.py app/services/files.py app/api/public tests/test_public_content_api.py tests/test_content_service.py tests/test_admin_files_api.py`，通过。
- 公开读取 read model 边界调整后已运行 `uv run pytest tests/test_public_content_api.py tests/test_content_service.py tests/test_admin_files_api.py`，51 个测试通过；仍存在 FastAPI/Starlette TestClient、per-request cookies 和 HTTP 状态常量的上游弃用警告。
- Service 更新命令改造后已运行 `uv run ruff check app/services/update_commands.py app/services/content.py app/services/links.py app/services/link_groups.py app/api/admin/content.py app/api/admin/links.py tests/test_content_service.py tests/test_admin_links_api.py`，通过。
- Service 更新命令改造后已运行 `uv run pytest tests/test_content_service.py tests/test_admin_content_api.py tests/test_admin_links_api.py tests/test_public_content_api.py`，54 个测试通过；仍存在 FastAPI/Starlette TestClient 和 HTTP 状态常量的上游弃用警告。
- 后台链接路由拆分后已运行 `uv run ruff check app/api/admin/links.py app/api/admin/links_common.py app/api/admin/link_groups.py app/api/admin/friend_links.py app/api/admin/site_nav.py tests/test_admin_links_api.py`，通过。
- 后台链接路由拆分后已运行 `uv run pytest tests/test_admin_links_api.py tests/test_public_content_api.py tests/test_admin_content_api.py`，47 个测试通过；仍存在 FastAPI/Starlette TestClient 和 HTTP 状态常量的上游弃用警告。
- 后台文章/页面编辑状态抽取后已运行 `npm.cmd run lint`，通过。
- 后台文章/页面编辑状态抽取后已运行 `npm.cmd run build`，通过；Vite 仍提示单个主 chunk 超过 500 kB 的既有体积告警。
- API 共享依赖状态迁移后已运行 `uv run ruff check app/api/state.py app/api/dependencies.py app/main.py tests/test_rate_limit.py tests/test_log_service.py tests/test_public_content_api.py tests/test_admin_encryption_api.py`，通过。
- 文章资源加载修复后已运行 `uv run pytest tests/test_admin_files_api.py`，17 个测试通过；仍存在 FastAPI/Starlette TestClient、per-request cookies 和 HTTP 状态常量的上游弃用警告。
- 文章资源加载修复后已运行 `uv run ruff check app/api/file_cache.py app/api/public/files.py app/api/admin/files.py app/services/file_tokens.py tests/test_admin_files_api.py`，通过。
- 文章资源加载修复后已运行 `uv run pytest`，181 个测试通过，2 个 Redis 集成测试因未设置 `BLOG_TEST_REDIS_URL` 跳过；仍存在 7 个 FastAPI/Starlette 上游弃用警告。
- 文章资源加载修复后已运行 `npm.cmd run lint`，通过。
- 文章资源加载修复后已运行 `npm.cmd run build`，通过；Vite 仍提示单个主 chunk 超过 500 kB 的既有体积告警。
- RSS/sitemap 缓存短路修复后已运行 `uv run pytest tests/test_public_content_api.py -k "rss or sitemap or robots"`，6 个测试通过，25 个未选中；仍存在 FastAPI/Starlette TestClient 上游弃用警告。
- RSS/sitemap 缓存短路修复后已运行 `uv run pytest tests/test_public_content_api.py`，31 个测试通过；仍存在 FastAPI/Starlette TestClient 上游弃用警告。
- RSS/sitemap 缓存短路修复后已运行 `uv run ruff check app/api/public/feeds.py tests/test_public_content_api.py`，通过。
- 公开站点跳转短时去重修复后已运行 `uv run pytest tests/test_public_content_api.py -k "site_item_visit"`，3 个测试通过、29 个未选中；仍存在 FastAPI/Starlette TestClient 上游弃用警告。
- 公开站点跳转短时去重修复后已运行 `uv run pytest tests/test_public_content_api.py`，32 个测试通过；仍存在 FastAPI/Starlette TestClient 上游弃用警告。
- 公开站点跳转短时去重修复后已运行 `uv run ruff check app/api/public/links.py app/services/links.py app/repositories/links.py tests/test_public_content_api.py`，通过。
- 日志保留清理任务新增后已运行 `uv run pytest tests/test_log_service.py tests/test_admin_logs_api.py`，14 个测试通过；仍存在 FastAPI/Starlette TestClient 上游弃用警告。
- 日志保留清理任务新增后已运行 `uv run ruff check app/models/log.py app/repositories/logs.py app/services/log_retention.py app/tasks/logs.py app/cli.py tests/test_log_service.py`，通过。
- 日志保留清理任务新增后已运行 `uv run python -m app.cli cleanup-logs --help`，CLI 子命令可正常加载。
- 日志保留清理任务新增后已运行 `uv run alembic upgrade head --sql`，可正常生成从空库到 `20260619_0008` 的 MySQL 迁移 SQL。
- 公开友链申请去重/上限修复后已运行 `uv run pytest tests/test_link_service.py tests/test_public_content_api.py tests/test_url_validation.py`，48 个测试通过；仍存在 FastAPI/Starlette TestClient 上游弃用警告。
- 公开友链申请去重/上限修复后已运行 `uv run ruff check app/core/url_validation.py app/api/public/links.py app/models/link.py app/repositories/links.py app/services/links.py tests/test_link_service.py tests/test_public_content_api.py tests/test_url_validation.py`，通过。
- 公开友链申请去重/上限修复后已运行 `uv run alembic downgrade 20260619_0009:20260619_0008 --sql`，可正常生成回滚 SQL。
- 公开友链申请去重/上限修复后已运行 `uv run alembic upgrade head --sql`，可正常生成从空库到 `20260619_0009` 的 MySQL 迁移 SQL。
- 后台 `/api/admin/auth/me` 加密会话前置校验修复后已运行 `uv run pytest tests/test_admin_encryption_api.py tests/test_health.py tests/test_admin_security.py`，23 个测试通过；仍存在 FastAPI/Starlette TestClient 上游弃用警告。
- 后台 `/api/admin/auth/me` 加密会话前置校验修复后已运行 `uv run ruff check app/api/admin/dependencies.py app/api/admin/auth.py tests/test_admin_encryption_api.py tests/test_health.py`，通过。
- logout 刷新令牌边界收敛后已运行 `uv run pytest tests/test_admin_security.py tests/test_admin_encryption_api.py tests/test_frontend_contract.py`，43 个测试通过；仍存在 FastAPI/Starlette TestClient 上游弃用警告。
- logout 刷新令牌边界收敛后已运行 `uv run ruff check app/api/admin/auth.py app/schemas/auth.py tests/test_admin_security.py`，通过。
- 公开 href 敏感路径 denylist 修复后已运行 `uv run pytest tests/test_url_validation.py`，18 个测试通过。
- 公开 href 敏感路径 denylist 修复后已运行 `uv run ruff check app/core/url_validation.py tests/test_url_validation.py`，通过。
- 公开 href 敏感路径 denylist 修复后已运行 `npm.cmd run lint`，通过。
- 访问日志策略漂移修正后已运行 `uv run pytest tests/test_log_service.py`，9 个测试通过。
- 访问日志策略漂移修正后已运行 `uv run ruff check app/core/config.py tests/test_log_service.py`，通过。
- 访问日志策略漂移修正后已用 `rg "ACCESS_LOG_SKIP_TYPES|access_log_skip_types|SKIP_TYPES|skip_types" -n` 检查旧配置名，确认仅剩进度文档中的已修正说明。
- 日志 payload 最小化后已运行 `uv run pytest tests/test_log_service.py tests/test_admin_logs_api.py tests/test_admin_content_api.py tests/test_admin_files_api.py tests/test_admin_links_api.py tests/test_admin_settings_api.py tests/test_public_content_api.py tests/test_rate_limit.py`，93 个测试通过；仍存在 FastAPI/Starlette TestClient 上游弃用警告。
- 日志 payload 最小化后已运行 `uv run pytest tests/test_rate_limit_redis_integration.py`，本地未配置 Redis，2 个集成测试按既有条件跳过。
- 日志 payload 最小化后已运行 `uv run ruff check app/services/logs.py app/api/admin/audit.py app/api/limits.py app/api/admin/auth.py app/api/admin/content.py app/api/admin/files.py app/api/admin/links_common.py app/api/admin/settings.py app/api/public/common.py app/api/public/feeds.py app/api/public/files.py app/api/public/posts.py app/api/public/taxonomy.py app/api/public/links.py app/api/public/settings.py tests/test_log_service.py tests/test_admin_logs_api.py tests/test_admin_content_api.py tests/test_admin_files_api.py tests/test_admin_links_api.py tests/test_admin_settings_api.py tests/test_public_content_api.py tests/test_rate_limit.py`，通过。
- 后台日志真分页修复后已运行 `npm.cmd run lint`，通过。
- 后台日志真分页修复后已运行 `npm.cmd run build`，通过；Vite 仍提示单个主 chunk 超过 500 kB 的既有体积告警。
- 文件服务返回边界显式化后已运行 `uv run pytest tests/test_admin_files_api.py tests/test_file_cleanup.py`，26 个测试通过；仍存在 FastAPI/Starlette TestClient 上游弃用警告。
- 文件服务返回边界显式化后已运行 `uv run ruff check app/services/files.py app/api/admin/files.py tests/test_admin_files_api.py tests/test_file_cleanup.py`，通过。
- 前端测试基础补齐后已运行 `npm.cmd test`，3 个测试文件、6 个测试通过。
- 前端测试基础补齐后已运行 `npm.cmd run lint`，通过。
- 前端测试基础补齐后已运行 `npm.cmd run build`，通过；Vite 仍提示单个主 chunk 超过 500 kB 的既有体积告警。
- 前端 CSS 大文件拆分后已运行 `npm.cmd run lint`，通过。
- 前端 CSS 大文件拆分后已运行 `npm.cmd run build`，通过；Vite 仍提示单个主 chunk 超过 500 kB 的既有体积告警。
- `FileService` 下载/维护逻辑拆分后已运行 `uv run pytest tests/test_admin_files_api.py tests/test_file_cleanup.py`，26 个测试通过；仍存在 FastAPI/Starlette TestClient 上游弃用警告。
- `FileService` 下载/维护逻辑拆分后已运行 `uv run ruff check app/services/files.py app/services/file_downloads.py app/services/file_maintenance.py tests/test_admin_files_api.py tests/test_file_cleanup.py`，通过。
- `LogService` 去重和清洗逻辑拆分后已运行 `uv run pytest tests/test_log_service.py tests/test_admin_logs_api.py tests/test_rate_limit.py`，20 个测试通过；仍存在 FastAPI/Starlette TestClient 上游弃用警告。
- `LogService` 去重和清洗逻辑拆分后已运行 `uv run ruff check app/services/logs.py app/services/access_log_dedupe.py app/services/log_sanitizers.py tests/test_log_service.py tests/test_admin_logs_api.py tests/test_rate_limit.py`，通过。
- API 共享依赖状态迁移后已运行 `uv run pytest tests/test_rate_limit.py tests/test_log_service.py tests/test_public_content_api.py tests/test_admin_encryption_api.py`，49 个测试通过；仍存在 FastAPI/Starlette TestClient 上游弃用警告。
- 前端分页和表单文本工具抽取后已运行 `npm.cmd run lint`，通过。
- 前端分页和表单文本工具抽取后已运行 `npm.cmd run build`，通过；Vite 仍提示单个主 chunk 超过 500 kB 的既有体积告警。
- 后台设置页状态抽取后已运行 `npm.cmd run lint`，通过。
- 后台设置页状态抽取后已运行 `npm.cmd run build`，通过；Vite 仍提示单个主 chunk 超过 500 kB 的既有体积告警。
- 后台友链和站点导航状态抽取后已运行 `npm.cmd run lint`，通过。
- 后台友链和站点导航状态抽取后已运行 `npm.cmd run build`，通过；Vite 仍提示单个主 chunk 超过 500 kB 的既有体积告警。
- 后端管理端 read model 收敛后已运行 `uv run ruff check app/services/content_read_models.py app/services/content.py app/services/file_read_models.py app/services/files.py app/services/logs.py app/services/settings.py app/api/admin/content.py app/api/admin/files.py app/api/admin/logs.py app/api/admin/settings.py app/api/public/settings.py app/schemas/settings.py tests/test_admin_content_api.py tests/test_admin_files_api.py tests/test_admin_settings_api.py tests/test_public_content_api.py`，通过。
- 后端管理端 read model 收敛后已运行 `uv run pytest tests/test_admin_content_api.py tests/test_admin_files_api.py tests/test_admin_logs_api.py tests/test_admin_settings_api.py tests/test_public_content_api.py tests/test_content_service.py tests/test_log_service.py`，71 个测试通过；仍存在 FastAPI/Starlette TestClient、per-request cookies 和 HTTP 状态常量的上游弃用警告。
- 前后端类型契约测试新增后已运行 `uv run ruff check tests/test_frontend_contract.py`，通过。
- 前后端类型契约测试新增后已运行 `uv run pytest tests/test_frontend_contract.py -q`，23 个测试通过。
- CSS 拆分后已用脚本确认 7 个样式分层按导入顺序拼接后，忽略空白与原 `frontend/src/index.css` 规则内容一致。
- CSS 拆分后已运行 `npm.cmd run lint`，通过。
- CSS 拆分后已运行 `npm.cmd run build`，通过；Vite 仍提示单个主 chunk 超过 500 kB 的既有体积告警。
- 全部待修复项完成后已运行 `uv run ruff check .`，通过。
- 全部待修复项完成后已运行 `uv run pytest`，177 个测试通过，2 个 Redis 集成测试因未设置 `BLOG_TEST_REDIS_URL` 跳过；仍存在 7 个 FastAPI/Starlette 上游弃用警告。
- 全部待修复项完成后已运行 `uv run alembic upgrade head --sql`，可正常生成从空库到 `20260619_0007` 的 MySQL 迁移 SQL。
- 全部待修复项完成后已运行 `npm.cmd run lint`，通过。
- 全部待修复项完成后已运行 `npm.cmd run build`，通过；Vite 仍提示单个主 chunk 超过 500 kB 的既有体积告警。
- 全部待修复项完成后已运行 `docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.prod.yml config --quiet`，通过。
- 全部待修复项完成后已运行 `git diff --check`，未发现空白或行尾问题。
- 尝试运行 `docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.prod.yml build nginx` 时，本机 Docker Desktop 未运行，无法连接 `dockerDesktopLinuxEngine`；服务器或 Docker 正常运行环境仍需执行构建并复制静态文件。
- 日志 IP 修复后已运行 `uv run ruff check app/core/request.py tests/test_request_client_ip.py`，通过。
- 日志 IP 修复后已运行 `uv run pytest tests/test_request_client_ip.py`，6 个测试通过。

## 2026-06-18

### 已完成

- 修复应用层加密会话 scope 边界：`encryption_sessions` 持久化 `scope`，后端加密会话管理器在加密响应、解密请求和登录/刷新预校验时强制匹配 `admin` / `public` scope 与允许的加密 profile。
- 公开 API 的加密响应和公开友链申请解密显式使用 `public` scope，后台 API 默认使用 `admin` scope，避免 public 加密会话被复用于后台敏感响应。
- 新增 Alembic 迁移 `20260618_0006_encryption_session_scope.py`，为 `encryption_sessions` 增加 `scope` 字段；新增回归测试覆盖 public 会话请求后台登录在认证前被拒绝。
- 新增部署脚本 `deploy/scripts/upgrade_backend_db.sh`，默认先调用 MySQL 备份脚本、构建 backend 镜像，再用一次性 backend 容器执行 `alembic upgrade head` 并输出当前迁移版本。
- 同步更新根目录 `README.md` 与 `deploy/README.md` 的维护脚本说明。

### 进行中

- 无。

### 阻塞与风险

- 本地 Windows 环境的 `bash -n deploy/scripts/upgrade_backend_db.sh` 因 WSL 未安装发行版无法完成语法检查；脚本内容已按现有 Bash 维护脚本风格编写。

### 下一步

- 继续修复安全审计中发现的后台友链/站点导航 URL 校验问题。

### 验证

- 已运行 `uv run pytest`，结果 `119 passed, 2 skipped`。
- 已运行 `uv run python -m compileall app tests`。

## 2026-06-17

### 已完成

- 新增后台友链分组和小网站导航分组 API：`GET/POST/PATCH /api/admin/friend-link-groups` 与 `GET/POST/PATCH /api/admin/site-groups`，均使用 `content-v1` 加密响应，写操作使用加密请求体、CSRF、对应后台权限和操作审计。
- 新增独立的 `LinkGroupRepository` 与 `LinkGroupService`，复用初始迁移中已有的 `friend_link_groups` 与 `site_nav_groups` 表；本次不需要新增 Alembic 迁移。
- 后台 `/admin/links` 已接入分组管理：友链和导航条目表单可选择分组，页面内可新建和编辑友链分组、导航分组；同时将友链列表/编辑逻辑拆到 `features/links/AdminFriendLinksPanel.tsx`，避免路由页面继续堆积业务逻辑。
- 小网站导航条目补齐图标、标签和打开方式编辑体验：后台表单可维护 `icon_url`、`tags_json.items`、`open_target`、可见性和排序，公开 `/sites` 卡片会展示图标与 `#标签`，点击仍走公开跳转入口统计。
- 新增 `backend/app/core/site_nav_tags.py`，统一把导航标签 JSON 规范化为 `{ "items": [...] }`，兼容旧的 `tags` 键，并限制最多 8 个标签、单个标签最多 24 个字符；本次继续复用已有 `site_nav_items.tags_json` 字段，不需要新增 Alembic 迁移。
- 新增公开小网站导航跳转入口 `GET /api/public/site-items/{item_id}/visit`：仅公开条目可访问，后端原子递增 `site_nav_items.click_count` 后记录 `public_site_item_visit` 访问日志，并 302 跳转到真实 URL；隐藏、私有或不存在的条目返回 404。
- 前台站点目录卡片改为使用公开跳转入口，点击会进入后端计数链路，同时按条目 `open_target` 决定当前页或新标签打开。
- 补充公开站点跳转接口测试，覆盖点击计数跳转成功、访问日志写入和缺失条目 404；同步更新根目录 `README.md`、后端 `README.md` 和 `PROJECT_PLAN.md` 的小网站导航与公开 API 说明。
- 扩展真实运行库 HTTP 闭环脚本 `backend/scripts/verify_runtime_publish_flow.py` 的 M4 覆盖：新增公开友链申请、后台友链分组分配、审核通过/拒绝、公开友链展示与拒绝项排除、小网站导航分组/条目创建、图标/标签/打开方式公开展示、公开跳转 302 与点击统计，以及 `/links`、`/sites` 的桌面和移动端 Playwright 页面检查。
- 使用真实 MySQL 临时库 `blog_codex_m4_verify_20260617203644` 和临时上传目录 `backend/var/m4-verify-20260617203644` 跑通 M4 增强后的闭环脚本，输出包含 `approved_friend_link_id=1`、`rejected_friend_link_id=2`、`site_item_id=1`，并检查 `/links`、`/sites` 的 desktop/mobile 路由。
- M4 真实库验收结束后已关闭本次启动的后端 `18080` 与前端 `15173` 服务，确认 `18080`、`15173`、`14173` 均未监听；已删除临时数据库 `blog_codex_m4_verify_20260617203644` 和临时上传目录 `backend/var/m4-verify-20260617203644`。
- 同步更新根目录 `README.md`、后端 `README.md` 和 `PROJECT_PLAN.md`，将真实运行库脚本覆盖范围扩展到 M4，并把下一步推进方向调整为 M5 上线前安全、部署和运维验收。
- M5 安全响应头收口：新增后端 `SecurityHeadersMiddleware`，所有响应统一设置 `X-Content-Type-Options`、`X-Frame-Options`、`Referrer-Policy` 和 `Permissions-Policy`；生产环境额外设置 HSTS 与 Content Security Policy，本地开发环境不设置 CSP，避免影响 FastAPI `/docs`。
- 补充安全响应头测试，覆盖开发环境基础头、生产环境 HSTS/CSP 和生产环境禁用 `/docs`。
- 同步更新根目录 `README.md`、后端 `README.md`、部署 `README.md` 和 `PROJECT_PLAN.md`，记录后端与 Nginx 双层安全响应头边界。
- M5 运维脚本补齐上传文件备份/恢复：新增 `deploy/scripts/backup_uploads.sh` 和 `deploy/scripts/restore_uploads.sh`，默认备份 `/data/blog/uploads` 到 `/data/blog/backups/uploads`，恢复时必须设置 `CONFIRM_RESTORE_UPLOADS=yes`，只覆盖同名文件、不删除现有额外文件，并拒绝包含绝对路径或 `..` 的备份包。
- 新增 `blog-backup-mysql.timer` 和 `blog-backup-uploads.timer` systemd 示例，每天分别备份 MySQL 与上传文件目录；维护任务安装说明同步加入这两个 timer。
- 同步更新根目录 `README.md`、部署 `README.md` 和 `PROJECT_PLAN.md`，记录上传目录备份/恢复命令和后续运维验收方向。
- 扩展真实运行库 HTTP 闭环脚本 `backend/scripts/verify_runtime_publish_flow.py`：在原有文章发布、分类/标签、封面缩略图、正文图片渲染、公开文件短链、后台下载和访问日志覆盖基础上，新增后台创建公开页面、公开页面详情、RSS、sitemap、robots.txt、前端文章/页面 SEO 元信息、私有文件不进公开列表、后台私有文件鉴权下载、文件引用追踪、后台文章/文件列表大数量分页和桌面/移动端无横向溢出检查。
- 按用户要求创建真实 MySQL 临时库 `blog_codex_m2m3_verify_20260617184907`，迁移到 Alembic head，创建一次性后台管理员 `codex_m2m3_verify`，启动本地后端 `18080` 与前端 `15173` 后运行增强后的真实运行库闭环脚本通过；脚本输出 `post_id=12`、`post_slug=runtime-flow-verify-5617afdd`、`page_id=3`、`page_slug=runtime-flow-verify-page-1896bdf8`、`file_id=24`、`private_file_id=25`，并检查 `/admin/posts`、`/admin/files` 的 desktop/mobile 分页。
- 在同一真实临时库运行公开页分页与移动端溢出回归脚本 `backend/scripts/verify_public_page_pagination.py` 通过；脚本临时前缀为 `codex_public_pages_d056f63e`，`/links?page=2`、`/sites?page=2`、`/files?page=2` 在桌面和移动端均显示第二页分页条，`scroll_width` 等于 `client_width`，`remaining_seed_rows` 为 0。
- 真实库验收结束后已关闭本次启动的后端 `18080` 与前端 `15173` 服务，确认 `18080`、`15173`、`14173` 均未监听；已删除临时数据库 `blog_codex_m2m3_verify_20260617184907` 和临时上传目录 `backend/var/m2m3-verify-20260617184907`。
- 同步更新根目录 `README.md`、后端 `README.md` 和 `PROJECT_PLAN.md`，将真实运行库脚本覆盖范围扩展到 M2/M3 验收项，并把下一步推进方向调整为 M4 友链与小网站跳转完善。
- 新增公开页分页与移动端密度回归脚本 `backend/scripts/verify_public_page_pagination.py`：脚本会向当前后端配置的运行库写入随机前缀临时友链、站点目录和公开文件，使用 Playwright/Edge 检查 `/links?page=2`、`/sites?page=2`、`/files?page=2` 在桌面和移动端视口下的分页状态与横向溢出，最后清理临时数据。
- 后端开发依赖补充 `playwright>=1.56.0`，用于运行公开页浏览器级回归脚本；脚本默认使用本机 `msedge` 通道，不下载或提交浏览器二进制。
- 同步更新根目录 `README.md`、后端 `README.md` 和 `PROJECT_PLAN.md`，记录公开页分页回归脚本的启动前提、环境变量和下一步推进方向。
- 公开文章、友链、站点目录和文件列表接口补充 `total` 总数；前台友链页、站点目录页和文件页改为按真实总数显示 `第 n / m 页`，不再通过多取一条记录猜测是否存在下一页。
- 文章正文页移除可见封面区，只保留正文内容；封面仍可作为列表缩略图和分享元信息使用。
- 后台站点资料的社交入口支持添加和删除，保存、回读和公开资料接口统一最多保留 12 条；首页社交入口全部改为与邮箱一致的细线图标展示，未知平台使用柔和链接图标兜底。
- 补充公开列表总数回归测试：公开文章、友链、站点目录和公开文件接口的加密响应体均断言 `total`。
- 启动本地前后端后用 Playwright/Edge 做页面级验证：主页 GitHub/Bilibili/Email 社交入口均为 SVG 图标且无直接可见文本，文章详情 `/posts/22` 无 `.post-detail__cover` 且正文存在，临时插入大数量公开文章、友链、站点和文件后确认 `/posts` 显示 `第 1 / 6 页`、`/links` 显示 `第 1 / 2 页`、`/sites` 显示 `第 1 / 2 页`、`/files` 显示 `第 1 / 2 页`。
- 清理大数量验证数据：`codex_bulk_20260617` 和 `codex_ui_pages_20260617` 两批前缀记录最终计数均为 0，验证后关闭 Playwright 会话与本地前后端服务。
- 前台友链页、站点目录页和文件页分页状态写入 URL `page` 查询参数，刷新、分享和浏览器回退时能保持当前页。
- 收敛公开列表密度：公开紧凑行降低最小高度和上下留白，站点目录每页 6 条并压缩条目高度，长文件名、站点标题和描述允许安全换行，站点描述最多显示两行，降低数据较多时页面过长或横向溢出的风险。
- 真实运行库 HTTP 闭环验证脚本扩展分类/标签稳定 URL 回归：脚本现在会从公开分类/标签列表读取真实 slug，校验分类/标签详情接口、按 slug 筛选文章列表、sitemap 分类/标签 URL，以及前端 `/categories/{slug}`、`/tags/{slug}` 路由可访问性。
- 使用本地运行库和已启动的前后端服务跑通扩展后的验证脚本，结果为 `post_id=14`、`post_slug=runtime-flow-verify-0aae62a0`、`file_id=10`、`category_slug=category-80144e2e73b1`、`tag_slug=seo`。
- 本次真实运行库验证创建了临时后台账号 `codex_verify_routes_20260617130311`；验证后已撤销刷新令牌、移除角色、禁用账号并重置随机密码，避免留下可用后台入口。
- 同步更新根目录 `README.md` 和后端 `README.md`，记录真实运行库脚本现在需要前后端服务，以及 `BLOG_VERIFY_FRONTEND_URL` 配置。
- 前台归档筛选的分类与标签列表改为按公开文章数量降序展示前 5 项，避免分类/标签过多时撑高筛选区。
- 分类与标签剩余项收敛到 `...` 按钮，点击后在模态框中分页浏览，每页 12 项，并保持分类/标签稳定公开 URL 跳转。
- 新增公开分类详情接口 `GET /api/public/categories/{slug}` 和公开标签详情接口 `GET /api/public/tags/{slug}`，均使用 public scope `content-v1` 加密响应，只返回已公开且已到发布时间文章实际使用到的分类/标签，并在 200/404 时写入访问日志。
- sitemap 扩展分类与标签稳定入口，除首页、文章列表和文章详情外，现在会包含 `/categories/{slug}` 与 `/tags/{slug}`，访问日志 `count` 同步统计文章、分类和标签 URL 数量。
- 前端新增 `/categories/:slug` 与 `/tags/:slug` 公开路由，和 `/posts` 共用 `PublicPostArchivePage` 归档视图，分类/标签筛选 chip 改为稳定链接，分页继续通过 `page` 查询参数维护。
- 前端文章归档请求封装补充 `getPublicCategory` 与 `getPublicTag`，分类/标签独立页会读取详情用于标题、SEO 和缺失入口提示。
- 同步更新根目录 `README.md`、后端 `README.md`、前端 `README.md` 和 `PROJECT_PLAN.md`，记录分类/标签稳定 URL、API 和 sitemap 范围。
- 公开文章列表接口 `GET /api/public/posts` 新增 `category={slug}` 和 `tag={slug}` 查询参数，按分类、标签 slug 筛选公开且已到发布时间的文章，并在访问日志 `detail_json` 中记录筛选条件。
- 前台 `/posts` 接入归档筛选入口：读取公开分类与标签聚合接口，筛选状态写入 URL 查询参数，分页状态使用 `page` 查询参数，切换筛选时自动回到第一页。
- 文章列表页补充“归档筛选”紧凑筛选区，分类和标签使用可换行的细边框按钮，移动端降级为单列，筛选结果为空时显示筛选空状态。
- 同步更新后端 `README.md` 和 `PROJECT_PLAN.md`，记录公开文章列表筛选参数，并将下一步推进到分类/标签独立公开路由与 sitemap 扩展。
- 根目录 `README.md` 调整说明顺序，新增“从 Git 开始”作为第一节，先说明 clone、切换 `dev`、同步远端、提交前检查、提交推送和 `main` 快进流程，再进入架构、功能和开发部署说明。
- 根目录 `README.md` 补充稳定功能模块说明，覆盖文章发布、页面、文件、友链、小网站导航、站点设置、后台管理、公开订阅 SEO 和运维任务，避免只讲架构不讲系统能力。
- 调整 `deploy/README.md` 为部署目录补充说明，只保留 Compose、环境变量模板、Nginx、维护脚本和 systemd timer 的文件职责与注意事项，完整部署流程仍由根目录 `README.md` 承担。
- 重写根目录 `README.md`：移除当前阶段流水账和过长功能状态描述，改为面向开发者的项目架构、本地开发、配置、数据库迁移、验证、生产部署、运维任务、备份恢复和文档分工说明。
- 明确 `README.md` 与 `PROJECT_PROGRESS.md` 的职责边界：README 维护稳定开发与部署入口，具体实现进展、风险和下一步继续放在进度记录中。
- 新增公开分类接口 `GET /api/public/categories`，使用 public scope `content-v1` 加密响应，按已公开且已到发布时间的文章聚合分类并返回 `id`、`name`、`slug` 和 `post_count`。
- 新增公开标签接口 `GET /api/public/tags`，使用同一公开文章过滤口径聚合标签并返回公开文章数量，避免草稿、私密文章和未到点定时文章进入前台归档数据。
- `ContentRepository` 收敛公开文章过滤条件，公开文章列表、详情、RSS/sitemap feed、分类聚合和标签聚合复用同一发布可见性规则。
- 前端 `features/posts` 补充 `PublicTaxonomyItem` 类型和 `listPublicCategories`、`listPublicTags` 请求封装，供下一步前台归档筛选入口复用。
- 同步更新根目录 `README.md`、后端 `README.md` 和 `PROJECT_PLAN.md`，记录公开分类/标签接口字段、加密响应方式和下一步前台归档筛选计划。
- 新增前端公开页面 SEO hook `usePageSeo`，统一维护 `document.title`、`description`、`keywords`、canonical 和基础 Open Graph 元信息。
- 移除 `PublicLayout` 对 `document.title` 的全局覆盖，避免公开子页面设置的页面级标题被站点标题覆盖。
- 首页、文章列表、文章详情、友链、文件和站点目录已接入 `usePageSeo`；文章详情使用文章 SEO 标题/描述/关键词、canonical URL、`og:type=article` 和封面图作为分享元信息。
- `frontend/index.html` 新增默认 description 与基础 Open Graph 兜底，前端默认 RSS 入口从 `/feed` 调整为 `/rss.xml`。
- 同步更新根目录 `README.md`、前端 `README.md` 和 `PROJECT_PLAN.md`，记录公开页面 canonical/Open Graph 基线，并将下一步调整为公开分类与标签接口。
- 新增 `GET /robots.txt` 根级公开端点，不要求应用层加密会话；默认允许常规公开内容抓取，屏蔽 `/admin` 与 `/api/admin/`，并声明由 `BLOG_PUBLIC_BASE_URL` 生成的 `/sitemap.xml` 绝对地址。
- `robots.txt` 访问会写入 `access_logs`，记录为 `public_robots`。
- 生产 Nginx 站点模板新增根级 `/rss.xml`、`/sitemap.xml`、`/robots.txt` 精确反代规则，避免公开 SEO 文件被前端 SPA `index.html` 兜底吞掉。
- 同步更新根目录 `README.md`、后端 `README.md`、部署 `README.md` 和 `PROJECT_PLAN.md`，记录 robots.txt 与 Nginx 反代规则，并将下一步调整为公开页面 canonical 与 Open Graph 元信息基线。
- 重新设计公开文章列表分类标签 UI：顶部状态旁展示分类归属，摘要下方使用低对比 `#标签` 注脚，不再显示“分类 / 标签”字段名前缀。
- 公开文章列表会过滤“定时发布”这类发布流程词，避免把验证用发布语义当作前台内容标签展示。
- 补充分类小圆点、标签细下划线与 hover 状态，保持移动端和桌面端都能自然换行。
- 新增根级公开 XML 端点 `GET /rss.xml` 与 `GET /sitemap.xml`，不要求应用层加密会话，方便订阅客户端和搜索引擎直接抓取。
- RSS 2.0 输出站点标题、站点描述、文章永久链接、发布时间、SEO 标题、SEO 描述、分类和标签；站点信息来自公开 `site_profile`。
- sitemap 输出首页、文章列表页和已公开文章永久链接，使用文章更新时间或发布时间生成 `lastmod`。
- 新增 `ContentRepository.list_public_feed_posts` 与 `ContentService.list_public_feed_posts`，复用公开文章过滤规则，仅包含未删除、公开可见、已发布或已到点定时发布的文章。
- RSS 和 sitemap 访问会写入 `access_logs`，分别记录为 `public_rss` 与 `public_sitemap`。
- 默认站点资料中的 RSS 社交入口从 `/feed` 调整为 `/rss.xml`。
- 同步更新根目录 `README.md`、后端 `README.md` 和 `PROJECT_PLAN.md`，记录 RSS/sitemap 初版和后续 `robots.txt` 计划。
- 新增友链状态检查服务 `FriendLinkHealthService`，只检查已通过友链，按最久未检查优先排序，写入 `last_checked_at` 与 `last_status_code`。
- 新增友链状态检查任务 `backend/app/tasks/links.py` 和 CLI 子命令 `uv run python -m app.cli check-friend-links --limit 100 --timeout-seconds 5`；任务优先使用 `HEAD`，遇到 `405` 时回退 `GET`，访问失败记录为状态码 `0`。
- 后台友链列表和详情开始展示“未检查 / 正常 / 异常 / 访问失败”与最近检查时间，方便人工判断是否需要下架或修正。
- 新增 `deploy/systemd/blog-check-friend-links.service` 与 `.timer`，生产示例默认每天 04:40 检查已通过友链，并同步更新部署说明。
- 同步更新根目录 `README.md`、后端 `README.md` 和 `PROJECT_PLAN.md`，记录友链状态检查 CLI、systemd timer 和后续 RSS/sitemap 计划。
- 新增公开友链申请接口 `POST /api/public/friend-links/applications`：请求体使用 public scope `content-v1` 加密，后端校验站点 URL、头像 URL 和 RSS URL 仅允许 `http/https`，固定创建 `pending` 状态友链。
- 公开友链申请入口接入现有限流服务，默认 `BLOG_FRIEND_LINK_APPLICATION_RATE_LIMIT_MAX_ATTEMPTS=5`、`BLOG_FRIEND_LINK_APPLICATION_RATE_LIMIT_WINDOW_SECONDS=600`，命中返回 `429` 并写入 `security_events`。
- 前台 `/links` 新增友链申请表单，可提交站点名称、URL、头像 URL、RSS URL 和描述；提交成功后显示审核提示，公开列表仍只展示已通过友链。
- 公开友链申请会写入 `access_logs`，后台友链审核列表可继续接住 `pending` 记录并审核通过或拒绝。
- 同步更新根目录 `README.md`、后端 `README.md`、`PROJECT_PLAN.md` 和环境变量示例，记录公开友链申请、限流配置和后续状态检查任务。
- 按用户要求将首页“近期笔墨”限制为最多 3 篇。
- 文章列表页改为每页 5 篇，超过 5 篇时显示上一页/下一页分页控件。
- 首页“碎念”已并入 `site_profile.musings`，后台“站点资料”页可编辑两条碎念内容和日期。
- 首页社交入口已并入 `site_profile.social_links`，后台“站点资料”页可编辑入口名称和 URL。
- 新增前端默认文章封面 `frontend/public/default-cover.svg`，无封面文章在列表和详情页都会加载默认封面，保持文章列表对齐。
- 新增后台图片缩略图接口 `/api/admin/files/{file_id}/thumbnail`，使用 Pillow 按需生成并缓存 360px 缩略图，封面选择器只加载缩略图，避免在后台列表中传输原图。
- 优化后台文章封面选择器：增加文件名搜索、每页 8 张分页和缩略图预览，避免图片数量变多后产生过长选项列表。
- 新增公开文章图片缩略图接口 `/api/public/posts/{slug}/files/{file_id}/thumbnail`，公开文章列表和详情页的封面 URL 改为带签名的缩略图地址，避免公开页加载封面原图。
- 参考 `https://innei.in/` 调整公开展示：顶部悬浮导航、首页身份区进入动效、近期笔墨细线时间线、碎念/来信轻分隔、横向“笔耕不辍”写作轨迹、雨线背景微动和列表 hover 位移。
- 将默认上传大小上限从 10MB 调整为 30MB，同步后端配置默认值、开发/部署环境示例和后台上传页提示；前端上传前会先拦截超过 30MB 的文件并显示中文提示。
- 修复公开文章列表与详情的阅读时长统计口径：后端 `count_words` 改为同时统计中文字符和英文/数字词，公开文章响应会用正文实时统计兜底旧数据，避免历史 `word_count` 偏小导致页面一直显示 `1 分钟`。
- 公开文章列表与详情响应新增 `cover_file_id` 与带签名的 `cover_image_url`，文章图片渲染接口允许公开文章封面文件走同一签名渲染路径。
- 前台 `/posts` 与 `/posts/:slug` 已展示文章封面，保留无封面文章的原列表布局。
- 后台 `/admin/posts` 已将封面文件 ID 输入升级为封面选择器，直接从后台公开图片文件中选择封面，不再要求手动粘贴文件 ID。
- 同步更新根目录 `README.md` 和 `PROJECT_PLAN.md`，记录封面选择器、前台封面展示和后续计划调整。
- 修复新建文章未设置封面时仍发送 `cover_file_id: null` 的问题；前端写入 payload 现在只在封面文件 ID 非空时发送 `cover_file_id`，避免兼容旧后端进程或额外字段校验导致 `invalid encrypted request payload`。
- 保持后端加密请求体校验失败的响应为泛化错误，不向浏览器暴露字段级校验细节。
- 已停止昨晚仍在监听 `18080` 的旧后端进程，并使用项目虚拟环境 `uv run python main.py` 重启后端；当前 `/healthz` 返回 200。
- 按用户要求更新 `AGENT.md`、`README.md`、`backend/README.md` 和 `PROJECT_PLAN.md`：后端本地启动必须使用 `uv run python main.py`，联调或验证结束后必须关闭本次启动的本项目服务，并确认相关端口不再监听。
- 本次验证后已关闭当前监听 `18080` 的后端服务和监听 `15173` 的前端服务，确认 `18080`、`15173`、`14173` 均无监听。
- 按用户要求将“列表过度平铺、移动端适配混乱、后台页面持续向后堆积”写入 `PROJECT_PLAN.md` 和本进度的下一步。
- 新增通用分页控件 `ListPager`，公开文章列表、友链、站点目录、公开文件和后台文章、页面、文件、友链、导航、日志列表开始复用分页浏览，避免数据变多后整页平铺。
- 后台站点资料页改为“基础资料 / 首页碎念 / 社交入口”标签分区，减少新增字段直接堆到页面底部的问题。
- 补充移动端布局修正：全局禁止横向溢出，公开导航和后台标签栏可横向滚动，后台列表项和分页按钮在窄屏下改为单列显示。
- 修复移动端公开文章列表封面过大的问题：小屏文章行改为编号、小封面和正文三列紧凑布局，并限制摘要行数；同时提高公开页移动端顶部留白并补充返回文章列表按钮样式，避免固定导航遮挡。
- 优化公开页移动端整体安全边距，`public-shell` 与顶部导航统一使用更宽的左右留白，极窄屏再降级，避免内容贴紧屏幕边缘。
- 后台登录页新增“返回主站点”入口，避免未登录时只能停留在后台登录界面。
- 修复后台移动端总览等页面右侧溢出问题：后台 shell 在小屏加入统一安全边距，侧栏、主内容、面板和指标卡增加 `min-width: 0`，避免卡片和网格撑出屏幕。
- 修复后台总览“最近素材”内部溢出：标题行、文件列表、文件行和长文件路径增加收缩与换行约束，避免长文件名或 object key 撑出面板。
- 新增后台维护任务入口 `backend/app/tasks/encryption.py`，提供过期应用层加密会话清理能力，后续文件物理清理、孤儿文件清理、友链健康检查和 sitemap 刷新可沿用同一类任务入口。
- 新增 CLI 子命令 `uv run python -m app.cli cleanup-encryption-sessions`，可由人工、cron 或 systemd timer 调用，清理 `encryption_sessions` 中已过期的短期会话并输出清理数量。
- `EncryptionSessionManager` 新增 `cleanup_expired_sessions` 业务方法，只有确实删除过期记录时才提交事务，避免空清理产生无意义提交。
- 补充加密会话清理测试，覆盖“只删除过期会话并提交”和“没有过期会话不空提交”。
- 按用户要求更新 `AGENT.md`、`README.md`、`backend/README.md` 和 `PROJECT_PLAN.md`：每完成一个可验证任务后，必须在进度记录中写清楚紧接着要推进的下一个具体任务。
- 新增后台文件下载接口 `GET /api/admin/files/{file_id}/download`，登录且具备 `file:upload` 权限的后台用户可以下载公开或私有 active 文件，文件仍从后端读取，不暴露原始上传目录。
- `FileService` 新增 `prepare_admin_download` 用例，复用存储路径安全解析，允许读取私有 object key 但仍限制路径必须位于 `BLOG_UPLOAD_ROOT` 内。
- 后台文件下载会写入 `access_logs`，成功记录文件名和 MIME，文件不存在或不可下载时记录对应 404/403。
- 前端后台文件详情新增“下载”按钮，直接打开后台鉴权下载接口；公开短时链接仍只用于公开文件分享，私有文件不生成公开链接。
- 同步更新根目录 `README.md`、后端 `README.md` 和 `PROJECT_PLAN.md`，标记私有文件后台鉴权下载已完成，并将下一步调整为软删除文件物理清理任务。
- 新增软删除文件物理清理任务 `cleanup_deleted_files` 和 CLI 子命令 `uv run python -m app.cli cleanup-deleted-files --older-than-days 7 --limit 100`，默认保留 7 天，单次最多扫描 100 条。
- 文件清理任务只处理 `status=deleted`、`deleted_at` 早于保留时间且没有 `file_usages` 引用的文件；路径解析必须保持在 `BLOG_UPLOAD_ROOT` 内，否则跳过。
- 清理任务会删除本地物理文件和对应缩略图；若物理文件已缺失，会清理数据库软删记录并计入缺失文件数量；若仍有引用或路径不安全则跳过且不提交删除。
- 文件 Repository 补充软删除清理候选查询和记录删除方法，`FileService` 返回扫描数、删除记录数、删除物理文件数、缺失物理文件数和跳过数，CLI 会输出汇总。
- 补充软删除文件清理测试，覆盖正常删除物理文件与缩略图、物理文件缺失时清理记录、仍有引用或路径不安全时跳过。
- 同步更新根目录 `README.md`、后端 `README.md` 和 `PROJECT_PLAN.md`，标记软删除文件物理清理任务已完成，并将下一步调整为孤儿文件清理任务。
- 新增孤儿文件清理任务 `cleanup_orphan_files` 和 CLI 子命令 `uv run python -m app.cli cleanup-orphan-files --limit 1000`，默认 dry-run，只汇总扫描结果和孤儿文件示例。
- 孤儿文件任务只扫描 `BLOG_UPLOAD_ROOT` 下 `public` 与 `private` 托管目录，跳过 `.thumbs` 和其他非托管目录；对没有 active/deleted 数据库记录的文件，只有显式传入 `--delete` 才会删除。
- 文件 Repository 补充 active/deleted object key 查询，`FileService` 返回扫描文件数、已登记文件数、孤儿文件数、删除数、跳过数和孤儿 object key 示例。
- 补充孤儿文件清理测试，覆盖 dry-run 不删除、显式删除仅处理非登记托管文件、扫描上限生效。
- 同步更新根目录 `README.md`、后端 `README.md` 和 `PROJECT_PLAN.md`，标记孤儿文件清理任务已完成，并将下一步调整为真实 MySQL 临时库与临时上传目录闭环验证。
- 使用本机真实 MySQL 临时库 `blog_codex_cleanup_verify` 和临时上传目录 `backend/var/codex-cleanup-verify` 验证服务层文件清理闭环：Alembic 迁移到 head、上传公开图片、软删除并清理物理文件、制造孤儿文件、dry-run 不删除、显式删除孤儿文件。
- 使用本机真实 MySQL 临时库 `blog_codex_cleanup_cli_verify` 和临时上传目录 `backend/var/codex-cleanup-cli-verify` 验证 CLI 文件清理闭环：`cleanup-deleted-files` 删除 1 条软删记录和 1 个物理文件，`cleanup-orphan-files` dry-run 只汇总 1 个孤儿文件，`cleanup-orphan-files --delete` 删除 1 个孤儿文件。
- 两轮真实库验证结束后均删除临时数据库和临时上传目录；已确认 `blog_codex_cleanup_cli_verify` 不存在，`backend/var/codex-cleanup-cli-verify` 不存在。
- 新增 Redis 共享限流适配器：`RateLimitService` 改为接收后端协议，保留 `InMemoryRateLimiter`，新增 `RedisRateLimiter`，使用 Redis sorted set 与 Lua 脚本完成原子滑动窗口检查。
- 新增限流配置 `BLOG_RATE_LIMIT_BACKEND`、`BLOG_REDIS_URL`、`BLOG_REDIS_KEY_PREFIX`；本地默认 `memory`，生产环境示例默认 `redis://redis:6379/0`，继续只在 Docker 私有网络访问 Redis。
- Redis 适配器在连接异常时会按同一限流 key 回落到进程内限流器，避免 Redis 短暂不可用导致后台登录或加密协商入口完全失去保护。
- 补充 Redis 限流单元测试，覆盖共享窗口拦截和 Redis 异常时的内存降级。
- 同步更新根目录 `README.md`、后端 `README.md`、`PROJECT_PLAN.md` 和环境变量示例，标记 Redis 共享限流适配器已接入。
- 新增 `deploy/systemd` 维护任务调度示例，包含过期加密会话清理、软删除文件清理和孤儿文件 dry-run 扫描的 service/timer。
- 调度建议为：过期加密会话每小时清理；软删除文件每天 03:20 清理超过 7 天、无引用且路径安全的文件；孤儿文件每周日 04:10 只 dry-run 扫描，真实删除仍需人工确认后显式执行 `--delete`。
- 同步更新根目录 `README.md`、后端 `README.md`、部署 `README.md` 和 `PROJECT_PLAN.md`，记录 systemd timer 安装方式、默认部署路径 `/opt/blog` 和孤儿文件人工删除要求。
- 新增真实 Redis 集成测试 `tests/test_rate_limit_redis_integration.py`，默认未设置 `BLOG_TEST_REDIS_URL` 时跳过；设置后会验证后台加密协商入口和后台登录入口在 Redis 共享限流后端下返回 429、携带 `Retry-After` 并记录安全事件。
- 将 Redis 客户端初始化显式设置为 RESP2 协议，兼容本次临时 Windows Redis 5 和生产 Docker Redis 7。
- 由于 Docker Desktop daemon 未运行且本机 `wsl --update` 返回 403，本次改用一次性下载的 Windows Redis `v5.0.14.1` zip 在 `127.0.0.1:16379` 验证真实 Redis 集成测试；验证后已关闭 Redis 进程并删除临时目录。
- 新增真实运行库 HTTP 级闭环验证脚本 `backend/scripts/verify_runtime_publish_flow.py`，覆盖后台 `sensitive-v1` 加密登录、`content-v1` 上传公开图片、后台文章实时预览、创建并发布文章、公开文章列表与详情、封面缩略图、正文图片签名渲染、公开文件栏临时链接下载、后台鉴权下载和后台访问日志查询。
- 脚本默认从 `BLOG_VERIFY_ADMIN_USERNAME`、`BLOG_VERIFY_ADMIN_PASSWORD` 和 `BLOG_VERIFY_BASE_URL` 读取验证环境，验证完成后默认把测试文章归档，避免长期占用公开文章列表；传入 `--keep-published` 可保留公开状态。
- 使用真实运行库 `blog_codex_runtime` 跑通闭环验证，结果为 `post_id=9`、`post_slug=runtime-flow-verify-50d3b1ca`、`file_id=10`，并确认访问日志包含 `admin_file_download`、`post_image_render`、`post_image_thumbnail`、`public_file_download`、`public_file_temporary_url`、`public_post_detail` 和 `public_posts_list`。
- 本次为真实运行库验证创建了临时后台账号 `codex_verify_20260617`；验证后因测试文章作者外键引用不能直接删除用户，已撤销刷新令牌、移除角色、禁用账号并重置为随机密码，避免留下可用后台入口。
- 同步更新根目录 `README.md`、后端 `README.md` 和 `PROJECT_PLAN.md`，记录真实运行库闭环验证脚本，并按用户纠偏将下一步拉回“真实前端写作发布闭环”这一核心目标。
- 补齐文章发布核心元数据：新增 `posts.seo_keywords` Alembic 迁移，后台文章表单可填写定时发布时间、分类、标签、SEO 标题、SEO 描述和 SEO 关键词。
- 后端文章创建/更新会自动创建缺失的分类和标签，并维护 `post_categories`、`post_tags` 关联；后台和公开文章响应都会返回 `category_names`、`tag_names` 与 `seo_keywords`。
- 定时发布语义已落地：`status=scheduled` 且 `published_at` 晚于当前时间的文章不会出现在公开列表和详情；到点后公开查询可见。
- 前台文章列表和详情开始展示分类与标签；文章详情会使用 SEO 标题、描述和关键词更新浏览器标题、`description` 与 `keywords` meta。
- 真实运行库验证脚本扩展为覆盖分类、标签、SEO 信息和未来定时文章不提前公开；使用真实运行库再次跑通，结果为 `post_id=12`、`post_slug=runtime-flow-verify-7b7986d2`、`file_id=10`。
- 本次真实运行库验证创建了临时后台账号 `codex_verify_article_20260617`；验证后已归档 `runtime-flow-verify%` 验证文章、撤销刷新令牌、移除角色、禁用账号并重置随机密码。
- 同步更新根目录 `README.md`、后端 `README.md` 和 `PROJECT_PLAN.md`，标记文章定时发布、分类、标签和 SEO 信息已完成，并将下一步调整为用户指定的友链管理。
- 补齐 M1 操作审计闭环：`LogService` 与 `LogRepository` 新增 `record_audit_log`，后台文章、页面、文件、友链、导航和设置的关键写操作会写入 `audit_logs`，记录操作者、动作、实体、IP、UA 和最小变更摘要，不记录正文、密钥、Token 或完整设置值。
- 前端后台日志页新增“操作”标签，接入 `/api/admin/audit-logs`，现在可在同一日志页查看操作审计、访问日志、登录日志和安全事件。
- 同步更新后端 `README.md` 和 `PROJECT_PLAN.md`，将 M1 认证与后台框架阶段标记为已完成，后续进入 M2 文章与页面、M3 文件管理的收尾验收。
- 补齐 M2 公开页面详情链路：新增 `GET /api/public/pages/{slug}`，只返回 `status=published` 且未软删除的独立页面，草稿、归档、未发布或不存在页面返回 404，并写入 `access_logs`。
- 前端新增公开独立页面路由 `/:slug` 和 `PageDetailPage`，复用 `MathHtml` 与 `usePageSeo` 展示后台发布的关于、项目等页面；该路由放在 `/posts`、`/links`、`/files`、`/sites` 等固定前台路由之后，避免抢占系统入口。
- 同步更新后端 `README.md`、前端 `README.md` 和 `PROJECT_PLAN.md`，记录公开页面 API、前端路由顺序和 M2 下一步验收方向。

### 进行中

- M1 认证与后台框架已完成；M2 文章与页面、M3 文件管理、M4 友链与小网站跳转已完成真实 MySQL 临时库闭环验收。M5 已补齐后端安全响应头兜底和上传文件备份/恢复脚本，当前继续进行部署验收和上线前检查清单整理。

### 阻塞与风险

- 若前端页面仍保留旧 dev server 状态，需刷新页面后再保存文章；后端已重启到当前代码。
- 实际执行 `cleanup-encryption-sessions` 会删除当前配置数据库里的过期会话记录；本次仅验证 CLI 子命令可见性和业务方法测试，未在未确认目标库的情况下直接运行清理命令。
- 后台文件下载接口返回文件流，不走 `content-v1` 加密信封；安全边界依赖后台 HttpOnly Cookie 或 Bearer Token 鉴权、`file:upload` 权限和后端路径校验。
- 实际执行 `cleanup-deleted-files` 会删除当前配置数据库中的软删记录和本地物理文件；本次只跑服务层单元测试和 CLI 可见性检查，未在未确认目标库与上传目录的情况下直接运行清理命令。
- `cleanup-orphan-files` 默认 dry-run 不删除文件；显式加 `--delete` 会删除当前配置上传目录中的孤儿文件，本次未在未确认目标库与上传目录的情况下执行真实删除。
- 本次真实清理验证仅使用 `blog_codex_cleanup_verify`、`blog_codex_cleanup_cli_verify` 和对应临时上传目录，未触碰当前运行库 `blog_codex_runtime`；MySQL 对重复 `DROP DATABASE IF EXISTS` 输出过一次“database doesn't exist”提示，但最终复查临时库和临时目录均不存在。
- systemd timer 示例默认 `WorkingDirectory=/opt/blog`，如果实际部署目录不同，安装前必须修改 `deploy/systemd/*.service`；孤儿文件 timer 只 dry-run，不自动执行 `--delete`。
- Docker Desktop daemon 当前不可用，`wsl --update` 返回 403；本次已用临时 Windows Redis 完成真实 Redis 联调，后续若要验证 Docker Compose 私有 Redis，需要先修复 Docker/WSL 环境。
- 真实运行库闭环验证会创建测试文章、页面、上传文件、友链申请和导航数据；脚本默认会把测试文章和页面归档、把验证友链改为拒绝并隐藏验证导航分组/条目，但上传文件与访问日志会保留，后续如需清理应先确认是否仍被 `file_usages` 引用。
- 本次运行库验证中复用了同一张验证图片文件 `file_id=10`；验证文章已归档，但验证图片和访问日志保留，后续文件清理前需要确认引用状态。
- 公开友链申请入口已接入应用限流，但公开加密会话协商仍会先发生；若后续遇到明显垃圾申请，需要继续评估验证码、黑名单或更细粒度的 URL 去重策略。
- `check-friend-links` 会访问外部站点，可能受网络波动、对方反爬、HEAD 支持不完整或临时 5xx 影响；本任务只记录状态码和失败，不自动修改人工审核状态。
- 公开站点导航图标当前使用外部 `icon_url` 直接加载，若对方站点防盗链、图标失效或网络不可达，前台只会缺失图标，不影响标题、描述、标签和跳转。
- RSS 与 sitemap 当前直接实时查询数据库生成 XML，适合当前规模；后续文章量明显增大或搜索引擎抓取频率升高时，再评估缓存或后台任务刷新静态文件。
- `/rss.xml`、`/sitemap.xml` 与 `/robots.txt` 的绝对链接依赖 `BLOG_PUBLIC_BASE_URL`，生产部署前必须确认该值为公网 HTTPS 域名。
- 生产 Nginx 已补充根级 SEO 文件反代规则；后续如果改为静态预渲染或 CDN 缓存，需要同步检查这些路径是否仍返回后端生成内容或等价静态文件。
- 当前 canonical 与 Open Graph 由 React 客户端运行时写入，能改善浏览器内分享状态，但对不执行 JavaScript 的搜索引擎或社交抓取器仍不如 SSR/SSG；后续若 SEO 要求提高，需要评估预渲染或服务端渲染。
- 分类/标签稳定 URL、公开友链页和公开站点目录页已纳入真实运行库 HTTP 验证脚本；脚本默认还会请求前端 `15173`，如果只启动后端而未启动前端，需通过 `BLOG_VERIFY_FRONTEND_URL` 指向可访问的前端站点，或先启动前端开发服务。
- 公开页分页回归脚本会向当前配置数据库写入临时友链、站点目录和公开文件；脚本已在 `finally` 中清理随机前缀数据，但如果进程被系统强杀，需用输出的 `prefix` 检查并手动清理残留记录。
- 公开页分页回归脚本默认使用 Playwright 的 `msedge` 通道；若运行环境没有 Edge，需要通过 `BLOG_VERIFY_BROWSER_CHANNEL` 指向可用 Chromium 通道，或先安装对应浏览器运行时。

### 下一步

- M5 部署验收：复查 Docker Compose、Nginx、环境变量示例、systemd 维护任务和生产端口暴露策略，确认公网只暴露 Nginx `80/443`。
- M5 上线前检查清单：把证书续期、备份外传、恢复演练、迁移前备份、维护任务 timer 和公网入口检查整理为可执行清单。

### 验证

- 友链和导航分组管理接入后已运行 `uv run ruff check app tests/test_admin_links_api.py`，通过。
- 友链和导航分组管理接入后已运行 `uv run pytest tests/test_admin_links_api.py tests/test_public_content_api.py`，35 个测试通过；仍存在 FastAPI/Starlette TestClient 上游弃用警告。
- 友链和导航分组管理接入后已运行 `npm.cmd run lint`，通过。
- 友链和导航分组管理接入后已运行 `npm.cmd run build`，通过；仍存在 KaTeX 引入后的 Vite 主 chunk 超过 500KB 提示。
- 友链和导航分组管理接入后已运行 `git diff --check`，未发现空白或行尾问题。
- 小网站导航点击统计接入后已运行 `uv run pytest tests/test_public_content_api.py tests/test_admin_links_api.py`，29 个测试通过；仍存在 FastAPI/Starlette TestClient 上游弃用警告。
- 小网站导航点击统计接入后已运行 `npm.cmd run lint`，通过。
- 导航图标/标签编辑接入后已运行 `uv run ruff check app tests/test_admin_links_api.py tests/test_public_content_api.py`，通过。
- 导航图标/标签编辑接入后已运行 `uv run pytest tests/test_admin_links_api.py tests/test_public_content_api.py`，36 个测试通过；仍存在 FastAPI/Starlette TestClient 上游弃用警告和一次 `HTTP_422_UNPROCESSABLE_ENTITY` 常量弃用提示。
- 导航图标/标签编辑接入后已运行 `npm.cmd run lint`，通过。
- 导航图标/标签编辑接入后已运行 `npm.cmd run build`，通过；仍存在 KaTeX 引入后的 Vite 主 chunk 超过 500KB 提示。
- 真实运行库脚本扩展后已运行 `uv run ruff check scripts\verify_runtime_publish_flow.py`，通过。
- 真实运行库脚本扩展后已运行 `uv run python scripts\verify_runtime_publish_flow.py --help`，通过。
- 已创建真实 MySQL 临时库 `blog_codex_m2m3_verify_20260617184907`，设置临时上传目录 `backend/var/m2m3-verify-20260617184907`，运行 `uv run alembic upgrade head`，从空库迁移到 `20260617_0005`。
- 已在真实临时库创建一次性后台管理员 `codex_m2m3_verify`，启动本地后端 `uv run python main.py` 与前端 `npm.cmd run dev -- --host 127.0.0.1 --port 15173`，后端 `/healthz` 返回 200，前端首页返回 200。
- 已在真实临时库运行增强后的 `uv run python scripts\verify_runtime_publish_flow.py --timeout 30`，通过；覆盖后台创建页面、公开页面访问、文章发布、分类/标签、RSS、sitemap、robots.txt、前端 SEO 元信息、公开/私有文件访问、文件引用追踪、后台文章/文件列表分页和访问日志。
- 已在真实临时库运行 `uv run python scripts\verify_public_page_pagination.py --timeout 30`，通过；`/links?page=2`、`/sites?page=2`、`/files?page=2` 在 desktop/mobile 视口均无横向溢出，临时种子数据清理后 `remaining_seed_rows` 为 0。
- 真实库验收结束后已停止本次启动的后端与前端服务，确认 `18080`、`15173`、`14173` 均未监听；已删除临时数据库与临时上传目录。
- M4 友链/导航脚本扩展后已运行 `uv run ruff check scripts\verify_runtime_publish_flow.py`，通过。
- M4 友链/导航脚本扩展后已运行 `uv run python scripts\verify_runtime_publish_flow.py --help`，通过。
- 已创建真实 MySQL 临时库 `blog_codex_m4_verify_20260617203644`，设置临时上传目录 `backend/var/m4-verify-20260617203644`，迁移到 Alembic head，并创建一次性后台管理员 `codex_m4_verify_20260617203644`。
- 已在真实临时库运行 M4 增强后的 `uv run python scripts\verify_runtime_publish_flow.py --timeout 30`，通过；输出包含 `post_id=1`、`post_slug=runtime-flow-verify-b1ec6808`、`page_id=1`、`page_slug=runtime-flow-verify-page-924f64e4`、`file_id=1`、`private_file_id=2`、`approved_friend_link_id=1`、`rejected_friend_link_id=2`、`site_item_id=1`。
- 本次 M4 真实库验收检查了 `/links:desktop`、`/sites:desktop`、`/links:mobile`、`/sites:mobile`，访问日志类型包含 `public_friend_link_application`、`public_friend_links_list`、`public_site_items_list` 和 `public_site_item_visit`。
- M4 真实库验收结束后已停止本次启动的后端与前端服务，确认 `18080`、`15173`、`14173` 均未监听；已删除临时数据库 `blog_codex_m4_verify_20260617203644` 和临时上传目录 `backend/var/m4-verify-20260617203644`。
- 本次 M4 脚本与文档收口后已运行 `git diff --check`，未发现空白或行尾问题；并再次确认 `18080`、`15173`、`14173` 均未监听。
- M5 安全响应头接入后已运行 `uv run ruff check app\core\security.py tests\test_admin_security.py`，通过。
- M5 安全响应头接入后已运行 `uv run pytest tests\test_admin_security.py tests\test_health.py`，13 个测试通过；仍存在 FastAPI/Starlette TestClient 上游弃用警告。
- M5 安全响应头接入后已运行后端全量 `uv run ruff check .`，通过。
- M5 安全响应头接入后已运行后端全量 `uv run pytest`，115 个测试通过、2 个 Redis 集成测试因未设置 `BLOG_TEST_REDIS_URL` 跳过；仍存在 FastAPI/Starlette TestClient、cookies 和 `HTTP_422_UNPROCESSABLE_ENTITY` 上游弃用警告。
- 上传文件备份/恢复脚本接入后已运行 Git Bash `bash -n deploy/scripts/backup_mysql.sh deploy/scripts/restore_mysql.sh deploy/scripts/backup_uploads.sh deploy/scripts/restore_uploads.sh deploy/scripts/renew_cert.sh`，通过。
- 上传文件备份/恢复脚本接入后已用临时目录执行 smoke test：写入 `uploads/public/example.txt`，运行 `backup_uploads.sh` 生成 tar.gz，再用 `CONFIRM_RESTORE_UPLOADS=yes restore_uploads.sh` 恢复到独立目录并校验文件内容，临时目录已清理。
- 备份 systemd 示例接入后已运行文本结构检查，确认 `blog-backup-mysql.timer` 指向 `blog-backup-mysql.service`、`blog-backup-uploads.timer` 指向 `blog-backup-uploads.service`，两个 service 均包含 `WorkingDirectory=/opt/blog` 和对应备份脚本命令。
- M5 部署验收已运行 `docker compose -f deploy\docker-compose.yml -f deploy\docker-compose.prod.yml config --quiet`，通过。
- M5 部署端口结构已运行文本检查，确认生产 Compose 只映射 Nginx `80:80` 与 `443:443`，`backend`、`mysql`、`redis` 未配置宿主端口映射。
- 本次 M2/M3 验收脚本与文档更新后已运行后端全量 `uv run ruff check .`，通过。
- 本次 M2/M3 验收脚本与文档更新后已运行后端全量 `uv run pytest`，104 个测试通过、2 个 Redis 集成测试因未设置 `BLOG_TEST_REDIS_URL` 跳过；仍存在 FastAPI/Starlette TestClient 和 cookies 相关上游弃用警告。
- 本次 M2/M3 验收脚本与文档更新后已运行 `npm.cmd run lint`，通过。
- 本次 M2/M3 验收脚本与文档更新后已运行 `npm.cmd run build`，通过；仍存在 KaTeX 引入后的 Vite 主 chunk 超过 500KB 提示。
- 操作审计闭环补齐后已运行 `uv run ruff check app tests\test_admin_logs_api.py tests\test_admin_content_api.py tests\test_admin_files_api.py tests\test_admin_links_api.py tests\test_admin_settings_api.py`，通过。
- 操作审计闭环补齐后已运行 `uv run pytest tests\test_admin_logs_api.py tests\test_admin_content_api.py tests\test_admin_files_api.py tests\test_admin_links_api.py tests\test_admin_settings_api.py`，31 个测试通过；仍存在 FastAPI/Starlette TestClient 和 cookies 相关上游弃用警告。
- 操作审计闭环补齐后已运行 `npm.cmd run lint`，通过。
- 操作审计闭环补齐后已运行后端全量 `uv run ruff check .`，通过。
- 操作审计闭环补齐后已运行后端全量 `uv run pytest`，102 个测试通过、2 个 Redis 集成测试因未设置 `BLOG_TEST_REDIS_URL` 跳过；仍存在 FastAPI/Starlette TestClient 和 cookies 相关上游弃用警告。
- 操作审计闭环补齐后已运行 `npm.cmd run build`，通过；仍存在 KaTeX 引入后的 Vite 主 chunk 超过 500KB 提示。
- 操作审计闭环补齐后已运行 `git diff --check`，未发现空白或行尾问题。
- 公开页面详情链路接入后已运行 `uv run ruff check app tests\test_public_content_api.py`，通过。
- 公开页面详情链路接入后已运行 `uv run pytest tests\test_public_content_api.py`，20 个测试通过；仍存在 FastAPI TestClient 依赖的上游弃用警告。
- 公开页面详情路由接入后已运行 `npm.cmd run lint`，通过。
- 公开页面详情链路接入后已运行后端全量 `uv run ruff check .`，通过。
- 公开页面详情链路接入后已运行后端全量 `uv run pytest`，104 个测试通过、2 个 Redis 集成测试因未设置 `BLOG_TEST_REDIS_URL` 跳过；仍存在 FastAPI/Starlette TestClient 和 cookies 相关上游弃用警告。
- 公开页面详情路由接入后已运行 `npm.cmd run build`，通过；仍存在 KaTeX 引入后的 Vite 主 chunk 超过 500KB 提示。
- 公开页面详情链路接入后已运行 `git diff --check`，未发现空白或行尾问题。
- 公开页分页回归脚本新增后已运行 `uv run ruff check scripts\verify_public_page_pagination.py`，通过。
- 公开页分页回归脚本新增后已运行 `uv run python scripts\verify_public_page_pagination.py --help`，通过。
- 已启动本地后端 `uv run python main.py` 和前端 `npm.cmd run dev -- --host 127.0.0.1 --port 15173`，运行 `uv run python scripts\verify_public_page_pagination.py` 通过；脚本输出 `/links?page=2` 桌面/移动端均为 `第 2 / 3 页`，`/sites?page=2` 桌面/移动端均为 `第 2 / 3 页`，`/files?page=2` 桌面/移动端均为 `第 2 / 2 页`，所有视口 `scroll_width` 等于 `client_width`，`remaining_seed_rows` 为 0。
- 公开页分页回归脚本新增后已运行后端全量 `uv run ruff check .`，通过。
- 公开页分页回归脚本新增后已运行后端全量 `uv run pytest`，101 个测试通过、2 个 Redis 集成测试因未设置 `BLOG_TEST_REDIS_URL` 跳过；仍存在 FastAPI/Starlette TestClient 和 cookies 相关上游弃用警告。
- 公开页分页回归脚本新增后已运行 `npm.cmd run lint`，通过。
- 公开页分页回归脚本新增后已运行 `npm.cmd run build`，通过；仍存在 KaTeX 引入后的 Vite 主 chunk 超过 500KB 提示。
- 前台友链/站点/文件页服务端分页接入后已运行 `npm.cmd run lint`，通过。
- 前台友链/站点/文件页服务端分页接入后已运行 `npm.cmd run build`，通过；仍存在 KaTeX 引入后的 Vite 主 chunk 超过 500KB 提示。
- 前台友链/站点/文件页服务端分页接入后已启动本地前后端，通过浏览器检查 `/links`、`/sites`、`/files` 均加载完成且无横向溢出；验证结束后已关闭本次启动的服务，并确认 `18080`、`15173`、`14173` 均未监听。
- 真实运行库 HTTP 闭环脚本扩展后已运行 `uv run ruff check scripts\verify_runtime_publish_flow.py`，通过。
- 真实运行库 HTTP 闭环脚本扩展后已运行 `uv run python scripts\verify_runtime_publish_flow.py --help`，通过。
- 真实运行库 HTTP 闭环脚本扩展后已使用本地运行库和本次已启动的前后端服务执行 `uv run python scripts\verify_runtime_publish_flow.py`，通过；验证文章默认归档，临时后台账号已禁用并撤权。
- 分类与标签筛选溢出收敛后已运行 `npm.cmd run lint`，通过。
- 分类与标签筛选溢出收敛后已运行 `npm.cmd run build`，通过；仍存在 KaTeX 引入后的 Vite 主 chunk 超过 500KB 提示。
- 分类与标签独立公开路由接入后已运行 `uv run ruff check app tests\test_public_content_api.py`，通过。
- 分类与标签独立公开路由接入后已运行 `uv run pytest tests\test_public_content_api.py`，18 个测试通过；仍存在 FastAPI TestClient 依赖的上游弃用警告。
- 分类与标签独立公开路由接入后已运行后端全量 `uv run pytest`，101 个测试通过、2 个 Redis 集成测试因未设置 `BLOG_TEST_REDIS_URL` 跳过；仍存在 FastAPI/Starlette TestClient 和 cookies 相关上游弃用警告。
- 分类与标签独立公开路由接入后已运行 `npm.cmd run lint`，通过。
- 分类与标签独立公开路由接入后已运行 `npm.cmd run build`，通过；仍存在 KaTeX 引入后的 Vite 主 chunk 超过 500KB 提示。
- 前台归档筛选入口接入后已运行 `uv run ruff check .`，通过。
- 前台归档筛选入口接入后已运行 `uv run pytest tests\test_public_content_api.py tests\test_content_service.py`，21 个测试通过；仍存在 FastAPI TestClient 依赖的上游弃用警告。
- 前台归档筛选入口接入后已运行后端全量 `uv run pytest`，97 个测试通过、2 个 Redis 集成测试因未设置 `BLOG_TEST_REDIS_URL` 跳过；仍存在 FastAPI/Starlette TestClient 相关上游弃用警告。
- 前台归档筛选入口接入后已运行 `npm.cmd run lint`，通过。
- 前台归档筛选入口接入后已运行 `npm.cmd run build`，通过；仍存在 KaTeX 引入后的 Vite 主 chunk 超过 500KB 提示。
- 前台归档筛选入口接入后已运行 `git diff --check`，未发现空白或行尾问题。
- README Git 入口调整后已运行 `git diff --check`，未发现空白或行尾问题。
- 根目录 README 功能说明与 `deploy/README.md` 职责收敛后已运行 `git diff --check`，未发现空白或行尾问题。
- README 开发者文档重写后已运行 `git diff --check`，未发现空白或行尾问题。
- 公开分类与标签接口接入后已运行 `uv run ruff check .`，通过。
- 公开分类与标签接口接入后已运行 `uv run pytest tests\test_public_content_api.py tests\test_content_service.py`，20 个测试通过；仍存在 FastAPI TestClient 依赖的上游弃用警告。
- 公开分类与标签接口接入后已运行后端全量 `uv run pytest`，96 个测试通过、2 个 Redis 集成测试因未设置 `BLOG_TEST_REDIS_URL` 跳过；仍存在 FastAPI/Starlette TestClient 相关上游弃用警告。
- 公开分类与标签前端 API 封装接入后已运行 `npm.cmd run lint`，通过。
- 公开分类与标签前端 API 封装接入后已运行 `npm.cmd run build`，通过；仍存在 KaTeX 引入后的 Vite 主 chunk 超过 500KB 提示。
- 公开页面 canonical/Open Graph 基线接入后已运行 `npm.cmd run lint`，通过。
- 公开页面 canonical/Open Graph 基线接入后已运行 `npm.cmd run build`，通过；仍存在 KaTeX 引入后的 Vite 主 chunk 超过 500KB 提示。
- robots.txt 与 Nginx SEO 反代接入后已运行 `uv run ruff check .`，通过。
- robots.txt 与 Nginx SEO 反代接入后已运行 `uv run pytest tests\test_public_content_api.py tests\test_content_service.py`，18 个测试通过；仍存在 FastAPI TestClient 依赖的上游弃用警告。
- robots.txt 与 Nginx SEO 反代接入后已运行 `docker compose -f deploy\docker-compose.yml -f deploy\docker-compose.prod.yml config --quiet`，通过。
- 公开文章列表分类标签展示调整后已运行 `npm.cmd run lint`，通过。
- 公开文章列表分类标签展示调整后已运行 `npm.cmd run build`，通过；仍存在 KaTeX 引入后的 Vite 主 chunk 超过 500KB 提示。
- RSS/sitemap 初版接入后已运行 `uv run ruff check .`，通过。
- RSS/sitemap 初版接入后已运行 `uv run pytest tests\test_public_content_api.py tests\test_content_service.py`，17 个测试通过；仍存在 FastAPI TestClient 依赖的上游弃用警告。
- 友链状态检查任务接入后已运行 `uv run ruff check .`，通过。
- 友链状态检查任务接入后已运行 `uv run pytest tests\test_link_health.py tests\test_admin_links_api.py`，9 个测试通过；仍存在 FastAPI TestClient 依赖的上游弃用警告。
- 友链状态检查任务接入后已运行后端全量 `uv run pytest`，91 个测试通过、2 个 Redis 集成测试因未设置 `BLOG_TEST_REDIS_URL` 跳过；仍存在 FastAPI/Starlette TestClient 相关上游弃用警告。
- 友链状态检查任务接入后已运行 `uv run python -m app.cli --help`，确认 `check-friend-links` 子命令已注册。
- 友链状态检查后台展示接入后已运行 `npm.cmd run lint`，通过。
- 友链状态检查后台展示接入后已运行 `npm.cmd run build`，通过；仍存在 KaTeX 引入后的 Vite 主 chunk 超过 500KB 提示。
- 友链状态检查 systemd 示例接入后已运行文本结构检查，确认 service 包含 `WorkingDirectory=/opt/blog` 与 `check-friend-links` 命令，timer 指向 `blog-check-friend-links.service` 并包含 `OnCalendar`。
- 公开友链申请入口新增后已运行 `uv run ruff check .`，通过。
- 公开友链申请入口新增后已运行 `uv run pytest tests\test_public_content_api.py tests\test_admin_links_api.py tests\test_rate_limit.py`，20 个测试通过；仍存在 FastAPI TestClient 依赖的上游弃用警告。
- 公开友链申请入口新增后已运行 `uv run pytest`，89 个测试通过、2 个 Redis 集成测试因未配置 `BLOG_TEST_REDIS_URL` 跳过；仍存在 FastAPI/Starlette TestClient 相关上游弃用警告。
- 公开友链申请表单新增后已运行 `npm.cmd run lint`，通过。
- 公开友链申请表单新增后已运行 `npm.cmd run build`，通过。
- 公开友链申请入口新增后已运行 `git diff --check`，未发现空白或行尾问题。
- 已运行 `uv run ruff check .`，通过。
- 已运行 `uv run pytest tests\test_markdown_provider.py tests\test_public_content_api.py tests\test_admin_files_api.py tests\test_content_service.py`，29 个测试通过；仍存在 FastAPI TestClient 与 Starlette TestClient cookies 的上游弃用警告。
- 已运行 `npm.cmd run lint`，通过。
- 已运行 `npm.cmd run build`，通过；仍存在 KaTeX 引入后的 Vite 主 chunk 超过 500KB 提示。
- 已运行 `git diff --check`，未发现空白或行尾问题。
- 上传上限调整后已重新运行 `uv run ruff check .`、`npm.cmd run lint` 和 `git diff --check`，均通过。
- 缩略图接口和封面选择器分页优化后已重新运行 `uv run ruff check .`、`uv run pytest tests\test_admin_files_api.py tests\test_public_content_api.py`、`npm.cmd run lint` 和 `npm.cmd run build`，均通过；`npm.cmd run build` 仍存在 KaTeX 主 chunk 超过 500KB 的既有提示。
- 公开页封面缩略图接入后已重新运行 `uv run ruff check .`、`uv run pytest tests\test_admin_files_api.py tests\test_public_content_api.py`、`npm.cmd run lint` 和 `npm.cmd run build`，均通过；`npm.cmd run build` 仍存在 KaTeX 主 chunk 超过 500KB 的既有提示。
- 已使用本地真实运行后端解密请求 `GET /api/public/posts?limit=5&offset=0`，确认公开文章列表返回的 `cover_image_url` 为 `/api/public/posts/{slug}/files/{file_id}/thumbnail?...`；随后直接请求该公开缩略图地址返回 `200 image/jpeg`，示例响应大小约 25KB。
- 已运行 `uv run ruff check .`，通过。
- 已运行 `uv run pytest tests\test_admin_content_api.py tests\test_content_service.py tests\test_markdown_provider.py`，15 个测试通过；仍存在 FastAPI TestClient 依赖的上游弃用警告。
- 已运行 `npm.cmd run lint`，通过。
- 已运行 `npm.cmd run build`，通过；仍存在 KaTeX 引入后的 Vite 主 chunk 超过 500KB 提示。
- 已运行 `git diff --check`，未发现空白或行尾问题。
- 已重启后端并确认 `http://127.0.0.1:18080/healthz` 返回 200。
- 已检查本项目开发端口，确认 `18080`、`15173`、`14173` 均无监听。
- 列表分页、后台设置分区和移动端布局修正后已重新运行 `npm.cmd run lint`，通过。
- 列表分页、后台设置分区和移动端布局修正后已重新运行 `npm.cmd run build`，通过；仍存在 KaTeX 主 chunk 超过 500KB 的既有提示。
- 移动端文章列表封面和返回按钮遮挡修复后已重新运行 `npm.cmd run lint` 与 `npm.cmd run build`，均通过；仍存在 KaTeX 主 chunk 超过 500KB 的既有提示。
- 移动端公开页边距和后台登录页返回入口修复后已重新运行 `npm.cmd run lint` 与 `npm.cmd run build`，均通过；仍存在 KaTeX 主 chunk 超过 500KB 的既有提示。
- 后台移动端总览溢出修复后已重新运行 `npm.cmd run lint` 与 `npm.cmd run build`，均通过；仍存在 KaTeX 主 chunk 超过 500KB 的既有提示。
- 后台“最近素材”内部溢出修复后已重新运行 `npm.cmd run lint` 与 `npm.cmd run build`，均通过；仍存在 KaTeX 主 chunk 超过 500KB 的既有提示。
- 真实运行库闭环验证脚本新增后已运行 `uv run ruff check .`，通过。
- 已运行 `uv run python scripts/verify_runtime_publish_flow.py --help`，确认脚本参数说明可正常输出。
- 已运行 `uv run alembic upgrade head`，真实运行库迁移状态已到最新。
- 已启动本地后端 `uv run python main.py`，确认 `http://127.0.0.1:18080/healthz` 返回 200 后运行真实运行库闭环验证脚本，脚本返回 `ok: true`。
- 真实运行库闭环验证结束后已关闭本次启动的后端服务，并确认 `18080`、`15173`、`14173` 均无监听。
- 已清理本次真实运行库验证使用的临时后台账号权限：撤销刷新令牌、移除角色、禁用账号并重置随机密码。
- 已运行 `uv run pytest tests\test_admin_content_api.py tests\test_admin_files_api.py tests\test_public_content_api.py tests\test_admin_logs_api.py`，28 个测试通过；仍存在 FastAPI TestClient 与 Starlette TestClient cookies 的上游弃用警告。
- 已运行 `git diff --check`，未发现空白或行尾问题。
- 文章元数据接入后已运行 `uv run ruff check .`，通过。
- 文章元数据接入后已运行 `uv run pytest tests\test_content_service.py tests\test_admin_content_api.py tests\test_public_content_api.py`，18 个测试通过；仍存在 FastAPI TestClient 上游弃用警告。
- 文章元数据接入后已运行后端全量 `uv run pytest`，88 个测试通过、2 个 Redis 集成测试因未配置 `BLOG_TEST_REDIS_URL` 跳过；仍存在 FastAPI TestClient 与 Starlette TestClient cookies 的上游弃用警告。
- 已运行 `uv run alembic upgrade head --sql`，迁移升级 SQL 可生成并包含 `posts.seo_keywords`。
- 已运行 `uv run alembic downgrade 20260617_0005:20260616_0004 --sql`，迁移回滚 SQL 可生成。
- 已运行 `npm.cmd run lint`，通过。
- 已运行 `npm.cmd run build`，通过；仍存在 KaTeX 主 chunk 超过 500KB 的既有提示。
- 已在真实运行库执行 `uv run alembic upgrade head`，从 `20260616_0004` 升级到 `20260617_0005`。
- 已启动本地后端 `uv run python main.py` 并运行增强后的 `uv run python scripts/verify_runtime_publish_flow.py`，验证分类、标签、SEO 信息、未来定时文章不提前公开、公开文章详情和文件访问链路均通过。
- 真实运行库文章元数据验证结束后已关闭本次启动的后端服务，并确认 `18080`、`15173`、`14173` 均无监听。
- 后台维护任务入口和加密会话清理 CLI 接入后已运行 `uv run ruff check .`，通过。
- 后台维护任务入口和加密会话清理 CLI 接入后已运行 `uv run pytest tests\test_admin_encryption_api.py tests\test_encryption.py`，8 个测试通过；仍存在 FastAPI TestClient 依赖的上游弃用警告。
- 已运行 `uv run python -m app.cli --help`，确认 `cleanup-encryption-sessions` 子命令已注册。
- 后台私有文件鉴权下载接入后已运行 `uv run ruff check .`，通过。
- 后台私有文件鉴权下载接入后已运行 `uv run pytest tests\test_admin_files_api.py`，14 个测试通过；仍存在 FastAPI TestClient 与 per-request cookies 的上游弃用警告。
- 后台文件详情下载按钮接入后已运行 `npm.cmd run lint`，通过。
- 后台文件详情下载按钮接入后已运行 `npm.cmd run build`，通过；仍存在 KaTeX 主 chunk 超过 500KB 的既有提示。
- 软删除文件物理清理任务接入后已运行 `uv run ruff check .`，通过。
- 软删除文件物理清理任务接入后已运行 `uv run pytest tests\test_file_cleanup.py`，3 个测试通过。
- 已重新运行 `uv run pytest tests\test_admin_files_api.py tests\test_file_cleanup.py`，17 个测试通过；仍存在 FastAPI TestClient 与 per-request cookies 的上游弃用警告。
- 已运行 `uv run python -m app.cli --help`，确认 `cleanup-deleted-files` 子命令已注册。
- 孤儿文件清理任务接入后已运行 `uv run ruff check .`，通过。
- 孤儿文件清理任务接入后已运行 `uv run pytest tests\test_file_cleanup.py`，6 个测试通过。
- 已重新运行 `uv run pytest tests\test_admin_files_api.py tests\test_file_cleanup.py`，20 个测试通过；仍存在 FastAPI TestClient 与 per-request cookies 的上游弃用警告。
- 已重新运行 `uv run python -m app.cli --help`，确认 `cleanup-orphan-files` 子命令已注册。
- 已重新运行 `git diff --check`，未发现空白或行尾问题。
- 已重新运行后端全量 `uv run pytest`，85 个测试通过；仍存在 FastAPI TestClient 与 per-request cookies 的上游弃用警告。
- 已使用本机真实 MySQL 临时库 `blog_codex_cleanup_verify` 运行 Alembic 迁移和服务层文件清理闭环，确认软删除清理扫描 1 条、删除记录 1 条、删除物理文件 1 个；孤儿 dry-run 扫描 2 个、孤儿 1 个、删除 0 个；孤儿显式删除扫描 2 个、孤儿 1 个、删除 1 个。
- 已使用本机真实 MySQL 临时库 `blog_codex_cleanup_cli_verify` 运行 Alembic 迁移和 CLI 文件清理闭环，确认 `cleanup-deleted-files`、`cleanup-orphan-files` dry-run、`cleanup-orphan-files --delete` 均按预期输出和修改临时上传目录。
- 已确认 CLI 验证结束后 `blog_codex_cleanup_cli_verify` 临时库不存在，`backend/var/codex-cleanup-cli-verify` 临时上传目录不存在。
- Redis 限流适配器接入后已运行 `uv run ruff check .`，通过。
- Redis 限流适配器接入后已运行 `uv run pytest tests\test_rate_limit.py tests\test_admin_security.py tests\test_admin_encryption_api.py`，15 个测试通过；仍存在 FastAPI TestClient 上游弃用警告。
- Redis 限流适配器接入后已重新运行后端全量 `uv run pytest`，87 个测试通过；仍存在 FastAPI TestClient 与 per-request cookies 的上游弃用警告。
- Redis 限流适配器接入后已运行 `docker compose -f deploy\docker-compose.yml -f deploy\docker-compose.prod.yml config --quiet`，配置可展开。
- Redis 限流适配器接入后已运行 `git diff --check`，未发现空白或行尾问题。
- 维护任务 systemd 示例接入后已运行文本结构检查，确认 3 个 service 与 3 个 timer 均包含必要 section、调度时间、`WorkingDirectory=/opt/blog` 和预期 CLI 命令，且孤儿文件扫描 service 未包含 `--delete`。
- 维护任务 systemd 示例接入后已重新运行 `docker compose -f deploy\docker-compose.yml -f deploy\docker-compose.prod.yml config --quiet`，配置可展开。
- 维护任务 systemd 示例接入后已重新运行 `git diff --check`，未发现空白或行尾问题。
- 本机 Windows 环境没有 `systemd-analyze`，未能执行 systemd 原生 `verify`；已用文本结构检查覆盖示例文件关键字段，生产 Debian 上安装前仍建议运行 `systemd-analyze verify deploy/systemd/*.service deploy/systemd/*.timer`。
- 真实 Redis 集成测试接入后已运行 `uv run ruff check .`，通过。
- 未设置 `BLOG_TEST_REDIS_URL` 时已运行 `uv run pytest tests\test_rate_limit_redis_integration.py`，2 个测试按预期跳过；仍存在 FastAPI TestClient 上游弃用警告。
- 已下载一次性 Windows Redis `v5.0.14.1` zip 到临时目录并启动在 `127.0.0.1:16379`，设置 `BLOG_TEST_REDIS_URL=redis://127.0.0.1:16379/15` 后运行 `uv run pytest tests\test_rate_limit_redis_integration.py`，2 个测试通过；仍存在 FastAPI TestClient 上游弃用警告。
- 真实 Redis 集成测试结束后已确认没有 `redis-server` 遗留进程，临时目录 `%TEMP%\codex-blog-redis-verify` 不存在。
- 已重新运行后端全量 `uv run pytest`，87 个测试通过、2 个真实 Redis 集成测试因未设置 `BLOG_TEST_REDIS_URL` 跳过；仍存在 FastAPI TestClient 与 per-request cookies 的上游弃用警告。
- 真实 Redis 集成测试文档同步后已重新运行 `uv run ruff check .`，通过。
- 真实 Redis 集成测试文档同步后已重新运行 `uv run pytest tests\test_rate_limit.py tests\test_rate_limit_redis_integration.py`，5 个测试通过、2 个真实 Redis 集成测试因未设置 `BLOG_TEST_REDIS_URL` 跳过；仍存在 FastAPI TestClient 上游弃用警告。
- 真实 Redis 集成测试文档同步后已重新运行 `docker compose -f deploy\docker-compose.yml -f deploy\docker-compose.prod.yml config --quiet`，配置可展开。
- 真实 Redis 集成测试文档同步后已重新运行 `git diff --check`，未发现空白或行尾问题。

## 2026-06-16

### 已完成

- 新增后端 `RateLimitService` 与单进程内存限流器，登录入口和加密协商入口已接入可配置限流。
- 限流命中会返回 `429`，携带 `Retry-After`，并写入 `security_events` 安全事件日志。
- 新增后台日志查询接口：`GET /api/admin/audit-logs`、`GET /api/admin/login-logs`、`GET /api/admin/security-events`，统一需要 `audit_log:read` 权限。
- 新增日志 Repository、Service 和响应 schema，保持 API、业务和数据库访问分层。
- 新增 `BLOG_ADMIN_LOGIN_RATE_LIMIT_MAX_ATTEMPTS`、`BLOG_ADMIN_LOGIN_RATE_LIMIT_WINDOW_SECONDS`、`BLOG_ENCRYPTION_SESSION_RATE_LIMIT_MAX_ATTEMPTS`、`BLOG_ENCRYPTION_SESSION_RATE_LIMIT_WINDOW_SECONDS` 配置，并同步后端与部署环境变量示例。
- 补充限流服务、限流命中安全事件和后台登录日志查询接口测试。
- 更新根目录 `README.md`、后端 `README.md` 和 `PROJECT_PLAN.md`，记录后台日志查询、入口限流和生产替换风险。
- 新增后台文章管理接口：`GET /api/admin/posts`、`POST /api/admin/posts`、`GET /api/admin/posts/{id}`、`PATCH /api/admin/posts/{id}`、`POST /api/admin/posts/{id}/publish`。
- 新增后台页面管理接口：`GET /api/admin/pages`、`POST /api/admin/pages`、`GET /api/admin/pages/{id}`、`PATCH /api/admin/pages/{id}`。
- 文章和页面管理接口响应已接入 `content-v1` 加密信封，写操作沿用后台 CSRF 防护和权限依赖。
- 新增内容 Repository、Service、schema 和临时安全 Markdown 渲染 Provider，先生成转义后的段落 HTML，后续替换为正式 Markdown/LaTeX 渲染与 sanitize 策略。
- 前端 API client 新增 `apiPatchEncrypted`，为后续后台文章和页面编辑页复用 `content-v1` 加密响应解密流程。
- 补充内容服务测试和后台内容 API 加密响应测试。
- 新增 `EncryptedApiRequest`、后端加密请求解密流程和前端请求体加密能力，后台文章与页面创建/更新请求已改为 `content-v1` 加密信封。
- 补充后台文章创建接口测试，覆盖 CSRF、`content-v1` 请求解密和响应加密路径。
- 将内容 HTML 生成从临时安全渲染器替换为 `markdown-it-py` + `mdit-py-plugins` + `bleach`：支持 Markdown、行内公式 `$...$`、块级公式 `$$...$$`，并统一执行 HTML sanitize。
- 新增 `bleach`、`markdown-it-py`、`mdit-py-plugins` 后端运行依赖，并更新 `uv.lock`。
- 补充 Markdown 渲染 Provider 测试，覆盖基础 Markdown、LaTeX 公式节点、危险 HTML 和危险链接清洗。
- 新增前端后台内容 API 封装，文章和页面列表、创建、更新、文章发布均复用 `content-v1` 加密响应解密，写操作使用 `content-v1` 加密请求体和 CSRF Token。
- 新增后台文章管理页 `/admin/posts`，支持文章列表、新建、编辑、发布、状态/可见性/SEO 字段编辑和后端 sanitize 后的 HTML 预览。
- 新增后台页面管理页 `/admin/pages`，支持页面列表、新建、编辑、导航显示、排序和 SEO 字段编辑。
- 后台侧边栏和权限路由新增“文章”“页面”入口，分别绑定 `post:read` / `post:write` / `post:publish` 与 `page:write` 权限。
- 更新后台内容表单、列表和预览样式，沿用当前 Yohaku 中性色、细边框和紧凑管理界面层级。
- 前后端联调发现后台浏览器请求会被 CORS 预检拦截，已将 `X-Encryption-Session` 加入后端 CORS 允许请求头，并补充预检测试。
- 前后端联调发现内容创建响应在读取 `created_at` / `updated_at` 时触发 SQLAlchemy async 隐式 IO，已在内容服务提交后显式 refresh 返回对象。
- 前端联调发现 slug 输入的 `pattern` 在新版浏览器 `v` 正则模式下对未转义连字符报错，已修正文章和页面表单 slug pattern。
- 验证首页文章展示链路，确认当前首页仍读取前端 `samplePosts` 示例数据，后台新增并发布的文章不会出现在首页。
- 新增公开文章 API：`GET /api/public/posts` 与 `GET /api/public/posts/{slug}`，仅返回已发布、公开且未删除的文章。
- 公开文章列表响应不返回正文 HTML，详情响应返回后端 sanitize 后的 `content_html`。
- 前端首页“近期笔墨”和 `/posts` 文章列表已从 `samplePosts` 切换到真实 Public API，并补充加载、空列表和接口不可用状态。
- 新增公开文章详情页 `/posts/:slug`，支持展示发布时间、阅读时长、摘要和正文 HTML。
- 补充公开文章 API 测试与内容服务公开查询测试。
- 新增前端 `MathHtml` 组件，统一将后端 sanitize 后的 `.math.inline` / `.math.block` 节点交给 KaTeX 渲染。
- 前台文章详情、后台文章预览和后台页面预览已接入 KaTeX 公式渲染，页面管理补充了后端 HTML 预览栏。
- 后台内容管理界面补充 sticky 列表/预览、正文预览排版、公式块横向滚动和窄屏取消 sticky 的响应式处理。
- 已按用户要求将后续 Git 节奏调整为完成可验证小步后自动 commit 并 push。
- 将后台 `/admin/files` 从总览占位替换为文件管理页，包含文件搜索、文件列表、对象 key、可见性、引用信息和上传策略区。
- 将后台 `/admin/links` 从总览占位替换为友链与导航管理页，包含友链审核详情和小网站导航条目列表。
- 将后台 `/admin/settings` 从总览占位替换为站点设置页，包含公开站点信息表单、设置预览、社交入口和生产边界摘要。
- 新增前端文件管理临时数据模块，复用到总览文件队列和文件管理页。
- 后台总览“最近文章”和文章统计已从 `samplePosts` 切换为真实后台文章接口，避免继续显示演示文章。
- 清理前端公开友链、导航和站点设置中的 `example.com` / `example.org` 占位 URL，改为当前项目或账号相关入口。
- 新增后台设置 Repository、Service、Schema 和 Admin API，提供 `GET /api/admin/settings` 与 `PATCH /api/admin/settings/{key_name}`，设置列表和保存响应使用 `sensitive-v1` 加密信封，写入接口继续要求 CSRF 与 `setting:write` 权限。
- 前端 `/admin/settings` 已接入真实后台设置接口，读取并保存 `site_profile` 站点基础资料；保存成功后刷新查询缓存并提示“设置已保存”。
- 新增后台友链与导航 Repository、Service、Schema 和 Admin API，提供 `GET /api/admin/friend-links`、`PATCH /api/admin/friend-links/{link_id}/review` 与 `GET /api/admin/site-items`。
- 友链和导航后台接口统一使用 `content-v1` 加密信封；友链审核写操作继续要求 CSRF 与 `friend_link:review` 权限，导航读取入口要求 `site_nav:write` 权限。
- 前端 `/admin/links` 已从 `sampleLinks` / `sampleSites` 切换到真实后台接口，支持读取友链列表、审核通过/拒绝和读取导航条目。
- 后台友链接口补齐 `POST /api/admin/friend-links` 与 `PATCH /api/admin/friend-links/{link_id}`，创建和更新请求均使用 `content-v1` 加密请求体、CSRF 与 `friend_link:review` 权限。
- 前端 `/admin/links` 启用友链新建和编辑表单，保存后刷新真实友链列表并保留审核通过/拒绝操作。
- 修复加密篡改测试的构造方式，改为篡改 base64url 解码后的真实密文字节，避免只修改编码尾位时未改变密文内容。
- 后台导航条目接口补齐 `POST /api/admin/site-items` 与 `PATCH /api/admin/site-items/{item_id}`，创建和更新请求均使用 `content-v1` 加密请求体、CSRF 与 `site_nav:write` 权限。
- 前端 `/admin/links` 新增导航条目管理面板组件，支持导航新建、编辑和列表刷新；同时将 `AdminLinksPage` 从 576 行拆分到 335 行，避免页面文件继续堆积复杂业务逻辑。
- 新增后台文件 Repository、Service、Schema、本地存储 Provider 和 Admin API，提供 `GET /api/admin/files`、`POST /api/admin/files` 与 `DELETE /api/admin/files/{file_id}`。
- 文件列表、上传和删除响应统一使用 `content-v1` 加密信封；上传接口使用 multipart、CSRF 与 `file:upload` 权限，删除接口使用 CSRF 与 `file:delete` 权限。
- 文件上传支持 JPEG、PNG、GIF、WebP 和 PDF 白名单，校验扩展名、MIME 与文件头；新上传文件不再生成 `/uploads/...` 公开 URL，公开文件改为按需生成短时签名访问链接。
- 新增 `BLOG_UPLOAD_MAX_SIZE_BYTES` 配置并同步本地与部署环境变量示例；当前默认限制为 10MB。
- 前端 `/admin/files` 已从临时 `sampleFiles` 切换到真实后台接口，支持文件搜索、上传、软删除，并对公开文件按需生成、复制和打开短时访问链接；私有文件不显示公开链接。
- 补充后台文件 API 测试，覆盖 `content-v1` 加密响应、multipart 上传和删除入口。
- 后台总览页文件统计和“最近素材”已切换到真实后台文件接口，移除不再引用的 `sampleFiles` 临时数据文件，避免继续展示假文件。
- 清理后台和前台显得过于工程说明化的展示文案：删除设置页“登录与发布”说明块，将“安全基线”“生产边界”“上传策略”“后端 sanitize”等界面文案改为更贴近个人博客后台的日常说法。
- 公开文章、友链和站点目录读取已接入 `/api/public/encryption/sessions` 颁发的 public scope 会话，统一返回 `content-v1` 加密响应；加密信封不再携带 `encrypted` 与 `algorithm` 冗余字段。
- 新增公开文件下载入口 `/api/public/files/{file_id}/download?token=...`，后台通过加密接口生成带过期时间的访问链接，不再挂载上传目录为静态目录。
- 前端公开友链、站点目录和首页常用入口已移除 `sampleLinks` / `sampleSites` 假数据，改为读取真实 Public API。
- 新增文章正文图片渲染专用接口 `/api/public/posts/{slug}/files/{file_id}/render`，校验公开文章、公开 active 图片文件和文章内容引用关系后返回图片，避免 Markdown 正文图片依赖临时下载链接。
- 新增 `access_logs` 表、Repository/Service 和后台 `GET /api/admin/access-logs` 查询接口；公开内容读取、公开文件下载、文章图片渲染和后台短时链接生成都会写入访问日志。
- 后台日志接口已改为 `sensitive-v1` 加密响应，前端新增 `/admin/logs`，使用“访问 / 登录 / 事件”标签切换和固定高度列表，避免日志变多后撑长整页。
- 新增后台文章实时预览接口 `POST /api/admin/posts/preview`，使用 `content-v1` 加密请求、CSRF 与 `post:write` 权限，前端编辑正文或 slug 后会防抖请求真实后端 Markdown 渲染结果，不再必须点击保存才更新预览。
- 新增后台文件图片预览接口 `GET /api/admin/files/{id}/preview`，通过短时签名参数访问，后台文章预览中的 `/api/public/posts/{slug}/files/{file_id}/render` 图片引用会被转换为后台签名预览 URL。
- 公开文章详情返回时会把正文图片渲染地址补上 `expires` 与 `token`，裸访问文章图片渲染接口会返回 403，避免访客直接复制无签名接口长期打开或下载。
- 后台文件详情新增“复制文章引用”，复制格式为 `![文件名](/api/public/posts/{slug}/files/{file_id}/render)`，用于文章 Markdown 中保存稳定引用，再由公开详情或后台预览按场景签名。
- 新增公开站点资料接口 `/api/public/settings/site-profile`，首页、公开布局品牌、后台布局品牌和页面标题已读取真实站点设置；后台设置保存后会刷新公开站点资料缓存。
- 修复后台 Markdown 工具栏点击空白也插入图片语法的问题，将原先包裹按钮的标签结构改为普通字段组，只有点击链接或图片按钮才插入对应语法。
- 修复开发环境前端渲染 `/api/...` 图片时错误请求前端端口的问题，`MathHtml` 会把相对 API 资源地址转换到配置中的后端 API 地址。
- 使用本机真实 MySQL 运行库核对文件记录，确认文章引用的文件 `id=6` 指向 `public/2026/06/3d09695ad2e289b5a041f4c8.jpg`；因物理文件缺失导致后台预览 404，已从 `E:\文件\收藏图片\美图\140240924_p0_master1200.jpg` 恢复到上传目录。
- 后台文章创建、更新和发布流程新增文件使用记录同步：`cover_file_id` 记录为 `cover`，Markdown 正文中的 `/api/public/posts/{slug}/files/{file_id}/render` 引用记录为 `post_body`。
- 后台文章加密 API schema、前端类型和文章编辑表单已接入 `cover_file_id`，当前先以文件 ID 输入方式衔接现有文件管理页，后续再升级为文件选择器。
- 后台文章页抽离表单默认值、slug 校验和表单转换工具到 `features/content/postForm.ts`，将页面文件从 407 行降到 391 行。
- 修复实时预览 KaTeX 渲染后又被覆盖的问题：`MathHtml` 改为在 `useLayoutEffect` 中写入 HTML 并渲染公式，避免 React 后续状态重渲染再次覆盖已处理 DOM。
- 后端 Markdown 渲染启用表格语法，并放行 sanitize 后的 `table`、`thead`、`tbody`、`tr`、`th`、`td` 标签；前台正文和后台预览补充分隔线、斜体和表格样式。
- 修复新建文章默认 slug 为空导致保存体验差的问题：新建表单会按当前文章数生成 `post-N`，并跳过已有 slug。
- 后台文件列表和详情显示文件 ID，详情支持复制 ID，封面文件 ID 输入现在有明确来源。
- 前端 API client 会读取后端错误 `detail`，文章保存时将 slug 冲突、文件不存在和表单不完整映射为中文提示。
- 将后台文件详情拆分到 `features/files/FileDetail.tsx`，`AdminFilesPage` 回落到 291 行；`AdminPostsPage` 保持 398 行。
- 同步根目录 `README.md`、后端 `README.md` 和 `PROJECT_PLAN.md`，标记公开文件栏已完成，并更新文件引用追踪与后续计划。

### 进行中

- M1 认证与后台框架继续推进；后台登录、Cookie 会话、CSRF、权限菜单、`sensitive-v1` 加密响应、后台日志查询、入口限流、后台文章与页面管理接口已形成第一版后端闭环。文章、页面、文件、友链/导航、设置页和日志页已具备真实接口入口，后台文章编辑已接入不落库的真实预览渲染，公开前台文章、友链、站点目录、站点资料和文件访问已接入 public scope 的真实加密 Public API 与签名文件访问链路。

### 阻塞与风险

- 待确认真实域名、服务器环境、证书申请方式和对象存储选择。
- 当前限流器为单进程内存实现，适合 M1 单进程验证；生产多进程、多实例或横向扩展前，需要替换为 Redis 等共享存储适配器。
- 应用层加密协商已改为数据库保存短期会话密钥；仍需补充过期会话定时清理和更多审计记录。
- 公开文章、友链和站点目录已接入真实 Public API，但仍需补充更多端到端数据联调和公开空态视觉核验。
- 文件管理已形成列表、上传、软删除、公开文件栏、公开短时链接、文章正文图片渲染、后台签名预览、文章封面和正文图片使用记录最小闭环；私有文件鉴权下载、更多使用场景引用追踪、封面选择器、前台封面展示和物理清理任务仍需继续补齐。
- 本次已启动前后端和本机 MySQL 临时库完成真实登录、加密协商、文章创建、文章发布和页面创建联调；联调后按要求关闭前后端开发服务。
- 本次按用户最新要求，完成可验证小步后自动 commit 并 push。

### 下一步

- 继续将文件管理接入私有文件鉴权下载、更多使用场景引用追踪和物理清理任务。
- 将文章封面从手填文件 ID 升级为后台文件选择器，并在前台列表与详情中展示封面。
- 补充加密会话过期清理任务，并评估 Redis 限流适配器。
- 使用真实 MySQL 运行库继续做“后台上传图片 -> 复制文章引用 -> 设置封面 -> 文章实时预览 -> 发布文章 -> 前台首页、列表、详情图片可见 -> 公开文件栏下载 -> 后台日志可查”的端到端联调。

### 验证

- 已运行 `uv run ruff check .`，通过。
- 已运行 `uv run pytest`，39 个测试通过；仍存在 FastAPI TestClient 依赖的上游弃用警告。
- 已运行 `uv run alembic upgrade head --sql`，迁移升级 SQL 可生成。
- 已运行 `npm.cmd run lint`，通过。
- 已运行 `npm.cmd run build`，通过。
- 本次后台内容前端接入后已重新运行 `npm.cmd run lint`，通过。
- 本次后台内容前端接入后已重新运行 `npm.cmd run build`，通过。
- 本次前后端联调修复后已重新运行 `uv run ruff check .`，通过。
- 本次前后端联调修复后已重新运行 `uv run pytest`，39 个测试通过；仍存在 FastAPI TestClient 依赖的上游弃用警告。
- 本次前后端联调修复后已重新运行 `npm.cmd run lint`，通过。
- 本次前后端联调修复后已重新运行 `npm.cmd run build`，通过。
- 已使用本机 MySQL 临时库 `blog_codex_verify` 运行 Alembic 迁移并创建临时管理员，通过 Playwright CLI 验证后台登录、`/admin/posts` 文章创建与发布、`/admin/pages` 页面创建。
- 联调完成后已关闭本项目启动或复用的前端 `15173` 与后端 `18080` 开发服务，确认两端口不再监听；已删除本机 MySQL 临时库 `blog_codex_verify`。
- 已启动前端并通过 Playwright CLI 打开首页，确认“近期笔墨”仍展示 `samplePosts` 的三篇示例文章，未出现后台联调新增的“校验文章”；验证后关闭前端开发服务。
- 公开文章链路接入后已重新运行 `uv run ruff check .`，通过。
- 公开文章链路接入后已重新运行 `uv run pytest`，43 个测试通过；仍存在 FastAPI TestClient 依赖的上游弃用警告。
- 公开文章链路接入后已重新运行 `npm.cmd run lint`，通过。
- 公开文章链路接入后已重新运行 `npm.cmd run build`，通过。
- 已启动前端预览服务并通过 Playwright CLI + Microsoft Edge 检查 `/`、`/posts`、`/posts/public-post`，确认公开路由均可渲染；由于本次未启动后端，页面按预期显示文章服务暂时不可用或文章未找到状态，控制台 fetch 错误来自后端 `18080` 未监听。验证后已关闭前端预览服务，确认 `14173` 不再监听。
- KaTeX 渲染接入后已重新运行 `npm.cmd run lint`，通过。
- KaTeX 渲染接入后已重新运行 `npm.cmd run build`，通过；构建产物包含 KaTeX 字体资源，Vite 提示主 chunk 超过 500KB，后续可按路由懒加载优化。
- KaTeX 渲染接入后已重新运行 `git diff --check`，通过。
- 已临时启动后端 `18080` 与前端 `15173`，通过 Playwright CLI + Microsoft Edge 登录后台，创建含 `$E=mc^2$` 的文章草稿，确认后台文章 HTML 预览中公式由 KaTeX 渲染；验证后已关闭前后端服务，确认 `18080` 与 `15173` 不再监听。
- 后台非文章管理页补齐后已重新运行 `npm.cmd run lint`，通过。
- 后台非文章管理页补齐后已重新运行 `npm.cmd run build`，通过；仍存在 KaTeX 引入后的 Vite 主 chunk 超过 500KB 提示。
- 后台非文章管理页补齐后已重新运行 `git diff --check`，通过。
- 已扫描 `frontend/src`，确认不再残留 `example.com`、`example.org`、`hello@example` 等前端展示占位域名。
- 已临时启动后端 `18080` 与前端 `15173`，通过 Playwright CLI + Microsoft Edge 验证 `/admin/files`、`/admin/links`、`/admin/settings` 均渲染为独立管理页；回到 `/admin` 后确认“最近文章”显示真实后台文章数据，不再显示 `samplePosts` 演示文章。
- 后台设置接口接入后已重新运行 `uv run ruff check .`，通过。
- 后台设置接口接入后已重新运行 `uv run pytest`，45 个测试通过；仍存在 FastAPI TestClient 依赖的上游弃用警告。
- 后台设置前端接入后已重新运行 `npm.cmd run lint`，通过。
- 后台设置前端接入后已重新运行 `npm.cmd run build`，通过；仍存在 KaTeX 引入后的 Vite 主 chunk 超过 500KB 提示。
- 后台设置接口接入后已重新运行 `git diff --check`，通过。
- 已临时启动后端 `18080` 与前端 `15173`，通过浏览器登录后台并在 `/admin/settings` 点击“保存设置”，确认真实设置接口可保存并返回“设置已保存”提示。
- 后台友链与导航接口接入后已重新运行 `uv run ruff check .`，通过。
- 后台友链与导航接口接入后已重新运行 `uv run pytest tests/test_admin_links_api.py`，5 个测试通过；仍存在 FastAPI TestClient 依赖的上游弃用警告。
- 后台友链创建编辑接入后已重新运行 `uv run pytest`，50 个测试通过；仍存在 FastAPI TestClient 依赖的上游弃用警告。
- 后台导航写入接入后已重新运行 `uv run pytest tests/test_admin_links_api.py`，7 个测试通过；仍存在 FastAPI TestClient 依赖的上游弃用警告。
- 后台导航写入接入后已重新运行 `uv run pytest`，52 个测试通过；仍存在 FastAPI TestClient 依赖的上游弃用警告。
- 后台友链与导航前端接入后已重新运行 `npm.cmd run lint`，通过。
- 后台友链与导航前端接入后已重新运行 `npm.cmd run build`，通过；仍存在 KaTeX 引入后的 Vite 主 chunk 超过 500KB 提示。
- 后台友链创建编辑前端接入后已重新运行 `npm.cmd run lint`，通过。
- 后台友链创建编辑前端接入后已重新运行 `npm.cmd run build`，通过；仍存在 KaTeX 引入后的 Vite 主 chunk 超过 500KB 提示。
- 后台导航写入前端接入和面板拆分后已重新运行 `npm.cmd run lint`，通过。
- 后台导航写入前端接入和面板拆分后已重新运行 `npm.cmd run build`，通过；仍存在 KaTeX 引入后的 Vite 主 chunk 超过 500KB 提示。
- 后台文件 API 接入后已重新运行 `uv run ruff check .`，通过。
- 后台文件 API 接入后已运行 `uv run pytest tests/test_admin_files_api.py`，3 个测试通过；仍存在 FastAPI TestClient 依赖的上游弃用警告。
- 后台文件前端接入后已重新运行 `npm.cmd run lint`，通过。
- 后台文件前端接入后已重新运行 `npm.cmd run build`，通过；仍存在 KaTeX 引入后的 Vite 主 chunk 超过 500KB 提示。
- 已使用真实 MySQL 临时库 `blog_codex_files_verify` 运行 Alembic 迁移并创建临时管理员，通过真实后端 API 验证加密协商、后台登录、`POST /api/admin/files` multipart 上传、`GET /api/admin/files` 列表读取和 `DELETE /api/admin/files/{file_id}` 软删除；上传对象 key 为 `public/2026/06/c47dd9465c00e9a0c8b85e9e.png`，物理文件曾写入 `backend/var/uploads-files-verify`。
- 已按用户提醒改用当前 `.env` 的真实本地库 `blog_codex_runtime` 做浏览器可见联调，通过真实 API 上传并保留 1 条文件记录；已确认额外临时库 `blog_codex_files_verify` 不存在，当前 MySQL 仅剩 `blog_codex_runtime` 这个博客本地库。
- 设置页说明块删除和前端文案清理后已重新运行 `npm.cmd run lint`，通过。
- 设置页说明块删除和前端文案清理后已重新运行 `npm.cmd run build`，通过；仍存在 KaTeX 引入后的 Vite 主 chunk 超过 500KB 提示。
- 已临时启动后端 `18080` 与前端 `15173`，通过 Playwright CLI + Microsoft Edge 登录后台并打开 `/admin/links`，确认友链列表和导航条目接口均返回 200，页面显示真实接口空态；登录前 `/api/admin/auth/me` 的 401 属于会话探测预期现象。
- 后台友链与导航接入后已重新运行 `git diff --check`，通过；验证后已关闭临时前后端服务，确认 `18080` 与 `15173` 无监听。
- 已临时启动后端 `18080` 与前端 `15173`，通过 Playwright CLI + Microsoft Edge 登录后台，在 `/admin/links` 新建“Codex验证友链”并编辑为“Codex验证友链已编辑”，确认 `POST /api/admin/friend-links` 与 `PATCH /api/admin/friend-links/1` 均返回 200；验证后已关闭临时前后端服务。
- 后台友链创建编辑接入后已重新运行 `git diff --check`，通过；验证后确认 `18080` 与 `15173` 无监听。
- 已临时启动后端 `18080` 与前端 `15173`，通过 Playwright CLI + Microsoft Edge 登录后台，在 `/admin/links` 新建“Codex验证导航”并编辑为“Codex验证导航已编辑”，确认 `POST /api/admin/site-items` 与 `PATCH /api/admin/site-items/1` 均返回 200；验证后已关闭临时前后端服务。
- 后台导航写入接入后已重新运行 `git diff --check`，通过；验证后确认 `18080` 与 `15173` 无监听。
- 公开加密、文件访问与日志接入后已重新运行 `uv run ruff check .`，通过。
- 公开加密、文件访问与日志接入后已重新运行 `uv run pytest`，69 个测试通过；仍存在 FastAPI TestClient 依赖的上游弃用警告。
- 公开加密、文件访问与日志接入后已重新运行 `npm.cmd run lint`，通过。
- 公开加密、文件访问与日志接入后已重新运行 `npm.cmd run build`，通过；仍存在 KaTeX 引入后的 Vite 主 chunk 超过 500KB 提示。
- 本次文章文件使用记录小步已运行 `uv run pytest tests\test_content_service.py tests\test_admin_content_api.py tests\test_admin_files_api.py`，20 个测试通过；仍存在 FastAPI TestClient 与 Starlette cookies 弃用警告。
- 本次文章文件使用记录小步已运行 `npm.cmd run lint`，通过。
- 本次实时预览覆盖修复后已运行 `npm.cmd run lint`，通过。
- 本次实时预览覆盖修复后已运行 `npm.cmd run build`，通过；仍存在 KaTeX 引入后的 Vite 主 chunk 超过 500KB 提示。
- 本次 Markdown 表格、默认 slug、文件 ID 来源和保存错误提示修复后已运行 `uv run pytest tests\test_markdown_provider.py tests\test_content_service.py tests\test_admin_content_api.py tests\test_admin_files_api.py`，25 个测试通过；仍存在 FastAPI TestClient 与 Starlette cookies 弃用警告。
- 本次 Markdown 表格、默认 slug、文件 ID 来源和保存错误提示修复后已运行 `npm.cmd run lint`，通过。
- 本次 Markdown 表格、默认 slug、文件 ID 来源和保存错误提示修复后已运行 `npm.cmd run build`，通过；仍存在 KaTeX 引入后的 Vite 主 chunk 超过 500KB 提示。
- 文章实时预览、签名图片预览和站点资料接入后已重新运行 `uv run ruff check .`，通过。
- 文章实时预览、签名图片预览和站点资料接入后已重新运行 `uv run pytest`，69 个测试通过；仍存在 FastAPI TestClient 依赖的上游弃用警告。
- 文章实时预览、签名图片预览和站点资料接入后已重新运行 `npm.cmd run lint`，通过。
- 文章实时预览、签名图片预览和站点资料接入后已重新运行 `npm.cmd run build`，通过；仍存在 KaTeX 引入后的 Vite 主 chunk 超过 500KB 提示。
- 已重启后端 `18080` 与前端 `15173`，确认 `/healthz` 和前端首页返回 200。
- 已通过真实后端日志确认 `/api/admin/posts/preview` 返回 200，恢复缺失物理文件后，文章预览图片对应的 `/api/admin/files/6/preview?...` 不再因文件缺失而 404。

## 2026-06-15

### 已完成

- 前台 UI 按 Innei/Yohaku 风格重做，新增 `@yohaku/design-system` 设计契约依赖，并在 `frontend/src/index.css` 中镜像 Yohaku token。
- 重做公开首页 `/`：纸面背景、雨线氛围、头像身份区、引文统计、圆形社交入口、Recent Writing 时间线、碎念/来信双栏和底部浮动导航。
- 重做公开内页 `/posts`、`/links`、`/sites`：统一大留白标题区、serif 中文标题、低对比说明文字、细分隔线列表和 Yohaku 状态标签。
- 同步调整 `/admin/login` 和后台工作台视觉：使用同一套中性色、梅色 accent、细边框、轻玻璃和 serif 标题层级。
- 将 `AuthProvider` 从全站根节点移动到后台路由分支，避免公开页面在后端未启动时请求后台加密会话接口。
- 更新 `frontend/index.html` 页面标题为“静默书房”。
- 创建 `PROJECT_PLAN.md`，完成个人博客系统项目计划书。
- 将架构升级为公网部署优先设计，补充 HTTPS、Nginx、内网隔离、备份、监控和安全基线。
- 补充面向对象、设计模式、解耦、单文件体量和重构要求。
- 创建 `AGENT.md`，固化后续开发协作规范。
- 补充版本号规则：项目版本采用 `X.Y.Z`，Git tag 和发布名称采用 `vX.Y.Z`，非正式版一律 `v0.y.z`。
- 补充 Git/GitHub 管理规则：默认 `main` 分支，改动后必须 commit 并 push。
- 已通过 `winget` 安装 GitHub CLI `2.94.0`。
- 已确认 GitHub CLI 登录账号 `ChaceQC`。
- 已确认远端仓库 `ChaceQC/blog` 尚未存在。
- 新增 `.gitignore`，覆盖环境变量、密钥、依赖目录、构建产物、上传文件、备份和本地运行数据。
- 在 `PROJECT_PLAN.md` 和 `AGENT.md` 中补充 `.gitignore` 与依赖锁文件管理规则。
- 已将本地默认分支调整为 `main`。
- 已创建 GitHub 私有仓库 `ChaceQC/blog`，并配置 `origin` remote。
- 已创建初始提交并推送 `main` 分支到 GitHub。
- 更新提交说明规范：后续 commit message 统一使用中文说明，可保留英文类型前缀。
- 按最新协作要求补充开发环境为 Windows 11，生产部署环境为 Linux Debian。
- 补充分支与提交节奏：日常开发使用 `dev` 分支，一个完整功能完成后再合并到 `main`，实现过程按可验证小步 commit 并 push。
- 已创建并切换到本地 `dev` 分支，后续开发在 `dev` 上推进。
- 按最新协作要求补充语言规范：界面文案、说明文字、代码注释、README 和项目文档默认使用中文。
- 补充文件命名规范：真实文件路径、目录名、对象 key、代码导入路径和真实存储文件名使用英文，中文文件名作为展示名等单独字段保存。
- 初始化 `backend` 后端工程，使用 `uv` 管理 FastAPI 依赖和开发工具。
- 创建后端 `app` 分层结构：`api`、`core`、`models`、`schemas`、`services`、`repositories`、`providers`、`tasks`。
- 实现 FastAPI 应用工厂、Trusted Host、CORS、安全配置校验、结构化日志、数据库连接和 `/healthz`、`/readyz` 健康检查。
- 按计划书拆分用户权限、文章页面、文件、友链、导航站点、系统设置和日志相关 SQLAlchemy 模型。
- 初始化 Alembic 目录，并将迁移环境接入应用配置与 SQLAlchemy metadata。
- 初始化 `frontend` 前端工程，使用 React + TypeScript + Vite + npm。
- 创建前台路由骨架：首页、文章列表、友链、站点导航。
- 创建后台路由骨架：后台布局、侧边栏、内容状态、最近文章和文件队列预览。
- 清理 Vite 默认示例页面和默认素材，替换为中文 README、中文界面文案和项目 favicon。
- 前端文件示例已按规则拆分为英文 `objectKey` 和中文 `displayName`。
- 新增部署骨架：`deploy/docker-compose.yml`、`deploy/docker-compose.prod.yml`、Nginx 镜像模板、环境变量示例和部署说明。
- 新增 MySQL 备份、恢复和 Let's Encrypt 证书申请/续期脚本。
- 新增 `.gitattributes`，强制 shell、Compose、Dockerfile 等工程文件使用 LF 行尾，适配 Debian 部署。
- 修正 `.gitignore`，确保 `deploy/env/*.env` 被忽略但 `deploy/env/*.env.example` 可提交。
- 测试完成后已关闭本项目启动的 Vite 开发服务器，确认 `127.0.0.1:5173` 不再监听；`127.0.0.1:3000` 为 QQ 进程，未关闭。
- 补充本地开发端口规范：避免使用常见端口，前端默认 `15173`，后端默认 `18080`。
- 补充配置外置规范：端口、域名、数据库连接、CORS、Trusted Host、上传目录、API 地址等配置必须放在独立配置文件或环境变量中。
- 新增 `backend/.env.example`，后端本地端口、数据库连接、CORS、Trusted Host、上传目录等配置通过 `Settings` 从 `.env.example` 或 `.env` 读取。
- 新增 `frontend/config/development.json`，前端开发端口、预览端口和 API 地址由 Vite 配置读取，不再写死在 `package.json` 启动脚本中。
- 更新 `deploy/env/backend.env.example`，补齐后端运行所需配置字段。
- 新增根目录 `README.md`，记录整个项目总览、当前阶段、目录结构、本地开发、验证命令、部署边界和文档维护规则。
- 在 `AGENT.md` 和 `PROJECT_PLAN.md` 中补充要求：实现、重构、测试、部署配置或规则变化时，必须实时更新 `README.md`、`PROJECT_PLAN.md`、`PROJECT_PROGRESS.md` 和 `AGENT.md` 中受影响的内容。
- 新增初始 Alembic 迁移 `20260615_0001_initial_schema.py`，覆盖用户权限、文章页面、文件管理、友链、站点导航、系统设置和日志相关数据表。
- 初始迁移已处理 `users.avatar_file_id` 与 `files.uploader_id` 的循环外键，建表后再补加用户头像外键。
- 更新根目录 `README.md`、后端 `README.md` 和 `PROJECT_PLAN.md`，标记 M0 脚手架与初始迁移完成，并将下一步调整为 M1 认证与后台框架。
- 已将初始迁移作为第二个小步提交并推送到 `dev`，确认 `main` 可安全快进后，已用 `--ff-only` 将 `main` 快进到 `dev` 并推送。
- 新增后端后台认证接口：`POST /api/admin/auth/login`、`POST /api/admin/auth/refresh`、`POST /api/admin/auth/logout`。
- 新增认证核心工具，支持 Argon2id 密码校验、短期 Access Token 签发、Refresh Token 生成和哈希。
- 新增认证 Repository、Service 和 Policy 边界，登录成功记录登录日志，Refresh Token 支持存库、轮换和吊销。
- 新增认证请求/响应 schema，并将后台认证路由接入 `/api/admin`。
- 新增认证服务测试，覆盖登录成功、密码错误、刷新令牌轮换和退出吊销。
- 更新 `backend/.env.example` 和 `deploy/env/backend.env.example`，补充 Access Token 与 Refresh Token 有效期配置。
- 新增 `uv run python -m app.cli create-admin` 初始管理员创建命令，支持交互式输入密码。
- 新增初始管理员创建 Service 与 Repository，自动创建 `super_admin` 角色并绑定管理员用户。
- 新增初始管理员创建测试，覆盖创建用户、角色绑定和重复用户名拒绝。
- 新增 `cryptography` 后端运行依赖，支持 `asyncmy` 连接 MySQL 8 默认 `caching_sha2_password` 认证账号。
- 已使用根目录本地机密文件 `auth.txt` 中的 Windows MySQL root 凭据完成本机 MySQL 验证；该文件已加入 `.gitignore`，不会提交。
- 新增前端后台登录页 `/admin/login`、本地会话保存、后台路由保护和退出登录逻辑。
- 扩展前端 API client，支持后台认证 POST 请求。
- 使用 Playwright CLI + Microsoft Edge 检查 `/admin` 未登录重定向到 `/admin/login`，并保存本地截图到已忽略的 `output/playwright`。
- 更新 `.gitignore`，忽略 `auth.txt`、`.playwright-cli/` 和 `output/` 本地产物。
- 更新 `PROJECT_PLAN.md`，明确文章和页面正文支持 Markdown 与 LaTeX 公式语法，渲染结果必须统一做 HTML sanitize。
- 更新根目录 `README.md` 和后端 `README.md`，记录 Windows 本机 MySQL 可用于临时库真实迁移、初始管理员和认证流程验证；`auth.txt` 仅作本地机密文件使用，禁止提交。
- 新增后台当前用户接口 `GET /api/admin/auth/me` 和可复用 Bearer Token 鉴权依赖。
- 认证服务新增 Access Token 解析与当前用户加载能力，当前用户响应复用角色和权限聚合逻辑。
- 前端登录态启动时会通过 Cookie 调用当前用户接口恢复会话，失效 session 会自动进入未登录状态。
- 将浏览器后台会话从 `localStorage` Token 调整为 HttpOnly Cookie，前端不再持久保存 Access Token 和 Refresh Token。
- 新增后台 CSRF 双提交校验，刷新和退出等写操作需要携带 `X-CSRF-Token`。
- 新增后台权限依赖 `require_admin_permission`，并补充 CSRF、权限和会话响应安全测试。
- 前端后台菜单按当前用户权限过滤，直接访问无权限子路由时显示权限不足状态。
- 在 `PROJECT_PLAN.md` 中补充应用层加密传输规划：敏感后台数据使用 `sensitive-v1`，文章/页面/草稿等内容使用 `content-v1`，公开已发布文章仍兼顾 SEO 和缓存。
- 新增后端应用层加密信封基础 `backend/app/core/encryption.py`，提供 `sensitive-v1` 与 `content-v1` 两套独立 profile、HKDF 派生上下文和 AES-GCM JSON 信封。
- 新增后端应用层加密协商接口 `POST /api/admin/encryption/sessions`，使用浏览器兼容的 P-256 ECDH 生成短期会话密钥。
- 后端认证接口 `POST /api/admin/auth/login`、`POST /api/admin/auth/refresh` 和 `GET /api/admin/auth/me` 已支持请求携带 `X-Encryption-Session` 时返回 `sensitive-v1` 加密信封。
- 前端新增 WebCrypto 协商与解密工具，后台登录和当前用户恢复流程已接入 `sensitive-v1` 解密；`content-v1` 解密基础已可供后续文章、页面和草稿管理接口复用。
- 新增 `BLOG_ENCRYPTION_SESSION_EXPIRE_SECONDS` 配置，并同步 `backend/.env.example` 和 `deploy/env/backend.env.example`。
- 新增后端集成测试，覆盖协商短期密钥后解开登录接口返回的 `sensitive-v1` 加密信封。
- 更新 `README.md` 和 `PROJECT_PLAN.md`，记录加密协商接口、当前接入范围和数据库会话存储要求。
- 新增加密会话数据表 `encryption_sessions`、SQLAlchemy 模型、Repository 和 Alembic 迁移，开发环境与生产环境均通过数据库保存短期应用层加密会话。
- 移除认证接口的旧明文 JSON 响应形态，登录、刷新和当前用户接口现在强制要求 `X-Encryption-Session` 并返回 `sensitive-v1` 加密信封。
- 前端 encrypted API client 移除明文响应兜底，收到非加密响应会直接报错。
- 更新后端 `README.md`，同步加密协商、强制加密响应和最新迁移验证命令。

### 进行中

- M1 认证与后台框架正在推进，后台登录、Cookie 会话、CSRF、当前用户校验、菜单权限状态和 `sensitive-v1` 加密响应已形成第一版闭环。

### 阻塞与风险

- 待确认真实域名、服务器环境、证书申请方式和对象存储选择。
- 真实 MySQL 验证已在临时库完成；生产数据库迁移仍需在正式环境备份后执行。
- 应用层加密协商已改为数据库保存短期会话密钥；仍需补充过期会话定时清理、审计记录和限流。
- `content-v1` 已具备前端解密基础，但尚未接入实际文章、页面和草稿 CRUD 接口。

### 下一步

- 补充认证审计日志查询、加密协商接口限流、登录接口限流和限流命中日志。
- 将 `content-v1` 接入文章、页面和草稿管理接口，继续实现文章、文件、设置的最小 CRUD。

### 验证

- 已检查文档文件创建和 Git 工作区状态。
- 已验证 GitHub CLI 可通过 `C:\Program Files\GitHub CLI\gh.exe` 执行。
- 已检查 `.gitignore` 规则，确认 `uv.lock` 和 `package-lock.json` 不被忽略。
- 已验证 `.env`、`uploads/`、`backups/` 会被 `.gitignore` 忽略。
- 已运行 `uv run ruff check .`，通过。
- 已运行 `uv run pytest`，2 个健康检查测试通过；存在 FastAPI TestClient 依赖的上游弃用警告。
- 已运行 `npm run lint`，通过。
- 已运行 `npm run build`，通过。
- 已通过浏览器检查 `http://127.0.0.1:5173/admin`，确认中文界面、`zh-CN` 页面语言、中文展示名和英文文件路径展示正常。
- 已运行 `docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.prod.yml config`，配置可展开；确认公网端口只映射到 Nginx。
- 已使用 `C:\Program Files\Git\bin\bash.exe -n` 检查部署脚本语法，通过。
- 已检查本地监听端口，确认本项目开发服务器已关闭。
- 配置外置调整后已重新运行 `uv run ruff check .`、`uv run pytest`、`npm run lint`、`npm run build`，均通过。
- 已再次检查 `15173`、`18080`、`14173`、`5173`、`8000`，确认没有开发服务器监听。
- 已运行 `uv run alembic upgrade head --sql`，初始迁移升级 SQL 可生成。
- 已运行 `uv run alembic downgrade 20260615_0001:base --sql`，初始迁移回滚 SQL 可生成。
- 初始迁移新增后已重新运行 `uv run ruff check .`，通过。
- 初始迁移新增后已重新运行 `uv run pytest`，2 个健康检查测试通过；仍存在 FastAPI TestClient 依赖的上游弃用警告。
- 已运行 `git diff --check`，未发现空白或行尾问题。
- 已确认 `main...dev` 与 `origin/main...origin/dev` 均为 `0 9`，`main` 可安全快进到 `dev`。
- 已运行 `git merge --ff-only dev`，`main` 快进成功并推送到 `origin/main`。
- 后端认证第一小步已运行 `uv run ruff check .`，通过。
- 后端认证第一小步已运行 `uv run pytest`，认证服务和健康检查共 7 个测试通过；仍存在 FastAPI TestClient 依赖的上游弃用警告。
- 初始管理员创建小步已运行 `uv run ruff check .`，通过。
- 初始管理员创建小步已运行 `uv run pytest`，认证服务、初始管理员创建和健康检查共 9 个测试通过；仍存在 FastAPI TestClient 依赖的上游弃用警告。
- 已运行 `uv run python -m app.cli --help`，CLI 入口可正常加载。
- 已在本机 MySQL 临时库 `blog_codex_migration_test` 上运行 `uv run alembic upgrade head`，真实建表通过。
- 已在本机 MySQL 临时库运行 `uv run python -m app.cli create-admin`，初始管理员创建通过。
- 已在本机 MySQL 临时库通过服务层完成登录、刷新令牌和退出流程；本地开发密钥偏短时会触发 PyJWT 安全长度警告，测试已改用 32 位以上临时密钥。
- 已在本机 MySQL 临时库运行 `uv run alembic downgrade base`，真实回滚通过；回滚后临时库仅剩 Alembic 版本表，随后已删除整个临时库。
- 前端登录页小步已运行 `npm.cmd run lint`，通过。
- 前端登录页小步已运行 `npm.cmd run build`，通过。
- 已使用 Playwright CLI 打开 `http://127.0.0.1:15173/admin` 并确认重定向到 `/admin/login`。
- 已通过截图检查后台登录页视觉状态，未发现空白或明显布局错位。
- 文档补充后已运行 `git diff --check`，未发现空白或行尾问题。
- 当前用户接口小步新增后端认证服务测试，覆盖有效 Access Token 返回当前用户、无效 Access Token 拒绝。
- 当前用户接口小步新增健康路由测试，覆盖未携带 Bearer Token 访问 `/api/admin/auth/me` 返回 401。
- 当前用户接口小步已运行 `uv run ruff check .`，通过。
- 当前用户接口小步已运行 `uv run pytest`，认证服务、初始管理员创建和健康检查共 12 个测试通过；仍存在 FastAPI TestClient 依赖的上游弃用警告。
- 当前用户接口小步已运行 `npm.cmd run lint`，通过。
- 当前用户接口小步已运行 `npm.cmd run build`，通过。
- 当前用户接口小步已运行 `git diff --check`，未发现空白或行尾问题。
- Cookie 会话、CSRF 和权限菜单小步已运行 `uv run ruff check .`，通过。
- Cookie 会话、CSRF、权限菜单和加密信封小步已运行 `uv run pytest`，认证服务、初始管理员创建、后台安全、加密信封和健康检查共 22 个测试通过；仍存在 FastAPI TestClient 依赖的上游弃用警告。
- Cookie 会话、CSRF 和权限菜单小步已运行 `npm.cmd run lint`，通过。
- Cookie 会话、CSRF 和权限菜单小步已运行 `npm.cmd run build`，通过。
- Cookie 会话、CSRF、权限菜单和加密信封小步已运行 `git diff --check`，未发现空白或行尾问题。
- 加密协商和前端解密接入后已运行 `uv run ruff check .`，通过。
- 加密协商和前端解密接入后已运行 `uv run pytest`，23 个测试通过；仍存在 FastAPI TestClient 依赖的上游弃用警告。
- 加密协商和前端解密接入后已运行 `npm.cmd run lint`，通过。
- 加密协商和前端解密接入后已运行 `npm.cmd run build`，通过。
- 加密会话改为数据库存储并移除旧响应形态后已运行 `uv run ruff check .`，通过。
- 加密会话改为数据库存储并移除旧响应形态后已运行 `uv run pytest`，24 个测试通过；仍存在 FastAPI TestClient 依赖的上游弃用警告。
- 加密会话改为数据库存储并移除旧响应形态后已运行 `uv run alembic upgrade head --sql`，迁移升级 SQL 可生成。
- 加密会话改为数据库存储并移除旧响应形态后已运行 `uv run alembic downgrade 20260615_0002:20260615_0001 --sql`，迁移回滚 SQL 可生成。
- 加密会话改为数据库存储并移除旧响应形态后已运行 `npm.cmd run lint`，通过。
- 加密会话改为数据库存储并移除旧响应形态后已运行 `npm.cmd run build`，通过。
- 加密会话改为数据库存储并移除旧响应形态后已运行 `git diff --check`，未发现空白或行尾问题。
- Yohaku UI 重做后已运行 `npm.cmd run lint`，通过。
- Yohaku UI 重做后已运行 `npm.cmd run build`，通过。
- 已使用 Playwright CLI + Microsoft Edge 对 `http://127.0.0.1:15173/`、`/posts`、`/links`、`/sites`、`/admin/login` 截图检查，截图保存到已忽略的 `output/playwright`。

## 2026-06-18

### 已完成

- 优化后台管理公共布局：文章、页面、文件、友链和设置等页面的后台面板从紧挤三栏调整为列表侧栏 + 主编辑区 + 辅助预览区的响应式布局。
- 优化后台交互反馈：扩大列表行、分组行、标签页、输入框和按钮的命中区域，补充 hover、active 和键盘焦点状态。
- 修复前台与后台数据更新后界面不主动刷新的问题：增加查询缓存失效工具，后台写操作会同步失效对应的后台列表和公开页面缓存。
- 调整 React Query 默认刷新策略：保留 8 秒 `staleTime` 作为快速点击限流，窗口聚焦、网络恢复和过期后重新进入页面会自动拉取。
- 修复公开页面浏览器标题没有跟随站点设置的问题：页面 SEO 统一从公开站点资料读取站点名，全局标题组件只作为无页面 SEO 时的兜底。

### 进行中

- 后台管理体验继续细化，当前重点是布局可读性、状态刷新和标题一致性。

### 阻塞与风险

- 真实后台页面视觉截图需要可用的本地后端和数据库；本次主要通过前端构建、lint 与样式结构检查验证。
- 前端打包仍存在 Vite 大 chunk 提醒，暂不影响本次 UI 和刷新修复。

### 下一步

- 在真实后端数据环境下复查后台文章、文件、友链和设置页面的面板间距、保存后刷新和公开页面标题。

### 验证

- 已运行 `npm.cmd run build`，通过；Vite 仍提示主 chunk 大于 500 kB。
- 已运行 `npm.cmd run lint`，通过。
- 已关闭本次启动的前端开发服务，并确认 `15173` 无本项目开发服务监听。

## 2026-06-18

### 已完成

- 按 `https://innei.in/` 的公开页动效方向补充前台动画：顶部浮动导航入场、导航 active/hover 下划线、首页头像轻浮动、社交圆形按钮上浮、页面切入、滚动显现和时间线绘制。
- 强化公开列表交互：近期文章、文章归档、文件列表、站点入口、常用入口和碎念条目补充 hover 位移、标题强调、图标位移和封面缩放反馈。
- 补充 `prefers-reduced-motion` 兜底，用户系统关闭动效时不会强行动画。
- 保留公开导航半透明玻璃背景，让滚动时正文可轻微透出。
- 参考 `https://innei.in/` 的字体体系，将其实际下发的 `Instrument Sans` woff2 下载到本地资源，并接入 MiSans 中文分片 webfont，确保中文正文不再只依赖本机是否安装 MiSans。
- 修正公开页字体栈顺序，将 MiSans 提到系统 fallback 前面，避免 Windows 先走系统中文回退导致字体体感不变化。
- 为全站文本选区增加独立的自绘笔刷覆盖层：桌面端隐藏原生选区背景，按真实文字行绘制带斜切端点、纤维纹理和刷入动画的 accent 选区。
- 稳定选区笔刷拖动状态：选区行 key 不再绑定坐标和宽度，坐标取整并改用 `translate3d` 定位，避免拖选时反复重建 stroke 导致抖动。
- 调整选区笔刷适用边界：公开页和正文预览的可见文本默认可显示笔刷，隐藏文本、图标按钮和表单控件不生成笔刷覆盖。
- 按视觉复查反馈恢复公开页旧字体体系：移除新增的 Instrument Sans 与 MiSans webfont，公开页标题回到原有衬线字体气质。
- 收敛公开页大标题字号：首页主标题和文章归档页标题均下调 clamp 上限，避免标题在桌面首屏显得过重。
- 为文章正文和后台内容预览链接增加自定义标记样式，去掉默认下划线链接外观。

### 进行中

- 公开页视觉体验继续细化，下一步在真实内容环境下复查字体、正文链接和动效节奏。

### 阻塞与风险

- 本次本地视觉验证未启动后端，公开接口请求会报错并展示空态；动效、布局和导航遮挡已通过前端页面截图检查。
- 前端打包仍存在 Vite 大 chunk 提醒，暂不影响本次动效调整。

### 下一步

- 在真实后端数据环境下复查文章正文链接、选区样式、后台内容预览和 MiSans 字体加载体感。

### 验证

- 已运行 `npm.cmd run build`，通过；Vite 仍提示主 chunk 大于 500 kB。
- 已运行 `npm.cmd run lint`，通过。
- 已使用 Playwright CLI + Microsoft Edge 检查 `http://127.0.0.1:15173/` 桌面首屏、滚动状态和 390px 移动端截图，截图保存到已忽略的 `output/playwright`；控制台接口错误来自未启动后端。
- 已使用 Playwright CLI + Microsoft Edge 检查 `document.fonts`：`Instrument Sans` 可用，MiSans 中文分片已实际加载；文章正文链接为自定义标记样式且无默认下划线。
- 已使用 Playwright CLI + Microsoft Edge 选中首页标题并截图检查笔刷选区覆盖层，截图保存到已忽略的 `output/playwright/selection-brush.png`。
- 已使用 Playwright CLI + Microsoft Edge 模拟逐步扩大标题选区，确认同一行笔刷 stroke 在拖选过程中保持同一个 DOM 节点，截图保存到已忽略的 `output/playwright/selection-brush-stable.png`。
- 已使用 Playwright CLI + Microsoft Edge 检查标题、统计、列表标题可显示笔刷，社交图标按钮不生成笔刷矩形，截图保存到已忽略的 `output/playwright/selection-icon-buttons-skipped.png`。
- 已使用 Playwright CLI + Microsoft Edge 复查首页和文章归档页标题字号与字体，截图保存到已忽略的 `output/playwright/title-home-smaller.png` 与 `output/playwright/title-posts-smaller.png`。

## 2026-06-26

### 已完成

- 已根据文章点赞和浏览统计需求更新计划书：明确匿名访客企业级分层指纹、服务端 HMAC 派生、Redis/内存短时去重、幂等点赞状态机和防重放边界。
- 已确定公开文章列表 UI：左下角保留日期原位置，右下角只展示阅读时长、字数、浏览数和点赞数，不提供列表点赞操作；浏览数与点赞数使用低对比眼睛/爱心图标样式。
- 已确定文章详情 UI：桌面端在文章内容右侧边界附近竖向悬浮显示浏览数和点赞按钮，移动端回落到右下角安全区域内的横向悬浮控件。
- 新增 `posts.like_count` 和 `post_likes`，点赞记录按文章与匿名访客哈希唯一约束保存，物理删除文章时外键级联清理。
- 新增公开文章互动服务：浏览统计按匿名设备与风险指纹短时去重，点赞接口只接受目标布尔状态并由服务端固定步长更新计数，防止客户端传 `+n` / `-n`。
- 文章软删除流程已清理对应匿名点赞记录并重置浏览数、点赞数，避免旧公开互动数据随未来恢复流程带回。
- 前端新增版本化匿名设备指纹摘要，结合本地匿名设备 ID、浏览器/设备能力摘要、Canvas/WebGL/Audio 摘要、语言、时区、屏幕和平台信息生成 SHA-256 摘要后提交。
- 文章列表 footer 已拆成左侧日期与右侧统计组：日期保持左下角，阅读时长、字数、浏览数和点赞数在同一行右下角对齐，移动端可自然换行。
- 已优化文章列表移动端布局：小屏不再使用序号、封面、正文三列挤压布局，改为序号左侧固定、封面和正文在右侧内容列纵向展开，底部日期保持左下，阅读时长、字数、浏览数和点赞数保持右下横向扫读。
- 文章详情已接入浏览登记和悬浮点赞按钮；桌面端竖向排列在文章内容右侧边界附近，移动端使用安全区域偏移。
- 已修复本地 Vite `/api` 代理的 WebSocket 转发配置，方便浏览统计、点赞和加密 salt WSS 在本地联调时保持同源代理路径一致。

### 进行中

- 文章点赞与浏览统计功能已完成，等待确认是否提交。

### 阻塞与风险

- 匿名指纹不能等同于登录身份，用户清理数据、更换浏览器、切换设备或刻意伪造环境时仍可能绕过；本次目标是提高刷量成本、保证计数状态机正确、避免重放和客户端传增减量。
- 生产多进程/多容器环境的浏览去重和互动风控必须使用 Redis；内存后端仅用于本地开发和单进程测试。

### 下一步

- 生产部署时验证 Redis 配置下多进程浏览去重与点赞风控一致性。

### 验证

- 已运行 `uv run ruff check .`，通过。
- 已运行 `uv run pytest`，258 个测试通过、2 个 Redis 集成测试因环境跳过；保留 FastAPI/Starlette 上游弃用警告。
- 已运行 `uv run alembic upgrade head --sql`，新增 `post_likes` 与 `posts.like_count` 的升级 SQL 可生成。
- 已运行 `uv run alembic downgrade 20260626_0012:20260624_0011 --sql`，回滚 SQL 可生成。
- 已运行 `npm.cmd run lint`，通过。
- 已运行 `npm.cmd run build`，通过；Vite 仍提示部分 chunk 较大。
- 最新列表布局调整后已重新运行 `npm.cmd run lint`，通过。
- 最新列表布局调整后已重新运行 `npm.cmd run build`，通过；Vite/Rolldown 仍提示混淆插件耗时较高，且存在既有大 chunk 提醒。
- 最新列表布局调整后已使用 Playwright + Microsoft Edge 实测 `/posts`：桌面端日期位于 footer 左侧、阅读时长/字数/浏览/点赞统计组右对齐；390px 移动端日期保持左列，统计组在右列内右对齐换行。
- 移动端文章列表重排后已重新运行 `npm.cmd run lint`，通过。
- 移动端文章列表重排后已重新运行 `npm.cmd run build`，通过；Vite/Rolldown 仍提示混淆插件耗时较高。
- 移动端文章列表重排后已使用 Playwright + Microsoft Edge 实测 `/posts`：390px 视口无横向溢出，封面在正文上方，标题/摘要有 298px 内容宽度，日期左下、统计右下且统计保持单行；360px 视口同样无横向溢出，正文宽度 280px，统计保持单行。
- 已运行 `git diff --check`，未发现空白或行尾问题。
