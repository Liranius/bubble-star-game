import { useEffect, useRef } from 'react'

export const SHAKE_THRESHOLD = 8
export const SHAKE_COOLDOWN_MS = 2_000

export type MotionPermissionStatus = 'idle' | 'granted' | 'denied' | 'unsupported'
export type ShakeDirection = -1 | 1

export interface ShakeCommand {
  direction: ShakeDirection
  strength: number
}

interface DeviceMotionConstructor {
  requestPermission?: () => Promise<'granted' | 'denied'>
}

export async function requestDeviceMotionPermission(): Promise<MotionPermissionStatus> {
  if (typeof DeviceMotionEvent === 'undefined') return 'unsupported'
  const requestPermission = (DeviceMotionEvent as unknown as DeviceMotionConstructor).requestPermission
  if (!requestPermission) return 'granted'
  try {
    return await requestPermission.call(DeviceMotionEvent)
  } catch {
    return 'denied'
  }
}

interface UseDeviceShakeOptions {
  enabled: boolean
  onShake: (command: ShakeCommand) => void
  onUnavailable?: () => void
}

export function useDeviceShake({ enabled, onShake, onUnavailable }: UseDeviceShakeOptions): void {
  const onShakeRef = useRef(onShake)
  const onUnavailableRef = useRef(onUnavailable)
  const previousGravityXRef = useRef<number | null>(null)
  const lastShakeAtRef = useRef<number | null>(null)
  onShakeRef.current = onShake
  onUnavailableRef.current = onUnavailable

  useEffect(() => {
    const reset = () => {
      previousGravityXRef.current = null
      lastShakeAtRef.current = null
    }

    if (!enabled) {
      reset()
      return
    }

    const handleMotion = (event: DeviceMotionEvent) => {
      const accelerationX = event.acceleration?.x
      let value: number | null = null

      if (typeof accelerationX === 'number' && Number.isFinite(accelerationX)) {
        value = accelerationX
      } else {
        const gravityX = event.accelerationIncludingGravity?.x
        if (typeof gravityX !== 'number' || !Number.isFinite(gravityX)) return
        const previousGravityX = previousGravityXRef.current
        previousGravityXRef.current = gravityX
        if (previousGravityX === null) return
        value = gravityX - previousGravityX
      }

      if (Math.abs(value) < SHAKE_THRESHOLD) return
      const now = Date.now()
      const lastShakeAt = lastShakeAtRef.current
      if (lastShakeAt !== null && now - lastShakeAt < SHAKE_COOLDOWN_MS) return

      lastShakeAtRef.current = now
      const direction: ShakeDirection = value < 0 ? -1 : 1
      const strength = Math.min(1.5, Math.max(0.75, Math.abs(value) / 12))
      onShakeRef.current({ direction, strength })
    }

    try {
      window.addEventListener('devicemotion', handleMotion)
    } catch {
      reset()
      onUnavailableRef.current?.()
      return
    }
    return () => {
      window.removeEventListener('devicemotion', handleMotion)
      reset()
    }
  }, [enabled])
}
