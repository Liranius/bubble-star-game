import { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ReturnHomeDialog } from './ReturnHomeDialog'

afterEach(cleanup)

interface DialogHostProps {
  onCancel: () => void
  onConfirm: () => void
}

function DialogHost({ onCancel, onConfirm }: DialogHostProps) {
  const [open, setOpen] = useState(false)
  const closeWith = (callback: () => void) => {
    callback()
    setOpen(false)
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        请求返回首页
      </button>
      {open && (
        <ReturnHomeDialog
          focusEnabled
          onCancel={() => closeWith(onCancel)}
          onConfirm={() => closeWith(onConfirm)}
        />
      )}
    </>
  )
}

describe('ReturnHomeDialog', () => {
  it('focuses continue, contains Tab focus, and restores focus', () => {
    const trigger = document.createElement('button')
    document.body.append(trigger)
    trigger.focus()
    const view = render(
      <ReturnHomeDialog
        focusEnabled
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
      />,
    )

    const continueButton = screen.getByRole('button', { name: '继续游戏' })
    const confirmButton = screen.getByRole('button', { name: '确认返回' })
    expect(continueButton).toHaveFocus()

    expect(fireEvent.keyDown(continueButton, { key: 'Tab', shiftKey: true })).toBe(false)
    expect(confirmButton).toHaveFocus()
    expect(fireEvent.keyDown(confirmButton, { key: 'Tab' })).toBe(false)
    expect(continueButton).toHaveFocus()

    view.unmount()
    expect(trigger).toHaveFocus()
    trigger.remove()
  })

  it.each([
    ['继续游戏', 'cancel'],
    ['确认返回', 'confirm'],
  ] as const)('invokes %s and restores focus after the parent unmounts', (action, callback) => {
    const onCancel = vi.fn()
    const onConfirm = vi.fn()
    render(<DialogHost onCancel={onCancel} onConfirm={onConfirm} />)
    const trigger = screen.getByRole('button', { name: '请求返回首页' })
    trigger.focus()
    fireEvent.click(trigger)

    fireEvent.click(screen.getByRole('button', { name: action }))

    expect(callback === 'cancel' ? onCancel : onConfirm).toHaveBeenCalledOnce()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })

  it('does not take focus while focus is disabled', () => {
    const trigger = document.createElement('button')
    document.body.append(trigger)
    trigger.focus()
    render(
      <ReturnHomeDialog
        focusEnabled={false}
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
      />,
    )

    expect(screen.getByRole('button', { name: '继续游戏' })).not.toHaveFocus()
    expect(trigger).toHaveFocus()
    trigger.remove()
  })
})
