# Debian 12 + Nginx + GitHub Actions 标准部署手册

本文用于把 GitHub 仓库中的纯 SPA 或 Node.js API 项目部署到一台已经运行 Nginx 的 Debian 12 服务器。默认一个域名承载多个应用，每个应用使用独立子路径，例如 `https://example.com/my-app/`。

没有特别标记的步骤适用于所有项目。带有 **仅带后端 API 的项目** 标记的步骤，纯 SPA 项目必须跳过。

## 1. 标准目标

- GitHub Actions 只部署通过同一次 CI 验证的精确 `main` 提交。
- 每个应用使用独立 SSH 部署身份、目录和 GitHub Secrets。
- 发布内容写入不可变的 commit SHA 目录，通过 `current` 符号链接原子切换。
- 部署失败时自动恢复上一个 release，服务器保留最近三个 release。
- Nginx 的现有 `server` 块只增加应用自己的 include，不覆盖其他应用配置。
- 服务器不安装 Docker、PM2、pnpm 或项目编译工具链。
- GitHub Secrets 不保存业务 API Key、数据库内容或用户凭据。

## 2. 项目参数

开始前确定以下参数，并在仓库文档和部署脚本中保持一致。

| 参数                     | 示例               | 约束                                                         |
| ------------------------ | ------------------ | ------------------------------------------------------------ |
| `<APP_NAME>`             | `my-app`           | 小写字母、数字和连字符；用于目录、artifact 和服务名          |
| `<DOMAIN>`               | `www.example.com`  | 已有 HTTPS 证书和 Nginx `server` 块                          |
| `<APP_PATH>`             | `/my-app/`         | 固定为 `/<APP_NAME>/`；Vite `base` 必须与它一致              |
| `<APP_ROOT>`             | `/opt/my-app`      | 固定为 `/opt/<APP_NAME>`                                     |
| `<WEB_DIST>`             | `apps/web/dist`    | CI 中前端生产构建输出目录                                    |
| `<DEPLOY_USER>`          | `my-app-deploy`    | 每个应用独立的 SSH 部署账户                                  |
| `<DEPLOY_HOST>`          | `203.0.113.10`     | 服务器主机名或 IP                                            |
| `<SERVICE_USER>`         | `my-app`           | **仅带后端 API 的项目**；无登录 shell 的运行账户             |
| `<API_PORT>`             | `3010`             | **仅带后端 API 的项目**；只监听 `127.0.0.1`                  |
| `<HEALTH_PATH>`          | `/api/health`      | **仅带后端 API 的项目**；匿名、无副作用、成功时返回 HTTP 200 |
| `<PNPM_VERSION>`         | `11.1.3`           | CI 使用的固定 pnpm 版本                                      |
| `<BUILD_NODE_VERSION>`   | `24.17.0`          | GitHub Actions 安装、构建和测试使用的固定 Node.js 版本       |
| `<RUNTIME_NODE_VERSION>` | `24.17.0`          | **仅带后端 API 的项目**；服务器私有运行时版本                |
| `<REPO>`                 | `owner/repository` | GitHub 仓库全名                                              |

端口、子路径、Unix 用户名和 systemd unit 必须在同一台服务器上唯一。本文默认每个仓库部署一个应用；同一仓库部署多个应用时，artifact、并发组和 Secrets 都必须增加应用前缀。不要复制示例值后直接部署。

`<RELEASE_SHA>` 由 GitHub 提供，必须是当前提交的 40 位小写 SHA；`<ARCH>` 由 bootstrap 根据 `x86_64` 或 `aarch64` 自动选择；`<PROCESS_ID>` 由远端 shell 提供。这三项都不由操作员手工填写。

## 3. 部署信任链

标准发布链路是：

```text
main push
  -> CI 检出 github.sha
  -> 安装锁定依赖并运行完整验证
  -> 构建自包含 release
  -> 生成并校验文件摘要
  -> 上传 <APP_NAME>-release-<RELEASE_SHA> artifact
  -> Deploy workflow_run 只接受成功的同仓库 main push
  -> 下载同一次 CI 的同 SHA artifact
  -> SSH 上传服务器
  -> 远端再次校验 SHA、归档边界和文件摘要
  -> 原子切换 current
  -> 验收失败则恢复 previous
```

