import { useEffect, useRef, type KeyboardEvent } from 'react'

export interface GameOverDialogProps {
  score: number
  highScore: number
  focusEnabled: boolean
  onRestart: () => void
}

export function GameOverDialog({ score, highScore, focusEnabled, onRestart }: GameOverDialogProps) {
  const restartButtonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (focusEnabled) {
      restartButtonRef.current?.focus()
    } else {
      restartButtonRef.current?.blur()
    }
  }, [focusEnabled])

  const containFocus = (event: KeyboardEvent<HTMLElement>) => {
    if (!focusEnabled || event.key !== 'Tab') return
    event.preventDefault()
    restartButtonRef.current?.focus()
  }

  return (
    <div className="game-over-overlay">
      <section
        className="game-over-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="game-over-title"
        onKeyDown={containFocus}
      >
        <span className="game-over-dialog__star" aria-hidden="true">
          ⭐
        </span>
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
        <button ref={restartButtonRef} type="button" onClick={onRestart}>
          再玩一次
        </button>
      </section>
    </div>
  )
}
