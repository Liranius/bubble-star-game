import { useEffect, useLayoutEffect, useRef } from 'react'
import {
  FUSED_TILT_STALE_MS,
  FusedTiltController,
  type DeviceGravitySample,
} from '../game/fusedTilt'

const DEGREES_TO_RADIANS = Math.PI / 180

export type MotionPermissionStatus = 'idle' | 'granted' | 'denied' | 'unsupported'

interface DeviceMotionConstructor {
  requestPermission?: () => Promise<'granted' | 'denied'>
}

export async function requestDeviceMotionPermission(): Promise<MotionPermissionStatus> {
  if (typeof DeviceMotionEvent === 'undefined') return 'unsupported'
  const requestPermission = (DeviceMotionEvent as unknown as DeviceMotionConstructor)
    .requestPermission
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
  useLayoutEffect(() => {
    onTiltRef.current = onTilt
    onResetRef.current = onReset
    onUnavailableRef.current = onUnavailable
  }, [onTilt, onReset, onUnavailable])

  useEffect(() => {
    if (!enabled) return

    const controller = new FusedTiltController()
    let staleTimer: number | null = null

    const clearStaleTimer = () => {
      if (staleTimer === null) return
      window.clearTimeout(staleTimer)
      staleTimer = null
    }

    const emitChangedState = (at: number) => {
      const result = controller.advance(at)
      if (result.changed) onTiltRef.current(result.angle, at)
    }

    const scheduleStaleCheck = () => {
      clearStaleTimer()
      staleTimer = window.setTimeout(() => {
        staleTimer = null
        emitChangedState(performance.now())
      }, FUSED_TILT_STALE_MS)
    }

    const handleMotion = (event: DeviceMotionEvent) => {
      const at = performance.now()
      const gamma = event.rotationRate?.gamma
      if (typeof gamma === 'number' && Number.isFinite(gamma)) {
        controller.pushGyroscope(gamma * DEGREES_TO_RADIANS, at)
      } else {
        controller.disableGyroscope(at)
      }

      const gravity = event.accelerationIncludingGravity
      const sample: DeviceGravitySample = {
        x: typeof gravity?.x === 'number' ? -gravity.x : gravity?.x,
        y: gravity?.y,
        z: gravity?.z,
      }
      if (controller.pushAcceleration(sample, at)) scheduleStaleCheck()
      emitChangedState(at)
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
      clearStaleTimer()
      controller.reset()
      onResetRef.current()
    }
  }, [enabled])
}
