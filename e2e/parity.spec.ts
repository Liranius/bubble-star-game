import { expect, test, type Locator } from '@playwright/test'
import { calculateBubbleStarUiLayout, type Rect } from '../src/ui/bubbleStarUiLayout'
import { HAS_STARTED_KEY, TUTORIAL_SEEN_KEY } from '../src/game/visitStorage'

async function expectBounds(locator: Locator, expected: Rect) {
  await expect(locator).toBeVisible()
  await expect
    .poll(async () => {
      const box = await locator.boundingBox()
      if (!box) return Infinity
      return Math.max(
        ...(['x', 'y', 'width', 'height'] as const).map((key) =>
          Math.abs(box[key] - expected[key]),
        ),
      )
    })
    .toBeLessThan(1)
}

test('matches the mini game board, controls and safe areas after viewport changes', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(
    (keys) => keys.forEach((key) => localStorage.setItem(key, '1')),
    [HAS_STARTED_KEY, TUTORIAL_SEEN_KEY],
  )
  await page.goto('./')
  const board = page.getByLabel('气泡星星游戏区域')
  await expect(board).toBeVisible()
  for (const [width, height, top, bottom] of [
    [320, 568, 0, 0],
    [375, 667, 0, 0],
    [390, 844, 47, 34],
    [900, 800, 0, 0],
  ]) {
    await page.setViewportSize({ width, height })
    await page.locator('main').evaluate(
      (node, [t, b]) => {
        node.style.setProperty('--inset-top', t + 'px')
        node.style.setProperty('--inset-bottom', b + 'px')
        window.dispatchEvent(new Event('resize'))
      },
      [top, bottom],
    )
    const layout = calculateBubbleStarUiLayout({
      width,
      height,
      safeInsets: { top, bottom, left: 0, right: 0 },
      topReserved: top ? top + 44 : 0,
    })
    await expectBounds(board, layout.board)
    await expectBounds(page.getByRole('button', { name: /^本局分数/ }), layout.score)
    await expectBounds(page.getByRole('button', { name: /交换当前星星/ }), layout.swapButton)
    await expectBounds(page.getByRole('button', { name: /远距合并/ }), layout.mergeItemButton)
    await expectBounds(
      page.getByRole('button', { name: '设置', exact: true }),
      layout.settingsButton,
    )
    await expectBounds(page.getByRole('button', { name: '分享游戏' }), {
      ...layout.settingsButton,
      x: layout.settingsButton.x - layout.settingsButton.width - 4,
    })
    await expectBounds(page.locator('.pipe-preview'), layout.pipe)
    const preview = page.locator('.pipe-preview__ball')
    expect(
      await preview.evaluate((ball) => {
        const rect = ball.getBoundingClientRect()
        const target = document.elementFromPoint(rect.x + rect.width / 2, rect.bottom - 4)
        return target?.closest('button')?.classList.contains('pipe-preview__swap')
      }),
    ).toBe(true)
  }
})

const gameUrl = process.env.PUBLIC_GAME_URL || 'http://127.0.0.1:4174/bubble-star-game/'

test('system sharing uses the canonical URL and cancellation leaves the dialog usable', async ({
  page,
}) => {
  await page.addInitScript(() => {
    let cancelled = false
    Object.defineProperty(navigator, 'share', {
      value: async (data: ShareData) => {
        if (!cancelled) {
          cancelled = true
          throw new DOMException('cancelled', 'AbortError')
        }
        document.body.dataset.shared = JSON.stringify(data)
      },
    })
  })
  await page.goto('./?source=test#game')
  await page.getByRole('button', { name: '跳过教学' }).click()
  const trigger = page.getByRole('button', { name: '分享游戏' })
  await trigger.click()
  const dialog = page.getByRole('dialog', { name: '分享游戏' })
  const share = dialog.getByRole('button', { name: '分享链接' })
  await share.click()
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('status')).toHaveCount(0)
  await share.click()
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('body')).toHaveAttribute(
    'data-shared',
    JSON.stringify({
      title: '气泡星星｜倾斜手机，让气泡滚起来',
      text: '拖动瞄准，松手投放。让图案和大小相同的气泡相遇，看看你能连续合成几次！',
      url: gameUrl,
    }),
  )
  await expect(trigger).toBeFocused()
})

