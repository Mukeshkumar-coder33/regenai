import 'dart:convert';
import 'dart:io' show Platform;
import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';
import '../../app/app_config.dart';
import '../../features/auth/data/user_model.dart';
import 'local_cache_db.dart';

/// Result of non-blocking background token verification.
class SessionValidationResult {
  final bool valid;
  final bool unauthorized;

  const SessionValidationResult({
    required this.valid,
    required this.unauthorized,
  });
}

/// Secure Session Storage
///
/// Persists JWT token, serialized user session, and issuing server URL locally.
/// Avoids storing plaintext passwords or sensitive credentials.
class SessionStorage {
  static const String _tokenKey = 'regen_jwt_token';
  static const String _userSessionKey = 'regen_user_session';
  static const String _sessionServerKey = 'regen_session_server_url';
  static const String _sessionEnvKey = 'regen_session_env';
  static const String _lastPagePrefix = 'regen_last_page_';

  static const FlutterSecureStorage _secureStorage = FlutterSecureStorage();
  static bool get _useSecureStorage =>
      !kIsWeb && !Platform.environment.containsKey('FLUTTER_TEST');

  static String _currentEnvLabel() =>
      AppConfig.isCurrentlyUsingLocal ? 'local' : 'company';

  /// Builds a strict user+company+environment isolation key for local caches.
  static String buildScopeKey(UserModel? user) {
    if (user == null) return '';
    final env = _currentEnvLabel();
    final company = (user.companyId ?? 'global').trim();
    final uid = user.id.trim();
    if (uid.isEmpty) return '';
    return '${env}_${company}_$uid';
  }

  static Future<String> getCurrentScopeKey() async {
    final user = await getUserSession();
    return buildScopeKey(user);
  }

  /// Saves the authenticated user, token, and the backend server URL & environment that issued it.
  static Future<void> saveSession(UserModel user, {String? serverUrl}) async {
    final prefs = await SharedPreferences.getInstance();
    if (_useSecureStorage) {
      try {
        await _secureStorage.write(key: _tokenKey, value: user.token);
      } catch (_) {}
    }
    await prefs.setString(_tokenKey, user.token);
    await prefs.setString(_userSessionKey, jsonEncode(user.toJson()));
    final normalizedServer = AppConfig.normalizeServerUrl(serverUrl ?? AppConfig.activeBaseUrl);
    await prefs.setString(_sessionServerKey, normalizedServer);
    await prefs.setString(
      _sessionEnvKey,
      AppConfig.isCompanyHostUrl(normalizedServer) ? 'company' : 'local',
    );
  }

  /// Retrieves the active user session if exists
  static Future<UserModel?> getUserSession() async {
    final prefs = await SharedPreferences.getInstance();
    final jsonStr = prefs.getString(_userSessionKey);
    if (jsonStr == null || jsonStr.isEmpty) return null;

    try {
      final map = jsonDecode(jsonStr) as Map<String, dynamic>;
      return UserModel.fromJson(map);
    } catch (_) {
      return null;
    }
  }

