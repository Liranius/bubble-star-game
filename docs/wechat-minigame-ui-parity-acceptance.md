# PWA / 微信小游戏 UI 一致性验收

本文用于逐版比较 Bubble Star Game 的 PWA 与微信小游戏界面。PWA 是视觉基准；验收人员必须在相同逻辑尺寸下分别记录两端截图，再按下面的矩阵逐项比较。

## 允许的平台差异

只有以下差异可以直接接受：

- 微信状态区、胶囊菜单及安全区造成的平台顶部预留；
- 系统字体产生的轻微字形和字距差异；
- Canvas 环境缺少 `backdrop-filter` 时不显示背景模糊。

除此之外的颜色、层级、控件形状、相对间距、可见文案或交互区域差异都应记录为缺陷，修复后重新构建并复验。

## 本地准备

安装依赖后，启动 PWA：

```powershell
pnpm run dev
```

浏览器开发者工具中分别使用 `390 × 844` 和 `375 × 667` 的视口。依次进入首页、游戏中、设置和游戏结束状态，并为每个状态截图。

构建并验证微信小游戏：

```powershell
pnpm run build:minigame
pnpm run verify:minigame-build
```

未向当前进程提供 `WECHAT_MINIGAME_APP_ID` 时，构建会生成仅供无凭据结构验证的 `touristappid` 配置。使用正式账号验收时，应按[微信小游戏发布操作手册](wechat-minigame-release.md)向构建进程提供 AppID；不要在截图、验收记录或提交中写出真实值。

## 导入微信开发者工具

1. 打开微信开发者工具，选择“导入项目”。
2. 将项目类型设置为“游戏项目”。
3. 将项目目录选择为仓库生成的 `dist/minigame`。
4. 确认工具识别到预期 AppID，并确认目录只包含 `game.js`、`game.json` 和 `project.config.json`。
5. 等待基础库准备完成，再启动模拟器；不要直接修改 `dist/minigame`，发现问题时应修改源码后重新构建并验证。
6. 将模拟器逻辑尺寸依次设为 `390 × 844` 和 `375 × 667`，复现与 PWA 相同的五种状态并截图。

## `390 × 844` 验收矩阵

| 状态     | 必须比较的内容                                                 | PWA 截图 | 微信小游戏截图 | 结果   |
| -------- | -------------------------------------------------------------- | -------- | -------------- | ------ |
| 首页     | 径向背景、凸起卡片、眉题、标题、纪录、卡片内齿轮、凸起开始按钮 | 待填写   | 待填写         | 待验收 |
| 游戏中   | 分数、绿色管道、下一颗星、黄色齿轮、白色边框的 `420:640` 棋盘  | 待填写   | 待填写         | 待验收 |
| 设置     | 模态遮罩、黄色边框、齿轮标题、关闭按钮、两个方形勾选框         | 待填写   | 待填写         | 待验收 |
| 游戏结束 | 绿色遮罩、黄色边框、两个分数卡片、全宽重新开始按钮             | 待填写   | 待填写         | 待验收 |
| 短屏约束 | 元素不重叠、棋盘宽高为正、所有交互命中区域至少 `44 × 44`       | 待填写   | 待填写         | 待验收 |

## `375 × 667` 验收矩阵

| 状态     | 必须比较的内容                                                 | PWA 截图 | 微信小游戏截图 | 结果   |
| -------- | -------------------------------------------------------------- | -------- | -------------- | ------ |
| 首页     | 径向背景、凸起卡片、眉题、标题、纪录、卡片内齿轮、凸起开始按钮 | 待填写   | 待填写         | 待验收 |
| 游戏中   | 分数、绿色管道、下一颗星、黄色齿轮、白色边框的 `420:640` 棋盘  | 待填写   | 待填写         | 待验收 |
| 设置     | 模态遮罩、黄色边框、齿轮标题、关闭按钮、两个方形勾选框         | 待填写   | 待填写         | 待验收 |
| 游戏结束 | 绿色遮罩、黄色边框、两个分数卡片、全宽重新开始按钮             | 待填写   | 待填写         | 待验收 |
| 短屏约束 | 元素不重叠、棋盘宽高为正、所有交互命中区域至少 `44 × 44`       | 待填写   | 待填写         | 待验收 |

### 2026-08-12 true-device HUD and utility-row polish

- [ ] All Mini Game settings entries use the same rounded gear outline as PWA.
- [ ] The pipe is horizontally centered and its mouth bottom aligns with the WeChat capsule bottom.
- [ ] The board remains below the top HUD and at least `8px` above the bottom utility row.
- [ ] The yellow settings control occupies the rightmost `44 x 44` target below the board; the row's left side remains empty.

### 2026-08-12 physical-top pipe and shared settings icon

- [ ] The green pipe body is continuously painted from the physical screen top behind the notch/cutout, while the mouth bottom remains aligned with the WeChat capsule bottom.
- [ ] The playing button, settings-dialog header, and home settings row use the same rounded gear outline as PWA; all eight teeth are visually identical to the PWA icon.
- [ ] The board, score, bottom utility row, and playing settings-button placement remain unchanged from the preceding accepted build.

## 记录规则

- 每张截图应注明平台、逻辑尺寸、状态、提交 SHA 和日期；微信截图还应注明开发者工具版本及基础库版本。
- 对照截图必须来自同一提交和同一组游戏设置。下一颗星、分数等动态内容应尽量保持一致。
- “通过”必须表示该行所有项目均已实际观察且只存在本文允许的平台差异；任何未执行检查都保持“待验收”。
- 开发者工具验收通过后，仍需按发布操作手册在至少一台 iOS 和一台 Android 真机完成触摸、安全区、音效、摇晃、隐藏/恢复及持久化检查。未实际观察的真机检查不得记为通过。

## 本次自动验证与人工验收记录（2026-08-11）

| 项目                               | 状态           | 说明                                                                                                                                                                                                                                                      |
| ---------------------------------- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PWA 自动测试、构建与产物验证       | 通过           | `npm test`：50 个测试文件、342 项测试通过；`npm run build` 与 `npm run verify:web-build` 通过                                                                                                                                                             |
| 微信小游戏自动测试、构建与产物验证 | 通过（无凭据） | `npm run test:minigame`：11 个 Vitest 文件、68 项测试通过，Node 测试 107 项通过、1 项因 Windows 符号链接权限跳过；`npm run build:minigame` 与 `npm run verify:minigame-build` 通过并生成严格三文件 `touristappid` 产物。配置真实 AppID 的构建断言仍待验收 |
| PWA 双尺寸截图                     | 待验收         | 必须实际捕获后才能改为通过                                                                                                                                                                                                                                |
| 微信开发者工具双尺寸对比           | 待验收         | 必须实际导入并观察后才能改为通过                                                                                                                                                                                                                          |
| iOS / Android 真机验收             | 待验收         | 必须记录设备与系统版本后才能改为通过                                                                                                                                                                                                                      |

## 2026-12-02 生产状态更新

维护者于 12 月 2 日确认，此前的真机验收已通过，对应版本已发布到生产环境。本条记录来自维护者反馈。设备型号、系统版本、生产构建标识和截图未随本次反馈提供。上表保留 8 月 11 日的历史记录。
