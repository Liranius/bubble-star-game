import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { GameHUD } from './GameHUD'

describe('GameHUD', () => {
  it.each([
    [1, '小', '28px', '24px'],
    [2, '中', '36px', '38px'],
    [3, '大', '44px', '54px'],
  ] as const)('shows tier %s as %s', (tier, label, mobileSize, desktopSize) => {
    render(
      <GameHUD
        score={0}
        highScore={0}
        nextStar={{ color: 'grape', tier }}
        muted={false}
        onToggleMuted={vi.fn()}
      />,
    )

    const preview = screen.getByRole('img', {
      name: `下一个：葡萄紫 · ${['', '一阶', '二阶', '三阶'][tier]}（${label}）`,
    })
    expect(preview).toHaveAttribute('data-tier', String(tier))
    expect(preview).toHaveStyle({
      '--bubble-size': desktopSize,
      '--mobile-bubble-size': mobileSize,
    })
    expect(screen.getByText(label)).toHaveClass('star-preview__tier')
    expect(preview).not.toHaveStyle({ '--fruit-color': '#a779e9' })
  })
})
