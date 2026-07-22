export interface SoundIconProps {
  muted: boolean
}

export function SoundIcon({ muted }: SoundIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      aria-hidden="true"
      focusable="false"
    >
      <rect width="24" height="24" rx="6" fill={muted ? '#a779e9' : '#7dd3fc'} />
      <path
        d="M5 10v4h3l4 3V7l-4 3H5Z"
        fill="#fbfcff"
        stroke="#28335f"
        strokeLinejoin="round"
      />
      {muted ? (
        <path
          d="m16 9 5 6m0-6-5 6"
          fill="none"
          stroke="#28335f"
          strokeLinecap="round"
          strokeWidth="2"
        />
      ) : (
        <>
          <path
            d="M15.5 9.5a3.5 3.5 0 0 1 0 5"
            fill="none"
            stroke="#28335f"
            strokeLinecap="round"
            strokeWidth="1.8"
          />
          <path
            d="M18 7a7 7 0 0 1 0 10"
            fill="none"
            stroke="#28335f"
            strokeLinecap="round"
            strokeWidth="1.8"
          />
        </>
      )}
    </svg>
  )
}
