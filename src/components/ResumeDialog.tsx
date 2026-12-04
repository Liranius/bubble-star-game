import { useEffect, useRef, useState } from 'react'

interface Props {
  score: number
  magnets: number
  onResume: () => void
  onRestart: () => void
}

export function ResumeDialog({ score, magnets, onResume, onRestart }: Props) {
  const [confirming, setConfirming] = useState(false)
  const primary = useRef<HTMLButtonElement>(null)
  const secondary = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const safe = confirming ? secondary : primary
    safe.current?.focus()
  }, [confirming])

  return (
    <div className="game-over-overlay">
      <section
        className="game-over-dialog resume-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="resume-title"
        onKeyDown={(e) => {
          if (e.key === 'Escape') setConfirming(false)
          if (e.key === 'Tab') {
            e.preventDefault()
            const next = document.activeElement === primary.current ? secondary : primary
            next.current?.focus()
          }
        }}
      >
        <h2 id="resume-title">{confirming ? '确定重新开始？' : '发现未完成的对局'}</h2>
        {confirming ? (
          <p>
            重新开始将清除本局进度。
            <br />
            最高纪录会保留。
          </p>
        ) : (
          <dl>
            <div>
              <dt>本局分数</dt>
              <dd>{score}</dd>
            </div>
            <div>
              <dt>剩余磁铁</dt>
              <dd>{magnets}</dd>
            </div>
          </dl>
        )}
        <div className="dialog-actions">
          <button type="button" ref={primary} onClick={confirming ? onRestart : onResume}>
            {confirming ? '确认重开' : '继续游戏'}
          </button>
          <button type="button" ref={secondary} onClick={() => setConfirming(!confirming)}>
            {confirming ? '取消' : '重新开始'}
          </button>
        </div>
      </section>
    </div>
  )
}
