import { useEffect, useId, useRef, useState } from 'react'
import type { FilterProblem, FilterSearchParams } from '../lib/filters'
import { MAX_GUESTS } from '../lib/filters'
import { describeFilterProblem } from '../lib/messages'
import styles from './DateRangeForm.module.css'

const TYPE_CHOICES = [
  { value: '', label: 'Any' },
  { value: 'tent', label: 'Tent' },
  { value: 'rv', label: 'RV' },
] as const

function ErrorText({ id, problem }: { id: string; problem: FilterProblem }) {
  return (
    <p id={id} className={styles.error}>
      <span className={styles.errorPrefix}>Error:</span>{' '}
      {describeFilterProblem(problem)}
    </p>
  )
}

interface FilterFieldsProps extends FilterSearchParams {
  problems: FilterProblem[]
}

/**
 * The filter controls: site type, guests, hookups. They are plain form fields
 * inside the search form, so they work without JavaScript. The URL's values
 * are the single source of truth; like the date fields, the inputs are
 * uncontrolled and re-synced only when the URL's value changes, so Back and
 * Forward update them without remounting (which would drop keyboard focus).
 *
 * "Any" sends a blank `type=`, which the search treats as unset.
 */
export function FilterFields({
  type,
  guests,
  hookups,
  problems,
}: FilterFieldsProps) {
  const id = useId()
  const typeProblem = problems.find((p) => p.field === 'type')
  const guestsProblem = problems.find((p) => p.field === 'guests')
  const hookupsProblem = problems.find((p) => p.field === 'hookups')

  // An unrecognised type shows "Any" selected, next to the error explaining it.
  const typeValue = type === 'tent' || type === 'rv' ? type : ''
  const guestsText = guests === undefined ? '' : String(guests)
  const hookupsChecked = hookups === 'yes'

  // Closed by default, to keep the form compact. Anything in the URL (active
  // or invalid filters) starts it open, so the state and any errors are visible.
  const activeCount = [type, guests, hookups].filter(
    (value) => value !== undefined,
  ).length
  const [startOpen] = useState(activeCount > 0)
  const panel = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    // Opens when filters arrive later (Back, a link); never closes by itself.
    if (activeCount > 0 && panel.current) panel.current.open = true
  }, [activeCount])

  const typeGroup = useRef<HTMLFieldSetElement>(null)
  const guestsInput = useRef<HTMLInputElement>(null)
  const hookupsInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    typeGroup.current
      ?.querySelectorAll<HTMLInputElement>('input[type="radio"]')
      .forEach((radio) => {
        radio.checked = radio.value === typeValue
      })
  }, [typeValue])
  useEffect(() => {
    const input = guestsInput.current
    if (input && input.value !== guestsText) input.value = guestsText
  }, [guestsText])
  useEffect(() => {
    const input = hookupsInput.current
    if (input && input.checked !== hookupsChecked) {
      input.checked = hookupsChecked
    }
  }, [hookupsChecked])

  const typeErrorId = `${id}-type-error`
  const guestsErrorId = `${id}-guests-error`
  const guestsHintId = `${id}-guests-hint`
  const hookupsErrorId = `${id}-hookups-error`

  return (
    <details
      ref={panel}
      className={styles.disclosure}
      // Only the first render's value, so React never closes the panel under
      // a visitor who is typing in it. Opening later is done by the effect.
      open={startOpen}
    >
      <summary className={styles.summary}>
        Filters{activeCount > 0 && ` (${activeCount} active)`}
      </summary>
      <div className={styles.fields}>
        <fieldset
          ref={typeGroup}
          className={`${styles.group} ${styles.typeGroup}`}
          aria-describedby={typeProblem ? typeErrorId : undefined}
        >
          <legend className={styles.label}>Site type</legend>
          <div className={styles.choices}>
            {TYPE_CHOICES.map((choice) => (
              <label key={choice.value} className={styles.choice}>
                <input
                  type="radio"
                  name="type"
                  value={choice.value}
                  defaultChecked={choice.value === typeValue}
                />
                {choice.label}
              </label>
            ))}
          </div>
          {typeProblem && <ErrorText id={typeErrorId} problem={typeProblem} />}
        </fieldset>

        <div className={`${styles.field} ${styles.compact}`}>
          <label htmlFor={`${id}-guests`} className={styles.label}>
            Guests
          </label>
          <input
            ref={guestsInput}
            id={`${id}-guests`}
            name="guests"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            defaultValue={guestsText}
            placeholder={`1–${MAX_GUESTS}`}
            aria-invalid={guestsProblem ? true : undefined}
            aria-describedby={
              guestsProblem ? `${guestsHintId} ${guestsErrorId}` : guestsHintId
            }
            className={styles.input}
          />
          <p id={guestsHintId} className={styles.hint}>
            Sites that sleep at least this many.
          </p>
          {guestsProblem && (
            <ErrorText id={guestsErrorId} problem={guestsProblem} />
          )}
        </div>

        {/* Same shape as the other two: a heading row, then the control row,
            so the checkbox lines up with their controls at every width. */}
        <fieldset className={`${styles.group} ${styles.compact}`}>
          <legend className={styles.label}>Hookups</legend>
          <label className={styles.choice}>
            <input
              ref={hookupsInput}
              type="checkbox"
              name="hookups"
              value="yes"
              defaultChecked={hookupsChecked}
              aria-invalid={hookupsProblem ? true : undefined}
              aria-describedby={hookupsProblem ? hookupsErrorId : undefined}
            />
            Only sites with hookups
          </label>
          {hookupsProblem && (
            <ErrorText id={hookupsErrorId} problem={hookupsProblem} />
          )}
        </fieldset>
      </div>
    </details>
  )
}
