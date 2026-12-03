import { describe, expect, it } from 'vitest'
import { resolveMiniGameHit } from './hitMap'
import type { MiniGameLayout, Point, Rect } from './layout'

const center = (rect: Rect): Point => ({
  x: rect.x + rect.width / 2,
  y: rect.y + rect.height / 2,
})

const fixtureLayout = (): MiniGameLayout => ({
  viewport: { x: 0, y: 0, width: 390, height: 844 },
  safeContent: { x: 8, y: 92, width: 374, height: 710 },
  hud: { x: 8, y: 92, width: 374, height: 80 },
  board: { x: 8, y: 180, width: 374, height: 570 },
  boardFrame: { x: 3, y: 175, width: 384, height: 575 },
  score: { x: 20, y: 100, width: 80, height: 44 },
  pipe: { x: 150, y: 92, width: 90, height: 80 },
  swapButton: { x: 150, y: 92, width: 90, height: 80 },
  utilityBar: { x: 8, y: 758, width: 374, height: 44 },
  settingsButton: { x: 338, y: 758, width: 44, height: 44 },
  mergeItemButton: { x: 8, y: 758, width: 44, height: 44 },
  homeCard: { x: 35, y: 210, width: 320, height: 390 },
  homeSettingsButton: { x: 75, y: 430, width: 240, height: 52 },
  startButton: { x: 95, y: 510, width: 200, height: 56 },
  dialog: { x: 35, y: 250, width: 320, height: 350 },
  settingsDialog: { x: 35, y: 300, width: 320, height: 286 },
  closeButton: { x: 315, y: 270, width: 44, height: 44 },
  soundToggle: { x: 75, y: 360, width: 240, height: 52 },
  previewToggle: { x: 75, y: 430, width: 240, height: 52 },
  tutorialButton: { x: 75, y: 492, width: 240, height: 52 },
  restartButton: { x: 95, y: 510, width: 200, height: 56 },
  gameOverScoreCard: { x: 75, y: 350, width: 115, height: 64 },
  gameOverHighScoreCard: { x: 200, y: 350, width: 115, height: 64 },
})

describe('resolveMiniGameHit', () => {
  it('only activates the item slot when stocked and the playing screen is interactive', () => {
    const layout = fixtureLayout()
    const point = center(layout.mergeItemButton)
    expect(resolveMiniGameHit(layout, 'playing', point, true)).toEqual({ kind: 'merge-item' })
    expect(resolveMiniGameHit(layout, 'playing', point, false)).toEqual({ kind: 'none' })
    for (const screen of ['home', 'settings', 'game-over'] as const) {
      expect(resolveMiniGameHit(layout, screen, point, true)).toEqual({ kind: 'none' })
    }
  })

  it('maps the bottom utility row and playing controls', () => {
    const layout = fixtureLayout()

    expect(
      layout.utilityBar.y - (layout.boardFrame.y + layout.boardFrame.height),
    ).toBeGreaterThanOrEqual(8)
    expect(
      resolveMiniGameHit(layout, 'playing', {
        x: layout.utilityBar.x + 20,
        y: layout.utilityBar.y + layout.utilityBar.height / 2,
      }),
    ).toEqual({ kind: 'none' })
    expect(resolveMiniGameHit(layout, 'playing', center(layout.settingsButton))).toEqual({
      kind: 'open-settings',
    })
    expect(resolveMiniGameHit(layout, 'playing', center(layout.swapButton))).toEqual({
      kind: 'swap',
    })
    expect(resolveMiniGameHit(layout, 'playing', center(layout.board))).toEqual({ kind: 'board' })
  })

  it('prioritizes settings over the board when playing regions overlap', () => {
    const layout = fixtureLayout()
    const overlappingLayout = {
      ...layout,
      board: { ...layout.settingsButton },
    }

    expect(
      resolveMiniGameHit(overlappingLayout, 'playing', center(overlappingLayout.settingsButton)),
    ).toEqual({ kind: 'open-settings' })
  })

  it('toggles score only while playing and before overlapping board routing', () => {
    const layout = fixtureLayout()

    expect(resolveMiniGameHit(layout, 'playing', center(layout.score))).toEqual({
      kind: 'toggle-score',
    })
    expect(resolveMiniGameHit(layout, 'home', center(layout.score))).toEqual({ kind: 'none' })
    expect(resolveMiniGameHit(layout, 'settings', center(layout.score))).toEqual({ kind: 'none' })
    expect(resolveMiniGameHit(layout, 'game-over', center(layout.score))).toEqual({ kind: 'none' })

    const overlappingLayout = { ...layout, board: { ...layout.score } }
    expect(resolveMiniGameHit(overlappingLayout, 'playing', center(layout.score))).toEqual({
      kind: 'toggle-score',
    })
  })

  it('resolves home settings only from the full-width home control', () => {
    const layout = fixtureLayout()

    expect(resolveMiniGameHit(layout, 'home', center(layout.startButton))).toEqual({
      kind: 'start',
    })
    expect(resolveMiniGameHit(layout, 'home', center(layout.homeSettingsButton))).toEqual({
      kind: 'open-settings',
    })
    expect(resolveMiniGameHit(layout, 'home', center(layout.settingsButton))).toEqual({
      kind: 'none',
    })
    expect(
      resolveMiniGameHit(layout, 'home', {
        x: layout.board.x + 10,
        y: layout.board.y + 10,
      }),
    ).toEqual({ kind: 'none' })
  })

  it('resolves playing settings only from the HUD control', () => {
    const layout = fixtureLayout()

    expect(resolveMiniGameHit(layout, 'playing', center(layout.settingsButton))).toEqual({
      kind: 'open-settings',
    })
    expect(resolveMiniGameHit(layout, 'playing', center(layout.homeSettingsButton))).toEqual({
      kind: 'board',
    })
  })

  it('only exposes modal controls while settings are open', () => {
    const layout = fixtureLayout()

    expect(resolveMiniGameHit(layout, 'settings', center(layout.closeButton))).toEqual({
      kind: 'close-settings',
    })
    expect(resolveMiniGameHit(layout, 'settings', center(layout.soundToggle))).toEqual({
      kind: 'toggle-sound',
    })
    expect(resolveMiniGameHit(layout, 'settings', center(layout.previewToggle))).toEqual({
      kind: 'toggle-preview',
    })
    expect(resolveMiniGameHit(layout, 'settings', center(layout.settingsButton))).toEqual({
      kind: 'none',
    })
  })

  it('only exposes restart on game over', () => {
    const layout = fixtureLayout()

    expect(resolveMiniGameHit(layout, 'game-over', center(layout.restartButton))).toEqual({
      kind: 'restart',
    })
    expect(resolveMiniGameHit(layout, 'game-over', center(layout.board))).toEqual({ kind: 'none' })
  })

  it('returns none outside active regions', () => {
    const layout = fixtureLayout()

    expect(resolveMiniGameHit(layout, 'playing', { x: -1, y: -1 })).toEqual({ kind: 'none' })
  })
})
