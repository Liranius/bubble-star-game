import type { KeyValueStorage } from '../platform/keyValueStorage'
import type { WxApi } from './wxApi'

export const createWxStorage = (
  wxApi: Pick<WxApi, 'getStorageSync' | 'setStorageSync'> &
    Partial<Pick<WechatMinigame.Wx, 'removeStorageSync'>>,
): KeyValueStorage => ({
  getItem(key) {
    const value: unknown = wxApi.getStorageSync(key)
    if (value === undefined || value === null) return null
    // Match Web Storage coercion for values written by older clients.
    // oxlint-disable-next-line typescript/no-base-to-string
    return typeof value === 'string' ? value : String(value)
  },
  setItem(key, value) {
    wxApi.setStorageSync(key, value)
  },
  removeItem(key) {
    if (wxApi.removeStorageSync) wxApi.removeStorageSync(key)
    else wxApi.setStorageSync(key, '')
  },
})
