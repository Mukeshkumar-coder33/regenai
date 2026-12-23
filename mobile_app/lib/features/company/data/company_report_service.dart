import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import 'package:path_provider/path_provider.dart';
import 'package:permission_handler/permission_handler.dart';
import '../../../app/app_config.dart';
import '../../../core/network/shared_http_client.dart';
import '../../../core/storage/session_storage.dart';
import '../../auth/data/auth_service.dart';

enum CompanyReportType {
  attendance,
  payment,
  generalTask,
  project,
}

/// Service connecting the Company Role Reports UI to ReGen's historical
/// backend report endpoints (`attendance`, `payroll`, `tasks`, `projects`).
class CompanyReportService {
  static const MethodChannel _mediaChannel = MethodChannel(
    'com.mukeshkumar_coder33.regen_mobile/media_download',
  );
  final http.Client _client;
  final bool _hasCustomClient;

  CompanyReportService({http.Client? client})
      : _client = client ?? SharedHttpClient.instance,
        _hasCustomClient = client != null;

  Future<Map<String, String>> _getHeaders() async {
    final token = await SessionStorage.getToken();
    return {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'x-portal-view': 'ems',
      if (token != null && token.isNotEmpty) 'Authorization': 'Bearer $token',
    };
  }

  String _endpointPath(CompanyReportType type, {bool email = false}) {
    switch (type) {
      case CompanyReportType.attendance:
        return email ? '/api/attendance/send-report' : '/api/attendance/report';
      case CompanyReportType.payment:
        return email ? '/api/payroll/send-report' : '/api/payroll/report';
      case CompanyReportType.generalTask:
        return email ? '/api/tasks/send-report' : '/api/tasks/report';
      case CompanyReportType.project:
        return email ? '/api/projects/send-report' : '/api/projects/report';
    }
  }

  /// Builds clean query map excluding 'all' sentinel filters unless meaningful.
  static Map<String, String> buildQueryParams({
    required CompanyReportType type,
    required String period,
    String? date,
    String? startDate,
    String? endDate,
    String? month,
    String? year,
    String? employeeId,
    String? department,
    String? status,
    String? priority,
    String? projectId,
    String? paymentMode,
    String? transactionId,
    String? assignedDate,
    String? dueDate,
    String? assignedBy,
    String? search,
    int page = 1,
    dynamic limit = 25,
  }) {
    final params = <String, String>{
      'period': period,
      'page': page.toString(),
      'limit': limit.toString(),
    };
    if (type == CompanyReportType.generalTask) {
      params['scope'] = 'general';
    }
    if (date != null && date.isNotEmpty) params['date'] = date;
    if (startDate != null && startDate.isNotEmpty) params['startDate'] = startDate;
    if (endDate != null && endDate.isNotEmpty) params['endDate'] = endDate;
    if (month != null && month.isNotEmpty) params['month'] = month;
    if (year != null && year.isNotEmpty) params['year'] = year;
    if (employeeId != null && employeeId.isNotEmpty && employeeId != 'all') {
      params['employeeId'] = employeeId;
    }
    if (department != null && department.isNotEmpty && department != 'all') {
      params['department'] = department;
    }
    if (status != null && status.isNotEmpty && status != 'all') {
      params['status'] = status;
    }
    if (priority != null && priority.isNotEmpty && priority != 'all') {
      params['priority'] = priority;
    }
    if (projectId != null && projectId.isNotEmpty && projectId != 'all') {
      params['projectId'] = projectId;
    }
    if (paymentMode != null && paymentMode.isNotEmpty && paymentMode != 'all') {
      params['paymentMode'] = paymentMode;
    }
    if (transactionId != null && transactionId.trim().isNotEmpty) {
      params['transactionId'] = transactionId.trim();
    }
    if (assignedDate != null && assignedDate.isNotEmpty) {
      params['assignedDate'] = assignedDate;
    }
    if (dueDate != null && dueDate.isNotEmpty) {
      params['dueDate'] = dueDate;
    }
    if (assignedBy != null && assignedBy.trim().isNotEmpty) {
      params['assignedBy'] = assignedBy.trim();
    }
    if (search != null && search.trim().isNotEmpty) {
      params['search'] = search.trim();
    }
    return params;
  }

