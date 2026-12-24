import 'dart:convert';
import 'package:http/http.dart' as http;
import '../../../app/app_config.dart';
import '../../../core/network/shared_http_client.dart';
import '../../../core/storage/session_storage.dart';
import '../../auth/data/auth_service.dart';
import 'subscription_model.dart';

class SubscriptionService {
  final http.Client _client;
  final bool _hasCustomClient;

  SubscriptionService({http.Client? client})
      : _client = client ?? SharedHttpClient.instance,
        _hasCustomClient = client != null;

  Future<Map<String, String>> _getHeaders({bool isSuperAdmin = false}) async {
    final token = await SessionStorage.getToken();
    return {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'x-portal-view': isSuperAdmin ? 'superadmin' : 'ems',
      if (token != null && token.isNotEmpty) 'Authorization': 'Bearer $token',
    };
  }

  Future<SubscriptionStateModel> getStatus() async {
    final headers = await _getHeaders();
    final uri = Uri.parse('${AppConfig.activeBaseUrl}/api/subscription/status');
    final res = await SharedHttpClient.deduplicatedGet(
      uri,
      headers: headers,
      timeout: const Duration(seconds: 15),
      client: _client,
    );
    final decoded = _decodeOrThrow(res, 'Failed to fetch subscription status');
    return SubscriptionStateModel.fromJson(decoded);
  }

  Future<SubscriptionStateModel> activateTrial() async {
    SharedHttpClient.ensureOnlineForMutation(hasCustomClient: _hasCustomClient);
    final headers = await _getHeaders();
    final uri = Uri.parse('${AppConfig.activeBaseUrl}/api/subscription/activate-trial');
    final res = await _client
        .post(uri, headers: headers, body: jsonEncode({}))
        .timeout(const Duration(seconds: 15));
    final decoded = _decodeOrThrow(res, 'Failed to activate free trial');
    return SubscriptionStateModel.fromJson(decoded);
  }

  Future<Map<String, dynamic>> createOrder(String planCode) async {
    SharedHttpClient.ensureOnlineForMutation(hasCustomClient: _hasCustomClient);
    final headers = await _getHeaders();
    final uri = Uri.parse('${AppConfig.activeBaseUrl}/api/subscription/create-order');
    final res = await _client
        .post(uri, headers: headers, body: jsonEncode({'planCode': planCode}))
        .timeout(const Duration(seconds: 20));
    final decoded = _decodeOrThrow(res, 'Failed to create payment order');
    return Map<String, dynamic>.from(decoded as Map);
  }

  Future<SubscriptionStateModel> verifyPayment({
    required String razorpayOrderId,
    required String razorpayPaymentId,
    required String razorpaySignature,
  }) async {
    SharedHttpClient.ensureOnlineForMutation(hasCustomClient: _hasCustomClient);
    final headers = await _getHeaders();
    final uri = Uri.parse('${AppConfig.activeBaseUrl}/api/subscription/verify-payment');
    final res = await _client
        .post(
          uri,
          headers: headers,
          body: jsonEncode({
            'razorpayOrderId': razorpayOrderId,
            'razorpayPaymentId': razorpayPaymentId,
            'razorpaySignature': razorpaySignature,
          }),
        )
        .timeout(const Duration(seconds: 20));
    final decoded = _decodeOrThrow(res, 'Failed to verify payment');
    return SubscriptionStateModel.fromJson(decoded);
  }

  Future<List<SubscriptionRecordModel>> getHistory() async {
    final headers = await _getHeaders();
    final uri = Uri.parse('${AppConfig.activeBaseUrl}/api/subscription/history');
    final res = await _client.get(uri, headers: headers).timeout(const Duration(seconds: 15));
    final decoded = _decodeOrThrow(res, 'Failed to load subscription history');
    final raw = decoded['records'] is List ? decoded['records'] as List : const [];
    return raw.map((e) => SubscriptionRecordModel.fromJson(e)).toList();
  }

  Future<List<SubscriptionTransactionModel>> getTransactions({
    int page = 1,
    int limit = 25,
  }) async {
    final headers = await _getHeaders();
    final uri = Uri.parse('${AppConfig.activeBaseUrl}/api/subscription/transactions')
        .replace(queryParameters: {'page': '$page', 'limit': '$limit'});
    final res = await _client.get(uri, headers: headers).timeout(const Duration(seconds: 15));
    final decoded = _decodeOrThrow(res, 'Failed to load transactions');
    final raw = decoded['transactions'] is List ? decoded['transactions'] as List : const [];
    return raw.map((e) => SubscriptionTransactionModel.fromJson(e)).toList();
  }

  // ---------------------------------------------------------------------------
  // Super Admin Endpoints
  // ---------------------------------------------------------------------------

