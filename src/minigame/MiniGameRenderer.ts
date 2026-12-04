import { BUBBLE_STAR_DESIGN_HEIGHT, BUBBLE_STAR_DESIGN_WIDTH } from '../game/BubbleStarEngine'
import { drawBubbleStarBoard } from '../game/BubbleStarBoardRenderer'
import { directBubbleStarPainter, type BubbleStarPainter } from '../game/BubbleStarPainter'
import type { Canvas2D } from '../game/canvas2d'
import { getPipeBubble } from '../ui/pipePreview'
import { practicingPreview, type TutorialFrame } from '../game/TutorialSession'
import {
  drawTutorialArrow,
  drawTutorialBoard,
  previewPracticeHint,
  PREVIEW_PRACTICE_NOTE,
  tutorialActionLabel,
  TUTORIAL_FINISH,
  SKIP_NOTICE,
} from '../ui/tutorialBoard'
import { resumeButtons, tutorialSkipRect } from './hitMap'
import { drawItemRewardFlights } from '../ui/itemRewardFlight'
import { magnetProgress } from '../game/gameItems'
import { drawMergeItemIcon } from '../ui/mergeItemIcon'
import {
  clipRoundedRect,
  drawCheckbox,
  drawGearIcon,
  drawPageBackground,
  drawPipe,
  drawRaisedButton,
  fillRoundedPanel,
} from '../ui/bubbleStarCanvasPrimitives'
import { BUBBLE_STAR_UI_DESIGN } from '../ui/bubbleStarUiDesign'
import type { BubbleStarUiView, BubbleStarUiViewInput } from '../ui/bubbleStarUiView'
import type { MiniGameLayout, Rect } from './layout'

export type MiniGameViewState = BubbleStarUiViewInput & { layout: MiniGameLayout }
export type MiniGameView = BubbleStarUiView & {
  resume?: 'resume' | 'confirm-restart'
  layout: MiniGameLayout
  tutorial?: TutorialFrame
  showSkipNotice?: boolean
}

const DESIGN = BUBBLE_STAR_UI_DESIGN
const COLORS = DESIGN.colors
const MOBILE_BREAKPOINT = 760

const centerX = (rect: Rect): number => rect.x + rect.width / 2
const centerY = (rect: Rect): number => rect.y + rect.height / 2

const text = (
  context: Canvas2D,
  value: string,
  x: number,
  y: number,
  size: number,
  color: string = COLORS.ink,
  weight = 700,
): void => {
  context.save()
  context.fillStyle = color
  context.font = `${weight} ${Math.max(10, size)}px ${DESIGN.fontFamily}`
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(value, x, y)
  context.restore()
}

const horizontalGradient = (
  context: Canvas2D,
  rect: Rect,
  start: string,
  end: string,
): string | object => {
  if (!context.createLinearGradient) return start
  const gradient = context.createLinearGradient(
    rect.x,
    rect.y,
    rect.x + rect.width,
    rect.y + rect.height,
  )
  gradient.addColorStop(0, start)
  gradient.addColorStop(1, end)
  return gradient
}

const drawDialog = (context: Canvas2D, rect: Rect): void => {
  fillRoundedPanel(context, { ...rect, y: rect.y + 12 }, DESIGN.radius.dialog, DESIGN.shadow.dialog)
  fillRoundedPanel(
    context,
    rect,
    DESIGN.radius.dialog,
    COLORS.paper,
    COLORS.warmYellow,
    DESIGN.border.dialog,
  )
}

const drawPrimaryButton = (context: Canvas2D, rect: Rect, label: string): void => {
  const radius = Math.min(18, rect.height / 2)
  drawRaisedButton(context, rect, radius, COLORS.primary, COLORS.primaryDark, 6)
  text(
    context,
    label,
    centerX(rect),
    centerY(rect),
    Math.min(20, rect.height * 0.38),
    COLORS.paper,
    900,
  )
}

