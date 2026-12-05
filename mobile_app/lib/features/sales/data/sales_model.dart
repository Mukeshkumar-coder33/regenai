import '../../../core/utils/json_normalizer.dart';

class SalesSettings {
  final bool enabled;
  final bool allowEmployeeEdit;
  final String timezone;
  final int companyStartYear;
  final int companyStartMonth;

  const SalesSettings({
    this.enabled = false,
    this.allowEmployeeEdit = true,
    this.timezone = 'Asia/Kolkata',
    this.companyStartYear = 2024,
    this.companyStartMonth = 1,
  });

  factory SalesSettings.fromJson(dynamic raw) {
    final json = normalizeJsonMap(raw);
    final now = DateTime.now();
    return SalesSettings(
      enabled: json['enabled'] == true,
      allowEmployeeEdit: json['allowEmployeeEdit'] != false,
      timezone: (json['timezone'] ?? 'Asia/Kolkata').toString(),
      companyStartYear: _asInt(json['companyStartYear'], now.year),
      companyStartMonth: _asInt(json['companyStartMonth'], 1),
    );
  }
}

class SalesEntry {
  final String id;
  final String companyId;
  final String employeeId;
  final String employeeName;
  final String salesDate;
  final String productName;
  final String configuration;
  final int quantity;
  final double price;
  final String customerName;
  final String customerNumber;
  final String customerAddress;
  final String createdAt;

  const SalesEntry({
    required this.id,
    required this.companyId,
    required this.employeeId,
    required this.employeeName,
    required this.salesDate,
    required this.productName,
    required this.configuration,
    required this.quantity,
    this.price = 0,
    required this.customerName,
    this.customerNumber = '',
    required this.customerAddress,
    required this.createdAt,
  });

  factory SalesEntry.fromJson(dynamic raw) {
    final json = normalizeJsonMap(raw);
    return SalesEntry(
      id: (json['_id'] ?? json['id'] ?? '').toString(),
      companyId: (json['companyId'] ?? '').toString(),
      employeeId: (json['employeeId'] ?? '').toString(),
      employeeName: (json['employeeName'] ?? '').toString(),
      salesDate: (json['salesDate'] ?? '').toString(),
      productName: (json['productName'] ?? '').toString(),
      configuration: (json['configuration'] ?? '').toString(),
      quantity: _asInt(json['quantity'], 1),
      price: _asDouble(json['price'], 0),
      customerName: (json['customerName'] ?? '').toString(),
      customerNumber: (json['customerNumber'] ?? '').toString(),
      customerAddress: (json['customerAddress'] ?? '').toString(),
      createdAt: (json['createdAt'] ?? '').toString(),
    );
  }
}

class SalesDateGroup {
  final String date;
  final int totalEntries;
  final int totalProducts;
  final double totalPrice;
  final List<SalesEntry> entries;

  const SalesDateGroup({
    required this.date,
    required this.totalEntries,
    required this.totalProducts,
    this.totalPrice = 0,
    required this.entries,
  });

  factory SalesDateGroup.fromJson(dynamic raw) {
    final json = normalizeJsonMap(raw);
    final rawEntries = json['entries'] is List ? json['entries'] as List : const [];
    return SalesDateGroup(
      date: (json['date'] ?? '').toString(),
      totalEntries: _asInt(json['totalEntries'], 0),
      totalProducts: _asInt(json['totalProducts'], 0),
      totalPrice: _asDouble(json['totalPrice'], 0),
      entries: rawEntries.map((e) => SalesEntry.fromJson(e)).toList(),
    );
  }
}

class EmployeeSalesSummaryItem {
  final String employeeId;
  final String employeeName;
  final String department;
  final int totalEntries;
  final int totalProducts;
  final double totalPrice;
  final String? lastSalesDate;

  const EmployeeSalesSummaryItem({
    required this.employeeId,
    required this.employeeName,
    this.department = '',
    required this.totalEntries,
    required this.totalProducts,
    this.totalPrice = 0,
    this.lastSalesDate,
  });

