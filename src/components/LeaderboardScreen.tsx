import { DIFFICULTIES, RANKING_TIE_ORDER } from '../game/difficultyConfig'
import type { HighScores } from '../game/scoreStorage'

export interface LeaderboardScreenProps {
  highScores: HighScores
  onBack: () => void
}

export function LeaderboardScreen({ highScores, onBack }: LeaderboardScreenProps) {
  const rows = RANKING_TIE_ORDER
    .map((id, tieIndex) => ({ id, tieIndex, score: highScores[id] }))
    .sort((a, b) => b.score - a.score || a.tieIndex - b.tieIndex)

  return (
    <section className="leaderboard-screen" aria-labelledby="leaderboard-title">
      <h1 id="leaderboard-title">本机排行榜</h1>
      <ol className="leaderboard-screen__list">
        {rows.map((row, index) => (
          <li key={row.id} className="leaderboard-screen__row">
            <span>{index + 1}</span>
            <span>{DIFFICULTIES[row.id].label}</span>
            <strong>{row.score}</strong>
          </li>
        ))}
      </ol>
      <button type="button" onClick={onBack}>返回首页</button>
    </section>
  )
}
