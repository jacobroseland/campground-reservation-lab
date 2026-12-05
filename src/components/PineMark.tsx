/** Decorative logo mark: two pines. Always paired with the visible site name. */
export function PineMark({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 40 36"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      {/* Back pine */}
      <path d="M26 1 L33 12 H29.5 L36 22 H29 V30 H23 V22 H16 L22.5 12 H19 Z" />
      {/* Front pine */}
      <path d="M12 5 L19 17 H15 L22 28 H14.5 V35 H9.5 V28 H2 L9 17 H5 Z" />
    </svg>
  )
}
