import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GameCanvasHandle, GameCanvasProps } from './components/GameCanvas'
import { HIGH_SCORES_KEY } from './game/scoreStorage'
import { SOUND_SETTINGS_KEY } from './game/soundSettings'
import { App } from './App'

const canvasProps = vi.hoisted(() => [] as GameCanvasProps[])
const phoneLandscape = vi.hoisted(() => ({ value: false }))
const swapCurrentAndNext = vi.hoisted(() => vi.fn(() => true))
const shake = vi.hoisted(() => vi.fn(() => true))
const motionPermissionRequest = vi.hoisted(() => vi.fn())
const shakeOptions = vi.hoisted(() => [] as Array<{
  enabled: boolean
  onShake: (command: { direction: -1 | 1; strength: number }) => void
  onUnavailable?: () => void
}>)

vi.mock('./hooks/usePhoneLandscape', () => ({
  usePhoneLandscape: () => phoneLandscape.value,
}))

vi.mock('./hooks/useDeviceShake', async (importOriginal) => ({
  ...await importOriginal<typeof import('./hooks/useDeviceShake')>(),
  useDeviceShake: (options: (typeof shakeOptions)[number]) => shakeOptions.push(options),
}))

vi.mock('./components/GameCanvas', async () => {
  const { forwardRef, useImperativeHandle } = await import('react')
  return {
    GameCanvas: forwardRef<GameCanvasHandle, GameCanvasProps>(function MockGameCanvas(props, ref) {
      canvasProps.push(props)
      useImperativeHandle(ref, () => ({ shake, swapCurrentAndNext }))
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
          <button
            type="button"
            onClick={() => {
              props.onScore(11)
              document.querySelector<HTMLButtonElement>('button[aria-label="返回首页"]')?.click()
            }}
          >
            加分并请求返回
          </button>
        </div>
      )
    }),
  }
})

const enterGame = () => {
  fireEvent.click(screen.getByRole('button', { name: '开始游戏' }))
}

