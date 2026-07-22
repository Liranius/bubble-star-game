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
          onHome={() => setOpen(false)}
        />
      )}
    </>
  )
}

describe('GameOverDialog', () => {
  it.each(['再玩一次', '返回首页'])('restores trigger focus after %s unmounts the dialog', (action) => {
    render(<DialogHost />)
    const trigger = screen.getByRole('button', { name: '打开结束弹窗' })
    trigger.focus()
    fireEvent.click(trigger)
    expect(screen.getByRole('button', { name: '再玩一次' })).toHaveFocus()

    fireEvent.click(screen.getByRole('button', { name: action }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })
})
