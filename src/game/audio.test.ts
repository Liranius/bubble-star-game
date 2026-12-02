import { afterEach, describe, expect, it, vi } from 'vitest'
import { GameAudio } from './audio'

const installAudioContext = () => {
  const setFrequency = vi.fn()
  const rampFrequency = vi.fn()
  const start = vi.fn()
  const stop = vi.fn()
  const oscillatorDisconnect = vi.fn()
  const gainDisconnect = vi.fn()
  const copyToChannel = vi.fn()
  const createBuffer = vi.fn(() => ({ copyToChannel }))
  const bufferSource = {
    buffer: null as AudioBuffer | null,
    connect: vi.fn(),
    disconnect: vi.fn(),
    onended: null as (() => void) | null,
    start: vi.fn(),
    stop: vi.fn(),
  }
  const createBufferSource = vi.fn(() => bufferSource)
  const oscillator = {
    connect: vi.fn(),
    disconnect: oscillatorDisconnect,
    frequency: {
      exponentialRampToValueAtTime: rampFrequency,
      setValueAtTime: setFrequency,
    },
    onended: null as (() => void) | null,
    start,
    stop,
    type: 'sine',
  }

  class FakeAudioContext {
    readonly currentTime = 0
    readonly destination = {}
    readonly state = 'running'

    createBuffer = createBuffer
    createBufferSource = createBufferSource

    createOscillator() {
      return oscillator
    }

    createGain() {
      return {
        connect: vi.fn(),
        disconnect: gainDisconnect,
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
  return {
    bufferSource,
    copyToChannel,
    createBuffer,
    createBufferSource,
    gainDisconnect,
    oscillator,
    oscillatorDisconnect,
    rampFrequency,
    setFrequency,
    start,
    stop,
  }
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

  it('plays game over from the shared PCM buffer', () => {
    const tone = installAudioContext()
    const audio = new GameAudio(false)

    audio.playGameOver()

    expect(tone.createBuffer).toHaveBeenCalledWith(1, 18_522, 44_100)
    expect(tone.copyToChannel).toHaveBeenCalledWith(expect.any(Float32Array), 0)
    expect(tone.bufferSource.start).toHaveBeenCalledWith(0)
    expect(tone.stop).not.toHaveBeenCalledWith(0.42)
  })

  it.each([
    ['mute', (audio: GameAudio) => audio.setMuted(true)],
    ['destroy', (audio: GameAudio) => audio.destroy()],
  ])('stops oscillator and PCM sources during %s cleanup', (_name, cleanup) => {
    const tone = installAudioContext()
    const audio = new GameAudio(false)

    audio.playClear()
    audio.playGameOver()
    cleanup(audio)

    expect(tone.stop).toHaveBeenLastCalledWith()
    expect(tone.oscillatorDisconnect).toHaveBeenCalledTimes(1)
    expect(tone.bufferSource.stop).toHaveBeenCalledWith()
    expect(tone.bufferSource.disconnect).toHaveBeenCalledTimes(1)
  })

  it('best-effort stops a started oscillator when scheduling its stop throws', () => {
    const tone = installAudioContext()
    tone.stop
      .mockImplementationOnce(() => {
        throw new Error('schedule failed')
      })
      .mockImplementationOnce(() => undefined)
    const audio = new GameAudio(false)

    expect(() => audio.playClear()).not.toThrow()

    expect(tone.start).toHaveBeenCalledWith(0)
    expect(tone.stop).toHaveBeenNthCalledWith(1, 0.22)
    expect(tone.stop).toHaveBeenNthCalledWith(2)
    expect(tone.oscillatorDisconnect).toHaveBeenCalledTimes(1)

    audio.setMuted(true)
    expect(tone.stop).toHaveBeenCalledTimes(2)
  })

  it.each([
    [
      'buffer creation',
      (tone: ReturnType<typeof installAudioContext>) => {
        tone.createBuffer.mockImplementationOnce(() => {
          throw new Error('buffer failed')
        })
      },
      0,
    ],
    [
      'buffer assignment',
      (tone: ReturnType<typeof installAudioContext>) => {
        Object.defineProperty(tone.bufferSource, 'buffer', {
          configurable: true,
          set: () => {
            throw new Error('assignment failed')
          },
        })
      },
      0,
    ],
    [
      'PCM copy',
      (tone: ReturnType<typeof installAudioContext>) => {
        tone.copyToChannel.mockImplementationOnce(() => {
          throw new Error('copy failed')
        })
      },
      0,
    ],
    [
      'connection',
      (tone: ReturnType<typeof installAudioContext>) => {
        tone.bufferSource.connect.mockImplementationOnce(() => {
          throw new Error('connect failed')
        })
      },
      0,
    ],
    [
      'start',
      (tone: ReturnType<typeof installAudioContext>) => {
        tone.bufferSource.start.mockImplementationOnce(() => {
          throw new Error('start failed')
        })
      },
      1,
    ],
  ])('releases a game-over source when %s fails', (_name, fail, expectedStops) => {
    const tone = installAudioContext()
    fail(tone)
    const audio = new GameAudio(false)

    expect(() => audio.playGameOver()).not.toThrow()

    expect(tone.createBufferSource).toHaveBeenCalledTimes(1)
    expect(tone.bufferSource.stop).toHaveBeenCalledTimes(expectedStops)
    expect(tone.bufferSource.disconnect).toHaveBeenCalledTimes(1)

    audio.setMuted(true)
    expect(tone.bufferSource.stop).toHaveBeenCalledTimes(expectedStops)
    expect(tone.bufferSource.disconnect).toHaveBeenCalledTimes(1)
  })

  it('releases oscillator and PCM sources when they end naturally', () => {
    const tone = installAudioContext()
    const audio = new GameAudio(false)
    audio.playClear()
    audio.playGameOver()

    tone.bufferSource.onended?.()
    tone.oscillator.onended?.()

    expect(tone.bufferSource.disconnect).toHaveBeenCalledTimes(1)
    expect(tone.oscillatorDisconnect).toHaveBeenCalledTimes(1)
    expect(tone.gainDisconnect).toHaveBeenCalledTimes(1)

    audio.setMuted(true)
    expect(tone.bufferSource.stop).not.toHaveBeenCalled()
    expect(tone.stop).toHaveBeenCalledTimes(1)
  })
})
