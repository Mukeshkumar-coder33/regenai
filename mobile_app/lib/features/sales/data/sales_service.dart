import 'dart:convert';
import 'dart:io';
import 'dart:math';
import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import 'package:path_provider/path_provider.dart';
import 'package:permission_handler/permission_handler.dart';
import '../../../app/app_config.dart';
import '../../../core/network/shared_http_client.dart';
import '../../../core/storage/session_storage.dart';
import '../../auth/data/auth_service.dart';
import 'sales_model.dart';

class SalesService {
  static const MethodChannel _mediaChannel = MethodChannel(
    'com.mukeshkumar_coder33.regen_mobile/media_download',
  );

  static SalesSettings? cachedSettings;
  final http.Client _client;
  final bool _hasCustomClient;

  SalesService({http.Client? client})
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

  Future<SalesSettings> getSettings({bool forceRefresh = false}) async {
    if (!forceRefresh && cachedSettings != null) return cachedSettings!;
    final headers = await _getHeaders();
    final uri = Uri.parse('${AppConfig.activeBaseUrl}/api/company/settings/sales');
    try {
      final res = await _client.get(uri, headers: headers).timeout(const Duration(seconds: 15));
      if (res.statusCode >= 200 && res.statusCode < 300) {
        final settings = SalesSettings.fromJson(jsonDecode(res.body));
        cachedSettings = settings;
        return settings;
      }
      return cachedSettings ?? const SalesSettings(enabled: false);
    } catch (_) {
      return cachedSettings ?? const SalesSettings(enabled: false);
    }
  }

  Future<SalesSettings> updateSettings({
    bool? enabled,
    bool? allowEmployeeEdit,
  }) async {
    SharedHttpClient.ensureOnlineForMutation(hasCustomClient: _hasCustomClient);
    final headers = await _getHeaders();
    final uri = Uri.parse('${AppConfig.activeBaseUrl}/api/company/settings/sales');
    final body = <String, dynamic>{};
    if (enabled != null) body['enabled'] = enabled;
    if (allowEmployeeEdit != null) body['allowEmployeeEdit'] = allowEmployeeEdit;

    final res = await _client
        .put(uri, headers: headers, body: jsonEncode(body))
        .timeout(const Duration(seconds: 15));
    final decoded = _decodeOrThrow(res, fallbackMessage: 'Failed to update sales settings');
    final settings = SalesSettings.fromJson(decoded);
    cachedSettings = settings;
    return settings;
  }

  Future<MySalesResponse> getMySales({int? month, int? year}) async {
    final headers = await _getHeaders();
    final params = <String, String>{'limit': '200'};
    if (month != null) params['month'] = month.toString();
    if (year != null) params['year'] = year.toString();
    final uri = Uri.parse('${AppConfig.activeBaseUrl}/api/sales/my-sales')
        .replace(queryParameters: params);
    final res = await _client.get(uri, headers: headers).timeout(const Duration(seconds: 15));
    final decoded = _decodeOrThrow(res, fallbackMessage: 'Failed to fetch my sales');
    return MySalesResponse.fromJson(decoded);
  }

  Future<SalesEntry> createSale({
    required String productName,
    required String configuration,
    required int quantity,
    double price = 0,
    required String customerName,
    required String customerNumber,
    required String customerAddress,
    String? salesDate,
  }) async {
    SharedHttpClient.ensureOnlineForMutation(hasCustomClient: _hasCustomClient);
    final headers = await _getHeaders();
    final uri = Uri.parse('${AppConfig.activeBaseUrl}/api/sales');
    final idempotencyKey =
        '${DateTime.now().millisecondsSinceEpoch}-${Random().nextInt(999999)}';
    final res = await _client
        .post(
          uri,
          headers: headers,
          body: jsonEncode({
            'productName': productName,
            'configuration': configuration,
            'quantity': quantity,
            'price': price,
            'customerName': customerName,
            'customerNumber': customerNumber,
            'customerAddress': customerAddress,
            if (salesDate != null && salesDate.isNotEmpty) 'salesDate': salesDate,
            'idempotencyKey': idempotencyKey,
          }),
        )
        .timeout(const Duration(seconds: 15));
    final decoded = _decodeOrThrow(res, fallbackMessage: 'Failed to save sales entry');
    return SalesEntry.fromJson(decoded['entry']);
  }

