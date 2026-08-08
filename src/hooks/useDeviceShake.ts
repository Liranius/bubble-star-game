import { useEffect, useRef } from 'react'
import { ShakeDetector, type ShakeCommand } from '../game/shakeDetection'

export {
  SHAKE_COOLDOWN_MS,
  SHAKE_THRESHOLD,
  type ShakeCommand,
  type ShakeDirection,
  type ShakeSample,
} from '../game/shakeDetection'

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

interface UseDeviceShakeOptions {
  enabled: boolean
  onShake: (command: ShakeCommand) => void
  onUnavailable?: () => void
}

export function useDeviceShake({ enabled, onShake, onUnavailable }: UseDeviceShakeOptions): void {
  const onShakeRef = useRef(onShake)
  const onUnavailableRef = useRef(onUnavailable)
  const detectorRef = useRef<ShakeDetector | null>(null)
  if (detectorRef.current === null) detectorRef.current = new ShakeDetector()
  onShakeRef.current = onShake
  onUnavailableRef.current = onUnavailable

  useEffect(() => {
    const detector = detectorRef.current!

    if (!enabled) {
      detector.reset()
      return
    }

    const handleMotion = (event: DeviceMotionEvent) => {
      const command = detector.push({
        accelerationX: event.acceleration?.x,
        gravityX: event.accelerationIncludingGravity?.x,
      }, Date.now())
      if (command !== null) onShakeRef.current(command)
    }

    try {
      window.addEventListener('devicemotion', handleMotion)
    } catch {
      detector.reset()
      onUnavailableRef.current?.()
      return
    }
    return () => {
      window.removeEventListener('devicemotion', handleMotion)
      detector.reset()
    }
  }, [enabled])
}
