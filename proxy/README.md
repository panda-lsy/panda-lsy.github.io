# Blog Cloudflare API

这个 Worker 同时提供：

- `/api/posts`：帖子列表、详情、创建、编辑、关闭/重新打开
- 创建或更新文章时用布尔字段 `isDraft` 控制草稿，旧版 `draft` 标记会同步更新。仅修改标签不会发布草稿。仅 `state=open` 且 `isDraft=false` 的文章对访客可见。
- `/api/posts/:id/comments`：评论列表和发表评论，可传 `parentId` 回复同一篇文章内的评论
- `/api/comments/:id/like`：登录后使用 PUT 点赞、DELETE 取消点赞
- `/api/comments/:id`：评论编辑、删除
- `GET /api/admin/comments?page=1&per_page=10&q=` 仅供管理员查询全站评论。按发布时间倒序，支持搜索用户名、评论正文及文章标题，返回所属文章和父评论摘要。非公开文章的评论可查看、删除，重新发布文章后可回复。
- `GET /api/config` 公开读取站点配置，`?versioned=1` 另返回 D1 版本号。管理员通过 `PATCH /api/config` 提交 `{ revision, changes }`，版本过期会收到 409。旧版 PUT 仍可用。配置为公开数据，请勿保存密钥。
- 首页字段为 `heroHandle`、`heroTitle`、`heroTagline`、`homeProjects`、`homeActivity`、`socialLinks`。列表字段为 null 时使用内置默认内容，空数组隐藏对应栏目。修改首页不会写回项目目录和时间轴。
- `/api/uploads`：图片上传到已绑定的 Cloudflare R2 bucket `image-gen-assets`
- `/`：保留原有 GitHub OAuth code exchange 接口

## 数据概览与登录

发布前为 D1 执行 `migrations/0004_daily_views.sql`。统计从首条真实访问开始，按北京时间、公开页面路径累计 PV。表中不写入 IP、账号、搜索参数或访客标识。客户端只在 `https://shengxia.me` 上报，开发环境不会写入正式统计。更换站点域名时同步修改前端和 Worker 的来源限制。

- `POST /api/views` 仅接受公开页面路径。文章必须已发布，浏览器拦截请求或重复刷新会影响计数。
- `GET /api/admin/stats?days=7` 支持近 7 天和 30 天，只有管理员可读取。R2 用量按当前对象大小汇总，媒体库单独计数，未绑定或读取失败时不显示虚假的零值。
- `GET /api/session` 通过 Worker 验证 GitHub 身份并返回管理员标志。权限判断与写入接口共用，401 需要重新登录，临时上游故障返回 503。GitHub OAuth 回调地址使用 `https://shengxia.me/`，前端在同一标签页校验 state 并使用 PKCE。

## 初始化 D1

在 `proxy` 目录执行 `npm ci` 安装本地开发工具，`npm test` 使用隔离的 D1 和模拟 GitHub 用户运行评论测试。上线评论功能前先应用 `0003_comment_threads.sql`，再发布 Worker。

先创建数据库：

```bash
npx wrangler d1 create panda-lsy-blog
```

把返回的 `database_id` 填入 `wrangler.toml` 的 `[[d1_databases]]` 配置，并取消注释。然后执行：

```bash
npx wrangler d1 migrations apply panda-lsy-blog --remote
```

## R2 图片存储

Worker 已通过 `MEDIA_BUCKET` 绑定现有的 R2 bucket `image-gen-assets`。上传后的图片通过 Worker 的 `/media/*` 路由读取，不再写入 GitHub 仓库。

后台媒体库与 Markdown 编辑器共用 `/api/uploads`，仅管理员可操作。GET 按游标读取博客的 `uploads/` 图片，POST 接收 multipart 的 `file` 字段，DELETE 接收包含 `key` 和 `etag` 的 JSON。删除前会比对对象版本，并检查 D1 内的文章、草稿、评论及站点设置。其他设备的离线备份和站外引用无法检测。图片链接公开可读。

浏览器接受最大 32 MB 的图片。静态 JPG、PNG 和 WebP 会尝试按最长边 2400 像素转为 WebP，体积未减小时沿用原图。GIF、动画 WebP、APNG 和 AVIF 保留原文件。传给 Worker 的文件每张上限 10 MB。

## 一次性导入历史内容

迁移脚本只用于导入历史 GitHub 内容，运行时 Worker 不再读取或写入 GitHub Issues：

```powershell
$env:GITHUB_TOKEN = "ghp_..."
node proxy/scripts/export-github-to-d1-sql.mjs proxy/migrations/0002_import_github.sql
npx wrangler d1 execute panda-lsy-blog --remote --file=proxy/migrations/0002_import_github.sql
```

GitHub Token 只用于一次性读取历史内容；不要把它写进仓库。

## 部署

先设置 OAuth secret：

```bash
npx wrangler secret put GITHUB_CLIENT_ID
npx wrangler secret put GITHUB_CLIENT_SECRET
npx wrangler deploy
```

生产构建应将 `VITE_BLOG_API_URL` 指向 Worker，前端将只使用 D1 API：

```powershell
$env:VITE_BLOG_API_URL = "https://your-worker.workers.dev"
npm run build
```
