export function OrientationGate() {
  return (
    <div className="orientation-gate" role="status" aria-live="polite">
      <span className="orientation-gate__icon" aria-hidden="true">
        ↻
      </span>
      <strong>请旋转手机至竖屏</strong>
      <span>游戏已暂停，转回竖屏后继续</span>
    </div>
  )
}
