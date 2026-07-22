import { afterEach, describe, expect, it, vi } from 'vitest'
import { GameAudio } from './audio'

const installAudioContext = () => {
  const setFrequency = vi.fn()
  const rampFrequency = vi.fn()
  const start = vi.fn()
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
          exponentialRampToValueAtTime: rampFrequency,
          setValueAtTime: setFrequency,
        },
        onended: null as (() => void) | null,
        start,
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
  return { rampFrequency, setFrequency, start, stop }
}

describe('GameAudio', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('maps the merged star tier to the bubble-star pitch', () => {
    const tone = installAudioContext()
    const audio = new GameAudio(false)

    audio.playMerge(2)

    expect(tone.setFrequency).toHaveBeenCalledWith(460, 0)
    expect(tone.rampFrequency).toHaveBeenCalledWith(460, 0.16)
    expect(tone.stop).toHaveBeenCalledWith(0.16)
  })

  it('plays the dedicated rising clear tone', () => {
    const tone = installAudioContext()
    const audio = new GameAudio(false)

    audio.playClear()

    expect(tone.setFrequency).toHaveBeenCalledWith(620, 0)
    expect(tone.rampFrequency).toHaveBeenCalledWith(980, 0.22)
    expect(tone.stop).toHaveBeenCalledWith(0.22)
  })

  it.each([
    [2, 520],
    [3, 600],
    [4, 680],
    [7, 920],
    [20, 920],
  ])('maps combo count %s to capped pitch %s', (count, frequency) => {
    const tone = installAudioContext()
    const audio = new GameAudio(false)

    audio.playCombo(count)

    expect(tone.setFrequency).toHaveBeenCalledWith(frequency, 0)
    expect(tone.rampFrequency).toHaveBeenCalledWith(frequency + 120, 0.12)
    expect(tone.stop).toHaveBeenCalledWith(0.12)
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