const drawOption = (context: Canvas2D, rect: Rect, label: string, enabled: boolean): void => {
  fillRoundedPanel(context, rect, DESIGN.radius.option, COLORS.cream, COLORS.subtleBorder, 2)
  const checkboxSize = Math.min(26, Math.max(0, rect.height - 16))
  const checkbox = {
    x: rect.x + 14,
    y: centerY(rect) - checkboxSize / 2,
    width: checkboxSize,
    height: checkboxSize,
  }
  drawCheckbox(context, checkbox, enabled)
  context.save()
  context.fillStyle = COLORS.ink
  context.font = `800 ${Math.min(16, rect.height * 0.3)}px ${DESIGN.fontFamily}`
  context.textAlign = 'left'
  context.textBaseline = 'middle'
  context.fillText(label, checkbox.x + checkbox.width + 12, centerY(rect))
  context.restore()
}

export class MiniGameRenderer {
  constructor(private readonly bubblePainter: BubbleStarPainter = directBubbleStarPainter) {}

  render(context: Canvas2D, view: MiniGameView): void {
    const { viewport } = view.layout
    context.clearRect(viewport.x, viewport.y, viewport.width, viewport.height)
    drawPageBackground(context, viewport)

    if (view.screen === 'home') {
      this.drawHome(context, view)
    } else {
      this.drawPlaying(context, view)
    }

    if (view.gameOver) this.drawGameOver(context, view)
    if (view.resume) this.drawResume(context, view)
    if (view.settingsOpen || practicingPreview(view.tutorial?.step))
      this.drawSettings(context, view)
    if (view.fatalError) this.drawFatalError(context, view)
  }

  private drawHome(context: Canvas2D, view: MiniGameView): void {
    const { homeCard, homeSettingsButton, startButton } = view.layout
    const scale = Math.max(0, Math.min(1, homeCard.width / 320, homeCard.height / 390))

    fillRoundedPanel(
      context,
      { ...homeCard, y: homeCard.y + 18 * scale },
      DESIGN.radius.homeCard * scale,
      DESIGN.shadow.raised,
    )
    fillRoundedPanel(
      context,
      homeCard,
      DESIGN.radius.homeCard * scale,
      COLORS.paperTranslucent,
      COLORS.paper,
      DESIGN.border.homeCard * scale,
    )

    const eyebrow = {
      x: centerX(homeCard) - 66 * scale,
      y: homeCard.y + 23 * scale,
      width: 132 * scale,
      height: 28 * scale,
    }
    fillRoundedPanel(context, eyebrow, eyebrow.height / 2, COLORS.primary)
    text(context, '星光碰碰乐', centerX(eyebrow), centerY(eyebrow), 13 * scale, COLORS.paper, 900)
    text(
      context,
      '气泡星星',
      centerX(homeCard),
      homeCard.y + 88 * scale,
      42 * scale,
      COLORS.ink,
      900,
    )
    text(
      context,
      '移动位置，点击投放，图案和大小相同即可合成',
      centerX(homeCard),
      homeCard.y + 142 * scale,
      13 * scale,
      COLORS.mutedInk,
      700,
    )
    text(
      context,
      '历史最高分',
      centerX(homeCard) - 26 * scale,
      homeCard.y + 188 * scale,
      14 * scale,
      COLORS.mutedInk,
      700,
    )
    text(
      context,
      String(view.highScore),
      centerX(homeCard) + 58 * scale,
      homeCard.y + 188 * scale,
      20 * scale,
      COLORS.primary,
      900,
    )

    drawRaisedButton(
      context,
      homeSettingsButton,
      Math.min(16, homeSettingsButton.height / 2),
      COLORS.cream,
      DESIGN.shadow.light,
      4,
      COLORS.subtleBorder,
    )
    const homeGearSize = Math.min(20, homeSettingsButton.height * 0.42)
    drawGearIcon(
      context,
      {
        x: centerX(homeSettingsButton) - 38,
        y: centerY(homeSettingsButton) - homeGearSize / 2,
        width: homeGearSize,
        height: homeGearSize,
      },
      COLORS.ink,
    )
    text(
      context,
      '设置',
      centerX(homeSettingsButton) + 12,
      centerY(homeSettingsButton),
      Math.min(15, homeSettingsButton.height * 0.3),
      COLORS.ink,
      800,
    )
    drawPrimaryButton(context, startButton, '开始游戏')
  }

