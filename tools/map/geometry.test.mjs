import assert from 'node:assert/strict';
import test from 'node:test';
import { area, seaPolygons, simplify, buildingHeight } from './geometry.mjs';

test('a southbound OSM coastline places the sea on its west side', () => {
  assert.deepEqual(seaPolygons([[[-2, -8], [-2, 8]]], [-5, -5, 5, 5]), [[
    [[-2, -5], [-2, 5], [-5, 5], [-5, -5]],
  ]]);
});

test('coastline crossing the frame repeatedly retains separate sea inlets', () => {
  const coast = [[[2, -10], [2, 0], [8, 0], [8, 3], [2, 3], [2, 10]]];
  assert.equal(seaPolygons(coast, [-5, -5, 5, 5]).reduce((sum, [ring]) => sum + area(ring), 0), 79);
});

test('simplifying a closed footprint keeps the corners and removes a redundant vertex', () => {
  assert.deepEqual(simplify([[0, 0], [2, 0.1], [4, 0], [4, 4], [0, 4], [0, 0]], 0.5),
    [[0, 0], [4, 0], [4, 4], [0, 4], [0, 0]]);
});

test('OSM height takes precedence, levels are three metres, and missing values use two floors', () => {
  assert.deepEqual([{ height: '15,5 m', 'building:levels': '1' }, { 'building:levels': '4' }, { height: 'unknown' }].map(buildingHeight), [15.5, 12, 6]);
});