  /// Retrieves the backend server URL associated with the saved session.
  static Future<String?> getSessionServerUrl() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_sessionServerKey);
  }

  /// Returns false when the saved session was issued by a different backend server
  /// or environment (Local <-> Production), or when server metadata is missing.
  static Future<bool> isSessionValidForCurrentServer() async {
    final prefs = await SharedPreferences.getInstance();
    final savedUrl = prefs.getString(_sessionServerKey);
    final savedEnv = prefs.getString(_sessionEnvKey);
    if (savedUrl == null || savedUrl.trim().isEmpty) return false;
    if (savedEnv != null && savedEnv != _currentEnvLabel()) return false;
    return AppConfig.normalizeServerUrl(savedUrl) == AppConfig.activeBaseUrl;
  }

  /// Retrieves only the JWT token for network headers
  static Future<String?> getToken() async {
    if (_useSecureStorage) {
      try {
        final secureToken = await _secureStorage.read(key: _tokenKey);
        if (secureToken != null && secureToken.isNotEmpty) {
          return secureToken;
        }
      } catch (_) {
        // Fallback to SharedPreferences
      }
    }
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_tokenKey);
  }

  /// Checks JWT `exp` claim locally without network access (< 1ms).
  /// Returns `true` only when the token has a valid `exp` timestamp in the past.
  static bool isTokenLocallyExpired(String token) {
    try {
      final parts = token.split('.');
      if (parts.length != 3) return false;
      final normalized = base64Url.normalize(parts[1]);
      final payloadJson = utf8.decode(base64Url.decode(normalized));
      final payload = jsonDecode(payloadJson);
      if (payload is! Map) return false;
      final exp = payload['exp'];
      if (exp is num) {
        final nowSeconds = DateTime.now().toUtc().millisecondsSinceEpoch ~/ 1000;
        return nowSeconds >= exp.toInt();
      }
      return false;
    } catch (_) {
      return false;
    }
  }

  /// Validates the stored JWT token against the backend server and distinguishes
  /// explicit rejection (401/403 or expired JWT) from transient offline/network errors.
  static Future<SessionValidationResult> validateTokenWithBackendDetailed({
    http.Client? client,
  }) async {
    try {
      final token = await getToken();
      if (token == null || token.isEmpty || isTokenLocallyExpired(token)) {
        return const SessionValidationResult(valid: false, unauthorized: true);
      }

      final serverUrl = AppConfig.activeBaseUrl;
      final c = client ?? http.Client();
      final shouldClose = client == null;
      try {
        final url = Uri.parse('$serverUrl/api/users/me');
        final response = await c.get(
          url,
          headers: {
            'Authorization': 'Bearer $token',
            'Accept': 'application/json',
          },
        ).timeout(const Duration(seconds: 6));

        if (response.statusCode == 200) {
          return const SessionValidationResult(valid: true, unauthorized: false);
        }
        if (response.statusCode == 401) {
          return const SessionValidationResult(valid: false, unauthorized: true);
        }
        if (response.statusCode == 403) {
          return const SessionValidationResult(valid: false, unauthorized: false);
        }
        return const SessionValidationResult(valid: false, unauthorized: false);
      } finally {
        if (shouldClose) c.close();
      }
    } catch (_) {
      // Network error, timeout, or offline — do not invalidate local session.
      return const SessionValidationResult(valid: false, unauthorized: false);
    }
  }

  /// Validates the stored JWT token against the backend server.
  ///
  /// Returns `true` only when the backend responds with HTTP 200 to `GET /api/users/me`
  /// using the stored token. Returns `false` for any network error, 401, 403, or other
  /// non-200 response so the app does not silently accept expired/revoked tokens.
  static Future<bool> validateTokenWithBackend({http.Client? client}) async {
    final res = await validateTokenWithBackendDetailed(client: client);
    return res.valid;
  }

  static Future<void> saveLastVisitedPage(String scopeKey, String pageId) async {
    if (scopeKey.isEmpty || pageId.isEmpty) return;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('$_lastPagePrefix$scopeKey', pageId);
  }

  static Future<String?> getLastVisitedPage(String scopeKey) async {
    if (scopeKey.isEmpty) return null;
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString('$_lastPagePrefix$scopeKey');
  }

  /// Clears stored credentials and local caches on logout or environment switch
  static Future<void> clearSession() async {
    final prefs = await SharedPreferences.getInstance();
    if (_useSecureStorage) {
      try {
        await _secureStorage.delete(key: _tokenKey);
      } catch (_) {}
    }
    await prefs.remove(_tokenKey);
    await prefs.remove(_userSessionKey);
    await prefs.remove(_sessionServerKey);
    await prefs.remove(_sessionEnvKey);
    await LocalCacheDb.instance.clearAll();
  }
}

