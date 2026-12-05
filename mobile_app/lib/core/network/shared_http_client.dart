import 'dart:async';
import 'package:http/http.dart' as http;

/// Shared singleton HTTP client & lightweight in-flight GET deduplicator.
///
/// Reuses persistent TCP/TLS connections across services instead of allocating
/// an unclosed [http.Client] per request, while still allowing unit tests to
/// inject mock clients via `Service(client: mockClient)`.
class SharedHttpClient {
  SharedHttpClient._();

  static final http.Client instance = http.Client();

  static final Map<String, Future<http.Response>> _inFlightGets = {};
  static final Map<String, _CachedResponse> _shortCache = {};

  /// Deduplicates concurrent GET requests to the same [cacheKey] (and optionally
  /// reuses a fresh response within [ttl]). Never caches non-2xx responses.
  static Future<http.Response> deduplicatedGet(
    Uri uri, {
    required Map<String, String> headers,
    Duration timeout = const Duration(seconds: 15),
    Duration ttl = Duration.zero,
    String? cacheKey,
    http.Client? client,
  }) async {
    final effectiveClient = client ?? instance;
    final key = cacheKey ?? uri.toString();

    if (ttl > Duration.zero) {
      final cached = _shortCache[key];
      if (cached != null && DateTime.now().difference(cached.storedAt) < ttl) {
        return cached.response;
      }
    }

    final existing = _inFlightGets[key];
    if (existing != null) {
      return existing;
    }

    final future = effectiveClient
        .get(uri, headers: headers)
        .timeout(timeout)
        .then((res) {
      if (ttl > Duration.zero && res.statusCode >= 200 && res.statusCode < 300) {
        _shortCache[key] = _CachedResponse(res, DateTime.now());
        if (_shortCache.length > 64) {
          _shortCache.remove(_shortCache.keys.first);
        }
      }
      return res;
    }).whenComplete(() {
      _inFlightGets.remove(key);
    });

    _inFlightGets[key] = future;
    return future;
  }

  /// Clears short-lived GET cache entries (call on logout or explicit refresh).
  static void clearCache([String? prefix]) {
    if (prefix == null) {
      _shortCache.clear();
      return;
    }
    _shortCache.removeWhere((k, _) => k.startsWith(prefix));
  }
}

class _CachedResponse {
  final http.Response response;
  final DateTime storedAt;
  const _CachedResponse(this.response, this.storedAt);
}
