import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:http/http.dart' as http;
import '../../../app/app_config.dart';
import '../../../core/storage/session_storage.dart';
import '../../messenger/data/fcm_push_service.dart';
import 'user_model.dart';

/// Custom Exception for Authentication Failures
class AuthException implements Exception {
  final String message;
  final String? code;
  final int? statusCode;

  const AuthException({
    required this.message,
    this.code,
    this.statusCode,
  });

  @override
  String toString() => message;
}

/// Authentication Service
///
/// Communicates with ReGen Express backend at `POST /api/auth/login`.
/// Handles PostgreSQL dual authentication (port 3004) via backend,
/// error decoding, and secure token persistence.
class AuthService {
  final http.Client _client;

  AuthService({http.Client? client}) : _client = client ?? http.Client();

  /// Authenticate against backend
  Future<UserModel> login({
    required String username,
    required String password,
    String portal = 'company',
  }) async {
    final cleanId = username.trim();
    final cleanPassword = password;

    if (cleanId.isEmpty || cleanPassword.isEmpty) {
      throw const AuthException(
        message: 'Username and password are required',
        statusCode: 400,
      );
    }

    final payload = jsonEncode({
      'identifier': cleanId,
      'password': cleanPassword,
      'portal': portal,
    });

    Future<http.Response> sendLoginRequest() {
      return _client
          .post(
            Uri.parse(AppConfig.loginUrl),
            headers: {
              'Content-Type': 'application/json',
              'Accept': 'application/json',
              'x-portal-view': portal,
            },
            body: payload,
          )
          .timeout(const Duration(seconds: 12));
    }

    try {
      await AppConfig.ensureReadyForRequest();
      if (AppConfig.isCompanyServer && !AppConfig.productionVerified) {
        final health = await AppConfig.verifyProductionHealth();
        if (!health.ok) {
          throw AuthException(message: health.message);
        }
      }
      final response = await sendLoginRequest();

      final Map<String, dynamic> body;
      try {
        body = jsonDecode(response.body) as Map<String, dynamic>;
      } catch (_) {
        final message = response.statusCode == 403
            ? 'Access forbidden (HTTP 403) at ${AppConfig.activeBaseUrl}'
            : 'Invalid server response (${response.statusCode})';
        throw AuthException(
          message: message,
          statusCode: response.statusCode,
        );
      }

      // Handle successful authentication
      if (response.statusCode == 200) {
        final user = UserModel.fromJson(body);
        // Persist session locally
        await SessionStorage.saveSession(user);
        return user;
      }

      // Handle server error responses (400, 401, 403, 503, etc.)
      final errorMessage = body['message']?.toString() ?? 'Authentication failed';
      final errorCode = body['code']?.toString();

      throw AuthException(
        message: errorMessage,
        code: errorCode,
        statusCode: response.statusCode,
      );
    } on SocketException {
      final serverLabel = AppConfig.isCompanyServer ? 'Company Server' : 'Local Server';
      final hint = AppConfig.isCompanyServer
          ? 'Please verify internet connectivity or switch servers.'
          : 'Make sure the Node.js backend is running on port ${AppConfig.backendPort} on your LAN.';
      throw AuthException(
        message: 'Cannot reach $serverLabel at ${AppConfig.activeBaseUrl}. $hint',
        statusCode: 0,
      );
    } on http.ClientException {
      throw AuthException(
        message: 'Network connection error. Check server status at ${AppConfig.activeBaseUrl}.',
        statusCode: 0,
      );
    } on FormatException {
      throw const AuthException(
        message: 'Malformed response received from backend.',
        statusCode: 500,
      );
    }
  }

