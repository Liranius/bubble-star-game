import { BUBBLE_STAR_UI_DESIGN } from './bubbleStarUiDesign'

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface Point {
  x: number
  y: number
}

export interface BubbleStarUiLayoutInput {
  width: number
  height: number
  safeInsets: {
    top: number
    right: number
    bottom: number
    left: number
  }
  topReserved: number
  topRightReserved?: Rect
}

export interface BubbleStarUiLayout {
  viewport: Rect
  safeContent: Rect
  hud: Rect
  board: Rect
  boardFrame: Rect
  score: Rect
  pipe: Rect
  swapButton: Rect
  utilityBar: Rect
  settingsButton: Rect
  mergeItemButton: Rect
  homeCard: Rect
  homeSettingsButton: Rect
  startButton: Rect
  dialog: Rect
  settingsDialog: Rect
  closeButton: Rect
  soundToggle: Rect
  previewToggle: Rect
  tutorialButton: Rect
  restartButton: Rect
  gameOverScoreCard: Rect
  gameOverHighScoreCard: Rect
}

const finiteNonNegative = (value: number): number =>
  Number.isFinite(value) ? Math.max(0, value) : 0

const createRect = (x: number, y: number, width: number, height: number): Rect => ({
  x: finiteNonNegative(x),
  y: finiteNonNegative(y),
  width: finiteNonNegative(width),
  height: finiteNonNegative(height),
})

const centeredRect = (container: Rect, width: number, height: number): Rect =>
  createRect(
    container.x + (container.width - width) / 2,
    container.y + (container.height - height) / 2,
    width,
    height,
  )

const insetRect = (rect: Rect, inset: number): Rect => {
  const horizontalInset = Math.min(rect.width / 2, finiteNonNegative(inset))
  const verticalInset = Math.min(rect.height / 2, finiteNonNegative(inset))
  return createRect(
    rect.x + horizontalInset,
    rect.y + verticalInset,
    rect.width - horizontalInset * 2,
    rect.height - verticalInset * 2,
  )
}

const containedByViewport = (rect: Rect | undefined, viewport: Rect): Rect | undefined => {
  if (
    !rect ||
    ![rect.x, rect.y, rect.width, rect.height].every(Number.isFinite) ||
    rect.width <= 0 ||
    rect.height <= 0
  ) {
    return undefined
  }

  const right = rect.x + rect.width
  const bottom = rect.y + rect.height
  return Number.isFinite(right) &&
    Number.isFinite(bottom) &&
    rect.x >= viewport.x &&
    rect.y >= viewport.y &&
    right <= viewport.x + viewport.width &&
    bottom <= viewport.y + viewport.height
    ? createRect(rect.x, rect.y, rect.width, rect.height)
    : undefined
}

const emptyLayout = (viewport: Rect, safeContent: Rect): BubbleStarUiLayout => {
  const empty = createRect(safeContent.x, safeContent.y, 0, 0)
  return {
    viewport,
    safeContent,
    hud: { ...empty },
    board: { ...empty },
    boardFrame: { ...empty },
    score: { ...empty },
    pipe: { ...empty },
    swapButton: { ...empty },
    utilityBar: { ...empty },
    settingsButton: { ...empty },
    mergeItemButton: { ...empty },
    homeCard: { ...empty },
    homeSettingsButton: { ...empty },
    startButton: { ...empty },
    dialog: { ...empty },
    settingsDialog: { ...empty },
    closeButton: { ...empty },
    soundToggle: { ...empty },
    previewToggle: { ...empty },
    tutorialButton: { ...empty },
    restartButton: { ...empty },
    gameOverScoreCard: { ...empty },
    gameOverHighScoreCard: { ...empty },
  }
}

