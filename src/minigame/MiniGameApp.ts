import type {
  BubbleStarEngineEvents,
  BubbleStarEnginePort,
  GameSoundEvent,
} from '../game/BubbleStarEngine'
import { DEFAULT_GAME_SETTINGS, readGameSettings, writeGameSettings } from '../game/gameSettings'
import { readHighScore, recordHighScore, writeHighScore } from '../game/scoreStorage'
import { readRun, writeRun, type SavedRun } from '../game/runStorage'
import type { StarKind } from '../game/starConfig'
import { canTilt, TutorialSession } from '../game/TutorialSession'
import {
  readHasStarted,
  writeHasStarted,
  readTutorialSeen,
  markTutorialSeen,
} from '../game/visitStorage'
import { SKIP_NOTICE_MS } from '../ui/tutorialBoard'
import { getPipeBubble } from '../ui/pipePreview'
import type { KeyValueStorage } from '../platform/keyValueStorage'
import { createBubbleStarUiView } from '../ui/bubbleStarUiView'
import { resolveMiniGameHit, type MiniGameHitAction, type MiniGameScreen } from './hitMap'
import { contains, toBoardPoint, type MiniGameLayout } from './layout'
import type { MiniGameView, MiniGameViewState } from './MiniGameRenderer'

const DEFAULT_NEXT_STAR: StarKind = { color: 'coral', tier: 1 }

export interface MiniGameTouch {
  identifier: number
  x: number
  y: number
}

export interface MiniGameAudioPort {
  play(event: GameSoundEvent): void
  setMuted(muted: boolean): void
  suspend(): void
  destroy(): void
}

export interface MiniGameAppDependencies {
  storage: KeyValueStorage
  engineFactory(events: BubbleStarEngineEvents): BubbleStarEnginePort
  now(): number
  requestFrame(callback: (now?: number) => void): number
  cancelFrame(id: number): void
  audio: MiniGameAudioPort
  render(view: MiniGameView): void
  setTiltEnabled(enabled: boolean): void
}

export class MiniGameApp {
  private view: MiniGameViewState
  private engine: BubbleStarEnginePort | null = null
  private tutorial: TutorialSession | null = null
  private resume: MiniGameView['resume']
  private skipNoticeUntil = 0
  private started = false
  private destroyed = false
  private hidden = false
  private frameId: number | null = null
  private enginePaused = false
  private tiltEnabled: boolean | null = null
  private engineGeneration = 0
  private activeTouchId: number | null = null
  private activeTouchAction: MiniGameHitAction = { kind: 'none' }

  constructor(
    layout: MiniGameLayout,
    private readonly dependencies: MiniGameAppDependencies,
  ) {
    this.view = {
      layout,
      screen: 'home',
      settingsOpen: false,
      gameOver: false,
      score: 0,
      highScore: 0,
      scoreDisplayMode: 'current',
      nextStar: { ...DEFAULT_NEXT_STAR },
      nextRevealId: 0,
      nextRevealStartedAt: null,
      now: dependencies.now(),
      settings: { ...DEFAULT_GAME_SETTINGS },
      snapshot: null,
      fatalError: null,
    }
  }

  start(): void {
    if (this.started || this.destroyed) return
    this.started = true
    this.view.settings = readGameSettings(this.dependencies.storage)
    this.view.highScore = readHighScore(this.dependencies.storage)
    this.view.screen = readHasStarted(this.dependencies.storage) ? 'playing' : 'home'
    this.dependencies.audio.setMuted(!this.view.settings.soundEnabled)

    const saved = readRun(this.dependencies.storage)
    if (saved) {
      this.view.screen = 'playing'
      this.view.score = saved.score
      this.resume = 'resume'
      this.createEngine(saved)
    } else if (this.view.screen === 'playing') {
      if (readTutorialSeen(this.dependencies.storage)) this.createEngine()
      else this.openTutorial()
    }
    this.syncTiltAvailability()
    this.publish()
    this.scheduleFrame()
  }