  Future<Map<String, dynamic>> _postJson(
    String path,
    Map<String, dynamic> payload, {
    String? bearerToken,
  }) async {
    try {
      await AppConfig.ensureReadyForRequest();
      if (AppConfig.isCompanyServer && !AppConfig.productionVerified) {
        final health = await AppConfig.verifyProductionHealth();
        if (!health.ok) {
          throw AuthException(message: health.message);
        }
      }
      final headers = <String, String>{
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        if (bearerToken != null && bearerToken.isNotEmpty)
          'Authorization': 'Bearer $bearerToken',
      };
      final response = await _client
          .post(
            Uri.parse('${AppConfig.activeBaseUrl}$path'),
            headers: headers,
            body: jsonEncode(payload),
          )
          .timeout(const Duration(seconds: 15));

      final Map<String, dynamic> body = jsonDecode(response.body) as Map<String, dynamic>;
      if (response.statusCode >= 200 && response.statusCode < 300) {
        return body;
      }
      throw AuthException(
        message: body['message']?.toString() ?? 'Request failed (${response.statusCode})',
        code: body['code']?.toString(),
        statusCode: response.statusCode,
      );
    } on AuthException {
      rethrow;
    } on SocketException {
      throw AuthException(
        message: 'Cannot reach server at ${AppConfig.activeBaseUrl}.',
        statusCode: 0,
      );
    } on FormatException {
      throw const AuthException(
        message: 'Invalid server response.',
        statusCode: 500,
      );
    } catch (e) {
      throw AuthException(message: e.toString(), statusCode: 0);
    }
  }

  Future<Map<String, dynamic>> sendOtp({
    required String email,
    String purpose = 'company_register',
    String companyName = '',
  }) =>
      _postJson('/api/auth/send-otp', {
        'email': email.trim().toLowerCase(),
        'purpose': purpose,
        'companyName': companyName.trim(),
      });

  Future<Map<String, dynamic>> verifyOtp({
    required String email,
    required String otp,
    String purpose = 'company_register',
  }) =>
      _postJson('/api/auth/verify-otp', {
        'email': email.trim().toLowerCase(),
        'otp': otp.trim(),
        'purpose': purpose,
      });

  Future<Map<String, dynamic>> verifyGst({required String gstNumber}) =>
      _postJson('/api/auth/verify-gst', {
        'gstNumber': gstNumber.trim().toUpperCase(),
      });

  Future<Map<String, dynamic>> registerCompany({
    required String companyName,
    required String address,
    required String mobile,
    required String email,
    required String verificationToken,
    required String password,
    required String confirmPassword,
    String gstNumber = '',
  }) =>
      _postJson('/api/auth/register-company', {
        'companyName': companyName.trim(),
        'address': address.trim(),
        'mobile': mobile.trim(),
        'email': email.trim().toLowerCase(),
        'verificationToken': verificationToken,
        'gstNumber': gstNumber.trim().toUpperCase(),
        'password': password,
        'confirmPassword': confirmPassword,
      });

  Future<Map<String, dynamic>> forgotPasswordSendOtp({
    required String email,
    required String portal,
  }) =>
      _postJson('/api/auth/forgot-password/send-otp', {
        'email': email.trim().toLowerCase(),
        'portal': portal,
      });

  Future<Map<String, dynamic>> forgotPasswordVerifyOtp({
    required String email,
    required String portal,
    required String otp,
  }) =>
      _postJson('/api/auth/forgot-password/verify-otp', {
        'email': email.trim().toLowerCase(),
        'portal': portal,
        'otp': otp.trim(),
      });

  Future<Map<String, dynamic>> forgotPasswordReset({
    required String email,
    required String portal,
    required String verificationToken,
    required String newPassword,
    required String confirmPassword,
  }) =>
      _postJson('/api/auth/forgot-password/reset', {
        'email': email.trim().toLowerCase(),
        'portal': portal,
        'verificationToken': verificationToken,
        'newPassword': newPassword,
        'confirmPassword': confirmPassword,
      });

  Future<Map<String, dynamic>> profileEmailSendOtp({
    required String newEmail,
    required String bearerToken,
  }) =>
      _postJson(
        '/api/auth/profile/email/send-otp',
        {'newEmail': newEmail.trim().toLowerCase()},
        bearerToken: bearerToken,
      );

  Future<Map<String, dynamic>> profileEmailVerifyOtp({
    required String newEmail,
    required String otp,
    required String bearerToken,
  }) =>
      _postJson(
        '/api/auth/profile/email/verify-otp',
        {'newEmail': newEmail.trim().toLowerCase(), 'otp': otp.trim()},
        bearerToken: bearerToken,
      );

  Future<Map<String, dynamic>> profileEmailUpdate({
    required String newEmail,
    required String verificationToken,
    required String bearerToken,
  }) =>
      _postJson(
        '/api/auth/profile/email/update',
        {
          'newEmail': newEmail.trim().toLowerCase(),
          'verificationToken': verificationToken,
        },
        bearerToken: bearerToken,
      );

