import { useEffect, useRef, useState, type CSSProperties } from 'react'
import {
  getStarColor,
  getStarName,
  type StarKind,
  type StarTier,
} from '../game/starConfig'

export const PIPE_PREVIEW_DIAMETERS: Record<StarTier, number> = {
  1: 30,
  2: 40,
  3: 50,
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
  const lastSeenRevealId = useRef(revealId)
  const [animatingRevealId, setAnimatingRevealId] = useState<number | null>(null)
  useEffect(() => {
    const isNewReveal = revealId !== lastSeenRevealId.current
    lastSeenRevealId.current = revealId
    if (!showNext) {
      setAnimatingRevealId(null)
    } else if (isNewReveal) {
      setAnimatingRevealId(revealId)
    }
  }, [revealId, showNext])

  const revealing = showNext && animatingRevealId === revealId
  const color = getStarColor(nextStar.color)
  const style = {
    '--preview-ball-size': `${PIPE_PREVIEW_DIAMETERS[nextStar.tier]}px`,
    '--preview-ball-offset': `${PIPE_PREVIEW_DIAMETERS[nextStar.tier] / 3}px`,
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
        onAnimationEnd={() => setAnimatingRevealId(null)}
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
          onClick={onSwap}
        />
      )}
    </div>
  )
}
