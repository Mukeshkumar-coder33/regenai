class WfhExtensionModel {
  final String extensionId;
  final String requestedEndDate;
  final String reason;
  final String status; // pending | approved | rejected
  final String? requestedAt;
  final String? reviewedByName;
  final String? reviewedAt;
  final String? rejectionReason;

  const WfhExtensionModel({
    required this.extensionId,
    required this.requestedEndDate,
    required this.reason,
    required this.status,
    this.requestedAt,
    this.reviewedByName,
    this.reviewedAt,
    this.rejectionReason,
  });

  factory WfhExtensionModel.fromJson(Map<String, dynamic> json) {
    return WfhExtensionModel(
      extensionId: (json['extensionId'] ?? json['_id'] ?? '').toString(),
      requestedEndDate: (json['requestedEndDate'] ?? '').toString(),
      reason: (json['reason'] ?? '').toString(),
      status: (json['status'] ?? 'pending').toString().toLowerCase(),
      requestedAt: json['requestedAt']?.toString(),
      reviewedByName: json['reviewedByName']?.toString(),
      reviewedAt: json['reviewedAt']?.toString(),
      rejectionReason: json['rejectionReason']?.toString(),
    );
  }
}

class WfhRequestModel {
  final String requestId;
  final String companyId;
  final String employeeId;
  final String staffId;
  final String employeeName;
  final String department;
  final String designation;
  final String avatar;
  final String startDate;
  final String endDate;
  final String reason;
  final String status; // pending | approved | rejected
  final String displayStatus; // pending | approved | rejected | active | expired | extension_pending
  final int remainingDays;
  final String? approvedByName;
  final String? approvedAt;
  final String? rejectedByName;
  final String? rejectedAt;
  final String? rejectionReason;
  final List<WfhExtensionModel> extensionRequests;
  final String? createdAt;
  final String? updatedAt;

  const WfhRequestModel({
    required this.requestId,
    required this.companyId,
    required this.employeeId,
    required this.staffId,
    required this.employeeName,
    required this.department,
    required this.designation,
    required this.avatar,
    required this.startDate,
    required this.endDate,
    required this.reason,
    required this.status,
    required this.displayStatus,
    required this.remainingDays,
    this.approvedByName,
    this.approvedAt,
    this.rejectedByName,
    this.rejectedAt,
    this.rejectionReason,
    this.extensionRequests = const [],
    this.createdAt,
    this.updatedAt,
  });

  bool get hasPendingExtension =>
      extensionRequests.any((e) => e.status == 'pending');

  WfhExtensionModel? get pendingExtension {
    for (final ext in extensionRequests) {
      if (ext.status == 'pending') return ext;
    }
    return null;
  }

  factory WfhRequestModel.fromJson(Map<String, dynamic> json) {
    final rawExts = json['extensionRequests'];
    final exts = <WfhExtensionModel>[];
    if (rawExts is List) {
      for (final item in rawExts) {
        if (item is Map<String, dynamic>) {
          exts.add(WfhExtensionModel.fromJson(item));
        } else if (item is Map) {
          exts.add(WfhExtensionModel.fromJson(Map<String, dynamic>.from(item)));
        }
      }
    }

    return WfhRequestModel(
      requestId: (json['requestId'] ?? json['_id'] ?? '').toString(),
      companyId: (json['companyId'] ?? '').toString(),
      employeeId: (json['employeeId'] ?? '').toString(),
      staffId: (json['staffId'] ?? '').toString(),
      employeeName: (json['employeeName'] ?? 'Employee').toString(),
      department: (json['department'] ?? '').toString(),
      designation: (json['designation'] ?? '').toString(),
      avatar: (json['avatar'] ?? '').toString(),
      startDate: (json['startDate'] ?? '').toString(),
      endDate: (json['endDate'] ?? '').toString(),
      reason: (json['reason'] ?? '').toString(),
      status: (json['status'] ?? 'pending').toString().toLowerCase(),
      displayStatus: (json['displayStatus'] ?? json['status'] ?? 'pending')
          .toString()
          .toLowerCase(),
      remainingDays: int.tryParse((json['remainingDays'] ?? 0).toString()) ?? 0,
      approvedByName: json['approvedByName']?.toString(),
      approvedAt: json['approvedAt']?.toString(),
      rejectedByName: json['rejectedByName']?.toString(),
      rejectedAt: json['rejectedAt']?.toString(),
      rejectionReason: json['rejectionReason']?.toString(),
      extensionRequests: exts,
      createdAt: json['createdAt']?.toString(),
      updatedAt: json['updatedAt']?.toString(),
    );
  }
}

