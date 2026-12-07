import 'package:geolocator/geolocator.dart';

/// Custom Exception for Location errors
class LocationCustomException implements Exception {
  final String message;
  final String? code;

  const LocationCustomException(this.message, {this.code});

  @override
  String toString() => message;
}

/// Service to acquire real GPS location from device hardware
/// and calculate distance from company office geofence coordinates.
class LocationService {
  /// Checks permissions and fetches current GPS position with high accuracy.
  static Future<Position> getCurrentPosition() async {
    final bool serviceEnabled = await Geolocator.isLocationServiceEnabled();
    if (!serviceEnabled) {
      throw const LocationCustomException(
        'Location services are disabled on your device. Please turn on GPS/Location.',
        code: 'LOCATION_SERVICES_DISABLED',
      );
    }

    LocationPermission permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
      if (permission == LocationPermission.denied) {
        throw const LocationCustomException(
          'Location permission was denied. GPS access is required to verify the 5-metre geofence.',
          code: 'PERMISSION_DENIED',
        );
      }
    }

    if (permission == LocationPermission.deniedForever) {
      throw const LocationCustomException(
        'Location permissions are permanently denied. Please enable location access in system settings.',
        code: 'PERMISSION_DENIED_FOREVER',
      );
    }

    // Try acquiring fresh GPS fix
    try {
      return await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(
          accuracy: LocationAccuracy.best,
          timeLimit: Duration(seconds: 6),
        ),
      );
    } catch (_) {
      // Fallback 1: High accuracy with 4 second limit
      try {
        return await Geolocator.getCurrentPosition(
          locationSettings: const LocationSettings(
            accuracy: LocationAccuracy.high,
            timeLimit: Duration(seconds: 4),
          ),
        );
      } catch (_) {
        // Fallback 2: Check last known position (essential on emulators & indoor GPS shadows)
        final lastKnown = await Geolocator.getLastKnownPosition();
        if (lastKnown != null) {
          return lastKnown;
        }

        throw const LocationCustomException(
          'Could not acquire GPS fix. Please ensure location is enabled and GPS signal is available.',
          code: 'GPS_FIX_FAILED',
        );
      }
    }
  }

  /// Computes the maximum acceptable GPS accuracy (in metres) for a given geofence radius.
  /// Aligned with backend `getMaxAllowedAccuracyMetres` so a 5m geofence never accepts
  /// coarse 100m-250m readings while allowing realistic precision for larger radii.
  static double getMaxAcceptableAccuracy(double radiusMetres) {
    final r = radiusMetres > 0 ? radiusMetres : 5.0;
    return (r * 4).clamp(65.0, 200.0);
  }

  static bool _isFreshReading(Position pos, {int maxAgeSeconds = 15}) {
    final ageSec = DateTime.now().difference(pos.timestamp).abs().inSeconds;
    return ageSec <= maxAgeSeconds;
  }

  /// Acquires a fresh GPS fix on demand (using an immediate fresh last-known fix if <= 15s old)
  /// so check-in, breaks, and check-out respond quickly without stalling.
  static Future<Position> getFreshPosition({
    double? maxAcceptableAccuracy,
    int maxRetries = 1,
  }) async {
    final serviceEnabled = await Geolocator.isLocationServiceEnabled();
    if (!serviceEnabled) {
      throw const LocationCustomException(
        'Unable to retrieve your current location. Please enable GPS and try again.',
        code: 'LOCATION_DISABLED',
      );
    }

    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
      if (permission == LocationPermission.denied) {
        throw const LocationCustomException(
          'Location permission is required for attendance.',
          code: 'PERMISSION_DENIED',
        );
      }
    }
    if (permission == LocationPermission.deniedForever) {
      throw const LocationCustomException(
        'Location permission is required for attendance.',
        code: 'PERMISSION_DENIED_FOREVER',
      );
    }

    final targetAcc = maxAcceptableAccuracy ?? 65.0;

    // Fast path: if OS already has a fresh (<= 15s) non-mock reading within accuracy, use it immediately
    try {
      final lastKnown = await Geolocator.getLastKnownPosition();
      if (lastKnown != null &&
          !lastKnown.isMocked &&
          _isFreshReading(lastKnown, maxAgeSeconds: 15) &&
          lastKnown.accuracy <= targetAcc) {
        return lastKnown;
      }
    } catch (_) {}

    Position? bestFresh;

    for (var attempt = 0; attempt <= maxRetries; attempt++) {
      final accuracyMode = LocationAccuracy.high;
      final timeoutSec = attempt == 0 ? 5 : 4;
      try {
        final candidate = await Geolocator.getCurrentPosition(
          locationSettings: LocationSettings(
            accuracy: accuracyMode,
            timeLimit: Duration(seconds: timeoutSec),
          ),
        );
        if (candidate.isMocked) {
          throw const LocationCustomException(
            'Mock or spoofed GPS locations are not permitted for attendance.',
            code: 'MOCK_LOCATION',
          );
        }
        if (!_isFreshReading(candidate)) {
          continue;
        }
        if (bestFresh == null || candidate.accuracy < bestFresh.accuracy) {
          bestFresh = candidate;
        }
        if (bestFresh.accuracy <= targetAcc) {
          return bestFresh;
        }
      } on LocationCustomException {
        rethrow;
      } catch (_) {
        // Retry on transient timeout if attempts remain
      }
    }

    if (bestFresh == null) {
      throw const LocationCustomException(
        'Unable to retrieve your current location. Please enable GPS and try again.',
        code: 'GPS_FIX_FAILED',
      );
    }

    return bestFresh;
  }

  /// Calculates geodesic Haversine distance in metres between two coordinates
  static double distanceBetween({
    required double startLatitude,
    required double startLongitude,
    required double endLatitude,
    required double endLongitude,
  }) {
    return Geolocator.distanceBetween(
      startLatitude,
      startLongitude,
      endLatitude,
      endLongitude,
    );
  }
}
