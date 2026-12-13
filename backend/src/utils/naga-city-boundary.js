
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const boundaryFile = fileURLToPath(
  new URL('../data/naga-city-boundary.geojson', import.meta.url)
);

const boundaryData = JSON.parse(
  readFileSync(boundaryFile, 'utf8')
);

const polygons = boundaryData.features.map((feature) => {
  if (
    feature.geometry?.type !== 'Polygon' ||
    !Array.isArray(feature.geometry.coordinates)
  ) {
    throw new Error('Invalid Naga City boundary geometry.');
  }

  return feature.geometry.coordinates;
});

if (polygons.length !== 27) {
  throw new Error(
    `Expected 27 Naga City barangays, received ${polygons.length}.`
  );
}

const allCoordinates = polygons.flat(2);

export const NAGA_CITY_BOUNDS = {
  west: Math.min(...allCoordinates.map(([lon]) => lon)),
  south: Math.min(...allCoordinates.map(([, lat]) => lat)),
  east: Math.max(...allCoordinates.map(([lon]) => lon)),
  north: Math.max(...allCoordinates.map(([, lat]) => lat)),
};

const EPSILON = 1e-10;

function isPointOnSegment(point, start, end) {
  const [x, y] = point;
  const [x1, y1] = start;
  const [x2, y2] = end;

  const cross =
    (x - x1) * (y2 - y1) -
    (y - y1) * (x2 - x1);

  if (Math.abs(cross) > EPSILON) return false;

  return (
    x >= Math.min(x1, x2) - EPSILON &&
    x <= Math.max(x1, x2) + EPSILON &&
    y >= Math.min(y1, y2) - EPSILON &&
    y <= Math.max(y1, y2) + EPSILON
  );
}

function isPointInRing(longitude, latitude, ring) {
  const point = [longitude, latitude];
  let inside = false;

  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const start = ring[j];
    const end = ring[i];

    if (isPointOnSegment(point, start, end)) {
      return true;
    }

    const intersects =
      (start[1] > latitude) !== (end[1] > latitude) &&
      longitude <
        ((end[0] - start[0]) * (latitude - start[1])) /
          (end[1] - start[1]) +
          start[0];

    if (intersects) inside = !inside;
  }

  return inside;
}

function isPointInPolygon(longitude, latitude, rings) {
  if (!rings.length || !isPointInRing(longitude, latitude, rings[0])) {
    return false;
  }

  // Exclude holes, if any exist in the polygon.
  return !rings.slice(1).some((ring) =>
    isPointInRing(longitude, latitude, ring)
  );
}

export function isInsideNagaCity(latitude, longitude) {
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < NAGA_CITY_BOUNDS.south ||
    latitude > NAGA_CITY_BOUNDS.north ||
    longitude < NAGA_CITY_BOUNDS.west ||
    longitude > NAGA_CITY_BOUNDS.east
  ) {
    return false;
  }

  return polygons.some((rings) =>
    isPointInPolygon(longitude, latitude, rings)
  );
}
