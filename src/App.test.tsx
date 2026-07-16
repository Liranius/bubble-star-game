import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GameCanvasProps } from './components/GameCanvas'
import { HIGH_SCORE_KEY } from './game/scoreStorage'
import { App } from './App'

const canvasProps = vi.hoisted(() => [] as GameCanvasProps[])

vi.mock('./components/GameCanvas', () => ({
  GameCanvas: (props: GameCanvasProps) => {
    canvasProps.push(props)
    return (
      <div>
        <button type="button" onClick={() => props.onScore(11)}>
          加分
        </button>
        <button type="button" onClick={props.onGameOver}>
          结束
        </button>
        <button type="button" onClick={() => props.onNextFruit(3)}>
          更新水果
        </button>
        <button
          type="button"
          onClick={() => {
            props.onScore(11)
            props.onGameOver()
          }}
        >
          加分并结束
        </button>
      </div>
    )
  },
}))

describe('App', () => {
  beforeEach(() => {
    localStorage.clear()
    canvasProps.length = 0
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('updates score, persists a new record, and restarts', () => {
    localStorage.setItem(HIGH_SCORE_KEY, '10')
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: '加分' }))
    expect(screen.getByText('11')).toBeInTheDocument()
    expect(canvasProps.at(-1)?.restartKey).toBe(0)

    fireEvent.click(screen.getByRole('button', { name: '结束' }))
    expect(screen.getByRole('dialog')).toHaveTextContent('游戏结束')
    expect(localStorage.getItem(HIGH_SCORE_KEY)).toBe('11')

    fireEvent.click(screen.getByRole('button', { name: '再玩一次' }))
    expect(screen.queryByText('游戏结束')).not.toBeInTheDocument()
    expect(screen.getByText('0')).toBeInTheDocument()
    expect(canvasProps.at(-1)?.restartKey).toBe(1)
  })

  it('keeps an existing higher record without writing it again', () => {
    localStorage.setItem(HIGH_SCORE_KEY, '20')
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: '加分' }))
    fireEvent.click(screen.getByRole('button', { name: '结束' }))

    expect(localStorage.getItem(HIGH_SCORE_KEY)).toBe('20')
    expect(setItem).not.toHaveBeenCalled()
  })

  it('persists a score reported in the same frame as game over', () => {
    localStorage.setItem(HIGH_SCORE_KEY, '10')
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: '加分并结束' }))

    expect(screen.getByRole('dialog')).toHaveTextContent('本局分数11')
    expect(localStorage.getItem(HIGH_SCORE_KEY)).toBe('11')
  })

  it('shows the next fruit and exposes an accessible mute control', () => {
    render(<App />)

    expect(screen.getByRole('heading', { name: '合成大西瓜' })).toBeInTheDocument()
    expect(screen.getByText('移动位置，点击投放，相同水果碰撞即可合成')).toBeInTheDocument()
    expect(screen.getByText('樱桃')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '更新水果' }))
    expect(screen.getByText('橘子')).toBeInTheDocument()

    const muteButton = screen.getByRole('button', { name: '关闭声音' })
    fireEvent.click(muteButton)
    expect(screen.getByRole('button', { name: '开启声音' })).toBeInTheDocument()
    expect(canvasProps.at(-1)?.muted).toBe(true)
  })
})
