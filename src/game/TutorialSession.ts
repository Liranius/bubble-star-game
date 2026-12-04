import { BubbleStarEngine, type BubbleStarSnapshot, type GameSoundEvent } from './BubbleStarEngine'
import { FIRST_MAGNET_SCORE } from './gameItems'
import { getStarTier, type StarKind } from './starConfig'

const clover: StarKind = { color: 'mint', tier: 1 }
const redStar: StarKind = { color: 'coral', tier: 1 }
const target: StarKind = { color: 'mint', tier: 2 }
const tiltPositions = [120, 300]
const rollDistance = 20
const PRACTICE_START_SCORE = FIRST_MAGNET_SCORE - getStarTier(clover.tier).score
export type TutorialMode = 'first' | 'replay'
export type TutorialStep =
  | 'aim'
  | 'falling'
  | 'swap'
  | 'match'
  | 'retry'
  | 'reward'
  | 'item'
  | 'select'
  | 'pair'
  | 'combining'
  | 'tilt'
  | 'rolled'
  | 'settings'
  | 'previewOn'
  | 'previewOff'
  | 'done'

export interface TutorialFrame {
  snapshot: BubbleStarSnapshot
  step: TutorialStep
  tiltHelp?: 'ios' | 'android' | 'other'
  mode: TutorialMode
  score: number
}

export const canAim = (step: TutorialStep) => step === 'aim' || step === 'match' || step === 'retry'
export const canUseMagnet = (step: TutorialStep) =>
  step === 'item' || step === 'select' || step === 'pair'
export const canTilt = (step: TutorialStep) => step === 'tilt' || step === 'rolled'
export const practicingPreview = (step?: TutorialStep) =>
  step === 'previewOn' || step === 'previewOff'

function stepFor(
  { stars, currentStar, items }: BubbleStarSnapshot,
  previous: TutorialStep,
): TutorialStep {
  if (
    previous === 'done' ||
    previous === 'rolled' ||
    previous === 'settings' ||
    practicingPreview(previous)
  )
    return previous
  if (previous === 'tilt') {
    const moved = stars.some((star, i) => Math.abs(star.x - tiltPositions[i]) >= rollDistance)
    return moved || stars.length < tiltPositions.length ? 'rolled' : 'tilt'
  }
  if (canUseMagnet(previous) || previous === 'combining') {
    if (items.mergeInFlight || items.mergeCount === 0) return 'combining'
    if (!items.mergeActive) return 'item'
    return items.selectedStarId === null ? 'select' : 'pair'
  }
  if (!stars.length) return 'aim'
  if (items.mergeCount > 0) return 'reward'
  if (stars.some((star) => !star.landed)) return 'falling'
  if (currentStar.color !== clover.color) return 'swap'
  return stars.length > 1 ? 'retry' : 'match'
}

// Exercises use normal game physics and scoring in a separate, disposable world.
export class TutorialSession {
  private engine: BubbleStarEngine
  private score = PRACTICE_START_SCORE
  frame: TutorialFrame

  constructor(
    mode: TutorialMode,
    now: number,
    private readonly onSound: (event: GameSoundEvent) => void,
    private readonly onComplete: () => void,
  ) {
    this.engine = this.createBoard(now)
    this.frame = { mode, snapshot: this.engine.getSnapshot(now), step: 'aim', score: this.score }
  }

  private createBoard(now: number, positions: number[] = [], magnets = 0) {
    const engine = new BubbleStarEngine(
      {
        onNextStar() {},
        onScore: (delta) => {
          this.score += delta
        },
        onGameOver() {},
        onSound: this.onSound,
      },
      {
        current: clover,
        next: redStar,
        score: this.score,
        magnets,
        targets: positions.map((x) => ({ star: target, x })),
      },
    )
    engine.start(now)
    return engine
  }

  private refresh(now: number) {
    let snapshot = this.engine.getSnapshot(now)
    let step = stepFor(snapshot, this.frame.step)
    const impactAt = snapshot.stars[0]?.scaleStartedAt
    if (
      step === 'combining' &&
      !snapshot.items.mergeInFlight &&
      impactAt !== undefined &&
      snapshot.now - impactAt >= 1000
    ) {
      this.engine.destroy()
      this.engine = this.createBoard(now, tiltPositions)
      snapshot = this.engine.getSnapshot(now)
      step = 'tilt'
    }
    this.frame = {
      mode: this.frame.mode,
      snapshot,
      step,
      score: this.score,
    }
  }

  step(now: number) {
    this.engine.step(now)
    this.refresh(now)
  }

  move(x: number) {
    if (canAim(this.frame.step)) this.engine.movePreview(x)
  }

  boardTap(x: number, y: number, now: number) {
    const { step } = this.frame
    if (canAim(step)) this.engine.dropAt(x, now)
    else if (step === 'select' || step === 'pair') this.engine.selectMergeStarAt(x, y, now)
    else return
    this.refresh(now)
  }

  swap(now: number) {
    if (this.frame.step !== 'swap') return
    this.engine.swapCurrentAndNext()
    this.refresh(now)
  }

  practiceMagnet(now: number) {
    if (this.frame.step !== 'reward') return
    const magnets = this.frame.snapshot.items.mergeCount
    this.engine.destroy()
    this.engine = this.createBoard(now, [86, 334], magnets)
    this.frame = { ...this.frame, step: 'item', snapshot: this.engine.getSnapshot(now) }
  }

  toggleMagnet(now: number) {
    if (!canUseMagnet(this.frame.step)) return
    this.engine.toggleMergeItem(now)
    this.refresh(now)
  }

  setGravityTilt(angle: number, now: number) {
    return canTilt(this.frame.step) && this.engine.setGravityTilt(angle, now)
  }

  resetGravityTilt() {
    this.engine.resetGravityTilt()
  }

  finishTilt() {
    if (!canTilt(this.frame.step)) return
    this.resetGravityTilt()
    this.frame = { ...this.frame, step: 'settings' }
  }

  openSettings() {
    if (this.frame.step === 'settings') this.frame = { ...this.frame, step: 'previewOn' }
  }

  closeSettings() {
    if (practicingPreview(this.frame.step)) this.frame = { ...this.frame, step: 'settings' }
  }

  togglePreview() {
    if (!practicingPreview(this.frame.step)) return
    this.frame = {
      ...this.frame,
      step: this.frame.step === 'previewOn' ? 'previewOff' : 'previewOn',
    }
  }

  finishSettings() {
    if (!practicingPreview(this.frame.step)) return
    this.frame = { ...this.frame, step: 'done' }
    this.onComplete()
  }

  setPaused(paused: boolean, now: number) {
    this.engine.setPaused(paused, now)
  }

  destroy() {
    this.engine.destroy()
  }
}
