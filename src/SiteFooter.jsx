import { Star } from './Icons'

function FooterSparkles() {
  return (
    <span className="section-sparkles" aria-hidden="true">
      {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((sparkle) => <span key={sparkle}>✦</span>)}
    </span>
  )
}

export default function SiteFooter() {
  return (
    <footer>
      <FooterSparkles />
      <div className="section-wrap footer-inner">
        <a className="logo" href="/#top" aria-label="Travel DIY home">
          <span className="logo-mark" aria-hidden="true"><Star /></span>
          travel<span className="logo-dot">.</span>diy
        </a>
        <p>Made for the places you’ll remember.</p>
        <span>GO YOUR OWN WAY <Star /></span>
      </div>
    </footer>
  )
}
