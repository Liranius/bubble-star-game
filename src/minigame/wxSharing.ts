import type { WxApi } from './wxApi'

const title = '气泡星星｜来合成星星吧'
const momentsCover = 'share-moments.png'

function tryShareApi(action: () => void): boolean {
  try {
    action()
    return true
  } catch (error) {
    console.warn('WeChat sharing API unavailable', error)
    return false
  }
}

export function enableMiniGameSharing(wxApi: WxApi): () => void {
  const friendCard = () => ({ title, imageUrl: 'share-friend.png' })
  const timelineCard = () => ({ title, imageUrl: momentsCover, imagePreviewUrl: momentsCover })
  const hasFriendListener =
    !!wxApi.onShareAppMessage && tryShareApi(() => wxApi.onShareAppMessage?.(friendCard))
  const hasTimelineListener =
    !!wxApi.onShareTimeline && tryShareApi(() => wxApi.onShareTimeline?.(timelineCard))
  let active = true

  function showMenu(withTimeline: boolean): void {
    const fail = (error: unknown) => {
      if (!active) return
      console.warn('WeChat share menu unavailable', error)
      if (withTimeline) showMenu(false)
    }
    try {
      wxApi.showShareMenu?.({
        menus: withTimeline ? ['shareAppMessage', 'shareTimeline'] : ['shareAppMessage'],
        fail,
      })
    } catch (error) {
      fail(error)
    }
  }

  showMenu(hasTimelineListener)
  return () => {
    active = false
    if (hasFriendListener) tryShareApi(() => wxApi.offShareAppMessage?.(friendCard))
    if (hasTimelineListener) tryShareApi(() => wxApi.offShareTimeline?.(timelineCard))
  }
}
