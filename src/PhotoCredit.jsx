export default function PhotoCredit({ credit }) {
  return (
    <>
      {credit.caption && <>{credit.caption} · </>}
      Photo: <a href={credit.source} target="_blank" rel="noreferrer">{credit.author}</a>
      {' · '}{credit.licenseUrl
        ? <a href={credit.licenseUrl} target="_blank" rel="noreferrer">{credit.license}</a>
        : credit.license}
      {' · '}cropped
    </>
  )
}
