import {
  useEffect,
  useId,
  useRef,
  type FormEvent,
  type ReactNode,
  type RefObject,
} from 'react'
import { isRealIsoDate, type DateProblem } from '../lib/dates'
import {
  normalizeFilterSearch,
  type FilterSearchParams,
  type SiteSearchParams,
} from '../lib/filters'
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
  /**
   * Filter fields to show with the dates, under one submit button. When given,
   * a submit also reports the filter values (blank ones as undefined).
   */
  filters?: ReactNode
  /**
   * Filters this form doesn't show but must not lose. They go out as hidden
   * fields, so the no-JavaScript submit keeps them. (With JavaScript the page
   * merges the new dates into the URL, so they are kept there too.)
   */
  preserved?: FilterSearchParams
  onSearch: (values: SiteSearchParams) => void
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
  filters,
  preserved,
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
    const dates = { checkIn: read('checkIn'), checkOut: read('checkOut') }
    if (filters === undefined) return onSearch(dates)
    // Through the same normalizer as the URL, so a count is written as
    // `guests=4` (a number) and not as a quoted string.
    onSearch({
      ...dates,
      ...normalizeFilterSearch({
        type: read('type'),
        guests: read('guests'),
        hookups: read('hookups'),
      }),
    })
  }

  const submit = (
    <button
      type="submit"
      className={filters ? styles.submitBelow : styles.submit}
    >
      Search availability
    </button>
  )

  return (
    <form
      method="get"
      action={action}
      noValidate
      onSubmit={handleSubmit}
      className={styles.form}
    >
      {/* One visual panel: the dates, then (when given) the filters directly
          underneath. Only the dates are the "Stay dates" group; the filters
          are their own disclosure, so screen readers don't announce them as
          part of the dates. */}
      <div className={styles.panel}>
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
            {!filters && submit}
          </div>
        </fieldset>
        {filters}
        {/* With filters, the button closes the same panel, beneath them. It is
            not inside the "Stay dates" fieldset, so it isn't announced as part
            of the dates. */}
        {filters && <div className={styles.actions}>{submit}</div>}
      </div>
      {preserved &&
        (['type', 'guests', 'hookups'] as const).map((name) =>
          preserved[name] === undefined ? null : (
            <input
              key={name}
              type="hidden"
              name={name}
              value={String(preserved[name])}
            />
          ),
        )}
    </form>
  )
}
