import { useEffect, useState, type CSSProperties } from 'react'
import {
  getStarColor,
  getStarName,
  getStarTier,
  type StarKind,
  type StarTier,
} from '../game/starConfig'

export const PIPE_PREVIEW_DIAMETERS: Record<StarTier, number> = {
  1: getStarTier(1).radius * 2,
  2: getStarTier(2).radius * 2,
  3: getStarTier(3).radius * 2,
}

const PIPE_PREVIEW_OFFSETS: Record<StarTier, number> = {
  1: PIPE_PREVIEW_DIAMETERS[1] / 3,
  2: PIPE_PREVIEW_DIAMETERS[2] / 2,
  3: PIPE_PREVIEW_DIAMETERS[3] / 2,
}

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

const initiallyPrefersReducedMotion = () => {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  try {
    return window.matchMedia(REDUCED_MOTION_QUERY).matches
  } catch {
    return false
  }
}

export interface PipePreviewProps {
  nextStar: StarKind
  showNext: boolean
  revealId: number
  onSwap: () => void
}

export function PipePreview({
  nextStar,
  showNext,
  revealId,
  onSwap,
}: PipePreviewProps) {
  const [settledRevealId, setSettledRevealId] = useState(revealId)
  const [reducedMotion, setReducedMotion] = useState(initiallyPrefersReducedMotion)

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return

    let mediaQuery: MediaQueryList
    try {
      mediaQuery = window.matchMedia(REDUCED_MOTION_QUERY)
    } catch {
      return
    }

    const handleChange = (event: MediaQueryListEvent) => {
      setReducedMotion(event.matches)
    }

    setReducedMotion(mediaQuery.matches)
    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', handleChange)
      return () => mediaQuery.removeEventListener('change', handleChange)
    }

    mediaQuery.addListener(handleChange)
    return () => mediaQuery.removeListener(handleChange)
  }, [])

  useEffect(() => {
    if (!showNext || reducedMotion) {
      setSettledRevealId(revealId)
    }
  }, [reducedMotion, revealId, showNext])

  const revealing = showNext
    && !reducedMotion
    && settledRevealId !== revealId
  const color = getStarColor(nextStar.color)
  const style = {
    '--preview-ball-size': `${PIPE_PREVIEW_DIAMETERS[nextStar.tier]}px`,
    '--preview-ball-offset': `${PIPE_PREVIEW_OFFSETS[nextStar.tier]}px`,
    '--star-fill': color.fill,
    '--star-accent': color.accent,
  } as CSSProperties

  return (
    <div
      className={`pipe-preview${showNext ? '' : ' pipe-preview--empty'}`}
      role={showNext ? undefined : 'img'}
      aria-label={showNext ? undefined : '下一颗已隐藏'}
    >
      <span className="pipe-preview__stem" aria-hidden="true" />
      <span
        key={revealId}
        className={`pipe-preview__ball${revealing ? ' pipe-preview__ball--revealing' : ''}`}
        onAnimationEnd={() => setSettledRevealId(revealId)}
        data-tier={nextStar.tier}
        data-reveal-id={revealId}
        style={style}
        aria-hidden="true"
      />
      <span className="pipe-preview__mouth" aria-hidden="true" />
      {showNext && (
        <button
          className="pipe-preview__swap"
          type="button"
          aria-label={`交换当前星星与待命星星：${getStarName(nextStar)}`}
          onClick={() => {
            setSettledRevealId(revealId)
            onSwap()
          }}
        />
      )}
    </div>
  )
}
