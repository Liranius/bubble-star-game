import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { GameCanvas, type GameCanvasHandle } from './components/GameCanvas'
import { GameHUD } from './components/GameHUD'
import { GameOverDialog } from './components/GameOverDialog'
import { ResumeDialog } from './components/ResumeDialog'
import { readRun, writeRun } from './game/runStorage'
import { OrientationGate } from './components/OrientationGate'
import { SettingsDialog } from './components/SettingsDialog'
import { ShareGame } from './components/ShareGame'
import { TutorialBoard } from './components/TutorialBoard'
import { SKIP_NOTICE, SKIP_NOTICE_MS } from './ui/tutorialBoard'
import type { TutorialMode } from './game/TutorialSession'
import { UpdateDialog } from './components/UpdateDialog'
import type { NextStarUpdateReason } from './game/BubbleStarGame'
import { readGameSettings, writeGameSettings, type GameSettings } from './game/gameSettings'
import { readHighScore, recordHighScore, writeHighScore } from './game/scoreStorage'
import type { StarKind } from './game/starConfig'
import { createGameItemsState } from './game/gameItems'
import { readTutorialSeen, markTutorialSeen } from './game/visitStorage'
import { usePhoneLandscape } from './hooks/usePhoneLandscape'
import { useGameViewport } from './hooks/useGameViewport'
import {
  requestDeviceMotionPermission,
  useDeviceTilt,
  type MotionPermissionStatus,
} from './hooks/useDeviceTilt'
import { useGameCardFallbackSize } from './hooks/useGameCardFallbackSize'
import { usePwaUpdate } from './hooks/usePwaUpdate'
import { getBrowserStorage } from './platform/keyValueStorage'
import { bubbleStarCssVariables } from './ui/bubbleStarCssVariables'
import { createBubbleStarUiView, type ScoreDisplayMode } from './ui/bubbleStarUiView'

