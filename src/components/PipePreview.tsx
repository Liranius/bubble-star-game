import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { getStarColor, getStarName, type StarKind } from '../game/starConfig'
import { getStarGlyphScale, GLYPH_STROKE_WIDTH, STAR_GLYPHS } from '../game/starGlyph'
import { getPipePreviewLayout } from '../ui/pipePreview'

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

export function PipePreview({ nextStar, showNext, revealId, onSwap }: PipePreviewProps) {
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

  const revealing = showNext && !reducedMotion && settledRevealId !== revealId
  const color = getStarColor(nextStar.color)
  const glyph = STAR_GLYPHS[nextStar.color]
  const paths = useMemo(
    () =>
      glyph.layers.map(({ path, fill, strokeWidth }) => ({
        d: path.map(([op, ...coords]) => op + coords.join(' ')).join(''),
        fill,
        strokeWidth,
      })),
    [glyph],
  )
  const rotation = ((glyph.tilt ?? 0) * 180) / Math.PI
  const { diameter, offset } = getPipePreviewLayout(nextStar.tier)
  const style = {
    '--preview-ball-size': `${diameter}px`,
    '--preview-ball-offset': `${offset}px`,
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
      >
        {showNext && (
          <svg
            className="pipe-preview__glyph"
            viewBox={`0 0 ${diameter} ${diameter}`}
            aria-hidden="true"
          >
            <g
              transform={`translate(${diameter / 2} ${diameter / 2}) scale(${getStarGlyphScale(nextStar.tier)}) rotate(${rotation})`}
              fill={color.fill}
              stroke={glyph.stroke}
              strokeWidth={GLYPH_STROKE_WIDTH}
              strokeLinejoin="round"
            >
              {paths.map((path) => (
                <path key={path.d} {...path} />
              ))}
            </g>
          </svg>
        )}
      </span>
      <span className="pipe-preview__mouth" aria-hidden="true" />
      {showNext && (
        <button
          className="pipe-preview__swap"
          type="button"
          aria-label={`交换当前星星与待命星星：${getStarName(nextStar)}`}
          aria-description={glyph.name}
          onClick={() => {
            setSettledRevealId(revealId)
            onSwap()
          }}
        />
      )}
    </div>
  )
}
