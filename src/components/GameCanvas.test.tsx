import { render } from '@testing-library/react'
import { createRef } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BubbleStarGameOptions } from '../game/BubbleStarGame'
import { GameCanvas, type GameCanvasHandle } from './GameCanvas'

const controller = vi.hoisted(() => ({
  destroy: vi.fn(),
  dropAt: vi.fn(),
  shake: vi.fn(() => true),
  setMuted: vi.fn(),
  setPaused: vi.fn(),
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
    dropAt = controller.dropAt
    shake = controller.shake
    setMuted = controller.setMuted
    setPaused = controller.setPaused
    start = controller.start
    swapCurrentAndNext = controller.swapCurrentAndNext
  },
}))

describe('GameCanvas', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('owns and cleans up one game controller', () => {
    const view = render(
      <GameCanvas
        difficulty="standard"
        restartKey={0}
        muted={false}
        paused={false}
        onScore={vi.fn()}
        onNextStar={vi.fn()}
        onGameOver={vi.fn()}
      />,
    )

    expect(constructor).toHaveBeenCalledOnce()
    expect(controller.start).toHaveBeenCalledOnce()
    expect(controller.setMuted).toHaveBeenLastCalledWith(false)

    view.rerender(
      <GameCanvas
        difficulty="standard"
        restartKey={0}
        muted
        paused={false}
        onScore={vi.fn()}
        onNextStar={vi.fn()}
        onGameOver={vi.fn()}
      />,
    )

    expect(constructor).toHaveBeenCalledOnce()
    expect(controller.start).toHaveBeenCalledOnce()
    expect(controller.setMuted).toHaveBeenLastCalledWith(true)

    view.unmount()
    expect(controller.destroy).toHaveBeenCalledOnce()
  })

  it('exposes an accessible canvas that owns touch gestures', () => {
    const view = render(
      <GameCanvas
        difficulty="standard"
        restartKey={0}
        muted={false}
        paused={false}
        onScore={vi.fn()}
        onNextStar={vi.fn()}
        onGameOver={vi.fn()}
      />,
    )

    expect(view.getByLabelText('气泡星星游戏区域')).toHaveStyle({
      width: '100%',
      aspectRatio: '420 / 640',
      touchAction: 'none',
    })
  })

  it('forwards through the latest callbacks without rebuilding the controller', () => {
    const firstScore = vi.fn()
    const nextScore = vi.fn()
    const firstGameOver = vi.fn()
    const nextGameOver = vi.fn()
    const firstNextStar = vi.fn()
    const nextNextStar = vi.fn()
    const view = render(
      <GameCanvas
        difficulty="standard"
        restartKey={0}
        muted={false}
        paused={false}
        onScore={firstScore}
        onNextStar={firstNextStar}
        onGameOver={firstGameOver}
      />,
    )
    const options = constructor.mock.calls[0][1] as BubbleStarGameOptions

    view.rerender(
      <GameCanvas
        difficulty="standard"
        restartKey={0}
        muted={false}
        paused={false}
        onScore={nextScore}
        onNextStar={nextNextStar}
        onGameOver={nextGameOver}
      />,
    )
    options.onScore(7)
    options.onNextStar({ color: 'sky', tier: 2 })
    options.onGameOver()

    expect(constructor).toHaveBeenCalledOnce()
    expect(firstScore).not.toHaveBeenCalled()
    expect(firstNextStar).not.toHaveBeenCalled()
    expect(firstGameOver).not.toHaveBeenCalled()
    expect(nextScore).toHaveBeenCalledWith(7)
    expect(nextNextStar).toHaveBeenCalledWith({ color: 'sky', tier: 2 })
    expect(nextGameOver).toHaveBeenCalledOnce()
  })

  it('rebuilds the controller only when the restart key changes', () => {
    const callbacks = {
      onScore: vi.fn(),
      onNextStar: vi.fn(),
      onGameOver: vi.fn(),
    }
    const view = render(
      <GameCanvas difficulty="standard" restartKey={0} muted={false} paused={false} {...callbacks} />,
    )

    view.rerender(
      <GameCanvas difficulty="standard" restartKey={1} muted={false} paused={false} {...callbacks} />,
    )

    expect(constructor).toHaveBeenCalledTimes(2)
    expect(controller.start).toHaveBeenCalledTimes(2)
    expect(controller.destroy).toHaveBeenCalledOnce()
  })

  it('rebuilds the controller when difficulty changes without a restart', () => {
    const callbacks = { onScore: vi.fn(), onNextStar: vi.fn(), onGameOver: vi.fn() }
    const view = render(
      <GameCanvas difficulty="standard" restartKey={0} muted={false} paused={false} {...callbacks} />,
    )

    view.rerender(
      <GameCanvas difficulty="extreme" restartKey={0} muted={false} paused={false} {...callbacks} />,
    )

    expect(constructor).toHaveBeenCalledTimes(2)
    expect(constructor).toHaveBeenLastCalledWith(
      expect.any(HTMLCanvasElement),
      expect.objectContaining({ difficulty: 'extreme' }),
    )
    expect(controller.destroy).toHaveBeenCalledOnce()
  })

  it('exposes the casual swap command through a narrow imperative handle', () => {
    const callbacks = { onScore: vi.fn(), onNextStar: vi.fn(), onGameOver: vi.fn() }
    const ref = createRef<GameCanvasHandle>()

    render(
      <GameCanvas
        ref={ref}
        difficulty="casual"
        restartKey={0}
        muted={false}
        paused={false}
        {...callbacks}
      />,
    )

    expect(constructor).toHaveBeenCalledWith(
      expect.any(HTMLCanvasElement),
      expect.objectContaining({ difficulty: 'casual' }),
    )
    expect(ref.current?.swapCurrentAndNext()).toBe(true)
    expect(controller.swapCurrentAndNext).toHaveBeenCalledOnce()
  })

  it('exposes the shake command through the imperative handle', () => {
    const callbacks = { onScore: vi.fn(), onNextStar: vi.fn(), onGameOver: vi.fn() }
    const ref = createRef<GameCanvasHandle>()
    render(
      <GameCanvas
        ref={ref}
        difficulty="casual"
        restartKey={0}
        muted={false}
        paused={false}
        {...callbacks}
      />,
    )

    expect(ref.current?.shake(-1, 1.4)).toBe(true)
    expect(controller.shake).toHaveBeenCalledWith(-1, 1.4)
  })

  it('forwards pause changes without rebuilding the controller', () => {
    const callbacks = { onScore: vi.fn(), onNextStar: vi.fn(), onGameOver: vi.fn() }
    const view = render(
      <GameCanvas difficulty="standard" restartKey={0} muted={false} paused={false} {...callbacks} />,
    )
    view.rerender(
      <GameCanvas difficulty="standard" restartKey={0} muted={false} paused {...callbacks} />,
    )

    expect(constructor).toHaveBeenCalledOnce()
    expect(controller.setPaused).toHaveBeenLastCalledWith(true)
  })

  it('applies an initially paused state to the new controller', () => {
    const callbacks = { onScore: vi.fn(), onNextStar: vi.fn(), onGameOver: vi.fn() }

    render(<GameCanvas difficulty="standard" restartKey={0} muted={false} paused {...callbacks} />)

    expect(constructor).toHaveBeenCalledOnce()
    expect(controller.setPaused).toHaveBeenCalledWith(true)
  })

  it('reapplies a stable paused state when restart replaces the controller', () => {
    const callbacks = { onScore: vi.fn(), onNextStar: vi.fn(), onGameOver: vi.fn() }
    const view = render(
      <GameCanvas difficulty="standard" restartKey={0} muted={false} paused {...callbacks} />,
    )
    controller.setPaused.mockClear()

    view.rerender(
      <GameCanvas difficulty="standard" restartKey={1} muted={false} paused {...callbacks} />,
    )

    expect(constructor).toHaveBeenCalledTimes(2)
    expect(controller.setPaused).toHaveBeenCalledOnce()
    expect(controller.setPaused).toHaveBeenCalledWith(true)
  })
})
