import { useEffect, useId, useRef, type FormEvent, type RefObject } from 'react'
import {
  isRealIsoDate,
  type DateProblem,
  type DateSearchParams,
} from '../lib/dates'
import { describeProblem } from '../lib/messages'
import styles from './DateRangeForm.module.css'

// A date input can only hold a real ISO date; anything else shows empty, and
// the error message explains what was wrong.
function inputValueFor(urlValue: string | undefined): string {
  return urlValue !== undefined && isRealIsoDate(urlValue) ? urlValue : ''
}

/**
 * Keeps an uncontrolled input in step with the URL without remounting it.
 *
 * `defaultValue` only applies on mount, so after Back, Forward or a
 * client-side navigation the field would show stale text. A `key` that changes
 * with the URL would fix that by replacing the input, but it would also throw
 * away keyboard focus (pressing Enter in a date field changes the URL, so the
 * focused input would be destroyed). Instead, write the new value into the
 * existing element, and only when the URL's value changes: text the user has
 * typed but not submitted is left alone until then.
 */
function useSyncWithUrl(
  ref: RefObject<HTMLInputElement | null>,
  urlValue: string | undefined,
) {
  useEffect(() => {
    const input = ref.current
    const next = inputValueFor(urlValue)
    if (input && input.value !== next) input.value = next
  }, [ref, urlValue])
}

interface DateFieldProps {
  label: string
  name: 'checkIn' | 'checkOut'
  urlValue: string | undefined
  problem: DateProblem | undefined
}

function DateField({ label, name, urlValue, problem }: DateFieldProps) {
  const id = useId()
  const errorId = `${id}-error`
  const ref = useRef<HTMLInputElement>(null)
  useSyncWithUrl(ref, urlValue)

  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      <input
        ref={ref}
        id={id}
        name={name}
        type="date"
        // Stops browsers restoring stale typed values over the URL's.
        autoComplete="off"
        defaultValue={inputValueFor(urlValue)}
        aria-invalid={problem ? true : undefined}
        aria-describedby={problem ? errorId : undefined}
        className={styles.input}
      />
      {problem && (
        <p id={errorId} className={styles.error}>
          <span className={styles.errorPrefix}>Error:</span>{' '}
          {describeProblem(problem)}
        </p>
      )}
    </div>
  )
}

interface DateRangeFormProps {
  /** The URL's values: the single source of truth for what the form shows. */
  checkIn: string | undefined
  checkOut: string | undefined
  problems: DateProblem[]
  /** Where the no-JavaScript GET submit goes. Defaults to the campsite list. */
  action?: string
  onSearch: (values: DateSearchParams) => void
}

/**
 * A plain GET form, so it works without JavaScript: the browser sends
 * `<action>?checkIn=…&checkOut=…` itself. With JavaScript, `onSubmit` navigates
 * client-side to the same URL instead, with no page reload.
 *
 * `noValidate` and the absence of `required` or `min` are deliberate: the
 * browser's own validation bubbles would be a second, different experience.
 * The messages below, rendered from the URL, are the only ones.
 */
export function DateRangeForm({
  checkIn,
  checkOut,
  problems,
  action = '/sites',
  onSearch,
}: DateRangeFormProps) {
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const read = (name: string) => {
      const value = form.get(name)
      // Blank fields are left out so the client-side URL stays clean.
      return typeof value === 'string' && value !== '' ? value : undefined
    }
    onSearch({ checkIn: read('checkIn'), checkOut: read('checkOut') })
  }

  return (
    <form
      method="get"
      action={action}
      noValidate
      onSubmit={handleSubmit}
      className={styles.form}
    >
      <fieldset className={styles.fieldset}>
        <legend className={styles.legend}>Stay dates</legend>
        <div className={styles.fields}>
          <DateField
            label="Check-in"
            name="checkIn"
            urlValue={checkIn}
            problem={problems.find((p) => p.field === 'checkIn')}
          />
          <DateField
            label="Check-out"
            name="checkOut"
            urlValue={checkOut}
            problem={problems.find((p) => p.field === 'checkOut')}
          />
          <button type="submit" className={styles.submit}>
            Search availability
          </button>
        </div>
      </fieldset>
    </form>
  )
}