  destroy(): void {
    if (this.destroyed) return
    this.destroyed = true
    this.syncTiltAvailability()
    this.clearActiveTouch()
    if (this.frameId !== null) {
      this.dependencies.cancelFrame(this.frameId)
      this.frameId = null
    }
    this.destroyEngine()
    this.tutorial?.destroy()
    this.tutorial = null
    this.dependencies.audio.destroy()
  }

  resize(layout: MiniGameLayout): void {
    if (this.destroyed) return
    this.clearActiveTouch()
    this.view.layout = layout
    if (this.started) this.publish()
  }

  private hitTest(touch: MiniGameTouch): MiniGameHitAction {
    const tutorial = this.tutorial?.frame
    const showNext = tutorial ? tutorial.step !== 'previewOff' : this.view.settings.showNext
    const bubble = showNext
      ? getPipeBubble(
          this.view.layout.pipe,
          (tutorial?.snapshot.nextStar ?? this.view.nextStar).tier,
          tutorial ? null : this.view.nextRevealStartedAt,
          this.view.now,
        )
      : null
    return resolveMiniGameHit(
      this.view.layout,
      this.hitScreen(),
      touch,
      !this.tutorial && (this.view.snapshot?.items.mergeCount ?? 0) > 0,
      tutorial?.step,
      bubble,
    )
  }

  touchStart(touch: MiniGameTouch): void {
    if (!this.canAcceptTouch() || this.activeTouchId !== null) return
    this.activeTouchAction = this.hitTest(touch)
    if (
      this.view.snapshot?.items.mergeInFlight &&
      ['board', 'swap', 'merge-item'].includes(this.activeTouchAction.kind)
    ) {
      this.clearActiveTouch()
      return
    }
    this.activeTouchId = touch.identifier
    if (this.activeTouchAction.kind === 'board') this.movePreview(touch)
  }

  touchMove(touch: MiniGameTouch): void {
    if (!this.canAcceptTouch() || touch.identifier !== this.activeTouchId) return
    if (this.activeTouchAction.kind !== 'board') return
    this.movePreview(touch)
  }

  private movePreview(touch: MiniGameTouch) {
    const x = toBoardPoint(this.view.layout, touch).x
    if (this.tutorial) this.tutorial.move(x)
    else if (!this.view.snapshot?.items.mergeActive) this.engine?.movePreview(x)
  }

  touchEnd(touch: MiniGameTouch): void {
    if (!this.canAcceptTouch() || touch.identifier !== this.activeTouchId) return
    const action = this.activeTouchAction
    this.clearActiveTouch()

    if (action.kind === 'board') {
      const point = toBoardPoint(this.view.layout, touch)
      if (this.tutorial) {
        this.tutorial.boardTap(point.x, point.y, this.dependencies.now())
        this.publish()
      } else if (this.view.snapshot?.items.mergeActive) {
        if (contains(this.view.layout.board, touch)) {
          this.engine?.selectMergeStarAt(point.x, point.y, this.dependencies.now())
          this.publish()
        }
      } else {
        this.engine?.dropAt(point.x, this.dependencies.now())
      }
      return
    }

    const endAction = this.hitTest(touch)
    if (action.kind === 'none' || endAction.kind !== action.kind) return
    this.activate(action)
  }

  touchCancel(identifier: number): void {
    if (identifier === this.activeTouchId) this.clearActiveTouch()
  }

  setHidden(hidden: boolean): void {
    if (this.destroyed || this.hidden === hidden) return
    this.hidden = hidden
    this.clearActiveTouch()
    if (hidden) this.dependencies.audio.suspend()
    this.tutorial?.setPaused(hidden, this.dependencies.now())
    this.syncPause()
    this.syncTiltAvailability()
    if (this.started) this.publish()
  }

  getView(): MiniGameView {
    return this.createView()
  }

  setGravityTilt(angle: number, at: number) {
    if (!this.tiltEnabled) return false
    return (this.tutorial ?? this.engine)?.setGravityTilt(angle, at) ?? false
  }

  resetGravityTilt() {
    const active = this.tutorial ?? this.engine
    active?.resetGravityTilt()
  }

  private canAcceptTouch(): boolean {
    return this.started && !this.destroyed && !this.hidden && this.view.fatalError === null
  }