  factory EmployeeSalesSummaryItem.fromJson(dynamic raw) {
    final json = normalizeJsonMap(raw);
    return EmployeeSalesSummaryItem(
      employeeId: (json['employeeId'] ?? '').toString(),
      employeeName: (json['employeeName'] ?? json['employeeId'] ?? '').toString(),
      department: (json['department'] ?? '').toString(),
      totalEntries: _asInt(json['totalEntries'], 0),
      totalProducts: _asInt(json['totalProducts'], 0),
      totalPrice: _asDouble(json['totalPrice'], 0),
      lastSalesDate: json['lastSalesDate']?.toString(),
    );
  }
}

class MySalesResponse {
  final int month;
  final String monthName;
  final int year;
  final int daysInMonth;
  final String todayDate;
  final bool allowEmployeeEdit;
  final int totalEntries;
  final int totalProducts;
  final double totalPrice;
  final int todayEntries;
  final int todayProducts;
  final List<SalesDateGroup> groupedByDate;

  const MySalesResponse({
    required this.month,
    required this.monthName,
    required this.year,
    required this.daysInMonth,
    required this.todayDate,
    required this.allowEmployeeEdit,
    required this.totalEntries,
    required this.totalProducts,
    this.totalPrice = 0,
    required this.todayEntries,
    required this.todayProducts,
    required this.groupedByDate,
  });

  factory MySalesResponse.fromJson(dynamic raw) {
    final json = normalizeJsonMap(raw);
    final summary = normalizeJsonMap(json['summary']);
    final groupsRaw =
        json['groupedByDate'] is List ? json['groupedByDate'] as List : const [];
    return MySalesResponse(
      month: _asInt(json['month'], DateTime.now().month),
      monthName: (json['monthName'] ?? '').toString(),
      year: _asInt(json['year'], DateTime.now().year),
      daysInMonth: _asInt(json['daysInMonth'], 30),
      todayDate: (json['todayDate'] ?? '').toString(),
      allowEmployeeEdit: json['allowEmployeeEdit'] != false,
      totalEntries: _asInt(summary['totalEntries'], 0),
      totalProducts: _asInt(summary['totalProducts'], 0),
      totalPrice: _asDouble(summary['totalPrice'], 0),
      todayEntries: _asInt(summary['todayEntries'], 0),
      todayProducts: _asInt(summary['todayProducts'], 0),
      groupedByDate: groupsRaw.map((g) => SalesDateGroup.fromJson(g)).toList(),
    );
  }
}

class CompanySalesEmployeesResponse {
  final int month;
  final String monthName;
  final int year;
  final int totalEmployees;
  final int totalEntries;
  final int totalProducts;
  final double totalPrice;
  final List<EmployeeSalesSummaryItem> employees;

  const CompanySalesEmployeesResponse({
    required this.month,
    required this.monthName,
    required this.year,
    required this.totalEmployees,
    required this.totalEntries,
    required this.totalProducts,
    this.totalPrice = 0,
    required this.employees,
  });

  factory CompanySalesEmployeesResponse.fromJson(dynamic raw) {
    final json = normalizeJsonMap(raw);
    final summary = normalizeJsonMap(json['summary']);
    final listRaw = json['employees'] is List ? json['employees'] as List : const [];
    return CompanySalesEmployeesResponse(
      month: _asInt(json['month'], DateTime.now().month),
      monthName: (json['monthName'] ?? '').toString(),
      year: _asInt(json['year'], DateTime.now().year),
      totalEmployees: _asInt(summary['totalEmployees'], 0),
      totalEntries: _asInt(summary['totalEntries'], 0),
      totalProducts: _asInt(summary['totalProducts'], 0),
      totalPrice: _asDouble(summary['totalPrice'], 0),
      employees: listRaw.map((e) => EmployeeSalesSummaryItem.fromJson(e)).toList(),
    );
  }
}

