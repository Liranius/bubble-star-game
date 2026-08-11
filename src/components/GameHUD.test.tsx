import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GameHUD } from './GameHUD'

afterEach(cleanup)

describe('GameHUD', () => {
  it('shows a compact score, pipe preview, and settings action', () => {
    const onSwap = vi.fn()
    const onOpenSettings = vi.fn()
    render(
      <GameHUD
        displayedScore={80}
        nextStar={{ color: 'grape', tier: 3 }}
        nextRevealId={0}
        showNext
        onSwap={onSwap}
        onOpenSettings={onOpenSettings}
      />,
    )

    expect(screen.queryByText('最高分')).not.toBeInTheDocument()
    expect(screen.getByLabelText('最高分 80')).toHaveTextContent('80')
    expect(screen.queryByText(/葡萄紫|三阶|下一个/)).not.toBeInTheDocument()
    const swap = screen.getByRole('button', {
      name: '交换当前星星与待命星星：葡萄紫 · 三阶',
    })
    const settings = screen.getByRole('button', { name: '设置' })
    const settingsFace = settings.querySelector('.hud-settings-button__face')
    expect(settingsFace).toBeInTheDocument()
    expect(settingsFace?.querySelector('svg')).toHaveAttribute('width', '25')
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
        nextRevealId={0}
        showNext={false}
        onSwap={vi.fn()}
        onOpenSettings={vi.fn()}
      />,
    )

    expect(screen.getByLabelText('下一颗已隐藏')).toBeInTheDocument()
    expect(screen.queryByText(/葡萄紫|三阶|已隐藏/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /交换/ })).not.toBeInTheDocument()
  })
})
