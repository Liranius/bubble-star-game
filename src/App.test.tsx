import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GameCanvasHandle, GameCanvasProps } from './components/GameCanvas'
import { GAME_SETTINGS_KEY } from './game/gameSettings'
import { HIGH_SCORE_KEY } from './game/scoreStorage'
import { HAS_STARTED_KEY, TUTORIAL_SEEN_KEY } from './game/visitStorage'
import { App } from './App'

const canvasProps = vi.hoisted(() => [] as GameCanvasProps[])
const gameMounts = vi.hoisted(() => ({ value: 0 }))
const phoneLandscape = vi.hoisted(() => ({ value: false }))
const swapCurrentAndNext = vi.hoisted(() => vi.fn(() => true))
const toggleMergeItem = vi.hoisted(() => vi.fn(() => true))
const setGravityTilt = vi.hoisted(() => vi.fn(() => true))
const resetGravityTilt = vi.hoisted(() => vi.fn())
const motionPermission = vi.hoisted(() => vi.fn())
const canvasDrop = vi.hoisted(() => vi.fn())
const pwaUpdate = vi.hoisted(() => ({
  updateAvailable: false,
  applyUpdate: vi.fn<() => Promise<void>>(),
  dismissUpdate: vi.fn(),
}))
const tiltOptions = vi.hoisted(
  () =>
    [] as Array<{
      enabled: boolean
      onTilt: (tiltRadians: number, at: number) => void
      onReset: () => void
      onUnavailable?: () => void
    }>,
)

vi.mock('./hooks/usePhoneLandscape', () => ({
  usePhoneLandscape: () => phoneLandscape.value,
}))

vi.mock('./hooks/usePwaUpdate', () => ({
  usePwaUpdate: () => pwaUpdate,
}))

vi.mock('./hooks/useDeviceTilt', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./hooks/useDeviceTilt')>()),
  requestDeviceMotionPermission: motionPermission,
  useDeviceTilt: (options: (typeof tiltOptions)[number]) => tiltOptions.push(options),
}))

vi.mock('./components/GameCanvas', async () => {
  const { forwardRef, useEffect, useImperativeHandle } = await import('react')
  const { createPortal } = await import('react-dom')
  return {
    GameCanvas: forwardRef<GameCanvasHandle, GameCanvasProps>(function MockGameCanvas(props, ref) {
      canvasProps.push(props)
      useEffect(() => {
        gameMounts.value += 1
      }, [])
      useImperativeHandle(ref, () => ({
        saveProgress: vi.fn(),
        setGravityTilt,
        resetGravityTilt,
        swapCurrentAndNext,
        toggleMergeItem,
      }))
      return (
        <>
          <canvas aria-label="气泡星星游戏区域" />
          {createPortal(
            <div data-testid="game-test-controls">
              <button type="button" onClick={() => props.onScore(30)}>
                test score 30
              </button>
              <button type="button" onClick={() => props.onScore(20)}>
                test score 20
              </button>
              <button type="button" onClick={() => props.onScore(10)}>
                test score 10
              </button>
              <button
                type="button"
                onClick={() => {
                  props.onScore(30)
                  props.onGameOver()
                }}
              >
                test score then game over
              </button>
              <button type="button" onClick={props.onGameOver}>
                test game over
              </button>
              <button
                type="button"
                onClick={() => {
                  void Promise.resolve(props.beforeFirstDrop?.())
                    .catch(() => undefined)
                    .then(() => canvasDrop())
                }}
              >
                test first drop
              </button>
              <button
                type="button"
                onClick={() => props.onNextStar({ color: 'sky', tier: 2 }, 'generated')}
              >
                test generated next star
              </button>
              <button
                type="button"
                onClick={() => props.onNextStar({ color: 'grape', tier: 3 }, 'swapped')}
              >
                test swapped next star
              </button>
            </div>,
            document.body,
          )}
        </>
      )
    }),
  }
})

function seedReturningPlayer() {
  localStorage.setItem(HAS_STARTED_KEY, '1')
  localStorage.setItem(TUTORIAL_SEEN_KEY, '1')
}