  /// Revoke current session JWT on backend before clearing local session
  Future<void> logout() async {
    try {
      final token = await SessionStorage.getToken();
      if (token != null && token.isNotEmpty) {
        await _client
            .post(
              Uri.parse('${AppConfig.activeBaseUrl}/api/auth/logout'),
              headers: {
                'Authorization': 'Bearer $token',
                'Accept': 'application/json',
              },
            )
            .timeout(const Duration(seconds: 5));
      }
    } catch (_) {}
  }

  /// Switch from Super Admin to EMS Company Owner mode
  Future<UserModel> switchToEms() async {
    final token = await SessionStorage.getToken();
    if (token == null || token.isEmpty) {
      throw const AuthException(message: 'Authentication token not found');
    }

    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/auth/switch-to-ems');
    try {
      final response = await _client.post(
        url,
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          'Authorization': 'Bearer $token',
        },
      ).timeout(const Duration(seconds: 10));

      if (response.statusCode == 200) {
        final body = jsonDecode(response.body) as Map<String, dynamic>;
        final user = UserModel.fromJson(body).copyWith(canSwitchToSuperAdminFlag: true);
        await SessionStorage.saveSession(user);
        unawaited(FcmPushService.instance.initializeForUser(user));
        return user;
      }

      final body = jsonDecode(response.body) as Map<String, dynamic>;
      throw AuthException(
        message: body['message']?.toString() ?? 'Failed to switch to EMS mode',
        statusCode: response.statusCode,
      );
    } on SocketException {
      throw AuthException(
        message: 'Cannot reach ReGen server at ${AppConfig.activeBaseUrl}',
        statusCode: 0,
      );
    }
  }

  /// Switch from Company Owner back to Super Admin console
  Future<UserModel> switchToSuperAdmin() async {
    final token = await SessionStorage.getToken();
    if (token == null || token.isEmpty) {
      throw const AuthException(message: 'Authentication token not found');
    }

    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/auth/switch-to-superadmin');
    try {
      final response = await _client.post(
        url,
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          'Authorization': 'Bearer $token',
        },
      ).timeout(const Duration(seconds: 10));

      if (response.statusCode == 200) {
        final body = jsonDecode(response.body) as Map<String, dynamic>;
        final user = UserModel.fromJson(body).copyWith(canSwitchToSuperAdminFlag: true);
        await SessionStorage.saveSession(user);
        unawaited(FcmPushService.instance.initializeForUser(user));
        return user;
      }

      final body = jsonDecode(response.body) as Map<String, dynamic>;
      throw AuthException(
        message: body['message']?.toString() ?? 'Failed to switch to Super Admin mode',
        statusCode: response.statusCode,
      );
    } on SocketException {
      throw AuthException(
        message: 'Cannot reach ReGen server at ${AppConfig.activeBaseUrl}',
        statusCode: 0,
      );
    }
  }

  /// Update password for the currently logged-in user and refresh stored token.
  Future<void> changePassword({
    required String identifier,
    required String currentPassword,
    required String newPassword,
  }) async {
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/auth/change-password');
    try {
      final response = await _client
          .post(
            url,
            headers: {
              'Content-Type': 'application/json',
              'Accept': 'application/json',
            },
            body: jsonEncode({
              'identifier': identifier.trim(),
              'currentPassword': currentPassword,
              'newPassword': newPassword,
            }),
          )
          .timeout(const Duration(seconds: 15));

      final body = response.body.isNotEmpty ? jsonDecode(response.body) : {};
      if (response.statusCode == 200) {
        final newToken = body is Map ? body['token']?.toString() : null;
        if (newToken != null && newToken.isNotEmpty) {
          final existing = await SessionStorage.getUserSession();
          if (existing != null) {
            await SessionStorage.saveSession(existing.copyWith(token: newToken));
          }
        }
        return;
      }
      throw AuthException(
        message: (body is Map ? body['message']?.toString() : null) ??
            'Failed to change password',
        statusCode: response.statusCode,
      );
    } on SocketException {
      throw AuthException(
        message: 'Cannot reach ReGen server at ${AppConfig.activeBaseUrl}',
        statusCode: 0,
      );
    }
  }
}

