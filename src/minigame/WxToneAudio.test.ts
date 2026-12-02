import { describe, expect, it, vi } from 'vitest'
import { WxToneAudio } from './WxToneAudio'
import type { WxApi } from './wxApi'

const createAudioHarness = () => {
  const buffer = {
    copyToChannel: vi.fn(),
  }
  const bufferSource = {
    buffer: null,
    connect: vi.fn(),
    disconnect: vi.fn(),
    onended: null as (() => void) | null,
    start: vi.fn(),
    stop: vi.fn(),
  }
  const oscillator = {
    connect: vi.fn(),
    disconnect: vi.fn(),
    frequency: {
      setValueAtTime: vi.fn(),
      exponentialRampToValueAtTime: vi.fn(),
    },
    onended: null as (() => void) | null,
    start: vi.fn(),
    stop: vi.fn(),
    type: 'sine',
  }
  const gain = {
    connect: vi.fn(),
    disconnect: vi.fn(),
    gain: {
      setValueAtTime: vi.fn(),
      exponentialRampToValueAtTime: vi.fn(),
    },
  }
  const context = {
    currentTime: 4,
    destination: {},
    state: 'suspended',
    createBuffer: vi.fn(() => buffer),
    createBufferSource: vi.fn(() => bufferSource),
    createOscillator: vi.fn(() => oscillator),
    createGain: vi.fn(() => gain),
    resume: vi.fn(() => Promise.resolve()),
    suspend: vi.fn(() => Promise.resolve()),
    close: vi.fn(() => Promise.resolve()),
  }
  const createWebAudioContext = vi.fn(() => context)
  return {
    audio: new WxToneAudio({ createWebAudioContext } as unknown as WxApi),
    buffer,
    bufferSource,
    context,
    createWebAudioContext,
    gain,
    oscillator,
  }
}