export const calculateBubbleStarUiLayout = (input: BubbleStarUiLayoutInput): BubbleStarUiLayout => {
  const design = BUBBLE_STAR_UI_DESIGN
  const width = finiteNonNegative(input.width)
  const height = finiteNonNegative(input.height)
  const safeTopInset = finiteNonNegative(input.safeInsets.top)
  const safeRightInset = finiteNonNegative(input.safeInsets.right)
  const safeBottomInset = finiteNonNegative(input.safeInsets.bottom)
  const safeLeftInset = finiteNonNegative(input.safeInsets.left)
  const topReserved = finiteNonNegative(input.topReserved)
  const edgeInset = design.layout.edgeInset
  const viewport = createRect(0, 0, width, height)
  const normalizedReserved = containedByViewport(input.topRightReserved, viewport)
  const safeBottomLimit = Math.max(0, Math.min(height, height - safeBottomInset - edgeInset))
  const normalizedReservedBottom = normalizedReserved
    ? normalizedReserved.y + normalizedReserved.height
    : 0
  let reserved =
    normalizedReserved && normalizedReservedBottom + edgeInset < safeBottomLimit
      ? normalizedReserved
      : undefined
  const safeLeft = Math.min(width, safeLeftInset + edgeInset)
  const safeRight = Math.max(safeLeft, Math.min(width, width - safeRightInset - edgeInset))
  let safeTop = 0
  let safeBottom = 0
  let safeContent = viewport
  const updateSafeContent = (): void => {
    const reservedBottom = reserved ? reserved.y + reserved.height : 0
    safeTop = Math.min(height, Math.max(safeTopInset, topReserved, reservedBottom) + edgeInset)
    safeBottom = Math.max(safeTop, safeBottomLimit)
    safeContent = createRect(safeLeft, safeTop, safeRight - safeLeft, safeBottom - safeTop)
  }
  updateSafeContent()

  if (safeContent.width === 0 || safeContent.height === 0) {
    return emptyLayout(viewport, safeContent)
  }

  const calculateScale = (): number =>
    Math.max(
      0,
      Math.min(
        1,
        safeContent.width / design.layout.referenceWidth,
        safeContent.height / design.layout.referenceHeight,
      ),
    )
  let scale = calculateScale()
  let pipeWidth = Math.min(safeContent.width, design.layout.pipeWidth * scale)
  let pipeScale = pipeWidth / design.layout.pipeWidth
  let pipeVisibleHeight = design.layout.pipeVisibleHeight * pipeScale
  if (reserved && reserved.y + reserved.height < pipeVisibleHeight) {
    reserved = undefined
    updateSafeContent()
    scale = calculateScale()
    pipeWidth = Math.min(safeContent.width, design.layout.pipeWidth * scale)
    pipeScale = pipeWidth / design.layout.pipeWidth
    pipeVisibleHeight = design.layout.pipeVisibleHeight * pipeScale
  }
  const centeredPipeX = safeLeft + (safeRight - safeLeft - pipeWidth) / 2
  const fallbackPipeX = Math.min(
    Math.max(safeLeft, centeredPipeX),
    Math.max(safeLeft, safeRight - pipeWidth),
  )
  const pipeAnchorBottom = reserved
    ? reserved.y + reserved.height
    : Math.max(safeTopInset, topReserved)
  const pipeBottom = Math.max(pipeVisibleHeight, pipeAnchorBottom)
  const pipe = createRect(fallbackPipeX, 0, pipeWidth, pipeBottom)
  const swapHeight = Math.max(design.control.minimumHitSize, pipeVisibleHeight)
  const swapButton = createRect(
    pipe.x,
    Math.max(0, pipeBottom - swapHeight),
    pipe.width,
    swapHeight,
  )
  const score = createRect(
    safeLeft,
    swapButton.y,
    Math.max(0, pipe.x - edgeInset - safeLeft),
    swapButton.height,
  )
  const hudBottom = Math.max(
    pipe.y + pipe.height,
    swapButton.y + swapButton.height,
    score.y + score.height,
  )
  const hud = createRect(safeLeft, 0, safeRight - safeLeft, hudBottom)

  const utilityHeight = Math.min(safeContent.height, design.control.minimumHitSize)
  const utilityBar = createRect(
    safeLeft,
    Math.max(safeContent.y, safeBottom - utilityHeight),
    safeRight - safeLeft,
    utilityHeight,
  )
  const settingsSize = Math.min(utilityBar.width, utilityBar.height, design.control.minimumHitSize)
  const settingsButton = createRect(
    utilityBar.x + utilityBar.width - settingsSize,
    utilityBar.y + utilityBar.height - settingsSize,
    settingsSize,
    settingsSize,
  )
  const boardAreaTop = Math.min(utilityBar.y, Math.max(safeContent.y, hudBottom + edgeInset))
  const boardAreaBottom = Math.max(boardAreaTop, utilityBar.y - edgeInset)
  const boardArea = createRect(
    safeContent.x,
    boardAreaTop,
    safeContent.width,
    boardAreaBottom - boardAreaTop,
  )
  const boardBorder = (width <= 420 ? design.border.mobileGameCard : design.border.gameCard) * scale
  const maximumFrameWidth = Math.min(boardArea.width, design.layout.maxGameCardWidth * scale)
  const boardScale = Math.max(
    0,
    Math.min(
      Math.max(0, maximumFrameWidth - boardBorder * 2) / design.game.designWidth,
      Math.max(0, boardArea.height - boardBorder * 2) / design.game.designHeight,
    ),
  )
  const boardWidth = design.game.designWidth * boardScale
  const boardHeight = design.game.designHeight * boardScale
  const boardFrame = centeredRect(
    boardArea,
    boardWidth + boardBorder * 2,
    boardHeight + boardBorder * 2,
  )
  const board = createRect(
    boardFrame.x + boardBorder,
    boardFrame.y + boardBorder,
    boardWidth,
    boardHeight,
  )

  const homeCard = centeredRect(
    safeContent,
    Math.min(safeContent.width, design.layout.maxHomeWidth * scale),
    Math.min(safeContent.height, design.layout.homeHeight * scale),
  )
  const homeContent = insetRect(homeCard, 24 * scale)
  const homeGap = 10 * scale
  const startHeight = Math.max(design.control.minimumHitSize, design.control.primaryHeight * scale)
  const startWidth = Math.max(design.control.minimumHitSize, homeContent.width * 0.64)
  const startButton = createRect(
    homeContent.x + (homeContent.width - startWidth) / 2,
    homeContent.y + Math.max(0, homeContent.height - startHeight),
    startWidth,
    startHeight,
  )
  const homeSettingsHeight = Math.max(design.control.minimumHitSize, 48 * scale)
  const homeSettingsWidth = Math.max(design.control.minimumHitSize, homeContent.width)
  const homeSettingsButton = createRect(
    homeContent.x + (homeContent.width - homeSettingsWidth) / 2,
    Math.max(homeContent.y, startButton.y - homeGap - homeSettingsHeight),
    homeSettingsWidth,
    homeSettingsHeight,
  )

  const dialog = centeredRect(
    safeContent,
    Math.min(safeContent.width, design.layout.maxDialogWidth * scale),
    Math.min(safeContent.height, design.layout.gameOverDialogHeight * scale),
  )
  const gameOverHorizontalInset = Math.min(dialog.width / 2, 20 * scale)
  const gameOverVerticalInset = Math.min(dialog.height / 2, 12 * scale)
  const gameOverContent = createRect(
    dialog.x + gameOverHorizontalInset,
    dialog.y + gameOverVerticalInset,
    dialog.width - gameOverHorizontalInset * 2,
    dialog.height - gameOverVerticalInset * 2,
  )
  const settingsScale = Math.max(
    0,
    Math.min(
      1,
      safeContent.width / design.layout.maxDialogWidth,
      safeContent.height / design.layout.dialogHeight,
    ),
  )
  const optionHeight = Math.max(
    design.control.minimumHitSize,
    design.control.optionHeight * settingsScale,
  )
  const optionGap = design.layout.settingsOptionGap * settingsScale
  const headerBand = Math.max(
    design.control.minimumHitSize,
    design.layout.settingsHeaderHeight * settingsScale,
  )
  const settingsPadding = design.layout.settingsDialogPadding * settingsScale
  const settingsHeaderGap = design.layout.settingsHeaderGap * settingsScale
  const minimumSettingsHeight =
    settingsPadding * 2 + headerBand + settingsHeaderGap + optionHeight * 3 + optionGap * 2
  const settingsDialog = centeredRect(
    safeContent,
    Math.min(safeContent.width, design.layout.maxDialogWidth * settingsScale),
    Math.min(
      safeContent.height,
      Math.max(design.layout.settingsDialogHeight * settingsScale, minimumSettingsHeight),
    ),
  )
  const settingsShortfall = Math.max(0, minimumSettingsHeight - settingsDialog.height)
  const scalableSettingsSpacing = settingsPadding * 2 + settingsHeaderGap
  const settingsSpacingScale =
    scalableSettingsSpacing === 0 ? 0 : Math.max(0, 1 - settingsShortfall / scalableSettingsSpacing)
  const effectiveSettingsPadding = settingsPadding * settingsSpacingScale
  const effectiveSettingsHeaderGap = settingsHeaderGap * settingsSpacingScale
  const settingsContent = insetRect(settingsDialog, effectiveSettingsPadding)
  const closeSize = Math.max(design.control.minimumHitSize, 40 * settingsScale)
  const closeButton = createRect(
    settingsContent.x + Math.max(0, settingsContent.width - closeSize),
    settingsContent.y + Math.max(0, (headerBand - closeSize) / 2),
    closeSize,
    closeSize,
  )
  const toggleWidth = Math.max(design.control.minimumHitSize, settingsContent.width)
  const soundToggleY = settingsContent.y + headerBand + effectiveSettingsHeaderGap
  const soundToggle = createRect(
    settingsContent.x + (settingsContent.width - toggleWidth) / 2,
    soundToggleY,
    toggleWidth,
    optionHeight,
  )
  const previewToggleY = soundToggle.y + soundToggle.height + optionGap
  const previewToggle = createRect(
    settingsContent.x + (settingsContent.width - toggleWidth) / 2,
    previewToggleY,
    toggleWidth,
    optionHeight,
  )
  const tutorialButton = { ...previewToggle, y: previewToggle.y + optionHeight + optionGap }
  const restartHeight = Math.max(
    design.control.minimumHitSize,
    design.control.primaryHeight * scale,
  )
  const restartWidth = Math.max(design.control.minimumHitSize, gameOverContent.width)
  const scoreCardGap = Math.min(gameOverContent.width, 10 * scale)
  const scoreCardWidth = Math.max(0, (gameOverContent.width - scoreCardGap) / 2)
  const scoreCardHeight = 64 * scale
  const preferredScoreCardY = dialog.y + 82 * scale
  const latestScoreCardY =
    gameOverContent.y + gameOverContent.height - restartHeight - 24 * scale - scoreCardHeight
  const scoreCardY = Math.max(gameOverContent.y, Math.min(preferredScoreCardY, latestScoreCardY))
  const restartY = scoreCardY + scoreCardHeight + 24 * scale
  const restartButton = createRect(
    gameOverContent.x + (gameOverContent.width - restartWidth) / 2,
    restartY,
    restartWidth,
    restartHeight,
  )
  const gameOverScoreCard = createRect(
    gameOverContent.x,
    scoreCardY,
    scoreCardWidth,
    scoreCardHeight,
  )
  const gameOverHighScoreCard = createRect(
    gameOverContent.x + scoreCardWidth + scoreCardGap,
    scoreCardY,
    scoreCardWidth,
    scoreCardHeight,
  )

  return {
    viewport,
    safeContent,
    hud,
    board,
    boardFrame,
    score,
    pipe,
    swapButton,
    utilityBar,
    settingsButton,
    mergeItemButton: createRect(utilityBar.x, settingsButton.y, settingsSize, settingsSize),
    homeCard,
    homeSettingsButton,
    startButton,
    dialog,
    settingsDialog,
    closeButton,
    soundToggle,
    previewToggle,
    tutorialButton,
    restartButton,
    gameOverScoreCard,
    gameOverHighScoreCard,
  }
}