  private hitScreen(): MiniGameScreen {
    if (this.resume) return this.resume
    if (this.tutorial) return 'tutorial'
    if (this.view.settingsOpen) return 'settings'
    if (this.view.gameOver) return 'game-over'
    return this.view.screen
  }

  private clearActiveTouch(): void {
    this.activeTouchId = null
    this.activeTouchAction = { kind: 'none' }
  }

  private openTutorial(): void {
    this.skipNoticeUntil = 0
    this.tutorial = new TutorialSession(
      this.engine ? 'replay' : 'first',
      this.dependencies.now(),
      (event) => this.dependencies.audio.play(event),
      () => markTutorialSeen(this.dependencies.storage),
    )
    this.view.screen = 'playing'
    this.view.settingsOpen = false
    this.syncPause()
  }

  private activate(action: MiniGameHitAction): void {
    switch (action.kind) {
      case 'start':
        if (readTutorialSeen(this.dependencies.storage)) {
          this.view.screen = 'playing'
          writeHasStarted(this.dependencies.storage)
          this.createEngine()
        } else this.openTutorial()
        break
      case 'tutorial':
        this.openTutorial()
        break
      case 'practice-magnet':
        this.tutorial?.practiceMagnet(this.dependencies.now())
        break
      case 'finish-tilt':
        this.tutorial?.finishTilt()
        break
      case 'finish-settings':
        this.tutorial?.finishSettings()
        break
      case 'finish':
      case 'skip':
        if (action.kind === 'skip') {
          this.skipNoticeUntil = this.dependencies.now() + SKIP_NOTICE_MS
          markTutorialSeen(this.dependencies.storage)
          if (this.tiltEnabled) {
            this.tiltEnabled = false
            this.dependencies.setTiltEnabled(false)
          }
        }
        this.tutorial?.destroy()
        this.tutorial = null
        if (!this.engine) {
          this.createEngine()
        } else this.syncPause()
        break
      case 'swap':
        if (this.tutorial) this.tutorial.swap(this.dependencies.now())
        else if (this.view.settings.showNext) this.engine?.swapCurrentAndNext()
        break
      case 'merge-item':
        if (this.tutorial) this.tutorial.toggleMagnet(this.dependencies.now())
        else this.engine?.toggleMergeItem(this.dependencies.now())
        break
      case 'toggle-score':
        this.view.scoreDisplayMode = this.view.scoreDisplayMode === 'current' ? 'high' : 'current'
        break
      case 'open-settings':
        if (this.tutorial) {
          this.tutorial.openSettings()
          break
        }
        this.view.settingsOpen = true
        this.syncPause()
        break
      case 'close-settings':
        if (this.tutorial) {
          this.tutorial.closeSettings()
          break
        }
        this.view.settingsOpen = false
        this.syncPause()
        break
      case 'toggle-sound':
        this.updateSettings({
          ...this.view.settings,
          soundEnabled: !this.view.settings.soundEnabled,
        })
        break
      case 'toggle-preview':
        if (this.tutorial) {
          this.tutorial.togglePreview()
          break
        }
        const showNext = !this.view.settings.showNext
        if (showNext) this.view.nextRevealStartedAt = null
        this.updateSettings({
          ...this.view.settings,
          showNext,
        })
        break
      case 'resume':
        this.resume = undefined
        this.syncPause()
        break
      case 'confirm-restart':
        this.resume = 'confirm-restart'
        break
      case 'cancel-restart':
        this.resume = 'resume'
        break
      case 'restart':
        this.resume = undefined
        writeRun(this.dependencies.storage, null)
        this.view.score = 0
        this.view.scoreDisplayMode = 'current'
        this.view.gameOver = false
        this.view.settingsOpen = false
        this.createEngine()
        break
      case 'none':
      case 'board':
        break
    }
    this.syncTiltAvailability()
    this.publish()
  }

  private updateSettings(settings: MiniGameView['settings']): void {
    this.view.settings = settings
    writeGameSettings(settings, this.dependencies.storage)
    this.dependencies.audio.setMuted(!settings.soundEnabled)
    this.engine?.setPreviewEnabled(settings.showNext)
  }

