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
        d="M12 3.5a2 2 0 0 1 1.9 1.38l.2.62a7 7 0 0 1 1.37.8l.64-.14a2 2 0 0 1 2.13.94l.5.86a2 2 0 0 1-.23 2.32l-.44.49a7 7 0 0 1 0 1.58l.44.49a2 2 0 0 1 .23 2.32l-.5.86a2 2 0 0 1-2.13.94l-.64-.14a7 7 0 0 1-1.37.8l-.2.62a2 2 0 0 1-1.9 1.38h-1a2 2 0 0 1-1.9-1.38l-.2-.62a7 7 0 0 1-1.37-.8l-.64.14a2 2 0 0 1-2.13-.94l-.5-.86a2 2 0 0 1 .23-2.32l.44-.49a7 7 0 0 1 0-1.58l-.44-.49a2 2 0 0 1-.23-2.32l.5-.86a2 2 0 0 1 2.13-.94l.64.14a7 7 0 0 1 1.37-.8l.2-.62A2 2 0 0 1 11 3.5h1Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <circle cx="11.5" cy="11.56" r="2.5" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  )
}
