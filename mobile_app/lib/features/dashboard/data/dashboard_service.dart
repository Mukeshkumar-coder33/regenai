import 'dart:convert';
import 'dart:io';
import 'package:http/http.dart' as http;
import '../../../core/network/shared_http_client.dart';
import '../../../app/app_config.dart';
import '../../../core/storage/session_storage.dart';
import '../../attendance/data/attendance_model.dart';
import '../../auth/data/auth_service.dart';
import '../../auth/data/user_model.dart';
import '../../company/data/company_model.dart';
import '../../tasks/data/task_model.dart';
import 'leave_model.dart';

/// Central Dashboard API Service
///
/// Fetches live business data from the ReGen Node.js/Express backend
/// using authenticated requests with Bearer tokens.
class DashboardService {
  final http.Client _client;

  DashboardService({http.Client? client}) : _client = client ?? SharedHttpClient.instance;

  /// Helper to get common authenticated headers
  Future<Map<String, String>> _getHeaders({bool isSuperAdmin = false}) async {
    final token = await SessionStorage.getToken();
    final headers = <String, String>{
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    };
    if (token != null && token.isNotEmpty) {
      headers['Authorization'] = 'Bearer $token';
    }
    if (isSuperAdmin) {
      headers['x-portal-view'] = 'superadmin';
    }
    return headers;
  }

  AuthException _httpError(http.Response res, String fallbackPrefix) {
    String? serverMessage;
    String? code;
    try {
      final decoded = jsonDecode(res.body);
      if (decoded is Map<String, dynamic>) {
        serverMessage = decoded['message']?.toString();
        code = decoded['code']?.toString();
      }
    } catch (_) {}
    final msg = (serverMessage != null && serverMessage.trim().isNotEmpty)
        ? '$serverMessage (${res.statusCode})'
        : '$fallbackPrefix (${res.statusCode})';
    return AuthException(message: msg, code: code, statusCode: res.statusCode);
  }

  /// Fetch Companies
  ///
  /// For Super Admin (isSuperAdmin: true), returns all companies on the platform.
  /// For Company Owner / Employee, returns only the user's company.
  Future<List<CompanyModel>> getCompanies({bool isSuperAdmin = false}) async {
    final headers = await _getHeaders(isSuperAdmin: isSuperAdmin);
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/company');

    try {
      final res = await _client.get(url, headers: headers).timeout(const Duration(seconds: 12));
      if (res.statusCode == 200) {
        final List<dynamic> data = jsonDecode(res.body) as List<dynamic>;
        return data.map((json) => CompanyModel.fromJson(json as Map<String, dynamic>)).toList();
      }
      throw _httpError(res, 'Failed to load companies');
    } on SocketException {
      throw const AuthException(message: 'Server connection unreachable', statusCode: 0);
    }
  }

  /// Fetch Users
  ///
  /// For Super Admin, returns all platform users.
  /// For Company Owner / Employee, returns all members of the company.
  Future<List<UserModel>> getUsers({bool isSuperAdmin = false}) async {
    final headers = await _getHeaders(isSuperAdmin: isSuperAdmin);
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/users');

    try {
      final res = await _client.get(url, headers: headers).timeout(const Duration(seconds: 12));
      if (res.statusCode == 200) {
        final List<dynamic> data = jsonDecode(res.body) as List<dynamic>;
        return data.map((json) => UserModel.fromJson(json as Map<String, dynamic>)).toList();
      }
      throw _httpError(res, 'Failed to load user list');
    } on SocketException {
      throw const AuthException(message: 'Server connection unreachable', statusCode: 0);
    }
  }

  /// Fetch Current User Profile (/api/users/me)
  Future<UserModel> getMe() async {
    final headers = await _getHeaders();
    final url = Uri.parse(AppConfig.profileUrl);

    try {
      final res = await _client.get(url, headers: headers).timeout(const Duration(seconds: 10));
      if (res.statusCode == 200) {
        final Map<String, dynamic> data = jsonDecode(res.body) as Map<String, dynamic>;
        return UserModel.fromJson(data);
      }
      throw _httpError(res, 'Failed to load profile');
    } on SocketException {
      throw const AuthException(message: 'Server connection unreachable', statusCode: 0);
    }
  }

  /// Fetch Tasks (/api/tasks)
  Future<List<TaskModel>> getTasks() async {
    final headers = await _getHeaders();
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/tasks');

    try {
      final res = await _client.get(url, headers: headers).timeout(const Duration(seconds: 10));
      if (res.statusCode == 200) {
        final List<dynamic> data = jsonDecode(res.body) as List<dynamic>;
        return data.map((json) => TaskModel.fromJson(json as Map<String, dynamic>)).toList();
      }
      throw _httpError(res, 'Failed to load tasks');
    } on SocketException {
      throw const AuthException(message: 'Server connection unreachable', statusCode: 0);
    }
  }

  /// Fetch Attendance Records (/api/attendance)
  Future<List<AttendanceModel>> getAttendance() async {
    final headers = await _getHeaders();
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/attendance');

    try {
      final res = await _client.get(url, headers: headers).timeout(const Duration(seconds: 10));
      if (res.statusCode == 200) {
        final List<dynamic> data = jsonDecode(res.body) as List<dynamic>;
        return data.map((json) => AttendanceModel.fromJson(json as Map<String, dynamic>)).toList();
      }
      throw _httpError(res, 'Failed to load attendance');
    } on SocketException {
      throw const AuthException(message: 'Server connection unreachable', statusCode: 0);
    }
  }