  private drawPlaying(context: Canvas2D, view: MiniGameView): void {
    const { board, boardFrame, pipe, score, settingsButton, viewport } = view.layout
    const mobile = viewport.width <= MOBILE_BREAKPOINT
    const boardRadius = mobile ? DESIGN.radius.mobileGameCard : DESIGN.radius.gameCard
    const boardShadowOffset = mobile ? 7 : 12

    fillRoundedPanel(
      context,
      {
        ...boardFrame,
        y: boardFrame.y + boardShadowOffset,
      },
      boardRadius,
      DESIGN.shadow.raised,
    )
    fillRoundedPanel(context, boardFrame, boardRadius, COLORS.paper)

    if ((view.snapshot || view.tutorial) && board.width > 0 && board.height > 0) {
      const boardBorder = Math.max(0, board.x - boardFrame.x)
      const boardInnerRadius = Math.max(0, boardRadius - boardBorder)
      context.save()
      clipRoundedRect(context, board, boardInnerRadius)
      context.translate(board.x, board.y)
      context.scale(
        board.width / BUBBLE_STAR_DESIGN_WIDTH,
        board.height / BUBBLE_STAR_DESIGN_HEIGHT,
      )
      if (view.tutorial) {
        drawTutorialBoard(context, view.tutorial)
        const action = tutorialActionLabel(view.tutorial.step, view.tutorial.mode)
        if (action) drawPrimaryButton(context, TUTORIAL_FINISH, action)
      } else if (view.snapshot) drawBubbleStarBoard(context, view.snapshot, this.bubblePainter)
      if (view.showSkipNotice && !view.settingsOpen && !view.gameOver) {
        fillRoundedPanel(
          context,
          { x: 43, y: 194, width: 334, height: 52 },
          20,
          'rgba(48,44,81,0.93)',
        )
        text(context, SKIP_NOTICE, 210, 220, 18, '#ffffff')
      }
      context.restore()
    }

    text(
      context,
      view.tutorial ? '新手教学' : String(view.displayedScore),
      centerX(score),
      centerY(score),
      view.tutorial ? Math.min(19, score.width / 4.4) : Math.min(32, score.height * 0.62),
      COLORS.primary,
      900,
    )

    if (!practicingPreview(view.tutorial?.step)) this.drawPipePreview(context, view)

    if (view.tutorial) {
      const { step, snapshot } = view.tutorial
      const slot = view.layout.mergeItemButton
      if (step === 'swap') {
        fillRoundedPanel(
          context,
          { x: pipe.x - 3, y: pipe.y - 8, width: pipe.width + 6, height: pipe.height + 11 },
          8,
          'transparent',
          '#ffae28',
          4,
        )
      }
      if (step === 'item' || step === 'settings') {
        const target = step === 'item' ? slot : settingsButton
        fillRoundedPanel(
          context,
          target,
          step === 'item' ? slot.width / 2 : DESIGN.radius.hudSettings,
          '#fff4bc',
          '#ffae28',
          4,
        )
        drawTutorialArrow(context, target, snapshot.now)
      }
      if (step === 'settings' || practicingPreview(step))
        this.drawSettingsButton(context, settingsButton)
      this.drawItems(context, view)
      if (snapshot.rewardFlights?.length)
        drawItemRewardFlights(
          context,
          snapshot.rewardFlights,
          snapshot.animationNow ?? snapshot.now,
          board,
          {
            x: centerX(slot),
            y: centerY(slot),
          },
        )
      if (step !== 'done' && !practicingPreview(step)) {
        const skip = tutorialSkipRect(view.layout)
        drawRaisedButton(context, skip, 18, COLORS.paper, DESIGN.shadow.raised, 3)
        text(context, '跳过教学', centerX(skip), centerY(skip), 16)
      }
      return
    }

    this.drawSettingsButton(context, settingsButton)
    this.drawItems(context, view)
    if (view.snapshot?.rewardFlights?.length) {
      const slot = view.layout.mergeItemButton
      drawItemRewardFlights(
        context,
        view.snapshot.rewardFlights,
        view.snapshot.animationNow ?? view.snapshot.now,
        board,
        {
          x: centerX(slot),
          y: centerY(slot),
        },
      )
    }
  }

