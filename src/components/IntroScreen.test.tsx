import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { IntroScreen } from './IntroScreen'

afterEach(cleanup)

describe('IntroScreen', () => {
  it('presents the home controls and invokes their callbacks', () => {
    const onCycleDifficulty = vi.fn()
    const onToggleMuted = vi.fn()
    const onOpenLeaderboard = vi.fn()
    const onStart = vi.fn()
    render(
      <IntroScreen
        difficulty="standard"
        muted={false}
        starting={false}
        onCycleDifficulty={onCycleDifficulty}
        onToggleMuted={onToggleMuted}
        onOpenLeaderboard={onOpenLeaderboard}
        onStart={onStart}
      />,
    )

    expect(screen.getByRole('heading', { name: '气泡星星' })).toBeInTheDocument()
    expect(screen.getByText('星光碰碰乐')).toBeInTheDocument()
    expect(screen.getByText('移动位置，点击投放，同色同阶星星即可合成')).toBeInTheDocument()
    expect(screen.getByText('显示下一颗和瞄准线，不支持交换或摇晃')).toBeInTheDocument()

    const buttons = screen.getAllByRole('button')
    expect(buttons.map((button) => button.textContent)).toEqual([
      '难度：标准',
      '音效：开',
      '排行榜',
      '开始游戏',
    ])

    const soundIcon = screen.getByRole('button', { name: '音效：开' }).querySelector('svg')
    expect(soundIcon).toHaveAttribute('width', '20')
    expect(soundIcon).toHaveAttribute('height', '20')

    buttons.forEach((button) => fireEvent.click(button))
    expect(onCycleDifficulty).toHaveBeenCalledOnce()
    expect(onToggleMuted).toHaveBeenCalledOnce()
    expect(onOpenLeaderboard).toHaveBeenCalledOnce()
    expect(onStart).toHaveBeenCalledOnce()
  })

  it('updates the difficulty explanation and exposes the starting state', () => {
    const props = {
      muted: true,
      onCycleDifficulty: vi.fn(),
      onToggleMuted: vi.fn(),
      onOpenLeaderboard: vi.fn(),
      onStart: vi.fn(),
    }
    const view = render(<IntroScreen {...props} difficulty="standard" starting={false} />)

    view.rerender(<IntroScreen {...props} difficulty="extreme" starting />)

    expect(screen.getByText('隐藏下一颗和瞄准线')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '音效：关' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '正在准备…' })).toBeDisabled()
  })
})
