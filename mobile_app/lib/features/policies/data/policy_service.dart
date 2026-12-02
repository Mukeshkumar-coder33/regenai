import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import 'package:path_provider/path_provider.dart';
import 'package:permission_handler/permission_handler.dart';

import '../../../app/app_config.dart';
import '../../../core/storage/session_storage.dart';
import '../../company/data/company_model.dart';

class PolicyVersionEntry {
  final int version;
  final String policyCategory;
  final String policyTitle;
  final String policyContent;
  final String status;
  final String? publishedAt;
  final String? updatedAt;
  final String updatedByName;
  final String note;

  const PolicyVersionEntry({
    required this.version,
    required this.policyCategory,
    required this.policyTitle,
    required this.policyContent,
    required this.status,
    this.publishedAt,
    this.updatedAt,
    this.updatedByName = '',
    this.note = '',
  });

  factory PolicyVersionEntry.fromJson(Map<String, dynamic> json) {
    return PolicyVersionEntry(
      version: (json['version'] is num) ? (json['version'] as num).toInt() : 1,
      policyCategory: json['policyCategory']?.toString() ?? 'general',
      policyTitle: json['policyTitle']?.toString() ?? '',
      policyContent: json['policyContent']?.toString() ?? '',
      status: json['status']?.toString() ?? 'published',
      publishedAt: json['publishedAt']?.toString(),
      updatedAt: json['updatedAt']?.toString(),
      updatedByName: json['updatedByName']?.toString() ?? '',
      note: json['note']?.toString() ?? '',
    );
  }
}

class CompanyPolicyBundle {
  final String companyName;
  final String workPolicyText;
  final String leavePolicyText;
  final String payrollPolicyText;
  final String? workUpdatedAt;
  final String? leaveUpdatedAt;
  final String? payrollUpdatedAt;
  final List<CompanyPolicyRecord> policies;

  const CompanyPolicyBundle({
    required this.companyName,
    required this.workPolicyText,
    required this.leavePolicyText,
    required this.payrollPolicyText,
    this.workUpdatedAt,
    this.leaveUpdatedAt,
    this.payrollUpdatedAt,
    this.policies = const [],
  });
}

class CompanyPolicyRecord {
  final String policyId;
  final String companyId;
  final String policyCategory; // 'leave', 'work', 'payroll', 'general'
  final String policyTitle;
  final String policyContent;
  final String status; // 'draft', 'published', 'archived'
  final int version;
  final String createdByName;
  final String updatedByName;
  final String publishedByName;
  final String? publishedAt;
  final String? createdAt;
  final String? updatedAt;
  final List<PolicyVersionEntry> versionHistory;

  const CompanyPolicyRecord({
    required this.policyId,
    required this.companyId,
    required this.policyCategory,
    required this.policyTitle,
    required this.policyContent,
    required this.status,
    required this.version,
    this.createdByName = '',
    this.updatedByName = '',
    this.publishedByName = '',
    this.publishedAt,
    this.createdAt,
    this.updatedAt,
    this.versionHistory = const [],
  });

  factory CompanyPolicyRecord.fromJson(Map<String, dynamic> json) {
    final histRaw = json['versionHistory'];
    final history = histRaw is List
        ? histRaw
              .whereType<Map<String, dynamic>>()
              .map(PolicyVersionEntry.fromJson)
              .toList()
        : const <PolicyVersionEntry>[];

    return CompanyPolicyRecord(
      policyId: json['policyId']?.toString() ?? json['_id']?.toString() ?? '',
      companyId: json['companyId']?.toString() ?? '',
      policyCategory: json['policyCategory']?.toString() ?? 'general',
      policyTitle: json['policyTitle']?.toString() ?? '',
      policyContent: json['policyContent']?.toString() ?? '',
      status: json['status']?.toString() ?? 'draft',
      version: (json['version'] is num) ? (json['version'] as num).toInt() : 1,
      createdByName: json['createdByName']?.toString() ?? '',
      updatedByName: json['updatedByName']?.toString() ?? '',
      publishedByName: json['publishedByName']?.toString() ?? '',
      publishedAt: json['publishedAt']?.toString(),
      createdAt: json['createdAt']?.toString(),
      updatedAt: json['updatedAt']?.toString(),
      versionHistory: history,
    );
  }

