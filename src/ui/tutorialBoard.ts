import { BUBBLE_STAR_DANGER_LINE_Y, BUBBLE_STAR_DESIGN_HEIGHT } from '../game/BubbleStarEngine'
import { drawBubbleStarBoard } from '../game/BubbleStarBoardRenderer'
import {
  canAim,
  canTilt,
  practicingPreview,
  type TutorialFrame,
  type TutorialMode,
  type TutorialStep,
} from '../game/TutorialSession'
import { drawBubbleStar } from '../game/starDrawing'
import { drawMergeItemIcon } from './mergeItemIcon'
import { getStarTier } from '../game/starConfig'
import type { Canvas2D } from '../game/canvas2d'
import { fillRoundedPanel } from './bubbleStarCanvasPrimitives'
import { BUBBLE_STAR_UI_DESIGN as design } from './bubbleStarUiDesign'
import type { Rect } from './bubbleStarUiLayout'

export const TUTORIAL_FINISH = { x: 104, y: 383, width: 212, height: 64 }
export function tutorialActionLabel(step: TutorialStep, mode: TutorialMode) {
  if (step === 'reward') return '试试磁铁'
  if (canTilt(step)) return '下一步'
  if (step === 'done') return mode === 'first' ? '开始挑战' : '继续游戏'
  return null
}
export const SKIP_NOTICE = '可在「设置 → 新手教学」中重看'
export const SKIP_NOTICE_MS = 3600
export const TUTORIAL_HINTS = {
  aim: [1, '瞄准落点', '按住棋盘，左右拖动，松手投放', '虚线会跟着手指移动，帮你瞄准'],
  swap: [2, '换一颗四叶草', '点击顶部管道，交换两颗气泡', '管道里露出的就是下一颗气泡'],
  match: [3, '同图案、同大小才能合成', '瞄准刚才那颗，再放一颗', '两颗最大的气泡相碰就会消除'],
  retry: [3, '差一点，再试一次', '对准圈里的四叶草，松手投放', '两颗最大的气泡相碰就会消除'],
  reward: [4, '获得远距合并磁铁！', '得分越高，获得的磁铁就越多', '3 秒内连续合成或消除有加分'],
  item: [5, '隔得远，也能合并', '点击左下角的磁铁', '圆环满了再得一枚，磁铁仅本局有效'],
  select: [5, '先选一颗气泡', '这颗气泡会留在原地', '第二颗气泡会被吸到这里'],
  pair: [
    5,
    '再选一颗相同的气泡',
    '它会被吸到第一颗气泡的位置',
    '图案和大小都要相同，合并成功才消耗磁铁',
  ],
  tilt: [6, '倾斜手机，让气泡滚动', '竖握手机，让左边或右边低一些', '倾斜约 15°，保持一会儿'],
  rolled: [6, '倾斜手机，让气泡滚动', '成功！气泡滚起来了', '哪边低，气泡就往哪边滚'],
  settings: [7, '想挑战更高难度？', '点右下角的齿轮，打开设置', '试试关闭「展示下一个」'],
  done: [8, '最后，留意危险线', '别让气泡长时间堆过这条线', '正式对局中，点左上角分数可看最高分'],
} as const
const TILT_HELP = {
  ios: [
    '请检查微信是否被限制访问动作数据',
    '设置 → 隐私与安全 → 运动与健身',
    '在「限制动作数据」中移除微信',
  ],
  android: [
    '请检查微信是否被限制访问传感器',
    '在手机设置中找到微信的权限管理',
    '允许访问设备动作与方向或传感器',
  ],
} as const
const PREVIEW_ON = ['提前知道下一颗，就能规划落点', '遇到不好放的气泡，还能交换'] as const
const PREVIEW_OFF = ['看不到下一颗，也无法交换气泡', '每次投放都更考验你的判断！'] as const
export const previewPracticeHint = (showNext: boolean) => (showNext ? PREVIEW_ON : PREVIEW_OFF)
export const PREVIEW_PRACTICE_NOTE = '仅供练习，不会更改你的设置'
export const tutorialHint = (step: TutorialStep) =>
  step === 'falling' || step === 'combining' || practicingPreview(step)
    ? null
    : TUTORIAL_HINTS[step]

function label(
  ctx: Canvas2D,
  value: string,
  x: number,
  y: number,
  size: number,
  fill: string,
  weight = 800,
) {
  ctx.fillStyle = fill
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `${weight} ${size}px ${design.fontFamily}`
  ctx.fillText(value, x, y)
}

function target(ctx: Canvas2D, { step, snapshot }: TutorialFrame) {
  const first = snapshot.stars[0]
  const x = first?.x ?? snapshot.previewX
  const y = first?.y ?? BUBBLE_STAR_DESIGN_HEIGHT - getStarTier(snapshot.currentStar.tier).radius
  const pulse = (1 + Math.sin(snapshot.now / 230)) / 2
  ctx.save()
  ctx.translate(x, y)
  ctx.fillStyle = 'rgba(60,191,142,0.12)'
  ctx.strokeStyle = '#218467'
  ctx.lineWidth = 2.6
  ctx.setLineDash([6, 5])
  ctx.beginPath()
  ctx.arc(0, 0, first ? 30 : 21, 0, Math.PI * 2)
  if (!first) ctx.fill()
  ctx.stroke()
  ctx.setLineDash([])
  ctx.lineWidth = 3.5
  ctx.lineJoin = 'round'
  if (step === 'aim') {
    for (const side of [-1, 1]) {
      const dx = side * (38 + 6 * pulse)
      ctx.beginPath()
      ctx.moveTo(dx, -7)
      ctx.lineTo(dx + side * 7, 0)
      ctx.lineTo(dx, 7)
      ctx.stroke()
    }
  } else {
    const dy = -46 - pulse * 6
    ctx.beginPath()
    ctx.moveTo(-8, dy)
    ctx.lineTo(0, dy + 7)
    ctx.lineTo(8, dy)
    ctx.stroke()
  }
  ctx.restore()
}

