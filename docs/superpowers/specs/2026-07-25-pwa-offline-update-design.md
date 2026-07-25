# 气泡星星 PWA、离线游玩与版本更新设计

## 目标

把现有的 `/bubble-star-game/` 单页小游戏改造成可安装的 PWA。玩家首次在线成功加载应用后，即使完全离线也能再次启动并完整游玩；发布新版本时，应用只在安全时机提示更新，不中断正在进行的游戏。

浏览器原生安装提示不属于本次范围。应用继续使用现有 `localStorage` 保存历史最高分、首次访问状态和设置，不增加账号、云同步或服务端数据。

## 已确认的产品决策

- 安装后的应用名称和短名称均为“气泡星星”。
- 图标采用单个圆润气泡包裹五角星的方案，气泡必须保持正圆。
- 更新提示仅在首页或游戏结束时展示。
- 更新提示提供“立即更新”和“稍后”两个操作。
- 选择“稍后”后，本次页面生命周期内不再重复提示；关闭应用或页面后不持久化该选择。
- 不自定义安装引导或安装按钮。
- manifest 不强制屏幕方向。手机竖屏限制继续由现有应用逻辑负责，平板和桌面端保持自适应。

## 技术方案

采用 `vite-plugin-pwa` 的 `generateSW` 策略生成 Web App Manifest 和 Workbox Service Worker，并通过 `virtual:pwa-register/react` 接入 React 更新状态。

这是当前应用最小且可靠的实现：游戏没有 API、远程字体、媒体流或其他运行时网络依赖，因此只需预缓存构建产物即可实现完整离线游玩。手写 Service Worker 会重复实现资源版本、缓存清理和更新生命周期；`injectManifest` 提供的自定义能力在本项目中没有对应需求。

新增开发依赖：

- `vite-plugin-pwa`：生成 manifest、Service Worker 和注册入口。
- `workbox-window`：供 React 注册模块管理 Service Worker 更新。
- `@vite-pwa/assets-generator`：从唯一 SVG 源文件生成各平台所需图标。

图标生成命令写入 `package.json`，生成后的 PNG 文件提交到仓库。普通构建不重复生成图标，从而让构建可复现，也避免构建环境隐式修改工作区。

## Manifest 与图标

manifest 使用以下固定语义：

- `id`: `/bubble-star-game/`
- `name`: `气泡星星`
- `short_name`: `气泡星星`
- `description`: `合成并消除气泡星星的轻量小游戏`
- `lang`: `zh-CN`
- `start_url`: `/bubble-star-game/`
- `scope`: `/bubble-star-game/`
- `display`: `standalone`
- `theme_color`: `#eef3ff`
- `background_color`: `#eef3ff`

不设置 `orientation`。

图标源文件放在 `public/pwa-icon.svg`。画布为正方形，主体是正圆气泡和居中的五角星，四周留出足够安全区，避免 maskable 图标被系统裁切。生成并提交：

- 64×64 PNG favicon
- 180×180 Apple Touch Icon
- 192×192 透明背景 PWA 图标
- 512×512 透明背景 PWA 图标
- 512×512 maskable 图标

manifest 中把普通图标声明为 `purpose: "any"`，maskable 图标单独声明为 `purpose: "maskable"`，不合并 purpose。`index.html` 的空 favicon 替换为生成的图标，并增加 Apple Touch Icon；manifest 链接由插件注入。现有 `theme-color` 保持不变。

## 离线缓存

生产构建使用 Vite 现有的 `/bubble-star-game/` base。Service Worker、manifest、启动地址、作用域和所有预缓存 URL 必须全部落在该子路径内。

Workbox 预缓存以下构建产物：

- `index.html`
- 带内容哈希的 JavaScript 和 CSS
- manifest 引用的图标
- `public` 中由游戏实际使用的静态资源

应用是单路由 SPA，导航回退到 `/bubble-star-game/index.html`。不添加运行时网络缓存规则，因为当前游戏不请求外部内容；这也避免缓存无关请求或隐藏服务器错误。

旧版本缓存由 Workbox 的过期缓存清理机制移除。开发服务器默认不注册 Service Worker，防止开发缓存干扰热更新；离线行为通过生产构建和 preview/静态服务器验证。

“完整离线”以浏览器标准能力为边界：玩家必须至少在线成功打开一次并等待 Service Worker 安装完成。首次从未加载过应用且处于离线状态时，浏览器无法获得应用文件，不在可实现范围内。

## 更新状态与交互

新增一个聚焦 PWA 生命周期的 React hook，例如 `usePwaUpdate`。它封装 `useRegisterSW` 并向界面暴露：

- `updateAvailable`: 是否已有新 Service Worker 等待启用。
- `dismissed`: 玩家是否在本次页面生命周期选择了“稍后”。
- `applyUpdate()`: 激活等待中的版本并刷新页面。
- `dismissUpdate()`: 仅在内存中隐藏本次提示。

