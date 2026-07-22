import { useRef, useState } from 'react'
import { GameCanvas, type GameCanvasHandle } from './components/GameCanvas'
import { GameHUD } from './components/GameHUD'
import { GameOverDialog } from './components/GameOverDialog'
import { IntroScreen } from './components/IntroScreen'
import { LeaderboardScreen } from './components/LeaderboardScreen'
import { OrientationGate } from './components/OrientationGate'
import { ReturnHomeDialog } from './components/ReturnHomeDialog'
import { nextDifficulty, type DifficultyId } from './game/difficultyConfig'
import {
  readHighScores,
  recordHighScore,
  writeHighScores,
} from './game/scoreStorage'
import { readMuted, writeMuted } from './game/soundSettings'
import type { StarKind } from './game/starConfig'
import { usePhoneLandscape } from './hooks/usePhoneLandscape'
import {
  requestDeviceMotionPermission,
  useDeviceShake,
  type MotionPermissionStatus,
} from './hooks/useDeviceShake'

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
  const [returnHomeOpen, setReturnHomeOpen] = useState(false)
  const [starting, setStarting] = useState(false)
  const [motionStatus, setMotionStatus] = useState<MotionPermissionStatus>('idle')
  const gameCanvasRef = useRef<GameCanvasHandle>(null)
  const motionActive = screen === 'playing'
    && activeDifficulty === 'casual'
    && motionStatus === 'granted'
    && !phoneLandscape
    && !gameOver
    && !returnHomeOpen

  useDeviceShake({
    enabled: motionActive,
    onShake: command => gameCanvasRef.current?.shake(command.direction, command.strength),
    onUnavailable: () => setMotionStatus('unsupported'),
  })

  const handleScore = (delta: number) => {
    scoreRef.current += delta
    setScore((currentScore) => currentScore + delta)
  }

  const settleScore = () => {
    const next = recordHighScore(highScoresRef.current, activeDifficulty, scoreRef.current)
    if (next !== highScoresRef.current) {
      highScoresRef.current = next
      setHighScores(next)
      writeHighScores(next)
    }
  }

  const handleGameOver = () => {
    settleScore()
    setReturnHomeOpen(false)
    setGameOver(true)
  }

  const handleToggleMuted = () => {
    const nextMuted = !muted
    setMuted(nextMuted)
    writeMuted(nextMuted)
  }

  const handleStart = async () => {
    if (starting) return
    setStarting(true)
    const difficulty = selectedDifficulty
    const nextMotionStatus = difficulty === 'casual'
      ? await requestDeviceMotionPermission()
      : 'idle'
    scoreRef.current = 0
    setScore(0)
    setGameOver(false)
    setReturnHomeOpen(false)
    setActiveDifficulty(difficulty)
    setMotionStatus(nextMotionStatus)
    setScreen('playing')
    setStarting(false)
  }

  const handleRestart = () => {
    scoreRef.current = 0
    setScore(0)
    setGameOver(false)
    setRestartKey((key) => key + 1)
  }

  const handleConfirmHome = () => {
    settleScore()
    setReturnHomeOpen(false)
    setMotionStatus('idle')
    setScreen('home')
  }

  const handleGameOverHome = () => {
    setMotionStatus('idle')
    setScreen('home')
  }

  const modalOpen = gameOver || returnHomeOpen

  if (screen === 'home') {
    return (
      <main className="page-shell page-shell--intro">
        <div inert={phoneLandscape || undefined} aria-hidden={phoneLandscape || undefined}>
          <IntroScreen
            difficulty={selectedDifficulty}
            muted={muted}
            starting={starting}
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
        <div className="hud-region" inert={modalOpen} aria-hidden={modalOpen || undefined}>
          <GameHUD
            score={score}
            highScore={highScores[activeDifficulty]}
            nextStar={nextStar}
            difficulty={activeDifficulty}
            motionStatus={motionStatus}
            muted={muted}
            onToggleMuted={handleToggleMuted}
            onSwap={() => gameCanvasRef.current?.swapCurrentAndNext()}
            onRequestHome={() => setReturnHomeOpen(true)}
          />
        </div>
        <div className="game-slot">
          <div className="game-card">
            <div className="game-surface" inert={modalOpen} aria-hidden={modalOpen || undefined}>
              <GameCanvas
                ref={gameCanvasRef}
                difficulty={activeDifficulty}
                restartKey={restartKey}
                muted={muted}
                paused={phoneLandscape || returnHomeOpen}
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
                onHome={handleGameOverHome}
              />
            )}
            {returnHomeOpen && !gameOver && (
              <ReturnHomeDialog
                focusEnabled={!phoneLandscape}
                onCancel={() => setReturnHomeOpen(false)}
                onConfirm={handleConfirmHome}
              />
            )}
          </div>
        </div>
      </div>
      {phoneLandscape && <OrientationGate />}
    </main>
  )
}