  Future<SalesEntry> updateSale({
    required String id,
    required String productName,
    required String configuration,
    required int quantity,
    double price = 0,
    required String customerName,
    required String customerNumber,
    required String customerAddress,
    String? salesDate,
  }) async {
    SharedHttpClient.ensureOnlineForMutation(hasCustomClient: _hasCustomClient);
    final headers = await _getHeaders();
    final uri = Uri.parse('${AppConfig.activeBaseUrl}/api/sales/$id');
    final res = await _client
        .put(
          uri,
          headers: headers,
          body: jsonEncode({
            'productName': productName,
            'configuration': configuration,
            'quantity': quantity,
            'price': price,
            'customerName': customerName,
            'customerNumber': customerNumber,
            'customerAddress': customerAddress,
            if (salesDate != null && salesDate.isNotEmpty) 'salesDate': salesDate,
          }),
        )
        .timeout(const Duration(seconds: 15));
    final decoded = _decodeOrThrow(res, fallbackMessage: 'Failed to update sales entry');
    return SalesEntry.fromJson(decoded['entry']);
  }

  Future<CompanySalesEmployeesResponse> getCompanyEmployees({
    int? month,
    int? year,
  }) async {
    final headers = await _getHeaders();
    final params = <String, String>{};
    if (month != null) params['month'] = month.toString();
    if (year != null) params['year'] = year.toString();
    final uri = Uri.parse('${AppConfig.activeBaseUrl}/api/sales/company/employees')
        .replace(queryParameters: params.isEmpty ? null : params);
    final res = await _client.get(uri, headers: headers).timeout(const Duration(seconds: 15));
    final decoded = _decodeOrThrow(res, fallbackMessage: 'Failed to load company sales');
    return CompanySalesEmployeesResponse.fromJson(decoded);
  }

  Future<CompanyEmployeeSalesResponse> getCompanyEmployeeDetails(
    String employeeId, {
    int? month,
    int? year,
  }) async {
    final headers = await _getHeaders();
    final params = <String, String>{'limit': '200'};
    if (month != null) params['month'] = month.toString();
    if (year != null) params['year'] = year.toString();
    final uri = Uri.parse(
      '${AppConfig.activeBaseUrl}/api/sales/company/employee/${Uri.encodeComponent(employeeId)}',
    ).replace(queryParameters: params);
    final res = await _client.get(uri, headers: headers).timeout(const Duration(seconds: 15));
    final decoded = _decodeOrThrow(res, fallbackMessage: 'Failed to load employee sales');
    return CompanyEmployeeSalesResponse.fromJson(decoded);
  }

  Future<CompanySalesReportResponse> getCompanyReports({
    String? period,
    String? date,
    String? startDate,
    String? endDate,
    bool allTime = false,
    bool fullYear = false,
    int? month,
    int? year,
    String? employeeId,
    String? department,
    String? productName,
    String? search,
    int page = 1,
    int limit = 100,
  }) async {
    final headers = await _getHeaders();
    final params = <String, String>{
      'page': page.toString(),
      'limit': limit.toString(),
    };
    if (period != null && period.isNotEmpty) {
      params['period'] = period;
    }
    if (allTime || period == 'all') {
      params['allTime'] = 'true';
    } else if (fullYear || period == 'year') {
      params['fullYear'] = 'true';
      if (year != null) params['year'] = year.toString();
    } else if (period == 'day' || period == 'week') {
      if (date != null && date.isNotEmpty) params['date'] = date;
    } else if (period == 'range') {
      if (startDate != null && startDate.isNotEmpty) params['startDate'] = startDate;
      if (endDate != null && endDate.isNotEmpty) params['endDate'] = endDate;
    } else {
      if (month != null) params['month'] = month.toString();
      if (year != null) params['year'] = year.toString();
    }
    if (employeeId != null && employeeId.isNotEmpty && employeeId != 'all') {
      params['employeeId'] = employeeId;
    }
    if (department != null && department.isNotEmpty && department != 'all') {
      params['department'] = department;
    }
    if (productName != null && productName.trim().isNotEmpty) {
      params['productName'] = productName.trim();
    }
    if (search != null && search.trim().isNotEmpty) {
      params['search'] = search.trim();
    }

    final uri = Uri.parse('${AppConfig.activeBaseUrl}/api/sales/company/reports')
        .replace(queryParameters: params);
    final res = await _client.get(uri, headers: headers).timeout(const Duration(seconds: 20));
    final decoded = _decodeOrThrow(res, fallbackMessage: 'Failed to load sales report');
    return CompanySalesReportResponse.fromJson(decoded);
  }

