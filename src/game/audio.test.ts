import { afterEach, describe, expect, it, vi } from 'vitest'
import { GameAudio } from './audio'

describe('GameAudio', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('stops an active tone immediately when muted', () => {
    const stop = vi.fn()

    class FakeAudioContext {
      readonly currentTime = 0
      readonly destination = {}
      readonly state = 'running'

      createOscillator() {
        return {
          connect: vi.fn(),
          disconnect: vi.fn(),
          frequency: {
            exponentialRampToValueAtTime: vi.fn(),
            setValueAtTime: vi.fn(),
          },
          onended: null as (() => void) | null,
          start: vi.fn(),
          stop,
          type: 'sine',
        }
      }

      createGain() {
        return {
          connect: vi.fn(),
          disconnect: vi.fn(),
          gain: {
            exponentialRampToValueAtTime: vi.fn(),
            setValueAtTime: vi.fn(),
          },
        }
      }

      close() {
        return Promise.resolve()
      }

      resume() {
        return Promise.resolve()
      }
    }

    vi.stubGlobal('AudioContext', FakeAudioContext)

    const audio = new GameAudio(false)
    audio.playGameOver()
    expect(stop).toHaveBeenCalledWith(0.42)

    audio.setMuted(true)

    expect(stop).toHaveBeenLastCalledWith()
    expect(stop).toHaveBeenCalledTimes(2)
  })
})
