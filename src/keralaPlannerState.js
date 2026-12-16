export function resolveKeralaRequiredRegionIds({
  hasInitialSelection,
  initialRegionIds,
  plannerState,
  itinerary,
}) {
  if (hasInitialSelection) return initialRegionIds
  return plannerState?.requiredRegionIds ?? itinerary?.tripPreferences?.requiredRegionIds ?? initialRegionIds
}
