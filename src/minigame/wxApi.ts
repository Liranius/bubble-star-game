/// <reference types="minigame-api-typings" />

type WxApiMethod =
  | 'createCanvas'
  | 'getWindowInfo'
  | 'getDeviceInfo'
  | 'getMenuButtonBoundingClientRect'
  | 'getStorageSync'
  | 'setStorageSync'
  | 'onTouchStart'
  | 'offTouchStart'
  | 'onTouchMove'
  | 'offTouchMove'
  | 'onTouchEnd'
  | 'offTouchEnd'
  | 'onTouchCancel'
  | 'offTouchCancel'
  | 'onShow'
  | 'offShow'
  | 'onHide'
  | 'offHide'
  | 'startAccelerometer'
  | 'stopAccelerometer'
  | 'onAccelerometerChange'
  | 'offAccelerometerChange'
  | 'startDeviceMotionListening'
  | 'stopDeviceMotionListening'
  | 'onDeviceMotionChange'
  | 'offDeviceMotionChange'
  | 'createWebAudioContext'
  | 'showModal'

type WxShareMethod =
  | 'showShareMenu'
  | 'onShareAppMessage'
  | 'offShareAppMessage'
  | 'onShareTimeline'
  | 'offShareTimeline'

export interface WxApi
  extends Pick<WechatMinigame.Wx, WxApiMethod>, Partial<Pick<WechatMinigame.Wx, WxShareMethod>> {
  requestAnimationFrame(callback: (timestamp: number) => void): number
  cancelAnimationFrame(requestId: number): void
}
