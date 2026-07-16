import { useRef, useState } from 'react'
import { GameCanvas } from './components/GameCanvas'
import { GameHUD } from './components/GameHUD'
import { GameOverDialog } from './components/GameOverDialog'
import type { FruitLevel } from './game/fruitConfig'
import { readHighScore, writeHighScore } from './game/scoreStorage'

export function App() {
  const [score, setScore] = useState(0)
  const scoreRef = useRef(0)
  const [highScore, setHighScore] = useState(readHighScore)
  const [nextLevel, setNextLevel] = useState<FruitLevel>(0)
  const [gameOver, setGameOver] = useState(false)
  const [muted, setMuted] = useState(false)
  const [restartKey, setRestartKey] = useState(0)

  const handleScore = (delta: number) => {
    scoreRef.current += delta
    setScore((currentScore) => currentScore + delta)
  }

  const handleGameOver = () => {
    const nextHighScore = Math.max(scoreRef.current, highScore)
    if (nextHighScore > highScore) {
      writeHighScore(nextHighScore)
      setHighScore(nextHighScore)
    }
    setGameOver(true)
  }

  const handleRestart = () => {
    scoreRef.current = 0
    setScore(0)
    setGameOver(false)
    setRestartKey((key) => key + 1)
  }

  return (
    <main className="page-shell">
      <header className="hero" inert={gameOver} aria-hidden={gameOver || undefined}>
        <p className="hero__eyebrow">水果碰碰乐</p>
        <h1>合成大西瓜</h1>
        <p>移动位置，点击投放，相同水果碰撞即可合成</p>
      </header>

      <div className="app-shell">
        <div className="hud-region" inert={gameOver} aria-hidden={gameOver || undefined}>
          <GameHUD
            score={score}
            highScore={highScore}
            nextLevel={nextLevel}
            muted={muted}
            onToggleMuted={() => setMuted((isMuted) => !isMuted)}
          />
        </div>
        <div className="game-card">
          <div className="game-surface" inert={gameOver} aria-hidden={gameOver || undefined}>
            <GameCanvas
              restartKey={restartKey}
              muted={muted}
              onScore={handleScore}
              onNextFruit={setNextLevel}
              onGameOver={handleGameOver}
            />
          </div>
          {gameOver && (
            <GameOverDialog score={score} highScore={highScore} onRestart={handleRestart} />
          )}
        </div>
      </div>
    </main>
  )
}
