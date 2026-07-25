import { useEffect, useRef, type KeyboardEvent } from 'react'

export interface UpdateDialogProps {
  focusEnabled: boolean
  onUpdate: () => void
  onDismiss: () => void
}

export function UpdateDialog({
  focusEnabled,
  onUpdate,
  onDismiss,
}: UpdateDialogProps) {
  const dialogRef = useRef<HTMLElement>(null)
  const updateButtonRef = useRef<HTMLButtonElement>(null)
  const laterButtonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null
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
      onDismiss()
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
        onKeyDown={handleKeyDown}
      >
        <h2 id="update-title">发现新版本</h2>
        <p>更新后将重新载入游戏。</p>
        <div className="dialog-actions update-dialog__actions">
          <button ref={updateButtonRef} type="button" onClick={onUpdate}>
            立即更新
          </button>
          <button ref={laterButtonRef} type="button" onClick={onDismiss}>
            稍后
          </button>
        </div>
      </section>
    </div>
  )
}
