import { useEffect, useLayoutEffect, useRef } from 'react'
import { GravityAngleFilter, ThreeStateTiltMapper } from '../game/threeStateTilt'

const STALE_MS = 500

export type MotionPermissionStatus = 'idle' | 'granted' | 'denied' | 'unsupported'

interface DeviceMotionConstructor {
  requestPermission?: () => Promise<'granted' | 'denied'>
}

export async function requestDeviceMotionPermission(): Promise<MotionPermissionStatus> {
  const sensor = window.DeviceMotionEvent ?? window.DeviceOrientationEvent
  if (!sensor) return 'unsupported'
  const requestPermission = (sensor as unknown as DeviceMotionConstructor).requestPermission
  if (!requestPermission) return 'granted'
  try {
    return await requestPermission.call(sensor)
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

    const filter = new GravityAngleFilter()
    const mapper = new ThreeStateTiltMapper()
    let staleTimer: number | undefined
    let usingGravity = false

    function emit(angle: number, at: number) {
      const result = mapper.pushAngle(angle)
      if (result.changed) onTiltRef.current(result.angle, at)
      window.clearTimeout(staleTimer)
      staleTimer = window.setTimeout(() => {
        usingGravity = false
        filter.reset()
        if (mapper.pushAngle(0).changed) onTiltRef.current(0, performance.now())
      }, STALE_MS)
    }

    function handleMotion(event: DeviceMotionEvent) {
      const gravity = event.accelerationIncludingGravity
      if (!gravity) return
      const at = performance.now()
      // Normalize browser gravity into the same right-down, upright coordinate system as WeChat.
      const { x, y, z } = gravity
      const polarity = typeof y === 'number' && y < 0 ? -1 : 1
      const angle = filter.push(
        {
          x: typeof x === 'number' ? -x * polarity : x,
          y: typeof y === 'number' ? y * polarity : y,
          z,
        },
        at,
      )
      if (angle === null) return
      usingGravity = true
      emit(angle, at)
    }

    function handleOrientation(event: DeviceOrientationEvent) {
      if (usingGravity || event.gamma === null || !Number.isFinite(event.gamma)) return
      emit((event.gamma * Math.PI) / 180, performance.now())
    }

    let motionRegistered = false
    try {
      window.addEventListener('devicemotion', handleMotion)
      motionRegistered = true
      window.addEventListener('deviceorientation', handleOrientation)
    } catch {
      if (motionRegistered) window.removeEventListener('devicemotion', handleMotion)
      onResetRef.current()
      onUnavailableRef.current?.()
      return
    }

    return () => {
      window.removeEventListener('devicemotion', handleMotion)
      window.removeEventListener('deviceorientation', handleOrientation)
      window.clearTimeout(staleTimer)
      onResetRef.current()
    }
  }, [enabled])
}