不得在 Deploy workflow 中重新构建。否则部署的内容不再是 CI 实际验证过的 artifact。

## 4. 一次性创建 SSH 部署身份

### 4.1 在可信本地电脑生成专用密钥

在 Windows PowerShell 中执行：

```powershell
ssh-keygen `
  -t ed25519 `
  -f "$HOME\.ssh\<APP_NAME>-deploy" `
  -C "<APP_NAME>-github-actions"
```

GitHub Actions 无法交互输入口令，因此该专用 CI 私钥通常不设置 passphrase。它只能用于这一应用的部署账户，不得复用个人 SSH 密钥或其他项目的部署密钥。

如果目标文件已经存在，应停止并确认旧密钥用途，不得直接覆盖。

生成文件：

- 私钥：`$HOME\.ssh\<APP_NAME>-deploy`
- 公钥：`$HOME\.ssh\<APP_NAME>-deploy.pub`

### 4.2 在服务器创建独立部署用户

用现有管理员账户登录服务器后执行：

```bash
sudo useradd --create-home --shell /bin/bash <DEPLOY_USER>
sudo passwd --lock <DEPLOY_USER>
sudo install -d -o <DEPLOY_USER> -g <DEPLOY_USER> -m 0700 \
  /home/<DEPLOY_USER>/.ssh
```

把本地 `.pub` 文件中的完整一行公钥复制到服务器，然后执行：

```bash
DEPLOY_PUBLIC_KEY='ssh-ed25519 AAAA... <APP_NAME>-github-actions'
sudo -u <DEPLOY_USER> touch /home/<DEPLOY_USER>/.ssh/authorized_keys
sudo grep -qxF "$DEPLOY_PUBLIC_KEY" \
  /home/<DEPLOY_USER>/.ssh/authorized_keys || \
  printf '%s\n' "$DEPLOY_PUBLIC_KEY" | \
    sudo tee -a /home/<DEPLOY_USER>/.ssh/authorized_keys >/dev/null
sudo chown <DEPLOY_USER>:<DEPLOY_USER> \
  /home/<DEPLOY_USER>/.ssh/authorized_keys
sudo chmod 0600 /home/<DEPLOY_USER>/.ssh/authorized_keys
```

确认公钥内容无换行截断、无额外引号，并且目录和文件权限正确。

### 4.3 生成并独立核验 known_hosts

通过云服务商控制台等可信带外渠道进入服务器，读取 ED25519 主机公钥及其指纹：

```bash
sudo awk '{print $1 " " $2}' /etc/ssh/ssh_host_ed25519_key.pub
sudo ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub
```

第一条命令输出类似：

```text
ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAA...
```

把这两个字段复制到可信本地电脑，在 Windows PowerShell 中生成 known_hosts：

```powershell
$ServerHostKey = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAA...'

"<DEPLOY_HOST> $ServerHostKey" |
  Out-File `
    -Encoding ascii `
    "$HOME\.ssh\<APP_NAME>-known_hosts"

ssh-keygen -lf "$HOME\.ssh\<APP_NAME>-known_hosts"
```

本地输出的 SHA256 指纹必须与服务器控制台中的指纹完全一致，之后才能使用该 known_hosts 文件。`<DEPLOY_HOST>` 必须与 GitHub Secret `DEPLOY_HOST` 完全相同。

本标准不使用 `ssh-keyscan` 建立首次信任：它无法证明取得的主机公钥确实属于目标服务器，而且不同平台的 OpenSSH 构建可能存在算法兼容差异。

### 4.4 正式测试部署身份

```powershell
ssh `
  -i "$HOME\.ssh\<APP_NAME>-deploy" `
  -o IdentitiesOnly=yes `
  -o StrictHostKeyChecking=yes `
  -o UserKnownHostsFile="$HOME\.ssh\<APP_NAME>-known_hosts" `
  "<DEPLOY_USER>@<DEPLOY_HOST>" `
  "id -un"
```

输出必须精确等于 `<DEPLOY_USER>`。任何 host key 警告、口令提示或 `Permission denied (publickey)` 都必须先解决，不能通过关闭严格校验绕过。

## 5. 创建 GitHub Actions Secrets

进入：

```text
GitHub 仓库
  -> Settings
  -> Secrets and variables
  -> Actions
  -> Repository secrets
  -> New repository secret
