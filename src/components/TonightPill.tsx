import type { TonightStatus } from '../lib/tonight'
import styles from './TonightPill.module.css'

const LABELS: Record<TonightStatus, string> = {
  available: 'Available tonight',
  booked: 'Booked tonight',
}

/**
 * "Available tonight" or "Booked tonight". The words carry the meaning; the
 * icon is decoration (a check mark, or a crossed circle) so it never relies on
 * colour alone.
 */
export function TonightPill({ status }: { status: TonightStatus }) {
  return (
    <p className={`${styles.pill} ${styles[status]}`}>
      <svg
        className={styles.icon}
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
      >
        {status === 'available' ? (
          <path d="M3 8.5l3.25 3L13 4.5" />
        ) : (
          <>
            <circle cx="8" cy="8" r="5.75" />
            <path d="M4 12L12 4" />
          </>
        )}
      </svg>
      {LABELS[status]}
    </p>
  )
}
