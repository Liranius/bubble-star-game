import { describe, expect, it } from 'vitest'
import indexHtml from '../index.html?raw'

describe('index metadata', () => {
  it('declares the mobile layout viewport', () => {
    expect(indexHtml).toContain(
      '<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">',
    )
  })

  it('matches browser chrome to the page background', () => {
    const document = new DOMParser().parseFromString(indexHtml, 'text/html')
    const themeColor = document.querySelector('meta[name="theme-color"]')

    expect(themeColor).not.toBeNull()
    expect(themeColor?.getAttribute('content')).toBe('#eef3ff')
  })

  it('declares base-aware PWA icons', () => {
    const document = new DOMParser().parseFromString(indexHtml, 'text/html')
    Object.defineProperty(document, 'defaultView', { value: window })
    expect(document.querySelector('link[rel="icon"][type="image/svg+xml"]')).toHaveAttribute(
      'href',
      '%BASE_URL%pwa-icon.svg',
    )
    expect(document.querySelector('link[rel="icon"][sizes="48x48"]')).toHaveAttribute(
      'href',
      '%BASE_URL%favicon.ico',
    )
    expect(document.querySelector('link[rel="apple-touch-icon"]')).toHaveAttribute(
      'href',
      '%BASE_URL%apple-touch-icon-180x180.png',
    )
  })
})
