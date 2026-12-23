export function connectorPath({ point, pin }) {
  const direction = pin.x > point.x ? 1 : -1
  const endY = pin.y
  return `M${point.x.toFixed(1)},${point.y.toFixed(1)} C${(point.x + direction * 34).toFixed(1)},${(point.y + 28).toFixed(1)} ${(pin.x - direction * 24).toFixed(1)},${(endY - 30).toFixed(1)} ${pin.x},${endY}`
}
