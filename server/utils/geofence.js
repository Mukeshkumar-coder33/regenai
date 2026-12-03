/**
 * Earth radius in metres
 */
export const EARTH_RADIUS_METRES = 6371000;

/**
 * Default attendance geofence radius in metres
 */
export const GEOFENCE_RADIUS_METRES = 5;

/**
 * Default max GPS location age in ms (2 minutes)
 */
export const DEFAULT_MAX_LOCATION_AGE_MS = Number(process.env.MAX_LOCATION_AGE_MS) || 120000;

/**
 * Strict coordinate parser that rejects null, undefined, empty strings, NaN, and Infinity.
 */
export function parseStrictCoordinate(raw, min, max) {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'boolean') return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return n;
}

/**
 * Computes maximum allowed GPS accuracy (in metres) for a given geofence radius.
 * Requires reliable GPS precision (25m-100m depending on radius) to prevent
 * false check-ins from outside and false rejections from coarse cell-tower fixes.
 */
export function getMaxAllowedAccuracyMetres(radiusMetres) {
  const envLimit = Number(process.env.MAX_GPS_ACCURACY_METRES);
  if (Number.isFinite(envLimit) && envLimit > 0) return envLimit;
  const r = Number(radiusMetres) || GEOFENCE_RADIUS_METRES;
  return Math.max(100, Math.min(250, r * 3));
}

/**
 * Calculates distance in metres between two GPS coordinates using the Haversine formula
 * @param {number} lat1
 * @param {number} lon1
 * @param {number} lat2
 * @param {number} lon2
 * @returns {number} distance in metres
 */
export function calculateHaversineDistance(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const deltaPhi = toRad(lat2 - lat1);
  const deltaLambda = toRad(lon2 - lon1);

  const a =
    Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
    Math.cos(phi1) * Math.cos(phi2) *
    Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return EARTH_RADIUS_METRES * c;
}
