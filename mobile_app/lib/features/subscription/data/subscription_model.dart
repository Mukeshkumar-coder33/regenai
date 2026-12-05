import '../../../core/utils/json_normalizer.dart';

class SubscriptionPlanItem {
  final String code;
  final String name;
  final String planType;
  final int baseFee;
  final int perEmployeeFee;
  final String durationLabel;
  final bool unlimitedEmployees;
  final bool isFree;
  final String description;

  const SubscriptionPlanItem({
    required this.code,
    required this.name,
    required this.planType,
    required this.baseFee,
    required this.perEmployeeFee,
    required this.durationLabel,
    required this.unlimitedEmployees,
    required this.isFree,
    required this.description,
  });

  factory SubscriptionPlanItem.fromJson(dynamic raw) {
    final json = normalizeJsonMap(raw);
    return SubscriptionPlanItem(
      code: (json['code'] ?? '').toString(),
      name: (json['name'] ?? '').toString(),
      planType: (json['planType'] ?? '').toString(),
      baseFee: _asInt(json['baseFee'], 0),
      perEmployeeFee: _asInt(json['perEmployeeFee'], 0),
      durationLabel: (json['durationLabel'] ?? '').toString(),
      unlimitedEmployees: json['unlimitedEmployees'] == true,
      isFree: json['isFree'] == true,
      description: (json['description'] ?? '').toString(),
    );
  }
}

class MonthlyQuoteModel {
  final int employeeCount;
  final int baseFee;
  final int perEmployeeFee;
  final int employeeCharge;
  final int totalAmount;
  final bool eligible;
  final String? ineligibleReason;

  const MonthlyQuoteModel({
    required this.employeeCount,
    required this.baseFee,
    required this.perEmployeeFee,
    required this.employeeCharge,
    required this.totalAmount,
    required this.eligible,
    this.ineligibleReason,
  });

  factory MonthlyQuoteModel.fromJson(dynamic raw) {
    final json = normalizeJsonMap(raw);
    return MonthlyQuoteModel(
      employeeCount: _asInt(json['employeeCount'], 0),
      baseFee: _asInt(json['baseFee'], 1000),
      perEmployeeFee: _asInt(json['perEmployeeFee'], 30),
      employeeCharge: _asInt(json['employeeCharge'], 0),
      totalAmount: _asInt(json['totalAmount'], 1000),
      eligible: json['eligible'] != false,
      ineligibleReason: json['ineligibleReason']?.toString(),
    );
  }
}

class CompanySubscriptionSummary {
  final String status;
  final String? activePlanCode;
  final String activePlanName;
  final bool trialUsed;
  final String? currentPeriodStart;
  final String? currentPeriodEnd;
  final int remainingDays;
  final int enrolledEmployeeCountSnapshot;
  final int baseFee;
  final int perEmployeeFee;
  final int totalAmount;
  final bool isEntitled;
  final bool needsInitialSetup;
  final bool isExpired;
  final bool showExpiryWarning;

  const CompanySubscriptionSummary({
    required this.status,
    this.activePlanCode,
    required this.activePlanName,
    required this.trialUsed,
    this.currentPeriodStart,
    this.currentPeriodEnd,
    required this.remainingDays,
    required this.enrolledEmployeeCountSnapshot,
    required this.baseFee,
    required this.perEmployeeFee,
    required this.totalAmount,
    required this.isEntitled,
    required this.needsInitialSetup,
    required this.isExpired,
    required this.showExpiryWarning,
  });

  factory CompanySubscriptionSummary.fromJson(dynamic raw) {
    final json = normalizeJsonMap(raw);
    return CompanySubscriptionSummary(
      status: (json['status'] ?? 'none').toString(),
      activePlanCode: json['activePlanCode']?.toString(),
      activePlanName: (json['activePlanName'] ?? '').toString(),
      trialUsed: json['trialUsed'] == true,
      currentPeriodStart: json['currentPeriodStart']?.toString(),
      currentPeriodEnd: json['currentPeriodEnd']?.toString(),
      remainingDays: _asInt(json['remainingDays'], 0),
      enrolledEmployeeCountSnapshot: _asInt(json['enrolledEmployeeCountSnapshot'], 0),
      baseFee: _asInt(json['baseFee'], 0),
      perEmployeeFee: _asInt(json['perEmployeeFee'], 0),
      totalAmount: _asInt(json['totalAmount'], 0),
      isEntitled: json['isEntitled'] == true,
      needsInitialSetup: json['needsInitialSetup'] == true,
      isExpired: json['isExpired'] == true,
      showExpiryWarning: json['showExpiryWarning'] == true,
    );
  }
}

class SubscriptionStateModel {
  final String companyId;
  final String companyName;
  final CompanySubscriptionSummary subscription;
  final MonthlyQuoteModel monthlyQuote;
  final List<SubscriptionPlanItem> plans;
  final bool razorpayConfigured;
  final String razorpayMode;
  final String razorpayKeyId;

  const SubscriptionStateModel({
    required this.companyId,
    required this.companyName,
    required this.subscription,
    required this.monthlyQuote,
    required this.plans,
    required this.razorpayConfigured,
    required this.razorpayMode,
    required this.razorpayKeyId,
  });

