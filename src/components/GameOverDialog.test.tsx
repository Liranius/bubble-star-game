import { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { GameOverDialog } from './GameOverDialog'

afterEach(cleanup)

function DialogHost() {
  const [open, setOpen] = useState(false)

  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        打开结束弹窗
      </button>
      {open && (
        <GameOverDialog
          score={11}
          highScore={20}
          focusEnabled
          onRestart={() => setOpen(false)}
        />
      )}
    </>
  )
}

describe('GameOverDialog', () => {
  it('shows restart as the only action and restores trigger focus on unmount', () => {
    render(<DialogHost />)
    const trigger = screen.getByRole('button', { name: '打开结束弹窗' })
    trigger.focus()
    fireEvent.click(trigger)

    const restart = screen.getByRole('button', { name: '再玩一次' })
    expect(restart).toHaveFocus()
    expect(screen.queryByRole('button', { name: '返回首页' })).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: '游戏结束' })).toHaveTextContent('本局分数11')
    expect(screen.getByRole('dialog', { name: '游戏结束' })).toHaveTextContent('最高纪录20')

    fireEvent.click(restart)

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })

  it('blurs restart while phone-landscape focus is disabled', () => {
    const view = render(
      <GameOverDialog score={0} highScore={0} focusEnabled onRestart={() => undefined} />,
    )
    const restart = screen.getByRole('button', { name: '再玩一次' })
    expect(restart).toHaveFocus()

    view.rerender(
      <GameOverDialog score={0} highScore={0} focusEnabled={false} onRestart={() => undefined} />,
    )
    expect(restart).not.toHaveFocus()
  })
})