function progression(ctx: Canvas2D) {
  fillRoundedPanel(ctx, { x: 51, y: 353, width: 318, height: 83 }, 28, '#fff9e9')
  for (const tier of [1, 2, 3] as const) {
    const x = 91 + (tier - 1) * 79
    drawBubbleStar(ctx, x, 395, { color: 'mint', tier }, 0, 1, 0.62)
    label(ctx, '›', x + 38, 393, 26, '#997c4b')
  }
  label(ctx, '消除', 329, 395, 19, '#218467')
}

function arrow(ctx: Canvas2D, x: number, y: number, direction: 1 | -1, now: number) {
  ctx.save()
  ctx.translate(x, y + direction * Math.sin(now / 175) * 5)
  ctx.scale(1, direction)
  ctx.strokeStyle = design.colors.primary
  ctx.lineWidth = 5
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(0, -16)
  ctx.lineTo(0, 9)
  ctx.moveTo(-10, 0)
  ctx.lineTo(0, 10)
  ctx.lineTo(10, 0)
  ctx.stroke()
  ctx.restore()
}

// Draw in the same screen coordinates as the button, outside the clipped board.
export function drawTutorialArrow(ctx: Canvas2D, slot: Rect, now: number) {
  arrow(ctx, slot.x + slot.width / 2, slot.y - 24, 1, now)
}

function drawTiltDemo(ctx: Canvas2D, now: number) {
  const lean = Math.sin(now / 450)
  ctx.save()
  ctx.translate(210, 60)
  for (const side of [-1, 1]) {
    ctx.save()
    ctx.scale(side, 1)
    ctx.translate(56 + side * lean * 6, 0)
    ctx.strokeStyle = design.colors.primary
    ctx.lineWidth = 5
    ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(0, -10)
    ctx.lineTo(10, 0)
    ctx.lineTo(0, 10)
    ctx.stroke()
    ctx.restore()
  }
  ctx.rotate(lean * 0.36)
  fillRoundedPanel(
    ctx,
    { x: -24, y: -39, width: 48, height: 78 },
    10,
    '#e4f8ef',
    design.colors.ink,
    4,
  )
  fillRoundedPanel(ctx, { x: -8, y: -33, width: 16, height: 4 }, 2, design.colors.ink)
  drawBubbleStar(ctx, 11 * lean, 25, { color: 'mint', tier: 1 }, lean, 1, 0.44)
  ctx.restore()
}

export function drawTutorialBoard(ctx: Canvas2D, frame: TutorialFrame, reducedMotion = false) {
  const { snapshot, step } = frame
  drawBubbleStarBoard(ctx, snapshot, undefined, canAim(step) || step === 'swap')
  const info = tutorialHint(step)
  if (!info) return
  ctx.save()
  const [number, heading, hint, tip] = info
  const missed = step === 'swap' && snapshot.stars.length > 1
  if (step === 'done') {
    const y = BUBBLE_STAR_DANGER_LINE_Y
    ctx.fillStyle = 'rgba(251,137,43,0.14)'
    ctx.fillRect(0, y - 8, 420, 16)
    fillRoundedPanel(ctx, { x: 159, y: y - 19, width: 102, height: 38 }, 18, '#b75419')
    label(ctx, '危险线', 210, y, 19, '#ffffff')
  } else if (step === 'swap') {
    arrow(ctx, 210, 25, -1, snapshot.now)
  } else if (canTilt(step)) {
    drawTiltDemo(ctx, reducedMotion ? 600 : snapshot.now)
  } else if (canAim(step)) {
    target(ctx, frame)
    if (step !== 'aim') progression(ctx)
  } else if (step === 'select' || step === 'pair') {
    for (const star of snapshot.stars) {
      if (star.id !== snapshot.items.selectedStarId)
        arrow(ctx, star.x, star.y - 73, 1, snapshot.now)
    }
  }
  const help = frame.tiltHelp && frame.tiltHelp !== 'other' ? TILT_HELP[frame.tiltHelp] : null
  const panel = { x: 23, y: 169, width: 374, height: help ? 188 : 158 }
  fillRoundedPanel(ctx, { ...panel, y: panel.y + 5 }, 24, '#efddb5')
  fillRoundedPanel(ctx, panel, 24, '#fffdf8', '#f2dda9')
  fillRoundedPanel(ctx, { x: 166, y: 151, width: 88, height: 36 }, 18, design.colors.primary)
  label(ctx, `${missed ? 3 : number} / ${TUTORIAL_HINTS.done[0]}`, 210, 169, 18, '#ffffff')
  const title = help ? '暂未收到倾斜数据' : missed ? '差一点，再换一颗' : heading
  label(ctx, title, 210, 215, 24, design.colors.ink, 900)
  label(ctx, help?.[0] ?? hint, 210, 251, 19, '#484960', 700)
  ctx.fillStyle = '#efe4cf'
  ctx.fillRect(53, 276, 314, 1.5)
  if (help) {
    label(ctx, help[1], 210, 302, 17, '#66627b', 600)
    label(ctx, help[2], 210, 330, 17, '#66627b', 600)
  } else {
    const note = frame.tiltHelp === 'other' ? '暂未收到倾斜数据，可点「下一步」' : tip
    label(ctx, note, 210, 301, 16, '#66627b', 600)
  }
  if (step === 'reward') drawMergeItemIcon(ctx, 179, 32, 62)
  if (step === 'item') drawMergeItemIcon(ctx, 171, 377, 78)
  ctx.restore()
}
