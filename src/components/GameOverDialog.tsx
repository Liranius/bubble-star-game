export interface GameOverDialogProps {
  score: number
  highScore: number
  onRestart: () => void
}

export function GameOverDialog({ score, highScore, onRestart }: GameOverDialogProps) {
  return (
    <div className="game-over-overlay">
      <section
        className="game-over-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="game-over-title"
      >
        <span className="game-over-dialog__fruit" aria-hidden="true">
          🍉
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
        <button type="button" onClick={onRestart}>
          再玩一次
        </button>
      </section>
    </div>
  )
}
