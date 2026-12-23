import 'dart:async';
import 'dart:convert';
import 'package:http/http.dart' as http;
import '../storage/local_cache_db.dart';
import '../storage/session_storage.dart';
import 'connectivity_service.dart';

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
    final isRealNetwork = client == null;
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
      if (isRealNetwork) {
        ConnectivityService.instance.reportNetworkResult(true);
      }
      if (ttl > Duration.zero && res.statusCode >= 200 && res.statusCode < 300) {
        _shortCache[key] = _CachedResponse(res, DateTime.now());
        if (_shortCache.length > 64) {
          _shortCache.remove(_shortCache.keys.first);
        }
      }
      return res;
    }).catchError((Object err) {
      if (isRealNetwork) {
        ConnectivityService.instance.reportNetworkResult(false);
      }
      throw err;
    }).whenComplete(() {
      _inFlightGets.remove(key);
    });

    _inFlightGets[key] = future;
    return future;
  }

  /// Fetches JSON from [uri] and persists to SQLite [LocalCacheDb] scoped to
  /// the active user+company. When offline or on network failure, returns the
  /// cached snapshot if available.
  static Future<dynamic> getJsonWithOfflineCache(
    Uri uri, {
    required Map<String, String> headers,
    required String cacheKey,
    Duration timeout = const Duration(seconds: 15),
    Duration ttl = const Duration(minutes: 2),
    http.Client? client,
  }) async {
    final scopeKey = await SessionStorage.getCurrentScopeKey();

    if (!ConnectivityService.instance.online && scopeKey.isNotEmpty) {
      final snap = await LocalCacheDb.instance.getJson(scopeKey, cacheKey);
      if (snap != null) return snap.data;
    }

    try {
      final res = await deduplicatedGet(
        uri,
        headers: headers,
        timeout: timeout,
        ttl: ttl,
        cacheKey: '$scopeKey::$cacheKey',
        client: client,
      );
      if (res.statusCode >= 200 && res.statusCode < 300) {
        final decoded = jsonDecode(res.body);
        if (scopeKey.isNotEmpty) {
          unawaited(LocalCacheDb.instance.putJson(scopeKey, cacheKey, decoded));
        }
        return decoded;
      }
      // On 5xx / transient server error, still allow read-only fallback if cached
      if (res.statusCode >= 500 && scopeKey.isNotEmpty) {
        final snap = await LocalCacheDb.instance.getJson(scopeKey, cacheKey);
        if (snap != null) return snap.data;
      }
      throw http.ClientException(
        'HTTP ${res.statusCode}: ${res.body}',
        uri,
      );
    } catch (e) {
      if (scopeKey.isNotEmpty) {
        final snap = await LocalCacheDb.instance.getJson(scopeKey, cacheKey);
        if (snap != null) return snap.data;
      }
      rethrow;
    }
  }

  /// Ensures the backend is online before executing a server-dependent mutation.
  /// Mock clients in unit tests (`hasCustomClient: true`) bypass this guard.
  static void ensureOnlineForMutation({bool hasCustomClient = false}) {
    if (!hasCustomClient && !ConnectivityService.instance.online) {
      throw const OfflineMutationException();
    }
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

class OfflineMutationException implements Exception {
  final String message;
  const OfflineMutationException([
    this.message = 'You are offline. Reconnect to perform this action.',
  ]);
  @override
  String toString() => message;
}

class _CachedResponse {
  final http.Response response;
  final DateTime storedAt;
  const _CachedResponse(this.response, this.storedAt);
}
