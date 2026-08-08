import { startMiniGame } from './startMiniGame'
import type { WxApi } from './wxApi'

try {
  const wxApi = Object.assign(Object.create(wx) as WxApi, {
    requestAnimationFrame,
    cancelAnimationFrame,
  })
  startMiniGame(wxApi)
} catch (error) {
  console.error('WeChat Mini Game startup failed', error)
}
