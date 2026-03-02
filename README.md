# AI 新闻站点（Next.js + SQLite）

## 功能

- 每日 AI 新闻结构化：标题、日期、分类、研究风格摘要
- 标签治理：复用优先、二级标签提议与管理员审核
- 首页公开检索：按日期倒序 + 分类筛选 + 关键词搜索
- 后台管理：手动录入、提议审核、草稿发布

## 运行

1. 安装依赖

```bash
npm install
```

2. 设置环境变量（可选）

```bash
cp .env.example .env
```

3. 启动开发

```bash
npm run dev
```

打开：`http://localhost:3000`，后台：`http://localhost:3000/admin`

## 默认配置

- `ADMIN_TOKEN=dev-admin-token`
- `DATABASE_PATH=./data.db`

## 关键 API

- `POST /api/admin/ingest/manual`
- `POST /api/admin/category-proposals`
- `POST /api/admin/category-proposals/:id/review`
- `POST /api/admin/entries`
- `GET /api/entries`
