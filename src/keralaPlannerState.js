export function resolveKeralaRequiredRegionIds({
  hasInitialSelection,
  initialRegionIds,
  plannerState,
  itinerary,
}) {
  if (hasInitialSelection) return initialRegionIds
  return plannerState?.requiredRegionIds ?? itinerary?.tripPreferences?.requiredRegionIds ?? initialRegionIds
}

export function hasChangedKeralaSelection(hasInitialSelection, selectedRegionIds, itinerary) {
  if (!hasInitialSelection || !itinerary) return false
  const previous = new Set(itinerary.tripPreferences?.requiredRegionIds ?? [])
  return previous.size !== selectedRegionIds.length || selectedRegionIds.some((id) => !previous.has(id))
}