  private createEngine(saved?: SavedRun): void {
    this.destroyEngine()
    const generation = ++this.engineGeneration
    const events: BubbleStarEngineEvents = {
      onSave: (run) => {
        if (this.isCurrentEngine(generation)) writeRun(this.dependencies.storage, run)
      },
      onScore: (delta) => {
        if (!this.isCurrentEngine(generation)) return
        const score = this.view.score + delta
        this.view.score = score
        const highScore = recordHighScore(this.view.highScore, score)
        if (highScore !== this.view.highScore) {
          this.view.highScore = highScore
          writeHighScore(highScore, this.dependencies.storage)
        }
      },
      onNextStar: (star, reason) => {
        if (!this.isCurrentEngine(generation)) return
        this.view.nextStar = { ...star }
        if (reason !== 'swapped') {
          this.view.nextRevealId += 1
          this.view.nextRevealStartedAt = this.dependencies.now()
        }
      },
      onGameOver: () => {
        if (!this.isCurrentEngine(generation)) return
        this.clearActiveTouch()
        this.view.settingsOpen = false
        this.view.gameOver = true
        this.syncPause()
        this.syncTiltAvailability()
      },
      onSound: (event) => {
        if (this.isCurrentEngine(generation)) this.dependencies.audio.play(event)
      },
    }

    try {
      const engine = this.dependencies.engineFactory(events)
      this.engine = engine
      this.enginePaused = false
      engine.setPreviewEnabled(this.view.settings.showNext)
      const now = this.dependencies.now()
      if (saved) {
        engine.start(now, saved)
        this.view.nextRevealStartedAt = null
      } else engine.start(now)
      this.syncPause(now)
      this.refreshSnapshot(now)
    } catch (error) {
      this.destroyEngine()
      this.view.fatalError = error instanceof Error ? error.message : '未知错误'
    }
    this.syncTiltAvailability()
  }

  private destroyEngine(): void {
    const engine = this.engine
    this.engine = null
    this.engineGeneration += 1
    this.enginePaused = false
    this.view.snapshot = null
    engine?.destroy()
  }

  private isCurrentEngine(generation: number): boolean {
    return this.engine !== null && generation === this.engineGeneration
  }

  private syncPause(now = this.dependencies.now()): void {
    const engine = this.engine
    if (!engine) return
    const paused =
      this.hidden ||
      this.view.settingsOpen ||
      this.view.gameOver ||
      !!this.tutorial ||
      !!this.resume
    if (paused === this.enginePaused) return
    this.enginePaused = paused
    engine.setPaused(paused, now)
  }

  private syncTiltAvailability(): void {
    const enabled =
      this.started &&
      !this.destroyed &&
      this.view.screen === 'playing' &&
      (this.tutorial ? canTilt(this.tutorial.frame.step) : this.engine !== null) &&
      !this.hidden &&
      !this.resume &&
      !this.view.settingsOpen &&
      !this.view.gameOver
    if (enabled === this.tiltEnabled) return
    this.tiltEnabled = enabled
    this.dependencies.setTiltEnabled(enabled)
  }

  private refreshSnapshot(now: number): void {
    if (this.engine && !this.tutorial) this.view.snapshot = this.engine.getSnapshot(now)
  }

  private publish(now = this.dependencies.now()): void {
    if (!this.started || this.destroyed) return
    this.view.now = now
    this.refreshSnapshot(now)
    this.dependencies.render(this.createView())
  }

  private createView(): MiniGameView {
    const { layout, ...input } = this.view
    return {
      ...createBubbleStarUiView(input),
      resume: this.resume,
      tutorial: this.tutorial?.frame,
      showSkipNotice: this.view.now < this.skipNoticeUntil,
      layout,
    }
  }

  private scheduleFrame(): void {
    if (this.destroyed || this.frameId !== null) return
    this.frameId = this.dependencies.requestFrame(this.handleFrame)
  }

  private readonly handleFrame = (): void => {
    this.frameId = null
    if (this.destroyed) return
    const now = this.dependencies.now()
    if (this.tutorial) {
      this.tutorial.step(now)
      this.syncTiltAvailability()
    } else this.engine?.step(now)
    this.publish(now)
    this.scheduleFrame()
  }
}
