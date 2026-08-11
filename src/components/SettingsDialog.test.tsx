import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SettingsDialog } from './SettingsDialog'
import { SettingsIcon } from './SettingsIcon'

afterEach(cleanup)

const createProps = () => ({
  settings: { soundEnabled: true, showNext: true },
  focusEnabled: true,
  onChange: vi.fn(),
  onClose: vi.fn(),
})

describe('SettingsDialog', () => {
  it('renders two native checkbox settings', () => {
    render(<SettingsDialog {...createProps()} />)

    expect(screen.getByRole('dialog', { name: '设置' })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: '开启音效' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: '展示下一个' })).toBeChecked()
  })

  it('updates one field without changing the other', () => {
    const props = createProps()
    render(<SettingsDialog {...props} />)

    fireEvent.click(screen.getByRole('checkbox', { name: '展示下一个' }))

    expect(props.onChange).toHaveBeenCalledWith({
      soundEnabled: true,
      showNext: false,
    })
  })

  it('focuses close, contains Tab, and closes on Escape', () => {
    const props = createProps()
    render(<SettingsDialog {...props} />)
    const dialog = screen.getByRole('dialog', { name: '设置' })
    const close = screen.getByRole('button', { name: '关闭设置' })
    expect(close.querySelector('.settings-dialog__close-face')).toHaveTextContent('×')
    const sound = screen.getByRole('checkbox', { name: '开启音效' })
    const next = screen.getByRole('checkbox', { name: '展示下一个' })

    expect(close).toHaveFocus()
    expect(fireEvent.keyDown(close, { key: 'Tab', shiftKey: true })).toBe(false)
    expect(next).toHaveFocus()
    expect(fireEvent.keyDown(next, { key: 'Tab' })).toBe(false)
    expect(close).toHaveFocus()

    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(props.onClose).toHaveBeenCalledOnce()

    fireEvent.keyDown(sound, { key: 'Escape' })
    expect(props.onClose).toHaveBeenCalledTimes(2)
  })

  it('removes focus from dialog controls when focus is disabled', () => {
    const props = createProps()
    const view = render(<SettingsDialog {...props} />)
    const close = screen.getByRole('button', { name: '关闭设置' })
    const sound = screen.getByRole('checkbox', { name: '开启音效' })

    sound.focus()
    expect(sound).toHaveFocus()
    view.rerender(<SettingsDialog {...props} focusEnabled={false} />)

    expect(close).not.toHaveFocus()
    expect(sound).not.toHaveFocus()
    expect(screen.getByRole('checkbox', { name: '展示下一个' })).not.toHaveFocus()
  })

  it('restores the previously focused control on unmount', () => {
    const trigger = document.createElement('button')
    document.body.append(trigger)
    trigger.focus()
    const view = render(<SettingsDialog {...createProps()} />)

    view.unmount()

    expect(trigger).toHaveFocus()
    trigger.remove()
  })
})

describe('SettingsIcon', () => {
  it('renders the fixed decorative svg contract', () => {
    const { container } = render(<SettingsIcon />)
    const icon = container.querySelector('svg')

    expect(icon).toHaveAttribute('viewBox', '0 0 24 24')
    expect(icon).toHaveAttribute('width', '20')
    expect(icon).toHaveAttribute('height', '20')
    expect(icon).toHaveAttribute('aria-hidden', 'true')
  })
})
