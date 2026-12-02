import { MAGNET_LAYERS, MAGNET_SIZE, MAGNET_TILT } from '../ui/mergeItemIcon'

export function MergeItemIcon() {
  const center = MAGNET_SIZE / 2
  return (
    <svg viewBox={`0 0 ${MAGNET_SIZE} ${MAGNET_SIZE}`} width="28" height="28" aria-hidden="true">
      <g transform={`rotate(${MAGNET_TILT} ${center} ${center})`}>
        {MAGNET_LAYERS.map(({ fill, d }) => (
          <path key={d} fill={fill} d={d} />
        ))}
      </g>
    </svg>
  )
}
