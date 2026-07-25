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

  it('declares an inline favicon', () => {
    expect(indexHtml).toContain('<link rel="icon" href="data:,">')
  })
})
