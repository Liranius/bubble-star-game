# 工程治理

仓库维护者负责 CI、依赖升级、检查例外及其审查。每季度复查一次。遇到支持周期变化、安全公告、工具主版本升级或相关代码改动时，提前复查。主版本升级单独提 PR，说明影响，使用锁定的 pnpm 执行干净安装、完整检查及受影响的失败用例，在 PR 中记录结果。

## 合并与发布

`main` 使用 rebase merge。变更通过 PR 合入，分支须跟上目标分支，管理员同样受门禁约束。GitHub Actions 提供必需检查 `verify`，只有 `checks` 作业实际成功时才放行。目前只有一位具有写权限的维护者，平台要求 PR，批准人数设为 0。增加第二位有写权限的维护者时复查独立审批要求。变更 CI、部署流程或例外时，维护者在合入前审阅最终差异与检查结果。

工作流里的外部 Action 固定到上游提交 SHA，旁注标记版本系列。升级时核对官方仓库的目标版本和提交，再运行 `pnpm run verify:deploy`。该命令也检查手动上传工作流。发布包的构建、上传条件和部署权限由原有发布校验覆盖。

## 安装脚本

Web/PWA 和微信小游戏共同使用 `pnpm-lock.yaml`。`package.json` 固定 pnpm 版本，`pnpm-workspace.yaml` 声明引擎、peer 依赖和安装脚本策略。新增构建脚本或获准包的版本变化时，核对包内脚本与实际用途，更新 `allowBuilds`，用 `pnpm install --frozen-lockfile` 在干净目录中复验。

项目固定 pnpm 12.25.1。pnpm 12 在同一锁文件中分别记录包管理器和项目依赖。由 11.29.0 升级时，原有项目依赖文档（含 1,511 条包记录）逐项相同。空 store 冻结安装通过；未获准的依赖构建脚本及与清单不一致的锁文件均会阻止安装。Node 24.20.0 下的安装、项目脚本和 `pnpm exec` 均返回非零，切回 24.21.0 后恢复。包管理器升级时复验这些路径。

| 依赖 | 决策与依据 |
| --- | --- |
| `@parcel/watcher`、`sharp`、`fsevents` | 按确切版本允许平台原生安装或构建。前两项涉及资源工具链，`fsevents` 是 macOS 的可选文件监听依赖。 |
| `@swc/core` | 使用锁文件中的平台绑定。禁用会额外安装 WASM 回退包的 postinstall，更新时验证原生绑定能加载并转译。 |
| `lefthook`、`less` | Git 钩子和 Playwright 浏览器通过 README 中的显式命令安装。 |
| `core-js`、`protobufjs` | 构建使用已发布的库文件。禁用安装提示及旧版 CLI 的安装期初始化。修改微信打包或上传工具时复验。 |

## 检查例外

以下项目于 2026-12-02 复查。每次复查记录日期、依据和保留、收窄或移除的结果。

| 范围 | 保留原因 | 提前复查条件 |
| --- | --- | --- |
| `*.test.ts(x)` 的 `unbound-method` 和全局变量 | Vitest 断言会读取 spy 方法，jsdom 测试同时使用 DOM 和 Node 测试设施 | 更换测试环境或重写相关断言 |
| `PipePreview.tsx`、`usePhoneLandscape.ts` 的 `set-state-in-effect` | 与管道动画或媒体查询的外部状态同步 | 调整动画生命周期或媒体查询订阅 |
| `WxToneAudio.ts` 的 `no-redundant-type-constituents` | 微信音频类型依赖基础库对两类音源的声明精度 | 升级微信类型库，或调整音源接口 |
| `GameCanvas.tsx` 的单行 Hooks 依赖抑制 | 引擎实例按重新开始的标识重建，动态回调另行更新 | 改变引擎所有权、初始化参数或回调更新方式 |
| `wxStorage.ts` 的单行字符串转换抑制 | 兼容旧客户端保存的非字符串值 | 变更持久化格式或完成旧数据迁移 |
| TS 配置中的 `skipLibCheck`，以及 Node 工具脚本 | 仅跳过外部声明间的校验。辅助 JS 通过 Oxlint 和 Node 测试验证，TS 源码按项目严格检查 | 升级 TypeScript、微信类型或迁移工具脚本 |
| Oxfmt 排除 `pnpm-lock.yaml` | 锁文件由固定版本的 pnpm 生成 | 更换包管理器或锁文件格式 |

## 与工具链基线的差异

2026-12-02 对照 `ai-workflow-research` 提交 `e6b3e0a` 的仓库工程规范 v1.14、前端工具链清单、React / Vite 适配及单包 React 样板。以下结论针对工程基建 PR 上的 pnpm 迁移分支。README、代码和平台设置分别提供使用说明、执行范围及合并约束。

