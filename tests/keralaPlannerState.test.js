import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveKeralaRequiredRegionIds } from '../src/keralaPlannerState.js'

test('an explicit Kerala map selection takes precedence over restored planner state', () => {
  assert.deepEqual(resolveKeralaRequiredRegionIds({
    hasInitialSelection: true,
    initialRegionIds: ['kochi', 'munnar'],
    plannerState: { requiredRegionIds: ['varkala'] },
    itinerary: { tripPreferences: { requiredRegionIds: ['trivandrum'] } },
  }), ['kochi', 'munnar'])
})

test('an explicit empty map selection clears stale area selections', () => {
  assert.deepEqual(resolveKeralaRequiredRegionIds({
    hasInitialSelection: true,
    initialRegionIds: [],
    plannerState: { requiredRegionIds: ['munnar'] },
    itinerary: { tripPreferences: { requiredRegionIds: ['kochi'] } },
  }), [])
})

test('without an explicit map selection, restored planner preferences remain the fallback', () => {
  assert.deepEqual(resolveKeralaRequiredRegionIds({
    hasInitialSelection: false,
    initialRegionIds: [],
    plannerState: { requiredRegionIds: [] },
    itinerary: { tripPreferences: { requiredRegionIds: ['kochi'] } },
  }), [])
  assert.deepEqual(resolveKeralaRequiredRegionIds({
    hasInitialSelection: false,
    initialRegionIds: ['munnar'],
    plannerState: null,
    itinerary: { tripPreferences: { requiredRegionIds: ['kochi'] } },
  }), ['kochi'])
})
