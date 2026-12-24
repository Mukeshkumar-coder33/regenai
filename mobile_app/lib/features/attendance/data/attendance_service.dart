import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:http/http.dart' as http;
import '../../../core/network/shared_http_client.dart';
import '../../../app/app_config.dart';
import '../../../core/storage/session_storage.dart';
import '../../auth/data/auth_service.dart';
import '../../calendar/data/holiday_model.dart';
import 'attendance_model.dart';
import 'attendance_report_model.dart';
import 'work_schedule_model.dart';

/// Custom Exception for Geofence & Location validation failures
class GeofenceException implements Exception {
  final String message;
  final String? code;
  final double? distance;
  final double? maxAllowedDistance;

  const GeofenceException({
    required this.message,
    this.code,
    this.distance,
    this.maxAllowedDistance,
  });

  @override
  String toString() => message;
}

/// Central Attendance & Scheduling Service
///
/// Handles real GPS geofenced check-ins, check-outs, break management,
/// work schedules, company roster, and calendar holidays.
class AttendanceService {
  final http.Client _client;
  final bool _hasCustomClient;

  AttendanceService({http.Client? client})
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

  static String _formatDate(DateTime dt) {
    final y = dt.year.toString().padLeft(4, '0');
    final m = dt.month.toString().padLeft(2, '0');
    final d = dt.day.toString().padLeft(2, '0');
    return '$y-$m-$d';
  }

