import { writeSync } from 'node:fs'
import { resolve } from 'node:path'
import ci from 'miniprogram-ci'
import { getCompiler } from 'miniprogram-ci/dist/ci/getcompiler.js'
import { formatCISetting } from 'miniprogram-ci/dist/ci/utils/tools.js'

// A regular Project fetches account attributes. Compilation in PRs uses the SDK defaults.
class VerificationGame extends ci.Project {
  async attr() {
    return ci.DefaultProjectAttr
  }
}

const project = new VerificationGame({
  appid: 'touristappid',
  privateKey: 'unused-for-offline-compilation',
  projectPath: resolve(process.argv[2] ?? 'dist/minigame'),
  type: 'miniGame',
})
const settings = { es6: true, minify: true }
// A crashed SDK worker can leave compile() pending without rejecting the promise.
const timeout = setTimeout(() => {
  writeSync(
    2,
    'WeChat SDK compilation timed out after 120 seconds. Check the SDK install layout.\n',
  )
  process.exit(1)
}, 120_000)
try {
  const compiler = await getCompiler(project, settings)
  try {
    const files = await compiler.compile({
      setting: formatCISetting(project, settings),
      onProgressUpdate: () => {},
      resultType: 'prod',
      disableSpreadingUsingComponents: true,
    })
    if (!files['game.js']?.length) throw new Error('WeChat compiler returned an empty game.js')
    for (const cover of ['share-friend.png', 'share-moments.png']) {
      if (!files[cover]?.length) throw new Error(`WeChat compiler omitted share cover: ${cover}`)
    }
  } finally {
    await compiler.destroy()
  }
  console.log('WeChat SDK compiled game.js and both share covers')
} catch (error) {
  writeSync(2, `WeChat SDK compilation failed: ${error.message}\n`)
  process.exit(1)
} finally {
  clearTimeout(timeout)
}
