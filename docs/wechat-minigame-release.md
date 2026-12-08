# 微信小游戏发布操作手册

本手册供仓库维护者发布微信小游戏使用。仓库的普通 CI 和 Web/PWA 发布均不需要微信凭据；微信小游戏上传由独立的手动工作流完成，而且只产生开发版本。体验版、提交审核和正式发布必须由操作员在微信公众平台继续完成。

## 1. 注册微信小游戏账号并取得 AppID

在微信公众平台注册“小游戏”账号，完成主体和管理员验证。在小游戏管理后台的开发设置中取得 AppID；有效格式为 `wx` 后跟 16 个十六进制字符。

不要把真实 AppID 写入仓库。无凭据构建使用 `touristappid`，它只用于验证构建结构，不能代替已注册账号进行预览或上传。

## 2. 生成代码上传私钥并选择 IP 白名单方案

在小游戏管理后台生成并下载代码上传私钥。私钥只交给获授权的发布维护者，禁止提交到 Git、复制到 issue、聊天记录或构建产物；泄露时立即在平台撤销并重新生成。

创建私钥时必须决定代码上传的 IP 白名单策略，二选一：

1. 固定出口 IP：使用经过加固、专用于受信任仓库的 self-hosted runner，让它通过固定 NAT 出口访问微信，并只把该固定出口 IP 加入白名单。这样可以保留来源限制，但自托管 runner 本身具有执行仓库代码的能力；必须及时修补系统、隔离网络和凭据、限制可触发人员，并承担 runner 可用性和出口变更的运维风险。采用此方案前，需要把 `.github/workflows/upload-minigame.yml` 的 `runs-on` 从当前的 `ubuntu-latest` 改为实际受保护的 runner 标签并单独评审。
2. 关闭 IP 白名单限制：保持当前 `ubuntu-latest` GitHub-hosted runner 工作流。GitHub-hosted runner 没有适合逐次维护的单一固定出口 IP，因此此方案操作较简单，但风险是上传私钥一旦泄露，攻击者可能从任意网络发起代码上传。必须依靠最小授权、Secret 访问控制、操作审计和及时轮换来降低风险。

不要把 GitHub-hosted runner 的临时地址临时加入白名单，也不要在工作流中运行网络探测来绕过来源控制。

## 3. 使用真实 AppID 本地构建与验证

安装锁定依赖，并在当前 PowerShell 会话设置真实 AppID：

```powershell
pnpm install --frozen-lockfile
$env:WECHAT_MINIGAME_APP_ID = Read-Host '微信小游戏 AppID'
pnpm run build:minigame
pnpm run verify:minigame-build
```

在提示符中输入实际账号的 AppID。构建脚本把 AppID 注入 `dist/minigame/project.config.json`，验证脚本会检查 AppID、文件清单、纵向配置、独立 IIFE 和 4 MiB 上限。

私钥不参与本地构建，不要把私钥文件放入仓库、`dist/minigame` 或其他构建目录。结束后可用 `Remove-Item Env:WECHAT_MINIGAME_APP_ID` 清除当前 PowerShell 会话变量。

## 4. 导入微信开发者工具

打开微信开发者工具，选择导入项目并将项目类型设为游戏项目，项目目录选择仓库生成的 `dist/minigame`。确认工具识别到真实 AppID，目录中包含 `game.js`、`game.json`、`project.config.json` 和两张分享图 `share-friend.png`、`share-moments.png`。

首次导入后先让开发者工具完成基础库准备，再运行模拟器。不要手工修改生成目录来修复问题；应修改源代码或配置模板，重新运行构建和验证。

## 5. 完成模拟器与真机验收

每个候选版本先在开发者工具模拟器检查，再分别用至少一台 iOS 和一台 Android 真机扫码验收：

- 触摸：开始、瞄准、拖动、投放、交换、设置和重开均命中正确区域，第二根手指不会误投放。
- 音效：首次交互后可播放，静音设置生效，切到后台再恢复后不会重复或持续发声。
- 摇晃：授权和启停正常，方向正确，冷却期间不会重复触发。
- 安全区：刘海、状态区和胶囊菜单不遮挡 HUD、按钮或棋盘，横屏不会成为受支持布局。
- 隐藏/恢复：切到聊天或锁屏再回来，游戏暂停并从新时间基线恢复，不发生时间跳跃或意外投放。
- 持久化：首次访问标记、最高分、音效和预览设置在退出并重新进入后仍保持。

记录所用微信版本、系统版本和设备型号。任一模拟器、iOS 或 Android 检查失败，都应修复并重新构建，不要继续上传候选版本。

## 6. 配置 GitHub Actions Secrets

在仓库 Settings → Environments 创建 `wechat-upload`，部署规则只允许分支 `main`，不添加 tag 规则。在这个 Environment 的 Secrets 中配置两项：

- `WECHAT_MINIGAME_APP_ID` 填入小游戏的目标 AppID。
- `WECHAT_MINIGAME_PRIVATE_KEY` 填入完整的上传私钥内容，保留首尾标记及换行。仓库级 Actions Secrets 中应无同名副本。

