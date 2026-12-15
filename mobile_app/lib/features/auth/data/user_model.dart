/// ReGen Authenticated User Model
///
/// Maps exactly to the JSON response returned by `POST /api/auth/login` and `/api/users/me`.
class UserModel {
  final String id;
  final String userId;
  final String username;
  final String name;
  final String role;
  final String? companyId;
  final String? company;
  final String? avatar;
  final String? department;
  final String? designation;
  final String? email;
  final String? phone;
  final bool mustChangePassword;
  final String token;
  final String? authSource;
  final String? joiningDate;
  final String? dateOfBirth;
  final String? salary;
  final String? aadhaar;
  final String? gender;
  final String? address;
  final String? createdAt;
  final List<String> navSlots;
  final bool canSwitchToSuperAdminFlag;

  const UserModel({
    required this.id,
    required this.userId,
    required this.username,
    required this.name,
    required this.role,
    this.companyId,
    this.company,
    this.avatar,
    this.department,
    this.designation,
    this.email,
    this.phone,
    this.mustChangePassword = false,
    required this.token,
    this.authSource,
    this.joiningDate,
    this.dateOfBirth,
    this.salary,
    this.aadhaar,
    this.gender,
    this.address,
    this.createdAt,
    this.navSlots = const [],
    this.canSwitchToSuperAdminFlag = false,
  });

  /// Factory constructor to parse backend JSON response
  factory UserModel.fromJson(Map<String, dynamic> json, {String? fallbackToken}) {
    final tkn = (json['token'] ?? fallbackToken ?? '').toString();
    return UserModel(
      id: (json['_id'] ?? json['id'] ?? '').toString(),
      userId: (json['userId'] ?? '').toString(),
      username: (json['username'] ?? '').toString(),
      name: (json['name'] ?? json['username'] ?? '').toString(),
      role: (json['role'] ?? 'staff').toString(),
      companyId: json['companyId']?.toString(),
      company: json['company']?.toString(),
      avatar: json['avatar']?.toString(),
      department: json['department']?.toString(),
      designation: json['designation']?.toString(),
      email: json['email']?.toString(),
      phone: json['phone']?.toString(),
      mustChangePassword: json['mustChangePassword'] == true,
      token: tkn,
      authSource: json['authSource']?.toString(),
      joiningDate: json['joiningDate']?.toString(),
      dateOfBirth: (json['dateOfBirth'] ?? json['dob'])?.toString(),
      salary: json['salary']?.toString(),
      aadhaar: json['aadhaar']?.toString(),
      gender: json['gender']?.toString(),
      address: json['address']?.toString(),
      createdAt: json['createdAt']?.toString(),
      navSlots: (json['navSlots'] is List)
          ? (json['navSlots'] as List).map((e) => e.toString()).toList()
          : const [],
      canSwitchToSuperAdminFlag: json['canSwitchToSuperAdmin'] == true,
    );
  }

  /// Converts user object to Map for JSON caching
  Map<String, dynamic> toJson() {
    return {
      '_id': id,
      'userId': userId,
      'username': username,
      'name': name,
      'role': role,
      'companyId': companyId,
      'company': company,
      'avatar': avatar,
      'department': department,
      'designation': designation,
      'email': email,
      'phone': phone,
      'mustChangePassword': mustChangePassword,
      'token': token,
      'authSource': authSource,
      'joiningDate': joiningDate,
      'dateOfBirth': dateOfBirth,
      'salary': salary,
      'aadhaar': aadhaar,
      'gender': gender,
      'address': address,
      'createdAt': createdAt,
      'navSlots': navSlots,
      'canSwitchToSuperAdmin': canSwitchToSuperAdminFlag,
    };
  }

  UserModel copyWith({
    String? id,
    String? userId,
    String? username,
    String? name,
    String? role,
    String? companyId,
    String? company,
    String? avatar,
    String? department,
    String? designation,
    String? email,
    String? phone,
    bool? mustChangePassword,
    String? token,
    String? authSource,
    String? joiningDate,
    String? dateOfBirth,
    String? salary,
    String? aadhaar,
    String? gender,
    String? address,
    String? createdAt,
    List<String>? navSlots,
    bool? canSwitchToSuperAdminFlag,
  }) {
    return UserModel(
      id: id ?? this.id,
      userId: userId ?? this.userId,
      username: username ?? this.username,
      name: name ?? this.name,
      role: role ?? this.role,
      companyId: companyId ?? this.companyId,
      company: company ?? this.company,
      avatar: avatar ?? this.avatar,
      department: department ?? this.department,
      designation: designation ?? this.designation,
      email: email ?? this.email,
      phone: phone ?? this.phone,
      mustChangePassword: mustChangePassword ?? this.mustChangePassword,
      token: token ?? this.token,
      authSource: authSource ?? this.authSource,
      joiningDate: joiningDate ?? this.joiningDate,
      dateOfBirth: dateOfBirth ?? this.dateOfBirth,
      salary: salary ?? this.salary,
      aadhaar: aadhaar ?? this.aadhaar,
      gender: gender ?? this.gender,
      address: address ?? this.address,
      createdAt: createdAt ?? this.createdAt,
      navSlots: navSlots ?? this.navSlots,
      canSwitchToSuperAdminFlag:
          canSwitchToSuperAdminFlag ?? this.canSwitchToSuperAdminFlag,
    );
  }

  DateTime get joinedDate {
    if (joiningDate != null && joiningDate!.isNotEmpty) {
      final dt = DateTime.tryParse(joiningDate!);
      if (dt != null) return dt;
    }
    if (createdAt != null && createdAt!.isNotEmpty) {
      final dt = DateTime.tryParse(createdAt!);
      if (dt != null) return dt;
    }
    if (id.length == 24) {
      try {
        final sec = int.parse(id.substring(0, 8), radix: 16);
        return DateTime.fromMillisecondsSinceEpoch(sec * 1000);
      } catch (_) {}
    }
    return DateTime(2026, 1, 1);
  }

  // Role resolution helpers
  bool get isSuperAdmin => role.toLowerCase() == 'param';
  bool get isCompanyAdmin =>
      role.toLowerCase() == 'owner' || role.toLowerCase() == 'admin';
  bool get isEmployee =>
      role.toLowerCase() == 'staff' ||
      role.toLowerCase() == 'employee' ||
      role.toLowerCase() == 'intern' ||
      role.toLowerCase() == 'freelancer';

  /// Whether this user account is authorized to toggle into SuperAdmin console
  bool get canSwitchToSuperAdmin => isSuperAdmin || canSwitchToSuperAdminFlag;

  String? get companyName => company;

  String get roleDisplayName {
    switch (role) {
      case 'param':
        return 'Super Administrator';
      case 'owner':
        return 'Company Owner';
      case 'admin':
        return 'Company Admin';
      case 'intern':
        return 'Intern';
      case 'freelancer':
        return 'Contractor';
      case 'staff':
      default:
        return designation?.isNotEmpty == true ? designation! : 'Employee';
    }
  }
}
