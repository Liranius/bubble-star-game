import { TUTORIAL_FINISH } from '../ui/tutorialBoard'
import {
  canTilt,
  canUseMagnet,
  practicingPreview,
  type TutorialStep,
} from '../game/TutorialSession'
import { contains, toBoardPoint, type MiniGameLayout, type Point } from './layout'

export type MiniGameScreen = 'home' | 'playing' | 'settings' | 'game-over' | 'tutorial'

export const tutorialSkipRect = ({ utilityBar }: MiniGameLayout) => {
  const width = Math.min(120, utilityBar.width)
  return { ...utilityBar, width, x: utilityBar.x + (utilityBar.width - width) / 2 }
}

export type MiniGameHitAction =
  | { kind: 'none' }
  | { kind: 'start' }
  | { kind: 'board' }
  | { kind: 'swap' }
  | { kind: 'toggle-score' }
  | { kind: 'open-settings' }
  | { kind: 'merge-item' }
  | { kind: 'close-settings' }
  | { kind: 'toggle-sound' }
  | { kind: 'toggle-preview' }
  | { kind: 'restart' }
  | { kind: 'tutorial' }
  | { kind: 'skip' }
  | { kind: 'finish' }
  | { kind: 'practice-magnet' }
  | { kind: 'finish-tilt' }
  | { kind: 'finish-settings' }

const NONE: MiniGameHitAction = { kind: 'none' }

export const resolveMiniGameHit = (
  layout: MiniGameLayout,
  screen: MiniGameScreen,
  point: Point,
  mergeItemAvailable = false,
  tutorialStep?: TutorialStep,
): MiniGameHitAction => {
  const practice = screen === 'tutorial' && practicingPreview(tutorialStep)
  if (screen === 'settings' || practice) {
    if (contains(layout.closeButton, point)) return { kind: 'close-settings' }
    if (!practice && contains(layout.soundToggle, point)) return { kind: 'toggle-sound' }
    if (contains(layout.previewToggle, point)) return { kind: 'toggle-preview' }
    if (contains(layout.tutorialButton, point))
      return { kind: practice ? 'finish-settings' : 'tutorial' }
    return NONE
  }

  if (screen === 'tutorial') {
    if (tutorialStep === 'done')
      return contains(TUTORIAL_FINISH, toBoardPoint(layout, point)) ? { kind: 'finish' } : NONE
    if (contains(tutorialSkipRect(layout), point)) return { kind: 'skip' }
    if (tutorialStep === 'settings' && contains(layout.settingsButton, point))
      return { kind: 'open-settings' }
    if (tutorialStep === 'swap' && contains(layout.swapButton, point)) return { kind: 'swap' }
    if (tutorialStep === 'reward' && contains(TUTORIAL_FINISH, toBoardPoint(layout, point)))
      return { kind: 'practice-magnet' }
    if (
      tutorialStep &&
      canTilt(tutorialStep) &&
      contains(TUTORIAL_FINISH, toBoardPoint(layout, point))
    )
      return { kind: 'finish-tilt' }
    if (tutorialStep && canUseMagnet(tutorialStep) && contains(layout.mergeItemButton, point))
      return { kind: 'merge-item' }
    return contains(layout.board, point) ? { kind: 'board' } : NONE
  }

  if (screen === 'game-over') {
    return contains(layout.restartButton, point) ? { kind: 'restart' } : NONE
  }

  if (screen === 'home') {
    if (contains(layout.homeSettingsButton, point)) return { kind: 'open-settings' }
    return contains(layout.startButton, point) ? { kind: 'start' } : NONE
  }

  if (contains(layout.settingsButton, point)) return { kind: 'open-settings' }
  if (mergeItemAvailable && contains(layout.mergeItemButton, point)) return { kind: 'merge-item' }
  if (contains(layout.swapButton, point)) return { kind: 'swap' }
  if (contains(layout.score, point)) return { kind: 'toggle-score' }
  if (contains(layout.board, point)) return { kind: 'board' }
  return NONE
}