  String get categoryLabel {
    switch (policyCategory) {
      case 'leave':
        return 'Leave Policy';
      case 'work':
        return 'Work Policy';
      case 'payroll':
        return 'Payroll Policy';
      default:
        return 'General Policy';
    }
  }
}

class PolicyReviewModel {
  final String id;
  final String companyId;
  final String policyId;
  final String policyTitle;
  final String policyContent;
  final String userId;
  final String userName;
  final String userEmail;
  final String department;
  final String status; // 'pending', 'accepted', 'declined', 'allowed'
  final String? declineReason;
  final String? declinedAt;
  final String? allowedAt;
  final String? allowedBy;
  final String? ownerNotes;

  const PolicyReviewModel({
    required this.id,
    required this.companyId,
    required this.policyId,
    required this.policyTitle,
    required this.policyContent,
    required this.userId,
    required this.userName,
    required this.userEmail,
    required this.department,
    required this.status,
    this.declineReason,
    this.declinedAt,
    this.allowedAt,
    this.allowedBy,
    this.ownerNotes,
  });

  bool get isDeclined => status.toLowerCase() == 'declined';
  bool get isAllowed => status.toLowerCase() == 'allowed';
  bool get isAccepted => status.toLowerCase() == 'accepted';
  bool get isPending => status.toLowerCase() == 'pending';

  factory PolicyReviewModel.fromJson(Map<String, dynamic> json) {
    return PolicyReviewModel(
      id: (json['_id'] ?? json['id'] ?? '').toString(),
      companyId: (json['companyId'] ?? '').toString(),
      policyId: (json['policyId'] ?? '').toString(),
      policyTitle: (json['policyTitle'] ?? 'Company Policy').toString(),
      policyContent: (json['policyContent'] ?? '').toString(),
      userId: (json['userId'] ?? '').toString(),
      userName: (json['userName'] ?? 'Employee').toString(),
      userEmail: (json['userEmail'] ?? '').toString(),
      department: (json['department'] ?? 'General').toString(),
      status: (json['status'] ?? 'pending').toString(),
      declineReason: json['declineReason']?.toString(),
      declinedAt: json['declinedAt']?.toString(),
      allowedAt: json['allowedAt']?.toString(),
      allowedBy: json['allowedBy']?.toString(),
      ownerNotes: json['ownerNotes']?.toString(),
    );
  }
}

class EmployeePolicyStatus {
  final bool hasBlockedPolicy;
  final List<Map<String, dynamic>> blockedPolicies;
  final List<Map<String, dynamic>> pendingPolicies;

  const EmployeePolicyStatus({
    required this.hasBlockedPolicy,
    required this.blockedPolicies,
    required this.pendingPolicies,
  });

  factory EmployeePolicyStatus.fromJson(Map<String, dynamic> json) {
    final blocked = (json['blockedPolicies'] as List? ?? [])
        .whereType<Map<String, dynamic>>()
        .toList();
    final pending = (json['pendingPolicies'] as List? ?? [])
        .whereType<Map<String, dynamic>>()
        .toList();
    return EmployeePolicyStatus(
      hasBlockedPolicy: json['hasBlockedPolicy'] == true || blocked.isNotEmpty,
      blockedPolicies: blocked,
      pendingPolicies: pending,
    );
  }
}

class PolicyService {
  final http.Client _client;

  PolicyService({http.Client? client}) : _client = client ?? http.Client();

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