  Future<Map<String, dynamic>> fetchReport({
    required CompanyReportType type,
    required String period,
    String? date,
    String? startDate,
    String? endDate,
    String? month,
    String? year,
    String? employeeId,
    String? department,
    String? status,
    String? priority,
    String? projectId,
    String? paymentMode,
    String? transactionId,
    String? assignedDate,
    String? dueDate,
    String? assignedBy,
    String? search,
    int page = 1,
    dynamic limit = 25,
  }) async {
    final headers = await _getHeaders();
    final params = buildQueryParams(
      type: type,
      period: period,
      date: date,
      startDate: startDate,
      endDate: endDate,
      month: month,
      year: year,
      employeeId: employeeId,
      department: department,
      status: status,
      priority: priority,
      projectId: projectId,
      paymentMode: paymentMode,
      transactionId: transactionId,
      assignedDate: assignedDate,
      dueDate: dueDate,
      assignedBy: assignedBy,
      search: search,
      page: page,
      limit: limit,
    );

    final uri = Uri.parse('${AppConfig.activeBaseUrl}${_endpointPath(type)}')
        .replace(queryParameters: params);

    try {
      final res = await _client.get(uri, headers: headers).timeout(const Duration(seconds: 20));
      final body = res.body.isNotEmpty ? jsonDecode(res.body) : {};
      if (res.statusCode >= 200 && res.statusCode < 300 && body is Map<String, dynamic>) {
        return body;
      }
      final msg = body is Map ? (body['message'] ?? 'Failed to load report') : 'Failed to load report';
      throw AuthException(message: msg.toString(), statusCode: res.statusCode);
    } on SocketException {
      throw AuthException(message: 'Cannot reach ReGen server at ${AppConfig.activeBaseUrl}', statusCode: 0);
    } on TimeoutException {
      throw AuthException(message: 'Report request timed out. Please try again.', statusCode: 408);
    } on http.ClientException catch (e) {
      throw AuthException(
        message: 'Network error reaching ReGen server (${AppConfig.activeBaseUrl}): ${e.message}',
        statusCode: 0,
      );
    }
  }

  Future<String> sendReportEmail({
    required CompanyReportType type,
    required String recipientEmail,
    String notes = '',
    required Map<String, String> filters,
  }) async {
    SharedHttpClient.ensureOnlineForMutation(hasCustomClient: _hasCustomClient);
    final headers = await _getHeaders();
    final url = Uri.parse('${AppConfig.activeBaseUrl}${_endpointPath(type, email: true)}');

    final payload = <String, dynamic>{
      ...filters,
      'recipientEmail': recipientEmail.trim(),
      'notes': notes.trim(),
    };
    if (type == CompanyReportType.generalTask) {
      payload['scope'] = 'general';
    }

    try {
      final res = await _client
          .post(url, headers: headers, body: jsonEncode(payload))
          .timeout(const Duration(seconds: 20));
      final body = res.body.isNotEmpty ? jsonDecode(res.body) : {};
      if (res.statusCode >= 200 && res.statusCode < 300) {
        return (body is Map ? body['message']?.toString() : null) ??
            'Report dispatched to $recipientEmail';
      }
      final msg = body is Map ? (body['message'] ?? 'Failed to send report') : 'Failed to send report';
      throw AuthException(message: msg.toString(), statusCode: res.statusCode);
    } on SocketException {
      throw AuthException(message: 'Cannot reach ReGen server at ${AppConfig.activeBaseUrl}', statusCode: 0);
    } on TimeoutException {
      throw AuthException(message: 'Report request timed out. Please try again.', statusCode: 408);
    } on http.ClientException catch (e) {
      throw AuthException(
        message: 'Network error reaching ReGen server (${AppConfig.activeBaseUrl}): ${e.message}',
        statusCode: 0,
      );
    }
  }

