import { SettingsIcon } from './SettingsIcon'

export interface IntroScreenProps {
  highScore: number
  starting: boolean
  onOpenSettings: () => void
  onStart: () => void
}

export function IntroScreen({
  highScore,
  starting,
  onOpenSettings,
  onStart,
}: IntroScreenProps) {
  return (
    <section className="intro-screen" aria-labelledby="intro-title">
      <p className="intro-screen__eyebrow">星光碰碰乐</p>
      <h1 id="intro-title">气泡星星</h1>
      <p className="intro-screen__instructions">
        移动位置，点击投放，同色同阶星星即可合成
      </p>
      <p className="intro-screen__record">
        历史最高分 <strong>{highScore}</strong>
      </p>
      <div className="intro-screen__options">
        <button className="intro-screen__option" type="button" onClick={onOpenSettings}>
          <SettingsIcon />
          <span>设置</span>
        </button>
      </div>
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