```

每个项目固定创建四项：

| Secret               | 内容                                                     |
| -------------------- | -------------------------------------------------------- |
| `DEPLOY_HOST`        | 服务器主机名或 IP，不包含协议、用户名或路径              |
| `DEPLOY_USER`        | `<DEPLOY_USER>`                                          |
| `DEPLOY_SSH_KEY`     | 专用私钥的完整内容，包括 `BEGIN/END OPENSSH PRIVATE KEY` |
| `DEPLOY_KNOWN_HOSTS` | 已独立核验的 known_hosts 完整行                          |

也可以使用已经登录的 GitHub CLI：

```powershell
gh secret set DEPLOY_HOST `
  --repo <REPO> `
  --body '<DEPLOY_HOST>'

gh secret set DEPLOY_USER `
  --repo <REPO> `
  --body '<DEPLOY_USER>'

Get-Content -Raw "$HOME\.ssh\<APP_NAME>-deploy" |
  gh secret set DEPLOY_SSH_KEY --repo <REPO>

Get-Content -Raw "$HOME\.ssh\<APP_NAME>-known_hosts" |
  gh secret set DEPLOY_KNOWN_HOSTS --repo <REPO>
```

禁止把私钥、known_hosts、真实环境文件或令牌提交到仓库。`DEPLOY_SSH_KEY` 必须是私钥，不是 `.pub` 公钥。

## 6. 一次性准备服务器目录

```bash
sudo install -d -o <DEPLOY_USER> -g <DEPLOY_USER> -m 0755 <APP_ROOT>
sudo install -d -o <DEPLOY_USER> -g <DEPLOY_USER> -m 0755 \
  <APP_ROOT>/releases
```

标准目录结构：

```text
<APP_ROOT>/
  releases/
    <40-character-commit-sha>/
      web/
      api/                 # 仅带后端 API 的项目
      RELEASE_SHA
      SHA256SUMS
  current -> releases/<sha>
  previous -> releases/<previous-sha>
```

部署账户只拥有本应用的 `<APP_ROOT>`。目录使用 `0755`，让 Nginx 和后端 service user 可以读取 release，但只有部署账户可以写入。release 不得包含 Secret；Secret 必须放在受限的 `/etc/<APP_NAME>` 环境文件中。不要让部署账户拥有 `/opt`、`/etc/nginx`、其他应用目录或 systemd unit 的写权限。

## 7. 前端构建约束

Vite 的 `base` 必须等于 `<APP_PATH>`：

```ts
import { defineConfig } from 'vite';

export default defineConfig({
  base: '<APP_PATH>',
});
```

前端构建必须满足：

- `index.html` 中的绝对资源地址都以 `<APP_PATH>` 开头。
- 客户端路由使用与 `<APP_PATH>` 一致的 basename。
- PWA 的 manifest、service worker scope 和 start URL 都位于 `<APP_PATH>` 下。
- 带内容哈希的静态资源可以长期缓存；HTML、manifest 和 service worker 不得长期缓存。
- 生产 artifact 中不得包含源码、测试结果、`.env`、私钥或开发缓存。

## 8. Nginx 子路径配置

为每个应用创建独立 snippet，例如：

```text
/etc/nginx/snippets/apps/<APP_NAME>.conf
```

纯 SPA 基础配置：

```nginx
location = /<APP_NAME> {
    return 308 /<APP_NAME>/;
}

location ^~ /<APP_NAME>/assets/ {
    alias <APP_ROOT>/current/web/assets/;
    expires 1y;
    add_header Cache-Control "public, immutable" always;
    add_header X-Content-Type-Options "nosniff" always;
    access_log off;
}

location = /<APP_NAME>/index.html {
    alias <APP_ROOT>/current/web/index.html;
    expires -1;
    add_header Cache-Control "no-cache, no-store, must-revalidate" always;
}

