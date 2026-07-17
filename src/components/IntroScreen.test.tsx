import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { IntroScreen } from './IntroScreen'

describe('IntroScreen', () => {
  it('presents the game instructions and starts once', () => {
    const onStart = vi.fn()
    render(<IntroScreen onStart={onStart} />)

    expect(screen.getByRole('heading', { name: '气泡星星' })).toBeInTheDocument()
    expect(screen.getByText('星光碰碰乐')).toBeInTheDocument()
    expect(screen.getByText('移动位置，点击投放，同色同阶星星即可合成')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '开始游戏' }))
    expect(onStart).toHaveBeenCalledOnce()
  })
})
