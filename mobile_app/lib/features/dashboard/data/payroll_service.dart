import 'dart:convert';
import 'dart:io';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import '../../../core/network/shared_http_client.dart';
import 'package:path_provider/path_provider.dart';
import 'package:permission_handler/permission_handler.dart';
import '../../../app/app_config.dart';
import '../../../core/storage/session_storage.dart';
import '../../auth/data/auth_service.dart';

/// Payroll & Employee Payment API Service (Company Admin & Employee Endpoints)
class PayrollService {
  final http.Client _client;

  PayrollService({http.Client? client}) : _client = client ?? SharedHttpClient.instance;

  Future<Map<String, String>> _getHeaders() async {
    final token = await SessionStorage.getToken();
    final headers = <String, String>{
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    };
    if (token != null && token.isNotEmpty) {
      headers['Authorization'] = 'Bearer $token';
    }
    return headers;
  }

  /// Fetch Company Payroll Settings & Policy (`GET /api/payroll/settings`)
  Future<Map<String, dynamic>> getPayrollSettings() async {
    final headers = await _getHeaders();
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/payroll/settings');
    try {
      final res = await _client.get(url, headers: headers).timeout(const Duration(seconds: 12));
      if (res.statusCode == 200) {
        final raw = jsonDecode(res.body);
        if (raw is Map<String, dynamic>) return raw;
      }
      throw AuthException(message: 'Failed to load payroll settings (${res.statusCode})', statusCode: res.statusCode);
    } on SocketException {
      throw const AuthException(message: 'Server connection unreachable', statusCode: 0);
    }
  }

  /// Update Company Payroll Policy (`PUT /api/payroll/settings`)
  Future<Map<String, dynamic>> updatePayrollSettings(Map<String, dynamic> payload) async {
    final headers = await _getHeaders();
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/payroll/settings');
    try {
      final res = await _client
          .put(url, headers: headers, body: jsonEncode(payload))
          .timeout(const Duration(seconds: 12));
      final data = jsonDecode(res.body);
      if (res.statusCode == 200 && data is Map<String, dynamic>) {
        return data;
      }
      final msg = data is Map ? (data['message'] ?? 'Failed to update payroll settings') : 'Failed to update payroll settings';
      throw AuthException(message: msg.toString(), statusCode: res.statusCode);
    } on SocketException {
      throw const AuthException(message: 'Server connection unreachable', statusCode: 0);
    }
  }

  /// Fetch Monthly Payroll Summary for Company Dashboard (`GET /api/payroll/summary`)
  Future<Map<String, dynamic>> getPayrollSummary({
    required String month,
    String? search,
    String? department,
    String? statusTab,
  }) async {
    final headers = await _getHeaders();
    final params = <String, String>{'month': month};
    if (search != null && search.trim().isNotEmpty) params['search'] = search.trim();
    if (department != null && department.isNotEmpty && department != 'all') params['department'] = department;
    if (statusTab != null && statusTab.isNotEmpty && statusTab != 'all') params['statusTab'] = statusTab;

    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/payroll/summary').replace(queryParameters: params);
    try {
      final res = await _client.get(url, headers: headers).timeout(const Duration(seconds: 15));
      final data = jsonDecode(res.body);
      if (res.statusCode == 200 && data is Map<String, dynamic>) {
        return data;
      }
      final msg = data is Map ? (data['message'] ?? 'Failed to load payroll summary') : 'Failed to load payroll summary';
      throw AuthException(message: msg.toString(), statusCode: res.statusCode);
    } on SocketException {
      throw const AuthException(message: 'Server connection unreachable', statusCode: 0);
    }
  }