location ^~ /<APP_NAME>/ {
    alias <APP_ROOT>/current/web/;
    index index.html;
    try_files $uri $uri/ /<APP_NAME>/index.html;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "no-referrer" always;
}
```

如果应用使用 PWA，应为 `sw.js`、注册脚本和 manifest 增加精确 location，并设置 `no-cache` 或 `no-store`。如果应用依赖 SQLite OPFS、WASM 线程或 `SharedArrayBuffer`，所有 HTML、脚本、WASM 和 API 响应还必须统一发送：

```nginx
add_header Cross-Origin-Opener-Policy "same-origin" always;
add_header Cross-Origin-Embedder-Policy "require-corp" always;
```

这些响应头必须根据应用实际依赖启用；不要只给首页添加而遗漏 Worker、WASM 或 API。

在现有 `<DOMAIN>` HTTPS `server` 块中只加入一行：

```nginx
include /etc/nginx/snippets/apps/<APP_NAME>.conf;
```

然后执行：

```bash
sudo nginx -t
sudo systemctl reload nginx
```

新应用只能增加自己的 snippet 和 include。不得替换整个 `server` 块，也不得修改其他应用的 location。

### 8.1 仅带后端 API 的项目：反向代理

> **仅带后端 API 的项目**

把以下 location 放在通用 SPA location 之前，便于阅读和审计：

```nginx
location ^~ /<APP_NAME>/api/ {
    proxy_pass http://127.0.0.1:<API_PORT>/api/;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_connect_timeout 10s;
    proxy_read_timeout 120s;
    proxy_send_timeout 120s;
    proxy_buffering off;
    client_max_body_size 256k;
    add_header Cache-Control "no-store" always;
}
```

后端必须只监听 `127.0.0.1:<API_PORT>`，不得直接暴露公网端口。

## 9. Release artifact 标准

CI 生成的 artifact 解压后必须符合：

```text
web/                    # 已构建 SPA
api/                    # 仅带后端 API 的项目；包含生产依赖
RELEASE_SHA             # 一行完整 40 位小写 commit SHA
SHA256SUMS              # 除自身外所有普通文件的 sha256sum
```

Ubuntu GitHub Runner 上的通用打包步骤：

```bash
set -euo pipefail
test "${RELEASE_SHA:-}" = "$(git rev-parse HEAD)"
[[ "$RELEASE_SHA" =~ ^[0-9a-f]{40}$ ]]

rm -rf .artifacts/release
mkdir -p .artifacts/release/web
cp -a <WEB_DIST>/. .artifacts/release/web/
printf '%s\n' "$RELEASE_SHA" >.artifacts/release/RELEASE_SHA

(
  cd .artifacts/release
  find . -type f ! -name SHA256SUMS -print0 |
    sort -z |
    xargs -0 sha256sum >SHA256SUMS
  sha256sum --check --strict SHA256SUMS
)

tar -C .artifacts/release -czf \
  ".artifacts/<APP_NAME>-release.tar.gz" .
```

### 9.1 仅带后端 API 的项目：可移植 API

> **仅带后端 API 的项目**

在生成摘要前，把生产 API 放入 `.artifacts/release/api`。它必须至少包含：

```text
api/
  dist/
    main.js
  node_modules/
  package.json
```

具体打包命令可以因 monorepo 工具不同而变化，但必须满足：

- 服务器不运行 `pnpm install`，不从 registry 下载依赖。
- artifact 在干净目录中即可使用固定 Node.js 直接启动。
- CI 在上传前以生产环境启动 artifact，并请求 `<HEALTH_PATH>` 成功。
- 生产依赖与 lockfile 对应，artifact 不携带 devDependencies。

推荐由仓库内的 `build:release` 和 `verify:release` 脚本统一封装，而不是把复杂打包逻辑散落在 workflow YAML 中。

## 10. CI workflow 标准

`.github/workflows/ci.yml` 的最低结构：

```yaml
name: CI

on:
  push:
    branches: [main]
  pull_request:

permissions:
  contents: read

concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true

