import 'dart:convert';
import 'dart:io';
import 'package:http/http.dart' as http;
import 'package:path_provider/path_provider.dart';
import '../../../app/app_config.dart';
import '../../../core/network/shared_http_client.dart';
import '../../../core/storage/session_storage.dart';

class SuperAdminPortalService {
  static final SuperAdminPortalService _instance = SuperAdminPortalService._internal();
  factory SuperAdminPortalService() => _instance;
  SuperAdminPortalService._internal();

  Future<Map<String, String>> _authHeaders() async {
    await AppConfig.ensureReadyForRequest();
    final user = await SessionStorage.getUserSession();
    final token = user?.token ?? '';
    return {
      'Content-Type': 'application/json',
      'x-portal-view': 'superadmin',
      if (token.isNotEmpty) 'Authorization': 'Bearer $token',
    };
  }

  Uri _buildUri(String path, [Map<String, String>? query]) {
    final base = AppConfig.activeBaseUrl.replaceAll(RegExp(r'/+$'), '');
    final cleanQuery = <String, String>{};
    if (query != null) {
      query.forEach((k, v) {
        if (v.trim().isNotEmpty) cleanQuery[k] = v.trim();
      });
    }
    return Uri.parse('$base$path').replace(
      queryParameters: cleanQuery.isEmpty ? null : cleanQuery,
    );
  }

  Future<Map<String, dynamic>> _getJson(String path, [Map<String, String>? query]) async {
    final headers = await _authHeaders();
    final uri = _buildUri(path, query);
    final res = await http.get(uri, headers: headers).timeout(const Duration(seconds: 20));
    final decoded = jsonDecode(res.body);
    if (res.statusCode < 200 || res.statusCode >= 300) {
      final msg = decoded is Map ? (decoded['message'] ?? 'Request failed') : 'Request failed';
      throw Exception('$msg (${res.statusCode})');
    }
    return Map<String, dynamic>.from(decoded as Map);
  }

  Future<Map<String, dynamic>> _deleteJson(String path, [Map<String, dynamic>? body]) async {
    SharedHttpClient.ensureOnlineForMutation();
    final headers = await _authHeaders();
    final uri = _buildUri(path);
    final res = await http
        .delete(uri, headers: headers, body: body != null ? jsonEncode(body) : null)
        .timeout(const Duration(seconds: 30));
    final decoded = res.body.isNotEmpty ? jsonDecode(res.body) : {};
    if (res.statusCode < 200 || res.statusCode >= 300) {
      final msg = decoded is Map ? (decoded['message'] ?? 'Request failed') : 'Request failed';
      throw Exception('$msg (${res.statusCode})');
    }
    return Map<String, dynamic>.from(decoded as Map);
  }

  Future<Map<String, dynamic>> deleteCompany(
    String companyId, {
    required String confirmationName,
  }) =>
      _deleteJson('/api/superadmin/subscriptions/companies-directory/$companyId', {
        'confirmationName': confirmationName,
      });

  Future<Map<String, dynamic>> removeEmployee(
    String companyId,
    String employeeId, {
    required String reason,
  }) =>
      _deleteJson('/api/superadmin/subscriptions/companies-directory/$companyId/employees/$employeeId', {
        'reason': reason,
      });

  Future<Map<String, dynamic>> getDeletionAuditHistory({
    int page = 1,
    int limit = 30,
  }) =>
      _getJson('/api/superadmin/subscriptions/deletion-audit', {
        'page': '$page',
        'limit': '$limit',
      });

  Future<Map<String, dynamic>> getOverview() =>
      _getJson('/api/superadmin/subscriptions/overview');

  Future<Map<String, dynamic>> getCompaniesDirectory({
    String q = '',
    String plan = 'all',
    int page = 1,
    int limit = 25,
  }) =>
      _getJson('/api/superadmin/subscriptions/companies-directory', {
        'q': q,
        'plan': plan,
        'page': '$page',
        'limit': '$limit',
      });