  private drawSettingsButton(context: Canvas2D, settingsButton: Rect): void {
    const visualSize = Math.min(
      DESIGN.control.hudSettingsVisualSize,
      settingsButton.width,
      settingsButton.height,
    )
    const visualRect = {
      x: settingsButton.x + (settingsButton.width - visualSize) / 2,
      y: settingsButton.y + (settingsButton.height - visualSize) / 2,
      width: visualSize,
      height: visualSize,
    }
    drawRaisedButton(
      context,
      visualRect,
      DESIGN.radius.hudSettings,
      horizontalGradient(context, visualRect, COLORS.settingsStops[0], COLORS.settingsStops[1]),
      COLORS.settingsShadow,
      4,
      COLORS.whiteBorder,
    )
    const gearInset = visualSize * 0.22
    drawGearIcon(
      context,
      {
        x: visualRect.x + gearInset,
        y: visualRect.y + gearInset,
        width: visualSize - gearInset * 2,
        height: visualSize - gearInset * 2,
      },
      COLORS.ink,
    )
  }

  private drawItems(context: Canvas2D, view: MiniGameView): void {
    const items = (view.tutorial?.snapshot ?? view.snapshot)?.items
    const count = items?.mergeCount ?? 0
    const available = count > 0 && !items?.mergeInFlight
    const { mergeItemButton } = view.layout
    const size = Math.min(
      DESIGN.control.hudSettingsVisualSize,
      mergeItemButton.width,
      mergeItemButton.height,
    )
    const rect = {
      x: centerX(mergeItemButton) - size / 2,
      y: centerY(mergeItemButton) - size / 2,
      width: size,
      height: size,
    }
    context.save()
    if (!available) context.globalAlpha = 0.55
    const face = available ? (items?.mergeActive ? '#65d6a4' : '#def5ee') : '#cbd0d3'
    drawRaisedButton(
      context,
      rect,
      size / 2,
      face,
      available ? '#82b6aa' : '#8b9298',
      2,
      items?.mergeActive ? COLORS.primary : COLORS.whiteBorder,
    )
    drawMergeItemIcon(context, rect.x + (size - 28) / 2, rect.y + (size - 28) / 2, 28)
    context.restore()
    const { fraction } = magnetProgress(view.tutorial?.score ?? view.score)
    const start = -Math.PI / 12
    const radius = Math.min(mergeItemButton.width, mergeItemButton.height) / 2 - 1.5
    context.save()
    context.lineWidth = 3
    for (const [part, color] of [
      [1, 'rgba(255,255,255,0.6)'],
      [fraction, COLORS.primary],
    ] as const) {
      if (!part || radius <= 0) continue
      context.strokeStyle = color
      context.beginPath()
      context.arc(
        centerX(mergeItemButton),
        centerY(mergeItemButton),
        radius,
        start,
        start + 2 * Math.PI * part,
      )
      context.stroke()
    }
    context.restore()
    const badge = {
      x: centerX(mergeItemButton) + 8,
      y: mergeItemButton.y - 4,
      width: Math.max(20, String(count).length * 8 + 8),
      height: 20,
    }
    fillRoundedPanel(context, badge, 10, available ? COLORS.primary : '#626b75')
    text(context, String(count), centerX(badge), centerY(badge), 12, '#fff')
  }