jobs:
  verify:
    runs-on: ubuntu-latest
    timeout-minutes: 30
    steps:
      - name: Check out repository
        uses: actions/checkout@v6

      - name: Set up pnpm
        uses: pnpm/action-setup@v6
        with:
          version: <PNPM_VERSION>

      - name: Set up Node.js
        uses: actions/setup-node@v6
        with:
          node-version: <BUILD_NODE_VERSION>
          cache: pnpm

      - name: Install dependencies
        run: pnpm install --frozen-lockfile

      - name: Verify source
        run: pnpm check

      - name: Build portable release
        if: github.event_name == 'push' && github.ref == 'refs/heads/main'
        env:
          RELEASE_SHA: ${{ github.sha }}
        run: pnpm build:release

      - name: Verify portable release
        if: github.event_name == 'push' && github.ref == 'refs/heads/main'
        env:
          RELEASE_SHA: ${{ github.sha }}
        run: pnpm verify:release

      - name: Upload portable release
        if: github.event_name == 'push' && github.ref == 'refs/heads/main'
        uses: actions/upload-artifact@v7
        with:
          name: <APP_NAME>-release-${{ github.sha }}
          path: .artifacts/<APP_NAME>-release.tar.gz
          if-no-files-found: error
          retention-days: 7
```

替换所有尖括号占位符，并根据项目补充浏览器 E2E、发布布局和部署脚本测试。Actions major 版本升级时应先阅读官方迁移说明并在独立提交中完成。

## 11. Deploy workflow 标准

`.github/workflows/deploy.yml`：

```yaml
name: Deploy

on:
  workflow_run:
    workflows: [CI]
    types: [completed]

permissions:
  contents: read
  actions: read

concurrency:
  group: <APP_NAME>-production
  cancel-in-progress: false

jobs:
  deploy:
    if: >-
      github.event.workflow_run.conclusion == 'success' &&
      github.event.workflow_run.event == 'push' &&
      github.event.workflow_run.head_branch == 'main' &&
      github.event.workflow_run.head_repository.full_name == github.repository
    runs-on: ubuntu-latest
    timeout-minutes: 30
    steps:
      - name: Check out verified commit
        uses: actions/checkout@v6
        with:
          ref: ${{ github.event.workflow_run.head_sha }}

      - name: Download verified release
        uses: actions/download-artifact@v8
        with:
          name: <APP_NAME>-release-${{ github.event.workflow_run.head_sha }}
          path: ${{ runner.temp }}/release
          run-id: ${{ github.event.workflow_run.id }}
          github-token: ${{ github.token }}

      - name: Configure SSH trust
        shell: bash
        env:
          DEPLOY_KNOWN_HOSTS: ${{ secrets.DEPLOY_KNOWN_HOSTS }}
          DEPLOY_SSH_KEY: ${{ secrets.DEPLOY_SSH_KEY }}
        run: |
          install -d -m 700 ~/.ssh
          printf '%s\n' "$DEPLOY_KNOWN_HOSTS" >~/.ssh/known_hosts
          printf '%s\n' "$DEPLOY_SSH_KEY" >~/.ssh/id_ed25519
          chmod 600 ~/.ssh/known_hosts ~/.ssh/id_ed25519

      - name: Deploy verified release
        env:
          DEPLOY_HOST: ${{ secrets.DEPLOY_HOST }}
          DEPLOY_USER: ${{ secrets.DEPLOY_USER }}
        run: >-
          bash infra/deploy/deploy.sh
          "${{ runner.temp }}/release/<APP_NAME>-release.tar.gz"
          "${{ github.event.workflow_run.head_sha }}"
