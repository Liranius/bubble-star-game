import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useLayoutEffect } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PipePreview } from './PipePreview'
import { STAR_COLORS } from '../game/starConfig'
import { getStarGlyphScale } from '../game/starGlyph'

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

const changeableMediaQuery = (initialMatches: boolean) => {
  let matches = initialMatches
  let onchange: ((this: MediaQueryList, event: MediaQueryListEvent) => void) | null = null
  const listeners = new Set<(event: MediaQueryListEvent) => void>()
  const query = {
    get matches() {
      return matches
    },
    media: REDUCED_MOTION_QUERY,
    get onchange() {
      return onchange
    },
    set onchange(listener) {
      onchange = listener
    },
    addListener(listener: (event: MediaQueryListEvent) => void) {
      listeners.add(listener)
    },
    removeListener(listener: (event: MediaQueryListEvent) => void) {
      listeners.delete(listener)
    },
    addEventListener(type: string, listener: EventListener) {
      if (type === 'change') listeners.add(listener as (event: MediaQueryListEvent) => void)
    },
    removeEventListener(type: string, listener: EventListener) {
      if (type === 'change') listeners.delete(listener as (event: MediaQueryListEvent) => void)
    },
    dispatchEvent(event: Event) {
      const changeEvent = event as MediaQueryListEvent
      listeners.forEach((listener) => listener(changeEvent))
      onchange?.call(query as MediaQueryList, changeEvent)
      return !event.defaultPrevented
    },
    setMatches(nextMatches: boolean) {
      matches = nextMatches
      const event = new Event('change') as MediaQueryListEvent
      Object.defineProperties(event, {
        matches: { value: nextMatches },
        media: { value: REDUCED_MOTION_QUERY },
      })
      query.dispatchEvent(event)
    },
    listenerCount: () => listeners.size,
  }
  return query as MediaQueryList & {
    setMatches: (matches: boolean) => void
    listenerCount: () => number
  }
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('PipePreview', () => {
  it('commits a new reveal with its animation class before passive effects', () => {
    const layoutObservations: Array<{ revealId: number; revealing: boolean }> = []
    const onLayout = vi.fn((revealId: number, revealing: boolean) => {
      layoutObservations.push({ revealId, revealing })
    })

    function RevealCommitProbe({ revealId }: { revealId: number }) {
      useLayoutEffect(() => {
        const ball = document.querySelector<HTMLElement>(`[data-reveal-id="${revealId}"]`)
        onLayout(revealId, ball?.classList.contains('pipe-preview__ball--revealing') ?? false)
      }, [revealId])

      return (
        <PipePreview
          nextStar={{ color: 'sky', tier: 2 }}
          showNext
          revealId={revealId}
          onSwap={vi.fn()}
        />
      )
    }

    const view = render(<RevealCommitProbe revealId={1} />)
    expect(layoutObservations.at(-1)).toEqual({
      revealId: 1,
      revealing: false,
    })

    view.rerender(<RevealCommitProbe revealId={2} />)
    expect(layoutObservations.at(-1)).toEqual({
      revealId: 2,
      revealing: true,
    })
  })

  it.each([
    [1, 48, 16],
    [2, 76, 38],
    [3, 108, 54],
  ] as const)(
    'maps tier %s to gameplay diameter %spx and offset %spx',
    (tier, diameter, offset) => {
      const view = render(
        <PipePreview nextStar={{ color: 'grape', tier }} showNext revealId={0} onSwap={vi.fn()} />,
      )
      const ball = view.container.querySelector('.pipe-preview__ball')

      expect(ball).toHaveStyle({
        '--preview-ball-size': `${diameter}px`,
        '--preview-ball-offset': `${offset}px`,
      })
      expect(ball?.querySelector('svg')).toHaveAttribute('viewBox', `0 0 ${diameter} ${diameter}`)
      expect(ball?.querySelector('g')).toHaveAttribute(
        'transform',
        `translate(${diameter / 2} ${diameter / 2}) scale(${getStarGlyphScale(tier)}) rotate(${(-0.37 * 180) / Math.PI})`,
      )
      const layers = ball!.querySelectorAll('g path')
      expect(layers).toHaveLength(3)
      expect(layers[0]).toHaveAttribute('fill', '#d9b8f4')
      expect(layers[1].parentElement).toHaveAttribute('fill', '#a779e9')
      expect(layers[1]).not.toHaveAttribute('fill')
      expect(layers[2]).toHaveAttribute('fill', '#d9b8f4')
      expect(screen.queryByText(/葡萄紫|一阶|二阶|三阶|下一个/)).not.toBeInTheDocument()
    },
  )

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
    expect(view.container.querySelector('.pipe-preview__ball')).toHaveAttribute(
      'aria-hidden',
      'true',
    )
    expect(screen.queryByRole('button', { name: /交换/ })).not.toBeInTheDocument()
    expect(view.container.querySelector('.pipe-preview__glyph')).not.toBeInTheDocument()
    expect(screen.queryByText(/葡萄紫|三阶|已隐藏/)).not.toBeInTheDocument()
  })

  it('shows five different silhouettes and describes each visible pattern after a swap', () => {
    const view = render(
      <PipePreview nextStar={{ color: 'coral', tier: 1 }} showNext revealId={0} onSwap={vi.fn()} />,
    )
    const paths = STAR_COLORS.map(({ id }, index) => {
      view.rerender(
        <PipePreview nextStar={{ color: id, tier: 1 }} showNext revealId={0} onSwap={vi.fn()} />,
      )
      expect(screen.getByRole('button')).toHaveAccessibleDescription(
        ['五角星', '四芒星', '四叶草', '月牙', '星环行星'][index],
      )
      return view.container.querySelector('path')!.getAttribute('d')
    })
    expect(new Set(paths).size).toBe(5)
  })

  it('offers one accessible swap hit target when preview is enabled', () => {
    const onSwap = vi.fn()
    render(
      <PipePreview nextStar={{ color: 'sky', tier: 2 }} showNext revealId={0} onSwap={onSwap} />,
    )

    fireEvent.click(
      screen.getByRole('button', {
        name: '交换当前星星与待命星星：湖蓝 · 二阶',
      }),
    )
    expect(onSwap).toHaveBeenCalledOnce()
  })

  it('stops an active reveal before swapping in a replacement star', () => {
    const onSwap = vi.fn()
    const view = render(
      <PipePreview nextStar={{ color: 'sky', tier: 2 }} showNext revealId={1} onSwap={onSwap} />,
    )
    view.rerender(
      <PipePreview nextStar={{ color: 'sky', tier: 2 }} showNext revealId={2} onSwap={onSwap} />,
    )
    expect(view.container.querySelector('.pipe-preview__ball')).toHaveClass(
      'pipe-preview__ball--revealing',
    )

    fireEvent.click(screen.getByRole('button', { name: /交换当前星星与待命星星/ }))

    expect(onSwap).toHaveBeenCalledOnce()
    expect(view.container.querySelector('.pipe-preview__ball')).not.toHaveClass(
      'pipe-preview__ball--revealing',
    )

    view.rerender(
      <PipePreview nextStar={{ color: 'grape', tier: 3 }} showNext revealId={2} onSwap={onSwap} />,
    )
    expect(view.container.querySelector('.pipe-preview__ball')).not.toHaveClass(
      'pipe-preview__ball--revealing',
    )
  })

  it('animates a new visible reveal id, but not a swap or re-enable', () => {
    const props = {
      nextStar: { color: 'sky', tier: 2 } as const,
      showNext: true,
      revealId: 1,
      onSwap: vi.fn(),
    }
    const view = render(<PipePreview {...props} />)
    expect(view.container.querySelector('.pipe-preview__ball')).not.toHaveClass(
      'pipe-preview__ball--revealing',
    )

    view.rerender(<PipePreview {...props} revealId={2} />)
    expect(view.container.querySelector('.pipe-preview__ball')).toHaveClass(
      'pipe-preview__ball--revealing',
    )

    const ball = view.container.querySelector('.pipe-preview__ball')!
    fireEvent(
      ball,
      new Event('webkitAnimationEnd', {
        bubbles: true,
      }),
    )
    view.rerender(<PipePreview {...props} nextStar={{ color: 'grape', tier: 3 }} revealId={2} />)
    expect(view.container.querySelector('.pipe-preview__ball')).not.toHaveClass(
      'pipe-preview__ball--revealing',
    )

    view.rerender(<PipePreview {...props} showNext={false} revealId={3} />)
    view.rerender(<PipePreview {...props} showNext revealId={3} />)
    expect(view.container.querySelector('.pipe-preview__ball')).not.toHaveClass(
      'pipe-preview__ball--revealing',
    )
  })

  it('tracks runtime reduced motion without replaying the same reveal', () => {
    const mediaQuery = changeableMediaQuery(true)
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => mediaQuery),
    )
    const props = {
      nextStar: { color: 'sky', tier: 2 } as const,
      showNext: true,
      revealId: 1,
      onSwap: vi.fn(),
    }
    const view = render(<PipePreview {...props} />)

    view.rerender(<PipePreview {...props} revealId={2} />)
    expect(view.container.querySelector('.pipe-preview__ball')).not.toHaveClass(
      'pipe-preview__ball--revealing',
    )

    act(() => mediaQuery.setMatches(false))
    expect(view.container.querySelector('.pipe-preview__ball')).not.toHaveClass(
      'pipe-preview__ball--revealing',
    )

    view.rerender(<PipePreview {...props} revealId={3} />)
    expect(view.container.querySelector('.pipe-preview__ball')).toHaveClass(
      'pipe-preview__ball--revealing',
    )

    act(() => mediaQuery.setMatches(true))
    expect(view.container.querySelector('.pipe-preview__ball')).not.toHaveClass(
      'pipe-preview__ball--revealing',
    )

    act(() => mediaQuery.setMatches(false))
    expect(view.container.querySelector('.pipe-preview__ball')).not.toHaveClass(
      'pipe-preview__ball--revealing',
    )
    expect(mediaQuery.listenerCount()).toBe(1)

    view.unmount()
    expect(mediaQuery.listenerCount()).toBe(0)
  })
})