  /// 1. Employee: Check Policy Status (returns whether blocked or has pending policies)
  Future<EmployeePolicyStatus> getEmployeePolicyStatus() async {
    final headers = await _getHeaders();
    final url = Uri.parse(
      '${AppConfig.activeBaseUrl}/api/policies/employee-status',
    );

    try {
      final res = await _client
          .get(url, headers: headers)
          .timeout(const Duration(seconds: 10));
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body) as Map<String, dynamic>;
        return EmployeePolicyStatus.fromJson(data);
      }
      return const EmployeePolicyStatus(
        hasBlockedPolicy: false,
        blockedPolicies: [],
        pendingPolicies: [],
      );
    } catch (_) {
      return const EmployeePolicyStatus(
        hasBlockedPolicy: false,
        blockedPolicies: [],
        pendingPolicies: [],
      );
    }
  }

  /// 2. Employee: Accept a Policy
  Future<bool> acceptPolicy(String policyId) async {
    final headers = await _getHeaders();
    final url = Uri.parse(
      '${AppConfig.activeBaseUrl}/api/policies/$policyId/accept',
    );

    try {
      final res = await _client
          .post(url, headers: headers)
          .timeout(const Duration(seconds: 10));
      return res.statusCode == 200 || res.statusCode == 201;
    } catch (_) {
      return false;
    }
  }

  /// 3. Employee: Decline a Policy with Reason
  Future<bool> declinePolicy(String policyId, String reason) async {
    final headers = await _getHeaders();
    final url = Uri.parse(
      '${AppConfig.activeBaseUrl}/api/policies/$policyId/decline',
    );

    try {
      final res = await _client
          .post(url, headers: headers, body: jsonEncode({'reason': reason}))
          .timeout(const Duration(seconds: 10));
      return res.statusCode == 200 || res.statusCode == 201;
    } catch (_) {
      return false;
    }
  }

  /// 4. Company Owner: Fetch all Employee Policy Reviews / Declined Responses
  Future<List<PolicyReviewModel>> getCompanyPolicyReviews() async {
    final headers = await _getHeaders();
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/policies/reviews');

    try {
      final res = await _client
          .get(url, headers: headers)
          .timeout(const Duration(seconds: 10));
      if (res.statusCode == 200) {
        final list = jsonDecode(res.body) as List<dynamic>;
        return list
            .map(
              (json) =>
                  PolicyReviewModel.fromJson(json as Map<String, dynamic>),
            )
            .toList();
      }
      return [];
    } catch (_) {
      return [];
    }
  }

  /// 5. Company Owner: Allow Employee to Work Forward after review
  Future<bool> allowEmployeeWorkForward(String ackId, {String? notes}) async {
    final headers = await _getHeaders();
    final url = Uri.parse(
      '${AppConfig.activeBaseUrl}/api/policies/acknowledgments/$ackId/allow',
    );

    try {
      final res = await _client
          .post(
            url,
            headers: headers,
            body: jsonEncode({'notes': notes ?? 'Allowed by company owner'}),
          )
          .timeout(const Duration(seconds: 10));
      return res.statusCode == 200 || res.statusCode == 201;
    } catch (_) {
      return false;
    }
  }

  /// 6. Company Owner: Add or Update Company Policy
  Future<CompanyModel?> addCompanyPolicy({
    required String companyId,
    required String title,
    required String content,
    String? effectiveDate,
    required List<CompanyPolicyItem> existingPolicies,
  }) async {
    final headers = await _getHeaders();
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/company/$companyId');

    final updatedPolicies = List<Map<String, dynamic>>.from(
      existingPolicies.map((p) => p.toJson()),
    );
    updatedPolicies.add({
      'title': title,
      'content': content,
      'effectiveDate':
          effectiveDate ?? DateTime.now().toIso8601String().substring(0, 10),
    });

    try {
      final res = await _client
          .put(
            url,
            headers: headers,
            body: jsonEncode({'companyPolicies': updatedPolicies}),
          )
          .timeout(const Duration(seconds: 12));

      if (res.statusCode == 200) {
        final data = jsonDecode(res.body) as Map<String, dynamic>;
        return CompanyModel.fromJson(data);
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  /// 7. Company Owner: Update All Company Profile Details
  Future<CompanyModel?> updateCompanyDetails({
    required String companyId,
    required Map<String, dynamic> updates,
  }) async {
    final headers = await _getHeaders();
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/company/$companyId');

    try {
      final res = await _client
          .put(url, headers: headers, body: jsonEncode(updates))
          .timeout(const Duration(seconds: 12));

      if (res.statusCode == 200) {
        final data = jsonDecode(res.body) as Map<String, dynamic>;
        return CompanyModel.fromJson(data);
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  static const MethodChannel _mediaChannel = MethodChannel(
    'com.mukeshkumar_coder33.regen_mobile/media_download',
  );

  Map<String, dynamic>? _tryDecodeMap(String raw) {
    if (raw.trim().isEmpty) return null;
    try {
      final decoded = jsonDecode(raw);
      return decoded is Map<String, dynamic> ? decoded : null;
    } catch (_) {
      return null;
    }
  }

  /// Company Owner: Fetch all policies + live Work/Leave/Payroll text for own company
  Future<CompanyPolicyBundle> getCompanyPolicies() async {
    final headers = await _getHeaders();
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/policies');
    final res = await _client
        .get(url, headers: headers)
        .timeout(const Duration(seconds: 15));
    final body = _tryDecodeMap(res.body);
    if (res.statusCode == 200 && body != null) {
      return _bundleFromJson(body);
    }
    if (res.statusCode == 404) {
      return _fallbackPoliciesFromCompany();
    }
    throw Exception(
      body?['message'] ?? 'Failed to load company policies (${res.statusCode})',
    );
  }

  /// Employee: Fetch only PUBLISHED policies + live Work/Leave/Payroll text for authenticated company
  Future<CompanyPolicyBundle> getPublishedPolicies() async {
    final headers = await _getHeaders();
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/policies/published');
    final res = await _client
        .get(url, headers: headers)
        .timeout(const Duration(seconds: 15));
    final body = _tryDecodeMap(res.body);
    if (res.statusCode == 200 && body != null) {
      return _bundleFromJson(body);
    }
    if (res.statusCode == 404) {
      return _fallbackPoliciesFromCompany();
    }
    throw Exception(
      body?['message'] ??
          'Failed to load published policies (${res.statusCode})',
    );
  }

  CompanyPolicyBundle _bundleFromJson(Map<String, dynamic> body) {
    final list = (body['policies'] as List? ?? [])
        .whereType<Map<String, dynamic>>()
        .map(CompanyPolicyRecord.fromJson)
        .toList();
    return CompanyPolicyBundle(
      companyName: body['companyName']?.toString() ?? 'Company',
      workPolicyText: body['workPolicyText']?.toString() ?? '',
      leavePolicyText: body['leavePolicyText']?.toString() ?? '',
      payrollPolicyText: body['payrollPolicyText']?.toString() ?? '',
      workUpdatedAt: body['workUpdatedAt']?.toString(),
      leaveUpdatedAt: body['leaveUpdatedAt']?.toString(),
      payrollUpdatedAt: body['payrollUpdatedAt']?.toString(),
      policies: list,
    );
  }

  Future<CompanyPolicyBundle> _fallbackPoliciesFromCompany() async {
    final user = await SessionStorage.getUserSession();
    final companyId = user?.companyId ?? '';
    final companyName = user?.company ?? 'Company';
    if (companyId.isEmpty) {
      return CompanyPolicyBundle(
        companyName: companyName,
        workPolicyText: '',
        leavePolicyText: '',
        payrollPolicyText: '',
      );
    }
    final headers = await _getHeaders();
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/company/$companyId');
    final res = await _client
        .get(url, headers: headers)
        .timeout(const Duration(seconds: 15));
    final body = _tryDecodeMap(res.body);
    final comp = (res.statusCode == 200 && body != null)
        ? CompanyModel.fromJson(body)
        : null;
    final list = (comp?.companyPolicies ?? []).map((p) {
      final lower = '${p.title} ${p.content}'.toLowerCase();
      final cat = lower.contains('leave')
          ? 'leave'
          : lower.contains('payroll') || lower.contains('salary')
          ? 'payroll'
          : lower.contains('work') ||
                lower.contains('shift') ||
                lower.contains('attendance')
          ? 'work'
          : 'general';
      return CompanyPolicyRecord(
        policyId: p.id,
        companyId: companyId,
        policyCategory: cat,
        policyTitle: p.title,
        policyContent: p.content,
        status: 'published',
        version: 1,
        publishedAt: p.createdAt,
        createdAt: p.createdAt,
        updatedAt: p.createdAt,
      );
    }).toList();

    String workText = '';
    String leaveText = '';
    String payrollText = '';
    try {
      final psRes = await _client
          .get(
            Uri.parse('${AppConfig.activeBaseUrl}/api/payroll/settings'),
            headers: headers,
          )
          .timeout(const Duration(seconds: 10));
      final psBody = _tryDecodeMap(psRes.body);
      final ps =
          psBody?['settings'] is Map ? psBody!['settings'] as Map : psBody;
      if (psRes.statusCode == 200 && ps != null) {
        workText =
            '• Shift Timing: ${ps['checkInTime'] ?? '09:30'} to ${ps['checkOutTime'] ?? '18:30'}\n'
            '• Working Hours per Day: ${ps['workingHoursPerDay'] ?? 8} hours\n'
            '• Working Days per Week: ${ps['workingDaysPerWeek'] ?? 5} days\n'
            '• Grace Period: ${ps['graceMinutes'] ?? 0} minutes\n'
            '• Official / Lunch Break: ${ps['breakTime'] ?? 60} minutes\n'
            '• Casual / Tea Break: ${ps['casualBreakTime'] ?? 15} minutes';
        payrollText =
            '• Approved Unpaid Leave Deduction: ${ps['approvedLeaveDeductionEnabled'] != false ? '${ps['approvedLeaveDeductionPct'] ?? 100}%' : 'Disabled'}\n'
            '• Late Coming Deduction: ${ps['lateDeductionEnabled'] != false ? '${ps['lateDeductionRate'] ?? 100}%' : 'Disabled'}\n'
            '• Overtime Pay: ${ps['overtimeEnabled'] != false ? '${ps['hourlyOvertimePct'] ?? 75}% hourly rate' : 'Disabled'}';
      }
    } catch (_) {}
    try {
      final lpRes = await _client
          .get(
            Uri.parse('${AppConfig.activeBaseUrl}/api/leaves/policy'),
            headers: headers,
          )
          .timeout(const Duration(seconds: 10));
      final lpBody = _tryDecodeMap(lpRes.body);
      final lp = lpBody?['policy'] is Map ? lpBody!['policy'] as Map : lpBody;
      if (lpRes.statusCode == 200 && lp != null) {
        final cl = lp['casualLeave'] as Map?;
        final sl = lp['sickLeave'] as Map?;
        final el = lp['earnedLeave'] as Map?;
        leaveText =
            '• Casual Leave: ${cl?['monthlyEntitlement'] ?? 1} day(s)/month\n'
            '• Sick Leave: ${sl?['monthlyEntitlement'] ?? 1} day(s)/month\n'
            '• Earned Leave: ${el?['monthlyEntitlement'] ?? 1} day(s)/month';
      }
    } catch (_) {}

    return CompanyPolicyBundle(
      companyName:
          (comp != null && comp.name.isNotEmpty) ? comp.name : companyName,
      workPolicyText: workText,
      leavePolicyText: leaveText,
      payrollPolicyText: payrollText,
      policies: list,
    );
  }

  /// Company Owner: Create a policy (draft or published)
  Future<CompanyPolicyRecord> createCompanyPolicy({
    required String category,
    required String title,
    required String content,
    required String status, // 'draft' | 'published'
  }) async {
    final headers = await _getHeaders();
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/policies');
    final res = await _client
        .post(
          url,
          headers: headers,
          body: jsonEncode({
            'policyCategory': category,
            'policyTitle': title.trim(),
            'policyContent': content.trim(),
            'status': status,
          }),
        )
        .timeout(const Duration(seconds: 15));
    final body = _tryDecodeMap(res.body);
    if (res.statusCode < 200 || res.statusCode >= 300 || body == null) {
      throw Exception(
        body?['message'] ?? 'Failed to create policy (${res.statusCode})',
      );
    }
    return CompanyPolicyRecord.fromJson(body['policy'] as Map<String, dynamic>);
  }

  /// Company Owner: Update policy content/category/title (preserves history)
  Future<CompanyPolicyRecord> updateCompanyPolicy({
    required String policyId,
    required String category,
    required String title,
    required String content,
    bool publish = false,
  }) async {
    final headers = await _getHeaders();
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/policies/$policyId');
    final res = await _client
        .put(
          url,
          headers: headers,
          body: jsonEncode({
            'policyCategory': category,
            'policyTitle': title.trim(),
            'policyContent': content.trim(),
            'publish': publish,
          }),
        )
        .timeout(const Duration(seconds: 15));
    final body = _tryDecodeMap(res.body);
    if (res.statusCode < 200 || res.statusCode >= 300 || body == null) {
      throw Exception(
        body?['message'] ?? 'Failed to update policy (${res.statusCode})',
      );
    }
    return CompanyPolicyRecord.fromJson(body['policy'] as Map<String, dynamic>);
  }

  /// Company Owner: Publish a policy & notify active employees
  Future<({CompanyPolicyRecord policy, int notifiedCount, String message})>
  publishCompanyPolicy(String policyId, {bool bumpVersion = false}) async {
    final headers = await _getHeaders();
    final url = Uri.parse(
      '${AppConfig.activeBaseUrl}/api/policies/$policyId/publish',
    );
    final res = await _client
        .post(
          url,
          headers: headers,
          body: jsonEncode({'bumpVersion': bumpVersion}),
        )
        .timeout(const Duration(seconds: 15));
    final body = _tryDecodeMap(res.body);
    if (res.statusCode < 200 || res.statusCode >= 300 || body == null) {
      throw Exception(
        body?['message'] ?? 'Failed to publish policy (${res.statusCode})',
      );
    }
    return (
      policy: CompanyPolicyRecord.fromJson(
        body['policy'] as Map<String, dynamic>,
      ),
      notifiedCount: (body['notifiedCount'] is num)
          ? (body['notifiedCount'] as num).toInt()
          : 0,
      message: body['message']?.toString() ?? 'Policy published',
    );
  }

  /// Company Owner: Fetch version history for a policy
  Future<List<PolicyVersionEntry>> getPolicyHistory(String policyId) async {
    final headers = await _getHeaders();
    final url = Uri.parse(
      '${AppConfig.activeBaseUrl}/api/policies/$policyId/history',
    );
    final res = await _client
        .get(url, headers: headers)
        .timeout(const Duration(seconds: 15));
    final body = _tryDecodeMap(res.body);
    if (res.statusCode != 200 || body == null) {
      throw Exception(
        body?['message'] ?? 'Failed to load policy history (${res.statusCode})',
      );
    }
    return (body['history'] as List? ?? [])
        .whereType<Map<String, dynamic>>()
        .map(PolicyVersionEntry.fromJson)
        .toList();
  }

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
        'title': 'Policy PDF Downloaded Successfully',
        'body': 'Successfully downloaded $fileName. Tap to open.',
      });
    } catch (_) {}
  }

  /// Download Complete Company Policy Handbook PDF
  Future<Map<String, dynamic>> downloadCompletePolicyPdf({
    required String companyName,
    bool employeePublishedOnly = false,
  }) async {
    final headers = await _getHeaders();
    final path = employeePublishedOnly
        ? '/api/policies/published/complete-pdf'
        : '/api/policies/complete-pdf';
    final url = Uri.parse('${AppConfig.activeBaseUrl}$path');

    final res = await _client
        .get(url, headers: headers)
        .timeout(const Duration(seconds: 25));
    if (res.statusCode != 200) {
      final b = _tryDecodeMap(res.body);
      throw Exception(
        b?['message'] ?? 'Failed to download policy PDF (${res.statusCode})',
      );
    }

    final safeCompany = companyName.replaceAll(RegExp(r'[^a-zA-Z0-9_-]+'), '_');
    final stamp = DateTime.now().millisecondsSinceEpoch;
    final fileName = 'ReGen_Company_Policy_${safeCompany}_$stamp.pdf';
    return _saveAndNotifyPdfBytes(res.bodyBytes, fileName);
  }

  /// Download Policy PDF to device (Company & Employee) with download notification
  Future<Map<String, dynamic>> downloadPolicyPdf({
    required String policyId,
    required String policyTitle,
    required int version,
    bool employeePublishedOnly = false,
  }) async {
    final headers = await _getHeaders();
    final path = employeePublishedOnly
        ? '/api/policies/published/$policyId/pdf'
        : '/api/policies/$policyId/pdf';
    final url = Uri.parse('${AppConfig.activeBaseUrl}$path');

    final res = await _client
        .get(url, headers: headers)
        .timeout(const Duration(seconds: 25));
    if (res.statusCode != 200) {
      final b = _tryDecodeMap(res.body);
      throw Exception(
        b?['message'] ?? 'Failed to download policy PDF (${res.statusCode})',
      );
    }

    final safeTitle = policyTitle.replaceAll(RegExp(r'[^a-zA-Z0-9_-]+'), '_');
    final stamp = DateTime.now().millisecondsSinceEpoch;
    final fileName = 'ReGen_Policy_${safeTitle}_v${version}_$stamp.pdf';
    return _saveAndNotifyPdfBytes(res.bodyBytes, fileName);
  }

  Future<Map<String, dynamic>> _saveAndNotifyPdfBytes(
    List<int> bytes,
    String fileName,
  ) async {
    if (!kIsWeb && Platform.isAndroid) {
      try {
        await [Permission.storage].request();
      } catch (_) {}

      final tempDir = await getTemporaryDirectory();
      final tempFile = File(
        '${tempDir.path}${Platform.pathSeparator}$fileName',
      );
      await tempFile.writeAsBytes(bytes, flush: true);

      try {
        final saved = await _mediaChannel.invokeMethod<Map<dynamic, dynamic>>(
          'saveMediaFile',
          {
            'tempPath': tempFile.path,
            'fileName': fileName,
            'mimeType': 'application/pdf',
            'kind': 'document',
          },
        );
        final savedUri = saved?['uri']?.toString();
        final resolvedPath =
            saved?['filePath']?.toString() ??
            '/storage/emulated/0/Download/$fileName';
        await _notifyPdfDownloaded(
          uri: savedUri,
          filePath: resolvedPath,
          fileName: fileName,
        );
        return {
          'file': tempFile,
          'uri': savedUri,
          'filePath': resolvedPath,
          'fileName': fileName,
        };
      } catch (_) {
        final pubDownload = Directory('/storage/emulated/0/Download');
        if (await pubDownload.exists()) {
          final outFile = File(
            '${pubDownload.path}${Platform.pathSeparator}$fileName',
          );
          await outFile.writeAsBytes(bytes, flush: true);
          await _notifyPdfDownloaded(
            uri: null,
            filePath: outFile.path,
            fileName: fileName,
          );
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
    final file = File('${dir.path}${Platform.pathSeparator}$fileName');
    await file.writeAsBytes(bytes, flush: true);
    return {
      'file': file,
      'uri': null,
      'filePath': file.path,
      'fileName': fileName,
    };
  }

  Future<bool> openSavedPolicyPdf({String? uri, String? filePath}) async {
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
}
