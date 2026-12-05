import type { ReactNode } from 'react'

/** Decorative line icons (the heading beside each one says what it is). */
function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 48 48"
      width="48"
      height="48"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  )
}

/** A winding trail beside a pine. */
export function TrailIcon() {
  return (
    <Icon>
      <path
        d="M8 44 C 30 40, 10 30, 26 24 S 18 12, 30 6"
        strokeDasharray="1 6"
      />
      <path d="M38 14 L43 22 H40 L45 30 H31 L36 22 H33 Z" />
      <path d="M38 30 V36" />
    </Icon>
  )
}

/** A fish. */
export function FishIcon() {
  return (
    <Icon>
      <path d="M6 24 C 14 12, 28 12, 36 24 C 28 36, 14 36, 6 24 Z" />
      <path d="M36 24 L44 16 V32 Z" />
      <circle cx="15" cy="22" r="1.5" fill="currentColor" stroke="none" />
    </Icon>
  )
}

/** A pine tree. */
export function PineIcon() {
  return (
    <Icon>
      <path d="M24 4 L34 18 H28 L38 32 H10 L20 18 H14 Z" />
      <path d="M24 32 V44" />
    </Icon>
  )
}
