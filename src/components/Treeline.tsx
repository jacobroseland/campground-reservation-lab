/** Decorative row of pine silhouettes along the bottom of the hero. */
export function Treeline({ className }: { className?: string }) {
  const trees = Array.from({ length: 16 }, (_, i) => {
    const x = i * 75 + (i % 2 ? 20 : 0)
    const h = 70 + ((i * 37) % 45)
    return `M${x} 120 L${x + 30} ${120 - h} L${x + 60} 120 Z`
  })
  return (
    <svg
      className={className}
      viewBox="0 0 1200 120"
      preserveAspectRatio="none"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      <path d={trees.join(' ')} />
      <rect x="0" y="116" width="1200" height="4" />
    </svg>
  )
}
