import type { KeyValueStorage } from '../platform/keyValueStorage'
import type { WxApi } from './wxApi'

export const createWxStorage = (
  wxApi: Pick<WxApi, 'getStorageSync' | 'setStorageSync'>,
): KeyValueStorage => ({
  getItem(key) {
    const value: unknown = wxApi.getStorageSync(key)
    if (value === undefined || value === null) return null
    return typeof value === 'string' ? value : String(value)
  },
  setItem(key, value) {
    wxApi.setStorageSync(key, value)
  },
})
