import 'dart:convert';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';
import '../../app/app_config.dart';
import '../../features/auth/data/user_model.dart';

/// Secure Session Storage
///
/// Persists JWT token, serialized user session, and issuing server URL locally.
/// Avoids storing plaintext passwords or sensitive credentials.
class SessionStorage {
  static const String _tokenKey = 'regen_jwt_token';
  static const String _userSessionKey = 'regen_user_session';
  static const String _sessionServerKey = 'regen_session_server_url';
  static const String _sessionEnvKey = 'regen_session_env';

  static String _currentEnvLabel() =>
      AppConfig.isCurrentlyUsingLocal ? 'local' : 'company';

  /// Saves the authenticated user, token, and the backend server URL & environment that issued it.
  static Future<void> saveSession(UserModel user, {String? serverUrl}) async {
    final prefs = await SharedPreferences.getInstance();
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
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_tokenKey);
  }

  /// Validates the stored JWT token against the backend server.
  ///
  /// Returns `true` only when the backend responds with HTTP 200 to `GET /api/users/me`
  /// using the stored token. Returns `false` for any network error, 401, 403, or other
  /// non-200 response so the app does not silently accept expired/revoked tokens.
  static Future<bool> validateTokenWithBackend({http.Client? client}) async {
    try {
      final token = await getToken();
      if (token == null || token.isEmpty) return false;

      final serverUrl = AppConfig.activeBaseUrl;
      final c = client ?? http.Client();
      final shouldClose = client == null;
      try {
        if (AppConfig.isCurrentlyUsingLocal) {
          final healthRes = await c
              .get(Uri.parse('$serverUrl/api/health'), headers: const {'Accept': 'application/json'})
              .timeout(const Duration(seconds: 5));
          if (healthRes.statusCode != 200) return false;
          final healthBody = jsonDecode(healthRes.body);
          if (healthBody is Map && healthBody['authServerReachable'] == false) {
            return false;
          }
        }

        final url = Uri.parse('$serverUrl/api/users/me');
        final response = await c.get(
          url,
          headers: {
            'Authorization': 'Bearer $token',
            'Accept': 'application/json',
          },
        ).timeout(const Duration(seconds: 8));

        return response.statusCode == 200;
      } finally {
        if (shouldClose) c.close();
      }
    } catch (_) {
      // Network error, timeout, or server unreachable — treat as unvalidated
      return false;
    }
  }

  /// Clears stored credentials on logout or environment switch
  static Future<void> clearSession() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_tokenKey);
    await prefs.remove(_userSessionKey);
    await prefs.remove(_sessionServerKey);
    await prefs.remove(_sessionEnvKey);
  }
}

