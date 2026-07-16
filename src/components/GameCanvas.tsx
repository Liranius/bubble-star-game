import { useEffect, useRef } from 'react'
import type { FruitLevel } from '../game/fruitConfig'
import { WatermelonGame } from '../game/WatermelonGame'

export interface GameCanvasProps {
  restartKey: number
  muted: boolean
  onScore: (delta: number) => void
  onNextFruit: (level: FruitLevel) => void
  onGameOver: () => void
}

export function GameCanvas({
  restartKey,
  muted,
  onScore,
  onNextFruit,
  onGameOver,
}: GameCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const gameRef = useRef<WatermelonGame | null>(null)
  const callbacksRef = useRef({ onScore, onNextFruit, onGameOver })
  callbacksRef.current = { onScore, onNextFruit, onGameOver }

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const game = new WatermelonGame(canvas, {
      muted,
      onScore: (delta) => callbacksRef.current.onScore(delta),
      onNextFruit: (level) => callbacksRef.current.onNextFruit(level),
      onGameOver: () => callbacksRef.current.onGameOver(),
    })
    gameRef.current = game
    game.start()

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

  return (
    <div className="game-canvas">
      <canvas
        ref={canvasRef}
        aria-label="合成大西瓜游戏区域"
        style={{ display: 'block', width: '100%', aspectRatio: '420 / 640', touchAction: 'none' }}
      />
    </div>
  )
}
