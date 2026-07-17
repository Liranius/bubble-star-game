import { useEffect, useState } from 'react'

export const PHONE_LANDSCAPE_QUERY =
  '(orientation: landscape) and (pointer: coarse) and (max-height: 500px)'

const readMatch = () =>
  typeof matchMedia === 'function' && matchMedia(PHONE_LANDSCAPE_QUERY).matches

export function usePhoneLandscape(): boolean {
  const [matches, setMatches] = useState(readMatch)

  useEffect(() => {
    if (typeof matchMedia !== 'function') return
    const media = matchMedia(PHONE_LANDSCAPE_QUERY)
    const update = (event: MediaQueryListEvent) => setMatches(event.matches)
    setMatches(media.matches)
    if (typeof media.addEventListener === 'function') {
      media.addEventListener('change', update)
      return () => {
        if (typeof media.removeEventListener === 'function') {
          media.removeEventListener('change', update)
        }
      }
    }
    if (typeof media.addListener === 'function') {
      media.addListener(update)
      return () => {
        if (typeof media.removeListener === 'function') {
          media.removeListener(update)
        }
      }
    }
  }, [])

  return matches
}
