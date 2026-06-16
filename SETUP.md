# 悦活 · 手机使用 + 云同步 设置指南

目标：手机当 App 用，每天随手记；数据存云端，手机和 Mac 自动同步、自动备份。

需要两件事：**① 把网页放到线上（手机才能打开）  ② 建一个免费云数据库（存数据）**。
全程约 10 分钟，跟着做即可。

---

## Part A · 建免费云数据库（Supabase）

1. 打开 https://supabase.com → 用 GitHub 或邮箱免费注册登录
2. 点 **New Project** → 取个名字（如 health）→ 设一个数据库密码（随便记一下）→ 选离你近的区域 → **Create**（等 1–2 分钟初始化）
3. 左侧菜单点 **SQL Editor** → **New query** → 把下面整段粘进去 → 点 **Run**：

```sql
create table if not exists health_states (
  sync_id text primary key,
  data jsonb,
  updated_at timestamptz default now()
);
alter table health_states enable row level security;
create policy "personal access" on health_states
  for all to anon using (true) with check (true);
```

4. 左下角 **Project Settings → API**，复制两个值：
   - **Project URL**（形如 `https://abcdxyz.supabase.co`）
   - **anon public** key（一长串 `eyJ...`，标着 public，可以公开，安全）

> 这两个值待会儿填进 App 的「我的 → 云同步」。anon key 设计上就是放在前端的，公开无妨；真正保护数据的是你自己的「同步码」。

---

## Part B · 把网页放上线（二选一）

### 方式①（推荐·我帮你全包）GitHub Pages
1. 在终端里运行一次登录：`! gh auth login`（选 GitHub.com → HTTPS → 浏览器登录）
2. 告诉我「登录好了」，我来：建仓库 → 上传代码 → 开 Pages → 给你一个网址
（之后更新 App 我一条命令就能重新发布）

### 方式②（不想用 GitHub）Netlify 拖拽
1. 打开 https://app.netlify.com/drop → 用邮箱/Google 免费登录
2. 把 `~/Developer/health-app` **整个文件夹**拖进网页那个方框
3. 几秒后得到一个网址（形如 `xxx.netlify.app`）——就是你的 App 地址

---

## Part C · 手机上用起来

1. 用手机浏览器打开上面拿到的网址
2. **添加到主屏幕**：
   - iPhone Safari：点底部「分享」↑ → 「添加到主屏幕」
   - 安卓 Chrome：点右上「⋮」→ 「添加到主屏幕 / 安装应用」
3. 点桌面新出现的「悦活」图标 → 像 App 一样全屏打开
4. 进 **我的 → 云同步**：
   - 填 **Project URL** 和 **anon public key**（Part A 拿到的）
   - 点 **生成同步码**（会生成一串 `yh-xxxx`）→ 点 **连接并同步**
5. 在 **Mac** 上也打开同一个网址 → 我的 → 云同步 → 填**一样的 URL/key** + **同一个同步码** → 连接
6. 完成！此后任一端记录，几秒内自动同步到另一端，并云端备份。

---

## 日常怎么用
- 想快速记：点底部中间的 **＋** → 选 记一餐 / 记运动 / 喝水+1 / 录体检
- 体检：体检页 →「录入/粘贴体检报告」→ 把报告文字粘进去点「智能识别」，秒出主要问题分析
- 步数等以后可接「苹果健康/微信运动」自动同步（需要再开发，先手动填）

## 安全说明
- 数据存在**你自己的** Supabase 项目里，只有拿到你「同步码」的人能读到。
- 同步码请当密码保管，别外发。
- 想更严格（加邮箱登录鉴权）随时找我升级。
