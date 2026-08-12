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
  settingsButton: Rect
  homeCard: Rect
  homeSettingsButton: Rect
  startButton: Rect
  dialog: Rect
  settingsDialog: Rect
  closeButton: Rect
  soundToggle: Rect
  previewToggle: Rect
  restartButton: Rect
  gameOverScoreCard: Rect
  gameOverHighScoreCard: Rect
}

const finiteNonNegative = (value: number): number =>
  Number.isFinite(value) ? Math.max(0, value) : 0

const createRect = (
  x: number,
  y: number,
  width: number,
  height: number,
): Rect => ({
  x: finiteNonNegative(x),
  y: finiteNonNegative(y),
  width: finiteNonNegative(width),
  height: finiteNonNegative(height),
})

const centeredRect = (
  container: Rect,
  width: number,
  height: number,
): Rect => createRect(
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

const intersectViewport = (rect: Rect | undefined, viewport: Rect): Rect | undefined => {
  if (!rect || ![
    rect.x,
    rect.y,
    rect.width,
    rect.height,
  ].every(Number.isFinite) || rect.width <= 0 || rect.height <= 0) {
    return undefined
  }

  const left = Math.max(viewport.x, rect.x)
  const top = Math.max(viewport.y, rect.y)
  const right = Math.min(viewport.x + viewport.width, rect.x + rect.width)
  const bottom = Math.min(viewport.y + viewport.height, rect.y + rect.height)
  return right > left && bottom > top
    ? createRect(left, top, right - left, bottom - top)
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
    settingsButton: { ...empty },
    homeCard: { ...empty },
    homeSettingsButton: { ...empty },
    startButton: { ...empty },
    dialog: { ...empty },
    settingsDialog: { ...empty },
    closeButton: { ...empty },
    soundToggle: { ...empty },
    previewToggle: { ...empty },
    restartButton: { ...empty },
    gameOverScoreCard: { ...empty },
    gameOverHighScoreCard: { ...empty },
  }
}

