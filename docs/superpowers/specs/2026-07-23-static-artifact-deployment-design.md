# Bubble Star Game 静态制品部署设计

日期：2026-07-23

状态：已在对话中确认并完成书面规格复核

## 1. 决策与适用范围

Bubble Star Game 部署到 Handy Stock 使用的同一台 Debian/Nginx
服务器，生产入口固定为：

`https://example.com/bubble-star-game/`

部署沿用 Handy Stock 的“CI 验证制品、独立 Deploy 工作流通过 SSH
发布”的信任边界，但针对纯静态 Vite SPA 简化：服务器不运行 Node、
systemd 或 API，只由 Nginx 提供版本化静态文件。

目标 GitHub 仓库固定为：

`https://github.com/OWNER/bubble-star-game.git`

本地集成分支从 `master` 改名为 `main`。目标仓库现有 `main` 只有一个
包含 `LICENSE` 的初始提交；实现时保留并合并这条远端历史，不使用
force-push。

## 2. 目标与非目标

### 2.1 目标

- `main` push 必须先通过完整测试、生产构建和部署配置验证。
- Deploy 只能消费同仓库、同一成功 CI run、精确 commit SHA 的制品。
- 服务器不安装 npm、pnpm、构建工具链或新的常驻进程。
- 发布采用不可变 release 和原子软链接切换，失败时自动回滚。
- `/bubble-star-game/` 下的 HTML、静态资源和 SPA fallback 均正确。
- 与 Handy Stock 的目录、Nginx location、systemd 服务和端口隔离。
- GitHub Secrets 和 SSH 私钥不进入仓库、日志或 release。

### 2.2 非目标

- 不提供多机、高可用、蓝绿流量或容器部署。
- 不添加服务端 API、账户、云存档或排行榜服务。
- 不改变游戏玩法、本机存档格式、局域网开发地址或现有 UI。
- 日常发布不修改或 reload Nginx。
- 不从 Handy Stock 仓库读取或复制 Secret 值；GitHub 不允许读取
  repository Secret 明文。

## 3. Git 与分支边界

实现顺序如下：

1. 将本地 `master` 改名为 `main`。
2. 把 `origin` 设置为
   `https://github.com/OWNER/bubble-star-game.git`。
3. 获取远端 `main` 并合并其仅含 `LICENSE` 的初始提交，保留双方历史。
4. 所有部署实现和验证完成后推送 `main`，不使用强制更新。

现有未跟踪 `resume` 属于用户文件，必须保持未读、未改、未提交。

## 4. 生产路径与 Vite

Vite 只在 production build 使用：

`base: '/bubble-star-game/'`

开发模式继续使用 `/`，现有 `npm run dev` 和 `npm run dev:lan` 的监听
地址、端口和局域网行为保持不变。构建验收必须读取实际 `dist/index.html`
并证明资源 URL 以 `/bubble-star-game/assets/` 开头，不能只检查配置文本。

游戏当前没有前端路由库，但 Nginx 仍为 `/bubble-star-game/` 下的未知
非资源路径回退到 `index.html`，避免以后新增前端路由时直接返回 404。

## 5. CI、制品与部署触发

### 5.1 CI

`.github/workflows/ci.yml` 在 pull request 和 `main` push 上运行：

1. 检出源码。
2. 使用固定 Node 版本和 `npm ci` 安装 lockfile 对应依赖。
3. 运行 `npm test`。
4. 运行 `npm run build`。
5. 运行 release、工作流、Nginx 和 shell 脚本验证。
6. 仅在同仓库 `main` push 时创建静态 release，并上传以 commit SHA
   命名的 GitHub Actions artifact，保留七天。

release 至少包含：

```text
release/
├─ web/                     # dist 的静态产物
├─ tools/                   # 服务器端 release 校验工具
└─ release-manifest.json    # commit SHA、文件清单与内容摘要
```

### 5.2 Deploy

`.github/workflows/deploy.yml` 由 CI 的 `workflow_run` 触发，并同时要求：

- CI conclusion 为 `success`；
- 原始事件为 `push`；
- 原始分支为 `main`；
- 原始仓库与当前仓库完全一致。

Deploy 检出 `workflow_run.head_sha`，使用该 run ID 下载精确 SHA artifact，
不重新构建源码。SSH 只使用：

- `DEPLOY_HOST`
- `DEPLOY_USER`
- `DEPLOY_SSH_KEY`
- `DEPLOY_KNOWN_HOSTS`

禁止 `ssh-keyscan`、`StrictHostKeyChecking=no` 或把私钥写入制品。目标仓库
目前尚未配置这些 Secrets；缺失时不得把工作流失败描述为生产部署成功。

## 6. 服务器目录与权限

服务器使用独立目录：

```text
/srv/example/your-game/
├─ releases/
│  └─ <40 位小写 commit SHA>/
│     └─ web/
├─ current -> releases/<sha>
└─ previous -> releases/<previous-sha>

/etc/nginx/snippets/apps/
└─ bubble-star-game.conf
```

