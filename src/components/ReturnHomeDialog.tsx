import { useEffect, useRef, type KeyboardEvent } from 'react'

export interface ReturnHomeDialogProps {
  focusEnabled: boolean
  onCancel: () => void
  onConfirm: () => void
}

export function ReturnHomeDialog({ focusEnabled, onCancel, onConfirm }: ReturnHomeDialogProps) {
  const continueButtonRef = useRef<HTMLButtonElement>(null)
  const confirmButtonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null

    return () => previousFocus?.focus()
  }, [])

  useEffect(() => {
    if (focusEnabled) {
      continueButtonRef.current?.focus()
    } else {
      continueButtonRef.current?.blur()
      confirmButtonRef.current?.blur()
    }
  }, [focusEnabled])

  const containFocus = (event: KeyboardEvent<HTMLElement>) => {
    if (!focusEnabled || event.key !== 'Tab') return

    if (event.shiftKey && event.target === continueButtonRef.current) {
      event.preventDefault()
      confirmButtonRef.current?.focus()
    } else if (!event.shiftKey && event.target === confirmButtonRef.current) {
      event.preventDefault()
      continueButtonRef.current?.focus()
    }
  }

  return (
    <div className="game-over-overlay return-home-overlay">
      <section
        className="game-over-dialog return-home-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="return-home-title"
        onKeyDown={containFocus}
      >
        <h2 id="return-home-title">返回首页？</h2>
        <p>当前成绩会保存，本局将结束。</p>
        <div className="dialog-actions">
          <button ref={continueButtonRef} type="button" onClick={onCancel}>
            继续游戏
          </button>
          <button ref={confirmButtonRef} type="button" onClick={onConfirm}>
            确认返回
          </button>
        </div>
      </section>
    </div>
  )
}
