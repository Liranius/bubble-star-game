import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { GameHUD } from './GameHUD'

describe('GameHUD', () => {
  it('shows an accessible tier-three bubble star preview', () => {
    render(
      <GameHUD
        score={0}
        highScore={0}
        nextStar={{ color: 'grape', tier: 3 }}
        muted={false}
        onToggleMuted={vi.fn()}
      />,
    )

    expect(screen.getByText('葡萄紫 · 三阶')).toBeInTheDocument()
    const preview = screen.getByRole('img', { name: '下一个：葡萄紫 · 三阶' })
    expect(preview).toHaveClass('star-preview')
    expect(preview).toHaveAttribute('data-tier', '3')
    expect(preview).toHaveStyle({
      '--star-fill': '#a779e9',
      '--star-accent': '#6841a7',
      '--bubble-size': '46px',
    })
    expect(preview).not.toHaveStyle({ '--fruit-color': '#a779e9' })
  })
})
