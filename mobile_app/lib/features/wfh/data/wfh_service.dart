import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:http/http.dart' as http;
import '../../../app/app_config.dart';
import '../../../core/network/shared_http_client.dart';
import '../../../core/storage/session_storage.dart';
import 'wfh_models.dart';

class WfhService {
  final http.Client _client;
  final bool _hasCustomClient;

  WfhService({http.Client? client})
      : _client = client ?? SharedHttpClient.instance,
        _hasCustomClient = client != null;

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

  dynamic _decodeResponse(http.Response res, {String fallbackError = 'Request failed'}) {
    dynamic data;
    try {
      data = jsonDecode(res.body);
    } on FormatException {
      throw Exception('Server returned invalid response (${res.statusCode}).');
    }

    if (res.statusCode >= 200 && res.statusCode < 300) {
      return data;
    }

    final msg = data is Map && data['message'] != null
        ? data['message'].toString()
        : fallbackError;
    throw Exception(msg);
  }

  /// Employee: get active WFH status for today (used by AttendanceView)
  Future<WfhEmployeeOverview> getMyStatus() async {
    final headers = await _getHeaders();
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/wfh/my-status');
    try {
      final res = await _client
          .get(url, headers: headers)
          .timeout(const Duration(seconds: 12));
      final data = _decodeResponse(res, fallbackError: 'Failed to load WFH status');
      return WfhEmployeeOverview.fromJson(
        Map<String, dynamic>.from(data as Map),
      );
    } on TimeoutException {
      throw Exception('Timed out while checking WFH status.');
    } on SocketException {
      throw Exception('Server unreachable. Please check connection.');
    }
  }

  /// Employee: get WFH settings, active status, and request history
  Future<WfhEmployeeOverview> getMyRequests() async {
    final headers = await _getHeaders();
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/wfh/my-requests');
    try {
      final res = await _client
          .get(url, headers: headers)
          .timeout(const Duration(seconds: 12));
      final data = _decodeResponse(res, fallbackError: 'Failed to load WFH requests');
      return WfhEmployeeOverview.fromJson(
        Map<String, dynamic>.from(data as Map),
      );
    } on TimeoutException {
      throw Exception('Timed out while loading WFH requests.');
    } on SocketException {
      throw Exception('Server unreachable. Please check connection.');
    }
  }

  /// Employee: submit a new WFH request (startDate/endDate as YYYY-MM-DD)
  Future<WfhRequestModel> submitRequest({
    required String startDate,
    required String endDate,
    required String reason,
  }) async {
    SharedHttpClient.ensureOnlineForMutation(hasCustomClient: _hasCustomClient);
    final headers = await _getHeaders();
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/wfh/request');
    try {
      final res = await _client
          .post(
            url,
            headers: headers,
            body: jsonEncode({
              'startDate': startDate,
              'endDate': endDate,
              'reason': reason,
            }),
          )
          .timeout(const Duration(seconds: 15));
      final data = _decodeResponse(res, fallbackError: 'Failed to submit WFH request');
      final reqJson = (data is Map && data['request'] is Map)
          ? Map<String, dynamic>.from(data['request'] as Map)
          : Map<String, dynamic>.from(data as Map);
      return WfhRequestModel.fromJson(reqJson);
    } on TimeoutException {
      throw Exception('Timed out while submitting WFH request.');
    } on SocketException {
      throw Exception('Server unreachable. Please check connection.');
    }
  }

  /// Employee: request an extension for an approved WFH request
  Future<WfhRequestModel> submitExtension({
    required String requestId,
    required String requestedEndDate,
    required String reason,
  }) async {
    SharedHttpClient.ensureOnlineForMutation(hasCustomClient: _hasCustomClient);
    final headers = await _getHeaders();
    final url = Uri.parse(
      '${AppConfig.activeBaseUrl}/api/wfh/$requestId/extension',
    );
    try {
      final res = await _client
          .post(
            url,
            headers: headers,
            body: jsonEncode({
              'requestedEndDate': requestedEndDate,
              'reason': reason,
            }),
          )
          .timeout(const Duration(seconds: 15));
      final data = _decodeResponse(res, fallbackError: 'Failed to submit extension');
      final reqJson = (data is Map && data['request'] is Map)
          ? Map<String, dynamic>.from(data['request'] as Map)
          : Map<String, dynamic>.from(data as Map);
      return WfhRequestModel.fromJson(reqJson);
    } on TimeoutException {
      throw Exception('Timed out while submitting extension.');
    } on SocketException {
      throw Exception('Server unreachable. Please check connection.');
    }
  }

