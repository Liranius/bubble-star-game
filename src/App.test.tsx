import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GameCanvasProps } from './components/GameCanvas'
import { HIGH_SCORES_KEY } from './game/scoreStorage'
import { SOUND_SETTINGS_KEY } from './game/soundSettings'
import { App } from './App'

const canvasProps = vi.hoisted(() => [] as GameCanvasProps[])
const phoneLandscape = vi.hoisted(() => ({ value: false }))

vi.mock('./hooks/usePhoneLandscape', () => ({
  usePhoneLandscape: () => phoneLandscape.value,
}))

vi.mock('./components/GameCanvas', () => ({
  GameCanvas: (props: GameCanvasProps) => {
    canvasProps.push(props)
    return (
      <div>
        <canvas aria-label="气泡星星游戏区域" />
        <button type="button" onClick={() => props.onScore(11)}>
          加分
        </button>
        <button type="button" onClick={props.onGameOver}>
          结束
        </button>
        <button type="button" onClick={() => props.onNextStar({ color: 'sky', tier: 2 })}>
          更新星星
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

const enterGame = () => {
  fireEvent.click(screen.getByRole('button', { name: '开始游戏' }))
}

describe('App', () => {
  beforeEach(() => {
    localStorage.clear()
    canvasProps.length = 0
    phoneLandscape.value = false
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('cycles difficulty and navigates between home and the leaderboard', () => {
    render(<App />)

    expect(screen.getByRole('button', { name: '难度：标准' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '难度：标准' }))
    expect(screen.getByRole('button', { name: '难度：极限' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '难度：极限' }))
    expect(screen.getByRole('button', { name: '难度：休闲' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '排行榜' }))
    expect(screen.getByRole('heading', { name: '本机排行榜' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '返回首页' }))
    expect(screen.getByRole('button', { name: '开始游戏' })).toBeInTheDocument()
    expect(canvasProps).toHaveLength(0)
  })

  it('persists the shared sound setting and keeps it muted in game', () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: '音效：开' }))

    expect(localStorage.getItem(SOUND_SETTINGS_KEY)).toBe(JSON.stringify({ muted: true }))
    expect(screen.getByRole('button', { name: '音效：关' })).toBeInTheDocument()

    enterGame()
    expect(screen.getByRole('button', { name: '开启声音' })).toBeInTheDocument()
    expect(canvasProps.at(-1)?.muted).toBe(true)
  })

  it('uses the compact playing structure without the intro hero', () => {
    render(<App />)
    enterGame()

    const playingPage = document.querySelector('.page-shell--playing')
    expect(playingPage).not.toBeNull()
    expect(playingPage?.querySelector('.game-slot .game-card canvas')).not.toBeNull()
    expect(playingPage?.querySelector('.hero')).toBeNull()
  })

  it('pauses the mounted game behind the phone landscape gate', () => {
    phoneLandscape.value = false
    const view = render(<App />)
    enterGame()
    expect(canvasProps.at(-1)?.paused).toBe(false)

    phoneLandscape.value = true
    view.rerender(<App />)
    expect(screen.getByRole('status')).toHaveTextContent('请旋转手机至竖屏')
    expect(canvasProps.at(-1)?.paused).toBe(true)
  })

  it('restarts inside the game without returning to the intro', () => {
    render(<App />)
    enterGame()
    fireEvent.click(screen.getByRole('button', { name: '结束' }))
    fireEvent.click(screen.getByRole('button', { name: '再玩一次' }))

    expect(screen.queryByRole('button', { name: '开始游戏' })).not.toBeInTheDocument()
    expect(canvasProps.at(-1)?.restartKey).toBe(1)
  })

  it('updates score, persists a new record, and restarts', () => {
    localStorage.setItem(HIGH_SCORES_KEY, JSON.stringify({ casual: 4, standard: 10, extreme: 3 }))
    render(<App />)
    enterGame()

    fireEvent.click(screen.getByRole('button', { name: '加分' }))
    expect(screen.getByText('11')).toBeInTheDocument()
    expect(canvasProps.at(-1)?.restartKey).toBe(0)

    fireEvent.click(screen.getByRole('button', { name: '结束' }))
    expect(screen.getByRole('dialog')).toHaveTextContent('游戏结束')
    expect(JSON.parse(localStorage.getItem(HIGH_SCORES_KEY) ?? '')).toEqual({
      casual: 4,
      standard: 11,
      extreme: 3,
    })

    fireEvent.click(screen.getByRole('button', { name: '再玩一次' }))
    expect(screen.queryByText('游戏结束')).not.toBeInTheDocument()
    expect(screen.getByText('0')).toBeInTheDocument()
    expect(canvasProps.at(-1)?.restartKey).toBe(1)
  })

  it('keeps an existing higher record without writing it again', () => {
    localStorage.setItem(HIGH_SCORES_KEY, JSON.stringify({ casual: 4, standard: 20, extreme: 3 }))
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    render(<App />)
    enterGame()

    fireEvent.click(screen.getByRole('button', { name: '加分' }))
    fireEvent.click(screen.getByRole('button', { name: '结束' }))

    expect(JSON.parse(localStorage.getItem(HIGH_SCORES_KEY) ?? '')).toEqual({
      casual: 4,
      standard: 20,
      extreme: 3,
    })
    expect(setItem).not.toHaveBeenCalled()
  })

  it('persists a score reported in the same frame as game over', () => {
    localStorage.setItem(HIGH_SCORES_KEY, JSON.stringify({ casual: 4, standard: 10, extreme: 3 }))
    render(<App />)
    enterGame()

    fireEvent.click(screen.getByRole('button', { name: '加分并结束' }))

    expect(screen.getByRole('dialog')).toHaveTextContent('本局分数11')
    expect(JSON.parse(localStorage.getItem(HIGH_SCORES_KEY) ?? '')).toEqual({
      casual: 4,
      standard: 11,
      extreme: 3,
    })
  })

  it('records the game against the difficulty selected when it starts', () => {
    localStorage.setItem(HIGH_SCORES_KEY, JSON.stringify({ casual: 4, standard: 10, extreme: 3 }))
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: '难度：标准' }))
    enterGame()

    expect(canvasProps.at(-1)?.difficulty).toBe('extreme')

    fireEvent.click(screen.getByRole('button', { name: '加分并结束' }))

    expect(JSON.parse(localStorage.getItem(HIGH_SCORES_KEY) ?? '')).toEqual({
      casual: 4,
      standard: 10,
      extreme: 11,
    })
    expect(screen.getByRole('dialog')).toHaveTextContent('最高纪录11')
  })

  it('opens a named modal, focuses restart, and contains keyboard focus', () => {
    render(<App />)
    enterGame()

    fireEvent.click(screen.getByRole('button', { name: '结束' }))

    const dialog = screen.getByRole('dialog', { name: '游戏结束' })
    const restart = screen.getByRole('button', { name: '再玩一次' })
    expect(restart).toHaveFocus()
    expect(fireEvent.keyDown(restart, { key: 'Tab' })).toBe(false)
    expect(restart).toHaveFocus()
    expect(fireEvent.keyDown(restart, { key: 'Tab', shiftKey: true })).toBe(false)
    expect(restart).toHaveFocus()
    expect(dialog).toContainElement(restart)
  })

  it('restores game-over focus after the phone landscape gate closes', () => {
    const view = render(<App />)
    enterGame()
    fireEvent.click(screen.getByRole('button', { name: '结束' }))

    const restart = screen.getByRole('button', { name: '再玩一次' })
    expect(restart).toHaveFocus()

    phoneLandscape.value = true
    view.rerender(<App />)
    expect(restart).not.toHaveFocus()

    phoneLandscape.value = false
    view.rerender(<App />)
    expect(restart).toHaveFocus()
  })

  it('isolates the HUD and game background while the modal is open', () => {
    render(<App />)
    enterGame()
    const muteButton = screen.getByRole('button', { name: '关闭声音' })
    const endButton = screen.getByRole('button', { name: '结束' })

    fireEvent.click(endButton)

    expect(muteButton.closest('[inert]')).not.toBeNull()
    expect(endButton.closest('[inert]')).not.toBeNull()
    expect(screen.queryByRole('button', { name: '关闭声音' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '结束' })).not.toBeInTheDocument()
  })

  it('shows the bubble star theme and exposes an accessible mute control', () => {
    render(<App />)

    expect(screen.getByRole('heading', { name: '气泡星星' })).toBeInTheDocument()
    expect(screen.getByText('星光碰碰乐')).toBeInTheDocument()
    expect(screen.getByText('移动位置，点击投放，同色同阶星星即可合成')).toBeInTheDocument()
    expect(document.body).not.toHaveTextContent(/水果|大西瓜/)
    enterGame()
    expect(screen.getByText('珊瑚红 · 一阶')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '更新星星' }))
    expect(screen.getByText('湖蓝 · 二阶')).toBeInTheDocument()

    const muteButton = screen.getByRole('button', { name: '关闭声音' })
    fireEvent.click(muteButton)
    expect(screen.getByRole('button', { name: '开启声音' })).toBeInTheDocument()
    expect(canvasProps.at(-1)?.muted).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: '结束' }))
    expect(screen.getByRole('dialog')).toHaveTextContent('⭐')
    expect(screen.getByRole('dialog')).not.toHaveTextContent('🍉')
  })
})
