import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GameHUD } from './GameHUD'

afterEach(cleanup)

describe('GameHUD', () => {
  it('shows a compact score, pipe preview, and settings action', () => {
    const onToggleScore = vi.fn()
    const onSwap = vi.fn()
    const onOpenSettings = vi.fn()
    render(
      <GameHUD
        displayedScore={30}
        scoreMode="current"
        nextStar={{ color: 'grape', tier: 3 }}
        nextRevealId={0}
        showNext
        onToggleScore={onToggleScore}
        onSwap={onSwap}
        onOpenSettings={onOpenSettings}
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
    fireEvent.click(settings)
    expect(onToggleScore).toHaveBeenCalledOnce()
    expect(onSwap).toHaveBeenCalledOnce()
    expect(onOpenSettings).toHaveBeenCalledOnce()
  })

  it('hides all next-star information and disables swap', () => {
    render(
      <GameHUD
        displayedScore={0}
        scoreMode="current"
        nextStar={{ color: 'grape', tier: 3 }}
        nextRevealId={0}
        showNext={false}
        onToggleScore={vi.fn()}
        onSwap={vi.fn()}
        onOpenSettings={vi.fn()}
      />,
    )

    expect(screen.getByLabelText('下一颗已隐藏')).toBeInTheDocument()
    expect(screen.queryByText(/葡萄紫|三阶|已隐藏/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /交换/ })).not.toBeInTheDocument()
  })
})
