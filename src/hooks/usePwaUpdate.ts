import { useCallback, useEffect, useRef, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'

export interface PwaUpdateState {
  updateAvailable: boolean
  updateStatus: UpdateStatus
  applyUpdate: () => Promise<void>
  dismissUpdate: () => void
}

type UpdateStatus = 'idle' | 'updating' | 'failed'
const TAKEOVER_TIMEOUT_MS = 10_000
const CHECK_INTERVAL_MS = 60 * 60 * 1000

function useUpdateChecks(registration?: ServiceWorkerRegistration) {
  useEffect(() => {
    if (!registration) return
    let checking = false
    const check = async () => {
      if (
        checking ||
        document.hidden ||
        !navigator.onLine ||
        !registration.active ||
        registration.installing ||
        registration.waiting
      )
        return
      checking = true
      try {
        await registration.update()
      } catch {
        // Keep the cached game playable until the next foreground or online check.
      } finally {
        checking = false
      }
    }

    void check()
    const timer = window.setInterval(check, CHECK_INTERVAL_MS)
    document.addEventListener('visibilitychange', check)
    window.addEventListener('online', check)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('online', check)
    }
  }, [registration])
}

const reloadPage = () => window.location.reload()

export function usePwaUpdate(reload = reloadPage): PwaUpdateState {
  const [registration, setRegistration] = useState<ServiceWorkerRegistration>()
  const [reloadReady, setReloadReady] = useState(false)
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus>('idle')
  const [dismissed, setDismissed] = useState(false)
  const updateInFlight = useRef<Promise<void> | null>(null)
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW: (_, worker) => setRegistration(worker),
    // Another tab can activate the worker. This tab still needs the player's consent.
    onNeedReload: () => setReloadReady(true),
    onRegisterError(error) {
      console.error('PWA registration failed', error)
    },
  })
  useUpdateChecks(registration)

  const applyUpdate = useCallback(() => {
    if (updateInFlight.current) return updateInFlight.current

    if (reloadReady) {
      reload()
      return Promise.resolve()
    }
    setUpdateStatus('updating')
    let cleanup: () => void = () => undefined
    const updateRequest = new Promise<void>((resolve, reject) => {
      const serviceWorker = typeof navigator === 'undefined' ? undefined : navigator.serviceWorker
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
      .then(reload)
      .catch((error: unknown) => {
        console.error('PWA update failed', error)
        setUpdateStatus('failed')
      })
      .finally(cleanup)
    updateInFlight.current = activeUpdate
    void activeUpdate.then(() => {
      if (updateInFlight.current === activeUpdate) {
        updateInFlight.current = null
      }
    })
    return activeUpdate
  }, [reload, reloadReady, updateServiceWorker])

  const dismissUpdate = useCallback(() => {
    setDismissed(true)
  }, [])

  return {
    updateAvailable: (needRefresh || reloadReady) && !dismissed,
    updateStatus,
    applyUpdate,
    dismissUpdate,
  }
}
