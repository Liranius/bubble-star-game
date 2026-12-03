// Run node scripts/render-share-covers.mjs from the repository root with Playwright Chromium.
// Keep rendering offline so the game only ships the two PNGs.
import { writeFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'
import { build } from 'vite'
import { STAR_TIERS } from '../src/game/starConfig.ts'

function renderCovers(tiers) {
  const canvas = globalThis.document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  function backdrop(width, height, from, to) {
    canvas.width = width
    canvas.height = height
    const gradient = ctx.createLinearGradient(0, 0, width, height)
    gradient.addColorStop(0, from)
    gradient.addColorStop(1, to)
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, width, height)
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
  }
  function light(x, y, radius, color) {
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius)
    gradient.addColorStop(0, color)
    gradient.addColorStop(1, color + '00')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }
  function stroke(data, color, width) {
    ctx.lineWidth = width
    ctx.strokeStyle = color
    ctx.stroke(new globalThis.Path2D(data))
  }
  function dot(x, y, r, color) {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(x, y, r, 0, 2 * Math.PI)
    ctx.fill()
  }
  function sparkle(x, y, size, color, inner, angle = 0.18) {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(angle)
    ctx.scale(0.72, 1)
    function star(r, fill) {
      ctx.fillStyle = fill
      ctx.beginPath()
      ctx.moveTo(0, -r)
      for (let i = 0; i < 4; i++) {
        ctx.quadraticCurveTo(0, 0, r, 0)
        ctx.rotate(Math.PI / 2)
      }
      ctx.fill()
    }
    star(size, color)
    if (inner) star(size * 0.75, inner)
    ctx.restore()
  }
  function bubble(x, y, radius, color, tier, angle = 0) {
    const scale = radius / tiers.find((t) => t.tier === tier).radius
    ctx.save()
    ctx.lineCap = 'butt'
    ctx.translate(x, y)
    ctx.rotate(angle)
    globalThis.game.drawBubbleStar(ctx, 0, 0, { color, tier }, 0, 1, scale)
    ctx.restore()
  }
  function title() {
    ctx.save()
    ctx.font = '900 102px "Microsoft YaHei", "Noto Sans CJK SC", sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const letters = [
      [115, 149, -0.12],
      [217, 146, -0.02],
      [321, 138, -0.09],
      [418, 139, 0.035],
    ]
    for (const [offset, width, paint] of [
      [7, 15, '#afa4bf'],
      [0, 15, '#fffdf0'],
      [0, 0, null],
    ]) {
      letters.forEach(([x, y, angle], i) => {
        ctx.save()
        ctx.translate(x, y + offset)
        ctx.rotate(angle)
        const letter = '气泡星星'[i]
        if (width) {
          ctx.strokeStyle = paint
          ctx.lineWidth = width
          ctx.strokeText(letter, 0, 0)
        } else {
          ctx.fillStyle = i < 2 ? '#334064' : '#514b91'
          ctx.fillText(letter, 0, 0)
        }
        ctx.restore()
      })
    }
    ctx.restore()
  }

  function friend() {
    backdrop(1000, 800, '#fff9e9', '#dbeefc')
    light(165, 160, 675, '#fff8eb')
    light(680, -80, 550, '#fff1e3')
    light(0, 814, 394, '#ffd3af')
    light(790, 620, 467, '#d3efff')
    light(320, 385, 518, '#fff8ef')
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, 0, 1000, 800)
    for (const [x, y] of [
      [330, 513],
      [659, 397],
    ]) {
      ctx.moveTo(x + 170, y)
      ctx.arc(x, y, 170, 0, 2 * Math.PI)
    }
    ctx.clip('evenodd')
    stroke('M-45 696 Q126 628 263 584', '#ffffff91', 17)
    stroke('M795 380 Q923 348 1020 291', '#ffecce', 17)
    stroke('M802 375 Q915 323 1020 269', '#ffffffbf', 7)
    ctx.restore()
    stroke('M313 810 Q713 730 1015 542 M600 811 L1030 678', '#ffffff80', 2.5)
    title()
    bubble(938, 61, 72, 'grape', 2)
    bubble(37, 331, 37, 'gold', 1, 0.21)
    bubble(920, 720, 73, 'coral', 2, 0.24)
    bubble(330, 513, 170, 'mint', 2, -0.19)
    bubble(659, 397, 170, 'mint', 2, 0.24)
    sparkle(494, 455, 37, '#ff972f', '#fffdbe')
    sparkle(532, 508, 12, '#ffffff')
    sparkle(543, 239, 12, '#dfb56d')
    sparkle(760, 94, 16, '#e2954a')
    sparkle(786, 116, 7, '#ffc86c')
    sparkle(145, 677, 14, '#ffae6c')
    sparkle(183, 336, 9, '#ffffff')
    dot(116, 697, 3.5, '#e2ac88')
    dot(851, 166, 4, '#9db5cd')
    dot(864, 158, 2, '#a2c4e2')
    dot(719, 720, 5, '#d5bce0')
    dot(734, 732, 2.5, '#e6cde5')
    return canvas.toDataURL()
  }

  function moments() {
    backdrop(900, 900, '#f0f6ff', '#f4e1ef')
    light(10, 0, 470, '#c9eeff')
    light(801, 4, 350, '#e7dcff')
    light(0, 735, 495, '#f5f3ff')
    light(450, 450, 495, '#fffff2')
    light(450, 450, 380, '#ffffda')
    stroke('M116 473 C123 268 326 105 557 151 M783 394 C809 688 420 894 181 655', '#fffef4cf', 3)
    stroke('M193 200 L222 229 M598 727 L614 758 M287 733 L272 760 M753 539 L792 552', '#fffdf2', 6)
    stroke('M629 178 L657 136', '#fffdf2', 10)
    stroke('M602 166 L614 143 M747 579 L767 587 M177 237 L188 245', '#fffdf2', 4)
    dot(659, 137, 5, '#c8bbde')
    dot(673, 125, 2.5, '#c8bbde')
    dot(357, 797, 3, '#bdb9db')
    sparkle(200, 245, 35, '#eea14e', '#fff8c5', -0.14)
    sparkle(735, 565, 38, '#eca55a', '#fff9c8')
    sparkle(337, 783, 17, '#adacd5')
    sparkle(763, 527, 12, '#ffca83')
    sparkle(159, 284, 10, '#ffffff')
    bubble(807, 180, 33, 'gold', 2, 0.14)
    bubble(98, 696, 48, 'coral', 2, 0.15)
    bubble(450, 450, 252, 'mint', 3)
    return canvas.toDataURL()
  }

  return { friend: friend(), moments: moments() }
}

const [bundle] = await build({
  configFile: false,
  logLevel: 'silent',
  build: {
    write: false,
    lib: { entry: 'src/game/starDrawing.ts', name: 'game', formats: ['iife'] },
  },
})
const browser = await chromium.launch()
try {
  const page = await browser.newPage()
  await page.addScriptTag({ content: bundle.output.find((file) => file.type === 'chunk').code })
  const covers = await page.evaluate(renderCovers, STAR_TIERS)
  for (const [name, data] of Object.entries(covers)) {
    await writeFile(`minigame/assets/share-${name}.png`, Buffer.from(data.split(',')[1], 'base64'))
  }
} finally {
  await browser.close()
}
