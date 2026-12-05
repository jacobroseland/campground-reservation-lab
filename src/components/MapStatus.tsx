import type { StatusKind, StatusLine } from '../lib/mapStatus'
import styles from './MapStatus.module.css'

/** Small drawn icons, one shape per reason, so no state depends on colour. */
export function StatusIcon({
  kind,
  className,
}: {
  kind: StatusKind
  className?: string
}) {
  return (
    <svg
      className={className}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {kind === 'filters' && <path d="M2.5 3h11L9.5 8v5l-3-1.5V8z" />}
      {kind === 'booked' && (
        <>
          <rect x="2" y="3.5" width="12" height="10" rx="1.5" />
          <path d="M2 7h12M6 9.25l3.5 3M9.5 9.25l-3.5 3" />
        </>
      )}
      {(kind === 'available' || kind === 'tonight-available') && (
        <path d="M3 8.5l3.25 3L13 4.5" />
      )}
      {kind === 'tonight-booked' && (
        <>
          <circle cx="8" cy="8" r="5.75" />
          <path d="M4 12L12 4" />
        </>
      )}
    </svg>
  )
}

const TONE: Record<StatusKind, string> = {
  filters: styles.filters,
  booked: styles.booked,
  available: styles.available,
  'tonight-available': styles.available,
  'tonight-booked': styles.booked,
}

/**
 * A site's status as words with a matching icon. "Doesn't match your filters"
 * and "Booked for your dates" are separate lines with separate icons.
 */
export function MapStatus({ lines }: { lines: readonly StatusLine[] }) {
  return (
    <ul className={styles.list}>
      {lines.map((line) => (
        <li key={line.kind} className={`${styles.line} ${TONE[line.kind]}`}>
          <StatusIcon kind={line.kind} className={styles.icon} />
          <span>{line.text}</span>
        </li>
      ))}
    </ul>
  )
}
