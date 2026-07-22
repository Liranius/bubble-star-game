import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { IntroScreen } from './IntroScreen'

afterEach(cleanup)

describe('IntroScreen', () => {
  it('shows the score, settings, instructions, and start action', () => {
    const onOpenSettings = vi.fn()
    const onStart = vi.fn()
    render(
      <IntroScreen
        highScore={42}
        starting={false}
        onOpenSettings={onOpenSettings}
        onStart={onStart}
      />,
    )

    expect(screen.getByRole('heading', { name: '气泡星星' })).toBeInTheDocument()
    expect(screen.getByText('星光碰碰乐')).toBeInTheDocument()
    expect(screen.getByText('移动位置，点击投放，同色同阶星星即可合成')).toBeInTheDocument()
    expect(screen.getByText('历史最高分')).toHaveTextContent('42')
    expect(screen.queryByText(/难度|排行榜|音效：/)).not.toBeInTheDocument()

    const settingsButton = screen.getByRole('button', { name: '设置' })
    expect(settingsButton.querySelector('svg')).toHaveAttribute('viewBox', '0 0 24 24')
    fireEvent.click(settingsButton)
    fireEvent.click(screen.getByRole('button', { name: '开始游戏' }))
    expect(onOpenSettings).toHaveBeenCalledOnce()
    expect(onStart).toHaveBeenCalledOnce()
  })

  it('exposes the starting state', () => {
    render(
      <IntroScreen
        highScore={0}
        starting
        onOpenSettings={vi.fn()}
        onStart={vi.fn()}
      />,
    )

    expect(screen.getByRole('button', { name: '正在准备…' })).toBeDisabled()
  })
})
