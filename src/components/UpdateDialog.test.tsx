import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { UpdateDialog } from './UpdateDialog'

afterEach(cleanup)

const createProps = () => ({
  focusEnabled: true,
  onUpdate: vi.fn(),
  onDismiss: vi.fn(),
})

describe('UpdateDialog', () => {
  it('announces the update and exposes both decisions', () => {
    render(<UpdateDialog {...createProps()} />)
    const dialog = screen.getByRole('dialog', { name: '发现新版本' })
    expect(dialog).toBeInTheDocument()
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(screen.getByText('更新后将重新载入游戏。')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '立即更新' })).toHaveFocus()
    expect(screen.getByRole('button', { name: '稍后' })).toBeInTheDocument()
  })

  it('blocks duplicate actions during takeover and offers a retry if it fails', () => {
    const props = createProps()
    const view = render(<UpdateDialog {...props} status="updating" />)
    fireEvent.click(screen.getByRole('button', { name: '更新中…' }))
    fireEvent.click(screen.getByRole('button', { name: '稍后' }))
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(props.onUpdate).not.toHaveBeenCalled()
    expect(props.onDismiss).not.toHaveBeenCalled()
    view.rerender(<UpdateDialog {...props} status="failed" />)
    fireEvent.click(screen.getByRole('button', { name: '重试更新' }))
    expect(props.onUpdate).toHaveBeenCalledOnce()
  })

  it('dispatches update and dismissal actions', () => {
    const props = createProps()
    render(<UpdateDialog {...props} />)
    fireEvent.click(screen.getByRole('button', { name: '立即更新' }))
    fireEvent.click(screen.getByRole('button', { name: '稍后' }))
    expect(props.onUpdate).toHaveBeenCalledOnce()
    expect(props.onDismiss).toHaveBeenCalledOnce()
  })

  it('contains Tab focus and treats Escape as later', () => {
    const props = createProps()
    render(<UpdateDialog {...props} />)
    const dialog = screen.getByRole('dialog', { name: '发现新版本' })
    const update = screen.getByRole('button', { name: '立即更新' })
    const later = screen.getByRole('button', { name: '稍后' })

    expect(fireEvent.keyDown(update, { key: 'Tab', shiftKey: true })).toBe(false)
    expect(later).toHaveFocus()
    expect(fireEvent.keyDown(later, { key: 'Tab' })).toBe(false)
    expect(update).toHaveFocus()
    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(props.onDismiss).toHaveBeenCalledOnce()
  })

  it('removes dialog focus when focus is disabled', () => {
    const props = createProps()
    const view = render(<UpdateDialog {...props} />)
    const update = screen.getByRole('button', { name: '立即更新' })
    update.focus()
    view.rerender(<UpdateDialog {...props} focusEnabled={false} />)
    expect(update).not.toHaveFocus()
  })

  it('restores focus when unmounted', () => {
    const previousFocus = document.createElement('button')
    document.body.append(previousFocus)
    previousFocus.focus()

    const view = render(<UpdateDialog {...createProps()} />)
    expect(screen.getByRole('button', { name: '立即更新' })).toHaveFocus()

    view.unmount()
    expect(previousFocus).toHaveFocus()
    previousFocus.remove()
  })
})
