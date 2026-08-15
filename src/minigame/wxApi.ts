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

export interface WxApi extends Pick<WechatMinigame.Wx, WxApiMethod> {
  requestAnimationFrame(callback: (timestamp: number) => void): number
  cancelAnimationFrame(requestId: number): void
}
