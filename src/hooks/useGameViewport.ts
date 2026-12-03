import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { drawPageBackground } from '../ui/bubbleStarCanvasPrimitives'
import { calculateBubbleStarUiLayout, type BubbleStarUiLayoutInput } from '../ui/bubbleStarUiLayout'
import { BUBBLE_STAR_UI_DESIGN as design } from '../ui/bubbleStarUiDesign'

const px = (n: number) => n + 'px'

// On full-screen phones extend the pipe through the cutout and keep the tap row below it.
export function gameViewportStyle(input: Omit<BubbleStarUiLayoutInput, 'topReserved'>) {
  const { safeInsets, width } = input
  const {
    safeContent,
    board,
    boardFrame,
    score,
    pipe,
    utilityBar,
    settingsDialog,
    closeButton,
    soundToggle,
    previewToggle,
    dialog,
    gameOverScoreCard,
    restartButton,
  } = calculateBubbleStarUiLayout({
    ...input,
    topReserved: safeInsets.top ? safeInsets.top + design.control.minimumHitSize : 0,
  })
  const scale = pipe.width / design.layout.pipeWidth
  const settingsScale = settingsDialog.width / design.layout.maxDialogWidth
  return {
    '--safe-left': px(safeContent.x),
    '--safe-right': px(width - safeContent.x - safeContent.width),
    '--safe-center': px(safeContent.y + safeContent.height / 2),
    '--score-y': px(score.y),
    '--score-w': px(score.width),
    '--score-h': px(score.height),
    '--pipe-bottom': px(pipe.y + pipe.height),
    '--pipe-scale': scale,
    '--tool-y': px(utilityBar.y),
    '--board-x': px(board.x),
    '--board-y': px(board.y),
    '--board-w': px(board.width),
    '--board-edge': px(board.x - boardFrame.x),
    '--settings-w': px(settingsDialog.width),
    '--settings-h': px(settingsDialog.height),
    '--settings-scale': settingsScale,
    '--settings-padding': px(soundToggle.x - settingsDialog.x),
    '--settings-header-top': px(closeButton.y - settingsDialog.y),
    '--settings-options-top': px(soundToggle.y - settingsDialog.y),
    '--settings-gap': px(previewToggle.y - soundToggle.y - soundToggle.height),
    '--settings-row': px(soundToggle.height),
    '--end-w': px(dialog.width),
    '--end-h': px(dialog.height),
    '--end-score-y': px(gameOverScoreCard.y - dialog.y),
    '--end-score-h': px(gameOverScoreCard.height),
    '--end-padding': px(restartButton.x - dialog.x),
    '--end-restart-y': px(restartButton.y - dialog.y),
    '--end-restart-h': px(restartButton.height),
    '--end-scale': dialog.width / design.layout.maxDialogWidth,
  }
}

export function useGameViewport() {
  const shell = useRef<HTMLElement>(null)
  const background = useRef<HTMLCanvasElement>(null)
  const [style, setStyle] = useState<CSSProperties>()
  useLayoutEffect(() => {
    const root = shell.current
    if (!root) return
    const resize = () => {
      const { width, height } = root.getBoundingClientRect()
      if (!width || !height) return
      // The static gradient needs only one sample per CSS pixel, even on high-DPI phones.
      const layer = background.current
      if (layer && (layer.width !== Math.round(width) || layer.height !== Math.round(height))) {
        layer.width = Math.round(width)
        layer.height = Math.round(height)
        const ctx = layer.getContext('2d')
        if (ctx) drawPageBackground(ctx, { x: 0, y: 0, width: layer.width, height: layer.height })
      }
      const styles = getComputedStyle(root)
      const inset = (side: string) => parseFloat(styles.getPropertyValue('--inset-' + side)) || 0
      const safeInsets = {
        left: inset('left'),
        right: inset('right'),
        top: inset('top'),
        bottom: inset('bottom'),
      }
      setStyle(gameViewportStyle({ width, height, safeInsets }) as CSSProperties)
    }
    resize()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize)
    observer?.observe(root)
    window.addEventListener('resize', resize)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', resize)
    }
  }, [])
  return { shell, style, background }
}
