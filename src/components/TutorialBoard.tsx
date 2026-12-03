import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { MergeItemButton } from './GameHUD'
import { PipePreview } from './PipePreview'
import { drawItemRewardFlights } from '../ui/itemRewardFlight'
import { GameAudio } from '../game/audio'
import { useDeviceTilt } from '../hooks/useDeviceTilt'
import { markTutorialSeen } from '../game/visitStorage'
import { getBrowserStorage } from '../platform/keyValueStorage'
import {
  BUBBLE_STAR_DESIGN_WIDTH as WIDTH,
  BUBBLE_STAR_DESIGN_HEIGHT as HEIGHT,
} from '../game/BubbleStarEngine'
import {
  TutorialSession,
  canTilt,
  canUseMagnet,
  type TutorialMode,
  type TutorialFrame,
} from '../game/TutorialSession'
import {
  drawMagnetArrow,
  drawTutorialBoard,
  tutorialActionLabel,
  TUTORIAL_FINISH,
  tutorialHint,
} from '../ui/tutorialBoard'

interface TutorialBoardProps {
  mode: TutorialMode
  muted: boolean
  paused: boolean
  motionGranted: boolean
  ensureMotionPermission: () => Promise<void>
  hud: HTMLDivElement | null
  onFinish: (skipped: boolean) => void
}