  /// Fetch Leave Requests (/api/leaves)
  Future<List<LeaveModel>> getLeaves() async {
    final headers = await _getHeaders();
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/leaves');

    try {
      final res = await _client.get(url, headers: headers).timeout(const Duration(seconds: 10));
      if (res.statusCode == 200) {
        final List<dynamic> data = jsonDecode(res.body) as List<dynamic>;
        return data.map((json) => LeaveModel.fromJson(json as Map<String, dynamic>)).toList();
      }
      throw _httpError(res, 'Failed to load leaves');
    } on SocketException {
      throw const AuthException(message: 'Server connection unreachable', statusCode: 0);
    }
  }

  /// Delete Leave Request (/api/leaves/:id)
  Future<bool> deleteLeave(String id) async {
    final headers = await _getHeaders();
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/leaves/$id');

    try {
      final res = await _client.delete(url, headers: headers).timeout(const Duration(seconds: 10));
      return res.statusCode == 200 || res.statusCode == 204;
    } catch (_) {
      return false;
    }
  }

  /// Fetch next auto-generated unique Employee ID (/api/users/next-emp-id)
  Future<String> fetchNextEmployeeId({String? companyId}) async {
    final headers = await _getHeaders();
    final queryParams = <String, String>{};
    if (companyId != null && companyId.trim().isNotEmpty) {
      queryParams['companyId'] = companyId.trim();
    }
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/users/next-emp-id')
        .replace(queryParameters: queryParams.isEmpty ? null : queryParams);

    try {
      final res = await _client
          .get(url, headers: headers)
          .timeout(const Duration(seconds: 8));
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body) as Map<String, dynamic>;
        return data['empId']?.toString().trim() ?? '';
      }
      return '';
    } catch (_) {
      return '';
    }
  }

  /// Create new user / employee (/api/users)
  Future<UserModel> createUser(Map<String, dynamic> userData) async {
    final headers = await _getHeaders();
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/users');

    try {
      final res = await _client
          .post(url, headers: headers, body: jsonEncode(userData))
          .timeout(const Duration(seconds: 12));
      if (res.statusCode == 200 || res.statusCode == 201) {
        final Map<String, dynamic> data = jsonDecode(res.body) as Map<String, dynamic>;
        return UserModel.fromJson(data);
      }
      final body = jsonDecode(res.body) as Map<String, dynamic>;
      throw AuthException(
        message: body['message']?.toString() ?? 'Failed to create user (${res.statusCode})',
        statusCode: res.statusCode,
      );
    } on SocketException {
      throw const AuthException(message: 'Server connection unreachable', statusCode: 0);
    }
  }

  /// Update user / employee details (/api/users/:id)
  Future<UserModel> updateUser(String id, Map<String, dynamic> userData) async {
    final headers = await _getHeaders();
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/users/$id');

    try {
      final res = await _client
          .put(url, headers: headers, body: jsonEncode(userData))
          .timeout(const Duration(seconds: 12));
      if (res.statusCode == 200 || res.statusCode == 201) {
        final Map<String, dynamic> data = jsonDecode(res.body) as Map<String, dynamic>;
        return UserModel.fromJson(data);
      }
      final body = jsonDecode(res.body) as Map<String, dynamic>;
      throw AuthException(
        message: body['message']?.toString() ?? 'Failed to update user (${res.statusCode})',
        statusCode: res.statusCode,
      );
    } on SocketException {
      throw const AuthException(message: 'Server connection unreachable', statusCode: 0);
    }
  }

  /// Fetch Projects (`GET /api/projects`) for the authenticated user's company
  Future<List<Map<String, dynamic>>> getProjects() async {
    final headers = await _getHeaders();
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/projects');
    try {
      final res = await _client.get(url, headers: headers).timeout(const Duration(seconds: 10));
      if (res.statusCode == 200) {
        final raw = jsonDecode(res.body);
        if (raw is List) {
          return raw.whereType<Map<String, dynamic>>().toList();
        }
      }
      return [];
    } catch (_) {
      return [];
    }
  }

  /// Fetch Employee's own Payroll record & full history (`GET /api/payroll/my-records?month=YYYY-MM`)
  Future<Map<String, dynamic>> getMyPayrollRecords({String? month}) async {
    final headers = await _getHeaders();
    final query = (month != null && month.isNotEmpty) ? '?month=$month' : '';
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/payroll/my-records$query');
    try {
      final res = await _client.get(url, headers: headers).timeout(const Duration(seconds: 10));
      if (res.statusCode == 200) {
        final raw = jsonDecode(res.body);
        if (raw is Map<String, dynamic>) return raw;
      }
      return const {'payroll': null, 'transaction': null, 'history': []};
    } catch (_) {
      return const {'payroll': null, 'transaction': null, 'history': []};
    }
  }

  /// Delete user / employee from company roster and revoke access (/api/users/:id)
  Future<void> deleteUser(String id, {String reason = ''}) async {
    final headers = await _getHeaders();
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/users/$id');

    try {
      final res = await _client
          .delete(url, headers: headers, body: jsonEncode({'reason': reason}))
          .timeout(const Duration(seconds: 20));
      if (res.statusCode == 200 || res.statusCode == 204) {
        return;
      }
      final body = jsonDecode(res.body) as Map<String, dynamic>;
      throw AuthException(
        message: body['message']?.toString() ?? 'Failed to delete user (${res.statusCode})',
        statusCode: res.statusCode,
      );
    } on SocketException {
      throw const AuthException(message: 'Server connection unreachable', statusCode: 0);
    }
  }
}