class CompanyEmployeeSalesResponse {
  final String employeeId;
  final String employeeName;
  final String monthName;
  final int year;
  final int totalEntries;
  final int totalProducts;
  final double totalPrice;
  final List<SalesDateGroup> groupedByDate;

  const CompanyEmployeeSalesResponse({
    required this.employeeId,
    required this.employeeName,
    required this.monthName,
    required this.year,
    required this.totalEntries,
    required this.totalProducts,
    this.totalPrice = 0,
    required this.groupedByDate,
  });

  factory CompanyEmployeeSalesResponse.fromJson(dynamic raw) {
    final json = normalizeJsonMap(raw);
    final emp = normalizeJsonMap(json['employee']);
    final summary = normalizeJsonMap(json['summary']);
    final groupsRaw =
        json['groupedByDate'] is List ? json['groupedByDate'] as List : const [];
    return CompanyEmployeeSalesResponse(
      employeeId: (emp['employeeId'] ?? '').toString(),
      employeeName: (emp['employeeName'] ?? emp['name'] ?? emp['employeeId'] ?? '').toString(),
      monthName: (json['monthName'] ?? '').toString(),
      year: _asInt(json['year'], DateTime.now().year),
      totalEntries: _asInt(summary['totalEntries'], 0),
      totalProducts: _asInt(summary['totalProducts'], 0),
      totalPrice: _asDouble(summary['totalPrice'], 0),
      groupedByDate: groupsRaw.map((g) => SalesDateGroup.fromJson(g)).toList(),
    );
  }
}

class CompanySalesReportResponse {
  final bool allTime;
  final int month;
  final String monthName;
  final int year;
  final int companyStartYear;
  final int companyStartMonth;
  final int totalEntries;
  final int totalProducts;
  final double totalPrice;
  final int totalMatchingRecords;
  final List<EmployeeSalesSummaryItem> employeeSummary;
  final List<SalesEntry> entries;

  const CompanySalesReportResponse({
    required this.allTime,
    required this.month,
    required this.monthName,
    required this.year,
    required this.companyStartYear,
    required this.companyStartMonth,
    required this.totalEntries,
    required this.totalProducts,
    this.totalPrice = 0,
    required this.totalMatchingRecords,
    required this.employeeSummary,
    required this.entries,
  });

  factory CompanySalesReportResponse.fromJson(dynamic raw) {
    final json = normalizeJsonMap(raw);
    final summary = normalizeJsonMap(json['summary']);
    final pagination = normalizeJsonMap(json['pagination']);
    final empList = json['employeeSummary'] is List
        ? json['employeeSummary'] as List
        : const [];
    final entriesList = json['entries'] is List ? json['entries'] as List : const [];
    return CompanySalesReportResponse(
      allTime: json['allTime'] == true,
      month: _asInt(json['month'], DateTime.now().month),
      monthName: (json['monthName'] ?? '').toString(),
      year: _asInt(json['year'], DateTime.now().year),
      companyStartYear: _asInt(json['companyStartYear'], DateTime.now().year),
      companyStartMonth: _asInt(json['companyStartMonth'], 1),
      totalEntries: _asInt(summary['totalEntries'], 0),
      totalProducts: _asInt(summary['totalProducts'], 0),
      totalPrice: _asDouble(summary['totalPrice'], 0),
      totalMatchingRecords: _asInt(pagination['total'], entriesList.length),
      employeeSummary:
          empList.map((e) => EmployeeSalesSummaryItem.fromJson(e)).toList(),
      entries: entriesList.map((e) => SalesEntry.fromJson(e)).toList(),
    );
  }
}

int _asInt(dynamic v, int fallback) {
  if (v is int) return v;
  if (v is num) return v.toInt();
  return int.tryParse(v?.toString() ?? '') ?? fallback;
}

double _asDouble(dynamic v, double fallback) {
  if (v is double) return v;
  if (v is num) return v.toDouble();
  return double.tryParse(v?.toString() ?? '') ?? fallback;
}
