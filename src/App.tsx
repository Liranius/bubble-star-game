import { useRef, useState } from 'react'
import { GameCanvas } from './components/GameCanvas'
import { GameHUD } from './components/GameHUD'
import { GameOverDialog } from './components/GameOverDialog'
import { IntroScreen } from './components/IntroScreen'
import { OrientationGate } from './components/OrientationGate'
import { readHighScore, writeHighScore } from './game/scoreStorage'
import type { StarKind } from './game/starConfig'
import { usePhoneLandscape } from './hooks/usePhoneLandscape'

type AppScreen = 'intro' | 'playing'

export function App() {
  const phoneLandscape = usePhoneLandscape()
  const [screen, setScreen] = useState<AppScreen>('intro')
  const [score, setScore] = useState(0)
  const scoreRef = useRef(0)
  const [highScore, setHighScore] = useState(readHighScore)
  const [nextStar, setNextStar] = useState<StarKind>({ color: 'coral', tier: 1 })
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

  if (screen === 'intro') {
    return (
      <main className="page-shell page-shell--intro">
        <div inert={phoneLandscape || undefined} aria-hidden={phoneLandscape || undefined}>
          <IntroScreen onStart={() => setScreen('playing')} />
        </div>
        {phoneLandscape && <OrientationGate />}
      </main>
    )
  }

  return (
    <main className="page-shell page-shell--playing">
      <div
        className="app-shell"
        inert={phoneLandscape || undefined}
        aria-hidden={phoneLandscape || undefined}
      >
        <div className="hud-region" inert={gameOver} aria-hidden={gameOver || undefined}>
          <GameHUD
            score={score}
            highScore={highScore}
            nextStar={nextStar}
            muted={muted}
            onToggleMuted={() => setMuted((isMuted) => !isMuted)}
          />
        </div>
        <div className="game-slot">
          <div className="game-card">
            <div className="game-surface" inert={gameOver} aria-hidden={gameOver || undefined}>
              <GameCanvas
                restartKey={restartKey}
                muted={muted}
                paused={phoneLandscape}
                onScore={handleScore}
                onNextStar={setNextStar}
                onGameOver={handleGameOver}
              />
            </div>
            {gameOver && (
              <GameOverDialog
                score={score}
                highScore={highScore}
                focusEnabled={!phoneLandscape}
                onRestart={handleRestart}
              />
            )}
          </div>
        </div>
      </div>
      {phoneLandscape && <OrientationGate />}
    </main>
  )
}
