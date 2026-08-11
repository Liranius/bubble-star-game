import { render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { SettingsIcon } from './SettingsIcon'

vi.mock('../ui/bubbleStarUiDesign', () => ({
  SETTINGS_ICON_PATH: 'M1 2L3 4Z',
}))

describe('SettingsIcon', () => {
  it('renders the canonical shared path without changing the DOM icon contract', () => {
    const { container } = render(<SettingsIcon size={25} />)
    const svg = container.querySelector('svg')
    const path = container.querySelector('path')
    const circle = container.querySelector('circle')

    expect(svg).toHaveAttribute('viewBox', '0 0 24 24')
    expect(svg).toHaveAttribute('width', '25')
    expect(svg).toHaveAttribute('height', '25')
    expect(svg).toHaveAttribute('aria-hidden', 'true')
    expect(path).toHaveAttribute('d', 'M1 2L3 4Z')
    expect(path).toHaveAttribute('stroke', 'currentColor')
    expect(path).toHaveAttribute('stroke-width', '1.8')
    expect(path).toHaveAttribute('stroke-linejoin', 'round')
    expect(circle).toHaveAttribute('cx', '11.5')
    expect(circle).toHaveAttribute('cy', '11.56')
    expect(circle).toHaveAttribute('r', '2.5')
  })
})
