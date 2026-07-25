import { useCallback, useRef, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'

export interface PwaUpdateState {
  updateAvailable: boolean
  applyUpdate: () => Promise<void>
  dismissUpdate: () => void
}

const registerOptions = {
  onRegisterError(error: unknown) {
    console.error('PWA registration failed', error)
  },
}

const TAKEOVER_TIMEOUT_MS = 10_000

export function usePwaUpdate(): PwaUpdateState {
  const [dismissed, setDismissed] = useState(false)
  const updateInFlight = useRef<Promise<void> | null>(null)
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW(registerOptions)

  const applyUpdate = useCallback(() => {
    if (updateInFlight.current) return updateInFlight.current

    let cleanup: () => void = () => undefined
    const updateRequest = new Promise<void>((resolve, reject) => {
      const serviceWorker = typeof navigator === 'undefined'
        ? undefined
        : navigator.serviceWorker
      if (!serviceWorker) {
        reject(new Error('Service Worker container unavailable'))
        return
      }

      let updateFinished = false
      let controllerChanged = false
      const finishWhenReady = () => {
        if (updateFinished && controllerChanged) resolve()
      }
      const handleControllerChange = () => {
        controllerChanged = true
        finishWhenReady()
      }

      serviceWorker.addEventListener('controllerchange', handleControllerChange)
      const timeout = setTimeout(() => {
        reject(new Error('Service Worker takeover timed out'))
      }, TAKEOVER_TIMEOUT_MS)
      cleanup = () => {
        serviceWorker.removeEventListener('controllerchange', handleControllerChange)
        clearTimeout(timeout)
      }

      try {
        updateServiceWorker(true).then(() => {
          updateFinished = true
          finishWhenReady()
        }, reject)
      } catch (error) {
        reject(error)
      }
    })

    const activeUpdate = updateRequest
      .catch((error: unknown) => {
        console.error('PWA update failed', error)
        setNeedRefresh(false)
      })
      .finally(cleanup)
    updateInFlight.current = activeUpdate
    void activeUpdate.then(() => {
      if (updateInFlight.current === activeUpdate) {
        updateInFlight.current = null
      }
    })
    return activeUpdate
  }, [setNeedRefresh, updateServiceWorker])

  const dismissUpdate = useCallback(() => {
    setDismissed(true)
  }, [])

  return {
    updateAvailable: needRefresh && !dismissed,
    applyUpdate,
    dismissUpdate,
  }
}
