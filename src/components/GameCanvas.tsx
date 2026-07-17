import { useEffect, useRef } from 'react'
import { BubbleStarGame } from '../game/BubbleStarGame'
import type { StarKind } from '../game/starConfig'

export interface GameCanvasProps {
  restartKey: number
  muted: boolean
  paused: boolean
  onScore: (delta: number) => void
  onNextStar: (star: StarKind) => void
  onGameOver: () => void
}

export function GameCanvas({
  restartKey,
  muted,
  paused,
  onScore,
  onNextStar,
  onGameOver,
}: GameCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const gameRef = useRef<BubbleStarGame | null>(null)
  const callbacksRef = useRef({ onScore, onNextStar, onGameOver })
  callbacksRef.current = { onScore, onNextStar, onGameOver }

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const game = new BubbleStarGame(canvas, {
      muted,
      onScore: (delta) => callbacksRef.current.onScore(delta),
      onNextStar: (star) => callbacksRef.current.onNextStar(star),
      onGameOver: () => callbacksRef.current.onGameOver(),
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

  return (
    <div className="game-canvas">
      <canvas
        ref={canvasRef}
        aria-label="气泡星星游戏区域"
        style={{ display: 'block', width: '100%', aspectRatio: '420 / 640', touchAction: 'none' }}
      />
    </div>
  )
}