  /// Get today's attendance record for the current user
  Future<AttendanceModel?> getTodayAttendance({String? userId}) async {
    final user = await SessionStorage.getUserSession();
    final targetUserId = userId ?? user?.userId ?? user?.id ?? '';
    if (targetUserId.isEmpty) return null;

    final todayStr = _formatDate(DateTime.now());
    final headers = await _getHeaders();
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/attendance/user/$targetUserId');

    try {
      final res = await _client.get(url, headers: headers).timeout(const Duration(seconds: 10));
      if (res.statusCode == 200) {
        final List<dynamic> list = jsonDecode(res.body) as List<dynamic>;
        for (final item in list) {
          final att = AttendanceModel.fromJson(item as Map<String, dynamic>);
          if (att.date == todayStr) {
            return att;
          }
        }
        return null;
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  /// Get all attendance records for a user
  Future<List<AttendanceModel>> getUserAttendanceHistory(String userId) async {
    final headers = await _getHeaders();
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/attendance/user/$userId');

    try {
      final res = await _client.get(url, headers: headers).timeout(const Duration(seconds: 12));
      if (res.statusCode == 200) {
        final List<dynamic> list = jsonDecode(res.body) as List<dynamic>;
        final results = list.map((item) => AttendanceModel.fromJson(item as Map<String, dynamic>)).toList();
        // Sort newest first
        results.sort((a, b) => b.date.compareTo(a.date));
        return results;
      }
      throw AuthException(message: 'Failed to load attendance history (${res.statusCode})');
    } on SocketException {
      throw const AuthException(message: 'Server connection unreachable');
    }
  }

  /// Get company attendance roster (Company Owner / Admin)
  Future<List<AttendanceModel>> getCompanyAttendance() async {
    final headers = await _getHeaders();
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/attendance');

    try {
      final res = await _client.get(url, headers: headers).timeout(const Duration(seconds: 12));
      if (res.statusCode == 200) {
        final List<dynamic> list = jsonDecode(res.body) as List<dynamic>;
        final results = list.map((item) => AttendanceModel.fromJson(item as Map<String, dynamic>)).toList();
        results.sort((a, b) => b.date.compareTo(a.date));
        return results;
      }
      throw AuthException(message: 'Failed to load company attendance (${res.statusCode})');
    } on SocketException {
      throw const AuthException(message: 'Server connection unreachable');
    }
  }

  /// Check-In with real GPS coordinates (optional when WFH is active)
  Future<AttendanceModel> checkIn({
    double? latitude,
    double? longitude,
    double? accuracy,
    String? workMode,
    String? status,
    String? checkInTargetTime,
    int graceMinutes = 0,
    DateTime? locationTimestamp,
    bool isMock = false,
  }) async {
    final user = await SessionStorage.getUserSession();
    final userId = user?.userId ?? user?.id ?? '';
    SharedHttpClient.ensureOnlineForMutation(hasCustomClient: _hasCustomClient);
    final headers = await _getHeaders();
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/attendance');
    final now = DateTime.now();
    final todayStr = _formatDate(now);

    String determinedStatus = status ?? 'present';
    final targetTimeStr = (checkInTargetTime != null && checkInTargetTime.isNotEmpty) ? checkInTargetTime : '09:30';
    final parts = targetTimeStr.trim().split(':');
    final targetH = int.tryParse(parts[0]) ?? 9;
    final targetM = (parts.length > 1) ? (int.tryParse(parts[1]) ?? 30) : 30;
    final nowMins = now.hour * 60 + now.minute;
    final cutoffMins = targetH * 60 + targetM + (graceMinutes > 0 ? graceMinutes : 0);
    if (nowMins > cutoffMins) {
      determinedStatus = 'late';
    }

    final empName = user?.name.isNotEmpty == true ? user!.name : (user?.username ?? '');
    final body = jsonEncode({
      'userId': userId,
      'userName': empName,
      'employeeName': empName,
      'date': todayStr,
      'status': determinedStatus,
      'checkIn': now.toIso8601String(),
      'latitude': latitude,
      'longitude': longitude,
      'accuracy': accuracy,
      'locationTimestamp': (locationTimestamp ?? now).toIso8601String(),
      'isMock': isMock,
      'workMode': workMode ?? 'office',
    });

    try {
      final res = await _client.post(url, headers: headers, body: body).timeout(const Duration(seconds: 15));
      dynamic data;
      try {
        data = jsonDecode(res.body);
      } on FormatException {
        throw GeofenceException(
          message: 'Server returned an invalid response (${res.statusCode}). Please check server connectivity.',
        );
      }

      if (res.statusCode == 200 || res.statusCode == 201) {
        return AttendanceModel.fromJson(data as Map<String, dynamic>);
      }

      final errorMsg = data is Map ? (data['message'] ?? 'Check-in failed') : 'Check-in failed';
      final errorCode = data is Map ? data['code']?.toString() : null;
      final dist = data is Map && data['distance'] != null ? double.tryParse(data['distance'].toString()) : null;
      final maxDist = data is Map && data['maxAllowedDistance'] != null ? double.tryParse(data['maxAllowedDistance'].toString()) : null;

      throw GeofenceException(
        message: errorMsg.toString(),
        code: errorCode,
        distance: dist,
        maxAllowedDistance: maxDist,
      );
    } on TimeoutException {
      throw const GeofenceException(message: 'Request timed out while verifying attendance. Please retry.');
    } on SocketException {
      throw const GeofenceException(message: 'Server unreachable. Please check connection.');
    }
  }

  /// Check-Out with real GPS coordinates (optional when WFH is active)
  Future<AttendanceModel> checkOut({
    required String attendanceId,
    double? latitude,
    double? longitude,
    double? accuracy,
    DateTime? locationTimestamp,
    bool isMock = false,
  }) async {
    SharedHttpClient.ensureOnlineForMutation(hasCustomClient: _hasCustomClient);
    final headers = await _getHeaders();
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/attendance/$attendanceId');
    final now = DateTime.now();

    final body = jsonEncode({
      'checkOut': now.toIso8601String(),
      'latitude': latitude,
      'longitude': longitude,
      'accuracy': accuracy,
      'locationTimestamp': (locationTimestamp ?? now).toIso8601String(),
      'isMock': isMock,
    });

    try {
      final res = await _client.put(url, headers: headers, body: body).timeout(const Duration(seconds: 15));
      dynamic data;
      try {
        data = jsonDecode(res.body);
      } on FormatException {
        throw GeofenceException(
          message: 'Server returned an invalid response (${res.statusCode}). Please check server connectivity.',
        );
      }

      if (res.statusCode == 200) {
        return AttendanceModel.fromJson(data as Map<String, dynamic>);
      }

      final errorMsg = data is Map ? (data['message'] ?? 'Check-out failed') : 'Check-out failed';
      final errorCode = data is Map ? data['code']?.toString() : null;
      final dist = data is Map && data['distance'] != null ? double.tryParse(data['distance'].toString()) : null;
      final maxDist = data is Map && data['maxAllowedDistance'] != null ? double.tryParse(data['maxAllowedDistance'].toString()) : null;

      throw GeofenceException(
        message: errorMsg.toString(),
        code: errorCode,
        distance: dist,
        maxAllowedDistance: maxDist,
      );
    } on TimeoutException {
      throw const GeofenceException(message: 'Request timed out while verifying attendance. Please retry.');
    } on SocketException {
      throw const GeofenceException(message: 'Server unreachable. Please check connection.');
    }
  }

  /// Start Official Break (Lunch) or Casual Break (Tea/Coffee)
  Future<AttendanceModel> startBreak({
    required String attendanceId,
    required String breakType, // 'official' or 'casual'
    double? latitude,
    double? longitude,
    double? accuracy,
    DateTime? locationTimestamp,
    bool isMock = false,
  }) async {
    SharedHttpClient.ensureOnlineForMutation(hasCustomClient: _hasCustomClient);
    final headers = await _getHeaders();
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/attendance/$attendanceId');
    final now = DateTime.now();

    final Map<String, dynamic> payload = {
      'activeBreakType': breakType,
      'latitude': latitude,
      'longitude': longitude,
      'accuracy': accuracy,
      'locationTimestamp': (locationTimestamp ?? now).toIso8601String(),
      'isMock': isMock,
    };
    if (breakType == 'official') {
      payload['breakStart'] = now.toIso8601String();
    } else {
      payload['casualBreakStart'] = now.toIso8601String();
    }

    try {
      final res = await _client.put(url, headers: headers, body: jsonEncode(payload)).timeout(const Duration(seconds: 12));
      final dynamic data = jsonDecode(res.body);

      if (res.statusCode == 200) {
        return AttendanceModel.fromJson(data as Map<String, dynamic>);
      }

      final errorMsg = data is Map ? (data['message'] ?? 'Failed to start break') : 'Failed to start break';
      final errorCode = data is Map ? data['code']?.toString() : null;
      final dist = data is Map && data['distance'] != null ? double.tryParse(data['distance'].toString()) : null;
      final maxDist = data is Map && data['maxAllowedDistance'] != null ? double.tryParse(data['maxAllowedDistance'].toString()) : null;

      throw GeofenceException(
        message: errorMsg.toString(),
        code: errorCode,
        distance: dist,
        maxAllowedDistance: maxDist,
      );
    } on TimeoutException {
      throw const GeofenceException(message: 'Request timed out while verifying attendance. Please retry.');
    } on SocketException {
      throw const GeofenceException(message: 'Server unreachable. Please check connection.');
    }
  }

  /// End Break and return to work
  Future<AttendanceModel> endBreak({
    required String attendanceId,
    required String breakType,
    double? latitude,
    double? longitude,
    double? accuracy,
    DateTime? locationTimestamp,
    bool isMock = false,
  }) async {
    SharedHttpClient.ensureOnlineForMutation(hasCustomClient: _hasCustomClient);
    final headers = await _getHeaders();
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/attendance/$attendanceId');
    final now = DateTime.now();

    final Map<String, dynamic> payload = {
      'activeBreakType': 'none',
      'latitude': latitude,
      'longitude': longitude,
      'accuracy': accuracy,
      'locationTimestamp': (locationTimestamp ?? now).toIso8601String(),
      'isMock': isMock,
    };
    if (breakType == 'official') {
      payload['breakEnd'] = now.toIso8601String();
    } else {
      payload['casualBreakEnd'] = now.toIso8601String();
    }

    try {
      final res = await _client.put(url, headers: headers, body: jsonEncode(payload)).timeout(const Duration(seconds: 12));
      final dynamic data = jsonDecode(res.body);

      if (res.statusCode == 200) {
        return AttendanceModel.fromJson(data as Map<String, dynamic>);
      }

      final errorMsg = data is Map ? (data['message'] ?? 'Failed to end break') : 'Failed to end break';
      final errorCode = data is Map ? data['code']?.toString() : null;
      final dist = data is Map && data['distance'] != null ? double.tryParse(data['distance'].toString()) : null;
      final maxDist = data is Map && data['maxAllowedDistance'] != null ? double.tryParse(data['maxAllowedDistance'].toString()) : null;

      throw GeofenceException(
        message: errorMsg.toString(),
        code: errorCode,
        distance: dist,
        maxAllowedDistance: maxDist,
      );
    } on TimeoutException {
      throw const GeofenceException(message: 'Request timed out while verifying attendance. Please retry.');
    } on SocketException {
      throw const GeofenceException(message: 'Server unreachable. Please check connection.');
    }
  }

  /// Get Work Schedule & Shift Settings (`GET /api/payroll/settings`)
  Future<WorkScheduleModel> getWorkSchedule() async {
    final headers = await _getHeaders();
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/payroll/settings');

    try {
      final res = await _client.get(url, headers: headers).timeout(const Duration(seconds: 10));
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body) as Map<String, dynamic>;
        return WorkScheduleModel.fromJson(data);
      }
      return const WorkScheduleModel();
    } catch (_) {
      return const WorkScheduleModel();
    }
  }

  /// Update Work Schedule & Shift Settings (`PUT /api/payroll/settings`)
  Future<WorkScheduleModel> updateWorkSchedule(WorkScheduleModel schedule) async {
    SharedHttpClient.ensureOnlineForMutation(hasCustomClient: _hasCustomClient);
    final headers = await _getHeaders();
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/payroll/settings');

    try {
      final res = await _client.put(url, headers: headers, body: jsonEncode(schedule.toJson())).timeout(const Duration(seconds: 12));
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body) as Map<String, dynamic>;
        return WorkScheduleModel.fromJson(data);
      }
      throw AuthException(message: 'Failed to update shift settings (${res.statusCode})');
    } on SocketException {
      throw const AuthException(message: 'Server unreachable');
    }
  }

  /// Get Company Holidays & Events (`GET /api/holidays`)
  Future<List<HolidayModel>> getHolidays() async {
    final headers = await _getHeaders();
    headers['x-portal-view'] = 'ems';
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/holidays');

    try {
      final res = await _client.get(url, headers: headers).timeout(const Duration(seconds: 10));
      if (res.statusCode == 200) {
        final List<dynamic> list = jsonDecode(res.body) as List<dynamic>;
        return list.map((item) => HolidayModel.fromJson(item as Map<String, dynamic>)).toList();
      }
      return [];
    } catch (_) {
      return [];
    }
  }

  /// Add Company Holiday (`POST /api/holidays`)
  Future<HolidayModel?> addHoliday({
    required String name,
    required String date,
    String? description,
  }) async {
    SharedHttpClient.ensureOnlineForMutation(hasCustomClient: _hasCustomClient);
    final headers = await _getHeaders();
    headers['x-portal-view'] = 'ems';
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/holidays');
    final id = HolidayModel.buildEncodedId(
      isEvent: false,
      description: description,
    );
    final body = jsonEncode({
      'id': id,
      'name': name,
      'date': date,
      if (description != null && description.isNotEmpty) 'description': description,
    });

    try {
      final res = await _client.post(url, headers: headers, body: body).timeout(const Duration(seconds: 10));
      if (res.statusCode == 200 || res.statusCode == 201) {
        final data = jsonDecode(res.body) as Map<String, dynamic>;
        final parsed = HolidayModel.fromJson(data);
        return HolidayModel(
          id: parsed.id,
          companyId: parsed.companyId,
          name: parsed.name,
          date: parsed.date,
          description: (parsed.description?.isNotEmpty == true) ? parsed.description : description,
          isEvent: false,
        );
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  /// Add Company Event (`POST /api/holidays` with event marker so payroll treats it as working day)
  Future<HolidayModel?> addCompanyEvent({
    required String name,
    required String date,
    String? description,
    bool salaryDeduction = false,
  }) async {
    SharedHttpClient.ensureOnlineForMutation(hasCustomClient: _hasCustomClient);
    final headers = await _getHeaders();
    headers['x-portal-view'] = 'ems';
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/holidays');
    final id = HolidayModel.buildEncodedId(
      isEvent: true,
      description: description,
      salaryDeduction: salaryDeduction,
    );
    final normalizedDate = date.contains('T') ? date.split('T').first : date;
    final body = jsonEncode({
      'id': id,
      'name': name,
      'date': '${normalizedDate}T00:00:01Z',
      if (description != null && description.isNotEmpty) 'description': description,
      'salaryDeduction': salaryDeduction,
    });

    try {
      final res = await _client.post(url, headers: headers, body: body).timeout(const Duration(seconds: 10));
      if (res.statusCode == 200 || res.statusCode == 201) {
        final data = jsonDecode(res.body) as Map<String, dynamic>;
        final parsed = HolidayModel.fromJson(data);
        return HolidayModel(
          id: parsed.id,
          companyId: parsed.companyId,
          name: parsed.name,
          date: parsed.date,
          description: (parsed.description?.isNotEmpty == true) ? parsed.description : description,
          isEvent: true,
          salaryDeduction: salaryDeduction,
        );
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  /// Delete Company Holiday or Event (`DELETE /api/holidays/:id`)
  Future<bool> deleteHoliday(String id) async {
    SharedHttpClient.ensureOnlineForMutation(hasCustomClient: _hasCustomClient);
    final headers = await _getHeaders();
    headers['x-portal-view'] = 'ems';
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/holidays/$id');

    try {
      final res = await _client.delete(url, headers: headers).timeout(const Duration(seconds: 8));
      return res.statusCode == 200;
    } catch (_) {
      return false;
    }
  }

  /// Get Attendance Report (`GET /api/attendance/report?period=day|week|month|year`)
  Future<AttendanceReportModel> getAttendanceReport({String period = 'month', String? date}) async {
    final headers = await _getHeaders();
    String query = 'period=$period';
    if (date != null && date.isNotEmpty) {
      query += '&date=$date';
    }
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/attendance/report?$query');

    try {
      final res = await _client.get(url, headers: headers).timeout(const Duration(seconds: 12));
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body) as Map<String, dynamic>;
        return AttendanceReportModel.fromJson(data);
      }
      throw AuthException(message: 'Failed to load attendance report (${res.statusCode})');
    } on SocketException {
      throw const AuthException(message: 'Server unreachable');
    }
  }

  Map<String, dynamic>? _tryDecodeJsonMap(String raw) {
    if (raw.trim().isEmpty) return null;
    try {
      final decoded = jsonDecode(raw);
      return decoded is Map<String, dynamic> ? decoded : null;
    } catch (_) {
      return null;
    }
  }

  /// Retrieve Company Attendance Location (`GET /api/company/:id/attendance-location` with `/office-location` fallback)
  Future<Map<String, dynamic>?> getAttendanceLocation(String companyId) async {
    final headers = await _getHeaders();
    for (final suffix in ['attendance-location', 'office-location']) {
      try {
        final url = Uri.parse('${AppConfig.activeBaseUrl}/api/company/$companyId/$suffix');
        final res = await _client.get(url, headers: headers).timeout(const Duration(seconds: 12));
        if (res.statusCode == 200) {
          final data = _tryDecodeJsonMap(res.body);
          final loc = data?['attendanceLocation'] ?? data?['officeLocation'];
          if (loc is Map<String, dynamic>) return loc;
        }
        if (res.statusCode != 404) break;
      } catch (_) {}
    }
    return null;
  }

  /// Configure Company Attendance Location & Geofence (`PUT /api/company/:id/attendance-location` with `/office-location` fallback)
  Future<Map<String, dynamic>?> updateOfficeLocation(
    String companyId, {
    double? latitude,
    double? longitude,
    String? address,
    double? radius,
    bool enabled = true,
  }) async {
    SharedHttpClient.ensureOnlineForMutation(hasCustomClient: _hasCustomClient);
    final headers = await _getHeaders();
    final payload = <String, dynamic>{'enabled': enabled};
    if (latitude != null && longitude != null) {
      payload['latitude'] = latitude;
      payload['longitude'] = longitude;
    }
    if (address != null) payload['address'] = address;
    if (radius != null) payload['radius'] = radius;
    final body = jsonEncode(payload);

    try {
      var url = Uri.parse('${AppConfig.activeBaseUrl}/api/company/$companyId/attendance-location');
      var res = await _client.put(url, headers: headers, body: body).timeout(const Duration(seconds: 12));
      if (res.statusCode == 404) {
        url = Uri.parse('${AppConfig.activeBaseUrl}/api/company/$companyId/office-location');
        res = await _client.put(url, headers: headers, body: body).timeout(const Duration(seconds: 12));
      }
      if (res.statusCode == 200) {
        final data = _tryDecodeJsonMap(res.body);
        final loc = data?['attendanceLocation'] ?? data?['officeLocation'];
        return loc is Map<String, dynamic> ? loc : null;
      }
      final data = _tryDecodeJsonMap(res.body);
      final msg = data?['message'] ?? 'Failed to update office location (${res.statusCode})';
      throw AuthException(message: msg.toString());
    } on SocketException {
      throw const AuthException(message: 'Server unreachable');
    }
  }
}
