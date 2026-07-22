import { DIFFICULTIES, type DifficultyId } from '../game/difficultyConfig'
import { SoundIcon } from './SoundIcon'

export interface IntroScreenProps {
  difficulty: DifficultyId
  muted: boolean
  starting: boolean
  onCycleDifficulty: () => void
  onToggleMuted: () => void
  onOpenLeaderboard: () => void
  onStart: () => void
}

export function IntroScreen(props: IntroScreenProps) {
  const {
    difficulty,
    muted,
    starting,
    onCycleDifficulty,
    onToggleMuted,
    onOpenLeaderboard,
    onStart,
  } = props

  return (
    <section className="intro-screen" aria-labelledby="intro-title">
      <p className="intro-screen__eyebrow">星光碰碰乐</p>
      <h1 id="intro-title">气泡星星</h1>
      <p className="intro-screen__instructions">
        移动位置，点击投放，同色同阶星星即可合成
      </p>
      <div className="intro-screen__options">
        <button className="intro-screen__option" type="button" onClick={onCycleDifficulty}>
          难度：{DIFFICULTIES[difficulty].label}
        </button>
        <button className="intro-screen__option" type="button" onClick={onToggleMuted}>
          <SoundIcon muted={muted} />
          <span>音效：{muted ? '关' : '开'}</span>
        </button>
        <button className="intro-screen__option" type="button" onClick={onOpenLeaderboard}>
          排行榜
        </button>
      </div>
      <p className="intro-screen__difficulty-description">
        {DIFFICULTIES[difficulty].description}
      </p>
      <button
        className="intro-screen__start"
        type="button"
        disabled={starting}
        onClick={onStart}
      >
        {starting ? '正在准备…' : '开始游戏'}
      </button>
    </section>
  )
}
