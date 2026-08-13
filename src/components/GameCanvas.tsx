import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import {
  BubbleStarGame,
  type NextStarUpdateReason,
} from '../game/BubbleStarGame'
import type { StarKind } from '../game/starConfig'
import type { ShakeDirection } from '../hooks/useDeviceShake'

export interface GameCanvasHandle {
  swapCurrentAndNext(): boolean
  shake(direction: ShakeDirection, strength: number): boolean
  setGravityTilt(tiltRadians: number, realNow?: number): boolean
  resetGravityTilt(): void
}

export interface GameCanvasProps {
  restartKey: number
  muted: boolean
  previewEnabled: boolean
  paused: boolean
  beforeFirstDrop?: () => Promise<void>
  onScore: (delta: number) => void
  onNextStar: (star: StarKind, reason: NextStarUpdateReason) => void
  onGameOver: () => void
}

export const GameCanvas = forwardRef<GameCanvasHandle, GameCanvasProps>(function GameCanvas({
  restartKey,
  muted,
  previewEnabled,
  paused,
  beforeFirstDrop,
  onScore,
  onNextStar,
  onGameOver,
}, ref) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const gameRef = useRef<BubbleStarGame | null>(null)
  const callbacksRef = useRef({ onScore, onNextStar, onGameOver, beforeFirstDrop })
  callbacksRef.current = { onScore, onNextStar, onGameOver, beforeFirstDrop }

  useImperativeHandle(ref, () => ({
    swapCurrentAndNext: () => gameRef.current?.swapCurrentAndNext() ?? false,
    shake: (direction, strength) => gameRef.current?.shake(direction, strength) ?? false,
    setGravityTilt: (tiltRadians, realNow) =>
      gameRef.current?.setGravityTilt(tiltRadians, realNow) ?? false,
    resetGravityTilt: () => gameRef.current?.resetGravityTilt(),
  }), [])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const game = new BubbleStarGame(canvas, {
      muted,
      previewEnabled,
      onScore: (delta) => callbacksRef.current.onScore(delta),
      onNextStar: (star, reason) => callbacksRef.current.onNextStar(star, reason),
      onGameOver: () => callbacksRef.current.onGameOver(),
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
  }, [restartKey])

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