test('the installed app and covers remain available offline with manual sharing', async ({
  page,
  context,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: undefined })
    Object.defineProperty(navigator, 'clipboard', { value: undefined })
  })
  await page.goto('./')
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await context.setOffline(true)
  await page.reload()
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
    'content',
    (process.env.PUBLIC_GAME_URL || '/bubble-star-game/') + 'share-social.jpg',
  )
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute(
    'content',
    'summary_large_image',
  )
  await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute(
    'content',
    (process.env.PUBLIC_GAME_URL || '/bubble-star-game/') + 'share-social.jpg',
  )
  await expect(page.getByLabel('新手教学棋盘')).toBeVisible()
  await page.getByRole('button', { name: '跳过教学' }).click()
  await page.getByRole('button', { name: '分享游戏' }).click()
  await expect(page.getByRole('img', { name: /分享封面/ })).toHaveJSProperty('complete', true)
  await expect(page.getByRole('button', { name: '分享链接' })).toHaveCount(0)
  await page.getByRole('button', { name: '复制游戏链接' }).click()
  await expect(page.getByLabel('游戏链接', { exact: true })).toHaveValue(gameUrl)
  await page.getByRole('button', { name: '复制文案和链接' }).click()
  const manual = await page.getByLabel('发布文案和链接').inputValue()
  expect(manual).toContain('倾斜手机')
  expect(manual).toContain(gameUrl)
  await page.getByRole('button', { name: '竖版海报' }).click()
  await expect(page.getByRole('button', { name: '分享图片' })).toHaveCount(0)
  const download = page.waitForEvent('download')
  await page.getByRole('link', { name: '保存图片' }).click()
  expect((await download).suggestedFilename()).toBe('气泡星星-竖版海报.jpg')
  for (const [mode, width] of [
    ['链接卡片', 1200],
    ['竖版海报', 1080],
    ['方形封面', 900],
  ] as const) {
    await page.getByRole('button', { name: mode }).click()
    const image = page.getByRole('dialog').locator('img')
    await expect(image).toHaveJSProperty('naturalWidth', width)
  }
  await page.keyboard.press('Escape')
  await page.reload()
  await expect(page.getByLabel('气泡星星游戏区域')).toBeVisible()
})

test('shares the selected image without mixing a link into the attachment', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', {
      value: ({ files }: ShareData) => files?.length === 1,
    })
    Object.defineProperty(navigator, 'share', {
      value: async (data: ShareData) => {
        const file = data.files![0]
        const bitmap = await createImageBitmap(file)
        document.body.dataset.picture = JSON.stringify([
          Object.keys(data),
          file.type,
          bitmap.width,
          bitmap.height,
        ])
        bitmap.close()
      },
    })
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (value: string) => {
          document.body.dataset.post = value
        },
      },
    })
  })
  await page.goto('./?from=preview#test')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('跳过教学').click()
  for (const [mode, mime, width, height] of [
    ['竖版海报', 'image/jpeg', 1080, 1350],
    ['方形封面', 'image/png', 900, 900],
  ] as const) {
    await button('分享游戏').click()
    await button(mode).click()
    await button('复制文案和链接').click()
    await expect(page.getByRole('dialog').getByRole('status')).toHaveText('文案和链接已复制')
    const text = await page.locator('body').getAttribute('data-post')
    expect(text?.split('\n').at(-1)).toBe(gameUrl)
    await button('分享图片').click()
    await expect(page.locator('body')).toHaveAttribute(
      'data-picture',
      JSON.stringify([['files'], mime, width, height]),
    )
    await expect(page.getByRole('dialog')).toHaveCount(0)
  }
})