  /// Company: get WFH dashboard requests & summary
  Future<WfhCompanyOverview> getCompanyRequests({
    String? filter,
    String? search,
  }) async {
    final headers = await _getHeaders();
    final params = <String, String>{};
    if (filter != null && filter.isNotEmpty && filter != 'all') {
      params['filter'] = filter;
    }
    if (search != null && search.trim().isNotEmpty) {
      params['search'] = search.trim();
    }
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/wfh/company/requests')
        .replace(queryParameters: params.isEmpty ? null : params);
    try {
      final res = await _client
          .get(url, headers: headers)
          .timeout(const Duration(seconds: 12));
      final data = _decodeResponse(res, fallbackError: 'Failed to load company WFH requests');
      return WfhCompanyOverview.fromJson(
        Map<String, dynamic>.from(data as Map),
      );
    } on TimeoutException {
      throw Exception('Timed out while loading WFH dashboard.');
    } on SocketException {
      throw Exception('Server unreachable. Please check connection.');
    }
  }

  /// Company: toggle WFH feature enabled/disabled
  Future<bool> updateSettings({required bool enabled}) async {
    SharedHttpClient.ensureOnlineForMutation(hasCustomClient: _hasCustomClient);
    final headers = await _getHeaders();
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/wfh/settings');
    try {
      final res = await _client
          .put(
            url,
            headers: headers,
            body: jsonEncode({'enabled': enabled}),
          )
          .timeout(const Duration(seconds: 12));
      final data = _decodeResponse(res, fallbackError: 'Failed to update WFH settings');
      return (data is Map && data['enabled'] != null)
          ? data['enabled'] == true
          : enabled;
    } on TimeoutException {
      throw Exception('Timed out while updating WFH settings.');
    } on SocketException {
      throw Exception('Server unreachable. Please check connection.');
    }
  }

  /// Company: approve a pending WFH request
  Future<WfhRequestModel> approveRequest(String requestId) async {
    SharedHttpClient.ensureOnlineForMutation(hasCustomClient: _hasCustomClient);
    final headers = await _getHeaders();
    final url = Uri.parse(
      '${AppConfig.activeBaseUrl}/api/wfh/$requestId/approve',
    );
    try {
      final res = await _client
          .put(url, headers: headers, body: jsonEncode({}))
          .timeout(const Duration(seconds: 12));
      final data = _decodeResponse(res, fallbackError: 'Failed to approve WFH request');
      final reqJson = (data is Map && data['request'] is Map)
          ? Map<String, dynamic>.from(data['request'] as Map)
          : Map<String, dynamic>.from(data as Map);
      return WfhRequestModel.fromJson(reqJson);
    } on TimeoutException {
      throw Exception('Timed out while approving WFH request.');
    } on SocketException {
      throw Exception('Server unreachable. Please check connection.');
    }
  }

  /// Company: reject a pending WFH request
  Future<WfhRequestModel> rejectRequest(
    String requestId, {
    String? rejectionReason,
  }) async {
    SharedHttpClient.ensureOnlineForMutation(hasCustomClient: _hasCustomClient);
    final headers = await _getHeaders();
    final url = Uri.parse(
      '${AppConfig.activeBaseUrl}/api/wfh/$requestId/reject',
    );
    try {
      final res = await _client
          .put(
            url,
            headers: headers,
            body: jsonEncode({
              if (rejectionReason != null && rejectionReason.trim().isNotEmpty)
                'rejectionReason': rejectionReason.trim(),
            }),
          )
          .timeout(const Duration(seconds: 12));
      final data = _decodeResponse(res, fallbackError: 'Failed to reject WFH request');
      final reqJson = (data is Map && data['request'] is Map)
          ? Map<String, dynamic>.from(data['request'] as Map)
          : Map<String, dynamic>.from(data as Map);
      return WfhRequestModel.fromJson(reqJson);
    } on TimeoutException {
      throw Exception('Timed out while rejecting WFH request.');
    } on SocketException {
      throw Exception('Server unreachable. Please check connection.');
    }
  }

