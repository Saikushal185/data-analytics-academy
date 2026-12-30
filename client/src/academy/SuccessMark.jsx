// Keep the check visible even when motion is disabled or a saved result is reopened.
export default function SuccessMark({ animate }) {
  return (
    <svg
      className={'success-mark' + (animate ? ' celebrate' : '')}
      viewBox="0 0 24 24"
      width="20"
      height="20"
      aria-hidden="true"
      fill="currentColor"
    >
      {animate && (
        <path
          className="rays"
          d="M10 0 12-12 13 0ZM18 3 27-5 20 5ZM24 10 35 11 24 13ZM21 19 27 29 19 21ZM12 24 10 31 10 24ZM4 20-6 26 2 18ZM0 13-10 10 0 10ZM3 5-4-6 6 3Z"
        />
      )}
      <circle cx="12" cy="12" r="11" />
      <path
        d="m6.5 12 3.5 3.5 7.5-7.3"
        stroke="var(--ink-on)"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </svg>
  )
}
