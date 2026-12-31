# 前端指南（React + TypeScript + Vite）

本目录是个人博客系统的前端工程，包含纸墨留白风格的前台公开站点和按需加载的后台管理工作台。

在线预览：[https://blog.chacewebsite.cn/](https://blog.chacewebsite.cn/) · 项目总览见根目录 [`README.md`](../README.md)。

---

## 快速启动

### 前置条件

- Node.js 20+ 与 npm
- 已启动后端服务（默认地址 `http://127.0.0.1:18080`）

### 安装与运行

```bash
cd frontend
npm install
npm run dev
```

默认监听 `http://127.0.0.1:15173`，开发服务器会自动将同源 `/api` 请求代理至 `config/development.json` 中配置的后端地址。

### 常用命令

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 启动本地开发服务器（默认端口 `15173`） |
| `npm run preview` | 预览生产构建产物（默认端口 `14173`） |
| `npm test` | 运行 Vitest 单元测试 |
| `npm run lint` | 运行 ESLint 代码检查 |
| `npm run build` | 类型检查、生产构建并生成 `.gz` 预压缩静态资源 |

---

## 开发配置

本地开发端口与后端代理目标位于 `config/development.json`：

```json
{
  "devHost": "127.0.0.1",
  "devPort": 15173,
  "previewHost": "127.0.0.1",
  "previewPort": 14173,
  "apiBaseUrl": "http://127.0.0.1:18080/api"
}
```

---

## 页面路由

### 前台公开页

| 路径 | 说明 |
| --- | --- |
| `/` | 站点首页（个人简介、碎念、近期文章与社交入口） |
| `/posts`、`/posts/:slug` | 文章归档与详情页（支持 Markdown、KaTeX 公式、隔离沙箱代码组件、整篇原生 HTML/CSS/JS、点赞与二级匿名评论） |
| `/categories/:slug`、`/tags/:slug` | 分类与标签归档页 |
| `/links` | 友链展示与公开申请 |
| `/sites` | 小网站导航与点击跳转 |
| `/files` | 公开文件下载栏 |
| `/:slug` | 后台发布的独立页面（如关于、项目页） |

### 后台工作台

- `/admin/login`：管理员登录入口（留在初始包中）。
- `/admin/*`：文章、组件库（跨文章共享代码组件）、页面、评论审核、文件、友链、小网站导航、站点设置与日志审计页面，仅在登录鉴权通过后按需动态加载。

---

## 目录结构

```text
frontend/
├── config/               开发与预览端口、代理配置
├── public/               原样输出的静态资源（含隔离沙箱运行页 `embed-sandbox.html`）
├── scripts/              生产构建后置脚本（如生成 .gz 预压缩文件）
└── src/
    ├── app/              应用入口、路由定义与全局 Provider
    ├── api/              HTTP 客户端、加密会话协商与接口封装
    ├── routes/
    │   ├── public/       前台公开页面
    │   └── admin/        后台登录与管理工作台页面
    ├── features/         按业务拆分的模块（auth、posts、files、links、sites、settings、seo 等）
    ├── components/       跨模块复用组件（公式渲染、纸墨动效、缓存头像、骨架屏等）
    ├── hooks/            通用 React Hooks
    └── styles/           分层样式表（token、前台、正文排版、纸墨特效、表单、后台、响应式）
```

---

## 设计与构建要点

- **样式与主题**：参考 `@yohaku/design-system` 的中性色与留白规范，在 `src/styles/base-tokens.css` 集中维护设计变量，`src/index.css` 统一按顺序导入各样式分层；内置本地自托管字体，避免弱网或外链字体失效。
- **SEO 与缓存**：公开页面通过 `usePageSeo` 同步更新标题、description、canonical 与 Open Graph 元信息；远程头像配合后端签名缓存与浏览器 Cache Storage 复用。
- **生产构建**：自动拆分第三方依赖 chunk，对 `src/` 业务源码执行混淆并输出纯 hash 文件名，同时生成 `.gz` 预压缩文件供 Nginx `gzip_static` 直接返回。
- **跨平台依赖提示**：修改 `package.json` 或 `package-lock.json` 后，请确保 Linux 生产镜像内的 `npm ci` 能正常安装（特别是包含原生或 WASM 可选依赖时）。
