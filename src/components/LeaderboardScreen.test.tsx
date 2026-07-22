import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LeaderboardScreen } from './LeaderboardScreen'

afterEach(cleanup)

describe('LeaderboardScreen', () => {
  it('sorts descending and uses the stable tie order', () => {
    render(
      <LeaderboardScreen
        highScores={{ casual: 90, standard: 40, extreme: 40 }}
        onBack={vi.fn()}
      />,
    )
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      expect.stringContaining('休闲90'),
      expect.stringContaining('标准40'),
      expect.stringContaining('极限40'),
    ])
  })

  it('returns to the home screen', () => {
    const onBack = vi.fn()
    render(
      <LeaderboardScreen
        highScores={{ casual: 0, standard: 0, extreme: 0 }}
        onBack={onBack}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: '返回首页' }))
    expect(onBack).toHaveBeenCalledOnce()
  })
})