部署用户只需要写 `/srv/example/your-game`，不需要 sudo、systemctl 或 Nginx
权限。一次性 `server-bootstrap.sh` 由管理员运行，负责：

- 验证 Debian、Nginx 和显式提供的 `DEPLOY_USER`；
- 创建应用目录和最小权限；
- 安装独立 Nginx snippet；
- 执行 `nginx -t`；
- 提示管理员确认现有 HTTPS `server` 块包含
  `include /etc/nginx/snippets/apps/*.conf;`。

bootstrap 不猜测或修改未知结构的 HTTPS `server` 块。若 Handy Stock 已
配置该 wildcard include，本应用直接复用，不重复添加。

## 7. Nginx 行为

Nginx snippet 只声明 `/bubble-star-game/` 静态 location：

- root/alias 指向 `/srv/example/your-game/current/web/`；
- `/bubble-star-game/assets/` 使用长期 immutable 缓存；
- `index.html` 禁止长期缓存；
- 未匹配文件回退到应用 `index.html`；
- 添加 `X-Content-Type-Options: nosniff`、合理的 Referrer Policy 等
  静态站点安全响应头；
- 不声明 API proxy，不占用端口，不影响 `/handy-stock/`。

日常 artifact 部署不写 Nginx 配置，也不 reload Nginx。

## 8. 原子发布、健康检查与回滚

远端脚本启用严格 shell 模式，并按以下顺序执行：

1. 验证目标 SHA 是 40 位小写十六进制。
2. 安全解压到 `/srv/example/your-game` 同一文件系统的临时目录。
3. 拒绝绝对路径、`..` 路径逃逸、符号链接和非预期 release 布局。
4. 校验 manifest SHA、文件清单和内容摘要。
5. 若同 SHA release 已存在，只允许内容完全一致的幂等重试。
6. 把临时目录原子改名为不可变 `releases/<sha>`。
7. 保存当前链接目标为 `previous`，原子切换 `current`。
8. 请求 `https://example.com/bubble-star-game/`，确认 HTTP 成功且
   HTML 引用了 `/bubble-star-game/assets/`。
9. 成功后只保留当前、上一版和一个更早版本。

新版本探测失败时，脚本立即恢复旧 `current`，再次验证旧版本并以非零
状态结束。首次发布没有旧版本时，移除失败的 `current` 链接并保留失败
release 供诊断，不得报告成功。

## 9. 仓库文件

预计新增：

- `.github/workflows/ci.yml`
- `.github/workflows/deploy.yml`
- `infra/nginx/bubble-star-game.conf`
- `infra/deploy/server-bootstrap.sh`
- `infra/deploy/deploy.sh`
- `infra/deploy/remote-apply.sh`
- `infra/deploy/remote-apply.test.sh`
- `scripts/build-release.mjs`
- `scripts/release-manifest.mjs`
- `scripts/release-manifest.test.mjs`
- `scripts/verify-release.mjs`
- `scripts/verify-deploy.mjs`
- 部署验证所需的测试文件

预计修改：

- `vite.config.ts`
- `package.json`
- `.gitignore`
- `README.md`

实现允许根据现有项目规模合并过度细碎的 release helper，但不能削弱
SHA、摘要、路径、workflow 来源或回滚验证。

## 10. 测试与验收

### 10.1 仓库内自动验收

- 现有 220 项测试全部通过。
- TypeScript 和 Vite production build 成功。
- 实际构建 HTML 的资源基址为 `/bubble-star-game/`。
- manifest 测试覆盖合法 release、篡改、非法 SHA 和非预期文件。
- shell 测试在隔离临时目录覆盖首次发布、正常升级、健康失败回滚、
  同 SHA 幂等和旧 release 清理。
- 部署静态验证确认 Deploy 只消费同仓库 `main` push 的成功 CI artifact。
- shell 脚本通过语法检查，Git diff 和工作树只包含授权改动。

### 10.2 GitHub 与生产验收

1. 远端 `main` 同时保留原 LICENSE 和本项目历史。
2. GitHub CI 对推送 commit 成功，并上传精确 SHA artifact。
3. 管理员完成一次 server bootstrap。
4. 用户在目标仓库重新配置四项 repository Secrets。
5. 重新触发或推送一个 `main` commit，Deploy 成功。
6. `https://example.com/bubble-star-game/` 返回 HTTP 200。
7. HTML 引用的哈希 JS/CSS 返回 HTTP 200，刷新和未知 SPA 路径可回退。
8. 移动端首屏可进入游戏，本机最高分和设置仍由浏览器本地保存。

在第 3、4 项外部前置条件完成且第 5–8 项通过前，不宣称线上部署完成。

## 11. 运维文档

README 必须说明：

- 本地开发、测试和 production build；
- 固定生产 URL 与子路径；
- 首次 bootstrap 和 Nginx include；
- 四项 GitHub Secrets 的含义和安全边界；
- 自动部署触发、release 保留和回滚行为；
- 常见排障：Actions run、SSH、manifest、Nginx 配置和生产 URL。

不在文档中放真实主机名/IP、SSH 用户、私钥、known_hosts 行或其他凭据。
