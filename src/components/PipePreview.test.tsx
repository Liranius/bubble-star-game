import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PipePreview } from './PipePreview'

afterEach(cleanup)

describe('PipePreview', () => {
  it.each([
    [1, '30px'],
    [2, '40px'],
    [3, '50px'],
  ] as const)('maps tier %s to a normalized %s ball', (tier, size) => {
    const view = render(
      <PipePreview
        nextStar={{ color: 'grape', tier }}
        showNext
        revealId={0}
        onSwap={vi.fn()}
      />,
    )

    expect(view.container.querySelector('.pipe-preview__ball')).toHaveStyle({
      '--preview-ball-size': size,
    })
    expect(screen.queryByText(/葡萄紫|一阶|二阶|三阶|下一个/)).not.toBeInTheDocument()
  })

  it('keeps an empty non-interactive pipe without leaking hidden star data', () => {
    const view = render(
      <PipePreview
        nextStar={{ color: 'grape', tier: 3 }}
        showNext={false}
        revealId={4}
        onSwap={vi.fn()}
      />,
    )

    expect(view.container.querySelector('.pipe-preview__stem')).toBeInTheDocument()
    expect(view.container.querySelector('.pipe-preview__mouth')).toBeInTheDocument()
    expect(view.container.querySelector('.pipe-preview__ball')).toHaveAttribute('aria-hidden', 'true')
    expect(screen.queryByRole('button', { name: /交换/ })).not.toBeInTheDocument()
    expect(screen.queryByText(/葡萄紫|三阶|已隐藏/)).not.toBeInTheDocument()
  })

  it('offers one accessible swap hit target when preview is enabled', () => {
    const onSwap = vi.fn()
    render(
      <PipePreview
        nextStar={{ color: 'sky', tier: 2 }}
        showNext
        revealId={0}
        onSwap={onSwap}
      />,
    )

    fireEvent.click(screen.getByRole('button', {
      name: '交换当前星星与待命星星：湖蓝 · 二阶',
    }))
    expect(onSwap).toHaveBeenCalledOnce()
  })

  it('animates a new visible reveal id, but not a swap or re-enable', () => {
    const props = {
      nextStar: { color: 'sky', tier: 2 } as const,
      showNext: true,
      revealId: 1,
      onSwap: vi.fn(),
    }
    const view = render(<PipePreview {...props} />)
    expect(view.container.querySelector('.pipe-preview__ball'))
      .not.toHaveClass('pipe-preview__ball--revealing')

    view.rerender(<PipePreview {...props} revealId={2} />)
    expect(view.container.querySelector('.pipe-preview__ball'))
      .toHaveClass('pipe-preview__ball--revealing')

    const ball = view.container.querySelector('.pipe-preview__ball')!
    fireEvent(ball, new Event('webkitAnimationEnd', {
      bubbles: true,
    }))
    view.rerender(
      <PipePreview
        {...props}
        nextStar={{ color: 'grape', tier: 3 }}
        revealId={2}
      />,
    )
    expect(view.container.querySelector('.pipe-preview__ball'))
      .not.toHaveClass('pipe-preview__ball--revealing')

    view.rerender(<PipePreview {...props} showNext={false} revealId={3} />)
    view.rerender(<PipePreview {...props} showNext revealId={3} />)
    expect(view.container.querySelector('.pipe-preview__ball'))
      .not.toHaveClass('pipe-preview__ball--revealing')
  })
})