describe('WxToneAudio', () => {
  it('lazily creates Web Audio and plays the shared tone specification', () => {
    const harness = createAudioHarness()
    expect(harness.createWebAudioContext).not.toHaveBeenCalled()

    harness.audio.play({ kind: 'clear' })

    expect(harness.createWebAudioContext).toHaveBeenCalledTimes(1)
    expect(harness.context.resume).toHaveBeenCalledTimes(1)
    expect(harness.oscillator.type).toBe('triangle')
    expect(harness.oscillator.frequency.setValueAtTime).toHaveBeenCalledWith(620, 4)
    expect(harness.oscillator.frequency.exponentialRampToValueAtTime).toHaveBeenCalledWith(
      980,
      4.22,
    )
    expect(harness.oscillator.start).toHaveBeenCalledWith(4)
    expect(harness.oscillator.stop).toHaveBeenCalledWith(4.22)
  })

  it('plays game over from the shared PCM buffer', () => {
    const harness = createAudioHarness()

    harness.audio.play({ kind: 'game-over' })

    expect(harness.context.createBuffer).toHaveBeenCalledWith(1, 18_522, 44_100)
    expect(harness.buffer.copyToChannel).toHaveBeenCalledWith(expect.any(Float32Array), 0, 0)
    expect(harness.bufferSource.start).toHaveBeenCalledWith(4)
    expect(harness.context.createOscillator).not.toHaveBeenCalled()
  })

  it.each([
    ['mute', (audio: WxToneAudio) => audio.setMuted(true)],
    ['destroy', (audio: WxToneAudio) => audio.destroy()],
  ])('stops oscillator and PCM sources during %s cleanup', (_name, cleanup) => {
    const harness = createAudioHarness()
    harness.audio.play({ kind: 'clear' })
    harness.audio.play({ kind: 'game-over' })

    cleanup(harness.audio)

    expect(harness.oscillator.stop).toHaveBeenLastCalledWith()
    expect(harness.oscillator.disconnect).toHaveBeenCalledTimes(1)
    expect(harness.gain.disconnect).toHaveBeenCalledTimes(1)
    expect(harness.bufferSource.stop).toHaveBeenCalledWith()
    expect(harness.bufferSource.disconnect).toHaveBeenCalledTimes(1)
  })

  it('stops and disconnects active nodes on mute and closes on destroy', () => {
    const harness = createAudioHarness()
    harness.audio.play({ kind: 'drop' })

    harness.audio.setMuted(true)
    expect(harness.oscillator.stop).toHaveBeenLastCalledWith()
    expect(harness.oscillator.disconnect).toHaveBeenCalledTimes(1)
    expect(harness.gain.disconnect).toHaveBeenCalledTimes(1)

    harness.audio.setMuted(false)
    harness.audio.suspend()
    expect(harness.context.suspend).toHaveBeenCalledTimes(1)

    harness.audio.destroy()
    expect(harness.context.close).toHaveBeenCalledTimes(1)
  })

  it('stops and disconnects active oscillator, gain, and PCM nodes before suspending', () => {
    const harness = createAudioHarness()
    harness.audio.play({ kind: 'clear' })
    harness.audio.play({ kind: 'game-over' })

    harness.audio.suspend()

    expect(harness.context.suspend).toHaveBeenCalledTimes(1)
    expect(harness.oscillator.stop).toHaveBeenNthCalledWith(2)
    expect(harness.oscillator.disconnect).toHaveBeenCalledTimes(1)
    expect(harness.gain.disconnect).toHaveBeenCalledTimes(1)
    expect(harness.bufferSource.stop).toHaveBeenCalledWith()
    expect(harness.bufferSource.disconnect).toHaveBeenCalledTimes(1)
    expect(harness.oscillator.disconnect.mock.invocationCallOrder[0]).toBeLessThan(
      harness.context.suspend.mock.invocationCallOrder[0],
    )
    expect(harness.gain.disconnect.mock.invocationCallOrder[0]).toBeLessThan(
      harness.context.suspend.mock.invocationCallOrder[0],
    )
    expect(harness.bufferSource.disconnect.mock.invocationCallOrder[0]).toBeLessThan(
      harness.context.suspend.mock.invocationCallOrder[0],
    )
  })

  it('does not process suspended sources again during later playback and destroy', () => {
    const oscillatorHarness = createAudioHarness()
    oscillatorHarness.audio.play({ kind: 'clear' })
    oscillatorHarness.audio.suspend()
    oscillatorHarness.audio.play({ kind: 'game-over' })
    oscillatorHarness.audio.destroy()

    expect(oscillatorHarness.context.resume).toHaveBeenCalledTimes(2)
    expect(oscillatorHarness.oscillator.stop).toHaveBeenCalledTimes(2)
    expect(oscillatorHarness.oscillator.disconnect).toHaveBeenCalledTimes(1)
    expect(oscillatorHarness.gain.disconnect).toHaveBeenCalledTimes(1)

    const pcmHarness = createAudioHarness()
    pcmHarness.audio.play({ kind: 'game-over' })
    pcmHarness.audio.suspend()
    pcmHarness.audio.play({ kind: 'clear' })
    pcmHarness.audio.destroy()

    expect(pcmHarness.context.resume).toHaveBeenCalledTimes(2)
    expect(pcmHarness.bufferSource.stop).toHaveBeenCalledTimes(1)
    expect(pcmHarness.bufferSource.disconnect).toHaveBeenCalledTimes(1)
  })

  it('best-effort stops a started oscillator when scheduling its stop throws', () => {
    const harness = createAudioHarness()
    harness.oscillator.stop
      .mockImplementationOnce(() => {
        throw new Error('schedule failed')
      })
      .mockImplementationOnce(() => undefined)

    expect(() => harness.audio.play({ kind: 'drop' })).not.toThrow()

    expect(harness.oscillator.start).toHaveBeenCalledWith(4)
    expect(harness.oscillator.stop).toHaveBeenNthCalledWith(1, 4.08)
    expect(harness.oscillator.stop).toHaveBeenNthCalledWith(2)
    expect(harness.oscillator.disconnect).toHaveBeenCalledTimes(1)
    expect(harness.gain.disconnect).toHaveBeenCalledTimes(1)

    harness.audio.setMuted(true)
    expect(harness.oscillator.stop).toHaveBeenCalledTimes(2)
  })

  it.each([
    [
      'buffer creation',
      (harness: ReturnType<typeof createAudioHarness>) => {
        harness.context.createBuffer.mockImplementationOnce(() => {
          throw new Error('buffer failed')
        })
      },
      0,
    ],
    [
      'buffer assignment',
      (harness: ReturnType<typeof createAudioHarness>) => {
        Object.defineProperty(harness.bufferSource, 'buffer', {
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
      (harness: ReturnType<typeof createAudioHarness>) => {
        harness.buffer.copyToChannel.mockImplementationOnce(() => {
          throw new Error('copy failed')
        })
      },
      0,
    ],
    [
      'connection',
      (harness: ReturnType<typeof createAudioHarness>) => {
        harness.bufferSource.connect.mockImplementationOnce(() => {
          throw new Error('connect failed')
        })
      },
      0,
    ],
    [
      'start',
      (harness: ReturnType<typeof createAudioHarness>) => {
        harness.bufferSource.start.mockImplementationOnce(() => {
          throw new Error('start failed')
        })
      },
      1,
    ],
  ])('releases a game-over source when %s fails', (_name, fail, expectedStops) => {
    const harness = createAudioHarness()
    fail(harness)

    expect(() => harness.audio.play({ kind: 'game-over' })).not.toThrow()

    expect(harness.context.createBufferSource).toHaveBeenCalledTimes(1)
    expect(harness.bufferSource.stop).toHaveBeenCalledTimes(expectedStops)
    expect(harness.bufferSource.disconnect).toHaveBeenCalledTimes(1)

    harness.audio.setMuted(true)
    expect(harness.bufferSource.stop).toHaveBeenCalledTimes(expectedStops)
    expect(harness.bufferSource.disconnect).toHaveBeenCalledTimes(1)
  })

  it('releases oscillator and PCM sources when they end naturally', () => {
    const harness = createAudioHarness()
    harness.audio.play({ kind: 'clear' })
    harness.audio.play({ kind: 'game-over' })

    harness.oscillator.onended?.()
    harness.bufferSource.onended?.()

    expect(harness.oscillator.disconnect).toHaveBeenCalledTimes(1)
    expect(harness.gain.disconnect).toHaveBeenCalledTimes(1)
    expect(harness.bufferSource.disconnect).toHaveBeenCalledTimes(1)

    harness.audio.setMuted(true)
    expect(harness.oscillator.stop).toHaveBeenCalledTimes(1)
    expect(harness.bufferSource.stop).not.toHaveBeenCalled()
  })

  it('permanently degrades to silence when the factory is missing or throws', () => {
    const throwingFactory = vi.fn(() => {
      throw new Error('unsupported')
    })
    const throwing = new WxToneAudio({
      createWebAudioContext: throwingFactory,
    } as unknown as WxApi)
    expect(() => {
      throwing.play({ kind: 'drop' })
      throwing.play({ kind: 'clear' })
    }).not.toThrow()
    expect(throwingFactory).toHaveBeenCalledTimes(1)

    const missing = new WxToneAudio({} as WxApi)
    expect(() => missing.play({ kind: 'game-over' })).not.toThrow()

    const getter = vi.fn(() => {
      throw new Error('missing capability')
    })
    const getterFailure = {} as WxApi
    Object.defineProperty(getterFailure, 'createWebAudioContext', { get: getter })
    const unavailable = new WxToneAudio(getterFailure)
    expect(() => {
      unavailable.play({ kind: 'drop' })
      unavailable.play({ kind: 'drop' })
    }).not.toThrow()
    expect(getter).toHaveBeenCalledTimes(1)
  })
})