  factory SubscriptionStateModel.fromJson(dynamic raw) {
    final json = normalizeJsonMap(raw);
    final company = normalizeJsonMap(json['company']);
    final rz = normalizeJsonMap(json['razorpay']);
    final rawPlans = json['plans'] is List ? json['plans'] as List : const [];
    return SubscriptionStateModel(
      companyId: (company['id'] ?? '').toString(),
      companyName: (company['name'] ?? '').toString(),
      subscription: CompanySubscriptionSummary.fromJson(json['subscription']),
      monthlyQuote: MonthlyQuoteModel.fromJson(json['monthlyQuote']),
      plans: rawPlans.map((p) => SubscriptionPlanItem.fromJson(p)).toList(),
      razorpayConfigured: rz['configured'] == true,
      razorpayMode: (rz['mode'] ?? 'unconfigured').toString(),
      razorpayKeyId: (rz['keyId'] ?? '').toString(),
    );
  }
}

class SubscriptionTransactionModel {
  final String transactionId;
  final String companyId;
  final String companyNameSnapshot;
  final String planCode;
  final String planName;
  final String durationLabel;
  final int baseFee;
  final int employeeCountAtPurchase;
  final int totalAmount;
  final String status;
  final String invoiceNumber;
  final String invoiceStatus;
  final String paymentMethod;
  final String razorpayOrderId;
  final String razorpayPaymentId;
  final String transactionAt;
  final String? verifiedAt;
  final String failureReason;
  final int refundAmount;

  const SubscriptionTransactionModel({
    required this.transactionId,
    required this.companyId,
    required this.companyNameSnapshot,
    required this.planCode,
    required this.planName,
    required this.durationLabel,
    required this.baseFee,
    required this.employeeCountAtPurchase,
    required this.totalAmount,
    required this.status,
    required this.invoiceNumber,
    required this.invoiceStatus,
    required this.paymentMethod,
    required this.razorpayOrderId,
    required this.razorpayPaymentId,
    required this.transactionAt,
    this.verifiedAt,
    required this.failureReason,
    required this.refundAmount,
  });

  factory SubscriptionTransactionModel.fromJson(dynamic raw) {
    final json = normalizeJsonMap(raw);
    return SubscriptionTransactionModel(
      transactionId: (json['transactionId'] ?? '').toString(),
      companyId: (json['companyId'] ?? '').toString(),
      companyNameSnapshot: (json['companyNameSnapshot'] ?? '').toString(),
      planCode: (json['planCode'] ?? '').toString(),
      planName: (json['planName'] ?? '').toString(),
      durationLabel: (json['durationLabel'] ?? '').toString(),
      baseFee: _asInt(json['baseFee'], 0),
      employeeCountAtPurchase: _asInt(json['employeeCountAtPurchase'], 0),
      totalAmount: _asInt(json['totalAmount'] ?? json['amount'], 0),
      status: (json['status'] ?? 'created').toString(),
      invoiceNumber: (json['invoiceNumber'] ?? '').toString(),
      invoiceStatus: (json['invoiceStatus'] ?? '').toString(),
      paymentMethod: (json['paymentMethod'] ?? '').toString(),
      razorpayOrderId: (json['razorpayOrderId'] ?? '').toString(),
      razorpayPaymentId: (json['razorpayPaymentId'] ?? '').toString(),
      transactionAt: (json['transactionAt'] ?? '').toString(),
      verifiedAt: json['verifiedAt']?.toString(),
      failureReason: (json['failureReason'] ?? '').toString(),
      refundAmount: _asInt(json['refundAmount'], 0),
    );
  }
}

class SubscriptionRecordModel {
  final String id;
  final String planCode;
  final String planName;
  final String durationLabel;
  final String status;
  final String startDate;
  final String expiryDate;
  final int employeeCountAtPurchase;
  final int totalAmount;

  const SubscriptionRecordModel({
    required this.id,
    required this.planCode,
    required this.planName,
    required this.durationLabel,
    required this.status,
    required this.startDate,
    required this.expiryDate,
    required this.employeeCountAtPurchase,
    required this.totalAmount,
  });

  factory SubscriptionRecordModel.fromJson(dynamic raw) {
    final json = normalizeJsonMap(raw);
    return SubscriptionRecordModel(
      id: (json['_id'] ?? '').toString(),
      planCode: (json['planCode'] ?? '').toString(),
      planName: (json['planName'] ?? '').toString(),
      durationLabel: (json['durationLabel'] ?? '').toString(),
      status: (json['status'] ?? '').toString(),
      startDate: (json['startDate'] ?? '').toString(),
      expiryDate: (json['expiryDate'] ?? '').toString(),
      employeeCountAtPurchase: _asInt(json['employeeCountAtPurchase'], 0),
      totalAmount: _asInt(json['totalAmount'], 0),
    );
  }
}

int _asInt(dynamic v, int fallback) {
  if (v is int) return v;
  if (v is num) return v.toInt();
  return int.tryParse(v?.toString() ?? '') ?? fallback;
}
