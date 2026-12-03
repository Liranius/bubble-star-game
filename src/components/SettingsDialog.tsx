import { useEffect, useRef, type KeyboardEvent } from 'react'
import type { GameSettings } from '../game/gameSettings'
import { SettingsIcon } from './SettingsIcon'
import { PREVIEW_PRACTICE_NOTE, previewPracticeHint } from '../ui/tutorialBoard'

export interface SettingsDialogProps {
  settings: GameSettings
  focusEnabled: boolean
  onChange: (settings: GameSettings) => void
  onClose: () => void
  onTutorial?: () => void
  onPracticeNext?: () => void
}

const SETTINGS = [
  { key: 'soundEnabled', label: '开启音效' },
  { key: 'showNext', label: '展示下一个' },
] as const

export function SettingsDialog({
  settings,
  focusEnabled,
  onChange,
  onClose,
  onTutorial,
  onPracticeNext,
}: SettingsDialogProps) {
  const dialogRef = useRef<HTMLElement>(null)
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const tutorialRef = useRef<HTMLButtonElement>(null)
  const inputRefs = useRef<Array<HTMLInputElement | null>>([])
  const practice = !!onPracticeNext

  useEffect(() => {
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null

    return () => previousFocus?.focus()
  }, [])

  useEffect(() => {
    if (focusEnabled) {
      const initialFocus = practice ? inputRefs.current[1] : closeButtonRef.current
      initialFocus?.focus()
      return
    }

    const activeElement = document.activeElement
    if (activeElement instanceof HTMLElement && dialogRef.current?.contains(activeElement)) {
      activeElement.blur()
    }
  }, [focusEnabled, practice])

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      onClose()
      return
    }

    if (!focusEnabled || event.key !== 'Tab') return

    const lastInput = tutorialRef.current ?? inputRefs.current.at(-1)
    if (event.shiftKey && event.target === closeButtonRef.current) {
      event.preventDefault()
      lastInput?.focus()
    } else if (!event.shiftKey && event.target === lastInput) {
      event.preventDefault()
      closeButtonRef.current?.focus()
    }
  }

  return (
    <div className="game-over-overlay settings-overlay">
      <section
        ref={dialogRef}
        className="game-over-dialog settings-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        onKeyDown={handleKeyDown}
      >
        <header>
          <SettingsIcon />
          <h2 id="settings-title">设置</h2>
          <button ref={closeButtonRef} type="button" aria-label="关闭设置" onClick={onClose}>
            <span className="settings-dialog__close-face" aria-hidden="true">
              ×
            </span>
          </button>
        </header>
        <div className="settings-dialog__options">
          {SETTINGS.map(({ key, label }, index) =>
            practice && key === 'soundEnabled' ? (
              <div key={key} className="preview-practice" role="status">
                {previewPracticeHint(settings.showNext).map((line) => (
                  <strong key={line}>{line}</strong>
                ))}
                <span>{PREVIEW_PRACTICE_NOTE}</span>
              </div>
            ) : (
              <label className="settings-option" key={key}>
                <input
                  ref={(input) => {
                    inputRefs.current[index] = input
                  }}
                  type="checkbox"
                  checked={settings[key]}
                  onChange={(event) =>
                    onChange({
                      ...settings,
                      [key]: event.currentTarget.checked,
                    })
                  }
                />
                <span className="settings-option__check" aria-hidden="true" />
                <span>{label}</span>
              </label>
            ),
          )}
          {(onTutorial || onPracticeNext) && (
            <button
              ref={tutorialRef}
              type="button"
              className="tutorial-entry"
              onClick={onPracticeNext ?? onTutorial}
            >
              {onPracticeNext ? '下一步' : '新手教学'}
            </button>
          )}
        </div>
      </section>
    </div>
  )
}
