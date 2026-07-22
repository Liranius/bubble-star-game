import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ReturnHomeDialog } from './ReturnHomeDialog'

afterEach(cleanup)

describe('ReturnHomeDialog', () => {
  it('focuses continue, contains Tab focus, invokes both actions, and restores focus', () => {
    const trigger = document.createElement('button')
    document.body.append(trigger)
    trigger.focus()
    const onCancel = vi.fn()
    const onConfirm = vi.fn()
    const view = render(
      <ReturnHomeDialog
        focusEnabled
        onCancel={onCancel}
        onConfirm={onConfirm}
      />,
    )

    const continueButton = screen.getByRole('button', { name: '继续游戏' })
    const confirmButton = screen.getByRole('button', { name: '确认返回' })
    expect(continueButton).toHaveFocus()

    expect(fireEvent.keyDown(continueButton, { key: 'Tab', shiftKey: true })).toBe(false)
    expect(confirmButton).toHaveFocus()
    expect(fireEvent.keyDown(confirmButton, { key: 'Tab' })).toBe(false)
    expect(continueButton).toHaveFocus()

    fireEvent.click(continueButton)
    fireEvent.click(confirmButton)
    expect(onCancel).toHaveBeenCalledOnce()
    expect(onConfirm).toHaveBeenCalledOnce()

    view.unmount()
    expect(trigger).toHaveFocus()
    trigger.remove()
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