  private drawPipePreview(context: Canvas2D, view: MiniGameView): void {
    const { pipe } = view.layout
    const showNext = view.tutorial ? view.tutorial.step !== 'previewOff' : view.settings.showNext
    if (showNext && pipe.width > 0 && pipe.height > 0) this.drawNextStar(context, view)
    drawPipe(context, pipe)
  }

  private drawNextStar(context: Canvas2D, view: MiniGameView): void {
    const { pipe } = view.layout
    const nextStar = view.tutorial?.snapshot.nextStar ?? view.nextStar
    const startedAt = view.tutorial ? null : view.nextRevealStartedAt
    const bubble = getPipeBubble(pipe, nextStar.tier, startedAt, view.now)

    context.save()
    if (bubble.translateY) context.translate(0, bubble.translateY)
    this.bubblePainter.drawComplete(
      context,
      bubble.x,
      bubble.restingY,
      nextStar,
      0,
      1,
      bubble.scale,
    )
    context.restore()
  }

  private drawOverlay(context: Canvas2D, view: MiniGameView, color: string): void {
    const { viewport } = view.layout
    context.save()
    context.fillStyle = color
    context.fillRect(viewport.x, viewport.y, viewport.width, viewport.height)
    context.restore()
  }

  private drawResume(context: Canvas2D, view: MiniGameView): void {
    this.drawOverlay(context, view, COLORS.gameOverOverlay)
    const { dialog, gameOverScoreCard, gameOverHighScoreCard } = view.layout
    const { primary, secondary } = resumeButtons(view.layout)
    const confirm = view.resume === 'confirm-restart'
    const scale = Math.min(
      1,
      dialog.width / DESIGN.layout.maxDialogWidth,
      dialog.height / DESIGN.layout.gameOverDialogHeight,
    )
    drawDialog(context, dialog)
    text(
      context,
      confirm ? '确定重新开始？' : '发现未完成的对局',
      centerX(dialog),
      dialog.y + 49 * scale,
      25 * scale,
      COLORS.primary,
      900,
    )
    if (confirm) {
      text(
        context,
        '重新开始将清除本局进度。',
        centerX(dialog),
        centerY(gameOverScoreCard) - 14 * scale,
        17 * scale,
      )
      text(
        context,
        '最高纪录会保留。',
        centerX(dialog),
        centerY(gameOverScoreCard) + 14 * scale,
        17 * scale,
      )
    } else {
      this.drawScoreCard(context, gameOverScoreCard, '本局分数', view.score)
      this.drawScoreCard(
        context,
        gameOverHighScoreCard,
        '剩余磁铁',
        view.snapshot?.items.mergeCount ?? 0,
      )
    }
    drawPrimaryButton(context, primary, confirm ? '确认重开' : '继续游戏')
    drawRaisedButton(context, secondary, 18, COLORS.cream, COLORS.subtleBorder, 4)
    text(
      context,
      confirm ? '取消' : '重新开始',
      centerX(secondary),
      centerY(secondary),
      Math.min(20, secondary.height * 0.38),
      COLORS.ink,
      900,
    )
  }

  private drawGameOver(context: Canvas2D, view: MiniGameView): void {
    this.drawOverlay(context, view, COLORS.gameOverOverlay)
    const { dialog, gameOverHighScoreCard, gameOverScoreCard, restartButton } = view.layout
    const dialogScale = Math.max(
      0,
      Math.min(
        1,
        dialog.width / DESIGN.layout.maxDialogWidth,
        dialog.height / DESIGN.layout.gameOverDialogHeight,
      ),
    )
    drawDialog(context, dialog)
    text(
      context,
      '游戏结束',
      centerX(dialog),
      dialog.y + 54 * dialogScale,
      32 * dialogScale,
      COLORS.primary,
      900,
    )
    this.drawScoreCard(context, gameOverScoreCard, '本局分数', view.score)
    this.drawScoreCard(context, gameOverHighScoreCard, '最高纪录', view.highScore)
    drawPrimaryButton(context, restartButton, '再玩一次')
  }