export const calculateBubbleStarUiLayout = (
  input: BubbleStarUiLayoutInput,
): BubbleStarUiLayout => {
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
  const normalizedReserved = intersectViewport(input.topRightReserved, viewport)
  const safeBottomLimit = Math.max(
    0,
    Math.min(height, height - safeBottomInset - edgeInset),
  )
  const normalizedReservedBottom = normalizedReserved
    ? normalizedReserved.y + normalizedReserved.height
    : 0
  const reserved = normalizedReserved
    && normalizedReservedBottom + edgeInset < safeBottomLimit
    ? normalizedReserved
    : undefined
  const reservedBottom = reserved ? reserved.y + reserved.height : 0
  const safeLeft = Math.min(width, safeLeftInset + edgeInset)
  const safeTop = Math.min(
    height,
    Math.max(safeTopInset, topReserved, reservedBottom) + edgeInset,
  )
  const safeRight = Math.max(
    safeLeft,
    Math.min(width, width - safeRightInset - edgeInset),
  )
  const safeBottom = Math.max(
    safeTop,
    safeBottomLimit,
  )
  const safeContent = createRect(
    safeLeft,
    safeTop,
    safeRight - safeLeft,
    safeBottom - safeTop,
  )

  if (safeContent.width === 0 || safeContent.height === 0) {
    return emptyLayout(viewport, safeContent)
  }

  const scale = Math.max(0, Math.min(
    1,
    safeContent.width / design.layout.referenceWidth,
    safeContent.height / design.layout.referenceHeight,
  ))
  const hudHeight = design.layout.hudHeight * scale
  const pipeHeight = Math.max(design.control.minimumHitSize, hudHeight)
  const pipeWidth = Math.min(safeContent.width, design.layout.pipeWidth * scale)
  const settingsSize = Math.max(
    design.control.minimumHitSize,
    design.control.hudSettingsVisualSize * scale,
  )
  const centeredPipeX = safeLeft + (safeRight - safeLeft - pipeWidth) / 2
  const fallbackPipeX = Math.min(
    Math.max(safeLeft, centeredPipeX),
    Math.max(safeLeft, safeRight - pipeWidth),
  )
  const preferredSettingsX = reserved
    ? reserved.x - design.layout.capsuleGap - settingsSize
    : safeRight - settingsSize
  const preferredSettingsY = reserved
    ? Math.max(
        safeTopInset,
        reserved.y + (reserved.height - settingsSize) / 2,
      )
    : safeContent.y
  const minimumPipeX = safeLeft + design.layout.minimumScoreWidth + edgeInset
  const maximumPipeX = preferredSettingsX - edgeInset - pipeWidth
  const preferredFits = reserved !== undefined
    && preferredSettingsX >= safeLeft
    && maximumPipeX >= minimumPipeX
  const pipeX = preferredFits
    ? Math.min(Math.max(centeredPipeX, minimumPipeX), maximumPipeX)
    : fallbackPipeX
  const pipeY = 0
  const pipe = createRect(pipeX, pipeY, pipeWidth, pipeHeight)
  const settingsButton = createRect(
    preferredFits ? preferredSettingsX : safeRight - settingsSize,
    preferredFits
      ? preferredSettingsY
      : reserved
        ? Math.max(safeTopInset, reserved.y + reserved.height + design.layout.capsuleGap)
        : safeContent.y,
    settingsSize,
    settingsSize,
  )
  const visiblePipeHeight = Math.min(
    pipe.height,
    (design.layout.pipeStemHeight + design.layout.pipeMouthHeight) * scale,
  )
  const score = createRect(
    safeLeft,
    settingsButton.y,
    Math.max(0, pipe.x - edgeInset - safeLeft),
    visiblePipeHeight,
  )
  const hudBottom = Math.max(
    pipe.y + pipe.height,
    score.y + score.height,
    settingsButton.y + settingsButton.height,
  )
  const hud = createRect(
    safeLeft,
    0,
    safeRight - safeLeft,
    hudBottom,
  )

  const boardAreaTop = Math.min(
    safeContent.y + safeContent.height,
    Math.max(safeContent.y, hudBottom + edgeInset),
  )
  const boardArea = createRect(
    safeContent.x,
    boardAreaTop,
    safeContent.width,
    safeContent.y + safeContent.height - boardAreaTop,
  )
  const boardBorder = (width <= 420
    ? design.border.mobileGameCard
    : design.border.gameCard) * scale
  const maximumFrameWidth = Math.min(
    boardArea.width,
    design.layout.maxGameCardWidth * scale,
  )
  const boardScale = Math.max(0, Math.min(
    Math.max(0, maximumFrameWidth - boardBorder * 2) / design.game.designWidth,
    Math.max(0, boardArea.height - boardBorder * 2) / design.game.designHeight,
  ))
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
  const startHeight = Math.max(
    design.control.minimumHitSize,
    design.control.primaryHeight * scale,
  )
  const startWidth = Math.max(
    design.control.minimumHitSize,
    homeContent.width * 0.64,
  )
  const startButton = createRect(
    homeContent.x + (homeContent.width - startWidth) / 2,
    homeContent.y + Math.max(0, homeContent.height - startHeight),
    startWidth,
    startHeight,
  )
  const homeSettingsHeight = Math.max(
    design.control.minimumHitSize,
    48 * scale,
  )
  const homeSettingsWidth = Math.max(
    design.control.minimumHitSize,
    homeContent.width,
  )
  const homeSettingsButton = createRect(
    homeContent.x + (homeContent.width - homeSettingsWidth) / 2,
    Math.max(homeContent.y, startButton.y - homeGap - homeSettingsHeight),
    homeSettingsWidth,
    homeSettingsHeight,
  )

  const dialogScale = Math.max(0, Math.min(
    1,
    safeContent.width / design.layout.maxDialogWidth,
    safeContent.height / design.layout.dialogHeight,
  ))
  const dialog = centeredRect(
    safeContent,
    Math.min(safeContent.width, design.layout.maxDialogWidth * dialogScale),
    Math.min(safeContent.height, design.layout.dialogHeight * dialogScale),
  )
  const dialogContent = insetRect(dialog, 20 * dialogScale)
  const optionHeight = Math.max(
    design.control.minimumHitSize,
    design.control.optionHeight * dialogScale,
  )
  const optionGap = design.layout.settingsOptionGap * dialogScale
  const headerBand = Math.max(
    design.control.minimumHitSize,
    design.layout.settingsHeaderHeight * dialogScale,
  )
  const settingsPadding = design.layout.settingsDialogPadding * dialogScale
  const settingsHeaderGap = design.layout.settingsHeaderGap * dialogScale
  const minimumSettingsHeight = settingsPadding * 2
    + headerBand
    + settingsHeaderGap
    + optionHeight * 2
    + optionGap
  const settingsDialog = centeredRect(
    safeContent,
    Math.min(safeContent.width, design.layout.maxDialogWidth * dialogScale),
    Math.min(
      safeContent.height,
      Math.max(design.layout.settingsDialogHeight * dialogScale, minimumSettingsHeight),
    ),
  )
  const settingsShortfall = Math.max(0, minimumSettingsHeight - settingsDialog.height)
  const scalableSettingsSpacing = settingsPadding * 2 + settingsHeaderGap
  const settingsSpacingScale = scalableSettingsSpacing === 0
    ? 0
    : Math.max(0, 1 - settingsShortfall / scalableSettingsSpacing)
  const effectiveSettingsPadding = settingsPadding * settingsSpacingScale
  const effectiveSettingsHeaderGap = settingsHeaderGap * settingsSpacingScale
  const settingsContent = insetRect(settingsDialog, effectiveSettingsPadding)
  const closeSize = Math.max(
    design.control.minimumHitSize,
    40 * dialogScale,
  )
  const closeButton = createRect(
    settingsContent.x + Math.max(0, settingsContent.width - closeSize),
    settingsContent.y + Math.max(0, (headerBand - closeSize) / 2),
    closeSize,
    closeSize,
  )
  const toggleWidth = Math.max(
    design.control.minimumHitSize,
    settingsContent.width,
  )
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
  const restartHeight = Math.max(
    design.control.minimumHitSize,
    design.control.primaryHeight * dialogScale,
  )
  const restartWidth = Math.max(
    design.control.minimumHitSize,
    dialogContent.width,
  )
  const restartButton = createRect(
    dialogContent.x + (dialogContent.width - restartWidth) / 2,
    dialogContent.y + Math.max(0, dialogContent.height - restartHeight),
    restartWidth,
    restartHeight,
  )
  const scoreCardGap = Math.min(dialogContent.width, 10 * dialogScale)
  const scoreCardWidth = Math.max(0, (dialogContent.width - scoreCardGap) / 2)
  const scoreCardY = dialog.y + Math.min(dialog.height, 90 * dialogScale)
  const scoreCardHeight = Math.min(
    Math.max(0, restartButton.y - scoreCardY - 20 * dialogScale),
    64 * dialogScale,
  )
  const gameOverScoreCard = createRect(
    dialogContent.x,
    scoreCardY,
    scoreCardWidth,
    scoreCardHeight,
  )
  const gameOverHighScoreCard = createRect(
    dialogContent.x + scoreCardWidth + scoreCardGap,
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
    swapButton: { ...pipe },
    settingsButton,
    homeCard,
    homeSettingsButton,
    startButton,
    dialog,
    settingsDialog,
    closeButton,
    soundToggle,
    previewToggle,
    restartButton,
    gameOverScoreCard,
    gameOverHighScoreCard,
  }
}

export const contains = (rect: Rect, point: Point): boolean =>
  point.x >= rect.x
  && point.x <= rect.x + rect.width
  && point.y >= rect.y
  && point.y <= rect.y + rect.height

export const toBoardPoint = (
  layout: BubbleStarUiLayout,
  point: Point,
): Point => {
  const mappedX = layout.board.width === 0
    ? 0
    : (point.x - layout.board.x) * BUBBLE_STAR_UI_DESIGN.game.designWidth
      / layout.board.width
  const mappedY = layout.board.height === 0
    ? 0
    : (point.y - layout.board.y) * BUBBLE_STAR_UI_DESIGN.game.designHeight
      / layout.board.height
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
