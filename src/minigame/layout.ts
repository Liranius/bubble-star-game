import {
  calculateBubbleStarUiLayout,
  type BubbleStarUiLayout,
} from '../ui/bubbleStarUiLayout'

export {
  contains,
  toBoardPoint,
  type Point,
  type Rect,
} from '../ui/bubbleStarUiLayout'

export interface MiniGameLayoutInput {
  width: number
  height: number
  pixelRatio: number
  safeArea: {
    left: number
    top: number
    right: number
    bottom: number
  }
  menuButton: {
    left: number
    top: number
    right: number
    bottom: number
  }
}

export type MiniGameLayout = BubbleStarUiLayout

export const calculateMiniGameLayout = (
  input: MiniGameLayoutInput,
): MiniGameLayout => calculateBubbleStarUiLayout({
  width: input.width,
  height: input.height,
  safeInsets: {
    top: input.safeArea.top,
    right: Math.max(0, input.width - input.safeArea.right),
    bottom: Math.max(0, input.height - input.safeArea.bottom),
    left: input.safeArea.left,
  },
  topReserved: Math.max(input.safeArea.top, input.menuButton.bottom),
})