```

`workflow_run` 的四项条件不能删除。它们阻止失败 CI、PR、非 `main` 分支和 fork 工作流部署生产环境。

GitHub 明确提示：`workflow_run` 可以访问 Secrets 和具有写权限的令牌，因此不能让这个高权限工作流执行或缓存来自不受信任 PR/fork 的代码。必须保护 `main` 分支；部署时只检出触发 CI 的 `head_sha`，只下载同一次受信任 `main` push 生成的 artifact，并把下载目录放在 runner 临时目录。不要从 PR workflow 传递脚本、缓存或 artifact 给 Deploy。

## 12. 部署脚本必须实现的检查

仓库统一放置：

```text
infra/deploy/deploy.sh
infra/deploy/remote-apply.sh
```

`deploy.sh` 负责：

1. 要求 `DEPLOY_HOST` 和 `DEPLOY_USER` 非空。
2. 要求 SHA 为 40 位小写十六进制。
3. 使用 `scp -o BatchMode=yes` 上传到 `/tmp/<APP_NAME>-<RELEASE_SHA>.tar.gz`。
4. 使用 `ssh -o BatchMode=yes` 把归档绝对路径和 SHA 传给远端脚本。

`remote-apply.sh` 必须按以下顺序执行：

1. 校验 SHA、归档绝对路径和文件存在性。
2. 逐项检查 tar member，拒绝绝对路径和任何 `..` 路径逃逸。
3. 解压到 `<APP_ROOT>/releases/.staging-<RELEASE_SHA>-<PROCESS_ID>`。
4. 拒绝解析后逃出 staging 的符号链接。
5. 校验 `RELEASE_SHA` 精确等于 workflow SHA。
6. 执行 `sha256sum --check --strict SHA256SUMS`。
7. staging 验证完成后，移动到 `<APP_ROOT>/releases/<RELEASE_SHA>`。
8. 记录旧 `current`，用 `current.next` 加 `mv -T` 原子切换。
9. 请求 `https://<DOMAIN><APP_PATH>`，确认 HTTP 200 和关键静态资源可用。
10. 验收失败时把 `current` 切回旧 release，并返回非零。
11. 成功后更新 `previous`，保留当前、上一个和再上一个 release。
12. 使用 `trap` 清除 staging 和本次上传的 `/tmp` 归档。

远端脚本不得修改 Nginx、环境文件、SSH 配置或其他应用目录。首次服务器配置和日常部署必须分离。

### 12.1 仅带后端 API 的项目：切换与回滚

> **仅带后端 API 的项目**

在切换 `current` 后、外部 Web 验收前增加：

1. 通过精确 sudoers 规则重启 `<APP_NAME>-api.service`。
2. 最多五次请求 `http://127.0.0.1:<API_PORT><HEALTH_PATH>`。
3. 健康检查成功后再执行外部 Nginx/API 验收。
4. 任一步失败时先恢复旧 `current`，再重启旧 API 并复查健康端点。
5. 首次部署没有旧 release 时，移除 `current` 并停止 API。

不要在新 API 尚未健康时删除旧 release。

## 13. 仅带后端 API 的项目：Node.js 与 systemd

> **本节全部仅适用于带后端 API 的项目。纯 SPA 项目跳过。**

### 13.1 应用私有 Node.js

Node.js 安装到：

```text
<APP_ROOT>/runtime/node-v<RUNTIME_NODE_VERSION>-linux-<ARCH>/
<APP_ROOT>/runtime/current -> node-v<RUNTIME_NODE_VERSION>-linux-<ARCH>
```

bootstrap 必须从 `nodejs.org/dist` 同时下载归档和 `SHASUMS256.txt`，执行 `sha256sum --check --strict` 后才安装。运行时由 root 拥有，部署用户不可写。不要依赖服务器的全局 Node.js 版本。

### 13.2 服务账户和环境文件

```bash
sudo useradd --system --user-group \
  --home-dir /nonexistent \
  --shell /usr/sbin/nologin \
  <SERVICE_USER>

sudo install -d -o root -g <SERVICE_USER> -m 0750 \
  /etc/<APP_NAME>
sudo install -o root -g <SERVICE_USER> -m 0640 \
  <APP_NAME>.env /etc/<APP_NAME>/<APP_NAME>.env
```

环境文件由服务器管理员维护。日常部署不得上传、覆盖或输出它。业务 Secret、数据库密码和访问令牌摘要放在这里，不放 GitHub Actions Secrets，除非部署动作本身确实需要它们。

### 13.3 systemd unit

`/etc/systemd/system/<APP_NAME>-api.service`：

```ini
[Unit]
Description=<APP_NAME> API
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=<SERVICE_USER>
Group=<SERVICE_USER>
WorkingDirectory=<APP_ROOT>/current/api
EnvironmentFile=/etc/<APP_NAME>/<APP_NAME>.env
Environment=HOST=127.0.0.1
Environment=PORT=<API_PORT>
ExecStart=<APP_ROOT>/runtime/current/bin/node <APP_ROOT>/current/api/dist/main.js
Restart=on-failure
RestartSec=3
TimeoutStartSec=15
TimeoutStopSec=10
KillSignal=SIGTERM
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
MemoryMax=256M
TasksMax=64

[Install]
WantedBy=multi-user.target
```

