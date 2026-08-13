import { cleanup, render } from '@testing-library/react'
import { createRef } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BubbleStarGameOptions } from '../game/BubbleStarGame'
import { GameCanvas, type GameCanvasHandle, type GameCanvasProps } from './GameCanvas'

const controller = vi.hoisted(() => ({
  destroy: vi.fn(),
  resetGravityTilt: vi.fn(),
  shake: vi.fn(() => true),
  setGravityTilt: vi.fn(() => true),
  setMuted: vi.fn(),
  setPaused: vi.fn(),
  setPreviewEnabled: vi.fn(),
  start: vi.fn(),
  swapCurrentAndNext: vi.fn(() => true),
}))

const constructor = vi.hoisted(() => vi.fn())

vi.mock('../game/BubbleStarGame', () => ({
  BubbleStarGame: class {
    constructor(canvas: HTMLCanvasElement, options: BubbleStarGameOptions) {
      constructor(canvas, options)
    }

    destroy = controller.destroy
    resetGravityTilt = controller.resetGravityTilt
    shake = controller.shake
    setGravityTilt = controller.setGravityTilt
    setMuted = controller.setMuted
    setPaused = controller.setPaused
    setPreviewEnabled = controller.setPreviewEnabled
    start = controller.start
    swapCurrentAndNext = controller.swapCurrentAndNext
  },
}))

const callbacks = () => ({
  onScore: vi.fn(),
  onNextStar: vi.fn(),
  onGameOver: vi.fn(),
})

const props = (overrides: Partial<GameCanvasProps> = {}): GameCanvasProps => ({
  restartKey: 0,
  muted: false,
  previewEnabled: true,
  paused: false,
  ...callbacks(),
  ...overrides,
})

describe('GameCanvas', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(cleanup)

  it('owns and cleans up one game controller', () => {
    const view = render(<GameCanvas {...props()} />)

    expect(constructor).toHaveBeenCalledOnce()
    expect(constructor).toHaveBeenCalledWith(
      expect.any(HTMLCanvasElement),
      expect.objectContaining({ muted: false, previewEnabled: true }),
    )
    expect(controller.start).toHaveBeenCalledOnce()

    view.unmount()
    expect(controller.destroy).toHaveBeenCalledOnce()
  })

  it('exposes an accessible canvas that owns touch gestures', () => {
    const view = render(<GameCanvas {...props()} />)

    expect(view.getByLabelText('气泡星星游戏区域')).toHaveStyle({
      width: '100%',
      aspectRatio: '420 / 640',
      touchAction: 'none',
    })
  })

  it('forwards through the latest callbacks without rebuilding the controller', () => {
    const first = callbacks()
    const next = callbacks()
    const view = render(<GameCanvas {...props(first)} />)
    const options = constructor.mock.calls[0][1] as BubbleStarGameOptions

    view.rerender(<GameCanvas {...props(next)} />)
    options.onScore(7)
    options.onNextStar({ color: 'sky', tier: 2 }, 'generated')
    options.onGameOver()

    expect(constructor).toHaveBeenCalledOnce()
    expect(first.onScore).not.toHaveBeenCalled()
    expect(first.onNextStar).not.toHaveBeenCalled()
    expect(first.onGameOver).not.toHaveBeenCalled()
    expect(next.onScore).toHaveBeenCalledWith(7)
    expect(next.onNextStar).toHaveBeenCalledWith(
      { color: 'sky', tier: 2 },
      'generated',
    )
    expect(next.onGameOver).toHaveBeenCalledOnce()
  })

  it('rebuilds the controller only when the restart key changes', () => {
    const sharedCallbacks = callbacks()
    const view = render(<GameCanvas {...props(sharedCallbacks)} />)

    view.rerender(<GameCanvas {...props({ ...sharedCallbacks, restartKey: 1 })} />)

    expect(constructor).toHaveBeenCalledTimes(2)
    expect(controller.start).toHaveBeenCalledTimes(2)
    expect(controller.destroy).toHaveBeenCalledOnce()
  })

  it('synchronizes sound, pause, and preview without rebuilding', () => {
    const sharedCallbacks = callbacks()
    const view = render(<GameCanvas {...props(sharedCallbacks)} />)

    view.rerender(
      <GameCanvas
        {...props({
          ...sharedCallbacks,
          muted: true,
          paused: true,
          previewEnabled: false,
        })}
      />,
    )

    expect(constructor).toHaveBeenCalledOnce()
    expect(controller.setMuted).toHaveBeenLastCalledWith(true)
    expect(controller.setPaused).toHaveBeenLastCalledWith(true)
    expect(controller.setPreviewEnabled).toHaveBeenLastCalledWith(false)
  })

  it('reapplies pause and constructs with stable settings after restart', () => {
    const sharedCallbacks = callbacks()
    const view = render(
      <GameCanvas
        {...props({ ...sharedCallbacks, muted: true, paused: true, previewEnabled: false })}
      />,
    )
    controller.setPaused.mockClear()

    view.rerender(
      <GameCanvas
        {...props({
          ...sharedCallbacks,
          restartKey: 1,
          muted: true,
          paused: true,
          previewEnabled: false,
        })}
      />,
    )

    expect(constructor).toHaveBeenCalledTimes(2)
    expect(constructor).toHaveBeenLastCalledWith(
      expect.any(HTMLCanvasElement),
      expect.objectContaining({ muted: true, previewEnabled: false }),
    )
    expect(controller.setPaused).toHaveBeenCalledWith(true)
  })

  it('keeps the optional first-drop callback current without rebuilding', async () => {
    const firstDrop = vi.fn(async () => undefined)
    const nextDrop = vi.fn(async () => undefined)
    const sharedCallbacks = callbacks()
    const view = render(
      <GameCanvas {...props({ ...sharedCallbacks, beforeFirstDrop: firstDrop })} />,
    )
    const options = constructor.mock.calls[0][1] as BubbleStarGameOptions

    view.rerender(
      <GameCanvas {...props({ ...sharedCallbacks, beforeFirstDrop: nextDrop })} />,
    )
    await options.beforeFirstDrop?.()

    expect(constructor).toHaveBeenCalledOnce()
    expect(firstDrop).not.toHaveBeenCalled()
    expect(nextDrop).toHaveBeenCalledOnce()
  })

  it('exposes swap, shake, and tilt gravity through a narrow imperative handle', () => {
    const ref = createRef<GameCanvasHandle>()
    render(<GameCanvas ref={ref} {...props()} />)

    expect(ref.current?.swapCurrentAndNext()).toBe(true)
    expect(controller.swapCurrentAndNext).toHaveBeenCalledOnce()
    expect(ref.current?.shake(-1, 1.4)).toBe(true)
    expect(controller.shake).toHaveBeenCalledWith(-1, 1.4)
    expect(ref.current?.setGravityTilt(Math.PI / 6, 123)).toBe(true)
    expect(controller.setGravityTilt).toHaveBeenNthCalledWith(1, Math.PI / 6, 123)
    expect(ref.current?.setGravityTilt(-Math.PI / 6)).toBe(true)
    expect(controller.setGravityTilt).toHaveBeenNthCalledWith(2, -Math.PI / 6, undefined)
    ref.current?.resetGravityTilt()
    expect(controller.resetGravityTilt).toHaveBeenCalledOnce()
  })
})