  Future<Map<String, dynamic>> getCompanyDetail(
    String companyId, {
    String employeeSearch = '',
  }) =>
      _getJson('/api/superadmin/subscriptions/companies-directory/$companyId', {
        'employeeSearch': employeeSearch,
      });

  Future<Map<String, dynamic>> getPayments({
    String q = '',
    String planCode = 'all',
    String status = 'all',
    String datePreset = 'all',
    String startDate = '',
    String endDate = '',
    int page = 1,
    int limit = 25,
  }) {
    final params = <String, String>{
      'q': q,
      'planCode': planCode,
      'status': status,
      'page': '$page',
      'limit': '$limit',
    };
    if (datePreset == 'custom') {
      if (startDate.isNotEmpty) params['startDate'] = startDate;
      if (endDate.isNotEmpty) params['endDate'] = endDate;
    } else if (datePreset != 'all') {
      params['datePreset'] = datePreset;
    }
    return _getJson('/api/superadmin/subscriptions/payments', params);
  }

  Future<Map<String, dynamic>> getPeriodReport({
    String year = '',
    String month = '',
    String date = '',
    String startDate = '',
    String endDate = '',
    String planCode = 'all',
    String status = 'all',
    String q = '',
  }) =>
      _getJson('/api/superadmin/subscriptions/reports/period', {
        if (year.isNotEmpty) 'year': year,
        if (month.isNotEmpty && month != 'all') 'month': month,
        if (date.isNotEmpty) 'date': date,
        if (startDate.isNotEmpty) 'startDate': startDate,
        if (endDate.isNotEmpty) 'endDate': endDate,
        'planCode': planCode,
        'status': status,
        'q': q,
      });

  Future<String> downloadPeriodReportExcel({
    String year = '',
    String month = '',
    String date = '',
    String startDate = '',
    String endDate = '',
    String planCode = 'all',
    String status = 'all',
    String q = '',
    String filenameSuffix = 'report',
  }) async {
    final headers = await _authHeaders();
    final uri = _buildUri('/api/superadmin/subscriptions/reports/export', {
      if (year.isNotEmpty) 'year': year,
      if (month.isNotEmpty && month != 'all') 'month': month,
      if (date.isNotEmpty) 'date': date,
      if (startDate.isNotEmpty) 'startDate': startDate,
      if (endDate.isNotEmpty) 'endDate': endDate,
      'planCode': planCode,
      'status': status,
      'q': q,
    });
    final res = await http.get(uri, headers: headers).timeout(const Duration(seconds: 30));
    if (res.statusCode < 200 || res.statusCode >= 300) {
      throw Exception('Excel export failed (${res.statusCode})');
    }
    Directory? dir;
    try {
      dir = await getDownloadsDirectory();
    } catch (_) {}
    dir ??= await getApplicationDocumentsDirectory();
    final safe = filenameSuffix.replaceAll(RegExp(r'[^a-zA-Z0-9_-]+'), '_').toLowerCase();
    final file = File('${dir.path}/regen-superadmin-$safe.xlsx');
    await file.writeAsBytes(res.bodyBytes, flush: true);
    return file.path;
  }

  Future<Map<String, dynamic>> getPlans() =>
      _getJson('/api/superadmin/subscriptions/plans');

  Future<Map<String, dynamic>> updatePlan(
    String planCode,
    Map<String, dynamic> body,
  ) async {
    SharedHttpClient.ensureOnlineForMutation();
    final headers = await _authHeaders();
    final uri = _buildUri('/api/superadmin/subscriptions/plans/$planCode');
    final res = await http
        .put(uri, headers: headers, body: jsonEncode(body))
        .timeout(const Duration(seconds: 20));
    final decoded = jsonDecode(res.body);
    if (res.statusCode < 200 || res.statusCode >= 300) {
      final msg = decoded is Map ? (decoded['message'] ?? 'Update failed') : 'Update failed';
      throw Exception('$msg (${res.statusCode})');
    }
    return Map<String, dynamic>.from(decoded as Map);
  }

  Future<Map<String, dynamic>> getAnalytics(int year) =>
      _getJson('/api/superadmin/subscriptions/analytics', {'year': '$year'});
}