如果 API 需要写入本地目录，必须显式配置 `ReadWritePaths=`，不能关闭整个 `ProtectSystem`。无状态 API 通常不需要写权限。

安装后验证：

```bash
sudo systemctl daemon-reload
sudo systemd-analyze verify \
  /etc/systemd/system/<APP_NAME>-api.service
sudo systemctl enable <APP_NAME>-api.service
```

### 13.4 最小 sudoers

部署用户只允许操作自己的 unit：

```sudoers
<DEPLOY_USER> ALL=(root) NOPASSWD: /usr/bin/systemctl restart <APP_NAME>-api.service
<DEPLOY_USER> ALL=(root) NOPASSWD: /usr/bin/systemctl stop <APP_NAME>-api.service
<DEPLOY_USER> ALL=(root) NOPASSWD: /usr/bin/systemctl is-active <APP_NAME>-api.service
```

写入 `/etc/sudoers.d/<APP_NAME>-deploy` 前，必须先用临时文件运行：

```bash
sudo visudo -cf /path/to/temporary-sudoers-file
```

不得授权无参数限制的 `systemctl`、shell、编辑器、文件复制或包管理命令。

## 14. 首次部署顺序

严格按以下顺序：

1. 确定所有项目参数和唯一端口。
2. 创建独立部署用户和专用 SSH 密钥。
3. 独立核验服务器 ED25519 host key。
4. 完成严格 SSH 测试。
5. 创建 `<APP_ROOT>/releases` 并核对权限。
6. **仅带后端 API 的项目：**安装私有 Node.js、服务用户、环境文件、systemd 和最小 sudoers。
7. 安装应用自己的 Nginx snippet。
8. 在现有 HTTPS `server` 块加入 include。
9. 运行 `nginx -t`，成功后 reload。
10. 创建四项 GitHub Actions Secrets。
11. 合并并推送 workflow 与部署脚本。
12. 观察 CI 成功后 Deploy 才开始。
13. 验收生产 SPA、静态资源、客户端路由和缓存头。
14. **仅带后端 API 的项目：**验收外部健康端点、匿名/鉴权边界和 systemd 状态。

第一次 artifact 尚未部署时，`current` 不存在是正常状态。**仅带后端 API 的项目**此时 service 保持未启动。

## 15. 日常发布

日常发布只需要：

1. 在功能分支完成验证和审查。
2. 合并到 `main`。
3. 推送 `main`。
4. 确认 CI 对该 SHA 成功。
5. 确认 Deploy 使用同一个 SHA artifact。
6. 执行生产只读验收。

日常发布不应修改 Nginx、SSH、sudoers、systemd unit、Node.js runtime 或环境文件。这些基础设施变更必须单独设计、验证和审计。

## 16. 生产验收

### 16.1 SPA

```bash
curl -fsS -o /dev/null \
  -w '%{http_code}\n' \
  https://<DOMAIN>/<APP_NAME>/

curl -fsS https://<DOMAIN>/<APP_NAME>/manifest.webmanifest \
  >/dev/null
```

还应使用浏览器验证：

- 直接打开一个客户端子路由不会返回 404。
- 刷新子路由仍由 SPA 接管。
- 新 release 上线后 HTML 不被旧缓存长期锁定。
- PWA 项目可以安装，service worker scope 正确。
- 如果要求离线能力，必须在生产构建下完成离线验收。

### 16.2 仅带后端 API 的项目

> **仅带后端 API 的项目**

```bash
curl -fsS http://127.0.0.1:<API_PORT><HEALTH_PATH>
curl -fsS https://<DOMAIN>/<APP_NAME><HEALTH_PATH>
sudo systemctl status <APP_NAME>-api.service
```

同时验证：

- 受保护业务接口在无凭据时返回预期的 401 或 403。
- API 不向客户端暴露环境变量、堆栈、内部路径或 Secret。
- systemd 日志不记录请求正文、Authorization 或用户敏感数据。

## 17. 故障排查

### 17.1 `Permission denied (publickey)`

