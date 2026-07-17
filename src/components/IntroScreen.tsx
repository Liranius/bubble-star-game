export interface IntroScreenProps {
  onStart: () => void
}

export function IntroScreen({ onStart }: IntroScreenProps) {
  return (
    <section className="intro-screen" aria-labelledby="intro-title">
      <p className="intro-screen__eyebrow">星光碰碰乐</p>
      <h1 id="intro-title">气泡星星</h1>
      <p className="intro-screen__instructions">
        移动位置，点击投放，同色同阶星星即可合成
      </p>
      <button className="intro-screen__start" type="button" onClick={onStart}>
        开始游戏
      </button>
    </section>
  )
}
