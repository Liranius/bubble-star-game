import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GameHUD } from './GameHUD'

afterEach(cleanup)

const createCommonProps = () => ({
  score: 0,
  highScore: 0,
  nextStar: { color: 'grape', tier: 3 } as const,
  motionStatus: 'idle' as const,
  muted: false,
  onToggleMuted: vi.fn(),
  onSwap: vi.fn(),
  onRequestHome: vi.fn(),
})

describe('GameHUD', () => {
  it.each([
    [1, '小'],
    [2, '中'],
    [3, '大'],
  ] as const)('shows tier %s as %s without tier-specific sizing', (tier, label) => {
    render(
      <GameHUD
        {...createCommonProps()}
        difficulty="standard"
        nextStar={{ color: 'grape', tier }}
      />,
    )

    const preview = screen.getByRole('img', {
      name: `下一个：葡萄紫 · ${['', '一阶', '二阶', '三阶'][tier]}（${label}）`,
    })
    expect(preview).toHaveAttribute('data-tier', String(tier))
    expect(preview.style.getPropertyValue('--bubble-size')).toBe('')
    expect(preview.style.getPropertyValue('--mobile-bubble-size')).toBe('')
    expect(screen.getByText(label)).toHaveClass('star-preview__tier')
    expect(preview).not.toHaveStyle({ '--fruit-color': '#a779e9' })
  })

  it('makes the next-star card a swap button in casual mode', () => {
    const props = createCommonProps()
    render(<GameHUD {...props} difficulty="casual" />)

    fireEvent.click(screen.getByRole('button', { name: /交换当前星星与下一个/ }))

    expect(props.onSwap).toHaveBeenCalledOnce()
  })

  it('keeps the next-star card read-only in standard mode', () => {
    const props = createCommonProps()
    render(<GameHUD {...props} difficulty="standard" />)

    expect(screen.queryByRole('button', { name: /交换当前星星/ })).not.toBeInTheDocument()
    expect(screen.getByRole('img', { name: /下一个/ })).toBeInTheDocument()
  })

  it('replaces the hidden preview with an extreme-mode placeholder', () => {
    const props = createCommonProps()
    render(<GameHUD {...props} difficulty="extreme" />)

    expect(screen.getByText('极限模式')).toHaveClass('next-card__mode-label')
    expect(screen.queryByRole('img', { name: /下一个/ })).not.toBeInTheDocument()
  })

  it('uses named SVG sound and home controls without emoji text', () => {
    const props = createCommonProps()
    const view = render(<GameHUD {...props} difficulty="standard" />)

    const soundButton = screen.getByRole('button', { name: '关闭声音' })
    const homeButton = screen.getByRole('button', { name: '返回首页' })
    const soundIcon = soundButton.querySelector('svg')
    expect(soundIcon).toHaveAttribute('viewBox', '0 0 24 24')
    expect(soundIcon).toHaveAttribute('width', '20')
    expect(soundIcon).toHaveAttribute('height', '20')
    expect(soundIcon).toHaveAttribute('aria-hidden', 'true')
    expect(soundIcon?.querySelector('rect')).toHaveAttribute('rx', '6')
    expect(soundIcon?.querySelectorAll('path')).toHaveLength(3)
    const homeIcon = homeButton.querySelector('svg')
    expect(homeIcon).toHaveAttribute('width', '20')
    expect(homeIcon).toHaveAttribute('height', '20')
    expect(view.container.querySelector('.game-hud')?.textContent).not.toMatch(/[\u{1F300}-\u{1FAFF}]/u)

    fireEvent.click(homeButton)
    expect(props.onRequestHome).toHaveBeenCalledOnce()

    view.rerender(<GameHUD {...props} difficulty="standard" muted />)
    expect(screen.getByRole('button', { name: '开启声音' }).querySelectorAll('path')).toHaveLength(2)
  })
})
