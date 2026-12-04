import { useEffect, useRef, type KeyboardEvent } from 'react'
import type { PwaUpdateState } from '../hooks/usePwaUpdate'

export interface UpdateDialogProps {
  inGame?: boolean
  status?: PwaUpdateState['updateStatus']
  focusEnabled: boolean
  onUpdate: () => void
  onDismiss: () => void
}

export function UpdateDialog({
  focusEnabled,
  onUpdate,
  onDismiss,
  inGame,
  status,
}: UpdateDialogProps) {
  const updating = status === 'updating'
  const failed = status === 'failed'
  const dialogRef = useRef<HTMLElement>(null)
  const updateButtonRef = useRef<HTMLButtonElement>(null)
  const laterButtonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    return () => previousFocus?.focus()
  }, [])

  useEffect(() => {
    if (focusEnabled) {
      updateButtonRef.current?.focus()
      return
    }
    const activeElement = document.activeElement
    if (activeElement instanceof HTMLElement && dialogRef.current?.contains(activeElement)) {
      activeElement.blur()
    }
  }, [focusEnabled])

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      if (!updating) onDismiss()
      return
    }
    if (!focusEnabled || event.key !== 'Tab') return
    if (event.shiftKey && event.target === updateButtonRef.current) {
      event.preventDefault()
      laterButtonRef.current?.focus()
    } else if (!event.shiftKey && event.target === laterButtonRef.current) {
      event.preventDefault()
      updateButtonRef.current?.focus()
    }
  }

  return (
    <div className="game-over-overlay update-overlay">
      <section
        ref={dialogRef}
        className="game-over-dialog update-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="update-title"
        aria-describedby="update-description"
        onKeyDown={handleKeyDown}
      >
        <h2 id="update-title">发现新版本</h2>
        <p id="update-description" aria-live="polite">
          {failed
            ? '更新失败，请重试或稍后再更新。'
            : inGame
              ? '更新前会自动保存本局，重载后可继续游戏。'
              : '更新后将重新载入游戏。'}
        </p>
        <div className="dialog-actions update-dialog__actions">
          <button
            ref={updateButtonRef}
            type="button"
            aria-disabled={updating}
            onClick={updating ? undefined : onUpdate}
          >
            {updating ? '更新中…' : failed ? '重试更新' : '立即更新'}
          </button>
          <button
            ref={laterButtonRef}
            type="button"
            aria-disabled={updating}
            onClick={updating ? undefined : onDismiss}
          >
            {inGame ? '继续游戏' : '稍后'}
          </button>
        </div>
      </section>
    </div>
  )
}
