import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import {
  BubbleStarGame,
  type NextStarUpdateReason,
  type BubbleStarGameOptions,
} from '../game/BubbleStarGame'
import type { StarKind } from '../game/starConfig'
import type { GameItemsState } from '../game/gameItems'

export interface GameCanvasHandle {
  saveProgress(): void
  swapCurrentAndNext(): boolean
  toggleMergeItem(): boolean
  setGravityTilt(tiltRadians: number, realNow?: number): boolean
  resetGravityTilt(): void
}

export interface GameCanvasProps {
  savedRun?: BubbleStarGameOptions['savedRun']
  restartKey: number
  muted: boolean
  previewEnabled: boolean
  paused: boolean
  beforeFirstDrop?: () => Promise<void>
  onScore: (delta: number) => void
  onNextStar: (star: StarKind, reason: NextStarUpdateReason) => void
  onGameOver: () => void
  onItemsChange?: (items: GameItemsState) => void
  getRewardOverlay?: BubbleStarGameOptions['getRewardOverlay']
}

export const GameCanvas = forwardRef<GameCanvasHandle, GameCanvasProps>(function GameCanvas(
  {
    restartKey,
    savedRun,
    muted,
    previewEnabled,
    paused,
    beforeFirstDrop,
    onScore,
    onNextStar,
    onGameOver,
    onItemsChange,
    getRewardOverlay,
  },
  ref,
) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const gameRef = useRef<BubbleStarGame | null>(null)
  const callbacksRef = useRef({
    onScore,
    onNextStar,
    onGameOver,
    beforeFirstDrop,
    onItemsChange,
    getRewardOverlay,
  })
  callbacksRef.current = {
    onScore,
    onNextStar,
    onGameOver,
    beforeFirstDrop,
    onItemsChange,
    getRewardOverlay,
  }

  useImperativeHandle(
    ref,
    () => ({
      saveProgress: () => gameRef.current?.saveProgress(),
      swapCurrentAndNext: () => gameRef.current?.swapCurrentAndNext() ?? false,
      toggleMergeItem: () => gameRef.current?.toggleMergeItem() ?? false,
      setGravityTilt: (tiltRadians, realNow) =>
        gameRef.current?.setGravityTilt(tiltRadians, realNow) ?? false,
      resetGravityTilt: () => gameRef.current?.resetGravityTilt(),
    }),
    [],
  )

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const game = new BubbleStarGame(canvas, {
      savedRun,
      muted,
      previewEnabled,
      onScore: (delta) => callbacksRef.current.onScore(delta),
      onNextStar: (star, reason) => callbacksRef.current.onNextStar(star, reason),
      onGameOver: () => callbacksRef.current.onGameOver(),
      getRewardOverlay: () => callbacksRef.current.getRewardOverlay?.(),
      onItemsChange: (items) => callbacksRef.current.onItemsChange?.(items),
      beforeFirstDrop: async () => {
        await callbacksRef.current.beforeFirstDrop?.()
      },
    })
    gameRef.current = game
    game.start()
    game.setPaused(paused)

    return () => {
      gameRef.current = null
      game.destroy()
    }
    // A restart intentionally replaces the entire imperative game world.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restartKey, savedRun])

  useEffect(() => {
    gameRef.current?.setMuted(muted)
  }, [muted])

  useEffect(() => {
    gameRef.current?.setPaused(paused)
  }, [paused])

  useEffect(() => {
    gameRef.current?.setPreviewEnabled(previewEnabled)
  }, [previewEnabled])

  return (
    <div className="game-canvas">
      <canvas
        ref={canvasRef}
        aria-label="气泡星星游戏区域"
        style={{ display: 'block', width: '100%', aspectRatio: '420 / 640', touchAction: 'none' }}
      />
    </div>
  )
})