  Future<Map<String, dynamic>> exportSalesExcel({
    String? period,
    String? date,
    String? startDate,
    String? endDate,
    bool allTime = false,
    bool fullYear = false,
    int? month,
    int? year,
    String? employeeId,
    String? department,
    String? productName,
    String? search,
  }) async {
    final headers = await _getHeaders();
    final params = <String, String>{};
    if (period != null && period.isNotEmpty) {
      params['period'] = period;
    }
    if (allTime || period == 'all') {
      params['allTime'] = 'true';
    } else if (fullYear || period == 'year') {
      params['fullYear'] = 'true';
      if (year != null) params['year'] = year.toString();
    } else if (period == 'day' || period == 'week') {
      if (date != null && date.isNotEmpty) params['date'] = date;
    } else if (period == 'range') {
      if (startDate != null && startDate.isNotEmpty) params['startDate'] = startDate;
      if (endDate != null && endDate.isNotEmpty) params['endDate'] = endDate;
    } else {
      if (month != null) params['month'] = month.toString();
      if (year != null) params['year'] = year.toString();
    }
    if (employeeId != null && employeeId.isNotEmpty && employeeId != 'all') {
      params['employeeId'] = employeeId;
    }
    if (department != null && department.isNotEmpty && department != 'all') {
      params['department'] = department;
    }
    if (productName != null && productName.trim().isNotEmpty) {
      params['productName'] = productName.trim();
    }
    if (search != null && search.trim().isNotEmpty) {
      params['search'] = search.trim();
    }

    final uri = Uri.parse('${AppConfig.activeBaseUrl}/api/sales/company/export')
        .replace(queryParameters: params);
    final res = await _client.get(uri, headers: headers).timeout(const Duration(seconds: 30));
    if (res.statusCode < 200 || res.statusCode >= 300) {
      String msg = 'Excel export failed (${res.statusCode})';
      try {
        final err = jsonDecode(res.body);
        if (err is Map && err['message'] != null) msg = err['message'].toString();
      } catch (_) {}
      throw AuthException(message: msg, statusCode: res.statusCode);
    }

    String fileName = allTime
        ? 'ReGen_Sales_Report_All_Time.xlsx'
        : 'ReGen_Sales_Report_${month ?? DateTime.now().month}_${year ?? DateTime.now().year}.xlsx';
    final disp = res.headers['content-disposition'] ?? '';
    final match = RegExp(r'filename="?([^"]+)"?').firstMatch(disp);
    if (match != null && match.group(1) != null) {
      fileName = match.group(1)!;
    }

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

  Future<bool> shareExcelFile({
    String? uri,
    String? filePath,
    String? fileName,
  }) async {
    if (kIsWeb || !Platform.isAndroid) return false;
    try {
      final shared = await _mediaChannel.invokeMethod<bool>('shareSavedFile', {
        'uri': uri,
        'filePath': filePath,
        'title': fileName != null ? 'Share $fileName' : 'Share Sales Report',
        'mimeType': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      return shared == true;
    } catch (_) {
      return false;
    }
  }

  dynamic _decodeOrThrow(http.Response res, {required String fallbackMessage}) {
    dynamic decoded;
    try {
      decoded = jsonDecode(res.body);
    } catch (_) {
      decoded = null;
    }
    if (res.statusCode < 200 || res.statusCode >= 300) {
      final msg = (decoded is Map && decoded['message'] != null)
          ? decoded['message'].toString()
          : '$fallbackMessage (${res.statusCode})';
      throw AuthException(message: msg, statusCode: res.statusCode);
    }
    return decoded;
  }
}
