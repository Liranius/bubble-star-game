import { SETTINGS_ICON_PATH } from '../ui/bubbleStarUiDesign'

export interface SettingsIconProps {
  size?: number
}

export function SettingsIcon({ size = 20 }: SettingsIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden="true"
      fill="none"
    >
      <path
        d={SETTINGS_ICON_PATH}
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <circle cx="11.5" cy="11.56" r="2.5" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  )
}