不把更新选择写入 `localStorage` 或 `sessionStorage`。这样“稍后”只影响当前运行；下次启动时，如果新版本仍在等待，应用会再次提示。

`App` 负责判断提示是否处于安全时机：

- 首次访问且停留在首页时可以提示。
- 正在游戏时，即使检测到更新也不显示。
- 游戏结束后可以提示。
- 设置弹层或横屏提示正在显示时暂缓更新提示，避免多个模态层叠加；关闭这些界面后再显示。

更新弹层的层级高于游戏结束弹层，但只在游戏已结束时出现，因此不会造成操作中断。弹层说明“发现新版本”，按钮为“立即更新”和“稍后”。点击“立即更新”调用 `updateServiceWorker(true)`；激活成功后刷新当前页面并载入新版本。若激活失败，保留当前可玩的旧版本，关闭等待状态并把错误记录到控制台，不展示阻塞式错误页。

本次不展示“已可离线使用”的额外提示，避免给游戏增加无必要通知。注册失败也不阻止在线游玩。

## 组件边界

- `vite.config.ts`：唯一负责 manifest、Service Worker、预缓存和 base 相关配置。
- `src/hooks/usePwaUpdate.ts`：唯一负责 Service Worker 注册及更新状态适配，不了解游戏界面。
- `src/components/UpdateDialog.tsx`：纯展示组件，只接收“立即更新”和“稍后”回调。
- `src/App.tsx`：依据首页、游戏结束、设置弹层和横屏状态决定更新弹层是否可见。
- `public/pwa-icon.svg` 与生成的 PNG：只负责安装图标，不参与游戏画布绘制。
- `scripts/verify-web-build.mjs`：验证发布包中 PWA 必需文件及其部署路径。

这些边界让缓存机制、更新时机和视觉展示可以分别测试，不把 Service Worker 细节塞入现有游戏逻辑。

## 部署与缓存头

当前 Nginx 配置已经让 `/bubble-star-game/assets/` 下的哈希资源使用长期 immutable 缓存，并让 `/bubble-star-game/` 其余文件使用 `no-cache`。这一行为继续保留：

- 哈希 JS/CSS 可长期缓存。
- `index.html`、`manifest.webmanifest` 和 `sw.js` 必须可重新验证，不能设置 immutable。

Service Worker 位于 `/bubble-star-game/sw.js`，作用域为 `/bubble-star-game/`，不需要扩大到网站根路径，也不控制同一域名下的其他应用。现有发布脚本会复制完整 `dist`，因此无需改变发布目录结构。

## 验证策略

### 单元与组件测试

- manifest 配置包含准确的名称、颜色、start URL、scope、display 和图标 purpose。
- `usePwaUpdate` 正确映射 `needRefresh`，并区分“立即更新”和本次“稍后”。
- 更新弹层有正确文案、可访问名称、焦点行为和两个操作。
- `App` 在首页和游戏结束时显示提示，在游戏进行中、设置弹层及横屏门禁期间不显示。
- 更新激活失败不会破坏当前游戏。

### 构建产物验证

扩展 `verify-web-build` 及其测试，确保：

- HTML 中的 manifest、Apple Touch Icon 和 favicon 使用 `/bubble-star-game/` 路径。
- `manifest.webmanifest`、`sw.js` 和所有声明的图标都存在且是普通文件。
- manifest 的 `start_url`、`scope` 和图标 URL 不逃逸 `/bubble-star-game/`。
- Service Worker 预缓存清单包含入口 HTML、构建 JS/CSS 和图标。
- 原有 JavaScript/CSS 部署路径安全检查继续通过。

### 浏览器验收

使用生产构建进行以下验收：

1. 在线打开应用，确认 manifest、Service Worker 和图标成功加载。
2. 等待安装完成后切换为离线，刷新并重新打开 `/bubble-star-game/`，确认能进入、投放、合成、计分、打开设置和重新开始。
3. 安装为桌面/主屏应用，确认名称、圆形气泡图标和 standalone 展示正确。
4. 发布第二个测试构建，确认游戏进行中不提示，游戏结束后提示。
5. 点击“稍后”，确认本次运行不再提示；重新启动后再次提示。
6. 点击“立即更新”，确认页面刷新并运行新版本。
7. 确认最高分、设置和首次访问状态在更新前后保持不变。
8. 在 iOS Safari 与 Android Chrome 上回归拖拽、投放、全屏背景、安全区、设置弹层和管道预览。

## 非目标

- 自定义安装横幅或安装教程。
- 云端存档、跨设备同步或离线数据队列。
- 后台同步、推送通知或周期性后台任务。
- 强制立即更新、游戏中弹窗或静默刷新。
- 缓存同域名下其他应用或第三方资源。
- 改动现有游戏规则、计分、最高分和设置的数据结构。
