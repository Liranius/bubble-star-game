import { useEffect, useRef } from 'react'
import {
  mapGravitySampleToTilt,
  type DeviceGravitySample,
} from '../game/tiltGravity'

export type MotionPermissionStatus = 'idle' | 'granted' | 'denied' | 'unsupported'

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

interface UseDeviceTiltOptions {
  enabled: boolean
  onTilt: (tiltRadians: number, at: number) => void
  onReset: () => void
  onUnavailable?: () => void
}

export function useDeviceTilt({
  enabled,
  onTilt,
  onReset,
  onUnavailable,
}: UseDeviceTiltOptions): void {
  const onTiltRef = useRef(onTilt)
  const onResetRef = useRef(onReset)
  const onUnavailableRef = useRef(onUnavailable)
  onTiltRef.current = onTilt
  onResetRef.current = onReset
  onUnavailableRef.current = onUnavailable

  useEffect(() => {
    if (!enabled) return

    const handleMotion = (event: DeviceMotionEvent) => {
      const gravity = event.accelerationIncludingGravity
      const sample: DeviceGravitySample = {
        x: gravity?.x,
        y: gravity?.y,
        z: gravity?.z,
      }
      const tilt = mapGravitySampleToTilt(sample, -1)
      if (tilt !== null) onTiltRef.current(tilt, performance.now())
    }

    try {
      window.addEventListener('devicemotion', handleMotion)
    } catch {
      onResetRef.current()
      onUnavailableRef.current?.()
      return
    }

    return () => {
      window.removeEventListener('devicemotion', handleMotion)
      onResetRef.current()
    }
  }, [enabled])
}