  /// Company: approve a pending WFH extension request
  Future<WfhRequestModel> approveExtension(String requestId) async {
    SharedHttpClient.ensureOnlineForMutation(hasCustomClient: _hasCustomClient);
    final headers = await _getHeaders();
    final url = Uri.parse(
      '${AppConfig.activeBaseUrl}/api/wfh/$requestId/extension/approve',
    );
    try {
      final res = await _client
          .put(url, headers: headers, body: jsonEncode({}))
          .timeout(const Duration(seconds: 12));
      final data = _decodeResponse(res, fallbackError: 'Failed to approve extension');
      final reqJson = (data is Map && data['request'] is Map)
          ? Map<String, dynamic>.from(data['request'] as Map)
          : Map<String, dynamic>.from(data as Map);
      return WfhRequestModel.fromJson(reqJson);
    } on TimeoutException {
      throw Exception('Timed out while approving extension.');
    } on SocketException {
      throw Exception('Server unreachable. Please check connection.');
    }
  }

  /// Company: reject a pending WFH extension request
  Future<WfhRequestModel> rejectExtension(
    String requestId, {
    String? rejectionReason,
  }) async {
    SharedHttpClient.ensureOnlineForMutation(hasCustomClient: _hasCustomClient);
    final headers = await _getHeaders();
    final url = Uri.parse(
      '${AppConfig.activeBaseUrl}/api/wfh/$requestId/extension/reject',
    );
    try {
      final res = await _client
          .put(
            url,
            headers: headers,
            body: jsonEncode({
              if (rejectionReason != null && rejectionReason.trim().isNotEmpty)
                'rejectionReason': rejectionReason.trim(),
            }),
          )
          .timeout(const Duration(seconds: 12));
      final data = _decodeResponse(res, fallbackError: 'Failed to reject extension');
      final reqJson = (data is Map && data['request'] is Map)
          ? Map<String, dynamic>.from(data['request'] as Map)
          : Map<String, dynamic>.from(data as Map);
      return WfhRequestModel.fromJson(reqJson);
    } on TimeoutException {
      throw Exception('Timed out while rejecting extension.');
    } on SocketException {
      throw Exception('Server unreachable. Please check connection.');
    }
  }

  /// Company: directly assign WFH to an employee (bypasses 7-day rule)
  Future<WfhRequestModel> assignWfhByOwner({
    required String employeeId,
    required String startDate,
    required String endDate,
    bool immediate = false,
    String? reason,
  }) async {
    SharedHttpClient.ensureOnlineForMutation(hasCustomClient: _hasCustomClient);
    final headers = await _getHeaders();
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/wfh/company/assign');
    try {
      final res = await _client
          .post(
            url,
            headers: headers,
            body: jsonEncode({
              'employeeId': employeeId,
              'startDate': startDate,
              'endDate': endDate,
              'immediate': immediate,
              if (reason != null && reason.trim().isNotEmpty)
                'reason': reason.trim(),
            }),
          )
          .timeout(const Duration(seconds: 12));
      final data = _decodeResponse(res, fallbackError: 'Failed to assign WFH');
      return WfhRequestModel.fromJson(Map<String, dynamic>.from(data as Map));
    } on TimeoutException {
      throw Exception('Timed out while assigning WFH.');
    } on SocketException {
      throw Exception('Server unreachable. Please check connection.');
    }
  }

  /// Company: directly extend an approved WFH record
  Future<WfhRequestModel> extendWfhByOwner(
    String requestId, {
    required String endDate,
    String? reason,
  }) async {
    SharedHttpClient.ensureOnlineForMutation(hasCustomClient: _hasCustomClient);
    final headers = await _getHeaders();
    final url = Uri.parse(
      '${AppConfig.activeBaseUrl}/api/wfh/$requestId/company/extend',
    );
    try {
      final res = await _client
          .put(
            url,
            headers: headers,
            body: jsonEncode({
              'endDate': endDate,
              if (reason != null && reason.trim().isNotEmpty)
                'reason': reason.trim(),
            }),
          )
          .timeout(const Duration(seconds: 12));
      final data = _decodeResponse(res, fallbackError: 'Failed to extend WFH');
      return WfhRequestModel.fromJson(Map<String, dynamic>.from(data as Map));
    } on TimeoutException {
      throw Exception('Timed out while extending WFH.');
    } on SocketException {
      throw Exception('Server unreachable. Please check connection.');
    }
  }
}
