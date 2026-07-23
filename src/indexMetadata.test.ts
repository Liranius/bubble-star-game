import { describe, expect, it } from 'vitest'
import indexHtml from '../index.html?raw'

describe('index metadata', () => {
  it('declares the mobile layout viewport', () => {
    expect(indexHtml).toContain(
      '<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">',
    )
  })

  it('declares an inline favicon', () => {
    expect(indexHtml).toContain('<link rel="icon" href="data:,">')
  })
})