  Future<Map<String, dynamic>> getSuperAdminDashboard() async {
    final headers = await _getHeaders(isSuperAdmin: true);
    final uri = Uri.parse('${AppConfig.activeBaseUrl}/api/superadmin/subscriptions/dashboard');
    final res = await _client.get(uri, headers: headers).timeout(const Duration(seconds: 15));
    final decoded = _decodeOrThrow(res, 'Failed to load Super Admin dashboard');
    return Map<String, dynamic>.from(decoded as Map);
  }

  Future<Map<String, dynamic>> getSuperAdminCompanies({
    int page = 1,
    int limit = 25,
    String search = '',
    String status = 'all',
  }) async {
    final headers = await _getHeaders(isSuperAdmin: true);
    final params = <String, String>{'page': '$page', 'limit': '$limit'};
    if (search.trim().isNotEmpty) params['search'] = search.trim();
    if (status != 'all') params['status'] = status;
    final uri = Uri.parse('${AppConfig.activeBaseUrl}/api/superadmin/subscriptions/companies')
        .replace(queryParameters: params);
    final res = await _client.get(uri, headers: headers).timeout(const Duration(seconds: 15));
    final decoded = _decodeOrThrow(res, 'Failed to load company subscriptions');
    return Map<String, dynamic>.from(decoded as Map);
  }

  Future<Map<String, dynamic>> getSuperAdminCompanyHistory(String companyId) async {
    final headers = await _getHeaders(isSuperAdmin: true);
    final uri = Uri.parse(
      '${AppConfig.activeBaseUrl}/api/superadmin/subscriptions/company/${Uri.encodeComponent(companyId)}',
    );
    final res = await _client.get(uri, headers: headers).timeout(const Duration(seconds: 15));
    final decoded = _decodeOrThrow(res, 'Failed to load company history');
    return Map<String, dynamic>.from(decoded as Map);
  }

  Future<Map<String, dynamic>> getSuperAdminTransactions({
    int page = 1,
    int limit = 25,
    String search = '',
    String planCode = 'all',
    String status = 'all',
  }) async {
    final headers = await _getHeaders(isSuperAdmin: true);
    final params = <String, String>{'page': '$page', 'limit': '$limit'};
    if (search.trim().isNotEmpty) params['search'] = search.trim();
    if (planCode != 'all') params['planCode'] = planCode;
    if (status != 'all') params['status'] = status;

    final uri = Uri.parse('${AppConfig.activeBaseUrl}/api/superadmin/subscriptions/transactions')
        .replace(queryParameters: params);
    final res = await _client.get(uri, headers: headers).timeout(const Duration(seconds: 15));
    final decoded = _decodeOrThrow(res, 'Failed to load transactions');
    final raw = decoded['transactions'] is List ? decoded['transactions'] as List : const [];
    return {
      'transactions': raw.map((e) => SubscriptionTransactionModel.fromJson(e)).toList(),
      'pagination': decoded['pagination'] ?? {},
    };
  }

  Future<List<Map<String, dynamic>>> getSuperAdminRevenueReport(String granularity) async {
    final headers = await _getHeaders(isSuperAdmin: true);
    final uri = Uri.parse('${AppConfig.activeBaseUrl}/api/superadmin/subscriptions/reports/revenue')
        .replace(queryParameters: {'granularity': granularity});
    final res = await _client.get(uri, headers: headers).timeout(const Duration(seconds: 15));
    final decoded = _decodeOrThrow(res, 'Failed to load revenue report');
    final raw = decoded['rows'] is List ? decoded['rows'] as List : const [];
    return raw.map((e) => Map<String, dynamic>.from(e as Map)).toList();
  }

  Future<Map<String, dynamic>> extendCompanySubscription({
    required String companyId,
    required String planCode,
    required int durationValue,
    required String durationUnit,
    String note = '',
    String? idempotencyKey,
  }) async {
    SharedHttpClient.ensureOnlineForMutation(hasCustomClient: _hasCustomClient);
    final headers = await _getHeaders(isSuperAdmin: true);
    final uri = Uri.parse(
      '${AppConfig.activeBaseUrl}/api/superadmin/subscriptions/companies/${Uri.encodeComponent(companyId)}/extend',
    );
    final res = await _client
        .post(
          uri,
          headers: headers,
          body: jsonEncode({
            'planCode': planCode,
            'durationValue': durationValue,
            'durationUnit': durationUnit,
            if (note.trim().isNotEmpty) 'note': note.trim(),
            if (idempotencyKey != null && idempotencyKey.isNotEmpty)
              'idempotencyKey': idempotencyKey,
          }),
        )
        .timeout(const Duration(seconds: 15));
    final decoded = _decodeOrThrow(res, 'Failed to extend subscription');
    return Map<String, dynamic>.from(decoded as Map);
  }

  dynamic _decodeOrThrow(http.Response res, String fallbackMessage) {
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
