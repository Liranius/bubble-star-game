# 工程治理

仓库维护者负责 CI、依赖升级、检查例外及其审查。每季度复查一次。遇到支持周期变化、安全公告、工具主版本升级或相关代码改动时，提前复查。主版本升级单独提 PR，说明影响，使用锁定的 npm 执行干净安装、完整检查及受影响的失败用例，在 PR 中记录结果。

## 合并与发布

`main` 使用 rebase merge。变更通过 PR 合入，分支须跟上目标分支，管理员同样受门禁约束。GitHub Actions 提供必需检查 `verify`，只有 `checks` 作业实际成功时才放行。目前只有一位具有写权限的维护者，平台要求 PR，批准人数设为 0。增加第二位有写权限的维护者时复查独立审批要求。变更 CI、部署流程或例外时，维护者在合入前审阅最终差异与检查结果。

工作流里的外部 Action 固定到上游提交 SHA，旁注标记版本系列。升级时核对官方仓库的目标版本和提交，再运行 `npm run verify:deploy`。该命令也检查手动上传工作流。发布包的构建、上传条件和部署权限由原有发布校验覆盖。

## 安装脚本

沿用项目的 npm 锁文件。`.npmrc` 启用 `strict-allow-scripts`。新增安装脚本或获准包的版本变化时，先看脚本内容和实际使用场景，再更新 `package.json`，用 `npm install-scripts ls` 和 `npm ci` 复验。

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
| Oxfmt 排除 `package-lock.json` | 锁文件由固定版本的 npm 生成 | 更换包管理器或锁文件格式 |