构建任务使用游客 AppID。任务间只传递已校验的 `dist/minigame`，保留一天。上传任务在新运行器上安装锁定依赖，按本次构建返回的 ID 下载产物，严格校验摘要，再校验游客产物、写入并复核目标 AppID。

本地复查微信编译阶段时，先在干净的项目副本用常规冻结安装运行 `pnpm run build:minigame`，再执行 `pnpm --config.node-linker=hoisted install --frozen-lockfile --ignore-scripts` 和 `node scripts/verify-wechat-compiler.mjs dist/minigame`。安装上传依赖后，直接用 Node 执行配置、校验和上传脚本；此时调用普通 `pnpm run` 会触发依赖检查并恢复默认布局。编译校验使用游客账号信息，无需发布凭据。

仅最后的上传步骤读取私钥，在仓库外的 `$RUNNER_TEMP` 生成随机临时文件，权限为 `0600`。SDK 只收到文件路径。步骤在成功、失败或收到终止信号时清理临时文件。轮换时更新环境级 Secret。本机私钥存放在仅当前用户可读的仓库外目录，由本地 `WECHAT_MINIGAME_PRIVATE_KEY_PATH` 指向该文件。

## 7. 上传开发版本

### 测试版

本地测试使用机器人 1，版本号为 `0.1.xx`。上传前核对 `WECHAT_MINIGAME_ROBOT=1` 和 `WECHAT_MINIGAME_VERSION`，按上次测试版递增尾号，例如从 `0.1.10` 到 `0.1.11`。测试版单独计数。按第 6 节在独立副本完成 hoisted 安装和游客编译校验。上传前用真实 AppID 重新生成并校验配置，确认本次进程中的版本和机器人后运行 `node --env-file-if-exists=.env.local scripts/upload-minigame.mjs dist/minigame`。不要在该副本中运行会恢复默认依赖布局的普通 `pnpm run`。

### 正式发版候选

仅 GitHub Actions 使用机器人 2 上传正式发版候选，版本号为 `1.x.x`。按该工作流上次成功的版本递增。

在 GitHub Actions 页面选择“Upload WeChat Mini Game”，从 `main` 点击 Run workflow，即可用默认参数上传开发版本。

- **版本号**可在 `version` 中手填 `X.Y.Z`（三段非负整数，无前导零），也可以留空。首次留空上传采用 Actions 仓库变量 `WECHAT_INITIAL_VERSION`，未配置时使用 `1.0.1`。迁移仓库后请将该变量设为下一个可用版本。之后留空只将上次成功上传的 patch 加一，保留 major 和 minor。例如 `1.0.3` 上传成功后，下次留空上传 `1.0.4`。
- **重试**时，失败的上传不占版本号。重跑最近一次成功的工作流沿用原号。如果其后已有新的成功上传，请从 `main` 发起新运行。成功版本可在 GitHub 的 `wechat-upload` 环境中核对，部署链接的 `wechat_version` 参数记录了该次版本。
- **版本说明**自动写入「上传者：CI（GitHub Actions）」。可选的 `description` 追加在署名后，上限 77 个 UTF-16 代码单元，与署名合计最多 100 个。
- **上传者栏**由微信按机器人编号显示。CI 默认使用机器人 2。表单支持 1–30，正式发版时请核对 `robot` 为 2。工作流的上传任务名称同时显示版本号和机器人编号。

从 `main` 手动运行。构建和上传分属两台临时运行器，产物摘要或目标 AppID 校验失败都会阻止调用微信 SDK。成功结果只是微信后台中的开发版本，不会自动设为体验版、提交审核或发布。

这个手动上传工作流与 Web CI/部署工作流相互独立。上传失败只会使本次“Upload WeChat Mini Game”运行失败，Web 构建、既有 Web 发布和线上 Web 版本不受影响；不要通过跳过验证或手工拼装目录来重试。

## 8. 设为体验版

上传成功后，在微信小游戏管理后台的版本管理页找到对应版本号和机器人上传的开发版本。核对提交说明与上传时间，然后由操作员将该开发版本选为体验版。

生成体验二维码，让授权体验成员再次完成关键流程和回归检查。设为体验版是平台内人工操作，仓库工作流没有也不应拥有自动设置体验版的步骤。

## 9. 提交审核并人工发布

体验验收通过后，在微信后台为同一版本补齐正确类目、隐私保护说明、用户信息处理声明和版本信息，确认内容与实际游戏行为一致，再人工点击提交审核。

审核通过不会自动上线。操作员应核对获批版本和计划发布时间，然后在平台人工确认发布，并在发布后重新执行入口、触摸、音效、摇晃、持久化和基础分享入口检查。完整顺序必须是：开发版本 → 体验版 → 提交审核 → 人工发布；任何环节失败都回到源代码和同一套构建验证流程，不要绕过平台审核。
