import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRouteMetricPath } from '../src/route-metrics.js';

test('route metrics aggregate UUID resource paths by endpoint template', () => {
  assert.equal(
    normalizeRouteMetricPath('/api/planets/35b96973-b72b-462a-929c-4e3ed591fa47/buildings'),
    '/api/planets/:id/buildings'
  );
  assert.equal(
    normalizeRouteMetricPath('/api/market/player-offers/35b96973-b72b-462a-929c-4e3ed591fa47/cancel'),
    '/api/market/player-offers/:id/cancel'
  );
});

test('route metrics preserve static paths and query parameters', () => {
  assert.equal(normalizeRouteMetricPath('/api/me'), '/api/me');
  assert.equal(normalizeRouteMetricPath('/api/galaxy/nearby?radius=12'), '/api/galaxy/nearby?radius=12');
});