describe('App', () => {
  beforeEach(() => {
    localStorage.clear()
    canvasProps.length = 0
    phoneLandscape.value = false
    swapCurrentAndNext.mockClear()
    shake.mockClear()
    shakeOptions.length = 0
    motionPermissionRequest.mockReset()
    motionPermissionRequest.mockResolvedValue('granted')
    vi.stubGlobal('DeviceMotionEvent', class {
      static requestPermission = motionPermissionRequest
    })
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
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

  it('connects the casual HUD swap action to the game handle', async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: '难度：标准' }))
    fireEvent.click(screen.getByRole('button', { name: '难度：极限' }))
    enterGame()

    fireEvent.click(await screen.findByRole('button', { name: /交换当前星星与下一个/ }))

    expect(swapCurrentAndNext).toHaveBeenCalledOnce()
  })

  it('requests motion permission only when casual play starts', async () => {
    render(<App />)
    enterGame()
    expect(motionPermissionRequest).not.toHaveBeenCalled()
    cleanup()

    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: '难度：标准' }))
    enterGame()
    expect(motionPermissionRequest).not.toHaveBeenCalled()
    cleanup()

    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: '难度：标准' }))
    fireEvent.click(screen.getByRole('button', { name: '难度：极限' }))
    enterGame()

    await waitFor(() => expect(motionPermissionRequest).toHaveBeenCalledOnce())
    expect(screen.getByLabelText('气泡星星游戏区域')).toBeInTheDocument()
  })

  it.each(['denied', 'unsupported'] as const)(
    'enters casual play and explains unavailable motion when permission is %s',
    async (status) => {
      if (status === 'unsupported') {
        vi.stubGlobal('DeviceMotionEvent', undefined)
      } else {
        motionPermissionRequest.mockResolvedValue(status)
      }
      render(<App />)
      fireEvent.click(screen.getByRole('button', { name: '难度：标准' }))
      fireEvent.click(screen.getByRole('button', { name: '难度：极限' }))

      enterGame()

      expect(await screen.findByLabelText('气泡星星游戏区域')).toBeInTheDocument()
      expect(screen.getByText('摇晃功能不可用')).toBeInTheDocument()
    },
  )

  it('stays playable and disables motion when listener registration becomes unavailable', async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: '难度：标准' }))
    fireEvent.click(screen.getByRole('button', { name: '难度：极限' }))
    enterGame()
    await waitFor(() => expect(shakeOptions.at(-1)?.enabled).toBe(true))

    act(() => shakeOptions.at(-1)?.onUnavailable?.())

    expect(screen.getByLabelText('气泡星星游戏区域')).toBeInTheDocument()
    expect(screen.getByText('摇晃功能不可用')).toBeInTheDocument()
    expect(shakeOptions.at(-1)?.enabled).toBe(false)
  })

  it.each(['rejects', 'throws'] as const)(
    'continues casual play and clears starting when motion permission %s',
    async (failureMode) => {
      const error = new Error('permission failed')
      if (failureMode === 'rejects') {
        motionPermissionRequest.mockRejectedValue(error)
      } else {
        motionPermissionRequest.mockImplementation(() => {
          throw error
        })
      }
      render(<App />)
      fireEvent.click(screen.getByRole('button', { name: '难度：标准' }))
      fireEvent.click(screen.getByRole('button', { name: '难度：极限' }))

      enterGame()

      expect(await screen.findByLabelText('气泡星星游戏区域')).toBeInTheDocument()
      expect(screen.getByText('摇晃功能不可用')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: '结束' }))
      fireEvent.click(screen.getByRole('button', { name: '返回首页' }))
      expect(screen.getByRole('button', { name: '开始游戏' })).toBeEnabled()
    },
  )

  it('forwards a granted shake command to the game handle', async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: '难度：标准' }))
    fireEvent.click(screen.getByRole('button', { name: '难度：极限' }))
    enterGame()

    await waitFor(() => {
      expect(shakeOptions.at(-1)?.enabled).toBe(true)
    })
    act(() => shakeOptions.at(-1)?.onShake({ direction: -1, strength: 1.25 }))

    expect(shake).toHaveBeenCalledWith(-1, 1.25)
  })

  it('disables motion outside active portrait casual play', async () => {
    let view = render(<App />)
    enterGame()
    expect(shakeOptions.at(-1)?.enabled).toBe(false)
    cleanup()

    view = render(<App />)
    fireEvent.click(screen.getByRole('button', { name: '难度：标准' }))
    fireEvent.click(screen.getByRole('button', { name: '难度：极限' }))
    enterGame()
    await waitFor(() => expect(shakeOptions.at(-1)?.enabled).toBe(true))

    phoneLandscape.value = true
    view.rerender(<App />)
    expect(shakeOptions.at(-1)?.enabled).toBe(false)

    phoneLandscape.value = false
    view.rerender(<App />)
    fireEvent.click(screen.getByRole('button', { name: '结束' }))
    expect(shakeOptions.at(-1)?.enabled).toBe(false)
  })

  it('disables casual motion during return confirmation and cleanly re-enables it after cancellation', async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: '难度：标准' }))
    fireEvent.click(screen.getByRole('button', { name: '难度：极限' }))
    enterGame()
    await waitFor(() => expect(shakeOptions.at(-1)?.enabled).toBe(true))

    fireEvent.click(screen.getByRole('button', { name: '返回首页' }))
    expect(shakeOptions.at(-1)?.enabled).toBe(false)

    fireEvent.click(screen.getByRole('button', { name: '继续游戏' }))
    expect(shakeOptions.at(-1)?.enabled).toBe(true)
  })

  it('cancels or confirms returning home and settles the latest score', () => {
    localStorage.setItem(HIGH_SCORES_KEY, JSON.stringify({ casual: 4, standard: 10, extreme: 3 }))
    render(<App />)
    enterGame()

    fireEvent.click(screen.getByRole('button', { name: '加分并请求返回' }))
    expect(screen.getByRole('dialog', { name: '返回首页？' })).toBeInTheDocument()
    expect(canvasProps.at(-1)?.paused).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: '继续游戏' }))
    expect(screen.getByLabelText('气泡星星游戏区域')).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: '返回首页？' })).not.toBeInTheDocument()
    expect(canvasProps.at(-1)?.paused).toBe(false)

    fireEvent.click(screen.getByRole('button', { name: '返回首页' }))
    fireEvent.click(screen.getByRole('button', { name: '确认返回' }))

    expect(screen.getByRole('button', { name: '开始游戏' })).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem(HIGH_SCORES_KEY) ?? '')).toEqual({
      casual: 4,
      standard: 11,
      extreme: 3,
    })
  })

  it('returns directly home from game over without opening another confirmation', () => {
    render(<App />)
    enterGame()
    fireEvent.click(screen.getByRole('button', { name: '结束' }))

    fireEvent.click(screen.getByRole('button', { name: '返回首页' }))

    expect(screen.getByRole('button', { name: '开始游戏' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('replaces an open return confirmation with the game-over dialog', () => {
    render(<App />)
    enterGame()
    const endButton = screen.getByRole('button', { name: '结束' })

    fireEvent.click(screen.getByRole('button', { name: '返回首页' }))
    expect(screen.getByRole('dialog', { name: '返回首页？' })).toBeInTheDocument()
    fireEvent.click(endButton)

    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(screen.getByRole('dialog', { name: '游戏结束' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: '返回首页？' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '再玩一次' })).toHaveFocus()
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
    const home = screen.getByRole('button', { name: '返回首页' })
    expect(fireEvent.keyDown(restart, { key: 'Tab', shiftKey: true })).toBe(false)
    expect(home).toHaveFocus()
    expect(fireEvent.keyDown(home, { key: 'Tab' })).toBe(false)
    expect(restart).toHaveFocus()
    expect(dialog).toContainElement(restart)
    expect(dialog).toContainElement(home)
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
