import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { MergeItemButton } from './GameHUD'
import { PipePreview } from './PipePreview'
import { drawItemRewardFlights } from '../ui/itemRewardFlight'
import { GameAudio } from '../game/audio'
import { markTutorialSeen } from '../game/visitStorage'
import { getBrowserStorage } from '../platform/keyValueStorage'
import {
  BUBBLE_STAR_DESIGN_WIDTH as WIDTH,
  BUBBLE_STAR_DESIGN_HEIGHT as HEIGHT,
} from '../game/BubbleStarEngine'
import {
  TutorialSession,
  canUseMagnet,
  type TutorialMode,
  type TutorialFrame,
} from '../game/TutorialSession'
import { drawTutorialBoard, finishLabel, TUTORIAL_FINISH, tutorialHint } from '../ui/tutorialBoard'

interface TutorialBoardProps {
  mode: TutorialMode
  muted: boolean
  paused: boolean
  hud: HTMLDivElement | null
  onFinish: (skipped: boolean) => void
}

export function TutorialBoard({ mode, muted, paused, onFinish, hud }: TutorialBoardProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const session = useRef<TutorialSession | null>(null)
  const pointer = useRef<number | null>(null)
  const [frame, setFrame] = useState<TutorialFrame | null>(null)
  const step = frame?.step ?? 'aim'
  const magnet = useRef<HTMLButtonElement>(null)
  const flight = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const element = canvas.current!
    const ctx = element.getContext('2d')
    if (!ctx) return
    const ratio = Math.min(3, window.devicePixelRatio || 1)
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
    let drawingFlight = false
    const animate = (now: number) => {
      practice.step(now)
      drawTutorialBoard(ctx, practice.frame)
      if (lastStep !== practice.frame.step) {
        lastStep = practice.frame.step
        setFrame(practice.frame)
      }
      const snapshot = practice.frame.snapshot
      const layer = flight.current
      const flights = snapshot.rewardFlights
      if (layer && magnet.current && flights?.length) {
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
          overlay.setTransform(ratio, 0, 0, ratio, 0, 0)
          overlay.clearRect(0, 0, bounds.width, bounds.height)
          drawItemRewardFlights(overlay, flights, snapshot.now, element.getBoundingClientRect(), {
            x: slot.left + slot.width / 2,
            y: slot.top + slot.height / 2,
          })
          drawingFlight = true
        }
      } else if (layer && drawingFlight) {
        layer.width = 0
        drawingFlight = false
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
      {(step === 'done' || step === 'reward') && (
        <button
          type="button"
          className="tutorial-finish"
          onClick={() =>
            step === 'reward' ? session.current?.practiceMagnet(performance.now()) : onFinish(false)
          }
          style={{
            top: (TUTORIAL_FINISH.y / HEIGHT) * 100 + '%',
            left: (TUTORIAL_FINISH.x / WIDTH) * 100 + '%',
            width: (TUTORIAL_FINISH.width / WIDTH) * 100 + '%',
            height: (TUTORIAL_FINISH.height / HEIGHT) * 100 + '%',
          }}
        >
          {step === 'reward' ? '试试磁铁' : finishLabel(mode)}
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
