import { useRef, useState } from 'react'
import { GameCanvas } from './components/GameCanvas'
import { GameHUD } from './components/GameHUD'
import { GameOverDialog } from './components/GameOverDialog'
import { IntroScreen } from './components/IntroScreen'
import { LeaderboardScreen } from './components/LeaderboardScreen'
import { OrientationGate } from './components/OrientationGate'
import { nextDifficulty, type DifficultyId } from './game/difficultyConfig'
import {
  readHighScores,
  recordHighScore,
  writeHighScores,
} from './game/scoreStorage'
import { readMuted, writeMuted } from './game/soundSettings'
import type { StarKind } from './game/starConfig'
import { usePhoneLandscape } from './hooks/usePhoneLandscape'

type AppScreen = 'home' | 'leaderboard' | 'playing'

export function App() {
  const phoneLandscape = usePhoneLandscape()
  const [screen, setScreen] = useState<AppScreen>('home')
  const [selectedDifficulty, setSelectedDifficulty] = useState<DifficultyId>('standard')
  const [activeDifficulty, setActiveDifficulty] = useState<DifficultyId>('standard')
  const [score, setScore] = useState(0)
  const scoreRef = useRef(0)
  const [highScores, setHighScores] = useState(readHighScores)
  const highScoresRef = useRef(highScores)
  const [nextStar, setNextStar] = useState<StarKind>({ color: 'coral', tier: 1 })
  const [gameOver, setGameOver] = useState(false)
  const [muted, setMuted] = useState(readMuted)
  const [restartKey, setRestartKey] = useState(0)

  const handleScore = (delta: number) => {
    scoreRef.current += delta
    setScore((currentScore) => currentScore + delta)
  }

  const handleGameOver = () => {
    const nextHighScores = recordHighScore(
      highScoresRef.current,
      activeDifficulty,
      scoreRef.current,
    )
    if (nextHighScores !== highScoresRef.current) {
      highScoresRef.current = nextHighScores
      setHighScores(nextHighScores)
      writeHighScores(nextHighScores)
    }
    setGameOver(true)
  }

  const handleToggleMuted = () => {
    const nextMuted = !muted
    setMuted(nextMuted)
    writeMuted(nextMuted)
  }

  const handleStart = () => {
    setActiveDifficulty(selectedDifficulty)
    setScreen('playing')
  }

  const handleRestart = () => {
    scoreRef.current = 0
    setScore(0)
    setGameOver(false)
    setRestartKey((key) => key + 1)
  }

  if (screen === 'home') {
    return (
      <main className="page-shell page-shell--intro">
        <div inert={phoneLandscape || undefined} aria-hidden={phoneLandscape || undefined}>
          <IntroScreen
            difficulty={selectedDifficulty}
            muted={muted}
            starting={false}
            onCycleDifficulty={() => setSelectedDifficulty(nextDifficulty)}
            onToggleMuted={handleToggleMuted}
            onOpenLeaderboard={() => setScreen('leaderboard')}
            onStart={handleStart}
          />
        </div>
        {phoneLandscape && <OrientationGate />}
      </main>
    )
  }

  if (screen === 'leaderboard') {
    return (
      <main className="page-shell page-shell--intro">
        <div inert={phoneLandscape || undefined} aria-hidden={phoneLandscape || undefined}>
          <LeaderboardScreen highScores={highScores} onBack={() => setScreen('home')} />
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
            highScore={highScores[activeDifficulty]}
            nextStar={nextStar}
            muted={muted}
            onToggleMuted={handleToggleMuted}
          />
        </div>
        <div className="game-slot">
          <div className="game-card">
            <div className="game-surface" inert={gameOver} aria-hidden={gameOver || undefined}>
              <GameCanvas
                difficulty={activeDifficulty}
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
                highScore={highScores[activeDifficulty]}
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