export function TutorialBoard({
  mode,
  muted,
  paused,
  onFinish,
  hud,
  motionGranted,
  ensureMotionPermission,
}: TutorialBoardProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const session = useRef<TutorialSession | null>(null)
  const pointer = useRef<number | null>(null)
  const [frame, setFrame] = useState<TutorialFrame | null>(null)
  const step = frame?.step ?? 'aim'
  const magnet = useRef<HTMLButtonElement>(null)
  const flight = useRef<HTMLCanvasElement>(null)
  const [hidden, setHidden] = useState(document.hidden)
  const action = tutorialActionLabel(step, mode)
  useDeviceTilt({
    enabled: canTilt(step) && motionGranted && !paused && !hidden,
    onTilt: (angle, at) => session.current?.setGravityTilt(angle, at),
    onReset: () => session.current?.resetGravityTilt(),
  })

  useEffect(() => {
    const element = canvas.current!
    const ctx = element.getContext('2d')
    if (!ctx) return
    const ratio = Math.min(3, window.devicePixelRatio || 1)
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    element.width = Math.round(WIDTH * ratio)
    element.height = Math.round(HEIGHT * ratio)
    ctx.scale(element.width / WIDTH, element.height / HEIGHT)
    const audio = new GameAudio(muted)
    const practice = new TutorialSession(
      mode,
      performance.now(),
      (event) => {
        if (event.kind === 'drop') audio.playDrop()
        if (event.kind === 'merge') audio.playMerge(event.tier)
      },
      () => markTutorialSeen(getBrowserStorage()),
    )
    session.current = practice
    let id: number
    setFrame(practice.frame)
    let lastStep = practice.frame.step
    let drawingOverlay = false
    const animate = (now: number) => {
      practice.step(now)
      drawTutorialBoard(ctx, practice.frame, reducedMotion?.matches)
      if (lastStep !== practice.frame.step) {
        lastStep = practice.frame.step
        setFrame(practice.frame)
      }
      const snapshot = practice.frame.snapshot
      const layer = flight.current
      const flights = snapshot.rewardFlights
      const showArrow = practice.frame.step === 'item'
      if (layer && magnet.current && (showArrow || flights?.length)) {
        const slot = magnet.current.getBoundingClientRect()
        const bounds = layer.getBoundingClientRect()
        const overlay = layer.getContext('2d')
        if (overlay && bounds.width > 0 && bounds.height > 0) {
          const w = Math.round(bounds.width * ratio)
          const h = Math.round(bounds.height * ratio)
          if (layer.width !== w || layer.height !== h) {
            layer.width = w
            layer.height = h
          }
          overlay.setTransform(
            w / bounds.width,
            0,
            0,
            h / bounds.height,
            (-bounds.left * w) / bounds.width,
            (-bounds.top * h) / bounds.height,
          )
          overlay.clearRect(bounds.left, bounds.top, bounds.width, bounds.height)
          if (showArrow) drawMagnetArrow(overlay, slot, reducedMotion?.matches ? 0 : snapshot.now)
          if (flights?.length)
            drawItemRewardFlights(overlay, flights, snapshot.now, element.getBoundingClientRect(), {
              x: slot.left + slot.width / 2,
              y: slot.top + slot.height / 2,
            })
          drawingOverlay = true
        }
      } else if (layer && drawingOverlay) {
        layer.width = 0
        drawingOverlay = false
      }
      id = requestAnimationFrame(animate)
    }
    id = requestAnimationFrame(animate)
    return () => {
      cancelAnimationFrame(id)
      session.current = null
      practice.destroy()
      audio.destroy()
    }
  }, [mode, muted])

  useEffect(() => {
    const sync = () => {
      pointer.current = null
      setHidden(document.hidden)
      session.current?.setPaused(paused || document.hidden, performance.now())
    }
    sync()
    document.addEventListener('visibilitychange', sync)
    return () => document.removeEventListener('visibilitychange', sync)
  }, [paused])

  const xAt = (clientX: number) => {
    const bounds = canvas.current!.getBoundingClientRect()
    return ((clientX - bounds.left) * WIDTH) / bounds.width
  }
  const hint = tutorialHint(step)?.slice(1).join('。') ?? ''
  return (
    <div className="tutorial-board game-canvas">
      {hud &&
        frame &&
        createPortal(
          <div className={`game-hud tutorial-hud tutorial-hud--${step}`}>
            <span className="hud-score tutorial-heading">新手教学</span>
            <div inert={step !== 'swap'}>
              <PipePreview
                nextStar={frame.snapshot.nextStar}
                showNext
                revealId={0}
                onSwap={() => session.current?.swap(performance.now())}
              />
            </div>
            <div className="game-utility-bar tutorial-actions">
              <div inert={!canUseMagnet(step)}>
                <MergeItemButton
                  items={frame.snapshot.items}
                  mergeItemButtonRef={magnet}
                  onToggleMergeItem={() => session.current?.toggleMagnet(performance.now())}
                />
              </div>
            </div>
            <canvas
              ref={flight}
              className="item-reward-overlay"
              width={0}
              height={0}
              aria-hidden="true"
            />
          </div>,
          hud,
        )}

      <canvas
        ref={canvas}
        aria-label="新手教学棋盘"
        aria-describedby="tutorial-hint"
        tabIndex={0}
        onPointerDown={(event) => {
          if (paused || pointer.current !== null || event.button !== 0) return
          pointer.current = event.pointerId
          event.currentTarget.setPointerCapture?.(event.pointerId)
          session.current?.move(xAt(event.clientX))
        }}
        onPointerMove={(event) => {
          if (event.pointerId === pointer.current) session.current?.move(xAt(event.clientX))
        }}
        onPointerUp={(event) => {
          if (event.pointerId !== pointer.current) return
          pointer.current = null
          const rect = event.currentTarget.getBoundingClientRect()
          session.current?.boardTap(
            xAt(event.clientX),
            ((event.clientY - rect.top) * HEIGHT) / rect.height,
            performance.now(),
          )
        }}
        onPointerCancel={(event) => {
          if (pointer.current === event.pointerId) pointer.current = null
        }}
        onLostPointerCapture={(event) => {
          if (pointer.current === event.pointerId) pointer.current = null
        }}
        onKeyDown={(event) => {
          const practice = session.current
          if (!practice || paused) return
          if (step === 'select' || step === 'pair') {
            const targets = practice.frame.snapshot.stars
            const selected = practice.frame.snapshot.items.selectedStarId
            const choice =
              event.key === 'ArrowLeft'
                ? targets[0]
                : event.key === 'ArrowRight'
                  ? targets[1]
                  : targets.find((t) => t.id !== selected)
            if (!choice || !['ArrowLeft', 'ArrowRight', 'Enter', ' '].includes(event.key)) return
            event.preventDefault()
            practice.boardTap(choice.x, choice.y, performance.now())
            return
          }
          const x = practice.frame.snapshot.previewX
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight')
            practice.move(x + (event.key === 'ArrowLeft' ? -12 : 12))
          else if (event.key === 'Enter' || event.key === ' ')
            practice.boardTap(x, 0, performance.now())
          else return
          event.preventDefault()
        }}
      />
      <span className="tutorial-hint" id="tutorial-hint" role="status">
        {hint}
      </span>
      {action && (
        <button
          type="button"
          className="tutorial-finish"
          onClick={() => {
            if (step === 'reward') {
              void ensureMotionPermission()
              session.current?.practiceMagnet(performance.now())
            } else if (canTilt(step)) session.current?.finishTilt()
            else onFinish(false)
          }}
          style={{
            top: (TUTORIAL_FINISH.y / HEIGHT) * 100 + '%',
            left: (TUTORIAL_FINISH.x / WIDTH) * 100 + '%',
            width: (TUTORIAL_FINISH.width / WIDTH) * 100 + '%',
            height: (TUTORIAL_FINISH.height / HEIGHT) * 100 + '%',
          }}
        >
          {action}
        </button>
      )}
      {step !== 'done' && (
        <div className="game-utility-bar tutorial-actions">
          <button type="button" onClick={() => onFinish(true)}>
            跳过教学
          </button>
        </div>
      )}
    </div>
  )
}
