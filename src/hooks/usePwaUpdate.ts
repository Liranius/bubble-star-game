import { useCallback, useState } from 'react'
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

export function usePwaUpdate(): PwaUpdateState {
  const [dismissed, setDismissed] = useState(false)
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW(registerOptions)

  const applyUpdate = useCallback(async () => {
    try {
      await updateServiceWorker(true)
    } catch (error) {
      console.error('PWA update failed', error)
      setNeedRefresh(false)
    }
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