  String _excelFilename(CompanyReportType type) {
    final now = DateTime.now();
    final d = '${now.year}-${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')}';
    switch (type) {
      case CompanyReportType.attendance:
        return 'ReGen_Attendance_Report_$d.xlsx';
      case CompanyReportType.payment:
        return 'ReGen_Payment_Report_$d.xlsx';
      case CompanyReportType.generalTask:
        return 'ReGen_General_Task_Report_$d.xlsx';
      case CompanyReportType.project:
        return 'ReGen_Project_Task_Report_$d.xlsx';
    }
  }

  Future<Map<String, dynamic>> downloadExcelReport({
    required CompanyReportType type,
    required String period,
    String? date,
    String? startDate,
    String? endDate,
    String? month,
    String? year,
    String? employeeId,
    String? department,
    String? status,
    String? priority,
    String? projectId,
    String? paymentMode,
    String? transactionId,
    String? assignedDate,
    String? dueDate,
    String? assignedBy,
    String? search,
  }) async {
    final headers = await _getHeaders();
    final params = buildQueryParams(
      type: type,
      period: period,
      date: date,
      startDate: startDate,
      endDate: endDate,
      month: month,
      year: year,
      employeeId: employeeId,
      department: department,
      status: status,
      priority: priority,
      projectId: projectId,
      paymentMode: paymentMode,
      transactionId: transactionId,
      assignedDate: assignedDate,
      dueDate: dueDate,
      assignedBy: assignedBy,
      search: search,
      page: 1,
      limit: 'all',
    );
    params['format'] = 'xlsx';

    final uri = Uri.parse('${AppConfig.activeBaseUrl}${_endpointPath(type)}')
        .replace(queryParameters: params);

    try {
      final res = await _client.get(uri, headers: headers).timeout(const Duration(seconds: 30));
      if (res.statusCode < 200 || res.statusCode >= 300) {
        String msg = 'Excel export failed (${res.statusCode})';
        try {
          final err = jsonDecode(res.body);
          if (err is Map && err['message'] != null) msg = err['message'].toString();
        } catch (_) {}
        throw AuthException(message: msg, statusCode: res.statusCode);
      }

      final fileName = _excelFilename(type);
      const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

      if (!kIsWeb && Platform.isAndroid) {
        try {
          await [Permission.storage].request();
        } catch (_) {}

        final tempDir = await getTemporaryDirectory();
        final tempFile = File('${tempDir.path}${Platform.pathSeparator}$fileName');
        await tempFile.writeAsBytes(res.bodyBytes, flush: true);

        try {
          final saved = await _mediaChannel.invokeMethod<Map<dynamic, dynamic>>('saveMediaFile', {
            'tempPath': tempFile.path,
            'fileName': fileName,
            'mimeType': mime,
            'kind': 'document',
          });
          return {
            'file': tempFile,
            'uri': saved?['uri']?.toString(),
            'filePath': saved?['filePath']?.toString() ?? '/storage/emulated/0/Download/$fileName',
            'fileName': fileName,
          };
        } catch (_) {
          final pubDownload = Directory('/storage/emulated/0/Download');
          if (await pubDownload.exists()) {
            final outFile = File('${pubDownload.path}${Platform.pathSeparator}$fileName');
            await outFile.writeAsBytes(res.bodyBytes, flush: true);
            return {
              'file': outFile,
              'uri': null,
              'filePath': outFile.path,
              'fileName': fileName,
            };
          }
        }
      }

      final dir = await getApplicationDocumentsDirectory();
      final outFile = File('${dir.path}${Platform.pathSeparator}$fileName');
      await outFile.writeAsBytes(res.bodyBytes, flush: true);
      return {
        'file': outFile,
        'uri': null,
        'filePath': outFile.path,
        'fileName': fileName,
      };
    } on SocketException {
      throw AuthException(message: 'Cannot reach ReGen server at ${AppConfig.activeBaseUrl}', statusCode: 0);
    } on TimeoutException {
      throw AuthException(message: 'Report request timed out. Please try again.', statusCode: 408);
    } on http.ClientException catch (e) {
      throw AuthException(
        message: 'Network error reaching ReGen server (${AppConfig.activeBaseUrl}): ${e.message}',
        statusCode: 0,
      );
    }
  }

  Future<bool> openExcelFile({String? uri, String? filePath}) async {
    if (kIsWeb || !Platform.isAndroid) return false;
    try {
      final opened = await _mediaChannel.invokeMethod<bool>('openSavedFile', {
        'uri': uri,
        'filePath': filePath,
        'mimeType': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      return opened == true;
    } catch (_) {
      return false;
    }
  }

  /// Previews how many report records match the requested date range before clearing.
  Future<Map<String, dynamic>> previewClearReport({
    required String category,
    String? startDate,
    String? endDate,
    int? year,
    int? month,
  }) async {
    SharedHttpClient.ensureOnlineForMutation(hasCustomClient: _hasCustomClient);
    final headers = await _getHeaders();
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/company/reports/clear/preview');
    final payload = <String, dynamic>{'category': category};
    if (startDate != null && startDate.isNotEmpty) payload['startDate'] = startDate;
    if (endDate != null && endDate.isNotEmpty) payload['endDate'] = endDate;
    if (year != null) payload['year'] = year;
    if (month != null) payload['month'] = month;

    try {
      final res = await _client
          .post(url, headers: headers, body: jsonEncode(payload))
          .timeout(const Duration(seconds: 20));
      final body = res.body.isNotEmpty ? jsonDecode(res.body) : {};
      if (res.statusCode >= 200 && res.statusCode < 300 && body is Map<String, dynamic>) {
        return body;
      }
      final msg = body is Map ? (body['message'] ?? 'Failed to preview clear') : 'Failed to preview clear';
      throw AuthException(message: msg.toString(), statusCode: res.statusCode);
    } on SocketException {
      throw AuthException(message: 'Cannot reach ReGen server at ${AppConfig.activeBaseUrl}', statusCode: 0);
    } on TimeoutException {
      throw AuthException(message: 'Preview request timed out. Please try again.', statusCode: 408);
    } on http.ClientException catch (e) {
      throw AuthException(message: 'Network error: ${e.message}', statusCode: 0);
    }
  }

  /// Non-destructively clears report visibility for a date range after confirmation.
  Future<Map<String, dynamic>> clearReport({
    required String category,
    String? startDate,
    String? endDate,
    int? year,
    int? month,
  }) async {
    SharedHttpClient.ensureOnlineForMutation(hasCustomClient: _hasCustomClient);
    final headers = await _getHeaders();
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/company/reports/clear');
    final payload = <String, dynamic>{
      'category': category,
      'confirmed': true,
    };
    if (startDate != null && startDate.isNotEmpty) payload['startDate'] = startDate;
    if (endDate != null && endDate.isNotEmpty) payload['endDate'] = endDate;
    if (year != null) payload['year'] = year;
    if (month != null) payload['month'] = month;

    try {
      final res = await _client
          .post(url, headers: headers, body: jsonEncode(payload))
          .timeout(const Duration(seconds: 20));
      final body = res.body.isNotEmpty ? jsonDecode(res.body) : {};
      if (res.statusCode >= 200 && res.statusCode < 300 && body is Map<String, dynamic>) {
        return body;
      }
      final msg = body is Map ? (body['message'] ?? 'Failed to clear reports') : 'Failed to clear reports';
      throw AuthException(message: msg.toString(), statusCode: res.statusCode);
    } on SocketException {
      throw AuthException(message: 'Cannot reach ReGen server at ${AppConfig.activeBaseUrl}', statusCode: 0);
    } on TimeoutException {
      throw AuthException(message: 'Clear request timed out. Please try again.', statusCode: 408);
    } on http.ClientException catch (e) {
      throw AuthException(message: 'Network error: ${e.message}', statusCode: 0);
    }
  }
}
