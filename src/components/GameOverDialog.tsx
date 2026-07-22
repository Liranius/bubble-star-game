import { useEffect, useRef, type KeyboardEvent } from 'react'

export interface GameOverDialogProps {
  score: number
  highScore: number
  focusEnabled: boolean
  onRestart: () => void
  onHome: () => void
}

export function GameOverDialog({
  score,
  highScore,
  focusEnabled,
  onRestart,
  onHome,
}: GameOverDialogProps) {
  const restartButtonRef = useRef<HTMLButtonElement>(null)
  const homeButtonRef = useRef<HTMLButtonElement>(null)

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
      homeButtonRef.current?.blur()
    }
  }, [focusEnabled])

  const containFocus = (event: KeyboardEvent<HTMLElement>) => {
    if (!focusEnabled || event.key !== 'Tab') return
    if (event.shiftKey && event.target === restartButtonRef.current) {
      event.preventDefault()
      homeButtonRef.current?.focus()
    } else if (!event.shiftKey && event.target === homeButtonRef.current) {
      event.preventDefault()
      restartButtonRef.current?.focus()
    }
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
        <div className="dialog-actions">
          <button ref={restartButtonRef} type="button" onClick={onRestart}>
            再玩一次
          </button>
          <button ref={homeButtonRef} type="button" onClick={onHome}>
            返回首页
          </button>
        </div>
      </section>
    </div>
  )
}