上次迁移明确保留了应用依赖版本。README 列出了格式检查路径，但此前的治理记录没有说明 Markdown 覆盖差异、Lefthook 的混合策略或本地 Node 与样板的校验差别。依赖公告也没有逐项风险接受记录。

| 能力 | 核查结果 | 影响与复查条件 |
| --- | --- | --- |
| 依赖漏洞监测 | 已启用 GitHub Dependabot alerts。PR 和主线 CI 用 `pnpm audit --prod --audit-level=high` 拦截高危和严重运行时依赖公告。`dependency-audit.yml` 在进入默认分支后，每周一 02:17 UTC 审计含开发依赖的完整锁文件，也支持手动运行。 | 全量扫描有高危或严重公告时工作流失败。维护者查看 GitHub Security 和失败运行，按依赖路径确认影响、验证修复并复扫。2026-12-02 全量有 151 条（严重 7、高 70、中 63、低 11）；7 条严重均涉及微信上传 SDK，另有 1 条同时经过 PWA 构建工具。优先跟踪这两条工具链的上游修复，保留全部告警。 |
| 构建插件的依赖归类 | 仅由 Vite 配置导入的 `@vitejs/plugin-react` 归入 `devDependencies`，保持原版本。重新冻结安装后，`pnpm audit --prod` 返回 0 条公告。 | 构建和上传工具由每周全量审计覆盖。该分组描述依赖用途，浏览器产物的影响仍需结合实际引用判断。 |
| Oxfmt 覆盖 | **部分覆盖。** CI 的文件清单包括游戏源码、工具脚本及部分配置。仓库 Markdown 和三个 GitHub 工作流没有进入格式门禁，基线将 Markdown 最终格式交给 Oxfmt。 | 此次对 65 个已跟踪 Markdown 和 3 个工作流执行只读检查，有 34 个 Markdown 报格式差异。TODO: 确定自维护文档与历史计划的边界，并在 CI 中落实所选范围。 |
| Lefthook | **采用混合策略。** 暂存文件按配置触发格式修复并重新暂存；匹配的代码或 JSON 变更触发全项目只读 Lint。基线推荐暂存格式和 Lint 都自动修复，也允许全量只读。 | 跨文件类型感知分析保留全量范围。实测部分暂存仅提交已暂存内容，未暂存行保留；重命名、删除、仅 Markdown 提交均通过。调整匹配模式或工具时复验。 |
| Node 版本 | CI 和 fnm 读取 `.node-version` 的 24.21.0，本地执行按 `>=24.21.0 <25` 拦截，24.22.2 可执行。React 样板另用 `check:env` 要求精确相等。 | 本项目采用规范允许的兼容范围。若出现补丁版本差异导致的构建问题，复查是否收紧本地约束。 |
| 误用包管理器 | CI 只调用固定版本 pnpm，本地没有样板 `check:env` 中的包管理器身份校验。在采用相同声明的隔离副本中，npm 11.19.0 可以运行脚本，也可以生成 `package-lock.json`。 | 若将 `engines.pnpm` 改成与 `packageManager` 冲突的值，pnpm 12 会拒绝安装，但 `run` 和 `exec` 仍能执行。两处版本声明需要同步维护；当前约束无法阻止开发者误用 npm。 |
| Lint 警告 | `package.json` 为两组 Oxlint 检查都传入 `--deny-warnings`。这与 React 样板一致，比通用规范的本地默认策略更严。 | 仅警告也会阻止本地提交和 CI。审查具体规则及误报时一并复查，上文列有按文件设置的例外。 |
| 工具与框架版本 | TypeScript、Oxlint、类型感知引擎、Oxfmt、Lefthook、Playwright 与样板同版。迁移保留 React / React DOM 19.2.7、Vite 8.1.5、React 插件 6.0.3、Vitest 4.1.10；样板分别为 19.3.0、8.3.0、6.1.1、5.0.1，React 类型包也有差异。 | 迁移包管理器时隔离依赖升级。按漏洞分诊结果、支持周期和业务需求评估后续版本，Vitest 跨主版本单独验证。 |
| 审查与扫描 | 保护 `main` 的 GitHub Actions `verify` 必须成功、分支须最新，审批人数为 0。GitHub 秘密扫描和推送保护已启用。CodeQL 默认设置未配置，仓库也没有 CodeQL 工作流。 | 独立审批的条件见上文。秘密扫描与依赖漏洞告警各有自己的开关。SAST 为按需能力，有明确覆盖要求时复查。 |

按需能力另有 commitlint、Stylelint、Knip、架构依赖检查、axe、Lighthouse CI、Sentry、Basic Memory 和项目级 UI skill，当前仓库没有为它们配置专门门禁。Conventional Commit 风格尚无机器强制；已有 Chromium 冒烟不会执行 axe，小游戏的渲染验证也不提供线上监控。单包双端共同构建，目前没有多包任务编排或独立 npm 包发布需求。现存 Lint 抑制、辅助 JS 的类型检查边界和安装脚本例外按上表维护。