class WfhSummaryModel {
  final int pending;
  final int active;
  final int upcoming;
  final int extensions;
  final int rejected;
  final int completed;

  const WfhSummaryModel({
    this.pending = 0,
    this.active = 0,
    this.upcoming = 0,
    this.extensions = 0,
    this.rejected = 0,
    this.completed = 0,
  });

  factory WfhSummaryModel.fromJson(Map<String, dynamic>? json) {
    if (json == null) return const WfhSummaryModel();
    return WfhSummaryModel(
      pending: int.tryParse((json['pending'] ?? 0).toString()) ?? 0,
      active: int.tryParse((json['active'] ?? 0).toString()) ?? 0,
      upcoming: int.tryParse((json['upcoming'] ?? 0).toString()) ?? 0,
      extensions: int.tryParse((json['extensions'] ?? 0).toString()) ?? 0,
      rejected: int.tryParse((json['rejected'] ?? 0).toString()) ?? 0,
      completed: int.tryParse((json['completed'] ?? 0).toString()) ?? 0,
    );
  }
}

class WfhEmployeeOverview {
  final bool enabled;
  final String timezone;
  final String serverToday;
  final String minStartDate;
  final int advanceDaysRequired;
  final WfhRequestModel? activeWfh;
  final List<WfhRequestModel> requests;

  const WfhEmployeeOverview({
    required this.enabled,
    required this.timezone,
    required this.serverToday,
    required this.minStartDate,
    required this.advanceDaysRequired,
    this.activeWfh,
    this.requests = const [],
  });

  factory WfhEmployeeOverview.fromJson(Map<String, dynamic> json) {
    final rawReqs = json['requests'];
    final list = <WfhRequestModel>[];
    if (rawReqs is List) {
      for (final item in rawReqs) {
        if (item is Map<String, dynamic>) {
          list.add(WfhRequestModel.fromJson(item));
        } else if (item is Map) {
          list.add(WfhRequestModel.fromJson(Map<String, dynamic>.from(item)));
        }
      }
    }

    WfhRequestModel? active;
    if (json['activeWfh'] is Map) {
      active = WfhRequestModel.fromJson(
        Map<String, dynamic>.from(json['activeWfh'] as Map),
      );
    }

    return WfhEmployeeOverview(
      enabled: json['enabled'] != false,
      timezone: (json['timezone'] ?? 'Asia/Kolkata').toString(),
      serverToday: (json['serverToday'] ?? '').toString(),
      minStartDate: (json['minStartDate'] ?? '').toString(),
      advanceDaysRequired:
          int.tryParse((json['advanceDaysRequired'] ?? 7).toString()) ?? 7,
      activeWfh: active,
      requests: list,
    );
  }
}

class WfhCompanyOverview {
  final bool enabled;
  final String timezone;
  final String serverToday;
  final WfhSummaryModel summary;
  final List<WfhRequestModel> requests;

  const WfhCompanyOverview({
    required this.enabled,
    required this.timezone,
    required this.serverToday,
    required this.summary,
    this.requests = const [],
  });

  factory WfhCompanyOverview.fromJson(Map<String, dynamic> json) {
    final rawReqs = json['requests'];
    final list = <WfhRequestModel>[];
    if (rawReqs is List) {
      for (final item in rawReqs) {
        if (item is Map<String, dynamic>) {
          list.add(WfhRequestModel.fromJson(item));
        } else if (item is Map) {
          list.add(WfhRequestModel.fromJson(Map<String, dynamic>.from(item)));
        }
      }
    }

    return WfhCompanyOverview(
      enabled: json['enabled'] != false,
      timezone: (json['timezone'] ?? 'Asia/Kolkata').toString(),
      serverToday: (json['serverToday'] ?? '').toString(),
      summary: json['summary'] is Map
          ? WfhSummaryModel.fromJson(
              Map<String, dynamic>.from(json['summary'] as Map),
            )
          : const WfhSummaryModel(),
      requests: list,
    );
  }
}