  private drawScoreCard(context: Canvas2D, rect: Rect, label: string, value: number): void {
    const cardScale = Math.max(0, Math.min(1, rect.width / 135, rect.height / 64))
    fillRoundedPanel(context, rect, 15, COLORS.cream)
    text(
      context,
      label,
      centerX(rect),
      rect.y + rect.height * 0.34,
      12 * cardScale,
      COLORS.ink,
      800,
    )
    text(
      context,
      String(value),
      centerX(rect),
      rect.y + rect.height * 0.7,
      24 * cardScale,
      COLORS.primary,
      900,
    )
  }

  private drawSettings(context: Canvas2D, view: MiniGameView): void {
    this.drawOverlay(context, view, COLORS.modalOverlay)
    const practice = practicingPreview(view.tutorial?.step)
    if (practice) this.drawPipePreview(context, view)
    const { closeButton, previewToggle, settingsDialog, soundToggle } = view.layout
    const settingsScale = Math.max(
      0,
      Math.min(
        1,
        settingsDialog.width / 340,
        settingsDialog.height / DESIGN.layout.settingsDialogHeight,
      ),
    )
    drawDialog(context, settingsDialog)

    const headerY =
      settingsDialog.y +
      DESIGN.layout.settingsDialogPadding * settingsScale +
      (DESIGN.layout.settingsHeaderHeight * settingsScale) / 2
    const gearSize = 24 * settingsScale
    drawGearIcon(
      context,
      {
        x: settingsDialog.x + 22 * settingsScale,
        y: headerY - gearSize / 2,
        width: gearSize,
        height: gearSize,
      },
      COLORS.primary,
    )
    text(context, '设置', centerX(settingsDialog), headerY, 30 * settingsScale, COLORS.primary, 900)
    drawRaisedButton(
      context,
      closeButton,
      Math.min(12 * settingsScale, closeButton.height / 2),
      COLORS.cream,
      DESIGN.shadow.control,
      4 * settingsScale,
    )
    text(
      context,
      '×',
      centerX(closeButton),
      centerY(closeButton),
      25 * settingsScale,
      COLORS.ink,
      500,
    )
    const showNext = practice ? view.tutorial?.step === 'previewOn' : view.settings.showNext
    if (practice) {
      const x = centerX(soundToggle)
      const y = centerY(soundToggle)
      const [first, second] = previewPracticeHint(showNext)
      text(context, first, x, y - 20 * settingsScale, 16 * settingsScale, COLORS.ink, 800)
      text(context, second, x, y, 16 * settingsScale, COLORS.ink, 800)
      text(
        context,
        PREVIEW_PRACTICE_NOTE,
        x,
        y + 19 * settingsScale,
        13 * settingsScale,
        '#66627b',
        600,
      )
      fillRoundedPanel(context, previewToggle, DESIGN.radius.option, '#fff4bc', '#ffae28', 6)
    } else drawOption(context, soundToggle, '开启音效', view.settings.soundEnabled)
    drawOption(context, previewToggle, '展示下一个', showNext)
    drawPrimaryButton(context, view.layout.tutorialButton, practice ? '下一步' : '新手教学')
  }

  private drawFatalError(context: Canvas2D, view: MiniGameView): void {
    this.drawOverlay(context, view, COLORS.modalOverlay)
    const { dialog } = view.layout
    drawDialog(context, dialog)
    text(
      context,
      '无法启动游戏',
      centerX(dialog),
      dialog.y + dialog.height * 0.38,
      27,
      COLORS.primary,
      900,
    )
    text(
      context,
      view.fatalError ?? '',
      centerX(dialog),
      dialog.y + dialog.height * 0.58,
      16,
      COLORS.ink,
      700,
    )
  }
}