export function App() {
  const { shell, style: viewportStyle, background } = useGameViewport()
  const backdrop = (
    <canvas className="page-background" aria-hidden="true" width={0} height={0} ref={background} />
  )
  const [hidden, setHidden] = useState(document.hidden)
  useEffect(() => {
    const sync = () => setHidden(document.hidden)
    document.addEventListener('visibilitychange', sync)
    return () => document.removeEventListener('visibilitychange', sync)
  }, [])
  const [settings, setSettings] = useState(() => readGameSettings(getBrowserStorage()))
  const [highScore, setHighScore] = useState(() => readHighScore(getBrowserStorage()))
  const highScoreRef = useRef(highScore)
  const [savedRun, setSavedRun] = useState(() => readRun(getBrowserStorage()))
  const [resumeOpen, setResumeOpen] = useState(!!savedRun)
  const [score, setScore] = useState(savedRun?.score ?? 0)
  const [items, setItems] = useState(createGameItemsState)
  const scoreRef = useRef(score)
  const [scoreDisplayMode, setScoreDisplayMode] = useState<ScoreDisplayMode>('current')
  const [nextStar, setNextStar] = useState<StarKind>({ color: 'coral', tier: 1 })
  const [nextRevealId, setNextRevealId] = useState(0)
  const [gameOver, setGameOver] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [shareTrigger, setShareTrigger] = useState<HTMLButtonElement | null>(null)
  const [tutorial, setTutorial] = useState<TutorialMode | null>(() =>
    savedRun || readTutorialSeen(getBrowserStorage()) ? null : 'first',
  )
  const [tutorialHud, setTutorialHud] = useState<HTMLDivElement | null>(null)
  const [skipNotice, setSkipNotice] = useState(false)
  useEffect(() => {
    if (!skipNotice) return
    const id = window.setTimeout(() => setSkipNotice(false), SKIP_NOTICE_MS)
    return () => window.clearTimeout(id)
  }, [skipNotice])
  const [restartKey, setRestartKey] = useState(0)
  const [motionStatus, setMotionStatus] = useState<MotionPermissionStatus>('idle')
  const motionStatusRef = useRef<MotionPermissionStatus>('idle')
  const motionRequestRef = useRef<Promise<void> | null>(null)
  const phoneLandscape = usePhoneLandscape()
  const { updateAvailable, updateStatus, applyUpdate, dismissUpdate } = usePwaUpdate()
  const [updateRequested, setUpdateRequested] = useState(false)
  const updateDialogOpen = updateAvailable && (gameOver || updateRequested) && !phoneLandscape
  const modalOpen = resumeOpen || gameOver || settingsOpen || !!shareTrigger || updateDialogOpen
  const gameCanvasRef = useRef<GameCanvasHandle>(null)
  const rewardCanvasRef = useRef<HTMLCanvasElement>(null)
  const mergeItemButtonRef = useRef<HTMLButtonElement>(null)
  const gameSlotRef = useRef<HTMLDivElement>(null)
  const gameCardRef = useRef<HTMLDivElement>(null)
  const motionActive =
    !hidden && !modalOpen && !tutorial && motionStatus === 'granted' && !phoneLandscape

  useGameCardFallbackSize({
    enabled: true,
    slotRef: gameSlotRef,
    cardRef: gameCardRef,
  })

  useDeviceTilt({
    enabled: motionActive,
    onTilt: (tiltRadians, at) => gameCanvasRef.current?.setGravityTilt(tiltRadians, at),
    onReset: () => gameCanvasRef.current?.resetGravityTilt(),
    onUnavailable: () => {
      motionStatusRef.current = 'unsupported'
      setMotionStatus('unsupported')
    },
  })

  const ensureMotionPermission = (): Promise<void> => {
    if (motionStatusRef.current !== 'idle') return Promise.resolve()
    if (motionRequestRef.current) return motionRequestRef.current

    let permission: Promise<MotionPermissionStatus>
    try {
      permission = requestDeviceMotionPermission()
    } catch {
      permission = Promise.resolve('unsupported')
    }
    const request = permission
      .catch(() => 'unsupported' as const)
      .then((status) => {
        motionStatusRef.current = status
        setMotionStatus(status)
      })
      .finally(() => {
        motionRequestRef.current = null
      })
    motionRequestRef.current = request
    return request
  }

  const handleScore = (delta: number) => {
    const nextScore = scoreRef.current + delta
    scoreRef.current = nextScore
    setScore(nextScore)
    const nextHighScore = recordHighScore(highScoreRef.current, nextScore)
    if (nextHighScore !== highScoreRef.current) {
      highScoreRef.current = nextHighScore
      setHighScore(nextHighScore)
      writeHighScore(nextHighScore, getBrowserStorage())
    }
  }

  const handleGameOver = () => {
    setSettingsOpen(false)
    setGameOver(true)
  }

  const handleNextStar = (star: StarKind, reason: NextStarUpdateReason) => {
    setNextStar(star)
    if (reason !== 'swapped') {
      setNextRevealId((id) => id + 1)
    }
  }

  const handleRestart = () => {
    writeRun(getBrowserStorage(), null)
    setSavedRun(null)
    setResumeOpen(false)
    scoreRef.current = 0
    setScore(0)
    setItems(createGameItemsState())
    setScoreDisplayMode('current')
    setGameOver(false)
    setSettingsOpen(false)
    setRestartKey((key) => key + 1)
  }

  const finishTutorial = (skipped: boolean) => {
    if (skipped) markTutorialSeen(getBrowserStorage())
    setSkipNotice(skipped)
    setTutorial(null)
  }

  const handleSettingsChange = (nextSettings: GameSettings) => {
    setSettings(nextSettings)
    writeGameSettings(nextSettings, getBrowserStorage())
  }

  const uiView = createBubbleStarUiView({
    screen: 'playing',
    settingsOpen,
    gameOver,
    score,
    highScore,
    scoreDisplayMode,
    nextStar,
    nextRevealId,
    nextRevealStartedAt: null,
    now: 0,
    settings,
    snapshot: null,
    fatalError: null,
  })
  const uiStyle = { ...bubbleStarCssVariables, ...viewportStyle } as CSSProperties

  return (
    <main
      ref={shell}
      data-layout={viewportStyle && 'shared'}
      className="page-shell page-shell--playing"
      style={uiStyle}
    >
      {backdrop}
      <div
        className="app-shell"
        inert={phoneLandscape || undefined}
        aria-hidden={phoneLandscape || undefined}
      >
        <div
          className="hud-region"
          ref={setTutorialHud}
          inert={modalOpen}
          aria-hidden={modalOpen || undefined}
        >
          {!tutorial && (
            <GameHUD
              score={score}
              displayedScore={uiView.displayedScore}
              scoreMode={uiView.scoreDisplayMode}
              nextStar={uiView.nextStar}
              nextRevealId={uiView.nextRevealId}
              showNext={uiView.settings.showNext}
              onToggleScore={() =>
                setScoreDisplayMode((mode) => (mode === 'current' ? 'high' : 'current'))
              }
              onSwap={() => gameCanvasRef.current?.swapCurrentAndNext()}
              onOpenUpdate={updateAvailable ? () => setUpdateRequested(true) : undefined}
              onOpenShare={setShareTrigger}
              onOpenSettings={() => setSettingsOpen(true)}
              items={items}
              mergeItemButtonRef={mergeItemButtonRef}
              onToggleMergeItem={() => gameCanvasRef.current?.toggleMergeItem()}
            />
          )}
        </div>
        <div ref={gameSlotRef} className="game-slot">
          <div ref={gameCardRef} className="game-card">
            {tutorial !== 'first' && (
              <div
                className="game-surface"
                inert={modalOpen || !!tutorial}
                aria-hidden={modalOpen || !!tutorial || undefined}
              >
                <GameCanvas
                  savedRun={savedRun ?? undefined}
                  ref={gameCanvasRef}
                  restartKey={restartKey}
                  muted={hidden || !uiView.settings.soundEnabled}
                  previewEnabled={uiView.settings.showNext}
                  paused={hidden || phoneLandscape || modalOpen || !!tutorial}
                  beforeFirstDrop={ensureMotionPermission}
                  onScore={handleScore}
                  onNextStar={handleNextStar}
                  onGameOver={handleGameOver}
                  onItemsChange={setItems}
                  getRewardOverlay={() => ({
                    canvas: rewardCanvasRef.current,
                    target: mergeItemButtonRef.current,
                  })}
                />
              </div>
            )}
            {tutorial && (
              <TutorialBoard
                mode={tutorial}
                hud={tutorialHud}
                muted={!settings.soundEnabled}
                motionGranted={motionStatus === 'granted'}
                ensureMotionPermission={ensureMotionPermission}
                paused={phoneLandscape}
                onFinish={finishTutorial}
              />
            )}
            {skipNotice && !tutorial && !modalOpen && (
              <div className="tutorial-notice" role="status">
                {SKIP_NOTICE}
              </div>
            )}
          </div>
        </div>
      </div>
      {resumeOpen && savedRun && !phoneLandscape && (
        <ResumeDialog
          score={savedRun.score}
          magnets={savedRun.magnets}
          onResume={() => void ensureMotionPermission().then(() => setResumeOpen(false))}
          onRestart={handleRestart}
        />
      )}
      {gameOver && !updateDialogOpen && (
        <GameOverDialog
          score={uiView.score}
          highScore={uiView.highScore}
          focusEnabled={!phoneLandscape}
          onRestart={handleRestart}
        />
      )}
      <canvas
        ref={rewardCanvasRef}
        className="item-reward-overlay"
        width={0}
        height={0}
        aria-hidden="true"
        hidden={modalOpen || phoneLandscape || !!tutorial}
      />
      {shareTrigger && !phoneLandscape && (
        <ShareGame opener={shareTrigger} onClose={() => setShareTrigger(null)} />
      )}
      {settingsOpen && !gameOver && (
        <SettingsDialog
          settings={uiView.settings}
          focusEnabled={!phoneLandscape}
          onChange={handleSettingsChange}
          onTutorial={() => {
            setSettingsOpen(false)
            setSkipNotice(false)
            setTutorial('replay')
          }}
          onClose={() => setSettingsOpen(false)}
        />
      )}
      {updateDialogOpen && (
        <UpdateDialog
          focusEnabled={!phoneLandscape}
          onUpdate={() => {
            gameCanvasRef.current?.saveProgress()
            void applyUpdate()
          }}
          inGame={!gameOver}
          status={updateStatus}
          onDismiss={() => {
            setUpdateRequested(false)
            if (gameOver) dismissUpdate()
          }}
        />
      )}
      {phoneLandscape && <OrientationGate />}
    </main>
  )
}