describe('App', () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    localStorage.clear()
    canvasProps.length = 0
    gameMounts.value = 0
    phoneLandscape.value = false
    swapCurrentAndNext.mockClear()
    toggleMergeItem.mockClear()
    setGravityTilt.mockClear()
    resetGravityTilt.mockClear()
    canvasDrop.mockClear()
    tiltOptions.length = 0
    motionPermission.mockReset()
    motionPermission.mockResolvedValue('granted')
    pwaUpdate.updateAvailable = false
    pwaUpdate.applyUpdate.mockReset()
    pwaUpdate.applyUpdate.mockResolvedValue()
    pwaUpdate.dismissUpdate.mockReset()
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('connects engine inventory to the item control and clears inventory on restart', () => {
    seedReturningPlayer()
    render(<App />)
    expect(screen.getByRole('button', { name: '远距合并，剩余 0 个' })).toBeDisabled()
    act(() =>
      canvasProps
        .at(-1)!
        .onItemsChange?.({ mergeCount: 1, mergeActive: false, selectedStarId: null }),
    )
    fireEvent.click(screen.getByRole('button', { name: '远距合并，剩余 1 个' }))
    expect(toggleMergeItem).toHaveBeenCalledOnce()
    act(() =>
      canvasProps.at(-1)!.onItemsChange?.({ mergeCount: 1, mergeActive: true, selectedStarId: 42 }),
    )
    expect(screen.getByRole('button', { name: /远距合并.*点击取消/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    fireEvent.click(screen.getByRole('button', { name: 'test game over' }))
    fireEvent.click(screen.getByRole('button', { name: '再玩一次' }))
    expect(screen.getByRole('button', { name: '远距合并，剩余 0 个' })).toBeDisabled()
  })

  it('keeps the first visit pending until the tutorial is finished or skipped', async () => {
    render(<App />)
    expect(screen.queryByRole('button', { name: '开始游戏' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '分享游戏' })).not.toBeInTheDocument()
    expect(motionPermission).not.toHaveBeenCalled()
    await screen.findByLabelText('新手教学棋盘')
    expect(localStorage.getItem(HAS_STARTED_KEY)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '跳过教学' }))
    await screen.findByLabelText('气泡星星游戏区域')
    expect(localStorage.getItem(HAS_STARTED_KEY)).toBe('1')
    expect(localStorage.getItem(TUTORIAL_SEEN_KEY)).toBe('1')
    expect(screen.getByRole('status')).toHaveTextContent('设置 → 新手教学')
  })

  it('opens the board directly with only the tutorial flag and shared layout', () => {
    localStorage.setItem(TUTORIAL_SEEN_KEY, '1')
    render(<App />)
    expect(screen.getByLabelText('气泡星星游戏区域')).toBeInTheDocument()
    expect(screen.queryByLabelText('新手教学棋盘')).not.toBeInTheDocument()
    const playingShell = document.querySelector<HTMLElement>('.page-shell--playing')
    expect(playingShell?.style.getPropertyValue('--bubble-star-primary')).toBe('#7161d9')
    expect(playingShell?.style.getPropertyValue('--bubble-star-pipe-width')).toBe('124px')
  })

  it('keeps the first tutorial playable when an update is waiting', () => {
    pwaUpdate.updateAvailable = true
    render(<App />)
    expect(screen.getByLabelText('新手教学棋盘')).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: '发现新版本' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '跳过教学' }))
    expect(canvasProps.at(-1)?.paused).toBe(false)
  })

  it('announces a new version without pausing and resumes the same board after deferral', () => {
    seedReturningPlayer()
    const view = render(<App />)
    expect(screen.queryByRole('button', { name: '发现新版本' })).not.toBeInTheDocument()
    pwaUpdate.updateAvailable = true
    view.rerender(<App />)
    expect(canvasProps.at(-1)?.paused).toBe(false)
    const button = screen.getByRole('button', { name: '发现新版本' })
    button.focus()
    fireEvent.click(button)
    expect(canvasProps.at(-1)?.paused).toBe(true)
    expect(screen.getByRole('dialog')).toHaveAccessibleDescription(
      '更新前会自动保存本局，重载后可继续游戏。',
    )
    fireEvent.click(screen.getByRole('button', { name: '继续游戏' }))
    expect(button).toHaveFocus()
    expect(canvasProps.at(-1)?.paused).toBe(false)
    expect(gameMounts.value).toBe(1)
    expect(pwaUpdate.applyUpdate).not.toHaveBeenCalled()
    expect(pwaUpdate.dismissUpdate).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'test game over' }))
    expect(screen.getByRole('dialog', { name: '发现新版本' })).toBeInTheDocument()
  })

  it('waits until game over before opening the update dialog automatically', () => {
    seedReturningPlayer()
    pwaUpdate.updateAvailable = true
    render(<App />)
    expect(screen.queryByRole('dialog', { name: '发现新版本' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'test game over' }))

    expect(screen.getByRole('dialog', { name: '发现新版本' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: '游戏结束' })).not.toBeInTheDocument()
    expect(canvasProps.at(-1)?.paused).toBe(true)
  })

  it('restores game over after choosing later', () => {
    seedReturningPlayer()
    pwaUpdate.updateAvailable = true
    pwaUpdate.dismissUpdate.mockImplementation(() => {
      pwaUpdate.updateAvailable = false
    })
    const view = render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'test game over' }))
    fireEvent.click(screen.getByRole('button', { name: '稍后' }))
    view.rerender(<App />)

    expect(pwaUpdate.dismissUpdate).toHaveBeenCalledOnce()
    expect(screen.getByRole('dialog', { name: '游戏结束' })).toBeInTheDocument()
  })

  it('defers an arriving update until the end of the game after settings close', () => {
    seedReturningPlayer()
    const view = render(<App />)
    fireEvent.click(screen.getByRole('button', { name: '设置' }))
    pwaUpdate.updateAvailable = true
    view.rerender(<App />)
    expect(screen.getByRole('dialog', { name: '设置' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: '发现新版本' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '关闭设置' }))
    expect(screen.queryByRole('dialog', { name: '发现新版本' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'test game over' }))
    expect(screen.getByRole('dialog', { name: '发现新版本' })).toBeInTheDocument()
  })

  it('defers an update while the phone landscape gate is active', () => {
    seedReturningPlayer()
    const view = render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'test game over' }))
    pwaUpdate.updateAvailable = true
    phoneLandscape.value = true
    view.rerender(<App />)
    expect(screen.queryByRole('dialog', { name: '发现新版本' })).not.toBeInTheDocument()

    phoneLandscape.value = false
    view.rerender(<App />)
    expect(screen.getByRole('dialog', { name: '发现新版本' })).toBeInTheDocument()
  })

  it('applies an accepted update', () => {
    seedReturningPlayer()
    pwaUpdate.updateAvailable = true
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'test game over' }))
    fireEvent.click(screen.getByRole('button', { name: '立即更新' }))
    expect(pwaUpdate.applyUpdate).toHaveBeenCalledOnce()
  })

  it('requests motion permission on the first drop after skipping practice', async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: '跳过教学' }))
    expect(motionPermission).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'test first drop' }))
    expect(motionPermission).toHaveBeenCalledOnce()
    await waitFor(() => expect(canvasDrop).toHaveBeenCalledOnce())
  })

  it.each(['granted', 'denied', 'unsupported'] as const)(
    'requests on the returning first drop and continues for %s',
    async (status) => {
      seedReturningPlayer()
      motionPermission.mockResolvedValue(status)
      render(<App />)

      fireEvent.click(screen.getByRole('button', { name: 'test first drop' }))

      await waitFor(() => expect(canvasDrop).toHaveBeenCalledTimes(1))
      expect(motionPermission).toHaveBeenCalledTimes(1)
    },
  )

  it('continues a returning first drop and remembers unsupported when motion request throws', async () => {
    seedReturningPlayer()
    motionPermission.mockImplementation(() => {
      throw new Error('permission API failed')
    })
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'test first drop' }))
    await waitFor(() => expect(canvasDrop).toHaveBeenCalledTimes(1))
    fireEvent.click(screen.getByRole('button', { name: 'test first drop' }))
    await waitFor(() => expect(canvasDrop).toHaveBeenCalledTimes(2))

    expect(motionPermission).toHaveBeenCalledTimes(1)
    expect(tiltOptions.at(-1)?.enabled).toBe(false)
  })

  it('deduplicates an active motion request', async () => {
    let resolvePermission!: (status: 'granted') => void
    motionPermission.mockReturnValue(
      new Promise((resolve) => {
        resolvePermission = resolve
      }),
    )
    seedReturningPlayer()
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'test first drop' }))
    fireEvent.click(screen.getByRole('button', { name: 'test first drop' }))

    expect(motionPermission).toHaveBeenCalledTimes(1)
    resolvePermission('granted')
    await waitFor(() => expect(canvasDrop).toHaveBeenCalledTimes(2))
  })

  it('offers unseen training to returning players, retries after interruption and remembers a skip', () => {
    localStorage.setItem(HAS_STARTED_KEY, '1')
    localStorage.setItem(HIGH_SCORE_KEY, '950')
    const first = render(<App />)
    expect(screen.getByLabelText('新手教学棋盘')).toBeInTheDocument()
    first.unmount()
    expect(localStorage.getItem(TUTORIAL_SEEN_KEY)).toBeNull()
    const second = render(<App />)
    fireEvent.click(screen.getByRole('button', { name: '跳过教学' }))
    expect(screen.getByText(/可在「设置/)).toBeInTheDocument()
    second.unmount()
    render(<App />)
    expect(screen.queryByLabelText('新手教学棋盘')).not.toBeInTheDocument()
    expect(localStorage.getItem(HIGH_SCORE_KEY)).toBe('950')
  })

  it('skips home for a legacy player but resets score to zero', () => {
    localStorage.setItem(
      'bubble-star:high-scores:v2',
      JSON.stringify({
        casual: 900,
        standard: 800,
        extreme: 700,
      }),
    )
    render(<App />)

    expect(screen.queryByRole('heading', { name: '气泡星星' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '跳过教学' }))
    expect(screen.getByRole('button', { name: /本局分数 0/ })).toHaveTextContent('0')
    expect(localStorage.getItem(HIGH_SCORE_KEY)).toBeNull()
  })

  it('persists a record immediately while displaying the current score', () => {
    seedReturningPlayer()
    localStorage.setItem(HIGH_SCORE_KEY, '40')
    render(<App />)

    expect(screen.getByRole('button', { name: /本局分数 0/ })).toHaveTextContent('0')
    fireEvent.click(screen.getByRole('button', { name: 'test score 30' }))
    expect(screen.getByLabelText('本局分数 30，点击查看最高分')).toHaveTextContent('30')
    fireEvent.click(screen.getByRole('button', { name: 'test score 20' }))
    expect(screen.getByRole('button', { name: /本局分数 50/ })).toHaveTextContent('50')
    expect(localStorage.getItem(HIGH_SCORE_KEY)).toBe('50')
  })

  it('captures a synchronous final score before showing game over', () => {
    seedReturningPlayer()
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'test score then game over' }))

    const dialog = screen.getByRole('dialog', { name: '游戏结束' })
    expect(dialog).toHaveTextContent('本局分数30')
    expect(dialog).toHaveTextContent('最高纪录30')
    expect(screen.getByLabelText('本局分数 30，点击查看最高分')).toHaveTextContent('30')
    expect(localStorage.getItem(HIGH_SCORE_KEY)).toBe('30')
  })

  it('opens both settings directly from the board after practice', async () => {
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: '跳过教学' }))
    await screen.findByLabelText('气泡星星游戏区域')
    fireEvent.click(screen.getByRole('button', { name: '设置' }))

    expect(screen.getAllByRole('checkbox')).toHaveLength(2)
    expect(screen.queryByRole('button', { name: '返回首页' })).not.toBeInTheDocument()
  })

  it('keeps the same board paused while replaying the tutorial from settings', () => {
    seedReturningPlayer()
    render(<App />)
    act(() => canvasProps.at(-1)!.onScore(30))
    fireEvent.click(screen.getByRole('button', { name: '设置' }))
    fireEvent.click(screen.getByRole('button', { name: '新手教学' }))
    expect(canvasProps.at(-1)?.paused).toBe(true)
    expect(screen.getByLabelText('新手教学棋盘')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '跳过教学' }))
    expect(gameMounts.value).toBe(1)
    expect(canvasProps.at(-1)?.paused).toBe(false)
    expect(screen.getByLabelText('本局分数 30，点击查看最高分')).toHaveTextContent('30')
  })

  it('pauses and silences a hidden game without resetting it or overriding settings', () => {
    seedReturningPlayer()
    render(<App />)
    const visibility = vi.spyOn(document, 'hidden', 'get')
    const toggle = (hidden: boolean) => {
      visibility.mockReturnValue(hidden)
      fireEvent(document, new Event('visibilitychange'))
    }
    toggle(true)
    expect(canvasProps.at(-1)).toMatchObject({ paused: true, muted: true })
    toggle(false)
    expect(canvasProps.at(-1)).toMatchObject({ paused: false, muted: false })
    fireEvent.click(screen.getByRole('button', { name: '设置' }))
    fireEvent.click(screen.getByRole('checkbox', { name: '开启音效' }))
    toggle(true)
    toggle(false)
    expect(canvasProps.at(-1)).toMatchObject({ paused: true, muted: true })
    expect(gameMounts.value).toBe(1)
  })

  it('updates settings without rebuilding the game world', () => {
    seedReturningPlayer()
    render(<App />)
    expect(gameMounts.value).toBe(1)

    fireEvent.click(screen.getByRole('button', { name: '设置' }))
    fireEvent.click(screen.getByRole('checkbox', { name: '开启音效' }))
    fireEvent.click(screen.getByRole('checkbox', { name: '展示下一个' }))

    expect(localStorage.getItem(GAME_SETTINGS_KEY)).toBe(
      JSON.stringify({
        soundEnabled: false,
        showNext: false,
      }),
    )
    expect(canvasProps.at(-1)).toEqual(
      expect.objectContaining({
        muted: true,
        previewEnabled: false,
      }),
    )
    expect(gameMounts.value).toBe(1)
    expect(screen.getByLabelText('下一颗已隐藏')).toBeInTheDocument()
    expect(screen.queryByText('已隐藏')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /交换/ })).not.toBeInTheDocument()
  })

  it('closes settings before showing the restart-only game-over dialog', () => {
    seedReturningPlayer()
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: '设置' }))
    fireEvent.click(screen.getByRole('button', { name: 'test game over' }))

    expect(screen.queryByRole('dialog', { name: '设置' })).not.toBeInTheDocument()
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(screen.getByRole('dialog', { name: '游戏结束' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '再玩一次' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '返回首页' })).not.toBeInTheDocument()
  })

  it('restarts in place with the current score selected and keeps the stored record', () => {
    seedReturningPlayer()
    localStorage.setItem(HIGH_SCORE_KEY, '50')
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'test score 10' }))
    expect(screen.getByRole('button', { name: /本局分数 10/ })).toHaveTextContent('10')
    fireEvent.click(screen.getByRole('button', { name: /本局分数 10/ }))
    expect(screen.getByRole('button', { name: /最高分 50/ })).toHaveTextContent('50')
    fireEvent.click(screen.getByRole('button', { name: 'test game over' }))

    fireEvent.click(screen.getByRole('button', { name: '再玩一次' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /本局分数 0/ })).toHaveTextContent('0')
    expect(localStorage.getItem(HIGH_SCORE_KEY)).toBe('50')
    expect(canvasProps.at(-1)?.restartKey).toBe(1)
  })

  it('forwards granted tilt only while gameplay actions are safe', async () => {
    const view = render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: '跳过教学' }))
    await screen.findByLabelText('气泡星星游戏区域')
    fireEvent.click(screen.getByRole('button', { name: 'test first drop' }))
    await waitFor(() => expect(tiltOptions.at(-1)?.enabled).toBe(true))

    act(() => tiltOptions.at(-1)?.onTilt(Math.PI / 6, 123))
    expect(setGravityTilt).toHaveBeenCalledWith(Math.PI / 6, 123)
    act(() => tiltOptions.at(-1)?.onReset())
    expect(resetGravityTilt).toHaveBeenCalledOnce()

    fireEvent.click(screen.getByRole('button', { name: '设置' }))
    expect(tiltOptions.at(-1)?.enabled).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: '关闭设置' }))
    expect(tiltOptions.at(-1)?.enabled).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'test game over' }))
    expect(tiltOptions.at(-1)?.enabled).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: '再玩一次' }))
    expect(tiltOptions.at(-1)?.enabled).toBe(true)

    phoneLandscape.value = true
    view.rerender(<App />)
    expect(tiltOptions.at(-1)?.enabled).toBe(false)
  })

  it('pauses the mounted game behind settings and phone landscape', () => {
    seedReturningPlayer()
    const view = render(<App />)
    expect(canvasProps.at(-1)?.paused).toBe(false)

    fireEvent.click(screen.getByRole('button', { name: '设置' }))
    expect(canvasProps.at(-1)?.paused).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: '关闭设置' }))
    expect(canvasProps.at(-1)?.paused).toBe(false)

    phoneLandscape.value = true
    view.rerender(<App />)
    expect(screen.getByRole('status')).toHaveTextContent('请旋转手机至竖屏')
    expect(canvasProps.at(-1)?.paused).toBe(true)
  })

  it('updates the visible next star and swaps through the game handle', () => {
    seedReturningPlayer()
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'test generated next star' }))
    expect(
      screen.getByRole('button', {
        name: '交换当前星星与待命星星：湖蓝 · 二阶',
      }),
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /交换当前星星与待命星星/ }))
    expect(swapCurrentAndNext).toHaveBeenCalledOnce()
  })

  it('advances the pipe reveal only for initial and generated updates', () => {
    seedReturningPlayer()
    render(<App />)

    act(() => {
      canvasProps.at(-1)?.onNextStar({ color: 'coral', tier: 1 }, 'initial')
    })
    expect(document.querySelector('.pipe-preview__ball')).toHaveAttribute('data-reveal-id', '1')

    fireEvent.click(screen.getByRole('button', { name: 'test generated next star' }))
    expect(document.querySelector('.pipe-preview__ball')).toHaveAttribute('data-reveal-id', '2')

    fireEvent.click(screen.getByRole('button', { name: 'test swapped next star' }))
    expect(document.querySelector('.pipe-preview__ball')).toHaveAttribute('data-reveal-id', '2')
  })

  it('replays for identical generated stars but not after preview re-enables', () => {
    seedReturningPlayer()
    render(<App />)
    const notifyGenerated = () =>
      act(() => {
        canvasProps.at(-1)?.onNextStar({ color: 'sky', tier: 2 }, 'generated')
      })

    notifyGenerated()
    const firstId = document.querySelector('.pipe-preview__ball')?.getAttribute('data-reveal-id')
    notifyGenerated()
    const secondId = document.querySelector('.pipe-preview__ball')?.getAttribute('data-reveal-id')
    expect(Number(secondId)).toBe(Number(firstId) + 1)

    fireEvent.click(screen.getByRole('button', { name: '设置' }))
    fireEvent.click(screen.getByRole('checkbox', { name: '展示下一个' }))
    fireEvent.click(screen.getByRole('checkbox', { name: '展示下一个' }))
    expect(document.querySelector('.pipe-preview__ball')).toHaveAttribute(
      'data-reveal-id',
      secondId,
    )
  })
})
