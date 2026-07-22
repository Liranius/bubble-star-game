import { useEffect, useRef } from 'react'

export interface GameOverDialogProps {
  score: number
  highScore: number
  focusEnabled: boolean
  onRestart: () => void
}

export function GameOverDialog({
  score,
  highScore,
  focusEnabled,
  onRestart,
}: GameOverDialogProps) {
  const restartButtonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null

    return () => previousFocus?.focus()
  }, [])

  useEffect(() => {
    if (focusEnabled) {
      restartButtonRef.current?.focus()
    } else {
      restartButtonRef.current?.blur()
    }
  }, [focusEnabled])

  return (
    <div className="game-over-overlay">
      <section
        className="game-over-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="game-over-title"
      >
        <h2 id="game-over-title">游戏结束</h2>
        <dl>
          <div>
            <dt>本局分数</dt>
            <dd>{score}</dd>
          </div>
          <div>
            <dt>最高纪录</dt>
            <dd>{highScore}</dd>
          </div>
        </dl>
        <div className="dialog-actions">
          <button ref={restartButtonRef} type="button" onClick={onRestart}>
            再玩一次
          </button>
        </div>
      </section>
    </div>
  )
}
