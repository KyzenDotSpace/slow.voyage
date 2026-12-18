export const coverLayout = {
  width: 1600,
  height: 900,
  center: [1080, 330] as const,
  rings: 16,
  gap: 46,
  points: 96,
}

const road =
  'M 720 960 C 760 780 600 700 760 600 S 1080 560 1000 440 S 860 300 1040 250 S 1290 230 1240 120 S 1180 20 1300 -40'

export function contourRing(index: number) {
  const [cx, cy] = coverLayout.center
  const radius = 40 + index * coverLayout.gap
  const points: string[] = []
  for (let step = 0; step <= coverLayout.points; step++) {
    const angle = (step / coverLayout.points) * Math.PI * 2
    const swell =
      1 +
      0.16 * Math.sin(angle * 3 + index * 0.45) +
      0.07 * Math.sin(angle * 5 - index * 0.8) +
      0.04 * Math.cos(angle * 2 + index * 1.3)
    const x = cx + Math.cos(angle) * radius * swell * 1.35
    const y = cy + Math.sin(angle) * radius * swell * 0.82
    points.push(`${x.toFixed(1)} ${y.toFixed(1)}`)
  }
  return `M ${points.join(' L ')} Z`
}

const rings = Array.from({ length: coverLayout.rings }, (_, index) => contourRing(index))

export function LoadingCover({
  fraction,
  ready,
  stage,
}: {
  fraction: number
  ready: boolean
  stage: string
}) {
  const shown = ready ? 1 : Math.max(0, Math.min(1, fraction))
  return (
    <div className={`loading-cover ${ready ? 'is-ready' : ''}`} aria-hidden="true">
      <svg
        viewBox={`0 0 ${coverLayout.width} ${coverLayout.height}`}
        preserveAspectRatio="xMidYMid slice"
        shapeRendering="geometricPrecision"
        aria-hidden="true"
      >
        {rings.map((ring, index) => (
          <path key={ring} className="loading-ring" data-major={index % 4 === 0} d={ring} />
        ))}
        <path className="loading-road" d={road} />
        <path
          className="loading-trace"
          d={road}
          pathLength={1}
          style={{ strokeDashoffset: 1 - shown }}
        />
      </svg>
      <div className="loading-meter">
        <span>{stage}</span>
        <b>{Math.round(shown * 100)}%</b>
        <i>
          <span style={{ transform: `scaleX(${shown})` }} />
        </i>
      </div>
    </div>
  )
}