export const contains = (rect: Rect, point: Point): boolean =>
  point.x >= rect.x &&
  point.x <= rect.x + rect.width &&
  point.y >= rect.y &&
  point.y <= rect.y + rect.height

export const toBoardPoint = (layout: BubbleStarUiLayout, point: Point): Point => {
  const mappedX =
    layout.board.width === 0
      ? 0
      : ((point.x - layout.board.x) * BUBBLE_STAR_UI_DESIGN.game.designWidth) / layout.board.width
  const mappedY =
    layout.board.height === 0
      ? 0
      : ((point.y - layout.board.y) * BUBBLE_STAR_UI_DESIGN.game.designHeight) / layout.board.height
  const stabilize = (value: number, maximum: number): number => {
    const nearestInteger = Math.round(value)
    const tolerance = Number.EPSILON * Math.max(1, maximum) * 4
    return Math.abs(value - nearestInteger) <= tolerance ? nearestInteger : value
  }
  return {
    x: Math.min(
      BUBBLE_STAR_UI_DESIGN.game.designWidth,
      Math.max(0, stabilize(mappedX, BUBBLE_STAR_UI_DESIGN.game.designWidth)),
    ),
    y: Math.min(
      BUBBLE_STAR_UI_DESIGN.game.designHeight,
      Math.max(0, stabilize(mappedY, BUBBLE_STAR_UI_DESIGN.game.designHeight)),
    ),
  }
}
