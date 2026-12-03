// Run node scripts/render-share-covers.mjs from the repository root with Playwright Chromium.
// Pass --web to render the PWA link preview and shareable QR poster.
import { readFile, writeFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'
import { JSDOM } from 'jsdom'
import qrcode from 'qrcode-generator'
import { build } from 'vite'
import { STAR_TIERS } from '../src/game/starConfig.ts'

async function gameCode() {
  const { document } = new JSDOM(await readFile('index.html', 'utf8')).window
  const url = document.querySelector('link[rel="canonical"]').href
  const code = qrcode(0, 'M')
  code.addData(url)
  code.make()
  const cells = Array.from({ length: code.getModuleCount() }, (_, i) => i)
  return cells.map((row) => cells.map((col) => code.isDark(row, col)))
}

function renderCovers({ tiers, qr }) {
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

  function social() {
    backdrop(1200, 630, '#dff3ff', '#f1e5ff')
    light(40, 0, 560, '#bfeaff')
    light(1070, 30, 480, '#dbcdff')
    light(1070, 650, 470, '#ffdcd9')
    light(190, 610, 420, '#ffe2b9')
    light(600, 335, 585, '#fffff2')
    light(600, 375, 365, '#fff9dd')

    // Keep the title and merging pair within the central square for cropped cards.
    ctx.save()
    ctx.translate(306, -39)
    ctx.scale(1.1, 1.1)
    title()
    ctx.restore()
    stroke('M-48 536 Q128 571 280 479 M918 308 Q1110 257 1255 97', '#ffffffae', 12)
    stroke('M-48 574 Q108 600 229 538 M965 319 Q1120 265 1260 144', '#ffffff99', 4)
    bubble(136, 171, 90, 'sky', 2, -0.14)
    bubble(237, 365, 51, 'gold', 1, 0.14)
    bubble(1034, 445, 97, 'coral', 2, 0.24)
    bubble(962, 134, 65, 'grape', 2, 0.1)
    bubble(443, 422, 157, 'mint', 2, -0.2)
    bubble(751, 350, 157, 'mint', 2, 0.21)
    sparkle(597, 386, 40, '#ff9a37', '#fffcd3')
    sparkle(562, 324, 13, '#ffbb46')
    sparkle(633, 447, 15, '#ffffff')
    sparkle(333, 141, 27, '#f8a145', '#fffdd3')
    sparkle(865, 77, 19, '#f8a145', '#fffdd3')
    sparkle(832, 551, 28, '#faac54', '#fffdd3')
    sparkle(1127, 329, 12, '#ffffff')
    sparkle(119, 420, 19, '#ffffff')
    dot(858, 533, 5, '#f8ac7c')
    dot(349, 173, 4, '#ffffff')
    return canvas.toDataURL('image/jpeg', 0.94)
  }

  function poster() {
    backdrop(1080, 1350, '#cbecff', '#eadfff')
    light(1030, 220, 560, '#e1d6ff')
    light(90, 1150, 660, '#ffdebb')
    light(840, 1300, 580, '#ffd9e1')
    light(540, 560, 710, '#ffffef')
    light(535, 658, 390, '#fff8d9')
    ctx.save()
    ctx.translate(183, -2)
    ctx.scale(1.35, 1.35)
    title()
    ctx.restore()
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#514b91'
    ctx.font = 'bold 43px "Microsoft YaHei", "Noto Sans CJK SC", sans-serif'
    ctx.fillText('倾斜手机，让气泡滚起来', 540, 339)
    stroke('M-30 891 Q51 894 144 837 M932 546 Q1020 505 1100 431', '#ffffffce', 15)
    stroke('M-30 935 Q64 920 127 876 M984 555 Q1073 509 1114 456', '#ffffffa8', 6)
    bubble(123, 367, 85, 'sky', 2, -0.13)
    bubble(135, 593, 47, 'gold', 1, 0.12)
    bubble(964, 307, 78, 'grape', 2, 0.1)
    bubble(922, 914, 91, 'coral', 2, 0.18)
    bubble(346, 789, 203, 'mint', 2, -0.24)
    bubble(722, 623, 203, 'mint', 2, 0.22)
    sparkle(535, 704, 46, '#ff972f', '#fffbc4')
    sparkle(480, 640, 17, '#ffb347')
    sparkle(584, 766, 17, '#ffffff')
    sparkle(332, 501, 33, '#ffb046', '#fffcd2')
    sparkle(701, 932, 42, '#ffb046', '#fffcc6')
    sparkle(764, 884, 15, '#ffffff')
    sparkle(860, 117, 30, '#ffb046', '#fffcd2')
    sparkle(167, 196, 22, '#ffffff')

    ctx.beginPath()
    ctx.roundRect(88, 1061, 904, 214, 55)
    ctx.fillStyle = '#8271ae42'
    ctx.fill()
    ctx.beginPath()
    ctx.roundRect(88, 1046, 904, 214, 55)
    ctx.fillStyle = '#fffdf9'
    ctx.fill()
    ctx.textAlign = 'left'
    ctx.fillStyle = '#383968'
    ctx.font = '900 54px "Microsoft YaHei", "Noto Sans CJK SC", sans-serif'
    ctx.fillText('你能连续合成几次？', 154, 1115)
    ctx.font = 'bold 35px "Microsoft YaHei", "Noto Sans CJK SC", sans-serif'
    ctx.fillStyle = '#7161d9'
    ctx.fillText('扫码就能玩', 155, 1191)
    stroke('M370 1192 H466 L448 1174 M466 1192 L448 1210', '#7161d9', 7)
    const unit = Math.floor(216 / (qr.length + 8))
    const side = unit * (qr.length + 8)
    const x = Math.round(835 - side / 2)
    const y = Math.round(1153 - side / 2)
    ctx.fillStyle = 'white'
    ctx.fillRect(x, y, side, side)
    ctx.fillStyle = '#252441'
    qr.forEach((row, i) =>
      row.forEach((dark, j) => {
        if (dark) ctx.fillRect(x + (j + 4) * unit, y + (i + 4) * unit, unit, unit)
      }),
    )
    return canvas.toDataURL('image/jpeg', 0.95)
  }

  if (qr) return { social: social(), poster: poster() }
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
  const web = process.argv.includes('--web')
  const covers = await page.evaluate(renderCovers, {
    tiers: STAR_TIERS,
    qr: web ? await gameCode() : null,
  })
  for (const [name, data] of Object.entries(covers)) {
    const path = web ? `public/share-${name}.jpg` : `minigame/assets/share-${name}.png`
    await writeFile(path, Buffer.from(data.split(',')[1], 'base64'))
  }
} finally {
  await browser.close()
}
