import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GameHUD } from './GameHUD'

afterEach(cleanup)

describe('GameHUD', () => {
  it('shows one score, side-by-side preview content, and one settings action', () => {
    const onSwap = vi.fn()
    const onOpenSettings = vi.fn()
    render(
      <GameHUD
        displayedScore={80}
        nextStar={{ color: 'grape', tier: 3 }}
        showNext
        onSwap={onSwap}
        onOpenSettings={onOpenSettings}
      />,
    )

    expect(screen.getAllByText('最高分')).toHaveLength(1)
    expect(screen.queryByText('下一个')).not.toBeInTheDocument()
    expect(screen.getByText('葡萄紫 · 三阶')).toBeInTheDocument()
    const swap = screen.getByRole('button', { name: /交换当前星星与待命星星/ })
    const settings = screen.getByRole('button', { name: '设置' })
    expect(settings.querySelector('svg')).toHaveAttribute('viewBox', '0 0 24 24')
    fireEvent.click(swap)
    fireEvent.click(settings)
    expect(onSwap).toHaveBeenCalledOnce()
    expect(onOpenSettings).toHaveBeenCalledOnce()
  })

  it('hides all next-star information and disables swap', () => {
    render(
      <GameHUD
        displayedScore={0}
        nextStar={{ color: 'grape', tier: 3 }}
        showNext={false}
        onSwap={vi.fn()}
        onOpenSettings={vi.fn()}
      />,
    )

    expect(screen.getByText('已隐藏')).toBeInTheDocument()
    expect(screen.queryByText(/葡萄紫|三阶/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /交换/ })).not.toBeInTheDocument()
  })
})
