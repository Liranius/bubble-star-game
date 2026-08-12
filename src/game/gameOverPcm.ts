export const GAME_OVER_PCM_SAMPLE_RATE = 44_100
const FRAME_COUNT = 18_522

export const createGameOverPcm = (): Float32Array<ArrayBuffer> => {
  const samples = new Float32Array(FRAME_COUNT)
  let phase = 0
  for (let index = 0; index < FRAME_COUNT; index += 1) {
    const progress = index / (FRAME_COUNT - 1)
    const frequency = 130 * Math.pow(72 / 130, progress)
    const amplitude = 0.06 * Math.pow(0.0001 / 0.06, progress)
    phase = (phase + frequency / GAME_OVER_PCM_SAMPLE_RATE) % 1
    samples[index] = (2 * phase - 1) * amplitude
  }
  return samples
}
