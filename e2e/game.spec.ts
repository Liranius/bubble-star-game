import assert from 'node:assert/strict'
import { expect, test } from '@playwright/test'

test('a small-screen player can resume after a reload or confirm a fresh game', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.addInitScript(() => localStorage.setItem('bubble-star:tutorial-seen:v1', '1'))
  await page.goto('./')
  const board = page.getByLabel('气泡星星游戏区域')
  await board.click()
  const saved = () => page.evaluate(() => localStorage.getItem('bubble-star:run:v1'))
  await expect.poll(saved).not.toBeNull()
  await page.reload()
  const resume = page.getByRole('dialog', { name: '发现未完成的对局' })
  await expect(resume).toBeVisible()
  await resume.getByRole('button', { name: '重新开始' }).click()
  await page.getByRole('button', { name: '取消' }).click()
  await resume.getByRole('button', { name: '继续游戏' }).click()
  await expect(resume).toHaveCount(0)
  await expect(board).toBeVisible()
  await page.reload()
  await resume.getByRole('button', { name: '重新开始' }).click()
  await page.getByRole('button', { name: '确认重开' }).click()
  await expect.poll(saved).toBeNull()
  await page.reload()
  await expect(board).toBeVisible()
  await expect(resume).toHaveCount(0)
})

test('a new player can start the game and return to the board after a refresh', async ({
  page,
}) => {
  const pageErrors: string[] = []
  page.on('pageerror', (error) => pageErrors.push(error.message))

  await page.goto('./')
  await expect(page.getByRole('button', { name: '开始游戏' })).toHaveCount(0)
  const practice = page.getByLabel('新手教学棋盘')
  await expect(practice).toBeVisible()
  await practice.click()
  await expect(page.getByRole('status')).toContainText('点击顶部管道')
  await page.getByRole('button', { name: /交换当前星星/ }).click()
  await expect(page.getByRole('status')).toContainText('瞄准刚才那颗')
  await practice.click()
  await expect(page.getByRole('status')).toContainText('得分越高，获得的磁铁就越多')
  await page.getByRole('button', { name: '试试磁铁' }).click()
  await page.getByRole('button', { name: /远距合并，剩余 1 个/ }).click()
  await expect(page.getByRole('status')).toContainText('这颗气泡会留在原地')
  const bounds = await practice.boundingBox()
  assert(bounds, 'Missing tutorial board')
  const selectBubble = (x: number) =>
    practice.click({
      position: { x: (bounds.width * x) / 420, y: (bounds.height * 602) / 640 },
    })
  await selectBubble(86)
  await expect(page.getByRole('status')).toContainText('它会被吸到第一颗气泡的位置')
  await selectBubble(334)
  await expect(page.getByRole('status')).toContainText('倾斜手机，让气泡滚动')
  await page.getByRole('button', { name: '下一步' }).click()
  await expect(page.getByRole('status')).toContainText('右下角的齿轮')
  await page.getByRole('button', { name: '设置', exact: true }).click()
  const preview = page.getByRole('checkbox', { name: '展示下一个' })
  await expect(preview).toBeChecked()
  await expect(page.getByRole('status')).toContainText('提前知道下一颗，就能规划落点')
  await page.getByText('展示下一个', { exact: true }).click()
  await expect(preview).not.toBeChecked()
  await expect(page.getByRole('status')).toContainText('看不到下一颗，也无法交换气泡')
  await expect(page.getByRole('status')).toContainText('每次投放都更考验你的判断！')
  await expect(page.locator('.pipe-preview__glyph')).toHaveCount(0)
  await page.getByRole('button', { name: '下一步' }).click()
  await expect(page.getByRole('status')).toContainText('留意危险线')
  await page.getByRole('button', { name: '开始挑战' }).click()
  const board = page.getByLabel('气泡星星游戏区域')
  await expect(board).toBeVisible()
  await page.getByRole('button', { name: '设置', exact: true }).click()
  await expect(page.getByRole('dialog', { name: '设置' })).toBeVisible()
  await expect(preview).toBeChecked()
  await page.getByRole('button', { name: '新手教学' }).click()
  await expect(practice).toBeVisible()
  await page.getByRole('button', { name: '跳过教学' }).click()
  await expect(page.getByRole('status')).toContainText('设置 → 新手教学')
  await expect(board).toBeVisible()
  await page.reload()
  await expect(board).toBeVisible()
  await expect(practice).toHaveCount(0)
  expect(pageErrors).toEqual([])
})

test('a returning player can skip the unread tutorial locally even when preview is off', async ({
  page,
}) => {
  await page.goto('./')
  await page.evaluate(() => {
    localStorage.setItem('bubble-star:has-started:v1', '1')
    localStorage.setItem(
      'bubble-star:settings:v2',
      JSON.stringify({ showNext: false, soundEnabled: false }),
    )
  })
  await page.reload()
  const practice = page.getByLabel('新手教学棋盘')
  await practice.click()
  await page.getByRole('button', { name: /交换当前星星/ }).click()
  await page.reload()
  await expect(practice).toBeVisible()
  await page.getByRole('button', { name: '跳过教学' }).click()
  await expect(page.getByRole('status')).toContainText('设置 → 新手教学')
  await page.reload()
  await expect(page.getByLabel('气泡星星游戏区域')).toBeVisible()
  await expect(practice).toHaveCount(0)
  await expect(page.getByRole('button', { name: /交换当前星星/ })).toHaveCount(0)
})
