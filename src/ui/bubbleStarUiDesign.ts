export interface UiPoint {
  x: number
  y: number
}

export const SETTINGS_ICON_PATH = 'M12 3.5a2 2 0 0 1 1.9 1.38l.2.62a7 7 0 0 1 1.37.8l.64-.14a2 2 0 0 1 2.13.94l.5.86a2 2 0 0 1-.23 2.32l-.44.49a7 7 0 0 1 0 1.58l.44.49a2 2 0 0 1 .23 2.32l-.5.86a2 2 0 0 1-2.13.94l-.64-.14a7 7 0 0 1-1.37.8l-.2.62a2 2 0 0 1-1.9 1.38h-1a2 2 0 0 1-1.9-1.38l-.2-.62a7 7 0 0 1-1.37-.8l-.64.14a2 2 0 0 1-2.13-.94l-.5-.86a2 2 0 0 1 .23-2.32l.44-.49a7 7 0 0 1 0-1.58l-.44-.49a2 2 0 0 1-.23-2.32l.5-.86a2 2 0 0 1 2.13-.94l.64.14a7 7 0 0 1 1.37-.8l.2-.62A2 2 0 0 1 11 3.5h1Z'

export const GEAR_OUTLINE: readonly UiPoint[] = [
  { x: 10, y: 2 }, { x: 14, y: 2 }, { x: 15, y: 5 }, { x: 18, y: 4 },
  { x: 20, y: 7 }, { x: 18, y: 10 }, { x: 22, y: 12 }, { x: 18, y: 14 },
  { x: 20, y: 17 }, { x: 18, y: 20 }, { x: 15, y: 19 }, { x: 14, y: 22 },
  { x: 10, y: 22 }, { x: 9, y: 19 }, { x: 6, y: 20 }, { x: 4, y: 17 },
  { x: 6, y: 14 }, { x: 2, y: 12 }, { x: 6, y: 10 }, { x: 4, y: 7 },
  { x: 6, y: 4 }, { x: 9, y: 5 },
]

export const BUBBLE_STAR_UI_DESIGN = {
  background: {
    accents: [
      {
        centerX: 0.12,
        centerY: 0.16,
        color: 'rgba(125, 211, 252, 0.34)',
        solidStop: 0.11,
        transparentStop: 0.32,
      },
      {
        centerX: 0.88,
        centerY: 0.82,
        color: 'rgba(167, 121, 233, 0.30)',
        solidStop: 0.12,
        transparentStop: 0.34,
      },
    ],
  },
  colors: {
    cream: '#eef3ff',
    paper: '#fbfcff',
    ink: '#28335f',
    primary: '#7161d9',
    primaryDark: '#5747bd',
    warmYellow: '#ffd166',
    softBlue: '#7dd3fc',
    mutedInk: 'rgba(40, 51, 95, 0.78)',
    paperTranslucent: 'rgba(251, 252, 255, 0.92)',
    gameOverOverlay: 'rgba(49, 87, 44, 0.72)',
    modalOverlay: 'rgba(40, 51, 95, 0.76)',
    pipeDark: '#176b3c',
    pipeStemStops: ['#31a95d', '#79e59a', '#3fbd69'],
    pipeMouthStops: ['#269b50', '#86eea5', '#47c872'],
    settingsStops: ['#ffe57f', '#ffc94f'],
    settingsShadow: '#d99c3f',
    whiteBorder: 'rgba(255, 255, 255, 0.75)',
    starBorder: 'rgba(255, 255, 255, 0.90)',
    starHighlight: 'rgba(255, 255, 255, 0.62)',
    titleHighlight: 'rgba(255, 255, 255, 0.65)',
    subtleBorder: 'rgba(40, 51, 95, 0.10)',
    hudSettingsInk: '#31572c',
  },
  shadow: {
    light: 'rgba(40, 51, 95, 0.12)',
    raised: 'rgba(40, 51, 95, 0.14)',
    deep: 'rgba(40, 51, 95, 0.18)',
    control: 'rgba(40, 51, 95, 0.16)',
    dialog: 'rgba(0, 0, 0, 0.18)',
    restart: '#bd4a3d',
  },
  control: {
    minimumHitSize: 44,
    primaryHeight: 52,
    optionHeight: 52,
    hudSettingsVisualSize: 35,
  },
  radius: {
    homeCard: 32,
    gameCard: 30,
    mobileGameCard: 20,
    dialog: 28,
    option: 16,
    hudSettings: 14,
  },
  border: {
    homeCard: 5,
    gameCard: 8,
    mobileGameCard: 5,
    dialog: 5,
    pipe: 3,
  },
  layout: {
    edgeInset: 8,
    referenceWidth: 390,
    referenceHeight: 710,
    maxHomeWidth: 520,
    homeHeight: 390,
    maxGameCardWidth: 440,
    capsuleGap: 8,
    minimumScoreWidth: 44,
    pipeWidth: 124,
    pipeStemHeight: 22,
    pipeMouthHeight: 19,
    hudHeight: 93,
    maxDialogWidth: 340,
    dialogHeight: 350,
    settingsDialogHeight: 224,
    settingsOptionGap: 10,
    settingsHeaderHeight: 44,
    settingsHeaderGap: 18,
    settingsDialogPadding: 20,
  },
  game: { designWidth: 420, designHeight: 640 },
  animation: { buttonMs: 140, pipeRevealMs: 500 },
  fontFamily: '"Nunito", "Microsoft YaHei", system-ui, sans-serif',
} as const
