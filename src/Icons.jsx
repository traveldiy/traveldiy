const stroke = { fill: 'none', stroke: 'currentColor', strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, focusable: 'false' }

export function Star() {
  return (
    <svg className="icon icon-star" viewBox="0 0 24 24" strokeWidth="2.2" {...stroke}>
      <path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9" />
    </svg>
  )
}

export function Arrow({ diagonal = false }) {
  return (
    <svg className="icon icon-arrow" viewBox="0 0 24 24" strokeWidth="2" {...stroke}>
      {diagonal ? <path d="M7 17 17 7M8.5 7H17v8.5" /> : <path d="M5 12h14M13 6l6 6-6 6" />}
    </svg>
  )
}
