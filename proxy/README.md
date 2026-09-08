# Blog Cloudflare API

这个 Worker 同时提供：

- `/api/posts`：帖子列表、详情、创建、编辑、关闭/重新打开
- `/api/posts/:id/comments`：评论列表和发表评论
- `/api/comments/:id`：评论编辑、删除
- `/api/config`：站点配置
- `/api/uploads`：图片上传；配置 R2 后使用 R2，否则暂时回退到 GitHub Contents API
- `/`：保留原有 GitHub OAuth code exchange 接口

## 初始化 D1

先创建数据库：

```bash
npx wrangler d1 create panda-lsy-blog
```

把返回的 `database_id` 填入 `wrangler.toml` 的 `[[d1_databases]]` 配置，并取消注释。然后执行：

```bash
npx wrangler d1 migrations apply panda-lsy-blog --remote
```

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
