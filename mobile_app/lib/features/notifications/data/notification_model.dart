import '../../../core/utils/json_normalizer.dart';

/// ReGen Notification Model
///
/// Maps exactly to MongoDB `Notification` documents returned by `GET /api/notifications/user/:userId`.
class NotificationModel {
  final String id;
  final String? mongoId;
  final String? companyId;
  final String userId;
  final String title;
  final String message;
  final String type;
  final String? senderId;
  final String? senderName;
  final String? conversationId;
  final String? callId;
  final String? meetingId;
  final String actionStatus;
  final Map<String, dynamic> metadata;
  final String createdAt;
  bool read;

  NotificationModel({
    required this.id,
    this.mongoId,
    this.companyId,
    required this.userId,
    required this.title,
    required this.message,
    this.type = 'general',
    this.senderId,
    this.senderName,
    this.conversationId,
    this.callId,
    this.meetingId,
    this.actionStatus = 'none',
    this.metadata = const {},
    required this.createdAt,
    this.read = false,
  });

  factory NotificationModel.fromJson(dynamic raw) {
    final Map<String, dynamic> json = normalizeJsonMap(raw);
    return NotificationModel(
      id: (json['id'] ?? json['_id'] ?? '').toString(),
      mongoId: json['_id']?.toString(),
      companyId: json['companyId']?.toString(),
      userId: (json['userId'] ?? '').toString(),
      title: (json['title'] ?? 'Notification').toString(),
      message: (json['message'] ?? '').toString(),
      type: (json['type'] ?? 'general').toString(),
      senderId: json['senderId']?.toString(),
      senderName: json['senderName']?.toString(),
      conversationId: json['conversationId']?.toString(),
      callId: json['callId']?.toString(),
      meetingId: json['meetingId']?.toString(),
      actionStatus: (json['actionStatus'] ?? 'none').toString(),
      metadata: json['metadata'] is Map
          ? normalizeJsonMap(json['metadata'])
          : <String, dynamic>{},
      createdAt: (json['createdAt'] ?? DateTime.now().toIso8601String()).toString(),
      read: json['read'] == true,
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'userId': userId,
      'title': title,
      'message': message,
      'type': type,
      if (companyId != null) 'companyId': companyId,
      if (senderId != null) 'senderId': senderId,
      if (senderName != null) 'senderName': senderName,
      if (conversationId != null) 'conversationId': conversationId,
      if (callId != null) 'callId': callId,
      if (meetingId != null) 'meetingId': meetingId,
      'actionStatus': actionStatus,
      'metadata': metadata,
      'createdAt': createdAt,
      'read': read,
    };
  }

  NotificationModel copyWith({
    String? id,
    String? mongoId,
    String? companyId,
    String? userId,
    String? title,
    String? message,
    String? type,
    String? senderId,
    String? senderName,
    String? conversationId,
    String? callId,
    String? meetingId,
    String? actionStatus,
    Map<String, dynamic>? metadata,
    String? createdAt,
    bool? read,
  }) {
    return NotificationModel(
      id: id ?? this.id,
      mongoId: mongoId ?? this.mongoId,
      companyId: companyId ?? this.companyId,
      userId: userId ?? this.userId,
      title: title ?? this.title,
      message: message ?? this.message,
      type: type ?? this.type,
      senderId: senderId ?? this.senderId,
      senderName: senderName ?? this.senderName,
      conversationId: conversationId ?? this.conversationId,
      callId: callId ?? this.callId,
      meetingId: meetingId ?? this.meetingId,
      actionStatus: actionStatus ?? this.actionStatus,
      metadata: metadata ?? this.metadata,
      createdAt: createdAt ?? this.createdAt,
      read: read ?? this.read,
    );
  }

  bool get isCall => type == 'voice_call' || type == 'video_call';
  bool get isMeeting => type == 'team_meeting';
  bool get isMessenger =>
      type == 'text_message' ||
      type == 'voice_message' ||
      isCall ||
      isMeeting ||
      (conversationId != null && conversationId!.isNotEmpty) ||
      (callId != null && callId!.isNotEmpty) ||
      (meetingId != null && meetingId!.isNotEmpty);
  bool get isTask => type.contains('task') || title.toLowerCase().contains('task') || message.toLowerCase().contains('task');
  bool get isAttendance => type.contains('attendance') || type.contains('leave') || title.toLowerCase().contains('leave') || message.toLowerCase().contains('leave');
  bool get isPayment => type.contains('payment') || type.contains('payroll') || type.contains('salary') || type.contains('bonus') || type.contains('deduction');
  bool get isSales => type == 'sales' || type == 'sales_created';
  bool get isBirthday => title.toLowerCase().contains('birthday') || message.toLowerCase().contains('birthday');
  bool get isSystem => type == 'general' || type == 'policy';

  String get formattedDate {
    try {
      final dt = DateTime.parse(createdAt);
      final now = DateTime.now();
      final diff = now.difference(dt);
      if (diff.inMinutes < 1) return 'Just now';
      if (diff.inHours < 1) return '${diff.inMinutes}m ago';
      if (diff.inDays < 1) return '${diff.inHours}h ago';
      return '${diff.inDays}d ago';
    } catch (_) {
      return '';
    }
  }
}