  /// Fetch Single Employee Detailed Payroll Preview (`GET /api/payroll/preview`)
  Future<Map<String, dynamic>> getEmployeePayrollPreview({
    required String userId,
    required String month,
  }) async {
    final headers = await _getHeaders();
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/payroll/preview').replace(
      queryParameters: {'userId': userId, 'month': month},
    );
    try {
      final res = await _client.get(url, headers: headers).timeout(const Duration(seconds: 15));
      final data = jsonDecode(res.body);
      if (res.statusCode == 200 && data is Map<String, dynamic>) {
        return data;
      }
      final msg = data is Map ? (data['message'] ?? 'Failed to load employee payroll preview') : 'Failed to load preview';
      throw AuthException(message: msg.toString(), statusCode: res.statusCode);
    } on SocketException {
      throw const AuthException(message: 'Server connection unreachable', statusCode: 0);
    }
  }

  /// Fetch Pending Salary Records Across Previous Months (`GET /api/payroll/pending`)
  Future<Map<String, dynamic>> getPendingPayrolls({String? userId, String? beforeMonth}) async {
    final headers = await _getHeaders();
    final params = <String, String>{};
    if (userId != null && userId.isNotEmpty) params['userId'] = userId;
    if (beforeMonth != null && beforeMonth.isNotEmpty) params['beforeMonth'] = beforeMonth;
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/payroll/pending')
        .replace(queryParameters: params.isEmpty ? null : params);
    try {
      final res = await _client.get(url, headers: headers).timeout(const Duration(seconds: 12));
      if (res.statusCode == 200) {
        final raw = jsonDecode(res.body);
        if (raw is Map<String, dynamic>) return raw;
      }
      return const {'pending': [], 'totalPending': 0};
    } catch (_) {
      return const {'pending': [], 'totalPending': 0};
    }
  }

  /// Finalize Single Employee Payroll (`POST /api/payroll/finalize`)
  Future<Map<String, dynamic>> finalizePayroll({
    required String userId,
    required String month,
    String? notes,
  }) async {
    final headers = await _getHeaders();
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/payroll/finalize');
    try {
      final res = await _client
          .post(url, headers: headers, body: jsonEncode({'userId': userId, 'month': month, 'notes': ?notes}))
          .timeout(const Duration(seconds: 15));
      final data = jsonDecode(res.body);
      if (res.statusCode == 200 && data is Map<String, dynamic>) return data;
      final msg = data is Map ? (data['message'] ?? 'Failed to finalize payroll') : 'Failed to finalize payroll';
      throw AuthException(message: msg.toString(), statusCode: res.statusCode);
    } on SocketException {
      throw const AuthException(message: 'Server connection unreachable', statusCode: 0);
    }
  }

  /// Finalize & Close Whole Month Payroll (`POST /api/payroll/finalize-month`)
  Future<Map<String, dynamic>> finalizeMonth({required String month, String? notes}) async {
    final headers = await _getHeaders();
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/payroll/finalize-month');
    try {
      final res = await _client
          .post(url, headers: headers, body: jsonEncode({'month': month, 'notes': ?notes}))
          .timeout(const Duration(seconds: 30));
      final data = jsonDecode(res.body);
      if (res.statusCode == 200 && data is Map<String, dynamic>) return data;
      final msg = data is Map ? (data['message'] ?? 'Failed to finalize month') : 'Failed to finalize month';
      throw AuthException(message: msg.toString(), statusCode: res.statusCode);
    } on SocketException {
      throw const AuthException(message: 'Server connection unreachable', statusCode: 0);
    }
  }

  /// Process Single Partial/Full Payment (`POST /api/payroll/pay`)
  Future<Map<String, dynamic>> processPayment({
    String? payrollId,
    String? userId,
    String? month,
    double? amount,
    String paymentMethod = 'bank_transfer',
    required String referenceId,
    String payoutType = 'salary',
    String? notes,
  }) async {
    final headers = await _getHeaders();
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/payroll/pay');
    final body = <String, dynamic>{
      'payrollId': ?payrollId,
      'userId': ?userId,
      'month': ?month,
      'amount': ?amount,
      'paymentMethod': paymentMethod,
      'referenceId': referenceId,
      'payoutType': payoutType,
      if (notes != null && notes.trim().isNotEmpty) 'notes': notes.trim(),
    };
    try {
      final res = await _client
          .post(url, headers: headers, body: jsonEncode(body))
          .timeout(const Duration(seconds: 15));
      final data = jsonDecode(res.body);
      if (res.statusCode == 200 && data is Map<String, dynamic>) return data;
      final msg = data is Map ? (data['message'] ?? 'Payment failed') : 'Payment failed';
      throw AuthException(message: msg.toString(), statusCode: res.statusCode);
    } on SocketException {
      throw const AuthException(message: 'Server connection unreachable', statusCode: 0);
    }
  }

  /// Process Multiple Pending Months Together (`POST /api/payroll/pay-bulk`)
  Future<Map<String, dynamic>> processBulkPayment({
    required String userId,
    required List<Map<String, dynamic>> items,
    String paymentMethod = 'bank_transfer',
    required String referenceId,
    String? notes,
  }) async {
    final headers = await _getHeaders();
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/payroll/pay-bulk');
    try {
      final res = await _client
          .post(
            url,
            headers: headers,
            body: jsonEncode({
              'userId': userId,
              'items': items,
              'paymentMethod': paymentMethod,
              'referenceId': referenceId,
              if (notes != null && notes.trim().isNotEmpty) 'notes': notes.trim(),
            }),
          )
          .timeout(const Duration(seconds: 20));
      final data = jsonDecode(res.body);
      if (res.statusCode == 200 && data is Map<String, dynamic>) return data;
      final msg = data is Map ? (data['message'] ?? 'Bulk payment failed') : 'Bulk payment failed';
      throw AuthException(message: msg.toString(), statusCode: res.statusCode);
    } on SocketException {
      throw const AuthException(message: 'Server connection unreachable', statusCode: 0);
    }
  }

  /// Add Bonus or Manual Deduction (`POST /api/payroll/adjustment`)
  Future<Map<String, dynamic>> addAdjustment({
    required String userId,
    required String month,
    required String type, // 'bonus' or 'deduction'
    required double amount,
    String? reason,
    String? effectiveDate,
    String? idempotencyKey,
  }) async {
    final headers = await _getHeaders();
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/payroll/adjustment');
    try {
      final res = await _client
          .post(
            url,
            headers: headers,
            body: jsonEncode({
              'userId': userId,
              'month': month,
              'type': type,
              'amount': amount,
              if (reason != null) 'reason': reason.trim(),
              if (effectiveDate != null && effectiveDate.isNotEmpty) 'effectiveDate': effectiveDate,
              if (idempotencyKey != null && idempotencyKey.isNotEmpty) 'idempotencyKey': idempotencyKey,
            }),
          )
          .timeout(const Duration(seconds: 12));
      final data = jsonDecode(res.body);
      if ((res.statusCode == 200 || res.statusCode == 201) && data is Map<String, dynamic>) {
        return data;
      }
      final msg = data is Map ? (data['message'] ?? 'Failed to add adjustment') : 'Failed to add adjustment';
      throw AuthException(message: msg.toString(), statusCode: res.statusCode);
    } on SocketException {
      throw const AuthException(message: 'Server connection unreachable', statusCode: 0);
    }
  }

  /// Delete Bonus/Deduction Adjustment (`DELETE /api/payroll/adjustment/:id`)
  Future<void> deleteAdjustment(String adjustmentId) async {
    final headers = await _getHeaders();
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/payroll/adjustment/$adjustmentId');
    try {
      final res = await _client.delete(url, headers: headers).timeout(const Duration(seconds: 12));
      if (res.statusCode == 200) return;
      final data = jsonDecode(res.body);
      final msg = data is Map ? (data['message'] ?? 'Failed to delete adjustment') : 'Failed to delete adjustment';
      throw AuthException(message: msg.toString(), statusCode: res.statusCode);
    } on SocketException {
      throw const AuthException(message: 'Server connection unreachable', statusCode: 0);
    }
  }

  /// Fetch Recent Transactions (`GET /api/payroll/transactions`)
  Future<List<Map<String, dynamic>>> getRecentTransactions({String? month, String? userId, int limit = 50}) async {
    final headers = await _getHeaders();
    final params = <String, String>{'limit': '$limit'};
    if (month != null && month.isNotEmpty) params['month'] = month;
    if (userId != null && userId.isNotEmpty) params['userId'] = userId;
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/payroll/transactions').replace(queryParameters: params);
    try {
      final res = await _client.get(url, headers: headers).timeout(const Duration(seconds: 12));
      if (res.statusCode == 200) {
        final raw = jsonDecode(res.body);
        if (raw is Map<String, dynamic> && raw['transactions'] is List) {
          return (raw['transactions'] as List).whereType<Map<String, dynamic>>().toList();
        }
      }
      return [];
    } catch (_) {
      return [];
    }
  }

  /// Fetch Structured Payslip JSON (`GET /api/payroll/payslip`)
  Future<Map<String, dynamic>> getPayslipJson({String? payrollId, String? userId, String? month}) async {
    final headers = await _getHeaders();
    final Uri url;
    if (payrollId != null && payrollId.isNotEmpty) {
      url = Uri.parse('${AppConfig.activeBaseUrl}/api/payroll/$payrollId/payslip');
    } else {
      final params = <String, String>{};
      if (userId != null && userId.isNotEmpty) params['userId'] = userId;
      if (month != null && month.isNotEmpty) params['month'] = month;
      url = Uri.parse('${AppConfig.activeBaseUrl}/api/payroll/payslip')
          .replace(queryParameters: params.isEmpty ? null : params);
    }
    try {
      final res = await _client.get(url, headers: headers).timeout(const Duration(seconds: 15));
      final data = jsonDecode(res.body);
      if (res.statusCode == 200 && data is Map<String, dynamic>) return data;
      final msg = data is Map ? (data['message'] ?? 'Failed to load payslip') : 'Failed to load payslip';
      throw AuthException(message: msg.toString(), statusCode: res.statusCode);
    } on SocketException {
      throw const AuthException(message: 'Server connection unreachable', statusCode: 0);
    }
  }

  static const MethodChannel _mediaChannel = MethodChannel('com.mukeshkumar_coder33.regen_mobile/media_download');

  /// Download Monthly Payslip PDF and save to device public Downloads folder
  Future<Map<String, dynamic>> downloadPayslipToDevice({
    String? payrollId,
    String? userId,
    required String month,
  }) async {
    final headers = await _getHeaders();
    headers['Accept'] = 'application/pdf';
    final Uri url;
    if (payrollId != null && payrollId.isNotEmpty) {
      url = Uri.parse('${AppConfig.activeBaseUrl}/api/payroll/$payrollId/payslip?format=pdf');
    } else {
      final params = <String, String>{'month': month, 'format': 'pdf'};
      if (userId != null && userId.isNotEmpty) params['userId'] = userId;
      url = Uri.parse('${AppConfig.activeBaseUrl}/api/payroll/payslip').replace(queryParameters: params);
    }

    try {
      final res = await _client.get(url, headers: headers).timeout(const Duration(seconds: 20));
      if (res.statusCode != 200) {
        throw AuthException(message: 'Failed to download payslip (${res.statusCode})', statusCode: res.statusCode);
      }

      final safeUser = (userId ?? 'self').replaceAll(RegExp(r'[^a-zA-Z0-9_-]'), '_');
      final stamp = DateTime.now().millisecondsSinceEpoch;
      final fileName = 'ReGen_Payslip_${safeUser}_${month}_$stamp.pdf';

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
            'mimeType': 'application/pdf',
            'kind': 'document',
          });
          final savedUri = saved?['uri']?.toString();
          final savedPath = saved?['filePath']?.toString();
          final resolvedPath = savedPath ?? '/storage/emulated/0/Download/$fileName';
          await _notifyPdfDownloaded(uri: savedUri, filePath: resolvedPath, fileName: fileName);
          return {
            'file': tempFile,
            'uri': savedUri,
            'filePath': resolvedPath,
            'fileName': fileName,
          };
        } catch (_) {
          // Fallback to public Download directory directly
          final pubDownload = Directory('/storage/emulated/0/Download');
          if (await pubDownload.exists()) {
            final outFile = File('${pubDownload.path}${Platform.pathSeparator}$fileName');
            await outFile.writeAsBytes(res.bodyBytes, flush: true);
            await _notifyPdfDownloaded(uri: null, filePath: outFile.path, fileName: fileName);
            return {
              'file': outFile,
              'uri': null,
              'filePath': outFile.path,
              'fileName': fileName,
            };
          }
        }
      }

      Directory? targetDir;
      try {
        targetDir = await getDownloadsDirectory();
      } catch (_) {}
      targetDir ??= await getApplicationDocumentsDirectory();

      final file = File('${targetDir.path}${Platform.pathSeparator}$fileName');
      await file.writeAsBytes(res.bodyBytes, flush: true);
      return {
        'file': file,
        'uri': null,
        'filePath': file.path,
        'fileName': fileName,
      };
    } on SocketException {
      throw const AuthException(message: 'Server connection unreachable', statusCode: 0);
    }
  }

  /// Show an Android notification that opens the downloaded PDF when tapped
  Future<void> _notifyPdfDownloaded({
    String? uri,
    String? filePath,
    required String fileName,
  }) async {
    if (kIsWeb || !Platform.isAndroid) return;
    try {
      await _mediaChannel.invokeMethod('showPdfDownloadNotification', {
        'uri': uri,
        'filePath': filePath,
        'fileName': fileName,
        'title': 'Payslip Downloaded',
        'body': 'Successfully downloaded $fileName. Tap to open.',
      });
    } catch (_) {}
  }

  /// Open a saved PDF payslip on the device
  Future<bool> openSavedPayslip({String? uri, String? filePath}) async {
    if (kIsWeb || !Platform.isAndroid) return false;
    try {
      final opened = await _mediaChannel.invokeMethod<bool>('openSavedFile', {
        'uri': uri,
        'filePath': filePath,
        'mimeType': 'application/pdf',
      });
      return opened == true;
    } catch (_) {
      return false;
    }
  }

  /// Download Monthly Payslip PDF to device Downloads/Documents directory
  Future<File> downloadPayslipPdf({String? payrollId, String? userId, required String month}) async {
    final result = await downloadPayslipToDevice(payrollId: payrollId, userId: userId, month: month);
    return result['file'] as File;
  }

  /// Fetch 12-Month Annual Payroll Dashboard (`GET /api/payroll/year-dashboard?year=YYYY`)
  /// Gracefully falls back to a 12-month client schedule if the server endpoint is unavailable.
  Future<Map<String, dynamic>> getYearDashboard(int year) async {
    final headers = await _getHeaders();
    final uri = Uri.parse('${AppConfig.activeBaseUrl}/api/payroll/year-dashboard')
        .replace(queryParameters: {'year': '$year'});
    try {
      final res = await _client.get(uri, headers: headers).timeout(const Duration(seconds: 12));
      if (res.statusCode == 200) {
        return jsonDecode(res.body) as Map<String, dynamic>;
      }
    } catch (_) {}

    final now = DateTime.now();
    final currMonth = '${now.year}-${now.month.toString().padLeft(2, '0')}';
    const names = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December',
    ];
    final months = List.generate(12, (i) {
      final mStr = '$year-${(i + 1).toString().padLeft(2, '0')}';
      final isFuture = mStr.compareTo(currMonth) > 0;
      final isCurrent = mStr == currMonth;
      return <String, dynamic>{
        'year': year,
        'monthNumber': i + 1,
        'month': mStr,
        'monthName': names[i],
        'status': isFuture ? 'Upcoming' : (isCurrent ? 'In Progress' : 'Calculated'),
        'isFuture': isFuture,
        'isCurrent': isCurrent,
      };
    });
    return {'year': year, 'currentMonth': currMonth, 'months': months};
  }

  /// Fetch Policy Version History (`GET /api/payroll/policy-history`)
  Future<List<Map<String, dynamic>>> getPolicyHistory() async {
    final headers = await _getHeaders();
    final uri = Uri.parse('${AppConfig.activeBaseUrl}/api/payroll/policy-history');
    try {
      final res = await _client.get(uri, headers: headers).timeout(const Duration(seconds: 10));
      if (res.statusCode == 200) {
        final decoded = jsonDecode(res.body) as Map<String, dynamic>;
        return ((decoded['history'] as List?) ?? []).whereType<Map<String, dynamic>>().toList();
      }
      return [];
    } catch (_) {
      return [];
    }
  }

  /// Trigger Daily Payroll Processing (`POST /api/payroll/process-daily`)
  Future<Map<String, dynamic>> processDailyPayroll({String? date}) async {
    final headers = await _getHeaders();
    final uri = Uri.parse('${AppConfig.activeBaseUrl}/api/payroll/process-daily');
    final res = await _client
        .post(uri, headers: headers, body: jsonEncode({if (date != null) 'date': date}))
        .timeout(const Duration(seconds: 15));
    return jsonDecode(res.body) as Map<String, dynamic>;
  }

  /// Approve Verified Overtime (`POST /api/payroll/overtime/approve`)
  Future<Map<String, dynamic>> approveOvertime({
    String? attendanceId,
    String? userId,
    String? date,
    double? approvedHours,
    bool approved = true,
  }) async {
    final headers = await _getHeaders();
    final uri = Uri.parse('${AppConfig.activeBaseUrl}/api/payroll/overtime/approve');
    final res = await _client
        .post(
          uri,
          headers: headers,
          body: jsonEncode({
            if (attendanceId != null) 'attendanceId': attendanceId,
            if (userId != null) 'userId': userId,
            if (date != null) 'date': date,
            if (approvedHours != null) 'approvedHours': approvedHours,
            'approved': approved,
          }),
        )
        .timeout(const Duration(seconds: 10));
    final data = jsonDecode(res.body) as Map<String, dynamic>;
    if (res.statusCode == 200) return data;
    throw AuthException(message: (data['message'] ?? 'Failed to approve overtime').toString(), statusCode: res.statusCode);
  }

  /// Update Employee PF Enrollment (`PUT /api/payroll/pf/employee/:userId`)
  Future<Map<String, dynamic>> updateEmployeePf(String userId, Map<String, dynamic> data) async {
    final headers = await _getHeaders();
    final uri = Uri.parse('${AppConfig.activeBaseUrl}/api/payroll/pf/employee/$userId');
    final res = await _client.put(uri, headers: headers, body: jsonEncode(data)).timeout(const Duration(seconds: 10));
    final decoded = jsonDecode(res.body) as Map<String, dynamic>;
    if (res.statusCode == 200) return decoded;
    throw AuthException(message: (decoded['message'] ?? 'Failed to update PF').toString(), statusCode: res.statusCode);
  }

  /// Get Monthly PF Summary & ECR Preview (`GET /api/payroll/pf/summary`)
  Future<Map<String, dynamic>> getPfSummary({required String month}) async {
    final headers = await _getHeaders();
    final uri = Uri.parse('${AppConfig.activeBaseUrl}/api/payroll/pf/summary')
        .replace(queryParameters: {'month': month});
    final res = await _client.get(uri, headers: headers).timeout(const Duration(seconds: 12));
    if (res.statusCode == 200) return jsonDecode(res.body) as Map<String, dynamic>;
    throw AuthException(message: 'Failed to load PF summary', statusCode: res.statusCode);
  }

  /// Generate Monthly PF ECR (`POST /api/payroll/pf/ecr`)
  Future<Map<String, dynamic>> generatePfEcr({required String month}) async {
    final headers = await _getHeaders();
    final uri = Uri.parse('${AppConfig.activeBaseUrl}/api/payroll/pf/ecr');
    final res = await _client
        .post(uri, headers: headers, body: jsonEncode({'month': month}))
        .timeout(const Duration(seconds: 15));
    final decoded = jsonDecode(res.body) as Map<String, dynamic>;
    if (res.statusCode == 200) return decoded;
    throw AuthException(message: (decoded['message'] ?? 'Failed to generate ECR').toString(), statusCode: res.statusCode);
  }

  /// Update Verified PF Challan (`PUT /api/payroll/pf/challan`)
  Future<Map<String, dynamic>> updatePfChallan({
    required String month,
    String? challanNumber,
    String? trrn,
    String? paymentDate,
  }) async {
    final headers = await _getHeaders();
    final uri = Uri.parse('${AppConfig.activeBaseUrl}/api/payroll/pf/challan');
    final res = await _client
        .put(
          uri,
          headers: headers,
          body: jsonEncode({
            'month': month,
            if (challanNumber != null) 'challanNumber': challanNumber,
            if (trrn != null) 'trrn': trrn,
            if (paymentDate != null) 'paymentDate': paymentDate,
          }),
        )
        .timeout(const Duration(seconds: 10));
    final decoded = jsonDecode(res.body) as Map<String, dynamic>;
    if (res.statusCode == 200) return decoded;
    throw AuthException(message: (decoded['message'] ?? 'Failed to update challan').toString(), statusCode: res.statusCode);
  }
}