依次检查：

- GitHub Secret 中是否放入完整私钥而不是 `.pub`。
- 公钥是否在正确用户的 `authorized_keys`。
- `.ssh` 是否为 `0700`，`authorized_keys` 是否为 `0600`。
- SSH 命令是否使用 `IdentitiesOnly=yes` 和正确私钥。
- `DEPLOY_USER` 是否与本地成功测试的用户完全一致。

### 17.2 `No ED25519 host key is known`

检查 `DEPLOY_KNOWN_HOSTS` 是否包含当前 `DEPLOY_HOST` 的完整 ED25519 行。不得设置 `StrictHostKeyChecking=no`。服务器重装或 SSH host key 轮换后，必须通过可信渠道重新核验指纹，再更新 Secret。

### 17.3 Nginx 返回 404 或错误应用

检查：

- Vite `base`、Router basename、Nginx `<APP_PATH>` 是否一致。
- alias 是否指向 `<APP_ROOT>/current/web/`。
- `current` 是否为 `releases/<40位SHA>` 的链接。
- 多个应用的 location 是否重叠。
- `nginx -T` 中 snippet 是否只 include 一次。

### 17.4 新 release 健康检查失败

不要手工删除 `current`、`previous` 或 release 目录。先确认脚本是否已经自动回滚，再检查：

```bash
readlink <APP_ROOT>/current
readlink <APP_ROOT>/previous
```

> **仅带后端 API 的项目：**

```bash
sudo systemctl status <APP_NAME>-api.service
sudo journalctl -u <APP_NAME>-api.service -n 100 --no-pager
curl -fsS http://127.0.0.1:<API_PORT><HEALTH_PATH>
```

修复代码后通过新的 `main` CI artifact 重新部署，不要在服务器上直接修改 release 文件。

## 18. 密钥与服务器轮换

### 18.1 轮换部署 SSH 密钥

1. 本地生成新的项目专用密钥对。
2. 先把新公钥加入 `authorized_keys`。
3. 用严格校验命令确认新私钥可以登录。
4. 更新 `DEPLOY_SSH_KEY`。
5. 完成一次成功部署。
6. 最后从 `authorized_keys` 删除旧公钥。

### 18.2 服务器 host key 变化

只有在确认服务器重装或管理员主动轮换后才能更新。先从服务器控制台读取新的 ED25519 主机公钥和指纹，按 4.3 节重新生成 known_hosts，核验一致后再更新 `DEPLOY_KNOWN_HOSTS`。未经核验的 host key 变化应视为安全事件。

## 19. 每个项目的完成清单

- [ ] 参数表中的值已经确定且无冲突。
- [ ] 项目使用独立部署用户和独立 ED25519 密钥。
- [ ] known_hosts 指纹已通过服务器控制台独立核验。
- [ ] 四项 Actions Secrets 已配置。
- [ ] Vite base、Router basename 和 Nginx 子路径一致。
- [ ] CI 生成带 SHA 和摘要的自包含 artifact。
- [ ] Deploy 只消费成功的同仓库 `main` CI artifact。
- [ ] release 目录不可变，`current` 原子切换，失败自动回滚。
- [ ] Nginx snippet 不修改其他应用。
- [ ] SPA 首页、资源、子路由、缓存和 PWA 行为已验收。
- [ ] **仅带后端 API 的项目：**Node.js 私有安装并校验摘要。
- [ ] **仅带后端 API 的项目：**服务用户、环境文件、systemd 和 sudoers 权限最小化。
- [ ] **仅带后端 API 的项目：**loopback 和外部健康检查、鉴权边界与日志脱敏已验收。

## 20. 官方参考

- [GitHub Actions：`workflow_run`](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#workflow_run)
- [GitHub Actions：创建和使用 Secrets](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets)
- [Nginx：`alias`](https://nginx.org/en/docs/http/ngx_http_core_module.html#alias) 与 [`try_files`](https://nginx.org/en/docs/http/ngx_http_core_module.html#try_files)
- [systemd：进程执行环境与沙箱选项](https://www.freedesktop.org/software/systemd/man/latest/systemd.exec.html)
- [Node.js：官方发布文件与校验摘要](https://nodejs.org/dist/)
