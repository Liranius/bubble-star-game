import { expect, test } from '@playwright/test'

test('a new player can start the game and return to the board after a refresh', async ({
  page,
}) => {
  const pageErrors: string[] = []
  page.on('pageerror', (error) => pageErrors.push(error.message))

  await page.goto('./')
  await expect(page.getByRole('heading', { name: '气泡星星' })).toBeVisible()
  await page.getByRole('button', { name: '开始游戏' }).click()
  const board = page.getByLabel('气泡星星游戏区域')
  await expect(board).toBeVisible()
  await page.getByRole('button', { name: '设置', exact: true }).click()
  await expect(page.getByRole('dialog', { name: '设置' })).toBeVisible()
  await page.getByRole('button', { name: '关闭设置' }).click()
  await page.reload()
  await expect(board).toBeVisible()
  expect(pageErrors).toEqual([])
})
