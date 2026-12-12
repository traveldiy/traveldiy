import './WeatherBackdrop.css'

export default function WeatherBackdrop({ condition }) {
  return (
    <div className={`weather-backdrop weather-${condition}`} aria-hidden="true">
      <div className="weather-sun" />
      <div className="weather-clouds"><span /><span /><span /></div>
      <div className="weather-precip" />
      <div className="weather-flash" />
      <div className="weather-veil" />
    </div>
  )
}
