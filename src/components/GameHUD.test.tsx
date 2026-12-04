import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GameHUD } from './GameHUD'

afterEach(cleanup)

describe('GameHUD', () => {
  it('tracks magnet progress from the run score while showing the high score and inventory', () => {
    const onToggleMergeItem = vi.fn()
    const props = {
      score: 1_375,
      displayedScore: 5_000,
      scoreMode: 'high' as const,
      nextStar: { color: 'coral' as const, tier: 1 as const },
      nextRevealId: 0,
      showNext: true,
      onToggleScore: vi.fn(),
      onSwap: vi.fn(),
      onOpenSettings: vi.fn(),
      onOpenShare: vi.fn(),
      onToggleMergeItem,
    }
    const { rerender } = render(
      <GameHUD {...props} items={{ mergeCount: 2, mergeActive: false, selectedStarId: null }} />,
    )
    const item = screen.getByRole('button', { name: '远距合并，剩余 2 个' })
    expect(item).toHaveAttribute('aria-pressed', 'false')
    expect(item.getAttribute('aria-description')).toContain('再得 375 分获得下一枚磁铁')
    expect(item.querySelector('.hud-item-count')).toHaveTextContent('2')
    expect(item.parentElement).toBe(screen.getByRole('button', { name: '设置' }).parentElement)
    fireEvent.click(item)
    expect(onToggleMergeItem).toHaveBeenCalledOnce()
    rerender(
      <GameHUD {...props} items={{ mergeCount: 2, mergeActive: true, selectedStarId: null }} />,
    )
    expect(item.parentElement?.textContent).toBe('2')
    expect(screen.getByRole('button', { name: /远距合并.*点击取消/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    rerender(
      <GameHUD {...props} items={{ mergeCount: 2, mergeActive: true, selectedStarId: 10 }} />,
    )
    expect(item.parentElement?.textContent).toBe('2')
    rerender(
      <GameHUD
        {...props}
        items={{ mergeCount: 2, mergeActive: false, mergeInFlight: true, selectedStarId: null }}
      />,
    )
    expect(item).toBeDisabled()
    expect(screen.getByRole('button', { name: /交换当前星星/ })).toBeDisabled()
    rerender(
      <GameHUD {...props} items={{ mergeCount: 0, mergeActive: false, selectedStarId: null }} />,
    )
    expect(screen.getByRole('button', { name: /交换当前星星/ })).toBeEnabled()
    expect(item).toBeDisabled()
    expect(item.querySelector('.hud-item-count')).toHaveTextContent('0')
    expect(item.parentElement?.textContent).toBe('0')
    fireEvent.click(item)
    expect(onToggleMergeItem).toHaveBeenCalledOnce()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('shows a compact score, pipe preview, and settings action', () => {
    const onToggleScore = vi.fn()
    const onSwap = vi.fn()
    const onOpenSettings = vi.fn()
    const onOpenShare = vi.fn()
    render(
      <GameHUD
        score={30}
        displayedScore={30}
        scoreMode="current"
        nextStar={{ color: 'grape', tier: 3 }}
        nextRevealId={0}
        showNext
        onToggleScore={onToggleScore}
        onSwap={onSwap}
        onOpenSettings={onOpenSettings}
        onOpenShare={onOpenShare}
      />,
    )

    const score = screen.getByRole('button', {
      name: '本局分数 30，点击查看最高分',
    })
    expect(score).toHaveTextContent('30')
    expect(score).not.toHaveTextContent(/本局|最高/)
    expect(screen.queryByText(/葡萄紫|三阶|下一个/)).not.toBeInTheDocument()
    const swap = screen.getByRole('button', {
      name: '交换当前星星与待命星星：葡萄紫 · 三阶',
    })
    const settings = screen.getByRole('button', { name: '设置' })
    const settingsFace = settings.querySelector('.hud-settings-button__face')
    expect(settingsFace).toBeInTheDocument()
    expect(settingsFace?.querySelector('svg')).toHaveAttribute('width', '25')
    fireEvent.click(score)
    fireEvent.click(swap)
    const share = screen.getByRole('button', { name: '分享游戏' })
    expect(share.nextElementSibling).toBe(settings)
    fireEvent.click(share)
    expect(onOpenShare).toHaveBeenCalledWith(share)
    fireEvent.click(settings)
    expect(onToggleScore).toHaveBeenCalledOnce()
    expect(onSwap).toHaveBeenCalledOnce()
    expect(onOpenSettings).toHaveBeenCalledOnce()
  })

  it('hides all next-star information and disables swap', () => {
    render(
      <GameHUD
        score={0}
        displayedScore={0}
        scoreMode="current"
        nextStar={{ color: 'grape', tier: 3 }}
        nextRevealId={0}
        showNext={false}
        onToggleScore={vi.fn()}
        onSwap={vi.fn()}
        onOpenSettings={vi.fn()}
        onOpenShare={vi.fn()}
      />,
    )

    expect(screen.getByLabelText('下一颗已隐藏')).toBeInTheDocument()
    expect(screen.queryByText(/葡萄紫|三阶|已隐藏/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /交换/ })).not.toBeInTheDocument()
  })
})
