import 'dart:async';
import 'dart:convert';
import 'dart:ui';

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';

import 'company_location_settings_view.dart';
import 'company_payroll_view.dart';
import 'company_reports_view.dart';
import '../../sales/data/sales_service.dart';
import '../../sales/presentation/company_sales_view.dart';
import '../../subscription/data/subscription_model.dart';
import '../../subscription/data/subscription_service.dart';
import '../../subscription/presentation/company_subscription_view.dart';

import '../../../app/app_config.dart';
import '../../../core/navigation/bottom_nav_customizer.dart';
import '../../../core/navigation/role_menu_registry.dart';
import '../../../core/network/connectivity_service.dart';
import '../../../core/theme/celadon_colors.dart';
import '../../../core/utils/avatar_decode_cache.dart';
import '../../../core/widgets/brand_logo.dart';
import '../../../core/widgets/regen_page_header.dart';
import '../../attendance/data/attendance_model.dart';
import '../../attendance/data/attendance_service.dart';
import '../../attendance/data/work_schedule_model.dart';
import '../../auth/data/auth_service.dart';
import '../../auth/data/user_model.dart';
import '../../auth/presentation/email_update_dialog.dart';
import '../../../core/storage/session_storage.dart';
import '../../calendar/data/holiday_model.dart';
import '../../calendar/data/leave_service.dart';
import '../../calendar/presentation/widgets/calendar_item_detail_dialog.dart';
import '../../dashboard/data/dashboard_service.dart';
import '../../dashboard/data/leave_model.dart';
import '../../dashboard/presentation/dashboard_navigation.dart';
import '../../messenger/data/communication_coordinator.dart';
import '../../messenger/presentation/messenger_view.dart';
import '../../notifications/data/notification_model.dart';
import '../../notifications/data/notification_service.dart';
import '../../notifications/data/notification_store.dart';
import '../../policies/data/policy_service.dart';
import '../../policies/presentation/company_policy_view.dart';
import '../../wfh/presentation/wfh_company_screen.dart';
import '../../profile/data/profile_service.dart';
import '../../profile/presentation/app_info_about_view.dart';
import '../../profile/presentation/help_support_view.dart';
import '../../tasks/data/task_model.dart';
import '../../tasks/presentation/tasks_view.dart';
import '../data/company_model.dart';
import 'add_employee_view.dart';

/// True Frosted Glassmorphism Company Workspace matching User Reference Mockups:
/// - Photorealistic Corporate Dark Office Background with daylight, desks, indoor plants & bokeh blur
/// - True Frosted Glass Container Cards (BackdropFilter blur 16-18px, translucent emerald gradient, thin glowing borders)
/// - Screen 1: Dashboard with 4 Dynamic Stat Cards (Total Employees, Present Today, On Leave, Absent),
///   Weekly Attendance Bar Chart with glowing neon gradient columns, and Quick Operations bar.
/// - Screen 2: Employees Directory ("Manage your team") with real-time search, active/on-leave/inactive filter chips,
///   and + Add Employee action with backend API registration.
/// - Screen 3: Attendance Tracker ("Track employee attendance") with interactive month calendar,
///   selected day circle, Today's Attendance progress bar, and real-time daily log roster.
/// - Screen 4: Leave Management ("Manage leave requests") with filter chips (All, Pending, Approved, Rejected)
///   and instant Approve/Reject actions wired to backend APIs.
/// - Screen 5: Profile & Company Workspace with segmented views: Company Information (with 5m Geofence rule),
///   My Profile (with avatar & contact details), and Settings (with confirmation sign-out).
/// - Top Bar: Hamburger menu, ReGen logo, Notifications Bell with unread badge, and User Avatar.
/// - Modal: Notifications Center ("Stay updated") with category filter chips and dynamic event cards.
/// - Floating Glassmorphic 5-Tab Dock with glowing neon emerald active pill.
/// - 100% Dynamic data backed by live ReGen MongoDB APIs. Zero hardcoded mock numbers.
class CompanyEventModel {
  final String id;
  final String name;
  final String description;
  final String date; // YYYY-MM-DD
  final bool salaryDeduction;

  const CompanyEventModel({
    required this.id,
    required this.name,
    required this.description,
    required this.date,
    this.salaryDeduction = false,
  });

  factory CompanyEventModel.fromJson(Map<String, dynamic> json) {
    return CompanyEventModel(
      id: (json['id'] ?? json['_id'] ?? '').toString(),
      name: (json['name'] ?? json['title'] ?? '').toString(),
      description: (json['description'] ?? '').toString(),
      date: (json['date'] ?? '').toString(),
      salaryDeduction:
          json['salaryDeduction'] == true || json['isSalaryDeducted'] == true,
    );
  }

  Map<String, dynamic> toJson() => {
    'id': id,
    'name': name,
    'description': description,
    'date': date,
    'salaryDeduction': salaryDeduction,
  };
}

class CompanyDashboardView extends StatefulWidget {
  final UserModel user;
  final VoidCallback? onBack;
  final VoidCallback? onOpenDrawer;
  final VoidCallback? onLogout;
  final void Function(int tabIndex)? onNavigateToTab;
  final void Function(UserModel updatedUser)? onUserUpdated;
  final DashboardService? dashboardService;
  final AuthService? authService;

  const CompanyDashboardView({
    super.key,
    required this.user,
    this.onBack,
    this.onOpenDrawer,
    this.onLogout,
    this.onNavigateToTab,
    this.onUserUpdated,
    this.dashboardService,
    this.authService,
  });

  @override
  State<CompanyDashboardView> createState() => _CompanyDashboardViewState();
}

class _CompanyDashboardViewState extends State<CompanyDashboardView> {
  final GlobalKey<ScaffoldState> _scaffoldKey = GlobalKey<ScaffoldState>();
  late final DashboardService _dashboardService;
  late final AuthService _authService;
  final AttendanceService _attendanceService = AttendanceService();

  int _selectedBottomTab = 0; // Active bottom nav slot index (0..4)
  static List<String> get _defaultCompanySlots => RoleMenuRegistry.companyPages
      .where((p) => p.isDefaultBottomNav)
      .map((p) => p.id)
      .toList();
  List<String> _bottomNavSlots = List<String>.from(
    RoleMenuRegistry.companyPages
        .where((p) => p.isDefaultBottomNav)
        .map((p) => p.id),
  );
  final List<GlobalKey> _bottomNavSlotKeys = List.generate(
    5,
    (_) => GlobalKey(),
  );
  String? _overridePageId;
  bool _companyMessengerInChat = false;

  static List<NavShortcutItem> get _companyNavCatalog =>
      RoleMenuRegistry.companyPages.map((p) => p.toNavShortcutItem()).toList();

  NavShortcutItem _companyShortcutForId(String id) {
    return _companyNavCatalog.firstWhere(
      (e) => e.id == id,
      orElse: () => _companyNavCatalog.first,
    );
  }

  String get _activeCompanyPageId =>
      _overridePageId ??
      _bottomNavSlots[_selectedBottomTab.clamp(0, _bottomNavSlots.length - 1)];

  int _selectedProfileSubTab = 0; // 0=Company, 1=My Profile, 2=Settings
  String? _ownerEmailOverride;
  int _selectedEmployeeFilter = 0; // 0=All, 1=Active, 2=On Leave, 3=Inactive
  String _selectedEmployeeRoleFilter =
      'all'; // 'all', 'owner', 'admin', 'staff', 'intern', 'freelancer'
  String _selectedEmployeeDeptFilter = 'all';
  final NotificationService _notificationService = NotificationService();
  List<NotificationModel> _notifications = [];
  int get _unreadNotificationCount => NotificationStore.instance.unreadCount;

  void _onNotifStoreChanged() {
    if (!mounted) return;
    setState(() {
      _notifications = NotificationStore.instance.items.toList();
    });
  }

  int _selectedNotificationFilter =
      0; // 0=All, 1=Unread, 2=Tasks, 3=Leave, 4=Attendance, 5=Messenger

  bool _isLoading = true;
  bool _salesEnabled = false;
  bool _salesSettingsBusy = false;
  SubscriptionStateModel? _subscriptionState;
  String? _errorMessage;
  bool _isSwitchingToSuperAdmin = false;
  String? _companyAvatar;
  bool _isUploadingCompanyAvatar = false;

  CompanyModel? _company;
  List<UserModel> _users = [];
  List<TaskModel> _tasks = [];
  List<AttendanceModel> _attendance = [];
  List<LeaveModel> _leaves = [];
  WorkScheduleModel _workSchedule = const WorkScheduleModel();
  List<HolidayModel> _holidays = [];
  final List<CompanyEventModel> _companyEvents = [];
  final PolicyService _policyService = PolicyService();

  int _selectedYear = DateTime.now().year;
  String _selectedTrendFilter = 'Week'; // 'Week', 'Month', 'Year'
  int _selectedWeekDayIndex = (DateTime.now().weekday - 1).clamp(
    0,
    6,
  ); // 0=Mon, 6=Sun
  int _selectedMonthIndex = DateTime.now().month; // 1=Jan .. 12=Dec
  int _selectedMonthWeekIndex = 0; // 0=Week 1, 1=Week 2, 2=Week 3, 3=Week 4
  String _selectedTrendStatusTab =
      'present'; // 'present', 'absent', 'late', 'leave'
  UserModel? _selectedTrendDetailEmployee;
  int _trendListPaginationCount = 3;
  bool _isTrendViewAll = false;

  DateTime _selectedCalendarDate = DateTime.now();
  DateTime _currentCalendarMonth = DateTime.now();
  String _selectedDayLogFilter =
      'all'; // 'all', 'present', 'absent', 'late', 'leave'
  int _attendanceDayLogPage = 0;
  int _calendarVisibleLogCount = 15;
  int _calendarLastFilteredTotal = 0;
  _DayAttendanceRecord? _selectedEmployeeForDayLog;
  final TextEditingController _employeeSearchController =
      TextEditingController();
  String _employeeSearchQuery = '';
  final TextEditingController _attendanceSearchController =
      TextEditingController();
  String _attendanceSearchQuery = '';
  final TextEditingController _leaveSearchController = TextEditingController();
  String _leaveSearchQuery = '';

  @override
  void initState() {
    super.initState();
    DashboardNavigation.navigateToPage = _navigateToCompanyPage;
    DashboardNavigation.onOpenWfh = _openCompanyWfhScreen;
    if (DashboardNavigation.pendingTargetPage != null) {
      final target = DashboardNavigation.pendingTargetPage!;
      final pendingWfhReq = DashboardNavigation.pendingWfhRequestId;
      final isWfh = DashboardNavigation.pendingWfhSubTab == 'wfh';
      DashboardNavigation.pendingTargetPage = null;
      DashboardNavigation.pendingWfhSubTab = null;
      DashboardNavigation.pendingWfhRequestId = null;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) return;
        _navigateToCompanyPage(target);
        if (isWfh) {
          _openCompanyWfhScreen(pendingWfhReq);
        }
      });
    }
    _dashboardService = widget.dashboardService ?? DashboardService();
    _authService = widget.authService ?? AuthService();
    _notifications = NotificationStore.instance.items.toList();
    NotificationStore.instance.addListener(_onNotifStoreChanged);
    _initRealtimeCommunication(widget.user);
    ConnectivityService.instance.addReconnectListener(_onConnectivityRestored);
    _loadCompanyBottomNavSlots();
    _loadCompanyData();
    SalesService().getSettings(forceRefresh: true).then((s) {
      if (mounted) setState(() => _salesEnabled = s.enabled);
    });
    SubscriptionService().getStatus().then((st) {
      if (mounted) setState(() => _subscriptionState = st);
    }).catchError((_) {});
  }

  void _onConnectivityRestored() {
    if (!mounted) return;
    unawaited(_loadCompanyData());
  }

  Future<void> _initRealtimeCommunication(UserModel user) async {
    await CommunicationCoordinator.instance.initializeForUser(
      user,
      onSessionInvalidated: widget.onLogout != null
          ? () async => widget.onLogout!()
          : null,
    );
  }

  Future<void> _loadCompanyBottomNavSlots() async {
    final validIds = _companyNavCatalog.map((e) => e.id).toSet();
    final loaded = await BottomNavCustomizer.loadSlots(
      roleKey: 'company',
      defaults: _defaultCompanySlots,
      validIds: validIds,
      serverSlots: widget.user.navSlots,
    );
    if (mounted) {
      setState(() {
        _bottomNavSlots = loaded;
      });
    }
  }

  void _openCompanyWfhScreen(String? requestId) {
    if (!mounted) return;
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => WfhCompanyScreen(initialRequestId: requestId),
      ),
    );
  }

  void _navigateToCompanyPage(String pageId) {
    final slotIdx = _bottomNavSlots.indexOf(pageId);
    setState(() {
      if (pageId != 'messenger') {
        _companyMessengerInChat = false;
      }
      if (pageId != 'calendar' || _activeCompanyPageId != 'calendar') {
        _selectedEmployeeForDayLog = null;
        _selectedDayLogFilter = 'all';
        _calendarVisibleLogCount = 15;
      }
      if (pageId == 'settings') {
        _selectedProfileSubTab = 2;
      }
      if (slotIdx != -1) {
        _selectedBottomTab = slotIdx;
        _overridePageId = null;
      } else {
        _overridePageId = pageId;
      }
    });
  }

  @override
  void didUpdateWidget(covariant CompanyDashboardView oldWidget) {
    super.didUpdateWidget(oldWidget);
    final oldUid = oldWidget.user.userId.isNotEmpty
        ? oldWidget.user.userId
        : oldWidget.user.id;
    final newUid = widget.user.userId.isNotEmpty
        ? widget.user.userId
        : widget.user.id;
    if (oldUid != newUid ||
        oldWidget.user.role != widget.user.role ||
        oldWidget.user.token != widget.user.token) {
      _dashboardService = widget.dashboardService ?? DashboardService();
      _authService = widget.authService ?? AuthService();
      _initRealtimeCommunication(widget.user);
      _loadCompanyBottomNavSlots();
      _loadCompanyData();
    }
  }

  @override
  void dispose() {
    if (DashboardNavigation.navigateToPage == _navigateToCompanyPage) {
      DashboardNavigation.navigateToPage = null;
    }
    if (DashboardNavigation.onOpenWfh == _openCompanyWfhScreen) {
      DashboardNavigation.onOpenWfh = null;
    }
    NotificationStore.instance.removeListener(_onNotifStoreChanged);
    ConnectivityService.instance.removeReconnectListener(_onConnectivityRestored);
    _employeeSearchController.dispose();
    _attendanceSearchController.dispose();
    _leaveSearchController.dispose();
    super.dispose();
  }

  Future<void> _loadCompanyData() async {
    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    try {
      final results = await Future.wait([
        _dashboardService.getCompanies(),
        _dashboardService.getUsers(),
        _dashboardService.getTasks(),
        _dashboardService.getAttendance(),
        _dashboardService.getLeaves(),
        _attendanceService.getWorkSchedule(),
        _attendanceService.getHolidays(),
      ]);

      if (mounted) {
        final companies = results[0] as List<CompanyModel>;
        final users = results[1] as List<UserModel>;
        final tasks = results[2] as List<TaskModel>;
        final attendance = results[3] as List<AttendanceModel>;
        final leaves = results[4] as List<LeaveModel>;
        final schedule = results[5] as WorkScheduleModel;
        final allCalendarItems = results[6] as List<HolidayModel>;
        final pureHolidays = allCalendarItems.where((h) => !h.isEvent).toList();
        final persistedEvents = allCalendarItems
            .where((h) => h.isEvent)
            .map(
              (h) => CompanyEventModel(
                id: h.id,
                name: h.name,
                description: h.description ?? '',
                date: h.date,
                salaryDeduction: h.salaryDeduction,
              ),
            )
            .toList();

        CompanyModel? loadedCompany = companies.isNotEmpty ? companies.first : null;
        if (loadedCompany != null) {
          final loc = await _attendanceService.getAttendanceLocation(loadedCompany.id);
          if (loc != null) {
            final lat = loc['latitude'] != null ? double.tryParse(loc['latitude'].toString()) : null;
            final lon = loc['longitude'] != null ? double.tryParse(loc['longitude'].toString()) : null;
            final rad = loc['radius'] != null ? num.tryParse(loc['radius'].toString())?.round() : null;
            loadedCompany = loadedCompany.copyWithLocation(
              latitude: lat,
              longitude: lon,
              radius: rad,
              attendanceAddress: loc['address']?.toString(),
              geolocationEnabled: loc['enabled'] != false,
            );
          }
        }
        if (!mounted) return;

        setState(() {
          _company = loadedCompany;
          _users = users;
          _tasks = tasks;
          _attendance = attendance;
          _leaves = leaves;
          _workSchedule = schedule;
          _holidays = pureHolidays;
          _companyEvents
            ..clear()
            ..addAll(persistedEvents);
          _isLoading = false;
          if (_company != null) {
            final startDt = DateTime(
              _company!.startingYear,
              _company!.startingMonth,
              1,
            );
            if (_currentCalendarMonth.isBefore(startDt)) {
              _currentCalendarMonth = startDt;
            }
            if (_selectedCalendarDate.isBefore(startDt)) {
              _selectedCalendarDate = startDt;
            }
          }
        });

        // Load notifications only if store is not yet populated
        if (NotificationStore.instance.items.isEmpty) {
          final myId = widget.user.userId.isNotEmpty
              ? widget.user.userId
              : widget.user.id;
          if (myId.isNotEmpty) {
            try {
              final notifs = await _notificationService.getUserNotifications(
                myId,
              );
              NotificationStore.instance.setFromList(notifs);
              if (mounted) {
                setState(
                  () => _notifications =
                      NotificationStore.instance.items.toList(),
                );
              }
            } catch (_) {}
          }
        }
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _errorMessage = e.toString();
          _isLoading = false;
        });
      }
    }
  }

  Future<void> _handleSwitchToSuperAdmin() async {
    setState(() => _isSwitchingToSuperAdmin = true);

    try {
      final updatedUser = await _authService.switchToSuperAdmin();
      if (mounted) {
        setState(() => _isSwitchingToSuperAdmin = false);
        widget.onUserUpdated?.call(updatedUser);
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            backgroundColor: CeladonColors.primary,
            content: Text('Switched to Global Super Admin Console'),
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        setState(() => _isSwitchingToSuperAdmin = false);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            backgroundColor: Colors.red,
            content: Text('Failed to switch to Super Admin: $e'),
          ),
        );
      }
    }
  }

  Future<void> _handleUpdateLeaveStatus(
    String id,
    String status, {
    String? remarks,
  }) async {
    try {
      final leaveService = LeaveService();
      await leaveService.updateLeaveStatus(
        id: id,
        status: status,
        remarks: remarks,
      );
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            backgroundColor: status == 'approved'
                ? CeladonColors.primary
                : Colors.red,
            content: Text('Leave request marked as $status!'),
          ),
        );
        _loadCompanyData();
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(backgroundColor: Colors.red, content: Text('Error: $e')),
        );
      }
    }
  }

  void _promptRejectRemarks(String id) {
    final remarksController = TextEditingController();
    showDialog(
      context: context,
      builder: (dCtx) => AlertDialog(
        backgroundColor: CeladonColors.cardBackground,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: const BorderSide(color: CeladonColors.border),
        ),
        title: const Text(
          'Decline Leave Request',
          style: TextStyle(
            color: CeladonColors.textPrimary,
            fontWeight: FontWeight.w700,
            fontSize: 16,
          ),
        ),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Enter optional remarks or reason for declining this request:',
              style: TextStyle(
                color: CeladonColors.textSecondary,
                fontSize: 13,
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: remarksController,
              maxLines: 3,
              style: const TextStyle(
                color: CeladonColors.textPrimary,
                fontSize: 13,
              ),
              decoration: InputDecoration(
                hintText:
                    'e.g. Critical project deadline, please reschedule...',
                hintStyle: const TextStyle(
                  color: CeladonColors.textMuted,
                  fontSize: 12,
                ),
                filled: true,
                fillColor: CeladonColors.background,
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(10),
                  borderSide: const BorderSide(color: CeladonColors.border),
                ),
              ),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dCtx),
            child: const Text(
              'Cancel',
              style: TextStyle(color: CeladonColors.textMuted),
            ),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: CeladonColors.error,
            ),
            onPressed: () {
              Navigator.pop(dCtx);
              _handleUpdateLeaveStatus(
                id,
                'rejected',
                remarks: remarksController.text.trim(),
              );
            },
            child: const Text(
              'Decline',
              style: TextStyle(
                color: Colors.white,
                fontWeight: FontWeight.bold,
              ),
            ),
          ),
        ],
      ),
    );
  }

  void _confirmLogout() {
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: CeladonColors.cardBackground,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(24),
          side: const BorderSide(color: CeladonColors.border),
        ),
        title: const Text(
          'Sign Out',
          style: TextStyle(
            color: CeladonColors.textPrimary,
            fontWeight: FontWeight.w800,
          ),
        ),
        content: const Text(
          'Are you sure you want to sign out of the Company Workspace?',
          style: TextStyle(color: CeladonColors.textSecondary),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text(
              'Cancel',
              style: TextStyle(color: CeladonColors.textMuted),
            ),
          ),
          ElevatedButton(
            onPressed: () {
              Navigator.pop(ctx);
              widget.onLogout?.call();
            },
            style: ElevatedButton.styleFrom(
              backgroundColor: const Color(0xFFDC4C4C),
              foregroundColor: Colors.white,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12),
              ),
            ),
            child: const Text('Sign Out'),
          ),
        ],
      ),
    );
  }

  bool _isStaffEmployee(UserModel u) {
    final r = u.role.toLowerCase().trim();
    return r != 'owner' && r != 'admin' && r != 'param';
  }

  List<UserModel> get _allNonAdminEmployees {
    return _users.where(_isStaffEmployee).toList();
  }

  int get _departmentCount {
    final staff = _allNonAdminEmployees.isNotEmpty
        ? _allNonAdminEmployees
        : _users;
    final depts = staff
        .map((u) => u.department?.trim())
        .where((d) => d != null && d.isNotEmpty)
        .toSet();
    return depts.isEmpty ? 1 : depts.length;
  }

  int get _activeTasksCount {
    return _tasks.where((t) => t.status.toLowerCase() != 'completed').length;
  }

  // Company starting year strictly computed from live MongoDB
  int get _companyStartingYear {
    if (_company != null) {
      return _company!.startingYear;
    }
    int start = DateTime.now().year;
    final staff = _allNonAdminEmployees.isNotEmpty
        ? _allNonAdminEmployees
        : _users;
    for (final u in staff) {
      final yr = u.joinedDate.year;
      if (yr >= 1990 && yr < start) {
        start = yr;
      }
    }
    return start <= DateTime.now().year ? start : DateTime.now().year;
  }

  // Company starting month strictly computed from live MongoDB
  int get _companyStartingMonth {
    if (_company != null) {
      return _company!.startingMonth;
    }
    int minM = 12;
    final staff = _allNonAdminEmployees.isNotEmpty
        ? _allNonAdminEmployees
        : _users;
    for (final u in staff) {
      if (u.joinedDate.year == _companyStartingYear &&
          u.joinedDate.month < minM) {
        minM = u.joinedDate.month;
      }
    }
    for (final a in _attendance) {
      if (a.date.startsWith('$_companyStartingYear-')) {
        final parts = a.date.split('-');
        if (parts.length >= 2) {
          final m = int.tryParse(parts[1]) ?? 12;
          if (m < minM) minM = m;
        }
      }
    }
    return minM <= 12 ? minM : 1;
  }

  // Dynamic monthly staff accumulation:
  // "if one employee joined on june means then consider that one employee after addition of next employee then consider the next one"
  List<UserModel> _getStaffActiveInMonth(int year, int month) {
    final staff = _allNonAdminEmployees.isNotEmpty
        ? _allNonAdminEmployees
        : _users;
    final list = staff.where((u) {
      final j = u.joinedDate;
      if (j.year < year) return true;
      if (j.year == year && j.month <= month) return true;
      return false;
    }).toList();
    return list;
  }

  List<int> get _availableYears {
    final cur = DateTime.now().year;
    final start = _companyStartingYear <= cur ? _companyStartingYear : cur;
    final list = <int>[];
    for (int y = cur; y >= start; y--) {
      list.add(y);
    }
    return list.isNotEmpty ? list : [cur];
  }

  bool get _isCurrentYear => _selectedYear == DateTime.now().year;

  // Active employees in selectedYear (joined on or before selectedYear, excluding owner/admin)
  List<UserModel> get _employeesInSelectedYear {
    final staff = _allNonAdminEmployees;
    final list = staff
        .where((u) => u.joinedDate.year <= _selectedYear)
        .toList();
    return list;
  }

  int get _totalStaffInYear => _employeesInSelectedYear.length;

  // Joined strictly in selectedYear (excluding owner/admin)
  int get _joinedInSelectedYear {
    final staff = _allNonAdminEmployees;
    return staff.where((u) => u.joinedDate.year == _selectedYear).length;
  }

  int get _departmentCountInYear {
    final depts = _employeesInSelectedYear
        .map((u) => u.department)
        .where((d) => d != null && d.isNotEmpty)
        .toSet();
    if (depts.isNotEmpty) return depts.length;
    return _departmentCount;
  }

  // Today's attendance logs from MongoDB (strictly staff employees, excluding owner/admin)
  List<AttendanceModel> get _todayAttendanceLogs {
    final now = DateTime.now();
    final todayStr =
        '${now.year}-${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')}';
    final nonAdminIds = _allNonAdminEmployees
        .map((u) => u.userId.toLowerCase())
        .toSet();
    final nonAdminUsernames = _allNonAdminEmployees
        .map((u) => u.username.toLowerCase())
        .toSet();
    return _attendance.where((a) {
      bool isToday = a.date.startsWith(todayStr);
      if (!isToday) {
        final parsed = DateTime.tryParse(a.date);
        if (parsed != null &&
            parsed.year == now.year &&
            parsed.month == now.month &&
            parsed.day == now.day) {
          isToday = true;
        }
      }
      if (!isToday) return false;
      if (_allNonAdminEmployees.isEmpty) return true;
      final uid = a.userId.toLowerCase();
      return nonAdminIds.contains(uid) || nonAdminUsernames.contains(uid);
    }).toList();
  }

  int get _todayPresentCount {
    final logs = _todayAttendanceLogs;
    if (logs.isEmpty) return 0;
    return logs.where((a) {
      final st = a.status.toLowerCase();
      return st == 'present' || st == 'late';
    }).length;
  }

  int get _todayLateCount {
    return _todayAttendanceLogs
        .where((a) => a.status.toLowerCase() == 'late')
        .length;
  }

  int get _todayLeaveAndHalfDayCount {
    final now = DateTime.now();
    final todayStr =
        '${now.year}-${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')}';
    final leavesToday = _leaves
        .where((l) => l.isApproved && l.coversDate(todayStr))
        .length;
    final halfDaysToday = _todayAttendanceLogs
        .where((a) => a.status.toLowerCase() == 'half_day')
        .length;
    return leavesToday + halfDaysToday;
  }

  int get _todayAbsentCount {
    final total = _totalStaffInYear;
    final present = _todayPresentCount;
    final onLeave = _todayLeaveAndHalfDayCount;
    return (total - present - onLeave).clamp(0, total);
  }

  int get _todayAttendancePct {
    final total = _totalStaffInYear;
    if (total == 0) return 0;
    return ((_todayPresentCount / total) * 100).round();
  }

  // Annual calculations for past year
  List<AttendanceModel> get _yearAttendanceLogs {
    final prefix = '$_selectedYear-';
    return _attendance.where((a) => a.date.startsWith(prefix)).toList();
  }

  int get _yearAttendedCount {
    return _yearAttendanceLogs.where((a) {
      final st = a.status.toLowerCase();
      return st == 'present' || st == 'late' || st == 'half_day';
    }).length;
  }

  int get _yearLateCount {
    return _yearAttendanceLogs
        .where((a) => a.status.toLowerCase() == 'late')
        .length;
  }

  int get _yearLeaveCount {
    return _leaves
        .where((l) => l.isApproved && l.startDate.startsWith('$_selectedYear-'))
        .length;
  }

  int get _yearAbsentCount {
    final total = _totalStaffInYear * 200;
    return (total - _yearAttendedCount).clamp(0, total);
  }

  int get _yearAttendanceRate {
    final totalPossible = _totalStaffInYear * 200;
    if (totalPossible <= 0) return 0;
    return ((_yearAttendedCount / totalPossible) * 100).round().clamp(0, 100);
  }

  bool _isCompanyLeave(DateTime date) {
    // Approved personal employee leaves are individual and must NOT paint the company calendar or dashboard violet.
    // Only Holidays added via "Add Holiday" represent company leaves.
    return false;
  }

  bool _isAttendanceLate(AttendanceModel att, WorkScheduleModel schedule) {
    if (att.status.toLowerCase() == 'late') return true;
    final checkInStr = att.checkIn;
    if (checkInStr == null || checkInStr.isEmpty) return false;

    final targetTimeStr = schedule.checkInTime.isNotEmpty
        ? schedule.checkInTime
        : '09:30';
    final targetParts = targetTimeStr.trim().split(':');
    final targetH = int.tryParse(targetParts[0]) ?? 9;
    final targetM = (targetParts.length > 1)
        ? (int.tryParse(targetParts[1]) ?? 30)
        : 30;

    final dt = DateTime.tryParse(checkInStr);
    if (dt != null) {
      if (dt.hour > targetH || (dt.hour == targetH && dt.minute > targetM)) {
        return true;
      }
      return false;
    }

    final clean = checkInStr.trim().toUpperCase();
    final isPM = clean.contains('PM');
    final isAM = clean.contains('AM');
    final numeric = clean.replaceAll(RegExp(r'[^0-9:]'), '');
    final parts = numeric.split(':');
    if (parts.isNotEmpty) {
      int h = int.tryParse(parts[0]) ?? 0;
      final m = (parts.length > 1) ? (int.tryParse(parts[1]) ?? 0) : 0;
      if (isPM && h < 12) h += 12;
      if (isAM && h == 12) h = 0;
      if (h > targetH || (h == targetH && m > targetM)) {
        return true;
      }
    }
    return false;
  }

  bool _isNonWorkingDay(DateTime date) {
    return _workSchedule.isWeeklyOff(date);
  }

  bool _isHoliday(DateTime date) {
    final dStr =
        '${date.year}-${date.month.toString().padLeft(2, '0')}-${date.day.toString().padLeft(2, '0')}';
    return _holidays.any((h) => h.date == dStr || h.date.startsWith(dStr));
  }

  List<HolidayModel> _getHolidaysOnDate(DateTime date) {
    final dStr =
        '${date.year}-${date.month.toString().padLeft(2, '0')}-${date.day.toString().padLeft(2, '0')}';
    final seenIds = <String>{};
    final result = <HolidayModel>[];
    for (final h in _holidays) {
      if (h.date == dStr || h.date.startsWith(dStr)) {
        final key = h.id.isNotEmpty ? h.id : '${h.name}_${h.date}';
        if (seenIds.add(key)) {
          result.add(h);
        }
      }
    }
    return result;
  }

  bool _isCompanyEvent(DateTime date) {
    return _getCompanyEventsOnDate(date).isNotEmpty;
  }

  List<CompanyEventModel> _getCompanyEventsOnDate(DateTime date) {
    final dStr =
        '${date.year}-${date.month.toString().padLeft(2, '0')}-${date.day.toString().padLeft(2, '0')}';
    final seenIds = <String>{};
    final result = <CompanyEventModel>[];
    for (final e in _companyEvents) {
      if (e.date == dStr || e.date.startsWith(dStr)) {
        final key = e.id.isNotEmpty ? e.id : '${e.name}_${e.date}';
        if (seenIds.add(key)) {
          result.add(e);
        }
      }
    }
    return result;
  }

  bool _isNonWorkingOrLeave(DateTime date) {
    // If company event, it is treated as a normal working day
    if (_isCompanyEvent(date)) return false;
    return _isNonWorkingDay(date) || _isHoliday(date);
  }

  List<UserModel> _getBirthdayEmployees(DateTime date) {
    return _allNonAdminEmployees.where((u) {
      if (u.dateOfBirth == null || u.dateOfBirth!.isEmpty) return false;
      try {
        final dob = DateTime.parse(u.dateOfBirth!);
        return dob.month == date.month && dob.day == date.day;
      } catch (_) {
        return false;
      }
    }).toList();
  }

  // 1. Week Trend Data: 7 days (Mon-Sun) with dynamic staff count (strictly non-admin)
  List<Map<String, dynamic>> get _weekTrendDays {
    final days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    final now = DateTime.now();
    final todayMidnight = DateTime(now.year, now.month, now.day);
    final dayOfWeek = (now.weekday - 1); // 0=Mon, 6=Sun
    final monday = DateTime(now.year, now.month, now.day - dayOfWeek);

    final nonAdminIds = _allNonAdminEmployees
        .map((u) => u.userId.toLowerCase())
        .toSet();
    final nonAdminUsernames = _allNonAdminEmployees
        .map((u) => u.username.toLowerCase())
        .toSet();

    final result = <Map<String, dynamic>>[];
    for (int i = 0; i < 7; i++) {
      final date = monday.add(Duration(days: i));
      final targetMidnight = DateTime(date.year, date.month, date.day);
      final isFuture = targetMidnight.isAfter(todayMidnight);
      final isToday = targetMidnight.isAtSameMomentAs(todayMidnight);
      final isLeaveOrOff = _isNonWorkingOrLeave(date);
      final dateStr =
          '${date.year}-${date.month.toString().padLeft(2, '0')}-${date.day.toString().padLeft(2, '0')}';
      final staffList = _getStaffActiveInMonth(date.year, date.month);
      final totalStaff = staffList.isNotEmpty
          ? staffList.length
          : (_totalStaffInYear > 0 ? _totalStaffInYear : 1);

      final dayLogs = _attendance.where((a) {
        final matches =
            a.date.startsWith(dateStr) ||
            (DateTime.tryParse(a.date)?.toIso8601String().startsWith(dateStr) ??
                false);
        if (!matches) return false;
        if (_allNonAdminEmployees.isEmpty) return true;
        final uid = a.userId.toLowerCase();
        return nonAdminIds.contains(uid) || nonAdminUsernames.contains(uid);
      }).toList();

      final lateCount = dayLogs
          .where((a) => _isAttendanceLate(a, _workSchedule))
          .length;
      final presentCount = dayLogs.where((a) {
        final st = a.status.toLowerCase();
        if (st == 'absent') return false;
        return !_isAttendanceLate(a, _workSchedule);
      }).length;
      final leaveCount = _leaves.where((l) {
        if (!_isQualifyingApprovedLeave(l) || !l.coversDate(dateStr)) {
          return false;
        }
        if (_allNonAdminEmployees.isEmpty) return true;
        final uid = l.userId.toLowerCase();
        return nonAdminIds.contains(uid) || nonAdminUsernames.contains(uid);
      }).length;

      // Real Data: "search for that data on that date . if data was not there that is future then dont give any data."
      // Do not mark absent early in the day before the company's checkOutTime cutoff.
      final bool hasRealAttendance = dayLogs.isNotEmpty;
      final bool beforeCutoff = _isTodayBeforeWorkCutoff(date);
      final int absentCount;
      if (isFuture || isLeaveOrOff || !hasRealAttendance || beforeCutoff) {
        absentCount = 0;
      } else {
        absentCount = (totalStaff - presentCount - lateCount - leaveCount)
            .clamp(0, totalStaff);
      }
      final rate = (isFuture || isLeaveOrOff || !hasRealAttendance)
          ? 0.0
          : ((presentCount / totalStaff) * 100.0).clamp(0.0, 100.0);

      result.add({
        'dayName': days[i],
        'date': date,
        'dateStr': dateStr,
        'present': presentCount,
        'late': lateCount,
        'absent': absentCount,
        'leave': leaveCount,
        'rate': rate,
        'isFuture': isFuture,
        'isToday': isToday,
        'logs': dayLogs,
        'staffList': staffList,
      });
    }
    return result;
  }

  int? _extractDayPart(String dateStr) {
    if (dateStr.isEmpty) return null;
    final dt = DateTime.tryParse(dateStr);
    if (dt != null) return dt.day;
    final parts = dateStr.split('-');
    if (parts.length >= 3) {
      final match = RegExp(r'^\d+').firstMatch(parts[2]);
      if (match != null) return int.tryParse(match.group(0)!);
    }
    return null;
  }

  bool _isAttendanceInMonthRange(
    AttendanceModel a,
    int year,
    int month,
    int startDay,
    int endDay,
  ) {
    final dt = DateTime.tryParse(a.date);
    if (dt != null) {
      return dt.year == year &&
          dt.month == month &&
          dt.day >= startDay &&
          dt.day <= endDay;
    }
    final mStr = month.toString().padLeft(2, '0');
    if (!a.date.startsWith('$year-$mStr-')) return false;
    final day = _extractDayPart(a.date);
    return day != null && day >= startDay && day <= endDay;
  }

  // 2. Month Trend Data: 4 weeks of the selected month in selectedYear
  List<Map<String, dynamic>> get _monthTrendWeeks {
    final targetMonth = _selectedMonthIndex.clamp(1, 12);
    final daysInMonth = DateTime(_selectedYear, targetMonth + 1, 0).day;
    final staffList = _getStaffActiveInMonth(_selectedYear, targetMonth);
    final totalStaff = staffList.isNotEmpty
        ? staffList.length
        : (_totalStaffInYear > 0 ? _totalStaffInYear : 1);

    final nonAdminIds = _allNonAdminEmployees
        .map((u) => u.userId.toLowerCase())
        .toSet();
    final nonAdminUsernames = _allNonAdminEmployees
        .map((u) => u.username.toLowerCase())
        .toSet();

    final weeks = [
      {'name': 'Week 1', 'start': 1, 'end': 7},
      {'name': 'Week 2', 'start': 8, 'end': 14},
      {'name': 'Week 3', 'start': 15, 'end': 21},
      {'name': 'Week 4', 'start': 22, 'end': daysInMonth},
    ];

    final result = <Map<String, dynamic>>[];
    final mStr = targetMonth.toString().padLeft(2, '0');

    for (final w in weeks) {
      final start = w['start'] as int;
      final end = w['end'] as int;
      final weekLogs = _attendance.where((a) {
        if (!_isAttendanceInMonthRange(
          a,
          _selectedYear,
          targetMonth,
          start,
          end,
        )) {
          return false;
        }
        if (_allNonAdminEmployees.isEmpty) return true;
        final uid = a.userId.toLowerCase();
        return nonAdminIds.contains(uid) || nonAdminUsernames.contains(uid);
      }).toList();

      final present = weekLogs
          .where((a) => a.status.toLowerCase() == 'present')
          .length;
      final late = weekLogs
          .where((a) => a.status.toLowerCase() == 'late')
          .length;
      final attended = present + late;

      final weekLeaveCount = _leaves.where((l) {
        if (!_isQualifyingApprovedLeave(l)) return false;
        if (_allNonAdminEmployees.isNotEmpty) {
          final uid = l.userId.toLowerCase();
          if (!nonAdminIds.contains(uid) && !nonAdminUsernames.contains(uid)) {
            return false;
          }
        }
        for (int d = start; d <= end; d++) {
          final dStr = '$_selectedYear-$mStr-${d.toString().padLeft(2, '0')}';
          if (l.coversDate(dStr)) return true;
        }
        return false;
      }).length;

      final now = DateTime.now();
      final todayMidnight = DateTime(now.year, now.month, now.day);
      final weekStartDt = DateTime(_selectedYear, targetMonth, start);
      final isFutureWeek = weekStartDt.isAfter(todayMidnight);

      // Real Data: "search for all present,absent,late,leave and update if it is from future upcoming week like give"
      // If week is in the future AND has no logs, don't generate mock absent data!
      final int absent;
      final double rate;
      if (isFutureWeek && weekLogs.isEmpty) {
        absent = 0;
        rate = 0.0;
      } else if (weekLogs.isEmpty &&
          weekLeaveCount == 0 &&
          weekStartDt.isBefore(todayMidnight)) {
        absent = 0;
        rate = 0.0;
      } else {
        final effectiveWorkingDays = <int>{};
        for (int d = start; d <= end; d++) {
          final dt = DateTime(_selectedYear, targetMonth, d);
          if (dt.isAfter(todayMidnight)) continue; // Future upcoming day
          if (!_isNonWorkingOrLeave(dt)) {
            effectiveWorkingDays.add(d);
          }
        }
        final numWorkingDays = effectiveWorkingDays.isNotEmpty
            ? effectiveWorkingDays.length
            : 1;
        final possible = totalStaff * numWorkingDays;
        absent = (possible - attended - weekLeaveCount).clamp(0, possible);
        rate = possible > 0
            ? ((attended / possible) * 100.0).clamp(0.0, 100.0)
            : 0.0;
      }

      result.add({
        'name': w['name'],
        'start': start,
        'end': end,
        'month': targetMonth,
        'monthName': _getMonthName(targetMonth),
        'present': present,
        'late': late,
        'absent': absent,
        'leave': weekLeaveCount,
        'rate': rate,
        'logs': weekLogs,
        'staffList': staffList,
      });
    }
    return result;
  }

  // 3. Year Trend Data: Months for selectedYear
  // Starts from company starting month if selectedYear is company starting year!
  List<Map<String, dynamic>> get _yearTrendMonths {
    const months = [
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'May',
      'Jun',
      'Jul',
      'Aug',
      'Sep',
      'Oct',
      'Nov',
      'Dec',
    ];
    final result = <Map<String, dynamic>>[];

    // If selectedYear is company starting year, starts from company starting month!
    final startMonth = (_selectedYear == _companyStartingYear)
        ? _companyStartingMonth
        : 1;

    final nonAdminIds = _allNonAdminEmployees
        .map((u) => u.userId.toLowerCase())
        .toSet();
    final nonAdminUsernames = _allNonAdminEmployees
        .map((u) => u.username.toLowerCase())
        .toSet();

    for (int m = startMonth; m <= 12; m++) {
      final mPrefix = '$_selectedYear-${m.toString().padLeft(2, '0')}';
      final mLogs = _attendance.where((a) {
        if (!a.date.startsWith(mPrefix)) return false;
        if (_allNonAdminEmployees.isNotEmpty) {
          final uid = a.userId.toLowerCase();
          if (!nonAdminIds.contains(uid) && !nonAdminUsernames.contains(uid)) {
            return false;
          }
        }
        final st = a.status.toLowerCase();
        return st == 'present' || st == 'late' || st == 'half_day';
      }).toList();

      final attended = mLogs.length;

      // Dynamic staff count for this specific month based on join date:
      // "if one employee joined on june means then consider that one employee after addition of next employee then consider the next one"
      final staffList = _getStaffActiveInMonth(_selectedYear, m);
      final staffCount = staffList.isNotEmpty
          ? staffList.length
          : (_totalStaffInYear > 0 ? _totalStaffInYear : 1);

      final dateSet = mLogs.map((a) => a.date).toSet();
      final workingDays = dateSet.isNotEmpty ? dateSet.length : 20;
      final possible = staffCount * workingDays;
      final rate = (attended > 0 && possible > 0)
          ? ((attended / possible) * 100.0).clamp(0.0, 100.0)
          : 0.0;

      result.add({
        'name': months[m - 1],
        'month': m,
        'rate': rate,
        'attended': attended,
        'staffCount': staffCount,
        'staffList': staffList,
        'logs': mLogs,
      });
    }
    return result;
  }

  bool _isTodayBeforeWorkCutoff(DateTime date) {
    final now = DateTime.now();
    if (date.year != now.year ||
        date.month != now.month ||
        date.day != now.day) {
      return false;
    }
    final parts = _workSchedule.checkOutTime.trim().split(':');
    final h = int.tryParse(parts.isNotEmpty ? parts[0] : '') ?? 18;
    final m = int.tryParse(parts.length > 1 ? parts[1] : '') ?? 30;
    final cutoffMins = (h * 60) + m;
    final nowMins = (now.hour * 60) + now.minute;
    return nowMins < cutoffMins;
  }

  bool _isQualifyingApprovedLeave(LeaveModel l) {
    return l.isApproved;
  }

  List<double> get _currentTrendRates {
    if (_selectedTrendFilter == 'Week') {
      return _weekTrendDays.map((d) => d['rate'] as double).toList();
    }
    if (_selectedTrendFilter == 'Month') {
      return _monthTrendWeeks.map((w) => w['rate'] as double).toList();
    }
    return _yearTrendMonths.map((m) => m['rate'] as double).toList();
  }

  List<String> get _currentTrendLabels {
    if (_selectedTrendFilter == 'Week') {
      return _weekTrendDays.map((d) => d['dayName'] as String).toList();
    }
    if (_selectedTrendFilter == 'Month') {
      return _monthTrendWeeks.map((w) => w['name'] as String).toList();
    }
    return _yearTrendMonths.map((m) => m['name'] as String).toList();
  }

  void _showTrendFilterPicker() {
    showModalBottomSheet(
      context: context,
      backgroundColor: CeladonColors.cardBackground,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(22)),
      ),
      builder: (ctx) {
        final options = [
          {'title': 'Week', 'desc': 'Day-by-day analysis (Mon - Sun)'},
          {
            'title': 'Month',
            'desc': 'Monthly attendance distribution for $_selectedYear',
          },
          {'title': 'Year', 'desc': 'Annual workforce performance overview'},
        ];
        return SafeArea(
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Text(
                  'Select Trend View',
                  style: TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w800,
                    color: CeladonColors.textPrimary,
                  ),
                ),
                const SizedBox(height: 12),
                ...options.map((opt) {
                  final t = opt['title'] as String;
                  final d = opt['desc'] as String;
                  final isSelected = t == _selectedTrendFilter;
                  return ListTile(
                    contentPadding: EdgeInsets.zero,
                    title: Text(
                      t,
                      style: TextStyle(
                        fontSize: 15,
                        fontWeight: isSelected
                            ? FontWeight.w800
                            : FontWeight.w600,
                        color: isSelected
                            ? CeladonColors.primary
                            : CeladonColors.textPrimary,
                      ),
                    ),
                    subtitle: Text(
                      d,
                      style: const TextStyle(
                        fontSize: 11,
                        color: CeladonColors.textSecondary,
                      ),
                    ),
                    trailing: isSelected
                        ? const Icon(
                            Icons.check_rounded,
                            color: CeladonColors.primary,
                          )
                        : null,
                    onTap: () {
                      Navigator.pop(ctx);
                      setState(() => _selectedTrendFilter = t);
                    },
                  );
                }),
              ],
            ),
          ),
        );
      },
    );
  }

  Map<String, dynamic> _getEmployeeWeekAttendanceStats(
    UserModel emp,
    int targetMonth,
    int startDay,
    int endDay,
  ) {
    final uid = (emp.userId.isNotEmpty ? emp.userId : emp.id).toLowerCase();
    final uname = emp.username.toLowerCase();
    final mStr = targetMonth.toString().padLeft(2, '0');

    final empLogs = _attendance.where((a) {
      if (!_isAttendanceInMonthRange(
        a,
        _selectedYear,
        targetMonth,
        startDay,
        endDay,
      )) {
        return false;
      }
      final aUid = a.userId.toLowerCase();
      return aUid == uid || aUid == uname;
    }).toList();

    int presentDays = 0;
    int lateDays = 0;
    for (final l in empLogs) {
      final st = l.status.toLowerCase();
      if (st == 'present') {
        presentDays++;
      } else if (st == 'late') {
        lateDays++;
      } else if (st == 'half_day') {
        presentDays++;
      }
    }

    int leaveDays = 0;
    for (int d = startDay; d <= endDay; d++) {
      final dStr = '$_selectedYear-$mStr-${d.toString().padLeft(2, '0')}';
      if (_leaves.any(
        (l) =>
            l.isApproved &&
            l.coversDate(dStr) &&
            (l.userId.toLowerCase() == uid || l.userId.toLowerCase() == uname),
      )) {
        leaveDays++;
      }
    }

    final totalAttended = presentDays + lateDays;
    return {
      'presentDays': presentDays,
      'lateDays': lateDays,
      'leaveDays': leaveDays,
      'totalAttended': totalAttended,
      'logs': empLogs,
    };
  }

  Map<String, dynamic> _getEmployeeYearAttendanceStats(UserModel emp) {
    final uid = (emp.userId.isNotEmpty ? emp.userId : emp.id).toLowerCase();
    final uname = emp.username.toLowerCase();

    final empLogs = _attendance.where((a) {
      if (!a.date.startsWith('$_selectedYear-')) return false;
      final aUid = a.userId.toLowerCase();
      return aUid == uid || aUid == uname;
    }).toList();

    int presentDays = 0;
    int lateDays = 0;
    for (final l in empLogs) {
      final st = l.status.toLowerCase();
      if (st == 'present') {
        presentDays++;
      } else if (st == 'late') {
        lateDays++;
      } else if (st == 'half_day') {
        presentDays++;
      }
    }

    final leaveDays = _leaves
        .where(
          (l) =>
              l.isApproved &&
              l.startDate.startsWith('$_selectedYear-') &&
              (l.userId.toLowerCase() == uid ||
                  l.userId.toLowerCase() == uname),
        )
        .length;

    final totalAttended = presentDays + lateDays;
    return {
      'presentDays': presentDays,
      'lateDays': lateDays,
      'leaveDays': leaveDays,
      'totalAttended': totalAttended,
      'logs': empLogs,
    };
  }

  void _showYearPicker() {
    showModalBottomSheet(
      context: context,
      backgroundColor: CeladonColors.cardBackground,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(22)),
      ),
      builder: (ctx) {
        final years = _availableYears;
        return SafeArea(
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Text(
                  'Select Year',
                  style: TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w800,
                    color: CeladonColors.textPrimary,
                  ),
                ),
                const SizedBox(height: 12),
                ...years.map((y) {
                  final isSelected = y == _selectedYear;
                  return ListTile(
                    contentPadding: EdgeInsets.zero,
                    title: Text(
                      '$y',
                      style: TextStyle(
                        fontSize: 15,
                        fontWeight: isSelected
                            ? FontWeight.w800
                            : FontWeight.w600,
                        color: isSelected
                            ? CeladonColors.primary
                            : CeladonColors.textPrimary,
                      ),
                    ),
                    trailing: isSelected
                        ? const Icon(
                            Icons.check_rounded,
                            color: CeladonColors.primary,
                          )
                        : null,
                    onTap: () {
                      Navigator.pop(ctx);
                      setState(() => _selectedYear = y);
                    },
                  );
                }),
              ],
            ),
          ),
        );
      },
    );
  }

  AttendanceModel? _getEmployeeAttendanceOnDate(UserModel emp, String dateStr) {
    final candidates = <String>{
      emp.userId.trim().toLowerCase(),
      emp.id.trim().toLowerCase(),
      emp.username.trim().toLowerCase(),
    }..remove('');
    final targetDate = DateTime.tryParse(dateStr);
    for (final att in _attendance) {
      bool dateMatches = att.date == dateStr || att.date.startsWith(dateStr);
      if (!dateMatches && targetDate != null) {
        final parsed = DateTime.tryParse(att.date);
        if (parsed != null &&
            parsed.year == targetDate.year &&
            parsed.month == targetDate.month &&
            parsed.day == targetDate.day) {
          dateMatches = true;
        }
      }
      if (!dateMatches) continue;
      final aUid = att.userId.trim().toLowerCase();
      if (candidates.contains(aUid)) return att;
    }
    return null;
  }

  String _getMonthName(int month) {
    const months = [
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'May',
      'Jun',
      'Jul',
      'Aug',
      'Sep',
      'Oct',
      'Nov',
      'Dec',
    ];
    return months[(month - 1).clamp(0, 11)];
  }

  AttendanceModel? _getEmployeeTodayAttendance(UserModel emp) {
    final now = DateTime.now();
    final todayStr =
        '${now.year}-${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')}';
    final uid = (emp.userId.isNotEmpty ? emp.userId : emp.id).toLowerCase();
    final uname = emp.username.toLowerCase();
    for (final att in _attendance) {
      final aUid = att.userId.toLowerCase();
      if (aUid != uid && aUid != uname) continue;
      bool isToday = att.date.startsWith(todayStr);
      if (!isToday) {
        final parsed = DateTime.tryParse(att.date);
        if (parsed != null &&
            parsed.year == now.year &&
            parsed.month == now.month &&
            parsed.day == now.day) {
          isToday = true;
        }
      }
      if (isToday) return att;
    }
    return null;
  }

  String _formatHeaderDate(DateTime dt) {
    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const months = [
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'May',
      'Jun',
      'Jul',
      'Aug',
      'Sep',
      'Oct',
      'Nov',
      'Dec',
    ];
    final dayName = days[dt.weekday - 1];
    final monthName = months[dt.month - 1];
    return '$dayName ${dt.day.toString().padLeft(2, '0')} $monthName ${dt.year}';
  }

  String _getMonthYearName(DateTime dt) {
    const months = [
      'January',
      'February',
      'March',
      'April',
      'May',
      'June',
      'July',
      'August',
      'September',
      'October',
      'November',
      'December',
    ];
    return '${months[dt.month - 1]} ${dt.year}';
  }

  @override
  Widget build(BuildContext context) {
    if (_subscriptionState != null && !_subscriptionState!.subscription.isEntitled) {
      return SubscriptionGateOverlay(
        state: _subscriptionState!,
        isCompanyAdmin: true,
        onLogout: widget.onLogout ?? () {},
        onStateUpdated: (updated) {
          if (mounted) {
            setState(() => _subscriptionState = updated);
            _loadCompanyData();
          }
        },
      );
    }

    return PopScope(
      canPop: _overridePageId == null && _activeCompanyPageId == 'home',
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && mounted) {
          _navigateToCompanyPage('home');
        }
      },
      child: Scaffold(
        key: _scaffoldKey,
        backgroundColor: CeladonColors.background,
        drawer: _buildCompanyDrawer(),
        body: SafeArea(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              // Top Common Executive Header (☰, Logo, Bell, Avatar)
              if (_activeCompanyPageId == 'home') _buildTopAppBar(),
              const OfflineStatusBanner(),

              // Tab Content Body
              Expanded(
                child: _isLoading
                    ? _buildLoadingState()
                    : _errorMessage != null
                    ? _buildErrorState()
                    : RefreshIndicator(
                        onRefresh: _loadCompanyData,
                        color: CeladonColors.primary,
                        child: _buildCurrentTabContent(),
                      ),
              ),
            ],
          ),
        ),
        bottomNavigationBar:
            (_overridePageId != null ||
                (_activeCompanyPageId == 'messenger' &&
                    _companyMessengerInChat))
            ? null
            : _buildCompanyBottomNav(),
      ),
    );
  }

  // ---------------------------------------------------------
  // EXECUTIVE COMPANY DRAWER (Matches User Images 1 & 2)
  // ---------------------------------------------------------
  Widget _buildCompanyDrawer() {
    final companyName =
        _company?.name ?? widget.user.companyName ?? 'Company Workspace';
    final displayName = widget.user.name.isNotEmpty
        ? widget.user.name
        : (widget.user.username.isNotEmpty ? widget.user.username : 'Owner');
    final activeStaff = _attendance.length;
    final totalStaff = _allNonAdminEmployees.length;
    final pendingLeavesCount = _leaves.where((l) => l.isPending).length;

    final drawerWidth = (MediaQuery.of(context).size.width * 0.85).clamp(
      290.0,
      360.0,
    );

    return SizedBox(
      width: drawerWidth,
      child: Drawer(
        backgroundColor: CeladonColors.cardBackground,
        elevation: 0,
        child: Container(
          decoration: BoxDecoration(
            color: CeladonColors.cardBackground,
            border: Border(
              right: BorderSide(color: CeladonColors.border, width: 1.0),
            ),
          ),
          child: SafeArea(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                // Drawer Top Bar: Brand + Close (X)
                Padding(
                  padding: const EdgeInsets.fromLTRB(20, 12, 12, 8),
                  child: Row(
                    children: [
                      const BrandLogo(size: 26, borderRadius: 8),
                      const SizedBox(width: 10),
                      const Text(
                        'ReGen',
                        style: TextStyle(
                          fontSize: 19,
                          fontWeight: FontWeight.w800,
                          color: CeladonColors.textPrimary,
                          letterSpacing: -0.3,
                        ),
                      ),
                      const Spacer(),
                      IconButton(
                        icon: const Icon(
                          Icons.close_rounded,
                          color: CeladonColors.textPrimary,
                          size: 24,
                        ),
                        onPressed: () => Navigator.of(context).pop(),
                      ),
                    ],
                  ),
                ),

                // User Profile & Company Banner
                Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 16,
                    vertical: 8,
                  ),
                  child: _buildGlassCard(
                    borderRadius: 18,
                    padding: const EdgeInsets.all(14),
                    child: Row(
                      children: [
                        Container(
                          width: 48,
                          height: 48,
                          decoration: BoxDecoration(
                            shape: BoxShape.circle,
                            color: CeladonColors.primaryLight,
                            border: Border.all(
                              color: CeladonColors.primary,
                              width: 2,
                            ),
                          ),
                          child: Center(
                            child: Text(
                              displayName.isNotEmpty
                                  ? displayName[0].toUpperCase()
                                  : 'A',
                              style: const TextStyle(
                                color: CeladonColors.primary,
                                fontSize: 20,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(width: 14),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Text(
                                displayName,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  fontSize: 16,
                                  fontWeight: FontWeight.w800,
                                  color: CeladonColors.textPrimary,
                                  letterSpacing: -0.2,
                                ),
                              ),
                              const SizedBox(height: 4),
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 8,
                                  vertical: 3,
                                ),
                                decoration: BoxDecoration(
                                  color: CeladonColors.primaryLight,
                                  borderRadius: BorderRadius.circular(6),
                                  border: Border.all(
                                    color: CeladonColors.primary,
                                    width: 1.0,
                                  ),
                                ),
                                child: Text(
                                  '$companyName • Admin',
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.w700,
                                    color: CeladonColors.primary,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                ),

                const SizedBox(height: 6),

                // Section Label
                Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 20,
                    vertical: 6,
                  ),
                  child: Row(
                    children: [
                      Container(
                        width: 6,
                        height: 6,
                        decoration: const BoxDecoration(
                          color: CeladonColors.primary,
                          shape: BoxShape.circle,
                        ),
                      ),
                      const SizedBox(width: 8),
                      const Text(
                        'COMPANY OPERATIONS',
                        style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w800,
                          letterSpacing: 1.2,
                          color: CeladonColors.primary,
                        ),
                      ),
                    ],
                  ),
                ),

                // The Operations List driven dynamically by RoleMenuRegistry
                Expanded(
                  child: SingleChildScrollView(
                    physics: const ClampingScrollPhysics(),
                    padding: const EdgeInsets.symmetric(
                      horizontal: 16,
                      vertical: 6,
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        ...RoleMenuRegistry.companyPages
                            .where((p) =>
                                p.id != 'home' &&
                                p.id != 'profile' &&
                                (_salesEnabled || p.id != 'sales'))
                            .map((item) {
                              String title = item.label;
                              String subtitle = item.subtitle ?? '';
                              VoidCallback onTap = () {
                                Navigator.of(context).pop();
                                _navigateToCompanyPage(item.id);
                              };

                              if (item.id == 'employees') {
                                title = 'Employee Management';
                                subtitle =
                                    '$totalStaff registered team members';
                              } else if (item.id == 'calender') {
                                title = 'Calender';
                                subtitle = '$activeStaff logs recorded';
                              } else if (item.id == 'tasks') {
                                title = 'Tasks';
                                subtitle =
                                    '$_activeTasksCount open tasks in progress';
                                onTap = () {
                                  Navigator.of(context).pop();
                                  final slotIdx = _bottomNavSlots.indexOf(
                                    'tasks',
                                  );
                                  if (slotIdx != -1) {
                                    _navigateToCompanyPage('tasks');
                                  } else {
                                    Navigator.of(context).push(
                                      MaterialPageRoute(
                                        builder: (_) => TasksView(
                                          user: widget.user,
                                          onBack: () =>
                                              Navigator.of(context).pop(),
                                        ),
                                      ),
                                    );
                                  }
                                };
                              } else if (item.id == 'messenger') {
                                title = 'Messenger';
                                subtitle = 'Team chat & direct messages';
                                onTap = () {
                                  Navigator.of(context).pop();
                                  final slotIdx = _bottomNavSlots.indexOf(
                                    'messenger',
                                  );
                                  if (slotIdx != -1) {
                                    _navigateToCompanyPage('messenger');
                                  } else {
                                    Navigator.of(context).push(
                                      MaterialPageRoute(
                                        builder: (_) => MessengerView(
                                          user: widget.user,
                                          onBack: () =>
                                              Navigator.of(context).pop(),
                                        ),
                                      ),
                                    );
                                  }
                                };
                              } else if (item.id == 'leave') {
                                title = 'Leaves & Holidays';
                                subtitle = pendingLeavesCount > 0
                                    ? '$pendingLeavesCount pending • Review approvals'
                                    : 'Review leave approvals & company holidays';
                              } else if (item.id == 'payroll') {
                                title = 'Payroll';
                                subtitle =
                                    'Automated payroll processing & slips';
                                onTap = () {
                                  Navigator.of(context).pop();
                                  if (_bottomNavSlots.contains('payroll')) {
                                    _navigateToCompanyPage('payroll');
                                  } else {
                                    _showPayrollSheet();
                                  }
                                };
                              } else if (item.id == 'sales') {
                                title = 'Sales';
                                subtitle =
                                    'Employee & monthly sales tracking';
                                onTap = () {
                                  Navigator.of(context).pop();
                                  if (_bottomNavSlots.contains('sales')) {
                                    _navigateToCompanyPage('sales');
                                  } else {
                                    Navigator.of(context).push(
                                      MaterialPageRoute(
                                        builder: (_) => const CompanySalesView(),
                                      ),
                                    );
                                  }
                                };
                              } else if (item.id == 'reports') {
                                title = 'Reports';
                                subtitle =
                                    'Workforce analytics & monthly summary';
                                onTap = () {
                                  Navigator.of(context).pop();
                                  if (_bottomNavSlots.contains('reports')) {
                                    _navigateToCompanyPage('reports');
                                  } else {
                                    _showAttendanceReportSheet();
                                  }
                                };
                              } else if (item.id == 'subscription') {
                                title = 'Subscription';
                                subtitle =
                                    'Plan, monthly billing & invoices';
                                onTap = () {
                                  Navigator.of(context).pop();
                                  if (_bottomNavSlots.contains('subscription')) {
                                    _navigateToCompanyPage('subscription');
                                  } else {
                                    Navigator.of(context).push(
                                      MaterialPageRoute(
                                        builder: (_) => const CompanySubscriptionView(),
                                      ),
                                    );
                                  }
                                };
                              } else if (item.id == 'settings') {
                                title = 'Settings';
                                subtitle = 'Company profile & working hours configuration';
                              }

                              return _buildCompanyMenuItem(
                                icon: item.icon,
                                title: title,
                                subtitle: subtitle,
                                onTap: onTap,
                              );
                            }),
                        if (widget.user.canSwitchToSuperAdmin) ...[
                          const SizedBox(height: 10),
                          Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 4),
                            child: _buildSuperAdminSwitchBanner(),
                          ),
                          const SizedBox(height: 6),
                        ],
                      ],
                    ),
                  ),
                ),

                // Bottom Sign Out Button (Bright Solid Red)
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 6, 16, 14),
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(16),
                    child: InkWell(
                      onTap: () {
                        Navigator.of(context).pop();
                        _confirmLogout();
                      },
                      borderRadius: BorderRadius.circular(16),
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 16,
                          vertical: 14,
                        ),
                        decoration: BoxDecoration(
                          color: const Color(0xFFDC4C4C), // Solid Bright Red
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(
                            color: const Color(0xFFEF4444),
                            width: 1.2,
                          ),
                          boxShadow: [
                            BoxShadow(
                              color: const Color(0xFFDC4C4C)
                                  .withValues(alpha: 0.55),
                              blurRadius: 12,
                              offset: const Offset(0, 3),
                            ),
                          ],
                        ),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: const [
                            Icon(
                              Icons.logout_rounded,
                              color: Colors.white,
                              size: 20,
                            ),
                            SizedBox(width: 8),
                            Text(
                              'Sign Out',
                              style: TextStyle(
                                color: Colors.white,
                                fontSize: 14.5,
                                fontWeight: FontWeight.w800,
                                letterSpacing: 0.3,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildCompanyMenuItem({
    required IconData icon,
    required String title,
    String? subtitle,
    required VoidCallback onTap,
    Color? highlightColor,
  }) {
    final accentColor = highlightColor ?? CeladonColors.primary;
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        splashColor: CeladonColors.primary.withValues(alpha: 0.08),
        highlightColor: CeladonColors.primary.withValues(alpha: 0.04),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 10),
          child: Row(
            children: [
              Container(
                width: 38,
                height: 38,
                decoration: BoxDecoration(
                  color: CeladonColors.primaryLight,
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Icon(icon, size: 20, color: accentColor),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Text(
                  title,
                  style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    color: CeladonColors.textPrimary,
                    letterSpacing: -0.1,
                  ),
                ),
              ),
              const Icon(
                Icons.chevron_right_rounded,
                color: Color(0xFF94A3B8),
                size: 20,
              ),
            ],
          ),
        ),
      ),
    );
  }

  void _showPayrollSheet() {
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (pCtx) => CompanyPayrollView(
          embedded: false,
          onBack: () => Navigator.of(pCtx).pop(),
        ),
      ),
    );
  }

  // ---------------------------------------------------------
  // REUSABLE FROSTED GLASS CONTAINER (Matches Login Screen)
  // ---------------------------------------------------------
  Widget _buildGlassCard({
    required Widget child,
    EdgeInsetsGeometry? padding,
    EdgeInsetsGeometry? margin,
    double borderRadius = 24,
    Border? border,
    VoidCallback? onTap,
  }) {
    Widget card = Container(
      padding: padding ?? const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: CeladonColors.cardBackground,
        borderRadius: BorderRadius.circular(borderRadius),
        border: border ?? Border.all(color: CeladonColors.border, width: 1.0),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.04),
            blurRadius: 10,
            offset: const Offset(0, 2),
          ),
        ],
      ),
      child: child,
    );

    if (margin != null) {
      card = Padding(padding: margin, child: card);
    }

    if (onTap != null) {
      card = InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(borderRadius),
        child: card,
      );
    }

    return card;
  }

  // ---------------------------------------------------------
  // TOP COMMON APP BAR (Image 1 Header)
  // ---------------------------------------------------------
  String _pageTitleForCompanyPage(String id) {
    switch (id) {
      case 'employees':
        return 'Employees';
      case 'calender':
        return 'Calendar';
      case 'leave':
        return 'Leave';
      case 'profile':
        return 'Profile';
      case 'tasks':
        return 'Tasks';
      case 'payroll':
        return 'Payroll';
      case 'sales':
        return 'Sales';
      case 'reports':
        return 'Reports';
      case 'subscription':
        return 'Subscription';
      case 'settings':
        return 'Settings';
      default:
        return id.isNotEmpty ? '${id[0].toUpperCase()}${id.substring(1)}' : '';
    }
  }

  Widget _buildTopAppBar() {
    // If not on Home page: Show only Left Arrow redirecting to Home + Page Title
    // (menu, regen heading, notification, and profile avatar show on Home alone)
    if (_activeCompanyPageId != 'home') {
      return Container(
        color: CeladonColors.cardBackground,
        padding: const EdgeInsets.fromLTRB(10, 8, 18, 10),
        child: Row(
          children: [
            InkWell(
              onTap: () => _navigateToCompanyPage('home'),
              borderRadius: BorderRadius.circular(22),
              child: const Padding(
                padding: EdgeInsets.all(8),
                child: Icon(
                  Icons.arrow_back_rounded,
                  color: CeladonColors.textPrimary,
                  size: 24,
                ),
              ),
            ),
            const SizedBox(width: 8),
            Text(
              _pageTitleForCompanyPage(_activeCompanyPageId),
              style: const TextStyle(
                fontSize: 19,
                fontWeight: FontWeight.w800,
                color: CeladonColors.textPrimary,
                letterSpacing: -0.2,
              ),
            ),
          ],
        ),
      );
    }

    final companyName =
        _company?.name ?? widget.user.companyName ?? 'Company Workspace';
    final displayName = widget.user.name.isNotEmpty
        ? widget.user.name
        : (widget.user.username.isNotEmpty ? widget.user.username : 'Owner');

    return Container(
      color: CeladonColors.cardBackground,
      padding: const EdgeInsets.fromLTRB(18, 8, 18, 10),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          // Left: Hamburger Menu Button (or Back Arrow if on subtab)
          InkWell(
            onTap: () {
              if (_activeCompanyPageId != 'home') {
                _navigateToCompanyPage('home');
              } else {
                if (widget.onOpenDrawer != null) {
                  widget.onOpenDrawer!();
                }
                _scaffoldKey.currentState?.openDrawer();
              }
            },
            radius: 22,
            child: Padding(
              padding: const EdgeInsets.all(6),
              child: Icon(
                _activeCompanyPageId != 'home'
                    ? Icons.arrow_back_rounded
                    : Icons.menu_rounded,
                color: CeladonColors.textPrimary,
                size: 24,
              ),
            ),
          ),

          // Center: Logo + "ReGen" Brand + Subtitle (Image 1 Header)
          Row(
            children: [
              const BrandLogo(size: 28, borderRadius: 8),
              const SizedBox(width: 8),
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Text(
                    'ReGen',
                    style: TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w800,
                      color: CeladonColors.textPrimary,
                      letterSpacing: -0.2,
                    ),
                  ),
                  Text(
                    companyName,
                    style: const TextStyle(
                      fontSize: 10.5,
                      fontWeight: FontWeight.w600,
                      color: CeladonColors.textMuted,
                    ),
                    overflow: TextOverflow.ellipsis,
                  ),
                ],
              ),
            ],
          ),

          // Right: Notification Bell with Dot + Avatar
          Row(
            children: [
              // Notification Bell (Image 3)
              InkResponse(
                onTap: _showNotificationsSheet,
                radius: 22,
                child: Padding(
                  padding: const EdgeInsets.all(6),
                  child: Stack(
                    clipBehavior: Clip.none,
                    alignment: Alignment.center,
                    children: [
                      const Icon(
                        Icons.notifications_none_rounded,
                        color: CeladonColors.textPrimary,
                        size: 24,
                      ),
                      if (_unreadNotificationCount > 0)
                        Positioned(
                          right: -4,
                          top: -4,
                          child: Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 5,
                              vertical: 1.5,
                            ),
                            decoration: BoxDecoration(
                              color: CeladonColors.error,
                              borderRadius: BorderRadius.circular(99),
                            ),
                            constraints: const BoxConstraints(
                              minWidth: 16,
                              minHeight: 16,
                            ),
                            child: Text(
                              _unreadNotificationCount > 99
                                  ? '99+'
                                  : '$_unreadNotificationCount',
                              textAlign: TextAlign.center,
                              style: const TextStyle(
                                color: Colors.white,
                                fontSize: 9.5,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                          ),
                        ),
                    ],
                  ),
                ),
              ),
              const SizedBox(width: 10),

              // Avatar (Tap to switch to Profile tab - matches image Screen 1)
              InkWell(
                onTap: () => _navigateToCompanyPage('profile'),
                borderRadius: BorderRadius.circular(18),
                child: Container(
                  width: 36,
                  height: 36,
                  decoration: const BoxDecoration(
                    shape: BoxShape.circle,
                    gradient: LinearGradient(
                      begin: Alignment.topLeft,
                      end: Alignment.bottomRight,
                      colors: CeladonColors.primaryGradient,
                    ),
                  ),
                  child: Center(
                    child: Text(
                      displayName.isNotEmpty
                          ? displayName[0].toUpperCase()
                          : 'V',
                      style: const TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w800,
                        color: Colors.white,
                      ),
                    ),
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  // ---------------------------------------------------------
  // MAIN BODY ROUTER FOR TABS
  // ---------------------------------------------------------
  Widget _buildCurrentTabContent() {
    switch (_activeCompanyPageId) {
      case 'home':
        return _buildHomeTab();
      case 'employees':
        return _buildEmployeesTab();
      case 'calender':
        return _buildAttendanceTab();
      case 'leave':
        return _buildLeaveTab();
      case 'profile':
      case 'settings':
        return _buildProfileTab();
      case 'tasks':
        final effectiveUid = widget.user.userId.isNotEmpty
            ? widget.user.userId
            : widget.user.id;
        return TasksView(
          key: ValueKey('company_tasks_${effectiveUid}_${widget.user.role}'),
          user: widget.user,
          embedded: true,
          onOpenDrawer: () => _scaffoldKey.currentState?.openDrawer(),
          onBack: () => _navigateToCompanyPage('home'),
        );
      case 'messenger':
        final effectiveUid = widget.user.userId.isNotEmpty
            ? widget.user.userId
            : widget.user.id;
        return MessengerView(
          key: ValueKey(
            'company_messenger_${effectiveUid}_${widget.user.role}',
          ),
          user: widget.user,
          embedded: true,
          onOpenDrawer: () => _scaffoldKey.currentState?.openDrawer(),
          onBack: () => _navigateToCompanyPage('home'),
          onChatStateChanged: (inChat) {
            if (_companyMessengerInChat != inChat && mounted) {
              setState(() => _companyMessengerInChat = inChat);
            }
          },
        );
      case 'payroll':
        return _buildPayrollEmbeddedTab();
      case 'sales':
        return const CompanySalesView();
      case 'reports':
        return _buildReportsEmbeddedTab();
      case 'subscription':
        return CompanySubscriptionView(
          onBack: () => _navigateToCompanyPage('home'),
        );
      default:
        return _buildHomeTab();
    }
  }

  Widget _buildPayrollEmbeddedTab() {
    return CompanyPayrollView(
      embedded: true,
      onBack: () => _navigateToCompanyPage('home'),
    );
  }

  Widget _buildReportsEmbeddedTab() {
    return CompanyReportsView(
      onBack: () => _navigateToCompanyPage('home'),
      defaultRecipientEmail: widget.user.email,
    );
  }

  // ---------------------------------------------------------
  // TAB 0: HOME / DASHBOARD (Exact Match to User Attached Screen)
  // ---------------------------------------------------------
  Widget _buildHomeTab() {
    final userDisplayName = widget.user.name.isNotEmpty
        ? widget.user.name
        : (widget.user.username.isNotEmpty
              ? widget.user.username
              : 'Mukesh Kumar');

    return SingleChildScrollView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // 1. Executive Welcome Banner with Modern Building & Green Wave Accent (Image Screen 1 Match)
          ClipRRect(
            borderRadius: BorderRadius.circular(22),
            child: Container(
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(22),
                border: Border.all(color: const Color(0xFFE2E8F0), width: 1.0),
                boxShadow: [
                  BoxShadow(
                    color: Colors.black.withValues(alpha: 0.04),
                    blurRadius: 14,
                    offset: const Offset(0, 4),
                  ),
                ],
              ),
              child: Stack(
                children: [
                  // Modern building backdrop on right, smoothly blended to white towards left
                  Positioned(
                    right: 0,
                    top: 0,
                    bottom: 0,
                    width: 175,
                    child: ClipRRect(
                      borderRadius: const BorderRadius.horizontal(
                        right: Radius.circular(22),
                      ),
                      child: Stack(
                        fit: StackFit.expand,
                        children: [
                          Image.asset(
                            'assets/images/office_dashboard_header.png',
                            fit: BoxFit.cover,
                            errorBuilder: (context, error, stackTrace) =>
                                const SizedBox.shrink(),
                          ),
                          Container(
                            decoration: const BoxDecoration(
                              gradient: LinearGradient(
                                begin: Alignment.centerLeft,
                                end: Alignment.centerRight,
                                colors: [
                                  Colors.white,
                                  Color(0xDDFFFFFF),
                                  Color(0x00FFFFFF),
                                ],
                                stops: [0.0, 0.28, 0.65],
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  // Bottom-left green wave ribbon accent (Clean, sleek, strictly at bottom edge)
                  const Positioned(
                    left: 0,
                    bottom: 0,
                    width: 140,
                    height: 26,
                    child: CustomPaint(painter: _WelcomeCardWavePainter()),
                  ),
                  // Content
                  Padding(
                    padding: const EdgeInsets.fromLTRB(18, 18, 14, 26),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  const Text(
                                    'Welcome back,',
                                    style: TextStyle(
                                      fontSize: 13.5,
                                      fontWeight: FontWeight.w600,
                                      color: Color(0xFF475569),
                                    ),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    '$userDisplayName!',
                                    style: const TextStyle(
                                      fontSize: 25,
                                      fontWeight: FontWeight.w900,
                                      color: Color(0xFF0F172A),
                                      letterSpacing: -0.4,
                                    ),
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(width: 8),
                            // Year Selector Pill (Image 2 Match)
                            GestureDetector(
                              onTap: _showYearPicker,
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 11,
                                  vertical: 6,
                                ),
                                decoration: BoxDecoration(
                                  color: Colors.white,
                                  borderRadius: BorderRadius.circular(13),
                                  border: Border.all(
                                    color: const Color(0xFFE2E8F0),
                                    width: 1.0,
                                  ),
                                  boxShadow: [
                                    BoxShadow(
                                      color: Colors.black.withValues(
                                        alpha: 0.03,
                                      ),
                                      blurRadius: 6,
                                      offset: const Offset(0, 2),
                                    ),
                                  ],
                                ),
                                child: Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    const Icon(
                                      Icons.calendar_today_outlined,
                                      size: 13,
                                      color: Color(0xFF059669),
                                    ),
                                    const SizedBox(width: 6),
                                    Text(
                                      'Year: $_selectedYear',
                                      style: const TextStyle(
                                        fontSize: 12.5,
                                        fontWeight: FontWeight.w700,
                                        color: Color(0xFF0F172A),
                                      ),
                                    ),
                                    const SizedBox(width: 4),
                                    const Icon(
                                      Icons.keyboard_arrow_down_rounded,
                                      size: 15,
                                      color: Color(0xFF64748B),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 10),
                        ConstrainedBox(
                          constraints: BoxConstraints(
                            maxWidth: MediaQuery.of(context).size.width * 0.52,
                          ),
                          child: const Text(
                            'Manage your team, track attendance and keep your workplace running smoothly.',
                            style: TextStyle(
                              fontSize: 12.5,
                              fontWeight: FontWeight.w500,
                              color: Color(0xFF334155),
                              height: 1.40,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 14),

          // 2. Row 1: Total Employees & Departments (Filtered by selectedYear)
          Row(
            children: [
              Expanded(
                child: _buildMetricCard(
                  title: 'Total Employees',
                  value: '$_totalStaffInYear',
                  icon: Icons.groups_rounded,
                  badgePrefix: '↗',
                  badgeMain: '+$_joinedInSelectedYear joined',
                  badgeSuffix: 'in $_selectedYear',
                  isAmber: false,
                  onTap: () => _navigateToCompanyPage('employees'),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: _buildMetricCard(
                  title: 'Departments',
                  value: '$_departmentCountInYear',
                  icon: Icons.apartment_rounded,
                  badgePrefix: '✓',
                  badgeMain: 'Active',
                  badgeSuffix: 'in $_selectedYear',
                  isAmber: true,
                  onTap: () => _navigateToCompanyPage('employees'),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),

          // 3. Row 2: Today's Attendance & Attendance Rate (Dynamic for selectedYear)
          Row(
            children: [
              Expanded(
                child: _buildTodayAttendanceCard(
                  title: _isCurrentYear
                      ? "Today's Attendance"
                      : "Annual Attendance",
                  ratioValue: _isCurrentYear
                      ? '$_todayPresentCount / $_totalStaffInYear'
                      : '$_yearAttendedCount logs',
                  subtitle: _isCurrentYear
                      ? '$_todayAttendancePct% present today'
                      : '$_yearAttendanceRate% annual average',
                  onTap: () => _navigateToCompanyPage('calender'),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: _buildAttendanceRateCard(
                  attendancePct: _isCurrentYear
                      ? _todayAttendancePct
                      : _yearAttendanceRate,
                  presentCount: _isCurrentYear
                      ? _todayPresentCount
                      : _yearAttendedCount,
                  absentCount: _isCurrentYear
                      ? _todayAbsentCount
                      : _yearAbsentCount,
                  lateCount: _isCurrentYear ? _todayLateCount : _yearLateCount,
                  onTap: () => _navigateToCompanyPage('calender'),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),

          // 4. Row 3: On Leave / Half Day & Late Arrivals (Dynamic for selectedYear)
          Row(
            children: [
              Expanded(
                child: _buildStatSubCard(
                  title: 'On Leave / Half Day',
                  value: _isCurrentYear
                      ? '$_todayLeaveAndHalfDayCount'
                      : '$_yearLeaveCount',
                  subtitle: _isCurrentYear
                      ? 'Approved time off'
                      : 'Approved in $_selectedYear',
                  icon: Icons.calendar_today_rounded,
                  iconColor: CeladonColors.primary,
                  iconBg: const Color(0xFFEAF5EF),
                  stripeColor: CeladonColors.primary,
                  waveColor: CeladonColors.primary,
                  onTap: () => _navigateToCompanyPage('leave'),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: _buildStatSubCard(
                  title: 'Late Arrivals',
                  value: '$_todayLateCount',
                  subtitle: "Today's late check-ins",
                  icon: Icons.access_time_rounded,
                  iconColor: const Color(0xFFD9822B),
                  iconBg: const Color(0xFFFEF4E4),
                  stripeColor: const Color(0xFFD9822B),
                  waveColor: const Color(0xFFD9822B),
                  onTap: null,
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),

          // 5. Row 4: Team Attendance Trend Area Spline Chart (Week / Month / Year)
          _buildAttendanceTrendSection(),
          const SizedBox(height: 14),

          // 6. Dynamic Employee Attendance Details based on Selected Filter
          if (_selectedTrendFilter == 'Week') ...[
            _buildWeekDayEmployeeDetailsCard(),
            const SizedBox(height: 24),
          ] else if (_selectedTrendFilter == 'Month') ...[
            _buildMonthWeekEmployeeDetailsCard(),
            const SizedBox(height: 24),
          ] else ...[
            _buildYearEmployeeDetailsCard(),
            const SizedBox(height: 24),
          ],
        ],
      ),
    );
  }

  Widget _buildMetricCard({
    required String title,
    required String value,
    required IconData icon,
    required String badgePrefix,
    required String badgeMain,
    required String badgeSuffix,
    required VoidCallback onTap,
    bool isAmber = false,
  }) {
    final iconBgColor = isAmber
        ? const Color(0xFFFEF4E4)
        : const Color(0xFFEAF5EF);
    final iconColor = isAmber
        ? const Color(0xFFD9822B)
        : const Color(0xFF096544);
    final chipBgColor = isAmber
        ? const Color(0xFFFBF4EA)
        : const Color(0xFFEAF6F0);
    final chipTextColor = isAmber
        ? const Color(0xFFD9822B)
        : const Color(0xFF096544);
    final watermarkIcon = isAmber
        ? Icons.apartment_rounded
        : Icons.groups_rounded;
    final watermarkColor =
        (isAmber ? const Color(0xFFD9822B) : const Color(0xFF096544))
            .withValues(alpha: 0.05);

    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(18),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(18),
        child: Container(
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(18),
            border: Border.all(color: const Color(0xFFE2E8F0), width: 1.0),
            boxShadow: [
              BoxShadow(
                color: Colors.black.withValues(alpha: 0.04),
                blurRadius: 14,
                offset: const Offset(0, 4),
              ),
            ],
          ),
          child: Stack(
            children: [
              // Left vertical stripe
              Positioned(
                left: 0,
                top: 0,
                bottom: 0,
                width: 3.5,
                child: Container(
                  color: isAmber
                      ? const Color(0xFFD9822B)
                      : const Color(0xFF047857),
                ),
              ),
              Positioned(
                right: -4,
                bottom: -6,
                child: Icon(watermarkIcon, size: 68, color: watermarkColor),
              ),
              Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: 14,
                  vertical: 14,
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Container(
                          width: 30,
                          height: 30,
                          decoration: BoxDecoration(
                            color: iconBgColor,
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: Icon(icon, size: 16, color: iconColor),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            title,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontSize: 13,
                              fontWeight: FontWeight.w700,
                              color: Color(0xFF0F172A),
                              letterSpacing: -0.2,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    Text(
                      value,
                      style: const TextStyle(
                        fontSize: 28,
                        fontWeight: FontWeight.w900,
                        color: Color(0xFF0F172A),
                        letterSpacing: -0.5,
                      ),
                    ),
                    const SizedBox(height: 10),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 8,
                        vertical: 4,
                      ),
                      decoration: BoxDecoration(
                        color: chipBgColor,
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          if (badgePrefix.isNotEmpty) ...[
                            Text(
                              badgePrefix,
                              style: TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w800,
                                color: chipTextColor,
                              ),
                            ),
                            const SizedBox(width: 3),
                          ],
                          Text(
                            badgeMain,
                            style: TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w800,
                              color: chipTextColor,
                            ),
                          ),
                          if (badgeSuffix.isNotEmpty) ...[
                            const SizedBox(width: 3),
                            Text(
                              badgeSuffix,
                              style: TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w600,
                                color: chipTextColor,
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildTodayAttendanceCard({
    required String title,
    required String ratioValue,
    required String subtitle,
    required VoidCallback onTap,
  }) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(18),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(18),
        child: Container(
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(18),
            border: Border.all(color: const Color(0xFFE2E8F0), width: 1.0),
            boxShadow: [
              BoxShadow(
                color: Colors.black.withValues(alpha: 0.04),
                blurRadius: 14,
                offset: const Offset(0, 4),
              ),
            ],
          ),
          child: Stack(
            children: [
              // Left vertical stripe
              Positioned(
                left: 0,
                top: 0,
                bottom: 0,
                width: 3.5,
                child: Container(color: const Color(0xFF047857)),
              ),
              // Watermark
              Positioned(
                right: -4,
                bottom: -6,
                child: Icon(
                  Icons.event_available_rounded,
                  size: 68,
                  color: const Color(0xFF047857).withValues(alpha: 0.05),
                ),
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(14, 14, 12, 14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Container(
                          width: 30,
                          height: 30,
                          decoration: BoxDecoration(
                            color: const Color(0xFFECFDF5),
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: const Icon(
                            Icons.calendar_today_outlined,
                            size: 15,
                            color: Color(0xFF047857),
                          ),
                        ),
                        const SizedBox(width: 7),
                        Expanded(
                          child: Text(
                            title,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontSize: 12.5,
                              fontWeight: FontWeight.w700,
                              color: Color(0xFF0F172A),
                              letterSpacing: -0.2,
                            ),
                          ),
                        ),
                        const Icon(
                          Icons.chevron_right_rounded,
                          size: 14,
                          color: Color(0xFF0F172A),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    Text(
                      ratioValue,
                      style: const TextStyle(
                        fontSize: 28,
                        fontWeight: FontWeight.w900,
                        color: Color(0xFF0F172A),
                        letterSpacing: -0.5,
                      ),
                    ),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Text(
                          subtitle,
                          style: const TextStyle(
                            fontSize: 11.5,
                            fontWeight: FontWeight.w700,
                            color: Color(0xFF059669),
                          ),
                        ),
                        const SizedBox(width: 2),
                        const Icon(
                          Icons.chevron_right_rounded,
                          size: 13,
                          color: Color(0xFF059669),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildAttendanceRateCard({
    required int attendancePct,
    required int presentCount,
    required int absentCount,
    required int lateCount,
    required VoidCallback onTap,
  }) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(18),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(18),
        child: Container(
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(18),
            border: Border.all(color: const Color(0xFFE2E8F0), width: 1.0),
            boxShadow: [
              BoxShadow(
                color: Colors.black.withValues(alpha: 0.04),
                blurRadius: 14,
                offset: const Offset(0, 4),
              ),
            ],
          ),
          child: Stack(
            children: [
              // Left vertical stripe
              Positioned(
                left: 0,
                top: 0,
                bottom: 0,
                width: 3.5,
                child: Container(color: const Color(0xFF0D9488)),
              ),
              Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: 14,
                  vertical: 14,
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Container(
                          width: 30,
                          height: 30,
                          decoration: BoxDecoration(
                            color: const Color(0xFFF0FDFA),
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: const Icon(
                            Icons.bar_chart_rounded,
                            size: 17,
                            color: Color(0xFF0D9488),
                          ),
                        ),
                        const SizedBox(width: 8),
                        const Expanded(
                          child: Text(
                            'Attendance Rate',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 12.5,
                              fontWeight: FontWeight.w700,
                              color: Color(0xFF0F172A),
                              letterSpacing: -0.2,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        SizedBox(
                          width: 46,
                          height: 46,
                          child: Stack(
                            alignment: Alignment.center,
                            children: [
                              CircularProgressIndicator(
                                value: (attendancePct / 100.0).clamp(0.0, 1.0),
                                strokeWidth: 5.0,
                                backgroundColor: const Color(0xFFE2E8F0),
                                valueColor: const AlwaysStoppedAnimation<Color>(
                                  Color(0xFF0D9488),
                                ),
                              ),
                              Text(
                                '$attendancePct%',
                                style: const TextStyle(
                                  fontSize: 12.5,
                                  fontWeight: FontWeight.w800,
                                  color: Color(0xFF0F172A),
                                ),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              _buildMiniLegend(
                                color: const Color(0xFF059669),
                                label: 'Present',
                                count: presentCount,
                              ),
                              const SizedBox(height: 3),
                              _buildMiniLegend(
                                color: const Color(0xFFEF4444),
                                label: 'Absent',
                                count: absentCount,
                              ),
                              const SizedBox(height: 3),
                              _buildMiniLegend(
                                color: const Color(0xFFF59E0B),
                                label: 'Late',
                                count: lateCount,
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildMiniLegend({
    required Color color,
    required String label,
    required int count,
  }) {
    return Row(
      children: [
        Container(
          width: 7,
          height: 7,
          decoration: BoxDecoration(shape: BoxShape.circle, color: color),
        ),
        const SizedBox(width: 5),
        Text(
          label,
          style: const TextStyle(
            fontSize: 11.5,
            fontWeight: FontWeight.w800,
            color: CeladonColors.textSecondary,
            letterSpacing: 0.1,
          ),
        ),
        const Spacer(),
        Text(
          '$count',
          style: const TextStyle(
            fontSize: 12.5,
            fontWeight: FontWeight.w900,
            color: CeladonColors.textPrimary,
          ),
        ),
      ],
    );
  }

  Widget _buildStatSubCard({
    required String title,
    required String value,
    required String subtitle,
    required IconData icon,
    required Color iconColor,
    required Color iconBg,
    required Color stripeColor,
    required Color waveColor,
    VoidCallback? onTap,
  }) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(18),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(18),
        child: Container(
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(18),
            border: Border.all(color: const Color(0xFFE2E8F0), width: 1.0),
            boxShadow: [
              BoxShadow(
                color: Colors.black.withValues(alpha: 0.04),
                blurRadius: 14,
                offset: const Offset(0, 4),
              ),
            ],
          ),
          child: Stack(
            children: [
              // Left vertical accent stripe
              Positioned(
                left: 0,
                top: 0,
                bottom: 0,
                width: 3.5,
                child: Container(color: stripeColor),
              ),
              // Bottom wave curve decoration (Clean, smooth, in lower portion)
              Positioned(
                left: 0,
                right: 0,
                bottom: 0,
                height: 38,
                child: CustomPaint(
                  painter: _CardBottomWavePainter(color: waveColor),
                ),
              ),
              // Content
              Padding(
                padding: const EdgeInsets.fromLTRB(14, 14, 12, 14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Container(
                          width: 30,
                          height: 30,
                          decoration: BoxDecoration(
                            color: iconBg,
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: Icon(icon, size: 16, color: iconColor),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            title,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontSize: 12.5,
                              fontWeight: FontWeight.w700,
                              color: Color(0xFF0F172A),
                              letterSpacing: -0.3,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    Text(
                      value,
                      style: const TextStyle(
                        fontSize: 28,
                        fontWeight: FontWeight.w900,
                        color: Color(0xFF0F172A),
                        letterSpacing: -0.5,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildAttendanceTrendSection() {
    final rates = _currentTrendRates;
    final labels = _currentTrendLabels;

    String subtitleText = 'Monthly attendance distribution for $_selectedYear';
    if (_selectedTrendFilter == 'Week') {
      subtitleText = 'Day-by-day analysis (Mon - Sun)';
    } else if (_selectedTrendFilter == 'Year') {
      subtitleText = 'Annual workforce overview for $_selectedYear';
    }

    return _buildGlassCard(
      borderRadius: 22,
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Team Attendance Trend ($_selectedYear)',
                      style: const TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w800,
                        color: CeladonColors.textPrimary,
                        letterSpacing: -0.2,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      subtitleText,
                      style: const TextStyle(
                        fontSize: 11.5,
                        fontWeight: FontWeight.w600,
                        color: CeladonColors.textSecondary,
                      ),
                    ),
                  ],
                ),
              ),
              // Trend Filter Dropdown Pill (Week / Month / Year) - Exact Match to Design
              InkWell(
                onTap: _showTrendFilterPicker,
                borderRadius: BorderRadius.circular(10),
                child: Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 5,
                  ),
                  decoration: BoxDecoration(
                    color: CeladonColors.searchBackground,
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: CeladonColors.border, width: 1.0),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        _selectedTrendFilter,
                        style: const TextStyle(
                          fontSize: 11.5,
                          fontWeight: FontWeight.w800,
                          color: CeladonColors.textPrimary,
                        ),
                      ),
                      const SizedBox(width: 4),
                      const Icon(
                        Icons.keyboard_arrow_down_rounded,
                        size: 14,
                        color: CeladonColors.primary,
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          SizedBox(
            height: 130,
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                SizedBox(
                  width: 32,
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: const [
                      Text(
                        '100%',
                        style: TextStyle(
                          fontSize: 10,
                          color: Color(0xFF829089),
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      Text(
                        '75%',
                        style: TextStyle(
                          fontSize: 10,
                          color: Color(0xFF829089),
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      Text(
                        '50%',
                        style: TextStyle(
                          fontSize: 10,
                          color: Color(0xFF829089),
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      Text(
                        '25%',
                        style: TextStyle(
                          fontSize: 10,
                          color: Color(0xFF829089),
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      Text(
                        '0%',
                        style: TextStyle(
                          fontSize: 10,
                          color: Color(0xFF829089),
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: CustomPaint(
                    painter: TeamAttendanceTrendChartPainter(
                      trendRates: rates,
                      selectedIndex: _selectedTrendFilter == 'Week'
                          ? _selectedWeekDayIndex
                          : (_selectedTrendFilter == 'Month'
                                ? _selectedMonthWeekIndex.clamp(
                                    0,
                                    rates.isEmpty ? 0 : rates.length - 1,
                                  )
                                : null),
                    ),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              const SizedBox(width: 40),
              Expanded(
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: labels.asMap().entries.map((entry) {
                    final idx = entry.key;
                    final l = entry.value;
                    final isHighlighted =
                        (_selectedTrendFilter == 'Week' &&
                            idx == _selectedWeekDayIndex) ||
                        (_selectedTrendFilter == 'Month' &&
                            idx == (_selectedMonthIndex - 1));
                    return Text(
                      l,
                      style: TextStyle(
                        fontSize: 9.5,
                        fontWeight: isHighlighted
                            ? FontWeight.w800
                            : FontWeight.w600,
                        color: isHighlighted
                            ? CeladonColors.primary
                            : CeladonColors.textMuted,
                      ),
                    );
                  }).toList(),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  // 7-Day Day Selector and Day-by-day Employee Present/Absent Details Card
  Widget _buildWeekDayEmployeeDetailsCard() {
    final dayList = _weekTrendDays;
    final day = dayList[_selectedWeekDayIndex.clamp(0, 6)];
    final dateStr = day['dateStr'] as String;
    final dateObj = day['date'] as DateTime;
    final employees = _getStaffActiveInMonth(dateObj.year, dateObj.month);

    final now = DateTime.now();
    final todayMidnight = DateTime(now.year, now.month, now.day);
    final targetMidnight = DateTime(dateObj.year, dateObj.month, dateObj.day);
    final isFutureDate = targetMidnight.isAfter(todayMidnight);
    final isDayEvent = _isCompanyEvent(dateObj);
    final isLeaveOrOff = _isNonWorkingOrLeave(dateObj);

    final presentEmployees = <UserModel>[];
    final lateEmployees = <UserModel>[];
    final leaveEmployees = <UserModel>[];
    final absentEmployees = <UserModel>[];

    // Past working days and today (working day) classify unapproved missing check-in as Absent/Not checked in.
    final bool shouldCheckAbsent = !isFutureDate && !isLeaveOrOff;

    for (final emp in employees) {
      final att = _getEmployeeAttendanceOnDate(emp, dateStr);
      final isOnLeave = _leaves.any(
        (l) =>
            _isQualifyingApprovedLeave(l) &&
            l.coversDate(dateStr) &&
            (l.userId == emp.userId ||
                l.userId == emp.id ||
                l.userId == emp.username),
      );

      if (att != null) {
        final st = att.status.toLowerCase();
        if (st == 'absent') {
          if (isOnLeave) {
            leaveEmployees.add(emp);
          } else {
            absentEmployees.add(emp);
          }
        } else if (st == 'late' || _isAttendanceLate(att, _workSchedule)) {
          lateEmployees.add(emp);
        } else {
          presentEmployees.add(emp);
        }
      } else if (isOnLeave) {
        leaveEmployees.add(emp);
      } else if (shouldCheckAbsent) {
        absentEmployees.add(emp);
      } else if (isFutureDate && !isLeaveOrOff) {
        presentEmployees.add(emp);
      }
    }

    return _buildGlassCard(
      borderRadius: 20,
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // Row of 7 Days Buttons (Mon - Sun)
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: List.generate(7, (i) {
              final d = dayList[i];
              final dObj = d['date'] as DateTime;
              final isDayEvent = _isCompanyEvent(dObj);
              final isDayLeaveOrOff = _isNonWorkingOrLeave(dObj);
              final isSelected = i == _selectedWeekDayIndex && !isDayLeaveOrOff;
              return Expanded(
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 2),
                  child: InkWell(
                    onTap: isDayLeaveOrOff
                        ? null
                        : () => setState(() {
                            _selectedWeekDayIndex = i;
                            _selectedTrendDetailEmployee = null;
                            _trendListPaginationCount = 3;
                            _isTrendViewAll = false;
                          }),
                    borderRadius: BorderRadius.circular(10),
                    child: Container(
                      padding: const EdgeInsets.symmetric(vertical: 7),
                      decoration: BoxDecoration(
                        color: isDayEvent
                            ? const Color(0xFF7C3AED).withValues(alpha: 0.15)
                            : (isDayLeaveOrOff
                                  ? CeladonColors.holidayLight
                                  : (isSelected
                                        ? CeladonColors.primary
                                        : CeladonColors.searchBackground)),
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(
                          color: isDayEvent
                              ? const Color(0xFF8B5CF6).withValues(alpha: 0.75)
                              : (isDayLeaveOrOff
                                    ? CeladonColors.holidayBorder
                                    : (isSelected
                                          ? CeladonColors.primary
                                          : CeladonColors.border)),
                          width: (isSelected || isDayEvent || isDayLeaveOrOff)
                              ? 1.5
                              : 0.8,
                        ),
                      ),
                      child: Column(
                        children: [
                          Text(
                            d['dayName'] as String,
                            style: TextStyle(
                              fontSize: 10,
                              fontWeight:
                                  (isSelected || isDayEvent || isDayLeaveOrOff)
                                  ? FontWeight.w800
                                  : FontWeight.w600,
                              color: isDayEvent
                                  ? const Color(0xFF7C3AED)
                                  : (isDayLeaveOrOff
                                        ? CeladonColors.holidayDark
                                        : (isSelected
                                              ? Colors.white
                                              : CeladonColors.textSecondary)),
                            ),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            isDayLeaveOrOff
                                ? 'Off'
                                : (isDayEvent ? '★' : '${dObj.day}'),
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w800,
                              color: isDayEvent
                                  ? const Color(0xFF7C3AED)
                                  : (isDayLeaveOrOff
                                        ? CeladonColors.holidayDark
                                        : (isSelected
                                              ? Colors.white
                                              : CeladonColors.textPrimary)),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              );
            }),
          ),
          const SizedBox(height: 14),

          // Day Header & Summary Pills
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    '${day["dayName"]}, ${dateObj.day} ${_getMonthName(dateObj.month)} ${dateObj.year}',
                    style: const TextStyle(
                      fontSize: 13.5,
                      fontWeight: FontWeight.w800,
                      color: CeladonColors.textPrimary,
                    ),
                  ),
                  const SizedBox(height: 2),
                  const Text(
                    'Employee Attendance Details',
                    style: TextStyle(
                      fontSize: 10.5,
                      color: CeladonColors.textSecondary,
                      fontWeight: FontWeight.w500,
                    ),
                  ),
                ],
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                decoration: BoxDecoration(
                  color: isDayEvent
                      ? const Color(0xFF7C3AED).withValues(alpha: 0.12)
                      : (isLeaveOrOff
                            ? CeladonColors.holidayLight
                            : (isFutureDate
                                  ? CeladonColors.info.withValues(alpha: 0.12)
                                  : CeladonColors.primaryLight)),
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(
                    color: isDayEvent
                        ? const Color(0xFF8B5CF6).withValues(alpha: 0.40)
                        : (isLeaveOrOff
                              ? CeladonColors.holidayBorder
                              : (isFutureDate
                                    ? CeladonColors.info.withValues(alpha: 0.35)
                                    : CeladonColors.primary.withValues(
                                        alpha: 0.30,
                                      ))),
                  ),
                ),
                child: Text(
                  isDayEvent
                      ? 'Event (Working Day)'
                      : (isLeaveOrOff
                            ? 'Holiday / Off'
                            : (isFutureDate
                                  ? 'Scheduled / Upcoming'
                                  : '${(day["rate"] as double).round()}% Attended')),
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w800,
                    color: isDayEvent
                        ? const Color(0xFF7C3AED)
                        : (isLeaveOrOff
                              ? CeladonColors.holidayDark
                              : (isFutureDate
                                    ? CeladonColors.info
                                    : CeladonColors.primary)),
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),

          // 4-Way Status Tabs & Interactive Roster
          _buildTrendStatusTabsAndRoster(
            presentEmployees: presentEmployees,
            absentEmployees: absentEmployees,
            lateEmployees: lateEmployees,
            leaveEmployees: leaveEmployees,
            dateStr: dateStr,
            periodContextLabel:
                '${day["dayName"]}, ${dateObj.day} ${_getMonthName(dateObj.month)}',
            isFutureDate: isFutureDate,
          ),
        ],
      ),
    );
  }

  // Month & Week-by-Week Employee Attendance Details Card
  Widget _buildMonthWeekEmployeeDetailsCard() {
    final weeks = _monthTrendWeeks;
    final currentWeek = weeks[_selectedMonthWeekIndex.clamp(0, 3)];
    final startDay = currentWeek['start'] as int;
    final endDay = currentWeek['end'] as int;
    final rate = currentWeek['rate'] as double;
    final targetMonth = _selectedMonthIndex.clamp(1, 12);
    final mStr = targetMonth.toString().padLeft(2, '0');
    final employees = _getStaffActiveInMonth(_selectedYear, targetMonth);

    final now = DateTime.now();
    final todayMidnight = DateTime(now.year, now.month, now.day);
    final weekStartDt = DateTime(_selectedYear, targetMonth, startDay);
    final isFutureWeek = weekStartDt.isAfter(todayMidnight);

    final presentEmployees = <UserModel>[];
    final lateEmployees = <UserModel>[];
    final leaveEmployees = <UserModel>[];
    final absentEmployees = <UserModel>[];

    for (final emp in employees) {
      final userLogs = _attendance.where((a) {
        if (a.userId != emp.userId &&
            a.userId != emp.id &&
            a.userId != emp.username) {
          return false;
        }
        return _isAttendanceInMonthRange(
          a,
          _selectedYear,
          targetMonth,
          startDay,
          endDay,
        );
      }).toList();

      final hasApprovedLeave = _leaves.any((l) {
        if (!l.isApproved) return false;
        if (l.userId != emp.userId &&
            l.userId != emp.id &&
            l.userId != emp.username) {
          return false;
        }
        for (int d = startDay; d <= endDay; d++) {
          final dStr = '$_selectedYear-$mStr-${d.toString().padLeft(2, '0')}';
          if (l.coversDate(dStr)) return true;
        }
        return false;
      });

      if (userLogs.any((a) => a.status.toLowerCase() == 'late')) {
        lateEmployees.add(emp);
      } else if (userLogs.isNotEmpty) {
        presentEmployees.add(emp);
      } else if (hasApprovedLeave) {
        leaveEmployees.add(emp);
      } else if (isFutureWeek) {
        presentEmployees.add(emp);
      } else {
        // In the past or passed days in current week with no check-in: absent
        absentEmployees.add(emp);
      }
    }

    return _buildGlassCard(
      borderRadius: 20,
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // 1. Month Horizontal Selector (Starts from company starting month if selectedYear is company starting year)
          Builder(
            builder: (ctx) {
              final startMonth = (_selectedYear == _companyStartingYear)
                  ? _companyStartingMonth
                  : 1;
              final count = 12 - startMonth + 1;
              return SizedBox(
                height: 32,
                child: ListView.separated(
                  scrollDirection: Axis.horizontal,
                  itemCount: count,
                  separatorBuilder: (_, index) => const SizedBox(width: 6),
                  itemBuilder: (ctx, i) {
                    final mNum = startMonth + i;
                    final isSelected = mNum == _selectedMonthIndex;
                    final mName = _getMonthName(mNum);
                    return InkWell(
                      onTap: () => setState(() {
                        _selectedMonthIndex = mNum;
                        _selectedTrendDetailEmployee = null;
                        _trendListPaginationCount = 3;
                        _isTrendViewAll = false;
                      }),
                      borderRadius: BorderRadius.circular(8),
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 10,
                          vertical: 6,
                        ),
                        decoration: BoxDecoration(
                          color: isSelected
                              ? CeladonColors.primary
                              : CeladonColors.searchBackground,
                          borderRadius: BorderRadius.circular(8),
                          border: Border.all(
                            color: isSelected
                                ? CeladonColors.primary
                                : CeladonColors.border,
                            width: isSelected ? 1.5 : 0.8,
                          ),
                        ),
                        child: Text(
                          mName,
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: isSelected
                                ? FontWeight.w800
                                : FontWeight.w600,
                            color: isSelected
                                ? Colors.white
                                : CeladonColors.textSecondary,
                          ),
                        ),
                      ),
                    );
                  },
                ),
              );
            },
          ),
          const SizedBox(height: 12),

          // 2. Week Pills Row
          Row(
            children: List.generate(weeks.length, (i) {
              final isSel = i == _selectedMonthWeekIndex;
              final w = weeks[i];
              return Expanded(
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 2),
                  child: InkWell(
                    onTap: () => setState(() {
                      _selectedMonthWeekIndex = i;
                      _selectedTrendDetailEmployee = null;
                      _trendListPaginationCount = 3;
                      _isTrendViewAll = false;
                    }),
                    borderRadius: BorderRadius.circular(8),
                    child: Container(
                      padding: const EdgeInsets.symmetric(vertical: 6),
                      decoration: BoxDecoration(
                        color: isSel
                            ? CeladonColors.primary
                            : CeladonColors.searchBackground,
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(
                          color: isSel
                              ? CeladonColors.primary
                              : CeladonColors.border,
                          width: isSel ? 1.5 : 0.8,
                        ),
                      ),
                      alignment: Alignment.center,
                      child: Text(
                        w['name'] as String,
                        style: TextStyle(
                          fontSize: 11,
                          fontWeight: isSel ? FontWeight.w800 : FontWeight.w600,
                          color: isSel
                              ? Colors.white
                              : CeladonColors.textSecondary,
                        ),
                      ),
                    ),
                  ),
                ),
              );
            }),
          ),
          const SizedBox(height: 14),

          // 3. Week Header
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    '${currentWeek["name"]} (${_getMonthName(targetMonth)} $startDay - $endDay)',
                    style: const TextStyle(
                      fontSize: 13.5,
                      fontWeight: FontWeight.w800,
                      color: Color(0xFF0F172A),
                    ),
                  ),
                  const SizedBox(height: 2),
                  const Text(
                    'Weekly Team Attendance Details',
                    style: TextStyle(
                      fontSize: 10.5,
                      color: Color(0xFF475569),
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ],
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                decoration: BoxDecoration(
                  color: CeladonColors.primary.withValues(alpha: 0.18),
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(
                    color: CeladonColors.primary.withValues(alpha: 0.35),
                  ),
                ),
                child: Text(
                  '${rate.round()}% Attended',
                  style: const TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w800,
                    color: CeladonColors.primary,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),

          // 4-Way Status Tabs & Interactive Roster
          _buildTrendStatusTabsAndRoster(
            presentEmployees: presentEmployees,
            absentEmployees: absentEmployees,
            lateEmployees: lateEmployees,
            leaveEmployees: leaveEmployees,
            dateStr:
                '$_selectedYear-$mStr-${startDay.toString().padLeft(2, '0')}',
            periodContextLabel:
                '${currentWeek["name"]} (${_getMonthName(targetMonth)} $startDay - $endDay)',
            isFutureDate: isFutureWeek,
          ),
        ],
      ),
    );
  }

  // Shared 4-Way Status Tabs & Interactive Drill-Down Roster
  Widget _buildTrendStatusTabsAndRoster({
    required List<UserModel> presentEmployees,
    required List<UserModel> absentEmployees,
    required List<UserModel> lateEmployees,
    required List<UserModel> leaveEmployees,
    required String dateStr,
    required String periodContextLabel,
    bool isFutureDate = false,
  }) {
    final presentCount = presentEmployees.length;
    final absentCount = absentEmployees.length;
    final lateCount = lateEmployees.length;
    final leaveCount = leaveEmployees.length;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        // 1. Interactive 4-Way Status Tabs (Present/Scheduled, Absent, Late, Leave)
        Row(
          children: [
            _buildInteractiveTrendStatusTab(
              'present',
              isFutureDate ? 'Scheduled' : 'Present',
              presentCount,
              isFutureDate ? const Color(0xFF0284C7) : CeladonColors.primary,
            ),
            const SizedBox(width: 6),
            _buildInteractiveTrendStatusTab(
              'absent',
              'Absent',
              absentCount,
              const Color(0xFFDC2626),
            ),
            const SizedBox(width: 6),
            _buildInteractiveTrendStatusTab(
              'late',
              'Late',
              lateCount,
              const Color(0xFFD97706),
            ),
            const SizedBox(width: 6),
            _buildInteractiveTrendStatusTab(
              'leave',
              'Leave',
              leaveCount,
              const Color(0xFF7C3AED),
            ),
          ],
        ),
        const SizedBox(height: 12),
        const Divider(color: Color(0xFFE2E8F0), height: 1),
        const SizedBox(height: 10),

        // 2. Content: Either Detailed Single Employee Card (with back arrow) OR Status Filtered Roster
        if (_selectedTrendDetailEmployee != null)
          _buildTrendEmployeeDetailCard(
            employee: _selectedTrendDetailEmployee!,
            dateStr: dateStr,
          )
        else
          _buildTrendStatusEmployeeRoster(
            presentEmployees: presentEmployees,
            absentEmployees: absentEmployees,
            lateEmployees: lateEmployees,
            leaveEmployees: leaveEmployees,
            dateStr: dateStr,
            isFutureDate: isFutureDate,
          ),
      ],
    );
  }

  Widget _buildInteractiveTrendStatusTab(
    String tabKey,
    String label,
    int count,
    Color color,
  ) {
    final isSelected = _selectedTrendStatusTab == tabKey;
    return Expanded(
      child: InkWell(
        onTap: () {
          setState(() {
            _selectedTrendStatusTab = tabKey;
            _selectedTrendDetailEmployee = null;
            _trendListPaginationCount = 3;
            _isTrendViewAll = false;
          });
        },
        borderRadius: BorderRadius.circular(10),
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 180),
          padding: const EdgeInsets.symmetric(vertical: 7),
          decoration: BoxDecoration(
            color: isSelected
                ? color.withValues(alpha: 0.16)
                : color.withValues(alpha: 0.06),
            borderRadius: BorderRadius.circular(10),
            border: Border.all(
              color: isSelected ? color : color.withValues(alpha: 0.35),
              width: isSelected ? 1.6 : 1.0,
            ),
          ),
          child: Column(
            children: [
              Text(
                '$count',
                style: TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w900,
                  color: color,
                ),
              ),
              const SizedBox(height: 1),
              Text(
                label,
                style: TextStyle(
                  fontSize: 9.5,
                  fontWeight: isSelected ? FontWeight.w800 : FontWeight.w700,
                  color: color,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildTrendEmployeeDetailCard({
    required UserModel employee,
    required String dateStr,
  }) {
    final att = _getEmployeeAttendanceOnDate(employee, dateStr);
    final empName = employee.name.isNotEmpty
        ? employee.name
        : employee.username;
    final empId = employee.userId.isNotEmpty
        ? employee.userId
        : (employee.id.isNotEmpty ? employee.id : 'N/A');
    final dt = DateTime.tryParse(dateStr);
    final isTargetFuture =
        dt != null &&
        dt.isAfter(
          DateTime(
            DateTime.now().year,
            DateTime.now().month,
            DateTime.now().day,
          ),
        );

    final phone = employee.phone?.isNotEmpty == true ? employee.phone! : '--';
    final checkIn = att?.checkIn?.isNotEmpty == true
        ? att!.checkIn!
        : (isTargetFuture
              ? 'Scheduled: ${_workSchedule.checkInTime}'
              : 'No check-in record');
    final checkOut = att?.checkOut?.isNotEmpty == true
        ? att!.checkOut!
        : (isTargetFuture ? 'Scheduled: ${_workSchedule.checkOutTime}' : '--');
    final dept = employee.department?.isNotEmpty == true
        ? employee.department!
        : (employee.designation?.isNotEmpty == true
              ? employee.designation!
              : 'Team Member');

    String statusLabel = 'Absent';
    Color statusColor = CeladonColors.error;
    if (_selectedTrendStatusTab == 'present') {
      statusLabel = isTargetFuture ? 'Upcoming Shift' : 'Present';
      statusColor = isTargetFuture ? CeladonColors.info : CeladonColors.primary;
    } else if (_selectedTrendStatusTab == 'late') {
      statusLabel = 'Late';
      statusColor = CeladonColors.warning;
    } else if (_selectedTrendStatusTab == 'leave') {
      statusLabel = 'On Leave';
      statusColor = const Color(0xFF8B5CF6);
    } else {
      statusLabel = 'Absent';
      statusColor = CeladonColors.error;
    }

    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: CeladonColors.cardBackground,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: CeladonColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // Header with Back Arrow and Status Badge
          Row(
            children: [
              InkWell(
                onTap: () =>
                    setState(() => _selectedTrendDetailEmployee = null),
                borderRadius: BorderRadius.circular(8),
                child: Container(
                  padding: const EdgeInsets.all(6),
                  decoration: BoxDecoration(
                    color: CeladonColors.searchBackground,
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(color: CeladonColors.border),
                  ),
                  child: const Icon(
                    Icons.arrow_back_rounded,
                    color: CeladonColors.textPrimary,
                    size: 18,
                  ),
                ),
              ),
              const SizedBox(width: 10),
              const Expanded(
                child: Text(
                  'Employee Details',
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w800,
                    color: CeladonColors.textPrimary,
                  ),
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                decoration: BoxDecoration(
                  color: statusColor.withValues(alpha: 0.14),
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(
                    color: statusColor.withValues(alpha: 0.40),
                  ),
                ),
                child: Text(
                  statusLabel,
                  style: TextStyle(
                    fontSize: 10.5,
                    fontWeight: FontWeight.w800,
                    color: statusColor,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          const Divider(color: CeladonColors.divider, height: 1),
          const SizedBox(height: 12),

          // Employee Profile Header (Avatar + Name + Department)
          Row(
            children: [
              Container(
                width: 44,
                height: 44,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: statusColor.withValues(alpha: 0.15),
                  border: Border.all(color: statusColor, width: 1.5),
                ),
                alignment: Alignment.center,
                child: Text(
                  empName.isNotEmpty ? empName[0].toUpperCase() : 'E',
                  style: TextStyle(
                    fontWeight: FontWeight.w800,
                    color: statusColor,
                    fontSize: 18,
                  ),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      empName,
                      style: const TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w800,
                        color: CeladonColors.textPrimary,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      dept,
                      style: const TextStyle(
                        fontSize: 11.5,
                        color: CeladonColors.textSecondary,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),

          // Detail Fields List: ID, Phone Number, Check-In, Check-Out
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: CeladonColors.searchBackground,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: CeladonColors.border),
            ),
            child: Column(
              children: [
                _buildTrendDetailRow(
                  Icons.badge_outlined,
                  'Employee ID',
                  empId,
                ),
                const SizedBox(height: 8),
                _buildTrendDetailRow(
                  Icons.phone_outlined,
                  'Phone Number',
                  phone,
                ),
                const SizedBox(height: 8),
                _buildTrendDetailRow(
                  Icons.login_rounded,
                  'Check-In Time',
                  checkIn,
                ),
                const SizedBox(height: 8),
                _buildTrendDetailRow(
                  Icons.logout_rounded,
                  'Check-Out Time',
                  checkOut,
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildTrendDetailRow(IconData icon, String title, String value) {
    return Row(
      children: [
        Icon(icon, size: 15, color: CeladonColors.primary),
        const SizedBox(width: 8),
        Text(
          title,
          style: const TextStyle(
            fontSize: 11.5,
            color: CeladonColors.textSecondary,
            fontWeight: FontWeight.w600,
          ),
        ),
        const Spacer(),
        Text(
          value,
          style: const TextStyle(
            fontSize: 12,
            color: CeladonColors.textPrimary,
            fontWeight: FontWeight.w700,
          ),
        ),
      ],
    );
  }

  Widget _buildTrendStatusEmployeeRoster({
    required List<UserModel> presentEmployees,
    required List<UserModel> absentEmployees,
    required List<UserModel> lateEmployees,
    required List<UserModel> leaveEmployees,
    required String dateStr,
    bool isFutureDate = false,
  }) {
    List<UserModel> currentList;
    String statusLabel;
    Color statusColor;

    if (_selectedTrendStatusTab == 'present') {
      currentList = presentEmployees;
      statusLabel = 'Present';
      statusColor = CeladonColors.primary;
    } else if (_selectedTrendStatusTab == 'late') {
      currentList = lateEmployees;
      statusLabel = 'Late';
      statusColor = const Color(0xFFFCD34D);
    } else if (_selectedTrendStatusTab == 'leave') {
      currentList = leaveEmployees;
      statusLabel = 'On Leave';
      statusColor = const Color(0xFF38BDF8);
    } else {
      currentList = absentEmployees;
      statusLabel = 'Absent';
      statusColor = const Color(0xFFFB7185);
    }

    if (currentList.isEmpty) {
      final emptyMsg = isFutureDate
          ? 'This date is in the future. Attendance will be recorded when employees check in.'
          : 'No employees categorized as $statusLabel on this date.';
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 20, horizontal: 16),
        child: Center(
          child: Text(
            emptyMsg,
            style: const TextStyle(
              color: Color(0xFF475569),
              fontSize: 12.5,
              fontWeight: FontWeight.w600,
            ),
            textAlign: TextAlign.center,
          ),
        ),
      );
    }

    final total = currentList.length;
    final displayCount = _isTrendViewAll
        ? total
        : _trendListPaginationCount.clamp(0, total);
    final displayedEmployees = currentList.take(displayCount).toList();

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        ...displayedEmployees.map((emp) {
          final att = _getEmployeeAttendanceOnDate(emp, dateStr);
          final empName = emp.name.isNotEmpty ? emp.name : emp.username;

          final parsedTargetDate = DateTime.tryParse(dateStr);
          final isBeforeCutoffToday = parsedTargetDate != null &&
              _isTodayBeforeWorkCutoff(parsedTargetDate);
          String timingInfo = isBeforeCutoffToday
              ? 'Not checked in yet'
              : 'No check-in record';
          if (att != null) {
            final st = att.status.toLowerCase();
            if (st == 'late' || _selectedTrendStatusTab == 'late') {
              timingInfo = 'In: ${att.checkIn ?? "--"} (Late arrival)';
            } else if (st == 'present') {
              timingInfo =
                  'In: ${att.checkIn ?? "--"} • Out: ${att.checkOut ?? "--"}';
            } else if (st == 'half_day') {
              timingInfo = 'Half Day shift';
            }
          } else if (_selectedTrendStatusTab == 'leave') {
            final empId = emp.userId.isNotEmpty ? emp.userId : emp.id;
            final approvedMatch = _leaves.where(
              (l) =>
                  l.isApproved &&
                  (dateStr.isEmpty || l.coversDate(dateStr)) &&
                  (l.userId == emp.userId ||
                      l.userId == emp.id ||
                      l.userId == emp.username),
            );
            final leaveTypeLabel = approvedMatch.isNotEmpty
                ? approvedMatch.first.displayType
                : 'Approved Leave';
            timingInfo = 'ID: $empId • $leaveTypeLabel';
          } else if (isFutureDate && _selectedTrendStatusTab == 'present') {
            timingInfo = 'Upcoming Shift: Starts ${_workSchedule.checkInTime}';
          } else if (_selectedTrendFilter == 'Month') {
            final stats = _getEmployeeWeekAttendanceStats(
              emp,
              _selectedMonthIndex,
              1,
              31,
            );
            if ((stats['totalAttended'] as int) > 0) {
              timingInfo =
                  '${stats["presentDays"]} on-time • ${stats["lateDays"]} late';
            }
          }

          return Padding(
            padding: const EdgeInsets.symmetric(vertical: 4),
            child: InkWell(
              onTap: () {
                setState(() {
                  _selectedTrendDetailEmployee = emp;
                });
              },
              borderRadius: BorderRadius.circular(10),
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
                decoration: BoxDecoration(
                  color: CeladonColors.searchBackground,
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: CeladonColors.border),
                ),
                child: Row(
                  children: [
                    Container(
                      width: 32,
                      height: 32,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: statusColor.withValues(alpha: 0.15),
                        border: Border.all(
                          color: statusColor.withValues(alpha: 0.45),
                        ),
                      ),
                      alignment: Alignment.center,
                      child: Text(
                        empName.isNotEmpty ? empName[0].toUpperCase() : 'E',
                        style: TextStyle(
                          fontWeight: FontWeight.w800,
                          color: statusColor,
                          fontSize: 12,
                        ),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            empName,
                            style: const TextStyle(
                              fontSize: 12.5,
                              fontWeight: FontWeight.w700,
                              color: CeladonColors.textPrimary,
                            ),
                            overflow: TextOverflow.ellipsis,
                          ),
                          Text(
                            timingInfo,
                            style: const TextStyle(
                              fontSize: 10.5,
                              fontWeight: FontWeight.w500,
                              color: CeladonColors.textSecondary,
                            ),
                            overflow: TextOverflow.ellipsis,
                          ),
                        ],
                      ),
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 7,
                        vertical: 3,
                      ),
                      decoration: BoxDecoration(
                        color: statusColor.withValues(alpha: 0.15),
                        borderRadius: BorderRadius.circular(6),
                        border: Border.all(
                          color: statusColor.withValues(alpha: 0.35),
                        ),
                      ),
                      child: Text(
                        statusLabel,
                        style: TextStyle(
                          fontSize: 10,
                          fontWeight: FontWeight.w800,
                          color: statusColor,
                        ),
                      ),
                    ),
                    const SizedBox(width: 4),
                    const Icon(
                      Icons.chevron_right_rounded,
                      size: 18,
                      color: CeladonColors.textMuted,
                    ),
                  ],
                ),
              ),
            ),
          );
        }),

        // Pagination & View All Controls
        if (total > 3) ...[
          const SizedBox(height: 10),
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              if (!_isTrendViewAll && displayCount < total) ...[
                InkWell(
                  onTap: () {
                    setState(() {
                      _trendListPaginationCount += 3;
                    });
                  },
                  borderRadius: BorderRadius.circular(8),
                  child: Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 6,
                    ),
                    decoration: BoxDecoration(
                      color: CeladonColors.primaryLight,
                      borderRadius: BorderRadius.circular(8),
                      border: Border.all(
                        color: CeladonColors.primary.withValues(alpha: 0.35),
                      ),
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: const [
                        Icon(
                          Icons.expand_more_rounded,
                          size: 16,
                          color: CeladonColors.primary,
                        ),
                        SizedBox(width: 4),
                        Text(
                          'Load Next 3',
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w700,
                            color: CeladonColors.primary,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(width: 10),
              ],
              InkWell(
                onTap: () {
                  setState(() {
                    _isTrendViewAll = !_isTrendViewAll;
                    if (!_isTrendViewAll) {
                      _trendListPaginationCount = 3;
                    }
                  });
                },
                borderRadius: BorderRadius.circular(8),
                child: Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 12,
                    vertical: 6,
                  ),
                  decoration: BoxDecoration(
                    color: Colors.white.withValues(alpha: 0.10),
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(color: Colors.white24),
                  ),
                  child: Text(
                    _isTrendViewAll ? 'Show Less (3)' : 'View All ($total)',
                    style: const TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                      color: Colors.white,
                    ),
                  ),
                ),
              ),
            ],
          ),
        ],
      ],
    );
  }

  // Full Year Annual Performance Summary Card
  Widget _buildYearEmployeeDetailsCard() {
    final employees = _employeesInSelectedYear;

    return _buildGlassCard(
      borderRadius: 20,
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    '$_selectedYear Annual Performance',
                    style: const TextStyle(
                      fontSize: 13.5,
                      fontWeight: FontWeight.w800,
                      color: Color(0xFF0F172A),
                    ),
                  ),
                  const SizedBox(height: 2),
                  const Text(
                    'Full Year Team Attendance Summary',
                    style: TextStyle(
                      fontSize: 10.5,
                      fontWeight: FontWeight.w600,
                      color: Color(0xFF475569),
                    ),
                  ),
                ],
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                decoration: BoxDecoration(
                  color: CeladonColors.primary.withValues(alpha: 0.18),
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(
                    color: CeladonColors.primary.withValues(alpha: 0.35),
                  ),
                ),
                child: Text(
                  '$_yearAttendanceRate% Annual Rate',
                  style: const TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w800,
                    color: CeladonColors.primary,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              _buildStatusCountBadge(
                'Attended Logs',
                _yearAttendedCount,
                CeladonColors.primary,
              ),
              const SizedBox(width: 6),
              _buildStatusCountBadge(
                'Late Logs',
                _yearLateCount,
                const Color(0xFFFCD34D),
              ),
              const SizedBox(width: 6),
              _buildStatusCountBadge(
                'Leaves Approved',
                _yearLeaveCount,
                const Color(0xFF38BDF8),
              ),
            ],
          ),
          const SizedBox(height: 12),
          const Divider(color: Color(0xFFE2E8F0), height: 1),
          const SizedBox(height: 8),

          if (employees.isEmpty)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 8),
              child: Text(
                'No employees active in this year.',
                style: TextStyle(
                  color: Color(0xFF475569),
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                ),
              ),
            )
          else
            ...employees.map((emp) {
              final stats = _getEmployeeYearAttendanceStats(emp);
              final presentDays = stats['presentDays'] as int;
              final lateDays = stats['lateDays'] as int;
              final leaveDays = stats['leaveDays'] as int;
              final totalAttended = stats['totalAttended'] as int;

              final empName = emp.name.isNotEmpty ? emp.name : emp.username;

              return Padding(
                padding: const EdgeInsets.symmetric(vertical: 5),
                child: Row(
                  children: [
                    Container(
                      width: 30,
                      height: 30,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: CeladonColors.primary.withValues(alpha: 0.18),
                        border: Border.all(
                          color: CeladonColors.primary.withValues(alpha: 0.40),
                        ),
                      ),
                      alignment: Alignment.center,
                      child: Text(
                        empName.isNotEmpty ? empName[0].toUpperCase() : 'E',
                        style: const TextStyle(
                          fontWeight: FontWeight.w800,
                          color: CeladonColors.primary,
                          fontSize: 12,
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            empName,
                            style: const TextStyle(
                              fontSize: 12.5,
                              fontWeight: FontWeight.w700,
                              color: Color(0xFF0F172A),
                            ),
                            overflow: TextOverflow.ellipsis,
                          ),
                          Text(
                            '$totalAttended logs ($presentDays on-time, $lateDays late) • $leaveDays leaves',
                            style: const TextStyle(
                              fontSize: 10.5,
                              fontWeight: FontWeight.w500,
                              color: Color(0xFF475569),
                            ),
                            overflow: TextOverflow.ellipsis,
                          ),
                        ],
                      ),
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 7,
                        vertical: 3,
                      ),
                      decoration: BoxDecoration(
                        color: CeladonColors.primary.withValues(alpha: 0.15),
                        borderRadius: BorderRadius.circular(6),
                        border: Border.all(
                          color: CeladonColors.primary.withValues(alpha: 0.35),
                        ),
                      ),
                      child: Text(
                        '$totalAttended logs',
                        style: const TextStyle(
                          fontSize: 10,
                          fontWeight: FontWeight.w800,
                          color: CeladonColors.primary,
                        ),
                      ),
                    ),
                  ],
                ),
              );
            }),
        ],
      ),
    );
  }

  Widget _buildStatusCountBadge(String label, int count, Color color) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 6),
        decoration: BoxDecoration(
          color: color.withValues(alpha: 0.15),
          borderRadius: BorderRadius.circular(8),
          border: Border.all(color: color.withValues(alpha: 0.35)),
        ),
        child: Column(
          children: [
            Text(
              '$count',
              style: TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w900,
                color: color,
              ),
            ),
            const SizedBox(height: 1),
            Text(
              label,
              style: TextStyle(
                fontSize: 9.5,
                fontWeight: FontWeight.w800,
                color: color,
              ),
            ),
          ],
        ),
      ),
    );
  }

  // ---------------------------------------------------------
  // TAB 1: EMPLOYEES DIRECTORY (Image 1, Screen 3)
  // ---------------------------------------------------------
  Widget _buildEmployeesTab() {
    List<UserModel> filtered = _allNonAdminEmployees;

    // Search text filter
    if (_employeeSearchQuery.isNotEmpty) {
      final q = _employeeSearchQuery.toLowerCase();
      filtered = filtered.where((u) {
        return u.name.toLowerCase().contains(q) ||
            u.username.toLowerCase().contains(q) ||
            (u.department != null && u.department!.toLowerCase().contains(q)) ||
            (u.designation != null &&
                u.designation!.toLowerCase().contains(q)) ||
            u.role.toLowerCase().contains(q);
      }).toList();
    }

    // Status filter segment: 0=All, 1=Active, 2=On Leave, 3=Inactive
    if (_selectedEmployeeFilter == 1) {
      filtered = filtered
          .where((u) => _getEmployeeTodayAttendance(u) != null)
          .toList();
    } else if (_selectedEmployeeFilter == 2) {
      final leaveUserIds = _leaves
          .where((l) => l.isApproved)
          .map((l) => l.userId.toLowerCase())
          .toSet();
      filtered = filtered
          .where(
            (u) =>
                leaveUserIds.contains(u.userId.toLowerCase()) ||
                leaveUserIds.contains(u.username.toLowerCase()),
          )
          .toList();
    } else if (_selectedEmployeeFilter == 3) {
      filtered = filtered
          .where((u) => _getEmployeeTodayAttendance(u) == null)
          .toList();
    }

    // Role filter matching website UsersModule.jsx (owner excluded from employee list)
    if (_selectedEmployeeRoleFilter != 'all') {
      filtered = filtered.where((u) {
        final r = u.role.toLowerCase().trim();
        return r == _selectedEmployeeRoleFilter;
      }).toList();
    }

    // Department filter matching website
    if (_selectedEmployeeDeptFilter != 'all') {
      filtered = filtered.where((u) {
        final dept = (u.department ?? '').trim().toLowerCase();
        return dept == _selectedEmployeeDeptFilter.toLowerCase();
      }).toList();
    }

    final hasActiveRoleOrDept =
        _selectedEmployeeRoleFilter != 'all' ||
        _selectedEmployeeDeptFilter != 'all';

    return Padding(
      padding: const EdgeInsets.fromLTRB(18, 14, 18, 0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // Header with + Add Employee Button
          ReGenPageHeader(
            title: 'Employees',
            subtitle: 'Manage team members and employee directory.',
            onBack: () => _navigateToCompanyPage('home'),
            backTooltip: 'Back to Home',
            trailing: InkWell(
              onTap: _showAddEmployeeDialog,
              borderRadius: BorderRadius.circular(10),
              child: Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 14,
                  vertical: 8,
                ),
                decoration: BoxDecoration(
                  color: CeladonColors.primary,
                  borderRadius: BorderRadius.circular(10),
                  boxShadow: [
                    BoxShadow(
                      color: CeladonColors.primary.withValues(alpha: 0.25),
                      blurRadius: 6,
                      offset: const Offset(0, 2),
                    ),
                  ],
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: const [
                    Icon(Icons.add_rounded, size: 16, color: Colors.white),
                    SizedBox(width: 4),
                    Text(
                      'Add Employee',
                      style: TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w700,
                        color: Colors.white,
                        letterSpacing: 0.1,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
          const SizedBox(height: 14),

          // Search Bar & Filter Button (Exact Match to User Image 2)
          _buildCompanyTypingBox(
            controller: _employeeSearchController,
            hintText: 'Search employees...',
            prefixIcon: Icons.search_rounded,
            onChanged: (val) => setState(() => _employeeSearchQuery = val),
            suffixWidget: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (_employeeSearchQuery.isNotEmpty)
                  GestureDetector(
                    onTap: () {
                      _employeeSearchController.clear();
                      setState(() => _employeeSearchQuery = '');
                    },
                    child: const Padding(
                      padding: EdgeInsets.symmetric(horizontal: 4),
                      child: Icon(
                        Icons.close_rounded,
                        size: 18,
                        color: Color(0xFFBACCC3),
                      ),
                    ),
                  ),
                GestureDetector(
                  onTap: _showEmployeeFilterSheet,
                  child: Padding(
                    padding: const EdgeInsets.only(left: 4, right: 2),
                    child: Stack(
                      clipBehavior: Clip.none,
                      children: [
                        Icon(
                          Icons.filter_list_rounded,
                          size: 20,
                          color: hasActiveRoleOrDept
                              ? CeladonColors.primary
                              : const Color(0xFF94A3B8),
                        ),
                        if (hasActiveRoleOrDept)
                          Positioned(
                            top: -2,
                            right: -2,
                            child: Container(
                              width: 7,
                              height: 7,
                              decoration: const BoxDecoration(
                                color: CeladonColors.primary,
                                shape: BoxShape.circle,
                              ),
                            ),
                          ),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),

          // Active Role / Dept Filter Badges (from Website Filter)
          if (hasActiveRoleOrDept) ...[
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                children: [
                  if (_selectedEmployeeRoleFilter != 'all')
                    Padding(
                      padding: const EdgeInsets.only(right: 6),
                      child: _buildActiveFilterBadge(
                        'Role: ${_selectedEmployeeRoleFilter.toUpperCase()}',
                        () =>
                            setState(() => _selectedEmployeeRoleFilter = 'all'),
                      ),
                    ),
                  if (_selectedEmployeeDeptFilter != 'all')
                    Padding(
                      padding: const EdgeInsets.only(right: 6),
                      child: _buildActiveFilterBadge(
                        'Dept: $_selectedEmployeeDeptFilter',
                        () =>
                            setState(() => _selectedEmployeeDeptFilter = 'all'),
                      ),
                    ),
                  GestureDetector(
                    onTap: () {
                      setState(() {
                        _selectedEmployeeRoleFilter = 'all';
                        _selectedEmployeeDeptFilter = 'all';
                      });
                    },
                    child: const Padding(
                      padding: EdgeInsets.symmetric(horizontal: 6, vertical: 4),
                      child: Text(
                        'Clear filters',
                        style: TextStyle(
                          fontSize: 11.5,
                          fontWeight: FontWeight.w700,
                          color: CeladonColors.primary,
                          decoration: TextDecoration.underline,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 10),
          ],

          // Employees List Cards (Image 1 Screen 3)
          Expanded(
            child: filtered.isEmpty
                ? _buildEmptyDarkState('No employees found matching filter.')
                : ListView.builder(
                    itemCount: filtered.length,
                    itemBuilder: (ctx, idx) =>
                        _buildEmployeeCard(filtered[idx]),
                  ),
          ),
        ],
      ),
    );
  }

  Widget _buildActiveFilterBadge(String label, VoidCallback onClear) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
      decoration: BoxDecoration(
        color: CeladonColors.primary.withValues(alpha: 0.18),
        borderRadius: BorderRadius.circular(8),
        border: Border.all(
          color: CeladonColors.primary.withValues(alpha: 0.35),
          width: 1.0,
        ),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            label,
            style: const TextStyle(
              fontSize: 11,
              fontWeight: FontWeight.w700,
              color: Color(0xFF6EE7B7),
            ),
          ),
          const SizedBox(width: 4),
          GestureDetector(
            onTap: onClear,
            child: const Icon(
              Icons.close_rounded,
              size: 14,
              color: Color(0xFF6EE7B7),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildSegmentChip(
    String label,
    int index,
    int selectedIndex,
    Function(int) onSelected,
  ) {
    final isSelected = index == selectedIndex;
    return GestureDetector(
      onTap: () => onSelected(index),
      child: Container(
        alignment: Alignment.center,
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8.5),
        constraints: const BoxConstraints(minWidth: 48),
        decoration: BoxDecoration(
          color: isSelected
              ? CeladonColors.primary
              : CeladonColors.cardBackground,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(
            color: isSelected ? CeladonColors.primary : CeladonColors.border,
            width: 1.0,
          ),
          boxShadow: isSelected
              ? [
                  BoxShadow(
                    color: CeladonColors.primary.withValues(alpha: 0.25),
                    blurRadius: 6,
                    offset: const Offset(0, 2),
                  ),
                ]
              : null,
        ),
        child: Text(
          label,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(
            fontSize: 12.5,
            fontWeight: isSelected ? FontWeight.w800 : FontWeight.w600,
            color: isSelected ? Colors.white : CeladonColors.textSecondary,
          ),
        ),
      ),
    );
  }

  Widget _buildEmployeeAvatar(UserModel emp, {double size = 44}) {
    final empName = emp.name.isNotEmpty ? emp.name : emp.username;
    final initial = empName.isNotEmpty ? empName[0].toUpperCase() : 'E';

    if (emp.avatar != null && emp.avatar!.isNotEmpty) {
      Widget imageWidget;
      if (emp.avatar!.startsWith('data:image')) {
        final bytes = AvatarDecodeCache.decode(emp.avatar!);
        if (bytes != null) {
          imageWidget = Image.memory(
            bytes,
            fit: BoxFit.cover,
            cacheWidth: 160,
            errorBuilder: (context, error, stackTrace) =>
                _buildAvatarFallback(empName, initial, size: size),
          );
        } else {
          imageWidget = _buildAvatarFallback(empName, initial, size: size);
        }
      } else {
        imageWidget = Image.network(
          AppConfig.resolveMediaUrl(emp.avatar!),
          fit: BoxFit.cover,
          cacheWidth: 160,
          errorBuilder: (context, error, stackTrace) =>
              _buildAvatarFallback(empName, initial, size: size),
        );
      }

      return Container(
        width: size,
        height: size,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          border: Border.all(
            color: CeladonColors.primary.withValues(alpha: 0.35),
            width: 1.2,
          ),
        ),
        child: ClipOval(child: imageWidget),
      );
    }

    return _buildAvatarFallback(empName, initial, size: size);
  }

  Widget _buildAvatarFallback(String name, String initial, {double size = 44}) {
    final colorHash = name.hashCode.abs() % 4;
    final bgColors = [
      const Color(0xFFE8F3EC),
      const Color(0xFFEFF6FF),
      const Color(0xFFF3E8FF),
      const Color(0xFFFEF3C7),
    ];
    final accentColors = [
      const Color(0xFF087A4B),
      const Color(0xFF3186C8),
      const Color(0xFF7C3AED),
      const Color(0xFFD97706),
    ];
    final bg = bgColors[colorHash];
    final accent = accentColors[colorHash];

    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        color: bg,
        border: Border.all(color: accent.withValues(alpha: 0.50), width: 1.2),
        boxShadow: [
          BoxShadow(
            color: bg.withValues(alpha: 0.4),
            blurRadius: 8,
            offset: const Offset(0, 2),
          ),
        ],
      ),
      alignment: Alignment.center,
      child: Text(
        initial,
        style: TextStyle(
          fontSize: 17,
          fontWeight: FontWeight.w800,
          color: accent,
        ),
      ),
    );
  }

  Widget _buildEmployeeCard(UserModel emp) {
    final todayAtt = _getEmployeeTodayAttendance(emp);
    final isPresent = todayAtt != null;
    final isOnLeave = _leaves.any(
      (l) =>
          l.isApproved &&
          (l.userId.toLowerCase() == emp.userId.toLowerCase() ||
              l.userId.toLowerCase() == emp.username.toLowerCase()),
    );

    String statusText = 'Active';
    Color statusColor = const Color(0xFF22C55E);

    if (isOnLeave) {
      statusText = 'On Leave';
      statusColor = const Color(0xFFF59E0B);
    } else if (!isPresent) {
      statusText = 'Inactive';
      statusColor = const Color(0xFF94A398);
    }

    final designation = emp.designation?.isNotEmpty == true
        ? emp.designation!
        : (emp.department?.isNotEmpty == true
              ? emp.department!
              : emp.roleDisplayName);

    final empName = emp.name.isNotEmpty ? emp.name : emp.username;

    return _buildGlassCard(
      borderRadius: 16,
      margin: const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      child: Row(
        children: [
          // Avatar
          _buildEmployeeAvatar(emp),
          const SizedBox(width: 14),

          // Name, Designation, and Status (3 lines matching user reference image)
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  empName,
                  style: const TextStyle(
                    fontSize: 15.5,
                    fontWeight: FontWeight.w700,
                    color: CeladonColors.textPrimary,
                    letterSpacing: -0.2,
                  ),
                  overflow: TextOverflow.ellipsis,
                ),
                const SizedBox(height: 2),
                Text(
                  designation,
                  style: const TextStyle(
                    fontSize: 12.5,
                    fontWeight: FontWeight.w400,
                    color: CeladonColors.textSecondary,
                  ),
                  overflow: TextOverflow.ellipsis,
                ),
                const SizedBox(height: 3),
                Text(
                  statusText,
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w700,
                    color: statusColor,
                  ),
                ),
              ],
            ),
          ),

          // Three dots menu on right (Edit and Delete options only)
          IconButton(
            icon: const Icon(
              Icons.more_vert_rounded,
              size: 20,
              color: CeladonColors.textMuted,
            ),
            onPressed: () => _showEmployeeActionMenu(emp),
            padding: EdgeInsets.zero,
            constraints: const BoxConstraints(),
          ),
        ],
      ),
    );
  }

  void _showEmployeeActionMenu(UserModel emp) {
    showModalBottomSheet(
      context: context,
      backgroundColor: Colors.transparent,
      builder: (ctx) => ClipRRect(
        borderRadius: const BorderRadius.vertical(top: Radius.circular(22)),
        child: Container(
          padding: const EdgeInsets.fromLTRB(20, 16, 20, 28),
          decoration: BoxDecoration(
            color: CeladonColors.cardBackground,
            borderRadius: const BorderRadius.vertical(top: Radius.circular(22)),
            border: Border.all(color: CeladonColors.border),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Center(
                child: Container(
                  width: 40,
                  height: 4,
                  margin: const EdgeInsets.only(bottom: 14),
                  decoration: BoxDecoration(
                    color: CeladonColors.border,
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
              ),
              Text(
                emp.name.isNotEmpty ? emp.name : emp.username,
                style: const TextStyle(
                  fontSize: 16.5,
                  fontWeight: FontWeight.w800,
                  color: CeladonColors.textPrimary,
                ),
              ),
              const SizedBox(height: 2),
              Text(
                'ID: ${emp.userId.isNotEmpty ? emp.userId : emp.id} • ${emp.designation ?? emp.roleDisplayName}',
                style: const TextStyle(
                  fontSize: 12,
                  color: CeladonColors.textSecondary,
                ),
              ),
              const SizedBox(height: 16),
              Material(
                color: Colors.transparent,
                child: ListTile(
                  leading: Container(
                    padding: const EdgeInsets.all(8),
                    decoration: BoxDecoration(
                      color: CeladonColors.primaryLight,
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: const Icon(
                      Icons.edit_outlined,
                      color: CeladonColors.primary,
                      size: 20,
                    ),
                  ),
                  title: const Text(
                    'Edit',
                    style: TextStyle(
                      color: CeladonColors.textPrimary,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  subtitle: const Text(
                    'Update credentials, username, password, or role',
                    style: TextStyle(
                      color: CeladonColors.textSecondary,
                      fontSize: 11,
                    ),
                  ),
                  onTap: () {
                    Navigator.pop(ctx);
                    _showEditEmployeeDialog(emp);
                  },
                ),
              ),
              const Divider(color: CeladonColors.divider, height: 16),
              Material(
                color: Colors.transparent,
                child: ListTile(
                  leading: Container(
                    padding: const EdgeInsets.all(8),
                    decoration: BoxDecoration(
                      color: CeladonColors.error.withValues(alpha: 0.12),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: const Icon(
                      Icons.delete_outline_rounded,
                      color: CeladonColors.error,
                      size: 20,
                    ),
                  ),
                  title: const Text(
                    'Delete',
                    style: TextStyle(
                      color: CeladonColors.error,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  subtitle: const Text(
                    'Remove from company roster & revoke login credentials',
                    style: TextStyle(
                      color: CeladonColors.textSecondary,
                      fontSize: 11,
                    ),
                  ),
                  onTap: () {
                    Navigator.pop(ctx);
                    _confirmDeleteEmployee(emp);
                  },
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _confirmDeleteEmployee(UserModel emp) async {
    final empName = emp.name.isNotEmpty ? emp.name : emp.username;
    final empId = emp.userId.isNotEmpty ? emp.userId : emp.id;

    const presets = [
      'Employment terminated',
      'Employee resignation',
      'Duplicate employee account',
      'Account created incorrectly',
      'Other administrative reason',
    ];
    String selectedPreset = presets.first;
    final customReasonCtrl = TextEditingController();
    String? reasonErr;

    final reasonResult = await showDialog<String>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlgState) => AlertDialog(
          backgroundColor: CeladonColors.cardBackground,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(18),
            side: const BorderSide(color: CeladonColors.border),
          ),
          title: Row(
            children: const [
              Icon(
                Icons.warning_amber_rounded,
                color: CeladonColors.error,
                size: 24,
              ),
              SizedBox(width: 10),
              Text(
                'Remove Employee',
                style: TextStyle(
                  color: CeladonColors.textPrimary,
                  fontWeight: FontWeight.w800,
                  fontSize: 17,
                ),
              ),
            ],
          ),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Removing "$empName" will revoke their login access and synchronize with Super Admin.',
                  style: const TextStyle(
                    color: CeladonColors.textSecondary,
                    fontSize: 13,
                    height: 1.4,
                  ),
                ),
                const SizedBox(height: 12),
                const Text('Removal Reason *', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                const SizedBox(height: 6),
                DropdownButtonFormField<String>(
                  initialValue: selectedPreset,
                  isExpanded: true,
                  decoration: InputDecoration(
                    isDense: true,
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(10)),
                  ),
                  items: presets.map((p) => DropdownMenuItem(value: p, child: Text(p, overflow: TextOverflow.ellipsis))).toList(),
                  onChanged: (v) {
                    if (v != null) setDlgState(() => selectedPreset = v);
                  },
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: customReasonCtrl,
                  maxLines: 2,
                  decoration: InputDecoration(
                    labelText: selectedPreset == 'Other administrative reason' ? 'Custom Reason (Required) *' : 'Additional Details (Optional)',
                    isDense: true,
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(10)),
                  ),
                ),
                if (reasonErr != null) ...[
                  const SizedBox(height: 6),
                  Text(reasonErr!, style: const TextStyle(color: CeladonColors.error, fontSize: 12)),
                ],
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(null),
              child: const Text(
                'Cancel',
                style: TextStyle(
                  color: CeladonColors.textMuted,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
            ElevatedButton(
              style: ElevatedButton.styleFrom(
                backgroundColor: const Color(0xFFEF4444),
                foregroundColor: Colors.white,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(10),
                ),
              ),
              onPressed: () {
                final reason = selectedPreset == 'Other administrative reason'
                    ? customReasonCtrl.text.trim()
                    : (customReasonCtrl.text.trim().isNotEmpty ? customReasonCtrl.text.trim() : selectedPreset);
                if (reason.length < 3) {
                  setDlgState(() => reasonErr = 'Please enter a removal reason (min 3 chars).');
                  return;
                }
                Navigator.of(ctx).pop(reason);
              },
              child: const Text(
                'Confirm Employee Removal',
                style: TextStyle(fontWeight: FontWeight.w700),
              ),
            ),
          ],
        ),
      ),
    );
    customReasonCtrl.dispose();

    if (reasonResult != null && reasonResult.isNotEmpty) {
      try {
        await _dashboardService.deleteUser(empId, reason: reasonResult);
        await _loadCompanyData();
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              backgroundColor: CeladonColors.primary,
              content: Text(
                '✓ Employee "$empName" removed and access revoked.',
              ),
            ),
          );
        }
      } catch (e) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              backgroundColor: const Color(0xFFEF4444),
              content: Text('Failed to remove employee: $e'),
            ),
          );
        }
      }
    }
  }

  void _showEditEmployeeDialog(UserModel emp) {
    final nameCtrl = TextEditingController(text: emp.name);
    final usernameCtrl = TextEditingController(text: emp.username);
    final passwordCtrl = TextEditingController();
    final emailCtrl = TextEditingController(text: emp.email ?? '');
    final phoneCtrl = TextEditingController(text: emp.phone ?? '');
    final aadhaarCtrl = TextEditingController(text: emp.aadhaar ?? '');
    final rawDob = (emp.dateOfBirth ?? '').trim();
    final dobCtrl = TextEditingController(
      text: rawDob.length >= 10 ? rawDob.substring(0, 10) : rawDob,
    );
    final addressCtrl = TextEditingController(text: emp.address ?? '');
    final deptCtrl = TextEditingController(text: emp.department ?? '');
    final designationCtrl = TextEditingController(text: emp.designation ?? '');
    final rawJoin = (emp.joiningDate ?? '').trim();
    final joiningDateCtrl = TextEditingController(
      text: rawJoin.length >= 10 ? rawJoin.substring(0, 10) : rawJoin,
    );
    final salaryCtrl = TextEditingController(text: emp.salary ?? '');
    String role = emp.role.isNotEmpty ? emp.role : 'staff';
    bool isSaving = false;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => ClipRRect(
          borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
          child: BackdropFilter(
            filter: ImageFilter.blur(sigmaX: 16, sigmaY: 16),
            child: Container(
              padding: EdgeInsets.fromLTRB(
                20,
                16,
                20,
                MediaQuery.of(ctx).viewInsets.bottom + 24,
              ),
              decoration: BoxDecoration(
                color: CeladonColors.cardBackground,
                borderRadius: const BorderRadius.vertical(
                  top: Radius.circular(24),
                ),
                border: Border.all(color: CeladonColors.border),
              ),
              child: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Center(
                      child: Container(
                        width: 40,
                        height: 4,
                        margin: const EdgeInsets.only(bottom: 14),
                        decoration: BoxDecoration(
                          color: CeladonColors.border,
                          borderRadius: BorderRadius.circular(2),
                        ),
                      ),
                    ),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        const Text(
                          'Edit Employee Details',
                          style: TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.w800,
                            color: CeladonColors.textPrimary,
                          ),
                        ),
                        IconButton(
                          icon: const Icon(
                            Icons.close_rounded,
                            color: CeladonColors.textSecondary,
                            size: 20,
                          ),
                          onPressed: () => Navigator.pop(ctx),
                        ),
                      ],
                    ),
                    const SizedBox(height: 4),
                    const Text(
                      'Update credentials and placement. If username or password is changed, old credentials become invalid immediately.',
                      style: TextStyle(
                        fontSize: 11.5,
                        color: CeladonColors.textSecondary,
                      ),
                    ),
                    const SizedBox(height: 16),

                    _buildCompanyTypingBox(
                      controller: nameCtrl,
                      labelText: 'Full Name',
                      hintText: 'e.g. John Doe',
                      prefixIcon: Icons.badge_outlined,
                    ),
                    const SizedBox(height: 12),

                    _buildCompanyTypingBox(
                      controller: usernameCtrl,
                      labelText: 'Username (Login ID)',
                      hintText: 'e.g. jdoe',
                      prefixIcon: Icons.account_circle_outlined,
                    ),
                    const SizedBox(height: 12),

                    _buildCompanyTypingBox(
                      controller: passwordCtrl,
                      labelText: 'New Password',
                      hintText: 'Leave blank to keep current password',
                      prefixIcon: Icons.lock_outline_rounded,
                      obscureText: true,
                    ),
                    const SizedBox(height: 12),

                    _buildCompanyTypingBox(
                      controller: emailCtrl,
                      labelText: 'Email Address',
                      hintText: 'e.g. user@company.com',
                      prefixIcon: Icons.email_outlined,
                      keyboardType: TextInputType.emailAddress,
                    ),
                    const SizedBox(height: 12),

                    _buildCompanyTypingBox(
                      controller: phoneCtrl,
                      labelText: 'Phone Number *',
                      hintText: 'e.g. +91 9876543210',
                      prefixIcon: Icons.phone_outlined,
                      keyboardType: TextInputType.phone,
                    ),
                    const SizedBox(height: 12),

                    GestureDetector(
                      onTap: () async {
                        final init = DateTime.tryParse(dobCtrl.text.trim()) ?? DateTime(1998, 1, 1);
                        final picked = await showDatePicker(
                          context: ctx,
                          initialDate: init,
                          firstDate: DateTime(1950),
                          lastDate: DateTime.now(),
                        );
                        if (picked != null) {
                          setModalState(() {
                            dobCtrl.text =
                                '${picked.year}-${picked.month.toString().padLeft(2, '0')}-${picked.day.toString().padLeft(2, '0')}';
                          });
                        }
                      },
                      child: AbsorbPointer(
                        child: _buildCompanyTypingBox(
                          controller: dobCtrl,
                          labelText: 'Date of Birth',
                          hintText: 'YYYY-MM-DD',
                          prefixIcon: Icons.cake_outlined,
                        ),
                      ),
                    ),
                    const SizedBox(height: 12),

                    _buildCompanyTypingBox(
                      controller: aadhaarCtrl,
                      labelText: 'Aadhaar Number (12 Digits)',
                      hintText: 'e.g. 234567890123',
                      prefixIcon: Icons.credit_card_outlined,
                      keyboardType: TextInputType.number,
                    ),
                    const SizedBox(height: 12),

                    _buildCompanyTypingBox(
                      controller: addressCtrl,
                      labelText: 'Address',
                      hintText: 'Enter residential address',
                      prefixIcon: Icons.home_outlined,
                    ),
                    const SizedBox(height: 12),

                    _buildCompanyTypingBox(
                      controller: designationCtrl,
                      labelText: 'Designation',
                      hintText: 'e.g. Software Engineer',
                      prefixIcon: Icons.work_outline_rounded,
                    ),
                    const SizedBox(height: 12),

                    _buildCompanyTypingBox(
                      controller: deptCtrl,
                      labelText: 'Department',
                      hintText: 'e.g. Engineering',
                      prefixIcon: Icons.domain_rounded,
                    ),
                    const SizedBox(height: 12),

                    GestureDetector(
                      onTap: () async {
                        final init = DateTime.tryParse(joiningDateCtrl.text.trim()) ??
                            emp.joinedDate;
                        final picked = await showDatePicker(
                          context: ctx,
                          initialDate: init,
                          firstDate: DateTime(2000),
                          lastDate: DateTime.now().add(const Duration(days: 365)),
                        );
                        if (picked != null) {
                          final fmt =
                              '${picked.year.toString().padLeft(4, '0')}-${picked.month.toString().padLeft(2, '0')}-${picked.day.toString().padLeft(2, '0')}';
                          setModalState(() => joiningDateCtrl.text = fmt);
                        }
                      },
                      child: AbsorbPointer(
                        child: _buildCompanyTypingBox(
                          controller: joiningDateCtrl,
                          labelText: 'Date of Joining (YYYY-MM-DD)',
                          hintText: 'Tap to select joining date',
                          prefixIcon: Icons.calendar_today_rounded,
                        ),
                      ),
                    ),
                    const SizedBox(height: 12),

                    _buildCompanyTypingBox(
                      controller: salaryCtrl,
                      labelText: 'Monthly Salary (INR)',
                      hintText: 'e.g. 50000',
                      prefixIcon: Icons.currency_rupee_rounded,
                      keyboardType: const TextInputType.numberWithOptions(decimal: true),
                    ),
                    const SizedBox(height: 14),

                    // Role Selector
                    const Text(
                      'Employee Role',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                        color: CeladonColors.textSecondary,
                      ),
                    ),
                    const SizedBox(height: 6),
                    Row(
                      children: ['staff', 'intern', 'freelancer'].map((
                        r,
                      ) {
                        final isSel = role == r;
                        return Expanded(
                          child: Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 2),
                            child: InkWell(
                              onTap: () => setModalState(() => role = r),
                              borderRadius: BorderRadius.circular(8),
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                  vertical: 8,
                                ),
                                alignment: Alignment.center,
                                decoration: BoxDecoration(
                                  color: isSel
                                      ? CeladonColors.primary
                                      : CeladonColors.searchBackground,
                                  borderRadius: BorderRadius.circular(8),
                                  border: Border.all(
                                    color: isSel
                                        ? CeladonColors.primary
                                        : CeladonColors.border,
                                  ),
                                ),
                                child: Text(
                                  r.toUpperCase(),
                                  style: TextStyle(
                                    fontSize: 10.5,
                                    fontWeight: isSel
                                        ? FontWeight.w800
                                        : FontWeight.w600,
                                    color: isSel
                                        ? Colors.white
                                        : CeladonColors.textSecondary,
                                  ),
                                ),
                              ),
                            ),
                          ),
                        );
                      }).toList(),
                    ),
                    const SizedBox(height: 20),

                    // Save Button
                    InkWell(
                      onTap: isSaving
                          ? null
                          : () async {
                              final newName = nameCtrl.text.trim();
                              final newUsername = usernameCtrl.text.trim();
                              final newPhone = phoneCtrl.text.trim();
                              if (newName.isEmpty || newUsername.isEmpty) {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  const SnackBar(
                                    backgroundColor: Color(0xFFEF4444),
                                    content: Text(
                                      'Name and username are required.',
                                    ),
                                  ),
                                );
                                return;
                              }
                              if (newPhone.isEmpty || !RegExp(r'^\+?[0-9\s-]{10,16}$').hasMatch(newPhone)) {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  const SnackBar(
                                    backgroundColor: Color(0xFFEF4444),
                                    content: Text(
                                      'Valid Phone Number is required (at least 10 digits).',
                                    ),
                                  ),
                                );
                                return;
                              }
                              final aadhaarDigits = aadhaarCtrl.text.replaceAll(RegExp(r'\D'), '');
                              if (aadhaarDigits.isNotEmpty &&
                                  (aadhaarDigits.length != 12 || RegExp(r'^[01]').hasMatch(aadhaarDigits))) {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  const SnackBar(
                                    backgroundColor: Color(0xFFEF4444),
                                    content: Text(
                                      'Aadhaar must be 12 digits and cannot start with 0 or 1.',
                                    ),
                                  ),
                                );
                                return;
                              }

                              setModalState(() => isSaving = true);
                              final payload = <String, dynamic>{
                                'name': newName,
                                'username': newUsername,
                                'email': emailCtrl.text.trim(),
                                'phone': newPhone,
                                'department': deptCtrl.text.trim(),
                                'designation': designationCtrl.text.trim(),
                                'role': role,
                              };
                              if (dobCtrl.text.trim().isNotEmpty) {
                                payload['dateOfBirth'] = dobCtrl.text.trim();
                              }
                              if (aadhaarDigits.isNotEmpty) {
                                payload['aadhaar'] = aadhaarDigits;
                              }
                              if (addressCtrl.text.trim().isNotEmpty) {
                                payload['address'] = addressCtrl.text.trim();
                              }
                              if (joiningDateCtrl.text.trim().isNotEmpty) {
                                payload['joiningDate'] = joiningDateCtrl.text.trim();
                              }
                              if (salaryCtrl.text.trim().isNotEmpty) {
                                payload['salary'] = salaryCtrl.text.trim();
                              }
                              if (passwordCtrl.text.trim().isNotEmpty) {
                                payload['password'] = passwordCtrl.text.trim();
                              }

                              final empId = emp.userId.isNotEmpty
                                  ? emp.userId
                                  : emp.id;
                              try {
                                await _dashboardService.updateUser(
                                  empId,
                                  payload,
                                );
                                if (ctx.mounted) Navigator.pop(ctx);
                                await _loadCompanyData();
                                if (mounted) {
                                  ScaffoldMessenger.of(context).showSnackBar(
                                    SnackBar(
                                      backgroundColor: CeladonColors.primary,
                                      content: Text(
                                        '✓ Employee "$newName" updated successfully! Old credentials invalidated.',
                                      ),
                                    ),
                                  );
                                }
                              } catch (e) {
                                setModalState(() => isSaving = false);
                                if (mounted) {
                                  ScaffoldMessenger.of(context).showSnackBar(
                                    SnackBar(
                                      backgroundColor: const Color(0xFFEF4444),
                                      content: Text(
                                        'Failed to update employee: $e',
                                      ),
                                    ),
                                  );
                                }
                              }
                            },
                      borderRadius: BorderRadius.circular(12),
                      child: Container(
                        height: 48,
                        decoration: BoxDecoration(
                          color: CeladonColors.primary,
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(
                            color: CeladonColors.primary.withValues(
                              alpha: 0.35,
                            ),
                          ),
                          boxShadow: [
                            BoxShadow(
                              color: CeladonColors.primary.withValues(
                                alpha: 0.35,
                              ),
                              blurRadius: 8,
                              offset: const Offset(0, 2),
                            ),
                          ],
                        ),
                        alignment: Alignment.center,
                        child: isSaving
                            ? const SizedBox(
                                width: 20,
                                height: 20,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                  color: Colors.white,
                                ),
                              )
                            : const Text(
                                'Save Changes',
                                style: TextStyle(
                                  fontSize: 14.5,
                                  fontWeight: FontWeight.w800,
                                  color: Colors.white,
                                  letterSpacing: 0.2,
                                ),
                              ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  void _showEmployeeFilterSheet() {
    String tempRole = _selectedEmployeeRoleFilter;
    String tempDept = _selectedEmployeeDeptFilter;
    int tempStatus = _selectedEmployeeFilter;

    // Calculate role counts matching website UsersModule.jsx
    final roleCounts = <String, int>{'all': _users.length};
    for (final u in _users) {
      final rk = (u.role.toLowerCase() == 'param')
          ? 'owner'
          : u.role.toLowerCase();
      roleCounts[rk] = (roleCounts[rk] ?? 0) + 1;
    }

    final roleOptions = const [
      {'value': 'all', 'label': 'All'},
      {'value': 'owner', 'label': 'Owner'},
      {'value': 'admin', 'label': 'Admin'},
      {'value': 'staff', 'label': 'Staff'},
      {'value': 'intern', 'label': 'Intern'},
      {'value': 'freelancer', 'label': 'Freelancer'},
    ];

    // Unique departments from users
    final depts =
        _users
            .map((u) => (u.department ?? '').trim())
            .where((d) => d.isNotEmpty)
            .toSet()
            .toList()
          ..sort();

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => StatefulBuilder(
        builder: (context, setSheetState) {
          return ClipRRect(
            borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
            child: Container(
              constraints: BoxConstraints(
                maxHeight: MediaQuery.of(context).size.height * 0.85,
              ),
              padding: const EdgeInsets.fromLTRB(20, 16, 20, 24),
              decoration: BoxDecoration(
                color: CeladonColors.cardBackground,
                borderRadius: const BorderRadius.vertical(
                  top: Radius.circular(24),
                ),
                border: Border.all(color: CeladonColors.border, width: 1.0),
              ),
              child: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    // Handle
                    Center(
                      child: Container(
                        width: 40,
                        height: 4,
                        margin: const EdgeInsets.only(bottom: 14),
                        decoration: BoxDecoration(
                          color: CeladonColors.border,
                          borderRadius: BorderRadius.circular(2),
                        ),
                      ),
                    ),

                    // Header
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: const [
                            Text(
                              'Filter Employees',
                              style: TextStyle(
                                fontSize: 18,
                                fontWeight: FontWeight.w800,
                                color: CeladonColors.textPrimary,
                                letterSpacing: -0.2,
                              ),
                            ),
                            SizedBox(height: 2),
                            Text(
                              'Role, department, and status filters',
                              style: TextStyle(
                                fontSize: 12,
                                color: CeladonColors.textSecondary,
                              ),
                            ),
                          ],
                        ),
                        IconButton(
                          icon: const Icon(
                            Icons.close_rounded,
                            color: CeladonColors.textSecondary,
                            size: 20,
                          ),
                          onPressed: () => Navigator.pop(ctx),
                        ),
                      ],
                    ),
                    const SizedBox(height: 16),

                    // 1. ROLE FILTER SECTION (Website UsersModule.jsx)
                    _buildFilterSectionTitle('ROLE (FROM WEBSITE)'),
                    const SizedBox(height: 8),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: roleOptions.map((opt) {
                        final val = opt['value']!;
                        final isSelected = tempRole == val;
                        final count = roleCounts[val] ?? 0;
                        return GestureDetector(
                          onTap: () => setSheetState(() => tempRole = val),
                          child: Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 12,
                              vertical: 7,
                            ),
                            decoration: BoxDecoration(
                              color: isSelected
                                  ? CeladonColors.primary
                                  : CeladonColors.cardBackground,
                              borderRadius: BorderRadius.circular(10),
                              border: Border.all(
                                color: isSelected
                                    ? CeladonColors.primary
                                    : CeladonColors.border,
                                width: 1.0,
                              ),
                              boxShadow: isSelected
                                  ? [
                                      BoxShadow(
                                        color: CeladonColors.primary.withValues(
                                          alpha: 0.25,
                                        ),
                                        blurRadius: 4,
                                        offset: const Offset(0, 1),
                                      ),
                                    ]
                                  : null,
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Text(
                                  opt['label']!,
                                  style: TextStyle(
                                    fontSize: 12.5,
                                    fontWeight: isSelected
                                        ? FontWeight.w800
                                        : FontWeight.w600,
                                    color: isSelected
                                        ? Colors.white
                                        : CeladonColors.textPrimary,
                                  ),
                                ),
                                const SizedBox(width: 5),
                                Container(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 5,
                                    vertical: 1,
                                  ),
                                  decoration: BoxDecoration(
                                    color: isSelected
                                        ? Colors.white.withValues(alpha: 0.22)
                                        : CeladonColors.primaryLight,
                                    borderRadius: BorderRadius.circular(6),
                                  ),
                                  child: Text(
                                    '$count',
                                    style: TextStyle(
                                      fontSize: 10.5,
                                      fontWeight: FontWeight.w800,
                                      color: isSelected
                                          ? Colors.white
                                          : CeladonColors.primary,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        );
                      }).toList(),
                    ),
                    const SizedBox(height: 18),

                    // 2. DEPARTMENT FILTER SECTION
                    if (depts.isNotEmpty) ...[
                      _buildFilterSectionTitle('DEPARTMENT'),
                      const SizedBox(height: 8),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: [
                          GestureDetector(
                            onTap: () => setSheetState(() => tempDept = 'all'),
                            child: Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 12,
                                vertical: 7,
                              ),
                              decoration: BoxDecoration(
                                color: tempDept == 'all'
                                    ? CeladonColors.primary
                                    : CeladonColors.cardBackground,
                                borderRadius: BorderRadius.circular(10),
                                border: Border.all(
                                  color: tempDept == 'all'
                                      ? CeladonColors.primary
                                      : CeladonColors.border,
                                ),
                              ),
                              child: Text(
                                'All Departments',
                                style: TextStyle(
                                  fontSize: 12,
                                  fontWeight: tempDept == 'all'
                                      ? FontWeight.w800
                                      : FontWeight.w600,
                                  color: tempDept == 'all'
                                      ? Colors.white
                                      : CeladonColors.textPrimary,
                                ),
                              ),
                            ),
                          ),
                          ...depts.map((d) {
                            final isSelected =
                                tempDept.toLowerCase() == d.toLowerCase();
                            return GestureDetector(
                              onTap: () => setSheetState(() => tempDept = d),
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 12,
                                  vertical: 7,
                                ),
                                decoration: BoxDecoration(
                                  color: isSelected
                                      ? CeladonColors.primary
                                      : CeladonColors.cardBackground,
                                  borderRadius: BorderRadius.circular(10),
                                  border: Border.all(
                                    color: isSelected
                                        ? CeladonColors.primary
                                        : CeladonColors.border,
                                  ),
                                ),
                                child: Text(
                                  d,
                                  style: TextStyle(
                                    fontSize: 12,
                                    fontWeight: isSelected
                                        ? FontWeight.w800
                                        : FontWeight.w600,
                                    color: isSelected
                                        ? Colors.white
                                        : CeladonColors.textPrimary,
                                  ),
                                ),
                              ),
                            );
                          }),
                        ],
                      ),
                      const SizedBox(height: 18),
                    ],

                    // 3. STATUS FILTER SECTION
                    _buildFilterSectionTitle('STATUS'),
                    const SizedBox(height: 8),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children:
                          [
                            {'label': 'All', 'idx': 0},
                            {'label': 'Active', 'idx': 1},
                            {'label': 'On Leave', 'idx': 2},
                            {'label': 'Inactive', 'idx': 3},
                          ].map((item) {
                            final idx = item['idx'] as int;
                            final isSelected = tempStatus == idx;
                            return GestureDetector(
                              onTap: () =>
                                  setSheetState(() => tempStatus = idx),
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 14,
                                  vertical: 7,
                                ),
                                decoration: BoxDecoration(
                                  color: isSelected
                                      ? CeladonColors.primary
                                      : CeladonColors.cardBackground,
                                  borderRadius: BorderRadius.circular(10),
                                  border: Border.all(
                                    color: isSelected
                                        ? CeladonColors.primary
                                        : CeladonColors.border,
                                  ),
                                ),
                                child: Text(
                                  item['label'] as String,
                                  style: TextStyle(
                                    fontSize: 12,
                                    fontWeight: isSelected
                                        ? FontWeight.w800
                                        : FontWeight.w600,
                                    color: isSelected
                                        ? Colors.white
                                        : CeladonColors.textPrimary,
                                  ),
                                ),
                              ),
                            );
                          }).toList(),
                    ),
                    const SizedBox(height: 24),

                    // ACTIONS: Reset & Apply Button
                    Row(
                      children: [
                        Expanded(
                          child: OutlinedButton(
                            onPressed: () {
                              setSheetState(() {
                                tempRole = 'all';
                                tempDept = 'all';
                                tempStatus = 0;
                              });
                            },
                            style: OutlinedButton.styleFrom(
                              side: const BorderSide(
                                color: CeladonColors.border,
                                width: 1.0,
                              ),
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(10),
                              ),
                              padding: const EdgeInsets.symmetric(vertical: 12),
                            ),
                            child: const Text(
                              'Reset',
                              style: TextStyle(
                                fontSize: 13,
                                fontWeight: FontWeight.w700,
                                color: CeladonColors.textPrimary,
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          flex: 2,
                          child: InkWell(
                            onTap: () {
                              setState(() {
                                _selectedEmployeeRoleFilter = tempRole;
                                _selectedEmployeeDeptFilter = tempDept;
                                _selectedEmployeeFilter = tempStatus;
                              });
                              Navigator.pop(ctx);
                            },
                            borderRadius: BorderRadius.circular(10),
                            child: Container(
                              padding: const EdgeInsets.symmetric(vertical: 12),
                              decoration: BoxDecoration(
                                color: CeladonColors.primary,
                                borderRadius: BorderRadius.circular(10),
                                boxShadow: [
                                  BoxShadow(
                                    color: CeladonColors.primary.withValues(
                                      alpha: 0.25,
                                    ),
                                    blurRadius: 6,
                                    offset: const Offset(0, 2),
                                  ),
                                ],
                              ),
                              alignment: Alignment.center,
                              child: const Text(
                                'Apply Filters',
                                style: TextStyle(
                                  fontSize: 13.5,
                                  fontWeight: FontWeight.w700,
                                  color: Colors.white,
                                  letterSpacing: 0.2,
                                ),
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          );
        },
      ),
    );
  }

  Widget _buildFilterSectionTitle(String title) {
    return Text(
      title,
      style: const TextStyle(
        fontSize: 10.5,
        fontWeight: FontWeight.w800,
        color: CeladonColors.primary,
        letterSpacing: 1.0,
      ),
    );
  }

  // ---------------------------------------------------------
  // TAB 2: ATTENDANCE TRACKER (Image 1, Screen 4)
  // ---------------------------------------------------------
  Widget _buildAttendanceTab() {
    // If an employee was clicked in search or day logs, show full employee details view immediately
    if (_selectedEmployeeForDayLog != null) {
      return SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 8),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _buildDayEmployeeDetailView(_selectedEmployeeForDayLog!),
            const SizedBox(height: 28),
          ],
        ),
      );
    }

    final nonAdminStaff = _allNonAdminEmployees;
    final totalStaff = nonAdminStaff.length;
    // Dynamic real data from MongoDB for today (strictly today date & active check-in)
    final todayPresentStaff = nonAdminStaff.where((u) {
      final att = _getEmployeeTodayAttendance(u);
      return att != null &&
          (att.status.toLowerCase() == 'present' ||
              att.status.toLowerCase() == 'late');
    }).length;
    final rate = totalStaff > 0
        ? ((todayPresentStaff / totalStaff) * 100).clamp(0, 100).round()
        : 0;

    return NotificationListener<ScrollNotification>(
      onNotification: (notification) {
        if (notification is ScrollUpdateNotification ||
            notification is OverscrollNotification) {
          final metrics = notification.metrics;
          if (metrics.axis == Axis.vertical &&
              metrics.pixels >= metrics.maxScrollExtent - 160 &&
              _calendarVisibleLogCount < _calendarLastFilteredTotal) {
            setState(() {
              _calendarVisibleLogCount += 15;
            });
          }
        }
        return false;
      },
      child: SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.symmetric(horizontal: 18),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const SizedBox(height: 14),
          // Header with Work Policy & Add Holiday Actions (Scrollable: Guaranteed 0 Overflow on all phones)
          Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.center,
                children: [
                  IconButton(
                    padding: EdgeInsets.zero,
                    constraints: const BoxConstraints(
                      minWidth: 36,
                      minHeight: 36,
                    ),
                    icon: const Icon(
                      Icons.arrow_back_rounded,
                      color: CeladonColors.textPrimary,
                      size: 22,
                    ),
                    tooltip: 'Back to Home',
                    onPressed: () => _navigateToCompanyPage('home'),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: const [
                        Text(
                          'Calendar',
                          style: TextStyle(
                            fontSize: 19,
                            fontWeight: FontWeight.w800,
                            color: CeladonColors.textPrimary,
                            letterSpacing: -0.2,
                          ),
                        ),
                        SizedBox(height: 2),
                        Text(
                          'View schedule, holidays and company events.',
                          style: TextStyle(
                            fontSize: 11.5,
                            color: CeladonColors.textMuted,
                            height: 1.25,
                          ),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                physics: const BouncingScrollPhysics(),
                child: Row(
                  children: [
                    // 1. Add Event Button (Violet Color)
                    InkWell(
                      onTap: _showAddEventSheet,
                      borderRadius: BorderRadius.circular(10),
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 10,
                          vertical: 7,
                        ),
                        decoration: BoxDecoration(
                          color: const Color(0xFF7C3AED),
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(
                            color: const Color(0xFF8B5CF6)
                                .withValues(alpha: 0.60),
                            width: 1.0,
                          ),
                          boxShadow: [
                            BoxShadow(
                              color: const Color(0xFF7C3AED)
                                  .withValues(alpha: 0.35),
                              blurRadius: 6,
                              offset: const Offset(0, 2),
                            ),
                          ],
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: const [
                            Icon(
                              Icons.event_available_rounded,
                              size: 15,
                              color: Colors.white,
                            ),
                            SizedBox(width: 4),
                            Text(
                              'Add Event',
                              style: TextStyle(
                                fontSize: 11.5,
                                fontWeight: FontWeight.w700,
                                color: Colors.white,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),

                    // 2. Add Holiday Button (Grey Color)
                    InkWell(
                      onTap: _showAddHolidaySheet,
                      borderRadius: BorderRadius.circular(10),
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 10,
                          vertical: 7,
                        ),
                        decoration: BoxDecoration(
                          color: const Color(0xFF52615B),
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(
                            color: const Color(0xFF829089),
                            width: 1.0,
                          ),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: const [
                            Icon(
                              Icons.beach_access_rounded,
                              size: 15,
                              color: Colors.white,
                            ),
                            SizedBox(width: 4),
                            Text(
                              'Add Holiday',
                              style: TextStyle(
                                fontSize: 11.5,
                                fontWeight: FontWeight.w700,
                                color: Colors.white,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),

                    // 3. Work Policy Button
                    InkWell(
                      onTap: _showWorkScheduleAndBreakPolicySheet,
                      borderRadius: BorderRadius.circular(10),
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 10,
                          vertical: 7,
                        ),
                        decoration: BoxDecoration(
                          color: CeladonColors.cardBackground,
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(
                            color: CeladonColors.border,
                            width: 1.0,
                          ),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: const [
                            Icon(
                              Icons.timer_outlined,
                              size: 15,
                              color: CeladonColors.primary,
                            ),
                            SizedBox(width: 4),
                            Text(
                              'Work Policy',
                              style: TextStyle(
                                fontSize: 11.5,
                                fontWeight: FontWeight.w700,
                                color: CeladonColors.textPrimary,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),

          // First Search Box with Suffix Filter Icon (Image 2 Design)
          _buildCompanyTypingBox(
            controller: _attendanceSearchController,
            hintText: 'Search attendance logs...',
            prefixIcon: Icons.search_rounded,
            onChanged: (val) {
              setState(() {
                _attendanceSearchQuery = val;
                _attendanceDayLogPage = 0;
              });
            },
            suffixWidget: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (_attendanceSearchQuery.isNotEmpty)
                  GestureDetector(
                    onTap: () {
                      _attendanceSearchController.clear();
                      setState(() {
                        _attendanceSearchQuery = '';
                        _attendanceDayLogPage = 0;
                      });
                    },
                    child: const Padding(
                      padding: EdgeInsets.symmetric(horizontal: 4),
                      child: Icon(
                        Icons.close_rounded,
                        size: 18,
                        color: Color(0xFFBACCC3),
                      ),
                    ),
                  ),
                GestureDetector(
                  onTap: _showAttendanceFilterSheet,
                  child: Padding(
                    padding: const EdgeInsets.only(left: 4, right: 2),
                    child: Stack(
                      clipBehavior: Clip.none,
                      children: [
                        Icon(
                          Icons.filter_list_rounded,
                          size: 20,
                          color: _selectedDayLogFilter != 'all'
                              ? CeladonColors.primary
                              : const Color(0xFF94A3B8),
                        ),
                        if (_selectedDayLogFilter != 'all')
                          Positioned(
                            top: -2,
                            right: -2,
                            child: Container(
                              width: 7,
                              height: 7,
                              decoration: const BoxDecoration(
                                color: CeladonColors.primary,
                                shape: BoxShape.circle,
                              ),
                            ),
                          ),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),

          // Instant Search Results Card (Directly visible beneath search bar when typing)
          if (_attendanceSearchQuery.trim().isNotEmpty) ...[
            _buildAttendanceSearchResultsCard(),
            const SizedBox(height: 12),
          ],

          // 1. Calendar Month Card (Image 1 Screen 4)
          _buildMonthCalendarCard(),
          const SizedBox(height: 16),

          // 2. Today's Attendance Progress Card (Dynamic Real Data)
          _buildGlassCard(
            borderRadius: 22,
            padding: const EdgeInsets.all(18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Text(
                  "Today's Attendance",
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                    color: CeladonColors.textPrimary,
                  ),
                ),
                const SizedBox(height: 10),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      '$todayPresentStaff / $totalStaff Present',
                      style: const TextStyle(
                        fontSize: 13.5,
                        color: CeladonColors.textSecondary,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    Text(
                      '$rate%',
                      style: const TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.w800,
                        color: CeladonColors.primary,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                ClipRRect(
                  borderRadius: BorderRadius.circular(6),
                  child: LinearProgressIndicator(
                    value: totalStaff > 0
                        ? (todayPresentStaff / totalStaff).clamp(0.0, 1.0)
                        : 0.0,
                    minHeight: 8,
                    backgroundColor: CeladonColors.border,
                    valueColor: const AlwaysStoppedAnimation<Color>(
                      CeladonColors.primary,
                    ),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),

          // Day Attendance Logs with Status Filters, Search, 6-Item Pagination & Drilldown
          _buildDayAttendanceLogsSection(),

          const SizedBox(height: 28),
        ],
      ),
    ),
    );
  }

  Widget _buildMonthCalendarCard() {
    final companyStartYear = _company?.startingYear ?? 2026;
    final companyStartMonth = _company?.startingMonth ?? 8;
    final companyStartDate = DateTime(companyStartYear, companyStartMonth, 1);

    final year = _currentCalendarMonth.year;
    final month = _currentCalendarMonth.month;
    final firstDayOfMonth = DateTime(year, month, 1);
    final daysInMonth = DateTime(year, month + 1, 0).day;
    final startWeekday = firstDayOfMonth.weekday % 7; // 0=Sun, 6=Sat

    final canGoPrevMonth = _currentCalendarMonth.isAfter(companyStartDate);
    const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

    return _buildGlassCard(
      borderRadius: 22,
      padding: const EdgeInsets.all(18),
      child: Column(
        children: [
          // Month Navigation Row with Edit Date Picker
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              IconButton(
                icon: Icon(
                  Icons.chevron_left_rounded,
                  color: canGoPrevMonth
                      ? CeladonColors.textPrimary
                      : CeladonColors.textPlaceholder,
                  size: 22,
                ),
                onPressed: canGoPrevMonth
                    ? () {
                        setState(() {
                          _currentCalendarMonth = DateTime(year, month - 1);
                        });
                      }
                    : null,
              ),
              GestureDetector(
                onTap: _showCalendarDatePickerDialog,
                child: Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 4,
                  ),
                  decoration: BoxDecoration(
                    color: CeladonColors.searchBackground,
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(color: CeladonColors.border, width: 1.0),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        _getMonthYearName(_currentCalendarMonth),
                        style: const TextStyle(
                          fontSize: 14.5,
                          fontWeight: FontWeight.w800,
                          color: CeladonColors.textPrimary,
                        ),
                      ),
                      const SizedBox(width: 6),
                      const Icon(
                        Icons.edit_calendar_rounded,
                        size: 15,
                        color: CeladonColors.primary,
                      ),
                    ],
                  ),
                ),
              ),
              IconButton(
                icon: const Icon(
                  Icons.chevron_right_rounded,
                  color: CeladonColors.textPrimary,
                  size: 22,
                ),
                onPressed: () {
                  setState(() {
                    _currentCalendarMonth = DateTime(year, month + 1);
                  });
                },
              ),
            ],
          ),
          const SizedBox(height: 12),

          // Weekdays Row
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceAround,
            children: weekdays.map((w) {
              return SizedBox(
                width: 32,
                child: Center(
                  child: Text(
                    w,
                    style: const TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w600,
                      color: CeladonColors.textMuted,
                    ),
                  ),
                ),
              );
            }).toList(),
          ),
          const SizedBox(height: 10),

          // Days Grid (Image 1 Screen 4)
          GridView.builder(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            itemCount: startWeekday + daysInMonth,
            gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
              crossAxisCount: 7,
              mainAxisSpacing: 6,
              crossAxisSpacing: 6,
            ),
            itemBuilder: (ctx, idx) {
              if (idx < startWeekday) {
                return const SizedBox.shrink();
              }
              final dayNum = idx - startWeekday + 1;
              final dayDate = DateTime(year, month, dayNum);
              final isSelected =
                  dayDate.year == _selectedCalendarDate.year &&
                  dayDate.month == _selectedCalendarDate.month &&
                  dayDate.day == _selectedCalendarDate.day;

              final birthdayEmployees = _getBirthdayEmployees(dayDate);
              final hasBirthday = birthdayEmployees.isNotEmpty;
              final events = _getCompanyEventsOnDate(dayDate);
              final isEvent = events.isNotEmpty;
              final holidays = _getHolidaysOnDate(dayDate);
              final isHoliday = holidays.isNotEmpty;
              final isLeaveOrOff = _isNonWorkingOrLeave(dayDate);

              final List<Color> dayColors = [
                if (hasBirthday) const Color(0xFFF59E0B),
                if (isEvent) const Color(0xFF7C3AED),
                if (isHoliday) const Color(0xFF475569),
              ];

              Color bgColor = Colors.transparent;
              Gradient? bgGradient;
              Color borderColor = Colors.transparent;
              Color textColor = CeladonColors.textPrimary;
              List<BoxShadow>? shadows;
              VoidCallback? onTapAction;

              if (dayColors.isNotEmpty) {
                if (dayColors.length > 1) {
                  bgGradient = LinearGradient(
                    colors: dayColors,
                    begin: Alignment.topLeft,
                    end: Alignment.bottomRight,
                  );
                } else {
                  bgColor = dayColors.first;
                }
                borderColor = dayColors.first;
                textColor = Colors.white;
                shadows = [
                  BoxShadow(
                    color: dayColors.first.withValues(alpha: 0.4),
                    blurRadius: 8,
                    offset: const Offset(0, 2),
                  ),
                ];

                final totalItems =
                    birthdayEmployees.length + events.length + holidays.length;
                if (totalItems > 1) {
                  onTapAction = () {
                    setState(() => _selectedCalendarDate = dayDate);
                    _showDayCalendarItemsDialog(
                      dayDate,
                      birthdayEmployees,
                      events,
                      holidays,
                    );
                  };
                } else if (hasBirthday) {
                  onTapAction = () =>
                      _showBirthdayEmployeesDialog(dayDate, birthdayEmployees);
                } else if (isEvent) {
                  onTapAction = () {
                    setState(() => _selectedCalendarDate = dayDate);
                    _showEventDetailsDialog(events.first);
                  };
                } else {
                  onTapAction = () {
                    setState(() => _selectedCalendarDate = dayDate);
                    _showHolidayDetailsDialog(holidays.first);
                  };
                }
              } else if (isLeaveOrOff) {
                // Dark slate grey for weekly non-working days (unclickable: locked)
                bgColor = const Color(0xFF475569);
                borderColor = const Color(0xFF334155);
                textColor = Colors.white;
                onTapAction = null;
              } else {
                // Regular working day
                if (isSelected) {
                  bgColor = CeladonColors.primary;
                  borderColor = CeladonColors.primary;
                  textColor = Colors.white;
                  shadows = [
                    BoxShadow(
                      color: CeladonColors.primary.withValues(alpha: 0.35),
                      blurRadius: 8,
                    ),
                  ];
                }
                onTapAction = () {
                  setState(() {
                    _selectedCalendarDate = dayDate;
                    _attendanceDayLogPage = 0;
                    _selectedEmployeeForDayLog = null;
                  });
                };
              }

              return GestureDetector(
                onTap: onTapAction,
                child: Container(
                  decoration: BoxDecoration(
                    color: bgGradient == null ? bgColor : null,
                    gradient: bgGradient,
                    borderRadius: BorderRadius.circular(
                      6,
                    ), // Square shape in calendar
                    border: Border.all(
                      color: isSelected && (isEvent || isHoliday)
                          ? CeladonColors.primary
                          : borderColor,
                      width: isSelected && (isEvent || isHoliday) ? 2.0 : 1.0,
                    ),
                    boxShadow: shadows,
                  ),
                  child: Center(
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          '$dayNum',
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight:
                                (isSelected ||
                                    hasBirthday ||
                                    isEvent ||
                                    isHoliday ||
                                    isLeaveOrOff)
                                ? FontWeight.w800
                                : FontWeight.w500,
                            color: textColor,
                          ),
                        ),
                        if (hasBirthday || isEvent || isHoliday)
                          Row(
                            mainAxisSize: MainAxisSize.min,
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              if (hasBirthday)
                                const Text(
                                  '🎂',
                                  style: TextStyle(fontSize: 8, height: 0.8),
                                ),
                              if (isEvent)
                                const Text(
                                  '★',
                                  style: TextStyle(
                                    fontSize: 8,
                                    height: 0.8,
                                    color: Colors.white,
                                  ),
                                ),
                              if (isHoliday && !hasBirthday && !isEvent)
                                Container(
                                  margin: const EdgeInsets.only(top: 1.5),
                                  width: 4.5,
                                  height: 4.5,
                                  decoration: const BoxDecoration(
                                    color: Colors.white,
                                    shape: BoxShape.circle,
                                  ),
                                ),
                            ],
                          ),
                      ],
                    ),
                  ),
                ),
              );
            },
          ),
          const SizedBox(height: 12),

          // Calendar Color Legend
          Wrap(
            alignment: WrapAlignment.center,
            spacing: 12,
            runSpacing: 6,
            children: [
              _buildCalendarLegendDot(CeladonColors.primary, 'Working Day'),
              _buildCalendarLegendDot(const Color(0xFF7C3AED), 'Event ★'),
              _buildCalendarLegendDot(const Color(0xFF475569), 'Weekly Off'),
              _buildCalendarLegendDot(const Color(0xFFF59E0B), 'Birthday 🎂'),
            ],
          ),
        ],
      ),
    );
  }

  void _showDayCalendarItemsDialog(
    DateTime date,
    List<UserModel> birthdays,
    List<CompanyEventModel> events,
    List<HolidayModel> holidays,
  ) {
    final dateLabel =
        '${date.year}-${date.month.toString().padLeft(2, '0')}-${date.day.toString().padLeft(2, '0')}';
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: CeladonColors.cardBackground,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
        title: Text(
          'Events on $dateLabel',
          style: TextStyle(
            fontSize: 16,
            fontWeight: FontWeight.w800,
            color: CeladonColors.textPrimary,
          ),
        ),
        content: SizedBox(
          width: double.maxFinite,
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (holidays.isNotEmpty) ...[
                  Text(
                    'HOLIDAYS',
                    style: TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                      color: CeladonColors.textSecondary,
                    ),
                  ),
                  const SizedBox(height: 6),
                  ...holidays.map(
                    (h) => ListTile(
                      dense: true,
                      contentPadding: EdgeInsets.zero,
                      leading: const CircleAvatar(
                        radius: 12,
                        backgroundColor: Color(0xFF475569),
                        child: Icon(
                          Icons.beach_access_rounded,
                          size: 13,
                          color: Colors.white,
                        ),
                      ),
                      title: Text(
                        h.name,
                        style: const TextStyle(fontWeight: FontWeight.w700),
                      ),
                      subtitle: (h.description ?? '').isNotEmpty
                          ? Text(h.description!)
                          : null,
                      trailing: const Icon(Icons.chevron_right_rounded),
                      onTap: () {
                        Navigator.pop(ctx);
                        _showHolidayDetailsDialog(h);
                      },
                    ),
                  ),
                  const SizedBox(height: 8),
                ],
                if (events.isNotEmpty) ...[
                  Text(
                    'COMPANY EVENTS',
                    style: TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                      color: CeladonColors.textSecondary,
                    ),
                  ),
                  const SizedBox(height: 6),
                  ...events.map(
                    (e) => ListTile(
                      dense: true,
                      contentPadding: EdgeInsets.zero,
                      leading: const CircleAvatar(
                        radius: 12,
                        backgroundColor: Color(0xFF7C3AED),
                        child: Icon(
                          Icons.star_rounded,
                          size: 14,
                          color: Colors.white,
                        ),
                      ),
                      title: Text(
                        e.name,
                        style: const TextStyle(fontWeight: FontWeight.w700),
                      ),
                      subtitle: e.description.isNotEmpty
                          ? Text(e.description)
                          : null,
                      trailing: const Icon(Icons.chevron_right_rounded),
                      onTap: () {
                        Navigator.pop(ctx);
                        _showEventDetailsDialog(e);
                      },
                    ),
                  ),
                  const SizedBox(height: 8),
                ],
                if (birthdays.isNotEmpty) ...[
                  Text(
                    'BIRTHDAYS',
                    style: TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                      color: CeladonColors.textSecondary,
                    ),
                  ),
                  const SizedBox(height: 6),
                  ...birthdays.map(
                    (b) => ListTile(
                      dense: true,
                      contentPadding: EdgeInsets.zero,
                      leading: const CircleAvatar(
                        radius: 12,
                        backgroundColor: Color(0xFFF59E0B),
                        child: Text('🎂', style: TextStyle(fontSize: 11)),
                      ),
                      title: Text(
                        b.name,
                        style: const TextStyle(fontWeight: FontWeight.w700),
                      ),
                      subtitle: Text(
                        (b.department ?? '').isNotEmpty
                            ? b.department!
                            : b.role,
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Close'),
          ),
        ],
      ),
    );
  }

  Widget _buildCalendarLegendDot(Color color, String label) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 8,
          height: 8,
          decoration: BoxDecoration(
            color: color,
            borderRadius: BorderRadius.circular(2),
          ),
        ),
        const SizedBox(width: 5),
        Text(
          label,
          style: const TextStyle(
            fontSize: 10.5,
            color: CeladonColors.textSecondary,
            fontWeight: FontWeight.w600,
          ),
        ),
      ],
    );
  }

  void _showBirthdayEmployeesDialog(DateTime date, List<UserModel> employees) {
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: CeladonColors.cardBackground,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(20),
          side: const BorderSide(color: Color(0xFFF59E0B), width: 1.5),
        ),
        title: Row(
          children: const [
            Text('🎂', style: TextStyle(fontSize: 22)),
            SizedBox(width: 10),
            Expanded(
              child: Text(
                'Birthday Celebration!',
                style: TextStyle(
                  fontSize: 17,
                  fontWeight: FontWeight.w800,
                  color: Color(0xFFD97706),
                ),
              ),
            ),
          ],
        ),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              '${date.day} ${_getMonthName(date.month)} • Team Birthday Celebrations',
              style: const TextStyle(
                fontSize: 12,
                color: CeladonColors.textSecondary,
              ),
            ),
            const SizedBox(height: 12),
            ...employees.map((emp) {
              final empName = emp.name.isNotEmpty ? emp.name : emp.username;
              return Container(
                margin: const EdgeInsets.only(bottom: 8),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: const Color(0xFFF59E0B).withValues(alpha: 0.10),
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(
                    color: const Color(0xFFF59E0B).withValues(alpha: 0.35),
                  ),
                ),
                child: Row(
                  children: [
                    _buildEmployeeAvatar(emp),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            empName,
                            style: const TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.w800,
                              color: CeladonColors.textPrimary,
                            ),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            '${emp.designation ?? emp.roleDisplayName} • ${emp.department ?? "General"}',
                            style: const TextStyle(
                              fontSize: 11.5,
                              color: Color(0xFFD97706),
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                          if (emp.phone != null && emp.phone!.isNotEmpty) ...[
                            const SizedBox(height: 2),
                            Text(
                              'Phone: ${emp.phone}',
                              style: const TextStyle(
                                fontSize: 11,
                                color: CeladonColors.textSecondary,
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ],
                ),
              );
            }),
          ],
        ),
        actions: [
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: const Color(0xFFF59E0B),
              foregroundColor: Colors.white,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(10),
              ),
            ),
            onPressed: () => Navigator.pop(ctx),
            child: const Text(
              'Close',
              style: TextStyle(fontWeight: FontWeight.w800),
            ),
          ),
        ],
      ),
    );
  }

  void _showWorkScheduleAndBreakPolicySheet() {
    TimeOfDay parseTod(String raw, TimeOfDay fallback) {
      final upper = raw.trim().toUpperCase();
      final isPm = upper.contains('PM');
      final isAm = upper.contains('AM');
      final clean = upper.replaceAll(RegExp(r'[^0-9:]'), '');
      final parts = clean.split(':');
      if (parts.length < 2) return fallback;
      var h = int.tryParse(parts[0]) ?? fallback.hour;
      final m = (int.tryParse(parts[1]) ?? fallback.minute).clamp(0, 59);
      if (isPm && h < 12) h += 12;
      if (isAm && h == 12) h = 0;
      return TimeOfDay(hour: h.clamp(0, 23), minute: m);
    }

    String to24h(TimeOfDay t) =>
        '${t.hour.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}';

    String to12hAmPm(TimeOfDay t) {
      final h12 = t.hour % 12 == 0 ? 12 : t.hour % 12;
      final ampm = t.hour >= 12 ? 'PM' : 'AM';
      return '${h12.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')} $ampm';
    }

    TimeOfDay checkInTod = parseTod(
      _workSchedule.checkInTime.isNotEmpty ? _workSchedule.checkInTime : '09:30',
      const TimeOfDay(hour: 9, minute: 30),
    );
    TimeOfDay checkOutTod = parseTod(
      _workSchedule.checkOutTime.isNotEmpty ? _workSchedule.checkOutTime : '18:30',
      const TimeOfDay(hour: 18, minute: 30),
    );

    final checkInCtrl = TextEditingController(text: to12hAmPm(checkInTod));
    final checkOutCtrl = TextEditingController(text: to12hAmPm(checkOutTod));
    final hoursCtrl = TextEditingController(
      text: _workSchedule.workingHoursLabel,
    );
    void recalculateWorkingHours() {
      int mins = (checkOutTod.hour * 60 + checkOutTod.minute) -
          (checkInTod.hour * 60 + checkInTod.minute);
      if (mins <= 0) mins += 24 * 60;
      final hrs = mins / 60.0;
      hoursCtrl.text = hrs == hrs.roundToDouble()
          ? hrs.toInt().toString()
          : hrs.toStringAsFixed(2).replaceFirst(RegExp(r'\.?0+$'), '');
    }
    recalculateWorkingHours();

    Future<TimeOfDay?> pickProfessionalTime(
      BuildContext dialogCtx,
      String title,
      TimeOfDay initial,
    ) async {
      int hour12 = initial.hourOfPeriod == 0 ? 12 : initial.hourOfPeriod;
      int minute = initial.minute;
      bool isPm = initial.period == DayPeriod.pm;

      return showDialog<TimeOfDay>(
        context: dialogCtx,
        builder: (dCtx) => StatefulBuilder(
          builder: (dCtx, setDState) => AlertDialog(
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(20),
            ),
            title: Text(
              title,
              style: const TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.w800,
                color: CeladonColors.textPrimary,
              ),
            ),
            content: SizedBox(
              width: 300,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: DropdownButtonFormField<int>(
                          initialValue: hour12,
                          decoration: const InputDecoration(
                            labelText: 'Hour',
                            border: OutlineInputBorder(),
                            isDense: true,
                          ),
                          items: List.generate(12, (i) => i + 1)
                              .map(
                                (h) => DropdownMenuItem(
                                  value: h,
                                  child: Text(h.toString().padLeft(2, '0')),
                                ),
                              )
                              .toList(),
                          onChanged: (v) {
                            if (v != null) setDState(() => hour12 = v);
                          },
                        ),
                      ),
                      const Padding(
                        padding: EdgeInsets.symmetric(horizontal: 8),
                        child: Text(
                          ':',
                          style: TextStyle(
                            fontSize: 20,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                      ),
                      Expanded(
                        child: DropdownButtonFormField<int>(
                          initialValue: minute,
                          decoration: const InputDecoration(
                            labelText: 'Minute',
                            border: OutlineInputBorder(),
                            isDense: true,
                          ),
                          items: List.generate(60, (i) => i)
                              .map(
                                (m) => DropdownMenuItem(
                                  value: m,
                                  child: Text(m.toString().padLeft(2, '0')),
                                ),
                              )
                              .toList(),
                          onChanged: (v) {
                            if (v != null) setDState(() => minute = v);
                          },
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 14),
                  Row(
                    children: [
                      for (final periodOpt in [(false, 'AM'), (true, 'PM')])
                        Expanded(
                          child: Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 4),
                            child: InkWell(
                              onTap: () =>
                                  setDState(() => isPm = periodOpt.$1),
                              borderRadius: BorderRadius.circular(10),
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                  vertical: 10,
                                ),
                                alignment: Alignment.center,
                                decoration: BoxDecoration(
                                  color: isPm == periodOpt.$1
                                      ? CeladonColors.primary
                                      : CeladonColors.searchBackground,
                                  borderRadius: BorderRadius.circular(10),
                                  border: Border.all(
                                    color: isPm == periodOpt.$1
                                        ? CeladonColors.primary
                                        : CeladonColors.border,
                                  ),
                                ),
                                child: Text(
                                  periodOpt.$2,
                                  style: TextStyle(
                                    fontWeight: FontWeight.w800,
                                    color: isPm == periodOpt.$1
                                        ? Colors.white
                                        : CeladonColors.textSecondary,
                                  ),
                                ),
                              ),
                            ),
                          ),
                        ),
                    ],
                  ),
                ],
              ),
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.of(dCtx).pop(),
                child: const Text('Cancel'),
              ),
              ElevatedButton(
                style: ElevatedButton.styleFrom(
                  backgroundColor: CeladonColors.primary,
                  foregroundColor: Colors.white,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(10),
                  ),
                ),
                onPressed: () {
                  int h24 = hour12 % 12;
                  if (isPm) h24 += 12;
                  Navigator.of(dCtx).pop(TimeOfDay(hour: h24, minute: minute));
                },
                child: const Text('Apply'),
              ),
            ],
          ),
        ),
      );
    }

    final breakCtrl = TextEditingController(text: '${_workSchedule.breakTime}');
    final casualBreakCtrl = TextEditingController(
      text: '${_workSchedule.casualBreakTime}',
    );
    int daysPerWeek = _workSchedule.workingDaysPerWeek > 0
        ? _workSchedule.workingDaysPerWeek
        : 5;
    bool isSaving = false;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => ClipRRect(
          borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
          child: Container(
            padding: EdgeInsets.fromLTRB(
              20,
              16,
              20,
              MediaQuery.of(ctx).viewInsets.bottom + 24,
            ),
            decoration: BoxDecoration(
              color: CeladonColors.cardBackground,
              borderRadius: const BorderRadius.vertical(
                top: Radius.circular(24),
              ),
              border: Border.all(color: CeladonColors.border),
            ),
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Center(
                    child: Container(
                      width: 40,
                      height: 4,
                      margin: const EdgeInsets.only(bottom: 14),
                      decoration: BoxDecoration(
                        color: CeladonColors.divider,
                        borderRadius: BorderRadius.circular(2),
                      ),
                    ),
                  ),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Row(
                        children: const [
                          Icon(
                            Icons.timer_outlined,
                            color: CeladonColors.primary,
                            size: 22,
                          ),
                          SizedBox(width: 10),
                          Text(
                            'Work Schedule & Break Policy',
                            style: TextStyle(
                              fontSize: 16.5,
                              fontWeight: FontWeight.w800,
                              color: CeladonColors.textPrimary,
                            ),
                          ),
                        ],
                      ),
                      IconButton(
                        icon: const Icon(
                          Icons.close_rounded,
                          color: CeladonColors.textMuted,
                          size: 20,
                        ),
                        onPressed: () => Navigator.pop(ctx),
                      ),
                    ],
                  ),
                  const SizedBox(height: 4),
                  const Text(
                    'Configure standard work schedules, working hours, and official & casual break time limits.',
                    style: TextStyle(
                      fontSize: 11.5,
                      color: CeladonColors.textSecondary,
                    ),
                  ),
                  const SizedBox(height: 16),

                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        child: GestureDetector(
                          onTap: () async {
                            final picked = await pickProfessionalTime(
                              ctx,
                              'Select Check-In Time',
                              checkInTod,
                            );
                            if (picked != null) {
                              setModalState(() {
                                checkInTod = picked;
                                checkInCtrl.text = to12hAmPm(picked);
                                recalculateWorkingHours();
                              });
                            }
                          },
                          child: AbsorbPointer(
                            child: _buildCompanyTypingBox(
                              controller: checkInCtrl,
                              labelText: 'Check-In Time',
                              hintText: '09:30 AM',
                              prefixIcon: Icons.login_rounded,
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: GestureDetector(
                          onTap: () async {
                            final picked = await pickProfessionalTime(
                              ctx,
                              'Select Check-Out Time',
                              checkOutTod,
                            );
                            if (picked != null) {
                              setModalState(() {
                                checkOutTod = picked;
                                checkOutCtrl.text = to12hAmPm(picked);
                                recalculateWorkingHours();
                              });
                            }
                          },
                          child: AbsorbPointer(
                            child: _buildCompanyTypingBox(
                              controller: checkOutCtrl,
                              labelText: 'Check-Out Time',
                              hintText: '06:30 PM',
                              prefixIcon: Icons.logout_rounded,
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),

                  _buildCompanyTypingBox(
                    controller: hoursCtrl,
                    labelText: 'Working Hours / Day',
                    hintText: '8',
                    prefixIcon: Icons.schedule_rounded,
                    keyboardType: const TextInputType.numberWithOptions(
                      decimal: true,
                    ),
                  ),
                  const SizedBox(height: 14),

                  // Working Days / Week
                  const Text(
                    'Working Days / Week',
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                      color: CeladonColors.textPrimary,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Row(
                    children: [4, 5, 6, 7].map((days) {
                      final isSel = daysPerWeek == days;
                      return Expanded(
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 2),
                          child: InkWell(
                            onTap: () =>
                                setModalState(() => daysPerWeek = days),
                            borderRadius: BorderRadius.circular(8),
                            child: Container(
                              padding: const EdgeInsets.symmetric(vertical: 8),
                              alignment: Alignment.center,
                              decoration: BoxDecoration(
                                color: isSel
                                    ? CeladonColors.primary
                                    : CeladonColors.searchBackground,
                                borderRadius: BorderRadius.circular(8),
                                border: Border.all(
                                  color: isSel
                                      ? CeladonColors.primary
                                      : CeladonColors.border,
                                ),
                              ),
                              child: Text(
                                '$days Days',
                                style: TextStyle(
                                  fontSize: 11.5,
                                  fontWeight: isSel
                                      ? FontWeight.w800
                                      : FontWeight.w600,
                                  color: isSel
                                      ? Colors.white
                                      : CeladonColors.textSecondary,
                                ),
                              ),
                            ),
                          ),
                        ),
                      );
                    }).toList(),
                  ),
                  const SizedBox(height: 14),

                  // Break Limits Container
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: CeladonColors.searchBackground,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: CeladonColors.border),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'Break Time Limits & Salary Delay Deductions',
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w800,
                            color: CeladonColors.textPrimary,
                          ),
                        ),
                        const SizedBox(height: 10),
                        Row(
                          children: [
                            Expanded(
                              child: _buildCompanyTypingBox(
                                controller: breakCtrl,
                                labelText: 'Lunch Break (Mins)',
                                hintText: '60',
                                prefixIcon: Icons.restaurant_rounded,
                                keyboardType: TextInputType.number,
                              ),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: _buildCompanyTypingBox(
                                controller: casualBreakCtrl,
                                labelText: 'Casual Break (Mins)',
                                hintText: '15',
                                prefixIcon: Icons.coffee_rounded,
                                keyboardType: TextInputType.number,
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 8),
                        const Text(
                          'Exceeding break limits calculates salary deduction on a per-minute delay basis.',
                          style: TextStyle(
                            fontSize: 10.5,
                            color: CeladonColors.textMuted,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 20),

                  // Save Button
                  InkWell(
                    onTap: isSaving
                        ? null
                        : () async {
                            setModalState(() => isSaving = true);
                            final offDays = daysPerWeek == 4
                                ? [0, 5, 6]
                                : (daysPerWeek == 5
                                      ? [0, 6]
                                      : (daysPerWeek == 6 ? [0] : <int>[]));
                            final updated = WorkScheduleModel(
                              id: _workSchedule.id,
                              companyId: _workSchedule.companyId,
                              checkInTime: to24h(checkInTod),
                              checkOutTime: to24h(checkOutTod),
                              workingHoursPerDay:
                                  double.tryParse(hoursCtrl.text.trim()) ?? 8.0,
                              workingDaysPerWeek: daysPerWeek,
                              breakTime:
                                  int.tryParse(breakCtrl.text.trim()) ?? 60,
                              casualBreakTime:
                                  int.tryParse(casualBreakCtrl.text.trim()) ??
                                  15,
                              weeklyOffDays: offDays,
                              graceMinutes: _workSchedule.graceMinutes,
                            );

                            try {
                              final savedSchedule =
                                  await _attendanceService.updateWorkSchedule(
                                updated,
                              );
                              setState(() => _workSchedule = savedSchedule);
                              if (ctx.mounted) Navigator.pop(ctx);
                              if (mounted) {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  const SnackBar(
                                    backgroundColor: CeladonColors.primary,
                                    content: Text(
                                      '✓ Work schedule and break policy updated successfully!',
                                    ),
                                  ),
                                );
                              }
                            } catch (e) {
                              setModalState(() => isSaving = false);
                              if (mounted) {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  SnackBar(
                                    backgroundColor: CeladonColors.error,
                                    content: Text(
                                      'Failed to update schedule: $e',
                                    ),
                                  ),
                                );
                              }
                            }
                          },
                    borderRadius: BorderRadius.circular(12),
                    child: Container(
                      height: 48,
                      decoration: BoxDecoration(
                        color: CeladonColors.primary,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      alignment: Alignment.center,
                      child: isSaving
                          ? const SizedBox(
                              width: 20,
                              height: 20,
                              child: CircularProgressIndicator(
                                strokeWidth: 2,
                                color: Colors.white,
                              ),
                            )
                          : const Text(
                              'Save Schedule & Policy',
                              style: TextStyle(
                                fontSize: 14.5,
                                fontWeight: FontWeight.w800,
                                color: Colors.white,
                                letterSpacing: 0.2,
                              ),
                            ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildAttendanceLogTile(AttendanceModel att) {
    return _buildGlassCard(
      borderRadius: 16,
      margin: const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Row(
            children: [
              Container(
                width: 32,
                height: 32,
                decoration: BoxDecoration(
                  color: CeladonColors.primary.withValues(alpha: 0.2),
                  shape: BoxShape.circle,
                ),
                child: const Icon(
                  Icons.check_rounded,
                  color: CeladonColors.primary,
                  size: 16,
                ),
              ),
              const SizedBox(width: 10),
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    att.userId,
                    style: const TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w700,
                      color: Colors.white,
                    ),
                  ),
                  Text(
                    'In: ${att.checkIn != null ? att.checkIn!.split('T').last.substring(0, 5) : '09:00'}',
                    style: const TextStyle(
                      fontSize: 11,
                      color: Color(0xFFBACCC3),
                    ),
                  ),
                ],
              ),
            ],
          ),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
            decoration: BoxDecoration(
              color: att.status.toLowerCase() == 'late'
                  ? const Color(0xFFF59E0B).withValues(alpha: 0.2)
                  : CeladonColors.primary.withValues(alpha: 0.2),
              borderRadius: BorderRadius.circular(6),
            ),
            child: Text(
              att.status.toUpperCase(),
              style: TextStyle(
                fontSize: 10.5,
                fontWeight: FontWeight.w800,
                color: att.status.toLowerCase() == 'late'
                    ? const Color(0xFFF59E0B)
                    : CeladonColors.primary,
              ),
            ),
          ),
        ],
      ),
    );
  }

  // ---------------------------------------------------------
  // ADD COMPANY HOLIDAY SHEET (Grey Theme)
  // ---------------------------------------------------------
  void _showAddHolidaySheet() {
    final nameCtrl = TextEditingController();
    final descCtrl = TextEditingController();
    DateTime pickedDate = _selectedCalendarDate;
    bool isSaving = false;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => StatefulBuilder(
        builder: (context, setSheetState) {
          final media = MediaQuery.of(ctx);
          final dateStr =
              '${pickedDate.year}-${pickedDate.month.toString().padLeft(2, '0')}-${pickedDate.day.toString().padLeft(2, '0')}';

          return Container(
            constraints: BoxConstraints(maxHeight: media.size.height * 0.88),
            padding: EdgeInsets.only(bottom: media.viewInsets.bottom),
            decoration: BoxDecoration(
              color: CeladonColors.cardBackground,
              borderRadius: const BorderRadius.vertical(
                top: Radius.circular(24),
              ),
              border: Border.all(color: CeladonColors.border, width: 1.2),
            ),
            child: SafeArea(
              top: false,
              child: SingleChildScrollView(
                padding: const EdgeInsets.all(20),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Row(
                          children: [
                            Container(
                              padding: const EdgeInsets.all(8),
                              decoration: BoxDecoration(
                                color: CeladonColors.searchBackground,
                                borderRadius: BorderRadius.circular(10),
                                border: Border.all(color: CeladonColors.border),
                              ),
                              child: const Icon(
                                Icons.beach_access_rounded,
                                color: CeladonColors.textSecondary,
                                size: 20,
                              ),
                            ),
                            const SizedBox(width: 10),
                            const Text(
                              'Add Company Holiday',
                              style: TextStyle(
                                fontSize: 17,
                                fontWeight: FontWeight.w800,
                                color: CeladonColors.textPrimary,
                              ),
                            ),
                          ],
                        ),
                        IconButton(
                          icon: const Icon(
                            Icons.close_rounded,
                            color: CeladonColors.textSecondary,
                          ),
                          onPressed: () => Navigator.pop(ctx),
                        ),
                      ],
                    ),
                    const SizedBox(height: 4),
                    const Text(
                      'Holidays will be highlighted in grey on both calendar and dashboard.',
                      style: TextStyle(
                        fontSize: 12,
                        color: CeladonColors.textSecondary,
                      ),
                    ),
                    const SizedBox(height: 16),

                    _buildCompanyTypingBox(
                      controller: nameCtrl,
                      labelText: 'Holiday Title *',
                      hintText: 'e.g. Diwali Festival, New Year...',
                      prefixIcon: Icons.beach_access_rounded,
                    ),
                    const SizedBox(height: 14),

                    _buildCompanyTypingBox(
                      controller: descCtrl,
                      labelText: 'Description / Note',
                      hintText: 'e.g. Official national or corporate festival holiday',
                      prefixIcon: Icons.notes_rounded,
                      maxLines: 2,
                    ),
                    const SizedBox(height: 14),

                    const Text(
                      'Holiday Date *',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                        color: CeladonColors.textSecondary,
                      ),
                    ),
                    const SizedBox(height: 6),
                    InkWell(
                      onTap: () async {
                        final initial = pickedDate;
                        final first = DateTime(2020);
                        final last = DateTime(2035);
                        final res = await showDatePicker(
                          context: ctx,
                          initialDate: initial,
                          firstDate: first,
                          lastDate: last,
                        );
                        if (res != null) {
                          setSheetState(() => pickedDate = res);
                        }
                      },
                      borderRadius: BorderRadius.circular(14),
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 14,
                          vertical: 12,
                        ),
                        decoration: BoxDecoration(
                          color: CeladonColors.searchBackground,
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(color: CeladonColors.border),
                        ),
                        child: Row(
                          children: [
                            const Icon(
                              Icons.event_rounded,
                              color: CeladonColors.textSecondary,
                              size: 20,
                            ),
                            const SizedBox(width: 10),
                            Text(
                              dateStr,
                              style: const TextStyle(
                                color: CeladonColors.textPrimary,
                                fontSize: 14,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                            const Spacer(),
                            const Icon(
                              Icons.calendar_month_rounded,
                              color: CeladonColors.textMuted,
                              size: 18,
                            ),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: 22),

                    InkWell(
                      onTap: isSaving
                          ? null
                          : () async {
                              final name = nameCtrl.text.trim();
                              if (name.isEmpty) {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  const SnackBar(
                                    content: Text(
                                      'Please enter a holiday title',
                                    ),
                                  ),
                                );
                                return;
                              }
                              final messenger = ScaffoldMessenger.of(context);
                              final rootNav = Navigator.of(ctx);
                              setSheetState(() => isSaving = true);
                              try {
                                final h = await _attendanceService.addHoliday(
                                  name: name,
                                  date: dateStr,
                                  description: descCtrl.text.trim(),
                                );
                                final holiday =
                                    h ??
                                    HolidayModel(
                                      id: HolidayModel.buildEncodedId(
                                        isEvent: false,
                                        description: descCtrl.text.trim(),
                                      ),
                                      name: name,
                                      date: dateStr,
                                      description: descCtrl.text.trim(),
                                    );
                                setState(() {
                                  _holidays.removeWhere(
                                    (x) => x.id == holiday.id,
                                  );
                                  _holidays.add(holiday);
                                  _currentCalendarMonth = DateTime(
                                    pickedDate.year,
                                    pickedDate.month,
                                    1,
                                  );
                                  _selectedCalendarDate = pickedDate;
                                });
                                rootNav.pop();
                                messenger.showSnackBar(
                                  SnackBar(
                                    backgroundColor: const Color(0xFF334155),
                                    content: Text(
                                      '✓ Holiday "$name" pinned on $dateStr!',
                                    ),
                                  ),
                                );
                              } catch (e) {
                                setSheetState(() => isSaving = false);
                              }
                            },
                      borderRadius: BorderRadius.circular(12),
                      child: Container(
                        height: 48,
                        decoration: BoxDecoration(
                          color: const Color(0xFF334155),
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: const Color(0xFF829089)),
                          boxShadow: [
                            BoxShadow(
                              color: Colors.black.withValues(alpha: 0.3),
                              blurRadius: 8,
                              offset: const Offset(0, 2),
                            ),
                          ],
                        ),
                        alignment: Alignment.center,
                        child: isSaving
                            ? const SizedBox(
                                width: 20,
                                height: 20,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                  color: Colors.white,
                                ),
                              )
                            : const Text(
                                'Save Holiday',
                                style: TextStyle(
                                  fontSize: 14.5,
                                  fontWeight: FontWeight.w800,
                                  color: Colors.white,
                                ),
                              ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          );
        },
      ),
    );
  }

  // ---------------------------------------------------------
  // SHOW HOLIDAY DETAILS DIALOG (Professional Dark Grey Theme)
  // ---------------------------------------------------------
  void _showHolidayDetailsDialog(HolidayModel holiday) {
    CalendarItemDetailDialog.show(
      context,
      title: holiday.name,
      date: holiday.date,
      isEvent: false,
      description: holiday.description,
      onDelete: () async {
        setState(() {
          _holidays.removeWhere((h) => h.id == holiday.id);
        });
        await _attendanceService.deleteHoliday(holiday.id);
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              backgroundColor: CeladonColors.primary,
              content: Text('Holiday "${holiday.name}" deleted.'),
            ),
          );
        }
      },
    );
  }

  // ---------------------------------------------------------
  // ADD COMPANY EVENT SHEET (Violet Color)
  // ---------------------------------------------------------
  void _showAddEventSheet() {
    final nameCtrl = TextEditingController();
    final descCtrl = TextEditingController();
    DateTime pickedDate = _selectedCalendarDate;
    bool salaryDeduction = false;
    bool isSaving = false;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => StatefulBuilder(
        builder: (context, setSheetState) {
          final media = MediaQuery.of(ctx);
          final dateStr =
              '${pickedDate.year}-${pickedDate.month.toString().padLeft(2, '0')}-${pickedDate.day.toString().padLeft(2, '0')}';

          return Container(
            constraints: BoxConstraints(maxHeight: media.size.height * 0.88),
            padding: EdgeInsets.only(bottom: media.viewInsets.bottom),
            decoration: BoxDecoration(
              color: CeladonColors.cardBackground,
              borderRadius: const BorderRadius.vertical(
                top: Radius.circular(24),
              ),
              border: Border.all(color: CeladonColors.border, width: 1.2),
            ),
            child: SafeArea(
              top: false,
              child: SingleChildScrollView(
                padding: const EdgeInsets.all(20),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Row(
                          children: [
                            Container(
                              padding: const EdgeInsets.all(8),
                              decoration: BoxDecoration(
                                color: const Color(0xFF7C3AED)
                                    .withValues(alpha: 0.15),
                                borderRadius: BorderRadius.circular(10),
                                border: Border.all(
                                  color: const Color(0xFF8B5CF6),
                                ),
                              ),
                              child: const Icon(
                                Icons.event_available_rounded,
                                color: Color(0xFF7C3AED),
                                size: 20,
                              ),
                            ),
                            const SizedBox(width: 10),
                            const Text(
                              'Add Company Event',
                              style: TextStyle(
                                fontSize: 17,
                                fontWeight: FontWeight.w800,
                                color: CeladonColors.textPrimary,
                              ),
                            ),
                          ],
                        ),
                        IconButton(
                          icon: const Icon(
                            Icons.close_rounded,
                            color: CeladonColors.textSecondary,
                          ),
                          onPressed: () => Navigator.pop(ctx),
                        ),
                      ],
                    ),
                    const SizedBox(height: 4),
                    const Text(
                      'Events are highlighted in violet. Attendance is calculated like normal working days.',
                      style: TextStyle(
                        fontSize: 12,
                        color: CeladonColors.textSecondary,
                      ),
                    ),
                    const SizedBox(height: 16),

                    _buildCompanyTypingBox(
                      controller: nameCtrl,
                      labelText: 'Event Name *',
                      hintText: 'e.g. Annual Hackathon, Client Visit...',
                      prefixIcon: Icons.event_note_rounded,
                    ),
                    const SizedBox(height: 14),

                    _buildCompanyTypingBox(
                      controller: descCtrl,
                      labelText: 'Description *',
                      hintText: 'e.g. Mandatory technical symposium and keynote session',
                      prefixIcon: Icons.notes_rounded,
                      maxLines: 2,
                    ),
                    const SizedBox(height: 14),

                    const Text(
                      'Event Date *',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                        color: CeladonColors.textSecondary,
                      ),
                    ),
                    const SizedBox(height: 6),
                    InkWell(
                      onTap: () async {
                        final res = await showDatePicker(
                          context: ctx,
                          initialDate: pickedDate,
                          firstDate: DateTime(2020),
                          lastDate: DateTime(2035),
                        );
                        if (res != null) {
                          setSheetState(() => pickedDate = res);
                        }
                      },
                      borderRadius: BorderRadius.circular(14),
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 14,
                          vertical: 12,
                        ),
                        decoration: BoxDecoration(
                          color: CeladonColors.searchBackground,
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(color: CeladonColors.border),
                        ),
                        child: Row(
                          children: [
                            const Icon(
                              Icons.calendar_month_rounded,
                              color: Color(0xFF7C3AED),
                              size: 18,
                            ),
                            const SizedBox(width: 10),
                            Text(
                              dateStr,
                              style: const TextStyle(
                                fontSize: 13.5,
                                fontWeight: FontWeight.w600,
                                color: CeladonColors.textPrimary,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: 16),

                    // Salary Deduction Details (Yes / No)
                    const Text(
                      'Salary Deduction Details *',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                        color: CeladonColors.textSecondary,
                      ),
                    ),
                    const SizedBox(height: 8),
                    Row(
                      children: [
                        Expanded(
                          child: InkWell(
                            onTap: () =>
                                setSheetState(() => salaryDeduction = false),
                            borderRadius: BorderRadius.circular(10),
                            child: Container(
                              padding: const EdgeInsets.symmetric(vertical: 10),
                              decoration: BoxDecoration(
                                color: !salaryDeduction
                                    ? CeladonColors.primaryLight
                                    : CeladonColors.searchBackground,
                                borderRadius: BorderRadius.circular(10),
                                border: Border.all(
                                  color: !salaryDeduction
                                      ? CeladonColors.primary
                                      : CeladonColors.border,
                                  width: !salaryDeduction ? 1.5 : 0.8,
                                ),
                              ),
                              child: Row(
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  Icon(
                                    !salaryDeduction
                                        ? Icons.check_circle_rounded
                                        : Icons.radio_button_unchecked_rounded,
                                    size: 16,
                                    color: !salaryDeduction
                                        ? CeladonColors.primary
                                        : CeladonColors.textMuted,
                                  ),
                                  const SizedBox(width: 6),
                                  Text(
                                    'No Deduction',
                                    style: TextStyle(
                                      fontSize: 12.5,
                                      fontWeight: !salaryDeduction
                                          ? FontWeight.w800
                                          : FontWeight.w600,
                                      color: !salaryDeduction
                                          ? CeladonColors.primary
                                          : CeladonColors.textSecondary,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: InkWell(
                            onTap: () =>
                                setSheetState(() => salaryDeduction = true),
                            borderRadius: BorderRadius.circular(10),
                            child: Container(
                              padding: const EdgeInsets.symmetric(vertical: 10),
                              decoration: BoxDecoration(
                                color: salaryDeduction
                                    ? CeladonColors.error.withValues(
                                        alpha: 0.12,
                                      )
                                    : CeladonColors.searchBackground,
                                borderRadius: BorderRadius.circular(10),
                                border: Border.all(
                                  color: salaryDeduction
                                      ? CeladonColors.error
                                      : CeladonColors.border,
                                  width: salaryDeduction ? 1.5 : 0.8,
                                ),
                              ),
                              child: Row(
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  Icon(
                                    salaryDeduction
                                        ? Icons.check_circle_rounded
                                        : Icons.radio_button_unchecked_rounded,
                                    size: 16,
                                    color: salaryDeduction
                                        ? CeladonColors.error
                                        : CeladonColors.textMuted,
                                  ),
                                  const SizedBox(width: 6),
                                  Text(
                                    'Yes Deduction',
                                    style: TextStyle(
                                      fontSize: 12.5,
                                      fontWeight: salaryDeduction
                                          ? FontWeight.w800
                                          : FontWeight.w600,
                                      color: salaryDeduction
                                          ? Colors.white
                                          : const Color(0xFF475569),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 22),

                    InkWell(
                      onTap: isSaving
                          ? null
                          : () async {
                              final name = nameCtrl.text.trim();
                              final desc = descCtrl.text.trim();
                              if (name.isEmpty) {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  const SnackBar(
                                    content: Text('Please enter an event name'),
                                  ),
                                );
                                return;
                              }
                              final messenger = ScaffoldMessenger.of(context);
                              final rootNav = Navigator.of(ctx);
                              setSheetState(() => isSaving = true);
                              try {
                                final saved = await _attendanceService
                                    .addCompanyEvent(
                                      name: name,
                                      date: dateStr,
                                      description: desc,
                                      salaryDeduction: salaryDeduction,
                                    );
                                final event = CompanyEventModel(
                                  id:
                                      saved?.id ??
                                      HolidayModel.buildEncodedId(
                                        isEvent: true,
                                        description: desc,
                                        salaryDeduction: salaryDeduction,
                                      ),
                                  name: name,
                                  description: desc,
                                  date: dateStr,
                                  salaryDeduction: salaryDeduction,
                                );
                                setState(() {
                                  _companyEvents.removeWhere(
                                    (e) => e.id == event.id,
                                  );
                                  _companyEvents.add(event);
                                  _currentCalendarMonth = DateTime(
                                    pickedDate.year,
                                    pickedDate.month,
                                    1,
                                  );
                                  _selectedCalendarDate = pickedDate;
                                });
                                rootNav.pop();
                                messenger.showSnackBar(
                                  SnackBar(
                                    backgroundColor: const Color(0xFF7C3AED),
                                    content: Text(
                                      '✓ Event "$name" pinned on $dateStr!',
                                    ),
                                  ),
                                );
                              } catch (_) {
                                setSheetState(() => isSaving = false);
                              }
                            },
                      borderRadius: BorderRadius.circular(12),
                      child: Container(
                        height: 48,
                        decoration: BoxDecoration(
                          color: const Color(0xFF7C3AED),
                          borderRadius: BorderRadius.circular(12),
                          boxShadow: [
                            BoxShadow(
                              color: const Color(0xFF7C3AED)
                                  .withValues(alpha: 0.4),
                              blurRadius: 8,
                              offset: const Offset(0, 2),
                            ),
                          ],
                        ),
                        alignment: Alignment.center,
                        child: isSaving
                            ? const SizedBox(
                                width: 20,
                                height: 20,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                  color: Colors.white,
                                ),
                              )
                            : const Text(
                                'Save Event',
                                style: TextStyle(
                                  fontSize: 14.5,
                                  fontWeight: FontWeight.w800,
                                  color: Colors.white,
                                ),
                              ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          );
        },
      ),
    );
  }

  // ---------------------------------------------------------
  // SHOW EVENT DETAILS DIALOG (Professional Violet Theme)
  // ---------------------------------------------------------
  void _showEventDetailsDialog(CompanyEventModel event) {
    CalendarItemDetailDialog.show(
      context,
      title: event.name,
      date: event.date,
      isEvent: true,
      description: event.description,
      salaryDeduction: event.salaryDeduction,
      onDelete: () async {
        setState(() {
          _companyEvents.removeWhere((e) => e.id == event.id);
        });
        await _attendanceService.deleteHoliday(event.id);
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              backgroundColor: CeladonColors.primary,
              content: Text('Event "${event.name}" removed.'),
            ),
          );
        }
      },
    );
  }

  // ---------------------------------------------------------
  // TAB 3: LEAVE MANAGEMENT (Searchable by Employee across All Statuses)
  // ---------------------------------------------------------
  int _selectedLeaveStatusFilter =
      0; // 0=All, 1=Pending, 2=Approved, 3=Rejected
  DateTime? _selectedLeaveFilterDate;

  void _showLeavePolicySheet() async {
    final leaveService = LeaveService();
    LeavePolicyModel currentPolicy;
    try {
      currentPolicy = await leaveService.getLeavePolicy();
    } catch (_) {
      currentPolicy = LeavePolicyModel.defaultPolicy();
    }

    if (!mounted) return;

    bool casualEnabled = currentPolicy.casualLeave.enabled;
    double casualMonthly = currentPolicy.casualLeave.monthlyEntitlement;
    bool sickEnabled = currentPolicy.sickLeave.enabled;
    double sickMonthly = currentPolicy.sickLeave.monthlyEntitlement;
    bool carryForwardEnabled = currentPolicy.carryForwardEnabled;
    double maxCarryForwardBalance = currentPolicy.maxCarryForwardBalance;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: CeladonColors.cardBackground,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(26)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (context, setSheetState) {
          return SizedBox(
            height: MediaQuery.of(context).size.height * 0.88,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(18, 14, 18, 18),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Center(
                    child: Container(
                      width: 40,
                      height: 4,
                      decoration: BoxDecoration(
                        color: CeladonColors.border,
                        borderRadius: BorderRadius.circular(2),
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      const Icon(
                        Icons.tune_rounded,
                        color: CeladonColors.primary,
                        size: 22,
                      ),
                      const SizedBox(width: 8),
                      const Expanded(
                        child: Text(
                          'Company Leave Policy',
                          style: TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.w800,
                            color: CeladonColors.textPrimary,
                          ),
                        ),
                      ),
                      IconButton(
                        icon: const Icon(
                          Icons.close_rounded,
                          color: CeladonColors.textPrimary,
                        ),
                        onPressed: () => Navigator.pop(ctx),
                      ),
                    ],
                  ),
                  const Text(
                    'Configure Casual Leave, Sick Leave, monthly allowances & carry-forward rules',
                    style: TextStyle(
                      fontSize: 11.5,
                      color: CeladonColors.textMuted,
                    ),
                  ),
                  const SizedBox(height: 14),

                  Expanded(
                    child: SingleChildScrollView(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          // Paid leave info banner
                          Container(
                            padding: const EdgeInsets.all(12),
                            decoration: BoxDecoration(
                              color: CeladonColors.primaryLight.withValues(
                                alpha: 0.45,
                              ),
                              borderRadius: BorderRadius.circular(12),
                              border: Border.all(
                                color: CeladonColors.primary.withValues(
                                  alpha: 0.25,
                                ),
                              ),
                            ),
                            child: const Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Icon(
                                  Icons.info_outline_rounded,
                                  color: CeladonColors.primary,
                                  size: 18,
                                ),
                                SizedBox(width: 8),
                                Expanded(
                                  child: Text(
                                    'Enabled Casual Leave and Sick Leave do not result in salary deduction when taken within the employee\'s approved paid-leave balance.',
                                    style: TextStyle(
                                      fontSize: 11.5,
                                      color: CeladonColors.textPrimary,
                                      height: 1.35,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(height: 14),

                          // Casual Leave
                          _buildSimplePaidLeaveCard(
                            title: 'Casual Leave',
                            enabled: casualEnabled,
                            monthly: casualMonthly,
                            onToggle: (val) =>
                                setSheetState(() => casualEnabled = val),
                            onMonthlyChanged: (val) =>
                                setSheetState(() => casualMonthly = val),
                          ),
                          const SizedBox(height: 12),

                          // Sick Leave
                          _buildSimplePaidLeaveCard(
                            title: 'Sick Leave',
                            enabled: sickEnabled,
                            monthly: sickMonthly,
                            onToggle: (val) =>
                                setSheetState(() => sickEnabled = val),
                            onMonthlyChanged: (val) =>
                                setSheetState(() => sickMonthly = val),
                          ),
                          const SizedBox(height: 12),

                          // Carry-Forward Configuration
                          Container(
                            padding: const EdgeInsets.all(14),
                            decoration: BoxDecoration(
                              color: CeladonColors.background,
                              borderRadius: BorderRadius.circular(14),
                              border: Border.all(color: CeladonColors.border),
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                Material(
                                  type: MaterialType.transparency,
                                  child: SwitchListTile(
                                    contentPadding: EdgeInsets.zero,
                                    title: const Text(
                                      'Carry Forward Unused Paid Leave',
                                      style: TextStyle(
                                        fontWeight: FontWeight.w800,
                                        fontSize: 14,
                                        color: CeladonColors.textPrimary,
                                      ),
                                    ),
                                    subtitle: const Text(
                                      'Unused monthly Casual & Sick leave carries forward up to the combined cap',
                                      style: TextStyle(
                                        fontSize: 11,
                                        color: CeladonColors.textMuted,
                                      ),
                                    ),
                                    activeThumbColor: CeladonColors.primary,
                                    value: carryForwardEnabled,
                                    onChanged: (val) => setSheetState(
                                      () => carryForwardEnabled = val,
                                    ),
                                  ),
                                ),
                                if (carryForwardEnabled) ...[
                                  const Divider(
                                    height: 16,
                                    color: CeladonColors.border,
                                  ),
                                  Row(
                                    mainAxisAlignment:
                                        MainAxisAlignment.spaceBetween,
                                    children: [
                                      const Expanded(
                                        child: Column(
                                          crossAxisAlignment:
                                              CrossAxisAlignment.start,
                                          children: [
                                            Text(
                                              'Max Combined Balance',
                                              style: TextStyle(
                                                fontWeight: FontWeight.w700,
                                                fontSize: 13,
                                                color:
                                                    CeladonColors.textPrimary,
                                              ),
                                            ),
                                            SizedBox(height: 2),
                                            Text(
                                              'Total Casual + Sick balance will never exceed this cap',
                                              style: TextStyle(
                                                fontSize: 11,
                                                color: CeladonColors.textMuted,
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                      Row(
                                        children: [
                                          IconButton(
                                            icon: const Icon(
                                              Icons
                                                  .remove_circle_outline_rounded,
                                              color: CeladonColors.primary,
                                              size: 22,
                                            ),
                                            onPressed:
                                                maxCarryForwardBalance > 1
                                                ? () => setSheetState(
                                                    () =>
                                                        maxCarryForwardBalance -=
                                                            1,
                                                  )
                                                : null,
                                          ),
                                          Text(
                                            '${maxCarryForwardBalance.toInt()} days',
                                            style: const TextStyle(
                                              fontWeight: FontWeight.w800,
                                              fontSize: 14,
                                              color: CeladonColors.textPrimary,
                                            ),
                                          ),
                                          IconButton(
                                            icon: const Icon(
                                              Icons.add_circle_outline_rounded,
                                              color: CeladonColors.primary,
                                              size: 22,
                                            ),
                                            onPressed: () => setSheetState(
                                              () => maxCarryForwardBalance += 1,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ],
                                  ),
                                ],
                              ],
                            ),
                          ),
                          const SizedBox(height: 12),

                          // Unpaid Leave (Always Available)
                          Container(
                            padding: const EdgeInsets.all(14),
                            decoration: BoxDecoration(
                              color: CeladonColors.background,
                              borderRadius: BorderRadius.circular(14),
                              border: Border.all(color: CeladonColors.border),
                            ),
                            child: Row(
                              children: [
                                const Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        'Unpaid Leave',
                                        style: TextStyle(
                                          fontWeight: FontWeight.w800,
                                          fontSize: 14,
                                          color: CeladonColors.textPrimary,
                                        ),
                                      ),
                                      SizedBox(height: 2),
                                      Text(
                                        'Always available to employees and cannot be disabled',
                                        style: TextStyle(
                                          fontSize: 11,
                                          color: CeladonColors.textMuted,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                                Container(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 10,
                                    vertical: 5,
                                  ),
                                  decoration: BoxDecoration(
                                    color: CeladonColors.primary.withValues(
                                      alpha: 0.12,
                                    ),
                                    borderRadius: BorderRadius.circular(8),
                                  ),
                                  child: const Text(
                                    'Always On',
                                    style: TextStyle(
                                      fontSize: 11.5,
                                      fontWeight: FontWeight.w800,
                                      color: CeladonColors.primary,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),

                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: OutlinedButton(
                          onPressed: () => Navigator.pop(ctx),
                          style: OutlinedButton.styleFrom(
                            padding: const EdgeInsets.symmetric(vertical: 12),
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(12),
                            ),
                          ),
                          child: const Text(
                            'Cancel',
                            style: TextStyle(
                              color: CeladonColors.textSecondary,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: ElevatedButton(
                          onPressed: () async {
                            final newPolicy = {
                              'carryForwardEnabled': carryForwardEnabled,
                              'maxCarryForwardBalance': maxCarryForwardBalance,
                              'casualLeave': {
                                'enabled': casualEnabled,
                                'monthlyEntitlement': casualMonthly,
                                'carryForward': carryForwardEnabled,
                                'maxCarryForward': maxCarryForwardBalance,
                                'requiresApproval': true,
                              },
                              'sickLeave': {
                                'enabled': sickEnabled,
                                'monthlyEntitlement': sickMonthly,
                                'carryForward': carryForwardEnabled,
                                'maxCarryForward': maxCarryForwardBalance,
                                'requiresApproval': true,
                              },
                              'unpaidLeave': {
                                'enabled': true,
                                'approvedDeductionRate': currentPolicy
                                    .unpaidLeave
                                    .approvedDeductionRate,
                                'unapprovedDeductionRate': currentPolicy
                                    .unpaidLeave
                                    .unapprovedDeductionRate,
                                'sameDeductionRate':
                                    currentPolicy.unpaidLeave.sameDeductionRate,
                              },
                            };
                            final messenger = ScaffoldMessenger.of(context);
                            final nav = Navigator.of(ctx);
                            try {
                              await leaveService.updateLeavePolicy(newPolicy);
                              if (mounted) {
                                nav.pop();
                                messenger.showSnackBar(
                                  const SnackBar(
                                    backgroundColor: CeladonColors.primary,
                                    content: Text(
                                      'Company Leave Policy saved and activated successfully!',
                                    ),
                                  ),
                                );
                                _loadCompanyData();
                              }
                            } catch (e) {
                              if (mounted) {
                                messenger.showSnackBar(
                                  SnackBar(
                                    backgroundColor: Colors.red,
                                    content: Text('Error: $e'),
                                  ),
                                );
                              }
                            }
                          },
                          style: ElevatedButton.styleFrom(
                            backgroundColor: CeladonColors.primary,
                            foregroundColor: Colors.white,
                            padding: const EdgeInsets.symmetric(vertical: 12),
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(12),
                            ),
                            elevation: 0,
                          ),
                          child: const Text(
                            'Save Policy',
                            style: TextStyle(fontWeight: FontWeight.w800),
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  Widget _buildSimplePaidLeaveCard({
    required String title,
    required bool enabled,
    required double monthly,
    required ValueChanged<bool> onToggle,
    required ValueChanged<double> onMonthlyChanged,
  }) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: CeladonColors.background,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: CeladonColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Material(
            type: MaterialType.transparency,
            child: SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(
                'Enable $title',
                style: const TextStyle(
                  fontWeight: FontWeight.w800,
                  color: CeladonColors.textPrimary,
                  fontSize: 14.5,
                ),
              ),
              subtitle: Text(
                'Allow employees to request $title (paid within approved balance)',
                style: const TextStyle(
                  fontSize: 11,
                  color: CeladonColors.textMuted,
                ),
              ),
              activeThumbColor: CeladonColors.primary,
              value: enabled,
              onChanged: onToggle,
            ),
          ),
          if (enabled) ...[
            const Divider(height: 16, color: CeladonColors.border),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                const Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Monthly Allowance',
                        style: TextStyle(
                          fontWeight: FontWeight.w700,
                          fontSize: 13,
                          color: CeladonColors.textPrimary,
                        ),
                      ),
                      SizedBox(height: 2),
                      Text(
                        'Days allocated per month',
                        style: TextStyle(
                          fontSize: 11,
                          color: CeladonColors.textMuted,
                        ),
                      ),
                    ],
                  ),
                ),
                Row(
                  children: [
                    IconButton(
                      icon: const Icon(
                        Icons.remove_circle_outline_rounded,
                        color: CeladonColors.primary,
                        size: 22,
                      ),
                      onPressed: monthly > 0.5
                          ? () => onMonthlyChanged(monthly - 0.5)
                          : null,
                    ),
                    Text(
                      '${monthly.toStringAsFixed(1)} days',
                      style: const TextStyle(
                        fontWeight: FontWeight.w800,
                        fontSize: 14,
                        color: CeladonColors.textPrimary,
                      ),
                    ),
                    IconButton(
                      icon: const Icon(
                        Icons.add_circle_outline_rounded,
                        color: CeladonColors.primary,
                        size: 22,
                      ),
                      onPressed: () => onMonthlyChanged(monthly + 0.5),
                    ),
                  ],
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }

  String _formatLeaveAppliedDateTime(String dateStr) {
    if (dateStr.isEmpty) return '';
    final dt = DateTime.tryParse(dateStr);
    if (dt == null) return dateStr;
    final day = dt.day.toString().padLeft(2, '0');
    final month = _getMonthName(dt.month).substring(0, 3);
    final year = dt.year;
    final hour = dt.hour == 0 ? 12 : (dt.hour > 12 ? dt.hour - 12 : dt.hour);
    final minute = dt.minute.toString().padLeft(2, '0');
    final ampm = dt.hour >= 12 ? 'PM' : 'AM';
    return '$day $month $year, $hour:$minute $ampm';
  }

  Widget _buildLeaveTab() {
    final String? selectedDateIso = _selectedLeaveFilterDate == null
        ? null
        : '${_selectedLeaveFilterDate!.year}-${_selectedLeaveFilterDate!.month.toString().padLeft(2, '0')}-${_selectedLeaveFilterDate!.day.toString().padLeft(2, '0')}';

    List<LeaveModel> filtered = _leaves;
    if (selectedDateIso != null) {
      // Date-specific view shows ONLY approved leaves covering the selected date
      filtered = filtered
          .where((l) => l.isApproved && l.coversDate(selectedDateIso))
          .toList();
    } else if (_selectedLeaveStatusFilter == 1) {
      filtered = filtered.where((l) => l.isPending).toList();
    } else if (_selectedLeaveStatusFilter == 2) {
      filtered = filtered.where((l) => l.isApproved).toList();
    } else if (_selectedLeaveStatusFilter == 3) {
      filtered = filtered.where((l) => l.isNotApproved).toList();
    }

    if (_leaveSearchQuery.isNotEmpty) {
      final q = _leaveSearchQuery.toLowerCase();
      filtered = filtered.where((l) {
        // 1. Match User ID
        if (l.userId.toLowerCase().contains(q)) return true;

        // 2. Match Employee Name, Username, Department from _users
        final matchedEmp = _users.where(
          (u) =>
              u.userId.toLowerCase() == l.userId.toLowerCase() ||
              u.id.toLowerCase() == l.userId.toLowerCase() ||
              u.username.toLowerCase() == l.userId.toLowerCase(),
        );
        if (matchedEmp.isNotEmpty) {
          final emp = matchedEmp.first;
          if (emp.name.toLowerCase().contains(q)) return true;
          if (emp.username.toLowerCase().contains(q)) return true;
          if (emp.department?.toLowerCase().contains(q) ?? false) return true;
        }

        // 3. Match Leave Type, Reason, or Status (Pending, Approved, Not Approved)
        if (l.type.toLowerCase().contains(q)) return true;
        if (l.displayType.toLowerCase().contains(q)) return true;
        if (l.reason?.toLowerCase().contains(q) ?? false) return true;
        if (l.displayStatus.toLowerCase().contains(q)) return true;
        if (q.contains('not approved') && l.isNotApproved) return true;
        return false;
      }).toList();
    }

    return Padding(
      padding: const EdgeInsets.fromLTRB(18, 14, 18, 0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // Header matching Company Calendar
          ReGenPageHeader(
            title: 'Leaves',
            subtitle: 'Review leave requests, balances and approvals.',
            onBack: () => _navigateToCompanyPage('home'),
            backTooltip: 'Back to Home',
            trailing: ElevatedButton.icon(
              style: ElevatedButton.styleFrom(
                backgroundColor: CeladonColors.primary,
                foregroundColor: Colors.white,
                padding: const EdgeInsets.symmetric(
                  horizontal: 12,
                  vertical: 8,
                ),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(12),
                ),
                elevation: 0,
              ),
              icon: const Icon(Icons.tune_rounded, size: 16),
              label: const Text(
                'Leave Policy',
                style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
              ),
              onPressed: _showLeavePolicySheet,
            ),
          ),
          const SizedBox(height: 14),

          // Search Bar: Unified Company Typing Box
          _buildCompanyTypingBox(
            controller: _leaveSearchController,
            hintText: 'Search employee name, ID or leave...',
            prefixIcon: Icons.search_rounded,
            onChanged: (val) => setState(() => _leaveSearchQuery = val),
            suffixWidget: _leaveSearchController.text.isNotEmpty
                ? GestureDetector(
                    onTap: () {
                      _leaveSearchController.clear();
                      setState(() => _leaveSearchQuery = '');
                    },
                    child: const Padding(
                      padding: EdgeInsets.symmetric(horizontal: 4),
                      child: Icon(
                        Icons.close_rounded,
                        size: 18,
                        color: Color(0xFF94A3B8),
                      ),
                    ),
                  )
                : null,
          ),
          const SizedBox(height: 12),

          // Filter Chips (All, Pending, Approved, Rejected + Date-Specific Approved Leaves)
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                if (selectedDateIso == null) ...[
                  _buildSegmentChip(
                    'All',
                    0,
                    _selectedLeaveStatusFilter,
                    (idx) => setState(() => _selectedLeaveStatusFilter = idx),
                  ),
                  const SizedBox(width: 8),
                  _buildSegmentChip(
                    'Pending',
                    1,
                    _selectedLeaveStatusFilter,
                    (idx) => setState(() => _selectedLeaveStatusFilter = idx),
                  ),
                  const SizedBox(width: 8),
                  _buildSegmentChip(
                    'Approved',
                    2,
                    _selectedLeaveStatusFilter,
                    (idx) => setState(() => _selectedLeaveStatusFilter = idx),
                  ),
                  const SizedBox(width: 8),
                  _buildSegmentChip(
                    'Rejected',
                    3,
                    _selectedLeaveStatusFilter,
                    (idx) => setState(() => _selectedLeaveStatusFilter = idx),
                  ),
                  const SizedBox(width: 8),
                ],
                ActionChip(
                  avatar: Icon(
                    Icons.calendar_today_rounded,
                    size: 14,
                    color: selectedDateIso != null
                        ? Colors.white
                        : CeladonColors.primary,
                  ),
                  label: Text(
                    _selectedLeaveFilterDate == null
                        ? 'By Date'
                        : '${_selectedLeaveFilterDate!.day.toString().padLeft(2, '0')}/${_selectedLeaveFilterDate!.month.toString().padLeft(2, '0')}/${_selectedLeaveFilterDate!.year}',
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                      color: selectedDateIso != null
                          ? Colors.white
                          : CeladonColors.primary,
                    ),
                  ),
                  backgroundColor: selectedDateIso != null
                      ? CeladonColors.primary
                      : CeladonColors.primaryLight.withValues(alpha: 0.45),
                  side: BorderSide(
                    color: CeladonColors.primary.withValues(alpha: 0.35),
                  ),
                  onPressed: () async {
                    final picked = await showDatePicker(
                      context: context,
                      initialDate: _selectedLeaveFilterDate ?? DateTime.now(),
                      firstDate: DateTime(2024, 1, 1),
                      lastDate: DateTime(2030, 12, 31),
                    );
                    if (picked != null && mounted) {
                      setState(() => _selectedLeaveFilterDate = picked);
                    }
                  },
                ),
                if (selectedDateIso != null) ...[
                  const SizedBox(width: 6),
                  IconButton(
                    tooltip: 'Clear date filter',
                    icon: const Icon(
                      Icons.close_rounded,
                      size: 18,
                      color: CeladonColors.textSecondary,
                    ),
                    onPressed: () =>
                        setState(() => _selectedLeaveFilterDate = null),
                  ),
                ],
              ],
            ),
          ),
          if (selectedDateIso != null) ...[
            const SizedBox(height: 8),
            Text(
              'Approved leaves on ${_selectedLeaveFilterDate!.day.toString().padLeft(2, '0')}/${_selectedLeaveFilterDate!.month.toString().padLeft(2, '0')}/${_selectedLeaveFilterDate!.year} (${filtered.length})',
              style: const TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w700,
                color: CeladonColors.primary,
              ),
            ),
          ],
          const SizedBox(height: 14),

          // Leaves List Cards (Tap opens employee details & leave application drill-down)
          Expanded(
            child: filtered.isEmpty
                ? _buildEmptyDarkState('No leave requests found.')
                : ListView.builder(
                    itemCount: filtered.length,
                    itemBuilder: (ctx, idx) => _buildLeaveCard(filtered[idx]),
                  ),
          ),
        ],
      ),
    );
  }

  Widget _buildLeaveCard(LeaveModel leave) {
    UserModel? emp;
    final matched = _users.where(
      (u) =>
          u.userId.toLowerCase() == leave.userId.toLowerCase() ||
          u.id.toLowerCase() == leave.userId.toLowerCase() ||
          u.username.toLowerCase() == leave.userId.toLowerCase(),
    );
    if (matched.isNotEmpty) emp = matched.first;

    final empName = emp != null && emp.name.isNotEmpty
        ? emp.name
        : (emp?.username.isNotEmpty == true ? emp!.username : leave.userId);
    final empDept = emp?.department?.isNotEmpty == true
        ? emp!.department!
        : (emp?.designation?.isNotEmpty == true
              ? emp!.designation!
              : 'Employee');
    final firstChar = empName.isNotEmpty ? empName[0].toUpperCase() : 'E';

    Color statusColor = CeladonColors.warning;
    Color statusBg = CeladonColors.warningLight;
    String statusText = 'PENDING';
    if (leave.isApproved) {
      statusColor = CeladonColors.success;
      statusBg = CeladonColors.successLight;
      statusText = 'APPROVED';
    } else if (leave.isNotApproved) {
      statusColor = CeladonColors.error;
      statusBg = CeladonColors.errorLight;
      statusText = 'NOT APPROVED';
    }

    final startStr = leave.startDate.split('T').first;
    final endStr = leave.endDate.split('T').first;
    final appliedFormatted = _formatLeaveAppliedDateTime(leave.createdAt);

    return InkWell(
      onTap: () => _showLeaveDetailsSheet(leave, emp),
      borderRadius: BorderRadius.circular(18),
      child: _buildGlassCard(
        borderRadius: 18,
        margin: const EdgeInsets.only(bottom: 12),
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                // Avatar with Status Border
                Container(
                  width: 42,
                  height: 42,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: statusColor.withValues(alpha: 0.15),
                    border: Border.all(
                      color: statusColor.withValues(alpha: 0.60),
                      width: 1.5,
                    ),
                  ),
                  child: Center(
                    child: Text(
                      firstChar,
                      style: TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w800,
                        color: statusColor,
                      ),
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                // Employee Name and Role/Department
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        empName,
                        style: const TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w800,
                          color: CeladonColors.textPrimary,
                        ),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                      const SizedBox(height: 2),
                      Text(
                        '$empDept • ${leave.displayType}',
                        style: const TextStyle(
                          fontSize: 11.5,
                          color: CeladonColors.textSecondary,
                        ),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ],
                  ),
                ),
                // Status Badge
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 8,
                    vertical: 4,
                  ),
                  decoration: BoxDecoration(
                    color: statusBg,
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(
                      color: statusColor.withValues(alpha: 0.40),
                    ),
                  ),
                  child: Text(
                    statusText,
                    style: TextStyle(
                      fontSize: 10,
                      fontWeight: FontWeight.w800,
                      color: statusColor,
                    ),
                  ),
                ),
                const SizedBox(width: 4),
                // Three vertical dots menu with Remove
                Theme(
                  data: Theme.of(context).copyWith(
                    popupMenuTheme: PopupMenuThemeData(
                      color: CeladonColors.cardBackground,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(12),
                        side: const BorderSide(
                          color: CeladonColors.border,
                          width: 1.0,
                        ),
                      ),
                    ),
                  ),
                  child: PopupMenuButton<String>(
                    icon: const Icon(
                      Icons.more_vert_rounded,
                      size: 20,
                      color: CeladonColors.textMuted,
                    ),
                    padding: EdgeInsets.zero,
                    constraints: const BoxConstraints(),
                    onSelected: (val) async {
                      if (val == 'remove') {
                        final confirm = await showDialog<bool>(
                          context: context,
                          builder: (c) => AlertDialog(
                            backgroundColor: CeladonColors.cardBackground,
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(16),
                            ),
                            title: const Text(
                              'Remove Leave Application',
                              style: TextStyle(
                                color: CeladonColors.textPrimary,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                            content: const Text(
                              'Are you sure you want to remove this leave application from the records?',
                              style: TextStyle(
                                color: CeladonColors.textSecondary,
                              ),
                            ),
                            actions: [
                              TextButton(
                                onPressed: () => Navigator.pop(c, false),
                                child: const Text(
                                  'Cancel',
                                  style: TextStyle(
                                    color: CeladonColors.textMuted,
                                  ),
                                ),
                              ),
                              ElevatedButton(
                                style: ElevatedButton.styleFrom(
                                  backgroundColor: CeladonColors.error,
                                ),
                                onPressed: () => Navigator.pop(c, true),
                                child: const Text(
                                  'Remove',
                                  style: TextStyle(
                                    color: Colors.white,
                                    fontWeight: FontWeight.bold,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        );
                        if (confirm == true) {
                          try {
                            final leaveService = LeaveService();
                            await leaveService.deleteLeave(leave.id);
                            await _dashboardService.deleteLeave(leave.id);
                            setState(() {
                              _leaves.removeWhere((l) => l.id == leave.id);
                            });
                            if (mounted) {
                              ScaffoldMessenger.of(context).showSnackBar(
                                const SnackBar(
                                  content: Text(
                                    'Leave application removed successfully',
                                  ),
                                ),
                              );
                            }
                          } catch (e) {
                            if (mounted) {
                              ScaffoldMessenger.of(context).showSnackBar(
                                SnackBar(
                                  content: Text('Failed to remove: $e'),
                                  backgroundColor: Colors.red,
                                ),
                              );
                            }
                          }
                        }
                      }
                    },
                    itemBuilder: (ctx) => [
                      const PopupMenuItem<String>(
                        value: 'remove',
                        height: 40,
                        child: Row(
                          children: [
                            Icon(
                              Icons.delete_outline_rounded,
                              size: 18,
                              color: CeladonColors.error,
                            ),
                            SizedBox(width: 8),
                            Text(
                              'Remove',
                              style: TextStyle(
                                color: CeladonColors.error,
                                fontSize: 13,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            // Date Range & Applied Date (Responsive Wrap: Guaranteed 0 Overflow on all phones)
            Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: 8,
              runSpacing: 4,
              children: [
                Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(
                      Icons.event_note_rounded,
                      size: 14,
                      color: CeladonColors.primary,
                    ),
                    const SizedBox(width: 6),
                    Text(
                      '$startStr  →  $endStr (${leave.workingDays} working days)',
                      style: const TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                        color: CeladonColors.textPrimary,
                      ),
                    ),
                  ],
                ),
                if (appliedFormatted.isNotEmpty)
                  Text(
                    'Applied: $appliedFormatted',
                    style: const TextStyle(
                      fontSize: 10.5,
                      color: CeladonColors.textMuted,
                    ),
                  ),
              ],
            ),
            if (leave.reason?.isNotEmpty == true) ...[
              const SizedBox(height: 6),
              Text(
                'Reason: ${leave.reason!}',
                style: const TextStyle(
                  fontSize: 11.5,
                  color: CeladonColors.textSecondary,
                ),
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
              ),
            ],
            if (leave.remarks?.isNotEmpty == true) ...[
              const SizedBox(height: 4),
              Text(
                'Remarks: ${leave.remarks!}',
                style: const TextStyle(
                  fontSize: 11,
                  color: CeladonColors.error,
                  fontWeight: FontWeight.w600,
                ),
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
              ),
            ],

            // Approve / Reject Quick Action Buttons (if pending)
            if (leave.isPending) ...[
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: ElevatedButton(
                      onPressed: () =>
                          _handleUpdateLeaveStatus(leave.id, 'approved'),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: CeladonColors.primary,
                        foregroundColor: Colors.white,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(10),
                        ),
                        padding: const EdgeInsets.symmetric(vertical: 8),
                        elevation: 0,
                      ),
                      child: const Text(
                        'Approve',
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: OutlinedButton(
                      onPressed: () => _promptRejectRemarks(leave.id),
                      style: OutlinedButton.styleFrom(
                        side: const BorderSide(color: CeladonColors.error),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(10),
                        ),
                        padding: const EdgeInsets.symmetric(vertical: 8),
                      ),
                      child: const Text(
                        'Reject',
                        style: TextStyle(
                          color: CeladonColors.error,
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }

  void _showLeaveDetailsSheet(LeaveModel leave, UserModel? emp) {
    final empName = emp != null && emp.name.isNotEmpty
        ? emp.name
        : (emp?.username.isNotEmpty == true ? emp!.username : leave.userId);
    final empId = emp?.userId.isNotEmpty == true
        ? emp!.userId
        : (emp?.id.isNotEmpty == true ? emp!.id : leave.userId);
    final dept = emp?.department?.isNotEmpty == true
        ? emp!.department!
        : (emp?.designation?.isNotEmpty == true
              ? emp!.designation!
              : 'Team Member');
    final phone = emp?.phone?.isNotEmpty == true ? emp!.phone! : '--';
    final email = emp?.email?.isNotEmpty == true ? emp!.email! : '--';
    final firstChar = empName.isNotEmpty ? empName[0].toUpperCase() : 'E';

    Color statusColor = CeladonColors.warning;
    Color statusBg = CeladonColors.warningLight;
    String statusText = 'Pending Approval';
    if (leave.isApproved) {
      statusColor = CeladonColors.success;
      statusBg = CeladonColors.successLight;
      statusText = 'Approved';
    } else if (leave.isNotApproved) {
      statusColor = CeladonColors.error;
      statusBg = CeladonColors.errorLight;
      statusText = 'Not Approved';
    }

    final startStr = leave.startDate.split('T').first;
    final endStr = leave.endDate.split('T').first;
    final appliedFormatted = _formatLeaveAppliedDateTime(leave.createdAt);

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) {
        final media = MediaQuery.of(ctx);
        final maxHeight = media.size.height * 0.85;

        return ConstrainedBox(
          constraints: BoxConstraints(maxHeight: maxHeight),
          child: Container(
            decoration: BoxDecoration(
              color: CeladonColors.cardBackground,
              borderRadius: const BorderRadius.vertical(
                top: Radius.circular(22),
              ),
              border: Border.all(color: CeladonColors.border, width: 1.0),
            ),
            child: SafeArea(
              top: false,
              bottom: true,
              child: SingleChildScrollView(
                physics: const ClampingScrollPhysics(),
                padding: const EdgeInsets.fromLTRB(18, 14, 18, 20),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    // Grab handle
                    Center(
                      child: Container(
                        width: 40,
                        height: 4,
                        decoration: BoxDecoration(
                          color: CeladonColors.border,
                          borderRadius: BorderRadius.circular(2),
                        ),
                      ),
                    ),
                    const SizedBox(height: 14),

                    // Title Header with close button
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        const Text(
                          'Leave Application Details',
                          style: TextStyle(
                            fontSize: 17,
                            fontWeight: FontWeight.w800,
                            color: CeladonColors.textPrimary,
                          ),
                        ),
                        IconButton(
                          icon: const Icon(
                            Icons.close_rounded,
                            color: CeladonColors.textMuted,
                            size: 20,
                          ),
                          onPressed: () => Navigator.pop(ctx),
                          padding: EdgeInsets.zero,
                          constraints: const BoxConstraints(),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    const Divider(color: CeladonColors.divider, height: 1),
                    const SizedBox(height: 14),

                    // Employee Profile Card
                    Container(
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: CeladonColors.searchBackground,
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(color: CeladonColors.border),
                      ),
                      child: Row(
                        children: [
                          Container(
                            width: 48,
                            height: 48,
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              color: statusColor.withValues(alpha: 0.18),
                              border: Border.all(
                                color: statusColor,
                                width: 1.8,
                              ),
                            ),
                            alignment: Alignment.center,
                            child: Text(
                              firstChar,
                              style: TextStyle(
                                fontWeight: FontWeight.w800,
                                color: statusColor,
                                fontSize: 20,
                              ),
                            ),
                          ),
                          const SizedBox(width: 14),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  empName,
                                  style: const TextStyle(
                                    fontSize: 16,
                                    fontWeight: FontWeight.w800,
                                    color: CeladonColors.textPrimary,
                                  ),
                                ),
                                const SizedBox(height: 3),
                                Text(
                                  dept,
                                  style: const TextStyle(
                                    fontSize: 12,
                                    color: CeladonColors.textSecondary,
                                  ),
                                ),
                                const SizedBox(height: 2),
                                Text(
                                  'ID: $empId',
                                  style: const TextStyle(
                                    fontSize: 11,
                                    color: CeladonColors.textMuted,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 12),

                    // Leave Status Banner
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 14,
                        vertical: 10,
                      ),
                      decoration: BoxDecoration(
                        color: statusBg,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(
                          color: statusColor.withValues(alpha: 0.45),
                        ),
                      ),
                      child: Row(
                        children: [
                          Icon(
                            leave.isApproved
                                ? Icons.check_circle_rounded
                                : (leave.isNotApproved
                                      ? Icons.cancel_rounded
                                      : Icons.pending_rounded),
                            color: statusColor,
                            size: 20,
                          ),
                          const SizedBox(width: 10),
                          Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'Status: $statusText',
                                style: TextStyle(
                                  fontSize: 13,
                                  fontWeight: FontWeight.w800,
                                  color: statusColor,
                                ),
                              ),
                              if (appliedFormatted.isNotEmpty)
                                Text(
                                  'Applied on: $appliedFormatted',
                                  style: const TextStyle(
                                    fontSize: 11,
                                    color: CeladonColors.textSecondary,
                                  ),
                                ),
                            ],
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 14),

                    // Leave Details Grid
                    Container(
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: CeladonColors.searchBackground,
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(color: CeladonColors.border),
                      ),
                      child: Column(
                        children: [
                          _buildTrendDetailRow(
                            Icons.category_rounded,
                            'Leave Type',
                            leave.displayType,
                          ),
                          const SizedBox(height: 10),
                          _buildTrendDetailRow(
                            Icons.calendar_today_rounded,
                            'Start Date',
                            startStr,
                          ),
                          const SizedBox(height: 10),
                          _buildTrendDetailRow(
                            Icons.event_available_rounded,
                            'End Date',
                            endStr,
                          ),
                          const SizedBox(height: 10),
                          _buildTrendDetailRow(
                            Icons.phone_outlined,
                            'Employee Phone',
                            phone,
                          ),
                          const SizedBox(height: 10),
                          _buildTrendDetailRow(
                            Icons.email_outlined,
                            'Employee Email',
                            email,
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 12),

                    // Reason Box
                    Container(
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: CeladonColors.searchBackground,
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(color: CeladonColors.border),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text(
                            'Reason for Leave Application',
                            style: TextStyle(
                              fontSize: 11.5,
                              color: CeladonColors.textSecondary,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                          const SizedBox(height: 6),
                          Text(
                            leave.reason?.isNotEmpty == true
                                ? leave.reason!
                                : 'No specific reason provided by employee.',
                            style: const TextStyle(
                              fontSize: 13,
                              color: CeladonColors.textPrimary,
                              height: 1.4,
                            ),
                          ),
                        ],
                      ),
                    ),

                    // Actions if pending
                    if (leave.isPending) ...[
                      const SizedBox(height: 16),
                      Row(
                        children: [
                          Expanded(
                            child: ElevatedButton.icon(
                              onPressed: () {
                                Navigator.pop(ctx);
                                _handleUpdateLeaveStatus(leave.id, 'approved');
                              },
                              icon: const Icon(
                                Icons.check_circle_rounded,
                                size: 18,
                              ),
                              label: const Text(
                                'Approve Leave',
                                style: TextStyle(fontWeight: FontWeight.w800),
                              ),
                              style: ElevatedButton.styleFrom(
                                backgroundColor: CeladonColors.primary,
                                foregroundColor: Colors.white,
                                padding: const EdgeInsets.symmetric(
                                  vertical: 12,
                                ),
                                shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(12),
                                ),
                              ),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: OutlinedButton.icon(
                              onPressed: () {
                                Navigator.pop(ctx);
                                _promptRejectRemarks(leave.id);
                              },
                              icon: const Icon(
                                Icons.cancel_rounded,
                                size: 18,
                                color: CeladonColors.error,
                              ),
                              label: const Text(
                                'Reject Leave',
                                style: TextStyle(
                                  fontWeight: FontWeight.w800,
                                  color: CeladonColors.error,
                                ),
                              ),
                              style: OutlinedButton.styleFrom(
                                side: const BorderSide(
                                  color: CeladonColors.error,
                                  width: 1.2,
                                ),
                                padding: const EdgeInsets.symmetric(
                                  vertical: 12,
                                ),
                                shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(12),
                                ),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ),
        );
      },
    );
  }

  // ---------------------------------------------------------
  // TAB 4: PROFILE & COMPANY WORKSPACE (Image 2)
  // ---------------------------------------------------------
  Widget _buildProfileTab() {
    return Padding(
      padding: const EdgeInsets.fromLTRB(18, 14, 18, 0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // Segmented Tabs: [Company] [My Profile] [Settings]
          ClipRRect(
            borderRadius: BorderRadius.circular(14),
            child: Container(
              padding: const EdgeInsets.all(4),
              decoration: BoxDecoration(
                color: CeladonColors.cardBackground,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: CeladonColors.border),
              ),
              child: Row(
                children: [
                  Expanded(child: _buildProfileSubTabButton('Company', 0)),
                  Expanded(child: _buildProfileSubTabButton('My Profile', 1)),
                  Expanded(child: _buildProfileSubTabButton('Settings', 2)),
                ],
              ),
            ),
          ),
          const SizedBox(height: 16),

          // Sub-Tab Content
          Expanded(
            child: SingleChildScrollView(
              physics: const AlwaysScrollableScrollPhysics(),
              child: _selectedProfileSubTab == 0
                  ? _buildCompanyInfoView()
                  : _selectedProfileSubTab == 1
                  ? _buildMyProfileView()
                  : _buildSettingsView(),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildProfileSubTabButton(String title, int index) {
    final isSelected = _selectedProfileSubTab == index;
    return GestureDetector(
      onTap: () => setState(() => _selectedProfileSubTab = index),
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 8),
        decoration: BoxDecoration(
          color: isSelected ? CeladonColors.primary : Colors.transparent,
          borderRadius: BorderRadius.circular(10),
        ),
        child: Center(
          child: Text(
            title,
            style: TextStyle(
              fontSize: 12.5,
              fontWeight: isSelected ? FontWeight.w700 : FontWeight.w600,
              color: isSelected ? Colors.white : CeladonColors.textSecondary,
            ),
          ),
        ),
      ),
    );
  }

  // Sub-Tab 0: Company Info (Image 2 Screen 1)
  Widget _buildCompanyInfoView() {
    final name =
        _company?.name ?? widget.user.companyName ?? 'Company Workspace';
    final location = _company?.city != null && _company!.city!.isNotEmpty
        ? (_company?.state != null && _company!.state!.isNotEmpty
              ? '${_company!.city}, ${_company!.state}'
              : '${_company!.city}, India')
        : 'Not specified';

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        ReGenPageHeader(
          title: 'Company',
          subtitle: 'Manage company information and policies.',
          onBack: () => _navigateToCompanyPage('home'),
          backTooltip: 'Back to Home',
        ),
        const SizedBox(height: 14),

        // Company Details Card (Image 2 Screen 1)
        _buildGlassCard(
          borderRadius: 22,
          padding: const EdgeInsets.all(18),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Container(
                    width: 48,
                    height: 48,
                    decoration: BoxDecoration(
                      color: CeladonColors.lightGreen,
                      borderRadius: BorderRadius.circular(14),
                    ),
                    child: const Icon(
                      Icons.corporate_fare_rounded,
                      color: CeladonColors.primary,
                      size: 26,
                    ),
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          name,
                          style: const TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.w800,
                            color: CeladonColors.textPrimary,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          _company?.category ?? 'Private Limited',
                          style: const TextStyle(
                            fontSize: 12,
                            color: CeladonColors.textSecondary,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 16),
              const Divider(color: CeladonColors.divider),
              const SizedBox(height: 10),

              _buildCompanyDetailRow(
                'Industry',
                _company?.category ?? 'IT Services',
              ),
              _buildCompanyDetailRow(
                'Company Size',
                '${_users.length} registered members',
              ),
              _buildCompanyDetailRow(
                'Phone',
                _company?.phoneNumber?.isNotEmpty == true
                    ? _company!.phoneNumber!
                    : 'Not provided',
              ),
              _buildCompanyDetailRow(
                'Email',
                _company?.email?.isNotEmpty == true
                    ? _company!.email!
                    : 'Not provided',
              ),
              _buildCompanyDetailRow('Location', location),
              _buildCompanyDetailRow(
                'GST / Tax ID',
                _company?.taxDetails?.isNotEmpty == true
                    ? _company!.taxDetails!
                    : 'Not provided',
              ),
              _buildCompanyDetailRow(
                'Company Location',
                _company?.attendanceAddress?.isNotEmpty == true
                    ? (_company?.latitude != null
                          ? '${_company!.attendanceAddress!} (${_company!.latitude!.toStringAsFixed(5)}, ${_company!.longitude!.toStringAsFixed(5)})'
                          : _company!.attendanceAddress!)
                    : (_company?.latitude != null
                          ? '${_company!.latitude!.toStringAsFixed(5)}, ${_company!.longitude!.toStringAsFixed(5)}'
                          : 'Not configured'),
              ),
              _buildCompanyDetailRow(
                'Attendance Radius',
                _company?.latitude != null
                    ? '${_company?.radius ?? 5} metres'
                    : 'Not configured',
              ),
              const SizedBox(height: 16),

              ElevatedButton.icon(
                onPressed: _showEditCompanyDialog,
                icon: const Icon(Icons.edit_rounded, size: 16),
                label: const Text(
                  'Edit Company Details',
                  style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700),
                ),
                style: ElevatedButton.styleFrom(
                  backgroundColor: CeladonColors.primary,
                  foregroundColor: Colors.white,
                  padding: const EdgeInsets.symmetric(vertical: 12),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(12),
                  ),
                  elevation: 0,
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 16),

        // About Company Card
        _buildGlassCard(
          borderRadius: 22,
          padding: const EdgeInsets.all(18),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'About Company',
                style: TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w700,
                  color: CeladonColors.textPrimary,
                ),
              ),
              const SizedBox(height: 8),
              Text(
                _company?.about?.isNotEmpty == true ? _company!.about! : 'ReGen is a modern workforce management platform designed to simplify employee operations, track geofenced attendance, and enhance productivity.',
                style: const TextStyle(
                  fontSize: 12.5,
                  color: CeladonColors.textSecondary,
                  height: 1.45,
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 16),

        // Company Policies Card (Owner can create & review policies)
        _buildGlassCard(
          borderRadius: 22,
          padding: const EdgeInsets.all(18),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Expanded(
                    child: Row(
                      children: [
                        Container(
                          padding: const EdgeInsets.all(8),
                          decoration: BoxDecoration(
                            color: CeladonColors.lightGreen,
                            borderRadius: BorderRadius.circular(10),
                          ),
                          child: const Icon(
                            Icons.policy_rounded,
                            color: CeladonColors.primary,
                            size: 20,
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: const [
                              Text(
                                'Company Policy',
                                style: TextStyle(
                                  fontSize: 15,
                                  fontWeight: FontWeight.w700,
                                  color: CeladonColors.textPrimary,
                                ),
                                overflow: TextOverflow.ellipsis,
                              ),
                              Text(
                                'Work, Leave, Payroll & published policies',
                                style: TextStyle(
                                  fontSize: 11,
                                  color: CeladonColors.textSecondary,
                                ),
                                overflow: TextOverflow.ellipsis,
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 8),
                  ElevatedButton.icon(
                    onPressed: () async {
                      await Navigator.of(context).push(
                        MaterialPageRoute(
                          builder: (_) => const CompanyPolicyView(isOwner: true),
                        ),
                      );
                      if (mounted) _loadCompanyData();
                    },
                    icon: const Icon(Icons.policy_outlined, size: 16),
                    label: const Text(
                      'Manage Policy',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: CeladonColors.primary,
                      foregroundColor: Colors.white,
                      padding: const EdgeInsets.symmetric(
                        horizontal: 12,
                        vertical: 8,
                      ),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(10),
                      ),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildCompanyDetailRow(String label, String value) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(
            label,
            style: const TextStyle(
              fontSize: 12.5,
              color: CeladonColors.textSecondary,
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              value,
              textAlign: TextAlign.end,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                fontSize: 12.5,
                fontWeight: FontWeight.w700,
                color: CeladonColors.textPrimary,
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildCompanyAvatarImage(String avatarUrl, String name) {
    if (avatarUrl.startsWith('data:image')) {
      final bytes = AvatarDecodeCache.decode(avatarUrl);
      if (bytes != null) {
        return Image.memory(bytes, fit: BoxFit.cover, cacheWidth: 200);
      }
    }
    return Image.network(
      AppConfig.resolveMediaUrl(avatarUrl),
      fit: BoxFit.cover,
      cacheWidth: 200,
      errorBuilder: (context, error, stackTrace) => Center(
        child: Text(
          name.isNotEmpty ? name[0].toUpperCase() : 'A',
          style: const TextStyle(
            fontSize: 34,
            fontWeight: FontWeight.w800,
            color: CeladonColors.primary,
          ),
        ),
      ),
    );
  }

  void _showCompanyProfileImageDialog(String name, String avatarUrl) {
    showDialog<void>(
      context: context,
      builder: (ctx) => Dialog(
        backgroundColor: Colors.white,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22)),
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      name,
                      style: const TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w800,
                        color: CeladonColors.textPrimary,
                      ),
                    ),
                  ),
                  IconButton(
                    onPressed: () => Navigator.of(ctx).pop(),
                    icon: const Icon(Icons.close_rounded),
                    visualDensity: VisualDensity.compact,
                  ),
                ],
              ),
              const SizedBox(height: 12),
              Container(
                width: 220,
                height: 220,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  border: Border.all(color: CeladonColors.primary, width: 3),
                  color: CeladonColors.lightGreen,
                ),
                child: ClipOval(
                  child: avatarUrl.isNotEmpty
                      ? _buildCompanyAvatarImage(avatarUrl, name)
                      : Center(
                          child: Text(
                            name.isNotEmpty ? name[0].toUpperCase() : 'A',
                            style: const TextStyle(
                              fontSize: 72,
                              fontWeight: FontWeight.w800,
                              color: CeladonColors.primary,
                            ),
                          ),
                        ),
                ),
              ),
              const SizedBox(height: 18),
              SizedBox(
                width: double.infinity,
                child: ElevatedButton.icon(
                  onPressed: _isUploadingCompanyAvatar
                      ? null
                      : () {
                          Navigator.of(ctx).pop();
                          _pickAndUploadCompanyAvatar();
                        },
                  icon: const Icon(Icons.camera_alt_rounded, size: 18),
                  label: const Text('Change Photo'),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: CeladonColors.primary,
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(vertical: 12),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _pickAndUploadCompanyAvatar() async {
    try {
      final picker = ImagePicker();
      final picked = await picker.pickImage(
        source: ImageSource.gallery,
        maxWidth: 600,
        maxHeight: 600,
        imageQuality: 78,
      );
      if (picked == null) return;

      if (mounted) setState(() => _isUploadingCompanyAvatar = true);
      final bytes = await picked.readAsBytes();
      final dataUri = 'data:image/jpeg;base64,${base64Encode(bytes)}';

      final updated = await ProfileService().updatePersonalDetails(
        userId: widget.user.id,
        token: widget.user.token,
        name: widget.user.name.isNotEmpty
            ? widget.user.name
            : widget.user.username,
        phone: widget.user.phone,
        email: widget.user.email,
        avatarBase64: dataUri,
      );

      if (!mounted) return;
      setState(() {
        _companyAvatar = updated.avatar ?? dataUri;
        _isUploadingCompanyAvatar = false;
      });
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Profile photo updated!'),
          backgroundColor: CeladonColors.primary,
          behavior: SnackBarBehavior.floating,
        ),
      );
    } catch (e) {
      if (!mounted) return;
      setState(() => _isUploadingCompanyAvatar = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Failed to update photo: $e'),
          backgroundColor: Colors.redAccent,
          behavior: SnackBarBehavior.floating,
        ),
      );
    }
  }

  // Sub-Tab 1: My Profile (Image 2 Screen 2)
  void _showOwnerEditProfileSheet() {
    final nameCtrl = TextEditingController(text: widget.user.name);
    final phoneCtrl = TextEditingController(text: widget.user.phone ?? '');
    final aadhaarCtrl = TextEditingController(text: widget.user.aadhaar ?? '');
    final rawDob = (widget.user.dateOfBirth ?? '').trim();
    final dobCtrl = TextEditingController(
      text: rawDob.length >= 10 ? rawDob.substring(0, 10) : rawDob,
    );
    final addressCtrl = TextEditingController(text: widget.user.address ?? '');
    bool saving = false;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => Container(
          padding: EdgeInsets.fromLTRB(
            20,
            18,
            20,
            MediaQuery.of(ctx).viewInsets.bottom + 24,
          ),
          decoration: const BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
          ),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Text(
                  'Edit Owner Profile',
                  style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: CeladonColors.textPrimary),
                ),
                const SizedBox(height: 14),
                _buildCompanyTypingBox(
                  controller: nameCtrl,
                  labelText: 'Full Name *',
                  hintText: 'Enter full name',
                  prefixIcon: Icons.person_outline_rounded,
                ),
                const SizedBox(height: 12),
                _buildCompanyTypingBox(
                  controller: phoneCtrl,
                  labelText: 'Phone Number *',
                  hintText: '+91 9876543210',
                  prefixIcon: Icons.phone_outlined,
                  keyboardType: TextInputType.phone,
                ),
                const SizedBox(height: 12),
                GestureDetector(
                  onTap: () async {
                    final init = DateTime.tryParse(dobCtrl.text.trim()) ?? DateTime(1995, 1, 1);
                    final picked = await showDatePicker(
                      context: ctx,
                      initialDate: init,
                      firstDate: DateTime(1950),
                      lastDate: DateTime.now(),
                    );
                    if (picked != null) {
                      setModalState(() {
                        dobCtrl.text =
                            '${picked.year}-${picked.month.toString().padLeft(2, '0')}-${picked.day.toString().padLeft(2, '0')}';
                      });
                    }
                  },
                  child: AbsorbPointer(
                    child: _buildCompanyTypingBox(
                      controller: dobCtrl,
                      labelText: 'Date of Birth',
                      hintText: 'YYYY-MM-DD',
                      prefixIcon: Icons.cake_outlined,
                    ),
                  ),
                ),
                const SizedBox(height: 12),
                _buildCompanyTypingBox(
                  controller: aadhaarCtrl,
                  labelText: 'Aadhaar Number (12 Digits)',
                  hintText: 'e.g. 234567890123',
                  prefixIcon: Icons.credit_card_outlined,
                  keyboardType: TextInputType.number,
                ),
                const SizedBox(height: 12),
                _buildCompanyTypingBox(
                  controller: addressCtrl,
                  labelText: 'Address',
                  hintText: 'Enter address',
                  prefixIcon: Icons.home_outlined,
                ),
                const SizedBox(height: 18),
                ElevatedButton(
                  onPressed: saving
                      ? null
                      : () async {
                          final n = nameCtrl.text.trim();
                          final p = phoneCtrl.text.trim();
                          if (n.isEmpty || p.isEmpty) {
                            ScaffoldMessenger.of(context).showSnackBar(
                              const SnackBar(
                                backgroundColor: Color(0xFFEF4444),
                                content: Text('Name and Phone Number are required.'),
                              ),
                            );
                            return;
                          }
                          setModalState(() => saving = true);
                          try {
                            final uid = widget.user.userId.isNotEmpty ? widget.user.userId : widget.user.id;
                            final updated = await _dashboardService.updateUser(uid, {
                              'name': n,
                              'phone': p,
                              'aadhaar': aadhaarCtrl.text.replaceAll(RegExp(r'\D'), ''),
                              'dateOfBirth': dobCtrl.text.trim(),
                              'address': addressCtrl.text.trim(),
                            });
                            final merged = UserModel.fromJson({
                              ...widget.user.toJson(),
                              ...updated.toJson(),
                              'token': widget.user.token,
                            });
                            await SessionStorage.saveSession(merged);
                            widget.onUserUpdated?.call(merged);
                            if (ctx.mounted) Navigator.pop(ctx);
                            if (mounted) {
                              ScaffoldMessenger.of(context).showSnackBar(
                                const SnackBar(
                                  backgroundColor: CeladonColors.primary,
                                  content: Text('✓ Profile updated & synced!'),
                                ),
                              );
                            }
                          } catch (e) {
                            setModalState(() => saving = false);
                            if (mounted) {
                              ScaffoldMessenger.of(context).showSnackBar(
                                SnackBar(
                                  backgroundColor: const Color(0xFFEF4444),
                                  content: Text('Failed to update profile: $e'),
                                ),
                              );
                            }
                          }
                        },
                  style: ElevatedButton.styleFrom(
                    backgroundColor: CeladonColors.primary,
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(vertical: 14),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                  ),
                  child: Text(saving ? 'Saving...' : 'Save Profile'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildMyProfileView() {
    final name = widget.user.name.isNotEmpty
        ? widget.user.name
        : widget.user.username;
    final role = widget.user.roleDisplayName;
    final rawEmail = _ownerEmailOverride ?? widget.user.email ?? '';
    final email = rawEmail.isNotEmpty ? rawEmail : 'Not set — tap Edit Profile to verify';
    final location = _company?.city ?? 'Not specified';
    final avatarUrl = _companyAvatar ?? widget.user.avatar ?? '';

    return Column(
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        ReGenPageHeader(
          title: 'Profile',
          subtitle: 'Manage personal credentials and account.',
          onBack: () => _navigateToCompanyPage('home'),
          backTooltip: 'Back to Home',
        ),
        const SizedBox(height: 14),
        // Avatar with Tap-to-View & Camera Overlay
        Stack(
          children: [
            GestureDetector(
              onTap: () => _showCompanyProfileImageDialog(name, avatarUrl),
              child: Container(
                width: 88,
                height: 88,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  border: Border.all(color: CeladonColors.primary, width: 2.5),
                  color: CeladonColors.lightGreen,
                ),
                child: ClipOval(
                  child: _isUploadingCompanyAvatar
                      ? const Center(
                          child: SizedBox(
                            width: 24,
                            height: 24,
                            child: CircularProgressIndicator(
                              strokeWidth: 2.2,
                              color: CeladonColors.primary,
                            ),
                          ),
                        )
                      : avatarUrl.isNotEmpty
                          ? _buildCompanyAvatarImage(avatarUrl, name)
                          : Center(
                              child: Text(
                                name.isNotEmpty ? name[0].toUpperCase() : 'A',
                                style: const TextStyle(
                                  fontSize: 34,
                                  fontWeight: FontWeight.w800,
                                  color: CeladonColors.primary,
                                ),
                              ),
                            ),
                ),
              ),
            ),
            Positioned(
              bottom: 0,
              right: 0,
              child: InkWell(
                onTap: _isUploadingCompanyAvatar
                    ? null
                    : _pickAndUploadCompanyAvatar,
                borderRadius: BorderRadius.circular(16),
                child: Container(
                  padding: const EdgeInsets.all(6),
                  decoration: BoxDecoration(
                    color: CeladonColors.primary,
                    shape: BoxShape.circle,
                    border: Border.all(color: Colors.white, width: 2),
                  ),
                  child: const Icon(
                    Icons.camera_alt_rounded,
                    size: 14,
                    color: Colors.white,
                  ),
                ),
              ),
            ),
          ],
        ),
        const SizedBox(height: 10),
        Text(
          name,
          style: const TextStyle(
            fontSize: 18,
            fontWeight: FontWeight.w800,
            color: CeladonColors.textPrimary,
          ),
        ),
        const SizedBox(height: 2),
        Text(
          role,
          style: const TextStyle(
            fontSize: 12.5,
            color: CeladonColors.textSecondary,
          ),
        ),
        const SizedBox(height: 18),

        // Personal Information Card (Image 2 Screen 2)
        _buildGlassCard(
          borderRadius: 22,
          padding: const EdgeInsets.all(18),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              SizedBox(
                width: double.infinity,
                child: Wrap(
                  alignment: WrapAlignment.spaceBetween,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  spacing: 8,
                  runSpacing: 6,
                  children: [
                  const Text(
                    'Personal Information',
                    style: TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w700,
                      color: CeladonColors.textPrimary,
                    ),
                  ),
                  Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      TextButton.icon(
                        onPressed: _showOwnerEditProfileSheet,
                        style: TextButton.styleFrom(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                          minimumSize: Size.zero,
                          tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                        ),
                        icon: const Icon(Icons.edit_outlined, size: 15, color: CeladonColors.primary),
                        label: const Text(
                          'Edit Info',
                          style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: CeladonColors.primary),
                        ),
                      ),
                      const SizedBox(width: 4),
                      TextButton.icon(
                        onPressed: () async {
                          await showProfileEmailUpdateDialog(
                            context,
                            currentEmail: _ownerEmailOverride ?? widget.user.email ?? '',
                            bearerToken: widget.user.token,
                            onEmailUpdated: (newEmail) async {
                              final updated = UserModel.fromJson({
                                ...widget.user.toJson(),
                                'email': newEmail,
                                'token': widget.user.token,
                              });
                              await SessionStorage.saveSession(updated);
                              if (mounted) {
                                setState(() => _ownerEmailOverride = newEmail);
                              }
                            },
                          );
                        },
                        style: TextButton.styleFrom(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                          minimumSize: Size.zero,
                          tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                        ),
                        icon: const Icon(Icons.mark_email_read_outlined, size: 15, color: CeladonColors.primary),
                        label: const Text(
                          'Email',
                          style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: CeladonColors.primary),
                        ),
                      ),
                    ],
                  ),
                ],
                ),
              ),
              const SizedBox(height: 12),
              _buildProfileRow(Icons.email_outlined, 'Email', email),
              _buildProfileRow(
                Icons.phone_outlined,
                'Phone',
                widget.user.phone ?? '+91 98765 43210',
              ),
              _buildProfileRow(
                Icons.badge_outlined,
                'Department',
                widget.user.department ?? 'Administration',
              ),
              _buildProfileRow(
                Icons.location_on_outlined,
                'Location',
                location,
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),

        // Account Settings Card (Image 2 Screen 2)
        _buildGlassCard(
          borderRadius: 22,
          padding: const EdgeInsets.all(18),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'Account Settings',
                style: TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w700,
                  color: CeladonColors.textPrimary,
                ),
              ),
              const SizedBox(height: 10),
              _buildSettingsRow(
                Icons.email_outlined,
                'Update Login Email',
                () async {
                  await showProfileEmailUpdateDialog(
                    context,
                    currentEmail: widget.user.email ?? '',
                    bearerToken: widget.user.token,
                    onEmailUpdated: (newEmail) async {
                      final updated = UserModel.fromJson({
                        ...widget.user.toJson(),
                        'email': newEmail,
                        'token': widget.user.token,
                      });
                      await SessionStorage.saveSession(updated);
                      if (mounted) setState(() => _ownerEmailOverride = newEmail);
                    },
                  );
                },
              ),
              _buildSettingsRow(
                Icons.lock_outline_rounded,
                'Change Password',
                _showCompanyOwnerChangePasswordDialog,
              ),
              _buildSettingsRow(
                Icons.policy_outlined,
                'Company Policy',
                () {
                  Navigator.of(context).push(
                    MaterialPageRoute(
                      builder: (_) => const CompanyPolicyView(isOwner: true),
                    ),
                  );
                },
              ),
              _buildSettingsRow(
                Icons.notifications_none_rounded,
                'Notifications',
                _showNotificationsSheet,
              ),
            ],
          ),
        ),
      ],
    );
  }

  Future<void> _showCompanyOwnerChangePasswordDialog() async {
    final currentCtrl = TextEditingController();
    final newCtrl = TextEditingController();
    final confirmCtrl = TextEditingController();
    final formKey = GlobalKey<FormState>();
    bool obscure = true;
    bool saving = false;

    await showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: const Text(
            'Change Password',
            style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800),
          ),
          content: Form(
            key: formKey,
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  TextFormField(
                    controller: currentCtrl,
                    obscureText: obscure,
                    decoration: InputDecoration(
                      labelText: 'Current Password',
                      suffixIcon: IconButton(
                        icon: Icon(
                          obscure
                              ? Icons.visibility_off_rounded
                              : Icons.visibility_rounded,
                        ),
                        onPressed: () =>
                            setDialogState(() => obscure = !obscure),
                      ),
                    ),
                    validator: (v) =>
                        (v == null || v.isEmpty) ? 'Required' : null,
                  ),
                  const SizedBox(height: 10),
                  TextFormField(
                    controller: newCtrl,
                    obscureText: obscure,
                    decoration: const InputDecoration(
                      labelText: 'New Password',
                    ),
                    validator: (v) {
                      if (v == null || v.trim().length < 4) {
                        return 'Minimum 4 characters';
                      }
                      return null;
                    },
                  ),
                  const SizedBox(height: 10),
                  TextFormField(
                    controller: confirmCtrl,
                    obscureText: obscure,
                    decoration: const InputDecoration(
                      labelText: 'Confirm New Password',
                    ),
                    validator: (v) {
                      if (v != newCtrl.text) {
                        return 'Passwords do not match';
                      }
                      return null;
                    },
                  ),
                ],
              ),
            ),
          ),
          actions: [
            TextButton(
              onPressed: saving ? null : () => Navigator.of(ctx).pop(),
              child: const Text('Cancel'),
            ),
            ElevatedButton(
              style: ElevatedButton.styleFrom(
                backgroundColor: CeladonColors.primary,
                foregroundColor: Colors.white,
              ),
              onPressed: saving
                  ? null
                  : () async {
                      if (!formKey.currentState!.validate()) return;
                      setDialogState(() => saving = true);
                      try {
                        final identifier = widget.user.userId.isNotEmpty
                            ? widget.user.userId
                            : widget.user.username;
                        await AuthService().changePassword(
                          identifier: identifier,
                          currentPassword: currentCtrl.text,
                          newPassword: newCtrl.text.trim(),
                        );
                        if (ctx.mounted) Navigator.of(ctx).pop();
                        if (mounted) {
                          ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(
                              content: Text(
                                'Password updated! Use your new password on future logins.',
                              ),
                              backgroundColor: CeladonColors.primary,
                            ),
                          );
                        }
                      } catch (e) {
                        setDialogState(() => saving = false);
                        if (mounted) {
                          ScaffoldMessenger.of(context).showSnackBar(
                            SnackBar(
                              content: Text('Failed: $e'),
                              backgroundColor: CeladonColors.error,
                            ),
                          );
                        }
                      }
                    },
              child: saving
                  ? const SizedBox(
                      width: 16,
                      height: 16,
                      child: CircularProgressIndicator(
                        strokeWidth: 2,
                        color: Colors.white,
                      ),
                    )
                  : const Text('Update Password'),
            ),
          ],
        ),
      ),
    );
    currentCtrl.dispose();
    newCtrl.dispose();
    confirmCtrl.dispose();
  }

  Widget _buildProfileRow(IconData icon, String label, String value) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        children: [
          Icon(icon, size: 16, color: CeladonColors.primary),
          const SizedBox(width: 10),
          Text(
            label,
            style: const TextStyle(
              fontSize: 12,
              color: CeladonColors.textSecondary,
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              value,
              textAlign: TextAlign.end,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w600,
                color: CeladonColors.textPrimary,
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildSettingsRow(IconData icon, String title, VoidCallback onTap) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(10),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 8),
        child: Row(
          children: [
            Icon(icon, size: 18, color: CeladonColors.primary),
            const SizedBox(width: 12),
            Expanded(
              child: Text(
                title,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(
                  fontSize: 13,
                  color: CeladonColors.textPrimary,
                ),
              ),
            ),
            const Icon(
              Icons.chevron_right_rounded,
              size: 18,
              color: CeladonColors.textMuted,
            ),
          ],
        ),
      ),
    );
  }

  // Sub-Tab 2: Settings (Image 2 Screen 3)
  Widget _buildSettingsView() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        ReGenPageHeader(
          title: 'Settings',
          subtitle: 'Appearance, support, and app information.',
          onBack: () => _navigateToCompanyPage('home'),
          backTooltip: 'Back to Home',
        ),
        const SizedBox(height: 14),

        _buildSettingsMenuCard(
          icon: Icons.palette_outlined,
          title: 'Appearance',
          subtitle: 'Navigation bar customization, theme & display',
          onTap: () {
            BottomNavCustomizer.showAppearanceCustomizerSheet(
              context: context,
              roleKey: 'company',
              user: widget.user,
              catalog: _companyNavCatalog,
              currentSlots: _bottomNavSlots,
              defaultSlots: _defaultCompanySlots,
              onSlotsChanged: (updated) {
                setState(() {
                  _bottomNavSlots = updated;
                });
              },
              );
            },
          ),
        _buildSettingsMenuCard(
          icon: Icons.trending_up_rounded,
          title: 'Enable Sales Module',
          subtitle: _salesEnabled
              ? 'Enabled • Employees & managers can access Sales'
              : 'Disabled • Turn on to enable Sales tracking & Excel reports',
          onTap: _salesSettingsBusy
              ? () {}
              : () async {
                  setState(() => _salesSettingsBusy = true);
                  try {
                    final next = !_salesEnabled;
                    final updated = await SalesService().updateSettings(enabled: next);
                    if (!mounted) return;
                    setState(() {
                      _salesEnabled = updated.enabled;
                      _salesSettingsBusy = false;
                    });
                    ScaffoldMessenger.of(context).showSnackBar(
                      SnackBar(
                        content: Text(
                          updated.enabled
                              ? 'Sales Module enabled'
                              : 'Sales Module disabled',
                        ),
                      ),
                    );
                  } catch (e) {
                    if (mounted) {
                      setState(() => _salesSettingsBusy = false);
                      ScaffoldMessenger.of(context).showSnackBar(
                        SnackBar(content: Text(e.toString())),
                      );
                    }
                  }
                },
        ),
        _buildSettingsMenuCard(
          icon: Icons.location_on_outlined,
          title: 'Location',
          subtitle: _company?.attendanceAddress?.isNotEmpty == true
              ? '${_company!.attendanceAddress!} (${_company?.radius ?? 5}m)'
              : 'Configure company attendance location & radius',
          onTap: () async {
            if (_company == null) return;
            final changed = await Navigator.of(context).push<bool>(
              MaterialPageRoute(
                builder: (_) => CompanyLocationSettingsView(company: _company!),
              ),
            );
            if (changed == true && mounted) {
              _loadCompanyData();
            }
          },
        ),
        _buildSettingsMenuCard(
          icon: Icons.home_work_outlined,
          title: 'Work From Home',
          subtitle: 'Manage WFH requests, approvals & remote staff',
          onTap: () => _openCompanyWfhScreen(null),
        ),
        _buildSettingsMenuCard(
          icon: Icons.help_outline_rounded,
          title: 'Help & Support',
          subtitle: 'Contact mukesh@krishub.in / 9025821152 or submit a query',
          onTap: () {
            Navigator.of(context).push(
              MaterialPageRoute(
                builder: (_) => HelpSupportView(user: widget.user),
              ),
            );
          },
        ),
        _buildSettingsMenuCard(
          icon: Icons.info_outline_rounded,
          title: 'App Info & About',
          subtitle: 'ReGen • Version ${AppInfoAboutView.appVersion}',
          onTap: () {
            Navigator.of(context).push(
              MaterialPageRoute(
                builder: (_) => const AppInfoAboutView(),
              ),
            );
          },
        ),
      ],
    );
  }

  Widget _buildSettingsMenuCard({
    required IconData icon,
    required String title,
    required String subtitle,
    required VoidCallback onTap,
  }) {
    return _buildGlassCard(
      borderRadius: 18,
      margin: const EdgeInsets.only(bottom: 10),
      padding: EdgeInsets.zero,
      child: Material(
        color: Colors.transparent,
        child: ListTile(
          leading: Container(
            padding: const EdgeInsets.all(8),
            decoration: const BoxDecoration(
              color: CeladonColors.searchBackground,
              shape: BoxShape.circle,
            ),
            child: Icon(icon, color: CeladonColors.primary, size: 18),
          ),
          title: Text(
            title,
            style: const TextStyle(
              fontSize: 13.5,
              fontWeight: FontWeight.w700,
              color: CeladonColors.textPrimary,
            ),
          ),
          subtitle: Text(
            subtitle,
            style: const TextStyle(
              fontSize: 11.5,
              color: CeladonColors.textSecondary,
            ),
          ),
          trailing: const Icon(
            Icons.chevron_right_rounded,
            color: CeladonColors.textMuted,
            size: 18,
          ),
          onTap: onTap,
        ),
      ),
    );
  }

  // ---------------------------------------------------------
  // NOTIFICATIONS SHEET (Full Website Parity & Live Sync)
  // ---------------------------------------------------------
  void _showNotificationsSheet() {
    final myId = widget.user.userId.isNotEmpty
        ? widget.user.userId
        : widget.user.id;
    if (myId.isNotEmpty) {
      _notificationService
          .getUserNotifications(myId)
          .then((notifs) {
            NotificationStore.instance.setFromList(notifs);
          })
          .catchError((_) {});
    }

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: CeladonColors.cardBackground,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(26)),
      ),
      builder: (ctx) => ListenableBuilder(
        listenable: NotificationStore.instance,
        builder: (ctx, _) => StatefulBuilder(
          builder: (context, setSheetState) {
            final currentNotifs = NotificationStore.instance.items;
            final filteredList = currentNotifs.where((n) {
              if (_selectedNotificationFilter == 1 && n.read) return false;
              if (_selectedNotificationFilter == 2 && !n.isTask) return false;
              if (_selectedNotificationFilter == 3 &&
                  !n.type.contains('leave')) {
                return false;
              }
              if (_selectedNotificationFilter == 4 &&
                  !n.type.contains('attendance')) {
                return false;
              }
              if (_selectedNotificationFilter == 5 && !n.isMessenger) {
                return false;
              }
              return true;
            }).toList();

            return SizedBox(
              height: MediaQuery.of(context).size.height * 0.88,
              child: Container(
                color: CeladonColors.cardBackground,
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(18, 14, 18, 18),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Center(
                        child: Container(
                          width: 40,
                          height: 4,
                          decoration: BoxDecoration(
                            color: CeladonColors.border,
                            borderRadius: BorderRadius.circular(2),
                          ),
                        ),
                      ),
                      const SizedBox(height: 12),

                      Row(
                        children: [
                          IconButton(
                            icon: const Icon(
                              Icons.arrow_back_rounded,
                              color: CeladonColors.textPrimary,
                              size: 20,
                            ),
                            onPressed: () => Navigator.pop(ctx),
                          ),
                          const SizedBox(width: 4),
                          const BrandLogo(size: 24, borderRadius: 6),
                          const SizedBox(width: 8),
                          const Text(
                            'ReGen',
                            style: TextStyle(
                              fontSize: 16,
                              fontWeight: FontWeight.w800,
                              color: CeladonColors.textPrimary,
                            ),
                          ),
                          const Spacer(),
                          IconButton(
                            icon: const Icon(
                              Icons.done_all_rounded,
                              color: CeladonColors.primary,
                              size: 20,
                            ),
                            tooltip: 'Mark all as read',
                            onPressed: () async {
                              if (myId.isNotEmpty) {
                                await NotificationStore.instance.markAllAsRead(
                                  myId,
                                );
                                if (mounted) {
                                  setState(
                                    () => _notifications = NotificationStore
                                        .instance
                                        .items
                                        .toList(),
                                  );
                                  setSheetState(() {});
                                }
                              }
                            },
                          ),
                          TextButton.icon(
                            style: TextButton.styleFrom(
                              backgroundColor: CeladonColors.errorLight,
                              padding: const EdgeInsets.symmetric(
                                horizontal: 10,
                                vertical: 4,
                              ),
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(10),
                              ),
                            ),
                            icon: const Icon(
                              Icons.delete_sweep_rounded,
                              color: CeladonColors.error,
                              size: 16,
                            ),
                            label: const Text(
                              'Clear all',
                              style: TextStyle(
                                color: CeladonColors.error,
                                fontSize: 11.5,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                            onPressed: () async {
                              if (myId.isNotEmpty) {
                                await NotificationStore.instance.clearAll(myId);
                                if (mounted) {
                                  setState(
                                    () => _notifications = NotificationStore
                                        .instance
                                        .items
                                        .toList(),
                                  );
                                  setSheetState(() {});
                                }
                              }
                            },
                          ),
                        ],
                      ),
                      const SizedBox(height: 8),

                      const Text(
                        'Notifications',
                        style: TextStyle(
                          fontSize: 22,
                          fontWeight: FontWeight.w800,
                          color: CeladonColors.textPrimary,
                        ),
                      ),
                      const SizedBox(height: 4),
                      const Text(
                        'Stay updated with company activity',
                        style: TextStyle(
                          fontSize: 12,
                          color: CeladonColors.textMuted,
                        ),
                      ),
                      const SizedBox(height: 14),

                      SingleChildScrollView(
                        scrollDirection: Axis.horizontal,
                        child: Row(
                          children: [
                            _buildSegmentChip(
                              'All',
                              0,
                              _selectedNotificationFilter,
                              (idx) => setSheetState(
                                () => _selectedNotificationFilter = idx,
                              ),
                            ),
                            const SizedBox(width: 8),
                            _buildSegmentChip(
                              'Unread',
                              1,
                              _selectedNotificationFilter,
                              (idx) => setSheetState(
                                () => _selectedNotificationFilter = idx,
                              ),
                            ),
                            const SizedBox(width: 8),
                            _buildSegmentChip(
                              'Tasks',
                              2,
                              _selectedNotificationFilter,
                              (idx) => setSheetState(
                                () => _selectedNotificationFilter = idx,
                              ),
                            ),
                            const SizedBox(width: 8),
                            _buildSegmentChip(
                              'Leave',
                              3,
                              _selectedNotificationFilter,
                              (idx) => setSheetState(
                                () => _selectedNotificationFilter = idx,
                              ),
                            ),
                            const SizedBox(width: 8),
                            _buildSegmentChip(
                              'Attendance',
                              4,
                              _selectedNotificationFilter,
                              (idx) => setSheetState(
                                () => _selectedNotificationFilter = idx,
                              ),
                            ),
                            const SizedBox(width: 8),
                            _buildSegmentChip(
                              'Messenger',
                              5,
                              _selectedNotificationFilter,
                              (idx) => setSheetState(
                                () => _selectedNotificationFilter = idx,
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 14),

                      Expanded(
                        child: _notifications.isNotEmpty
                            ? (filteredList.isEmpty
                                  ? const Center(
                                      child: Text(
                                        'No notifications in this category.',
                                        style: TextStyle(
                                          color: Color(0xFFBACCC3),
                                          fontSize: 13,
                                        ),
                                      ),
                                    )
                                  : ListView.builder(
                                      itemCount: filteredList.length,
                                      itemBuilder: (context, index) {
                                        final notif = filteredList[index];
                                        IconData iconData =
                                            Icons.notifications_active_outlined;
                                        Color iconColor = CeladonColors.primary;

                                        if (notif.isCall) {
                                          iconData = notif.type == 'video_call'
                                              ? Icons.videocam_rounded
                                              : Icons.phone_in_talk_rounded;
                                          iconColor = const Color(0xFF06B6D4);
                                        } else if (notif.isMeeting) {
                                          iconData = Icons.groups_rounded;
                                          iconColor = const Color(0xFFF59E0B);
                                        } else if (notif.type ==
                                            'voice_message') {
                                          iconData = Icons.mic_rounded;
                                          iconColor = CeladonColors.primary;
                                        } else if (notif.type ==
                                                'text_message' ||
                                            notif.isMessenger) {
                                          iconData = Icons.chat_bubble_rounded;
                                          iconColor = CeladonColors.primary;
                                        } else if (notif.isTask) {
                                          iconData = Icons.assignment_rounded;
                                          iconColor = CeladonColors.primary;
                                        } else if (notif.isAttendance) {
                                          iconData =
                                              Icons.event_available_rounded;
                                          iconColor = const Color(0xFFA855F7);
                                        } else if (notif.isBirthday) {
                                          iconData = Icons.cake_rounded;
                                          iconColor = const Color(0xFFFFD700);
                                        } else if (notif.isPayment) {
                                          iconData = Icons.payments_rounded;
                                          iconColor = CeladonColors.primary;
                                        } else if (notif.isSales) {
                                          iconData = Icons.trending_up_rounded;
                                          iconColor = CeladonColors.primary;
                                        }

                                        return Dismissible(
                                          key: Key(notif.id),
                                          direction:
                                              DismissDirection.horizontal,
                                          background: Container(
                                            margin: const EdgeInsets.only(
                                              bottom: 10,
                                            ),
                                            padding: const EdgeInsets.symmetric(
                                              horizontal: 16,
                                            ),
                                            decoration: BoxDecoration(
                                              color: CeladonColors.error,
                                              borderRadius:
                                                  BorderRadius.circular(18),
                                            ),
                                            alignment: Alignment.centerLeft,
                                            child: const Row(
                                              children: [
                                                Icon(
                                                  Icons.delete_outline_rounded,
                                                  color: Colors.white,
                                                  size: 20,
                                                ),
                                                SizedBox(width: 8),
                                                Text(
                                                  'Dismiss',
                                                  style: TextStyle(
                                                    color: Colors.white,
                                                    fontWeight: FontWeight.bold,
                                                    fontSize: 12,
                                                  ),
                                                ),
                                              ],
                                            ),
                                          ),
                                          secondaryBackground: Container(
                                            margin: const EdgeInsets.only(
                                              bottom: 10,
                                            ),
                                            padding: const EdgeInsets.symmetric(
                                              horizontal: 16,
                                            ),
                                            decoration: BoxDecoration(
                                              color: CeladonColors.error,
                                              borderRadius:
                                                  BorderRadius.circular(18),
                                            ),
                                            alignment: Alignment.centerRight,
                                            child: const Row(
                                              mainAxisAlignment:
                                                  MainAxisAlignment.end,
                                              children: [
                                                Text(
                                                  'Dismiss',
                                                  style: TextStyle(
                                                    color: Colors.white,
                                                    fontWeight: FontWeight.bold,
                                                    fontSize: 12,
                                                  ),
                                                ),
                                                SizedBox(width: 8),
                                                Icon(
                                                  Icons.delete_outline_rounded,
                                                  color: Colors.white,
                                                  size: 20,
                                                ),
                                              ],
                                            ),
                                          ),
                                          onDismissed: (_) {
                                            NotificationStore.instance
                                                .deleteNotification(notif.id);
                                            if (mounted) {
                                              setState(
                                                () => _notifications =
                                                    NotificationStore
                                                        .instance
                                                        .items
                                                        .toList(),
                                              );
                                            }
                                            setSheetState(() {});
                                          },
                                          child: _buildNotificationCard(
                                            icon: iconData,
                                            iconColor: iconColor,
                                            title: notif.title,
                                            body: notif.message,
                                            time: _formatNotifRelativeTime(
                                              notif.createdAt,
                                            ),
                                            isUnread: !notif.read,
                                            onDismiss: () {
                                              NotificationStore.instance
                                                  .deleteNotification(notif.id);
                                              if (mounted) {
                                                setState(
                                                  () => _notifications =
                                                      NotificationStore
                                                          .instance
                                                          .items
                                                          .toList(),
                                                );
                                              }
                                              setSheetState(() {});
                                            },
                                            onTap: () {
                                              final sheetNav = Navigator.of(
                                                ctx,
                                              );
                                              unawaited(
                                                NotificationStore.instance
                                                    .markAsRead(notif),
                                              );
                                              if (mounted) {
                                                setState(
                                                  () => _notifications =
                                                      NotificationStore
                                                          .instance
                                                          .items
                                                          .toList(),
                                                );
                                                setSheetState(() {});
                                              }
                                              sheetNav.pop();

                                              if (notif.isMessenger) {
                                                DashboardNavigation.handleNotificationTap(
                                                  notif.toJson(),
                                                );
                                              } else if (notif.type
                                                      .toLowerCase() ==
                                                  'wfh' ||
                                                  (notif.metadata['module'] ?? '')
                                                          .toString()
                                                          .toLowerCase() ==
                                                      'wfh' ||
                                                  notif.title
                                                      .toLowerCase()
                                                      .contains(
                                                        'work from home',
                                                      )) {
                                                final reqId =
                                                    notif.metadata['requestId']
                                                        ?.toString()
                                                        .trim();
                                                _openCompanyWfhScreen(
                                                  reqId != null &&
                                                          reqId.isNotEmpty
                                                      ? reqId
                                                      : null,
                                                );
                                              } else if (notif.isTask ||
                                                  notif.type
                                                      .toLowerCase()
                                                      .contains('task') ||
                                                  notif.title
                                                      .toLowerCase()
                                                      .contains('task')) {
                                                Navigator.of(this.context).push(
                                                  MaterialPageRoute(
                                                    builder: (pCtx) =>
                                                        TasksView(
                                                          user: widget.user,
                                                          initialNotification:
                                                              notif,
                                                          onBack: () =>
                                                              Navigator.of(pCtx)
                                                                  .pop(),
                                                        ),
                                                  ),
                                                );
                                              } else if (notif.isSales ||
                                                  notif.type == 'sales_created') {
                                                final empId = (notif.metadata['employeeId'] ??
                                                        notif.senderId ??
                                                        '')
                                                    .toString()
                                                    .trim();
                                                final salesId =
                                                    (notif.metadata['salesId'] ?? '')
                                                        .toString()
                                                        .trim();
                                                if (empId.isNotEmpty ||
                                                    salesId.isNotEmpty) {
                                                  Navigator.of(this.context).push(
                                                    MaterialPageRoute(
                                                      builder: (_) =>
                                                          CompanySalesView(
                                                            initialEmployeeId:
                                                                empId.isNotEmpty
                                                                    ? empId
                                                                    : null,
                                                            initialSalesId:
                                                                salesId.isNotEmpty
                                                                    ? salesId
                                                                    : null,
                                                          ),
                                                    ),
                                                  );
                                                } else {
                                                  _navigateToCompanyPage('sales');
                                                }
                                              } else if (notif.type
                                                      .toLowerCase()
                                                      .contains('leave') ||
                                                  notif.title
                                                      .toLowerCase()
                                                      .contains('leave')) {
                                                _navigateToCompanyPage('leave');
                                              } else if (notif.isAttendance ||
                                                  notif.type
                                                      .toLowerCase()
                                                      .contains('attendance')) {
                                                _navigateToCompanyPage(
                                                  'calender',
                                                );
                                              } else if (notif.type
                                                      .toLowerCase()
                                                      .contains('employee') ||
                                                  notif.title
                                                      .toLowerCase()
                                                      .contains('employee')) {
                                                _navigateToCompanyPage(
                                                  'employees',
                                                );
                                              }
                                            },
                                          ),
                                        );
                                      },
                                    ))
                            : Center(
                                child: Padding(
                                  padding: const EdgeInsets.symmetric(
                                    vertical: 40,
                                  ),
                                  child: Column(
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      Container(
                                        padding: const EdgeInsets.all(16),
                                        decoration: BoxDecoration(
                                          color: CeladonColors.primary
                                              .withValues(alpha: 0.12),
                                          shape: BoxShape.circle,
                                          border: Border.all(
                                            color: CeladonColors.primary
                                                .withValues(alpha: 0.3),
                                          ),
                                        ),
                                        child: const Icon(
                                          Icons.notifications_off_outlined,
                                          size: 40,
                                          color: CeladonColors.primary,
                                        ),
                                      ),
                                      const SizedBox(height: 14),
                                      const Text(
                                        'No notifications',
                                        style: TextStyle(
                                          fontSize: 16,
                                          fontWeight: FontWeight.w800,
                                          color: Colors.white,
                                        ),
                                      ),
                                      const SizedBox(height: 6),
                                      const Text(
                                        'You have cleared all notifications.',
                                        style: TextStyle(
                                          fontSize: 12.5,
                                          color: Color(0xFFBACCC3),
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                      ),
                    ],
                  ),
                ),
              ),
            );
          },
        ),
      ),
    );
  }

  String _formatNotifRelativeTime(String isoString) {
    if (isoString.isEmpty) return 'Just now';
    try {
      final d = DateTime.parse(isoString);
      final diff = DateTime.now().difference(d);
      if (diff.inMinutes < 1) return 'Just now';
      if (diff.inMinutes < 60) return '${diff.inMinutes}m ago';
      if (diff.inHours < 24) return '${diff.inHours}h ago';
      return '${d.day}/${d.month}/${d.year}';
    } catch (_) {
      return 'Recently';
    }
  }

  Widget _buildNotificationCard({
    required IconData icon,
    Color? iconColor,
    required String title,
    required String body,
    required String time,
    required bool isUnread,
    VoidCallback? onTap,
    VoidCallback? onDismiss,
  }) {
    final accentColor = iconColor ?? CeladonColors.primary;
    return _buildGlassCard(
      borderRadius: 18,
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(14),
      onTap: onTap,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            padding: const EdgeInsets.all(8),
            decoration: BoxDecoration(
              color: CeladonColors.primaryLight,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: CeladonColors.border),
            ),
            child: Icon(icon, color: accentColor, size: 20),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Expanded(
                      child: Text(
                        title,
                        style: const TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w700,
                          color: CeladonColors.textPrimary,
                        ),
                      ),
                    ),
                    if (isUnread)
                      Container(
                        width: 8,
                        height: 8,
                        decoration: const BoxDecoration(
                          color: CeladonColors.primary,
                          shape: BoxShape.circle,
                        ),
                      ),
                  ],
                ),
                const SizedBox(height: 3),
                Text(
                  body,
                  style: const TextStyle(
                    fontSize: 12,
                    color: CeladonColors.textSecondary,
                    height: 1.3,
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  time,
                  style: const TextStyle(
                    fontSize: 10.5,
                    color: CeladonColors.textMuted,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ],
            ),
          ),
          if (onDismiss != null) ...[
            const SizedBox(width: 4),
            IconButton(
              padding: EdgeInsets.zero,
              constraints: const BoxConstraints(minWidth: 24, minHeight: 24),
              icon: const Icon(
                Icons.close_rounded,
                size: 16,
                color: CeladonColors.textMuted,
              ),
              tooltip: 'Dismiss',
              onPressed: onDismiss,
            ),
          ],
        ],
      ),
    );
  }

  // ---------------------------------------------------------
  // COMPANY TYPING BOX (Exact Match to User Attached Image 2)
  // ---------------------------------------------------------
  // UNIFIED COMPANY TYPING BOX (Matches Image 1 Search Bar)
  // ---------------------------------------------------------
  Widget _buildCompanyTypingBox({
    required TextEditingController controller,
    required String hintText,
    String? labelText,
    IconData? prefixIcon,
    Widget? suffixWidget,
    ValueChanged<String>? onChanged,
    bool obscureText = false,
    TextInputType? keyboardType,
    int maxLines = 1,
    VoidCallback? onTap,
    bool readOnly = false,
    bool showFilterIcon = false,
  }) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        if (labelText != null && labelText.isNotEmpty) ...[
          Text(
            labelText,
            style: const TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w700,
              color: CeladonColors.textSecondary,
              letterSpacing: 0.2,
            ),
          ),
          const SizedBox(height: 6),
        ],
        Container(
          height: maxLines == 1 ? 48 : null,
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 2),
          decoration: BoxDecoration(
            color: CeladonColors.inputBackground,
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: CeladonColors.border, width: 1.0),
          ),
          child: Row(
            children: [
              if (prefixIcon != null) ...[
                Icon(prefixIcon, size: 20, color: CeladonColors.textMuted),
                const SizedBox(width: 10),
              ],
              Expanded(
                child: Theme(
                  data: Theme.of(context).copyWith(
                    inputDecorationTheme: const InputDecorationTheme(
                      filled: false,
                      fillColor: Colors.transparent,
                      border: InputBorder.none,
                      enabledBorder: InputBorder.none,
                      focusedBorder: InputBorder.none,
                      disabledBorder: InputBorder.none,
                      errorBorder: InputBorder.none,
                      focusedErrorBorder: InputBorder.none,
                    ),
                  ),
                  child: TextField(
                    controller: controller,
                    onChanged: onChanged,
                    obscureText: obscureText,
                    keyboardType: keyboardType,
                    maxLines: maxLines,
                    readOnly: readOnly,
                    onTap: onTap,
                    cursorColor: CeladonColors.primary,
                    style: const TextStyle(
                      color: CeladonColors.textPrimary,
                      fontSize: 13.5,
                      fontWeight: FontWeight.w600,
                    ),
                    decoration: InputDecoration(
                      isDense: true,
                      filled: false,
                      fillColor: Colors.transparent,
                      hintText: hintText,
                      hintStyle: const TextStyle(
                        color: CeladonColors.textPlaceholder,
                        fontSize: 13.5,
                        fontWeight: FontWeight.w500,
                      ),
                      border: InputBorder.none,
                      enabledBorder: InputBorder.none,
                      focusedBorder: InputBorder.none,
                      disabledBorder: InputBorder.none,
                      errorBorder: InputBorder.none,
                      focusedErrorBorder: InputBorder.none,
                      contentPadding: EdgeInsets.symmetric(
                        vertical: maxLines > 1 ? 8 : 10,
                      ),
                    ),
                  ),
                ),
              ),
              if (suffixWidget != null) ...[
                const SizedBox(width: 8),
                suffixWidget,
              ] else if (showFilterIcon) ...[
                const SizedBox(width: 8),
                const Padding(
                  padding: EdgeInsets.only(left: 2, right: 2),
                  child: Icon(
                    Icons.filter_list_rounded,
                    size: 20,
                    color: CeladonColors.textMuted,
                  ),
                ),
              ],
            ],
          ),
        ),
      ],
    );
  }

  // ---------------------------------------------------------
  // 5-TAB FLOATING BOTTOM DOCK
  // ---------------------------------------------------------
  Widget _buildCompanyBottomNav() {
    return Container(
      decoration: const BoxDecoration(
        color: Colors.white,
        border: Border(top: BorderSide(color: Color(0xFFE2E8F0), width: 1.0)),
        boxShadow: [
          BoxShadow(
            color: Color(0x0A000000),
            blurRadius: 16,
            offset: Offset(0, -3),
          ),
        ],
      ),
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 7),
      child: SafeArea(
        top: false,
        child: Row(
          mainAxisAlignment: MainAxisAlignment.spaceAround,
          children: List.generate(_bottomNavSlots.length, (slotIndex) {
            final item = _companyShortcutForId(_bottomNavSlots[slotIndex]);
            return Expanded(
              child: _buildBottomNavItem(
                slotIndex,
                item.label,
                item.icon,
                item.activeIcon,
              ),
            );
          }),
        ),
      ),
    );
  }

  Widget _buildBottomNavItem(
    int index,
    String label,
    IconData icon,
    IconData activeIcon,
  ) {
    final isSelected = _overridePageId == null && _selectedBottomTab == index;

    return InkWell(
      key: _bottomNavSlotKeys[index],
      onTap: () => setState(() {
        final targetPageId = _bottomNavSlots[index];
        if (targetPageId != 'calendar' || _activeCompanyPageId != 'calendar') {
          _selectedEmployeeForDayLog = null;
          _selectedDayLogFilter = 'all';
          _calendarVisibleLogCount = 15;
        }
        _selectedBottomTab = index;
        _overridePageId = null;
        if (targetPageId == 'settings') {
          _selectedProfileSubTab = 2;
        }
      }),
      borderRadius: BorderRadius.circular(16),
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 200),
        height: 54,
        padding: const EdgeInsets.symmetric(horizontal: 4),
        alignment: Alignment.center,
        decoration: isSelected
            ? BoxDecoration(
                gradient: const LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: [Color(0xFF064E3B), Color(0xFF047857)],
                ),
                borderRadius: BorderRadius.circular(16),
                boxShadow: [
                  BoxShadow(
                    color: const Color(0xFF064E3B).withValues(alpha: 0.30),
                    blurRadius: 10,
                    offset: const Offset(0, 4),
                  ),
                ],
              )
            : const BoxDecoration(color: Colors.transparent),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              isSelected ? activeIcon : icon,
              color: isSelected ? Colors.white : const Color(0xFF475569),
              size: 22,
            ),
            const SizedBox(height: 2),
            Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 10.5,
                fontWeight: isSelected ? FontWeight.w700 : FontWeight.w600,
                color: isSelected ? Colors.white : const Color(0xFF475569),
                letterSpacing: 0.1,
              ),
            ),
          ],
        ),
      ),
    );
  }

  // ---------------------------------------------------------
  // FUNCTIONAL DIALOGS (100% PRESERVED BACKEND LOGIC)
  // ---------------------------------------------------------

  Widget _buildSuperAdminSwitchBanner() {
    return _buildGlassCard(
      borderRadius: 20,
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: const [
              Icon(
                Icons.shield_outlined,
                color: CeladonColors.primary,
                size: 18,
              ),
              SizedBox(width: 8),
              Expanded(
                child: Text(
                  'Super Admin Console Available',
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w800,
                    color: CeladonColors.textPrimary,
                  ),
                  overflow: TextOverflow.ellipsis,
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          const Text(
            'You are logged in as Company Owner. You have authorized platform permissions to switch to ReGen Central.',
            style: TextStyle(
              fontSize: 12,
              color: Color(0xFF334155),
              fontWeight: FontWeight.w500,
              height: 1.35,
            ),
          ),
          const SizedBox(height: 12),
          ElevatedButton.icon(
            onPressed: _isSwitchingToSuperAdmin
                ? null
                : _handleSwitchToSuperAdmin,
            icon: _isSwitchingToSuperAdmin
                ? const SizedBox(
                    width: 16,
                    height: 16,
                    child: CircularProgressIndicator(
                      strokeWidth: 2,
                      color: Colors.white,
                    ),
                  )
                : const Icon(Icons.swap_horiz_rounded, size: 18),
            label: Text(
              _isSwitchingToSuperAdmin
                  ? 'Switching...'
                  : 'Switch to Super Admin Console',
              style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700),
            ),
            style: ElevatedButton.styleFrom(
              backgroundColor: CeladonColors.primary,
              foregroundColor: Colors.white,
              padding: const EdgeInsets.symmetric(vertical: 11),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Future<void> _showAddEmployeeDialog() async {
    final updated = await Navigator.of(context).push<bool>(
      MaterialPageRoute(
        builder: (_) => AddEmployeeView(
          company: _company,
          currentUser: widget.user,
          dashboardService: _dashboardService,
        ),
      ),
    );
    if (updated == true) {
      _loadCompanyData();
    }
  }

  void _showEditCompanyDialog() {
    final nameCtrl = TextEditingController(text: _company?.name ?? '');
    final catCtrl = TextEditingController(text: _company?.category ?? '');
    final phoneCtrl = TextEditingController(text: _company?.phone ?? '');
    final emailCtrl = TextEditingController(text: _company?.email ?? '');
    final addrCtrl = TextEditingController(text: _company?.address ?? '');
    final cityCtrl = TextEditingController(text: _company?.city ?? '');
    final stateCtrl = TextEditingController(text: _company?.state ?? '');
    final zipCtrl = TextEditingController(text: _company?.zip ?? '');
    final taxCtrl = TextEditingController(text: _company?.taxDetails ?? '');
    final aboutCtrl = TextEditingController(text: _company?.about ?? '');
    bool isSaving = false;

    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (context, setDlgState) => AlertDialog(
          backgroundColor: CeladonColors.cardBackground,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(22),
            side: const BorderSide(color: CeladonColors.border),
          ),
          title: const Row(
            children: [
              Icon(
                Icons.business_rounded,
                color: CeladonColors.primary,
                size: 22,
              ),
              SizedBox(width: 10),
              Text(
                'Edit Company Details',
                style: TextStyle(
                  color: CeladonColors.textPrimary,
                  fontWeight: FontWeight.w800,
                  fontSize: 17,
                ),
              ),
            ],
          ),
          content: SizedBox(
            width: double.maxFinite,
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Text(
                    'Update your company profile, industry, contact info, tax details, and geofence coordinates.',
                    style: TextStyle(
                      fontSize: 12,
                      color: CeladonColors.textSecondary,
                    ),
                  ),
                  const SizedBox(height: 14),
                  _buildCompanyTypingBox(
                    controller: nameCtrl,
                    labelText: 'Company Name',
                    hintText: 'e.g. Acme Corp',
                    prefixIcon: Icons.apartment_rounded,
                  ),
                  const SizedBox(height: 10),
                  _buildCompanyTypingBox(
                    controller: catCtrl,
                    labelText: 'Industry / Category',
                    hintText: 'e.g. IT & Software Services',
                    prefixIcon: Icons.category_rounded,
                  ),
                  const SizedBox(height: 10),
                  _buildCompanyTypingBox(
                    controller: phoneCtrl,
                    labelText: 'Phone Number',
                    hintText: 'e.g. +91 98765 43210',
                    prefixIcon: Icons.phone_rounded,
                    keyboardType: TextInputType.phone,
                  ),
                  const SizedBox(height: 10),
                  _buildCompanyTypingBox(
                    controller: emailCtrl,
                    labelText: 'Company Email',
                    hintText: 'e.g. contact@company.com',
                    prefixIcon: Icons.email_rounded,
                    keyboardType: TextInputType.emailAddress,
                  ),
                  const SizedBox(height: 10),
                  _buildCompanyTypingBox(
                    controller: addrCtrl,
                    labelText: 'Address',
                    hintText: 'e.g. 100 Main Street',
                    prefixIcon: Icons.pin_drop_rounded,
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: _buildCompanyTypingBox(
                          controller: cityCtrl,
                          labelText: 'City',
                          hintText: 'e.g. Coimbatore',
                          prefixIcon: Icons.location_city_rounded,
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: _buildCompanyTypingBox(
                          controller: stateCtrl,
                          labelText: 'State',
                          hintText: 'e.g. Tamil Nadu',
                          prefixIcon: Icons.map_rounded,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  _buildCompanyTypingBox(
                    controller: zipCtrl,
                    labelText: 'Zip / Postal Code',
                    hintText: 'e.g. 641001',
                    prefixIcon: Icons.numbers_rounded,
                    keyboardType: TextInputType.number,
                  ),
                  const SizedBox(height: 10),
                  _buildCompanyTypingBox(
                    controller: taxCtrl,
                    labelText: 'GST / Tax ID',
                    hintText: 'e.g. 33AAAAA0000A1Z5',
                    prefixIcon: Icons.receipt_long_rounded,
                  ),
                  const SizedBox(height: 6),
                  Align(
                    alignment: Alignment.centerRight,
                    child: TextButton.icon(
                      onPressed: isSaving
                          ? null
                          : () async {
                              final compId = _company?.id;
                              final gst = taxCtrl.text.trim().toUpperCase();
                              if (compId == null || compId.isEmpty || gst.isEmpty) return;
                              final messenger = ScaffoldMessenger.of(context);
                              setDlgState(() => isSaving = true);
                              try {
                                final res = await _policyService.verifyAndSaveCompanyGst(
                                  companyId: compId,
                                  gstNumber: gst,
                                );
                                messenger.showSnackBar(
                                  SnackBar(
                                    content: Text('GST verified: ${res['gstLegalName'] ?? gst}'),
                                    backgroundColor: const Color(0xFF0A6B4A),
                                  ),
                                );
                                _loadCompanyData();
                              } catch (e) {
                                messenger.showSnackBar(
                                  SnackBar(
                                    content: Text(e.toString().replaceFirst('Exception: ', '')),
                                    backgroundColor: Colors.redAccent,
                                  ),
                                );
                              } finally {
                                setDlgState(() => isSaving = false);
                              }
                            },
                      icon: const Icon(Icons.verified_outlined, size: 16, color: Color(0xFF0A6B4A)),
                      label: const Text(
                        'Verify & Save GST',
                        style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Color(0xFF0A6B4A)),
                      ),
                    ),
                  ),
                  const SizedBox(height: 10),
                  _buildCompanyTypingBox(
                    controller: aboutCtrl,
                    labelText: 'About Company',
                    hintText: 'Company overview and mission...',
                    prefixIcon: Icons.info_outline_rounded,
                    maxLines: 3,
                  ),
                ],
              ),
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text(
                'Cancel',
                style: TextStyle(color: Color(0xFF88A89A)),
              ),
            ),
            ElevatedButton(
              onPressed: isSaving
                  ? null
                  : () async {
                      final compId = _company?.id;
                      if (compId == null || compId.isEmpty) return;
                      final nav = Navigator.of(ctx);
                      final messenger = ScaffoldMessenger.of(context);
                      setDlgState(() => isSaving = true);
                      try {
                        final updates = <String, dynamic>{
                          'name': nameCtrl.text.trim(),
                          'category': catCtrl.text.trim(),
                          'phoneNumber': phoneCtrl.text.trim(),
                          'email': emailCtrl.text.trim(),
                          'address': addrCtrl.text.trim(),
                          'city': cityCtrl.text.trim(),
                          'state': stateCtrl.text.trim(),
                          'zip': zipCtrl.text.trim(),
                          'taxDetails': taxCtrl.text.trim(),
                          'about': aboutCtrl.text.trim(),
                        };

                        final updatedComp = await _policyService
                            .updateCompanyDetails(
                              companyId: compId,
                              updates: updates,
                            );

                        nav.pop();
                        messenger.showSnackBar(
                          const SnackBar(
                            backgroundColor: CeladonColors.primary,
                            content: Text(
                              'Company details updated successfully!',
                            ),
                          ),
                        );
                        if (mounted) {
                          setState(() {
                            _company = updatedComp;
                          });
                        }
                        _loadCompanyData();
                      } catch (e) {
                        setDlgState(() => isSaving = false);
                        messenger.showSnackBar(
                          SnackBar(
                            backgroundColor: Colors.red,
                            content: Text('Error updating company: $e'),
                          ),
                        );
                      }
                    },
              style: ElevatedButton.styleFrom(
                backgroundColor: CeladonColors.primary,
                foregroundColor: Colors.white,
              ),
              child: isSaving
                  ? const SizedBox(
                      width: 16,
                      height: 16,
                      child: CircularProgressIndicator(
                        strokeWidth: 2,
                        color: Colors.white,
                      ),
                    )
                  : const Text('Save Changes'),
            ),
          ],
        ),
      ),
    );
  }

  void _showAttendanceReportSheet() {
    _navigateToCompanyPage('reports');
  }

  void _showAttendanceRosterSheet() {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: CeladonColors.cardBackground,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) => SizedBox(
        height: MediaQuery.of(context).size.height * 0.78,
        child: Padding(
          padding: const EdgeInsets.all(18),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text(
                    'Company Attendance Roster',
                    style: TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w800,
                      color: CeladonColors.textPrimary,
                    ),
                  ),
                  IconButton(
                    icon: const Icon(
                      Icons.close_rounded,
                      color: CeladonColors.textMuted,
                    ),
                    onPressed: () => Navigator.pop(ctx),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              Expanded(
                child: _attendance.isEmpty
                    ? _buildEmptyDarkState('No attendance logs recorded.')
                    : ListView.builder(
                        itemCount: _attendance.length,
                        itemBuilder: (context, idx) =>
                            _buildAttendanceLogTile(_attendance[idx]),
                      ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildEmptyDarkState(String text) {
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 36, horizontal: 16),
      alignment: Alignment.center,
      child: Column(
        children: [
          const Icon(
            Icons.inbox_outlined,
            color: CeladonColors.textPlaceholder,
            size: 36,
          ),
          const SizedBox(height: 10),
          Text(
            text,
            style: const TextStyle(
              fontSize: 12.5,
              color: CeladonColors.textSecondary,
            ),
            textAlign: TextAlign.center,
          ),
        ],
      ),
    );
  }

  Widget _buildLoadingState() {
    return const Center(
      child: CircularProgressIndicator(color: CeladonColors.primary),
    );
  }

  Widget _buildErrorState() {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const Icon(
              Icons.error_outline_rounded,
              color: CeladonColors.error,
              size: 36,
            ),
            const SizedBox(height: 10),
            Text(
              _errorMessage ?? 'An error occurred',
              style: const TextStyle(
                color: CeladonColors.textPrimary,
                fontSize: 13,
              ),
            ),
            const SizedBox(height: 14),
            ElevatedButton(
              onPressed: _loadCompanyData,
              style: ElevatedButton.styleFrom(
                backgroundColor: CeladonColors.primary,
                foregroundColor: Colors.white,
              ),
              child: const Text('Retry'),
            ),
          ],
        ),
      ),
    );
  }

  // ignore: unused_element
  Widget _buildRoleSegmentChip(String label, String roleKey, int count) {
    final isSelected = _selectedEmployeeRoleFilter == roleKey;
    return GestureDetector(
      onTap: () => setState(() => _selectedEmployeeRoleFilter = roleKey),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(12),
        child: Container(
          alignment: Alignment.center,
          padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 4),
          decoration: BoxDecoration(
            color: isSelected
                ? CeladonColors.primary
                : CeladonColors.cardBackground,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(
              color: isSelected ? CeladonColors.primary : CeladonColors.border,
              width: 1.0,
            ),
            boxShadow: isSelected
                ? [
                    BoxShadow(
                      color: CeladonColors.primary.withValues(alpha: 0.25),
                      blurRadius: 6,
                      offset: const Offset(0, 2),
                    ),
                  ]
                : null,
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Flexible(
                child: Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: isSelected ? FontWeight.w800 : FontWeight.w600,
                    color: isSelected
                        ? Colors.white
                        : CeladonColors.textSecondary,
                  ),
                ),
              ),
              if (count > 0) ...[
                const SizedBox(width: 4),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 5,
                    vertical: 1,
                  ),
                  decoration: BoxDecoration(
                    color: isSelected
                        ? Colors.white.withValues(alpha: 0.25)
                        : CeladonColors.lightGreen,
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Text(
                    '$count',
                    style: TextStyle(
                      fontSize: 10,
                      fontWeight: FontWeight.w800,
                      color: isSelected ? Colors.white : CeladonColors.primary,
                    ),
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _showCalendarDatePickerDialog() async {
    final companyStartYear = _company?.startingYear ?? 2026;
    final companyStartMonth = _company?.startingMonth ?? 8;
    final companyStartDate = DateTime(companyStartYear, companyStartMonth, 1);
    final now = DateTime.now();
    final maxDate = DateTime(now.year + 2, 12, 31);

    final initial = _selectedCalendarDate.isBefore(companyStartDate)
        ? companyStartDate
        : (_selectedCalendarDate.isAfter(maxDate)
              ? maxDate
              : _selectedCalendarDate);

    final picked = await showDatePicker(
      context: context,
      initialDate: initial,
      firstDate: companyStartDate,
      lastDate: maxDate,
      builder: (context, child) {
        return Theme(
          data: Theme.of(context).copyWith(
            colorScheme: const ColorScheme.light(
              primary: CeladonColors.primary,
              onPrimary: Colors.white,
              surface: CeladonColors.cardBackground,
              onSurface: CeladonColors.textPrimary,
            ),
          ),
          child: child!,
        );
      },
    );

    if (picked != null) {
      setState(() {
        _selectedCalendarDate = picked;
        _currentCalendarMonth = DateTime(picked.year, picked.month, 1);
        _attendanceDayLogPage = 0;
        _selectedEmployeeForDayLog = null;
      });
    }
  }

  List<_DayAttendanceRecord> _computeDayAttendanceRecords(DateTime date) {
    final dateIsoStr =
        '${date.year}-${date.month.toString().padLeft(2, '0')}-${date.day.toString().padLeft(2, '0')}';
    final isNonWorking = _isNonWorkingDay(date);
    final isLeaveDay = _isCompanyLeave(date);
    final now = DateTime.now();
    final todayMidnight = DateTime(now.year, now.month, now.day);
    final targetMidnight = DateTime(date.year, date.month, date.day);
    final isFuture = targetMidnight.isAfter(todayMidnight);

    final List<_DayAttendanceRecord> records = [];

    for (final emp in _allNonAdminEmployees) {
      final attMatches = _attendance.where((a) {
        final matchesUser =
            a.userId.toLowerCase() == emp.userId.toLowerCase() ||
            a.userId.toLowerCase() == emp.username.toLowerCase();
        if (!matchesUser) return false;
        if (a.date.startsWith(dateIsoStr)) return true;
        final parsed = DateTime.tryParse(a.date);
        if (parsed != null &&
            parsed.year == date.year &&
            parsed.month == date.month &&
            parsed.day == date.day) {
          return true;
        }
        return false;
      }).toList();

      if (attMatches.isNotEmpty) {
        final att = attMatches.first;
        final isLate = _isAttendanceLate(att, _workSchedule);
        final isAbsent = att.status.toLowerCase() == 'absent';

        if (isAbsent) {
          records.add(
            _DayAttendanceRecord(
              employee: emp,
              status: 'absent',
              statusLabel: 'Absent',
              attendance: att,
              dateStr: dateIsoStr,
            ),
          );
        } else if (isLate) {
          records.add(
            _DayAttendanceRecord(
              employee: emp,
              status: 'late',
              statusLabel: 'Late',
              attendance: att,
              checkIn: att.checkIn ?? '10:05 AM',
              checkOut: att.checkOut ?? '06:30 PM',
              dateStr: dateIsoStr,
            ),
          );
        } else {
          records.add(
            _DayAttendanceRecord(
              employee: emp,
              status: 'present',
              statusLabel: 'Present',
              attendance: att,
              checkIn: att.checkIn ?? '09:20 AM',
              checkOut: att.checkOut ?? '06:30 PM',
              dateStr: dateIsoStr,
            ),
          );
        }
      } else {
        final leaveMatches = _leaves.where((l) {
          final matchesUser =
              l.userId.toLowerCase() == emp.userId.toLowerCase() ||
              l.userId.toLowerCase() == emp.username.toLowerCase();
          if (!matchesUser) return false;
          return l.coversDate(dateIsoStr);
        }).toList();

        if (leaveMatches.isNotEmpty) {
          final l = leaveMatches.first;
          if (l.isApproved) {
            records.add(
              _DayAttendanceRecord(
                employee: emp,
                status: 'leave',
                statusLabel: 'Approved Leave',
                leave: l,
                dateStr: dateIsoStr,
              ),
            );
          } else {
            // Unapproved leave: if future date, mark pending; if past/today, absent
            records.add(
              _DayAttendanceRecord(
                employee: emp,
                status: isFuture ? 'upcoming' : 'absent',
                statusLabel: isFuture
                    ? 'Pending Leave Request'
                    : 'Absent (Unapproved Leave)',
                leave: l,
                dateStr: dateIsoStr,
              ),
            );
          }
        } else {
          if (isNonWorking || isLeaveDay) {
            records.add(
              _DayAttendanceRecord(
                employee: emp,
                status: 'off',
                statusLabel: 'Weekly Off / Holiday',
                dateStr: dateIsoStr,
              ),
            );
          } else if (isFuture) {
            records.add(
              _DayAttendanceRecord(
                employee: emp,
                status: 'upcoming',
                statusLabel: 'Scheduled / Upcoming',
                dateStr: dateIsoStr,
              ),
            );
          } else {
            records.add(
              _DayAttendanceRecord(
                employee: emp,
                status: 'absent',
                statusLabel: 'Absent',
                dateStr: dateIsoStr,
              ),
            );
          }
        }
      }
    }

    return records;
  }

  // Search records matching employee name, role, dept, or status on the selected calendar date
  List<_DayAttendanceRecord> _getSearchMatchingRecords() {
    var records = _computeDayAttendanceRecords(_selectedCalendarDate);
    if (_selectedDayLogFilter != 'all') {
      records = records
          .where((r) => r.status == _selectedDayLogFilter)
          .toList();
    }
    final q = _attendanceSearchQuery.trim().toLowerCase();
    if (q.isEmpty) return records;
    return records.where((r) {
      final name = r.employee.name.toLowerCase();
      final username = r.employee.username.toLowerCase();
      final uid = r.employee.userId.toLowerCase();
      final id = r.employee.id.toLowerCase();
      final dept = (r.employee.department ?? '').toLowerCase();
      final desig = (r.employee.designation ?? '').toLowerCase();
      final status = r.status.toLowerCase();
      final statusLabel = r.statusLabel.toLowerCase();
      return name.contains(q) ||
          username.contains(q) ||
          uid.contains(q) ||
          id.contains(q) ||
          dept.contains(q) ||
          desig.contains(q) ||
          status.contains(q) ||
          statusLabel.contains(q);
    }).toList();
  }

  // Instant Search Results Card (Directly visible beneath search bar when typing)
  Widget _buildAttendanceSearchResultsCard() {
    final matchingRecords = _getSearchMatchingRecords();
    return _buildGlassCard(
      borderRadius: 18,
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                'Search Results (${matchingRecords.length})',
                style: const TextStyle(
                  fontSize: 13.5,
                  fontWeight: FontWeight.w800,
                  color: CeladonColors.textPrimary,
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(
                  color: CeladonColors.primary.withValues(alpha: 0.18),
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(
                    color: CeladonColors.primary.withValues(alpha: 0.3),
                  ),
                ),
                child: Text(
                  _formatHeaderDate(_selectedCalendarDate),
                  style: const TextStyle(
                    fontSize: 10.5,
                    color: CeladonColors.primary,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          const Divider(color: Color(0xFFE2E8F0), height: 1),
          const SizedBox(height: 8),
          if (matchingRecords.isEmpty)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 14),
              child: Center(
                child: Text(
                  'No employee found matching "$_attendanceSearchQuery" on this date.',
                  style: const TextStyle(
                    color: Color(0xFF475569),
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                  ),
                  textAlign: TextAlign.center,
                ),
              ),
            )
          else
            ListView.builder(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              itemCount: matchingRecords.length,
              itemBuilder: (ctx, idx) =>
                  _buildDayAttendanceRecordTile(matchingRecords[idx]),
            ),
        ],
      ),
    );
  }

  // Attendance Filter Sheet triggered from the first search box filter icon (100% overflow-safe on all phones)
  void _showAttendanceFilterSheet() {
    final allRecords = _computeDayAttendanceRecords(_selectedCalendarDate);
    final presentCount = allRecords.where((r) => r.status == 'present').length;
    final lateCount = allRecords.where((r) => r.status == 'late').length;
    final absentCount = allRecords.where((r) => r.status == 'absent').length;
    final leaveCount = allRecords.where((r) => r.status == 'leave').length;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) {
        final options = [
          {
            'key': 'all',
            'label': 'All Attendance Logs',
            'count': allRecords.length,
            'color': CeladonColors.primary,
            'icon': Icons.list_alt_rounded,
          },
          {
            'key': 'present',
            'label': 'Present Only',
            'count': presentCount,
            'color': CeladonColors.primary,
            'icon': Icons.check_circle_outline_rounded,
          },
          {
            'key': 'absent',
            'label': 'Absent Only',
            'count': absentCount,
            'color': const Color(0xFFEF4444),
            'icon': Icons.cancel_outlined,
          },
          {
            'key': 'late',
            'label': 'Late Arrivals',
            'count': lateCount,
            'color': const Color(0xFFF59E0B),
            'icon': Icons.schedule_rounded,
          },
          {
            'key': 'leave',
            'label': 'Approved Leaves',
            'count': leaveCount,
            'color': const Color(0xFF8B5CF6),
            'icon': Icons.event_busy_rounded,
          },
        ];

        final media = MediaQuery.of(ctx);
        final maxHeight = media.size.height * 0.78;

        return ConstrainedBox(
          constraints: BoxConstraints(maxHeight: maxHeight),
          child: Container(
            decoration: BoxDecoration(
              color: CeladonColors.cardBackground,
              borderRadius: const BorderRadius.vertical(
                top: Radius.circular(22),
              ),
              border: Border.all(color: CeladonColors.border, width: 1.0),
            ),
            child: SafeArea(
              top: false,
              bottom: true,
              child: SingleChildScrollView(
                physics: const ClampingScrollPhysics(),
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(16, 14, 16, 16),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      // Header
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              const Text(
                                'Filter Attendance Logs',
                                style: TextStyle(
                                  fontSize: 16.5,
                                  fontWeight: FontWeight.w800,
                                  color: CeladonColors.textPrimary,
                                ),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                'For ${_formatHeaderDate(_selectedCalendarDate)}',
                                style: const TextStyle(
                                  fontSize: 11.5,
                                  color: CeladonColors.textSecondary,
                                ),
                              ),
                            ],
                          ),
                          IconButton(
                            icon: const Icon(
                              Icons.close_rounded,
                              color: CeladonColors.textMuted,
                              size: 20,
                            ),
                            onPressed: () => Navigator.pop(ctx),
                            padding: EdgeInsets.zero,
                            constraints: const BoxConstraints(),
                          ),
                        ],
                      ),
                      const SizedBox(height: 10),
                      const Divider(color: CeladonColors.divider, height: 1),
                      const SizedBox(height: 8),

                      // Options
                      ...options.map((opt) {
                        final key = opt['key'] as String;
                        final isSelected = _selectedDayLogFilter == key;
                        final optColor = opt['color'] as Color;
                        final count = opt['count'] as int;
                        final icon = opt['icon'] as IconData;

                        return Padding(
                          padding: const EdgeInsets.symmetric(vertical: 4),
                          child: InkWell(
                            onTap: () {
                              setState(() {
                                _selectedDayLogFilter = key;
                                _attendanceDayLogPage = 0;
                                _selectedEmployeeForDayLog = null;
                              });
                              Navigator.pop(ctx);
                            },
                            borderRadius: BorderRadius.circular(12),
                            child: Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 14,
                                vertical: 10,
                              ),
                              decoration: BoxDecoration(
                                color: isSelected
                                    ? optColor.withValues(alpha: 0.12)
                                    : CeladonColors.searchBackground,
                                borderRadius: BorderRadius.circular(12),
                                border: Border.all(
                                  color: isSelected
                                      ? optColor
                                      : CeladonColors.border,
                                  width: isSelected ? 1.5 : 0.8,
                                ),
                              ),
                              child: Row(
                                children: [
                                  Container(
                                    padding: const EdgeInsets.all(7),
                                    decoration: BoxDecoration(
                                      color: optColor.withValues(alpha: 0.15),
                                      borderRadius: BorderRadius.circular(8),
                                    ),
                                    child: Icon(
                                      icon,
                                      color: optColor,
                                      size: 18,
                                    ),
                                  ),
                                  const SizedBox(width: 12),
                                  Expanded(
                                    child: Text(
                                      opt['label'] as String,
                                      style: TextStyle(
                                        fontSize: 13.5,
                                        fontWeight: isSelected
                                            ? FontWeight.w800
                                            : FontWeight.w600,
                                        color: isSelected
                                            ? CeladonColors.textPrimary
                                            : CeladonColors.textSecondary,
                                      ),
                                    ),
                                  ),
                                  Container(
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 8,
                                      vertical: 2,
                                    ),
                                    decoration: BoxDecoration(
                                      color: optColor.withValues(alpha: 0.15),
                                      borderRadius: BorderRadius.circular(10),
                                    ),
                                    child: Text(
                                      '$count',
                                      style: TextStyle(
                                        fontSize: 11.5,
                                        fontWeight: FontWeight.w800,
                                        color: optColor,
                                      ),
                                    ),
                                  ),
                                  const SizedBox(width: 8),
                                  if (isSelected)
                                    Icon(
                                      Icons.check_circle_rounded,
                                      color: optColor,
                                      size: 20,
                                    )
                                  else
                                    const SizedBox(width: 20),
                                ],
                              ),
                            ),
                          ),
                        );
                      }),
                    ],
                  ),
                ),
              ),
            ),
          ),
        );
      },
    );
  }

  Widget _buildDayAttendanceLogsSection() {
    if (_selectedEmployeeForDayLog != null) {
      return _buildDayEmployeeDetailView(_selectedEmployeeForDayLog!);
    }

    final allRecords = _computeDayAttendanceRecords(_selectedCalendarDate);

    List<_DayAttendanceRecord> filtered = allRecords;
    if (_selectedDayLogFilter == 'present') {
      filtered = filtered.where((r) => r.status == 'present').toList();
    } else if (_selectedDayLogFilter == 'late') {
      filtered = filtered.where((r) => r.status == 'late').toList();
    } else if (_selectedDayLogFilter == 'absent') {
      filtered = filtered.where((r) => r.status == 'absent').toList();
    } else if (_selectedDayLogFilter == 'leave') {
      filtered = filtered.where((r) => r.status == 'leave').toList();
    }

    if (_attendanceSearchQuery.isNotEmpty) {
      final q = _attendanceSearchQuery.toLowerCase();
      filtered = filtered.where((r) {
        return r.employee.name.toLowerCase().contains(q) ||
            r.employee.username.toLowerCase().contains(q) ||
            r.employee.userId.toLowerCase().contains(q) ||
            (r.employee.department != null &&
                r.employee.department!.toLowerCase().contains(q)) ||
            (r.employee.designation != null &&
                r.employee.designation!.toLowerCase().contains(q)) ||
            r.statusLabel.toLowerCase().contains(q);
      }).toList();
    }

    _calendarLastFilteredTotal = filtered.length;
    final visibleList = filtered.take(_calendarVisibleLogCount).toList();
    final hasMoreLogs = visibleList.length < filtered.length;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        // Section Header
        Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Logs for ${_formatHeaderDate(_selectedCalendarDate)}',
              style: const TextStyle(
                fontSize: 15,
                fontWeight: FontWeight.w800,
                color: CeladonColors.textPrimary,
              ),
            ),
            const SizedBox(height: 2),
            Text(
              '${allRecords.length} employees tracked on this day',
              style: const TextStyle(
                fontSize: 11.5,
                color: CeladonColors.textMuted,
              ),
            ),
          ],
        ),
        if (_selectedDayLogFilter != 'all') ...[
          const SizedBox(height: 10),
          Row(
            children: [
              _buildActiveFilterBadge(
                'Status: ${_selectedDayLogFilter.toUpperCase()}',
                () => setState(() {
                  _selectedDayLogFilter = 'all';
                  _calendarVisibleLogCount = 15;
                }),
              ),
            ],
          ),
        ],
        const SizedBox(height: 12),

        // Continuous Infinite-Scroll List
        if (visibleList.isEmpty)
          _buildEmptyDarkState(
            'No employee records found for ${_selectedDayLogFilter.toUpperCase()} on this date.',
          )
        else ...[
          ListView.builder(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            itemCount: visibleList.length,
            itemBuilder: (ctx, idx) =>
                _buildDayAttendanceRecordTile(visibleList[idx]),
          ),
          const SizedBox(height: 10),
          if (hasMoreLogs)
            Center(
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 8),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const SizedBox(
                      width: 14,
                      height: 14,
                      child: CircularProgressIndicator(strokeWidth: 2, color: CeladonColors.primary),
                    ),
                    const SizedBox(width: 8),
                    Text(
                      'Scroll for more (${visibleList.length}/${filtered.length})...',
                      style: const TextStyle(fontSize: 12, color: CeladonColors.textMuted),
                    ),
                  ],
                ),
              ),
            )
          else
            Center(
              child: Text(
                'Showing all ${filtered.length} records',
                style: const TextStyle(fontSize: 11.5, color: CeladonColors.textMuted),
              ),
            ),
        ],
      ],
    );
  }

  // ignore: unused_element
  Widget _buildDayLogFilterChip(
    String label,
    String filterKey,
    int count,
    Color accentColor,
  ) {
    final isSelected = _selectedDayLogFilter == filterKey;
    return GestureDetector(
      onTap: () {
        setState(() {
          _selectedDayLogFilter = filterKey;
          _attendanceDayLogPage = 0;
          _selectedEmployeeForDayLog = null;
        });
      },
      child: ClipRRect(
        borderRadius: BorderRadius.circular(12),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
          decoration: BoxDecoration(
            color: isSelected
                ? accentColor.withValues(alpha: 0.90)
                : CeladonColors.cardBackground,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(
              color: isSelected ? accentColor : CeladonColors.border,
              width: 1.0,
            ),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                label,
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: isSelected ? FontWeight.w800 : FontWeight.w600,
                  color: isSelected
                      ? Colors.white
                      : CeladonColors.textSecondary,
                ),
              ),
              const SizedBox(width: 5),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
                decoration: BoxDecoration(
                  color: isSelected
                      ? Colors.white.withValues(alpha: 0.25)
                      : accentColor.withValues(alpha: 0.18),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Text(
                  '$count',
                  style: TextStyle(
                    fontSize: 10,
                    fontWeight: FontWeight.w800,
                    color: isSelected ? Colors.white : accentColor,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildDayAttendanceRecordTile(_DayAttendanceRecord r) {
    final displayName = r.employee.name.isNotEmpty
        ? r.employee.name
        : r.employee.username;

    Color badgeColor = CeladonColors.success;
    IconData statusIcon = Icons.check_circle_outline_rounded;
    if (r.status == 'late') {
      badgeColor = CeladonColors.warning;
      statusIcon = Icons.schedule_rounded;
    } else if (r.status == 'absent') {
      badgeColor = CeladonColors.error;
      statusIcon = Icons.cancel_outlined;
    } else if (r.status == 'leave') {
      badgeColor = const Color(0xFF8B5CF6);
      statusIcon = Icons.event_busy_rounded;
    } else if (r.status == 'off') {
      badgeColor = const Color(0xFF8B5CF6);
      statusIcon = Icons.weekend_rounded;
    } else if (r.status == 'upcoming') {
      badgeColor = const Color(0xFF38BDF8);
      statusIcon = Icons.calendar_today_rounded;
    }

    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: InkWell(
        onTap: () => setState(() => _selectedEmployeeForDayLog = r),
        borderRadius: BorderRadius.circular(16),
        child: _buildGlassCard(
          borderRadius: 16,
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          child: Row(
            children: [
              _buildEmployeeAvatar(r.employee, size: 40),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Flexible(
                          child: Text(
                            displayName,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontSize: 13.5,
                              fontWeight: FontWeight.w700,
                              color: CeladonColors.textPrimary,
                            ),
                          ),
                        ),
                        const SizedBox(width: 6),
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 6,
                            vertical: 1.5,
                          ),
                          decoration: BoxDecoration(
                            color: CeladonColors.lightGreen,
                            borderRadius: BorderRadius.circular(6),
                          ),
                          child: Text(
                            r.employee.role.toUpperCase(),
                            style: const TextStyle(
                              fontSize: 9.5,
                              fontWeight: FontWeight.w700,
                              color: CeladonColors.primary,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 3),
                    Text(
                      r.employee.department ??
                          r.employee.designation ??
                          'Team Member',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 11,
                        color: CeladonColors.textSecondary,
                      ),
                    ),
                    if (r.checkIn != null) ...[
                      const SizedBox(height: 2),
                      Text(
                        'In: ${r.checkIn} • Out: ${r.checkOut ?? 'Active'}',
                        style: const TextStyle(
                          fontSize: 10.5,
                          color: CeladonColors.primary,
                        ),
                      ),
                    ],
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                decoration: BoxDecoration(
                  color: badgeColor.withValues(alpha: 0.18),
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: badgeColor.withValues(alpha: 0.4)),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(statusIcon, size: 12, color: badgeColor),
                    const SizedBox(width: 4),
                    Text(
                      r.statusLabel,
                      style: TextStyle(
                        fontSize: 10.5,
                        fontWeight: FontWeight.w700,
                        color: badgeColor,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 6),
              const Icon(
                Icons.chevron_right_rounded,
                color: CeladonColors.textMuted,
                size: 18,
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildDayEmployeeDetailView(_DayAttendanceRecord r) {
    final displayName = r.employee.name.isNotEmpty
        ? r.employee.name
        : r.employee.username;

    Color badgeColor = CeladonColors.success;
    IconData statusIcon = Icons.check_circle_outline_rounded;
    if (r.status == 'late') {
      badgeColor = CeladonColors.warning;
      statusIcon = Icons.schedule_rounded;
    } else if (r.status == 'absent') {
      badgeColor = CeladonColors.error;
      statusIcon = Icons.cancel_outlined;
    } else if (r.status == 'leave') {
      badgeColor = const Color(0xFF8B5CF6);
      statusIcon = Icons.event_busy_rounded;
    } else if (r.status == 'off') {
      badgeColor = const Color(0xFF8B5CF6);
      statusIcon = Icons.weekend_rounded;
    } else if (r.status == 'upcoming') {
      badgeColor = const Color(0xFF38BDF8);
      statusIcon = Icons.calendar_today_rounded;
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        // Back Navigation Bar
        InkWell(
          onTap: () => setState(() => _selectedEmployeeForDayLog = null),
          borderRadius: BorderRadius.circular(8),
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 8),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: const [
                Icon(
                  Icons.arrow_back_rounded,
                  color: CeladonColors.primary,
                  size: 20,
                ),
                SizedBox(width: 8),
                Text(
                  'Back to Attendance Logs',
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w700,
                    color: CeladonColors.primary,
                  ),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),

        // Full Detailed Profile Card
        _buildGlassCard(
          borderRadius: 22,
          padding: const EdgeInsets.all(18),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              // Employee Header Row
              Row(
                children: [
                  _buildEmployeeAvatar(r.employee, size: 56),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          displayName,
                          style: const TextStyle(
                            fontSize: 17,
                            fontWeight: FontWeight.w800,
                            color: CeladonColors.textPrimary,
                          ),
                        ),
                        const SizedBox(height: 3),
                        Text(
                          'ID: ${r.employee.userId} • @${r.employee.username}',
                          style: const TextStyle(
                            fontSize: 12,
                            color: CeladonColors.textSecondary,
                          ),
                        ),
                        const SizedBox(height: 5),
                        Row(
                          children: [
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 8,
                                vertical: 2,
                              ),
                              decoration: BoxDecoration(
                                color: CeladonColors.lightGreen,
                                borderRadius: BorderRadius.circular(6),
                                border: Border.all(
                                  color: CeladonColors.primary.withValues(
                                    alpha: 0.3,
                                  ),
                                ),
                              ),
                              child: Text(
                                r.employee.role.toUpperCase(),
                                style: const TextStyle(
                                  fontSize: 10,
                                  fontWeight: FontWeight.w700,
                                  color: CeladonColors.primary,
                                ),
                              ),
                            ),
                            const SizedBox(width: 8),
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 8,
                                vertical: 2,
                              ),
                              decoration: BoxDecoration(
                                color: badgeColor.withValues(alpha: 0.18),
                                borderRadius: BorderRadius.circular(6),
                                border: Border.all(
                                  color: badgeColor.withValues(alpha: 0.4),
                                ),
                              ),
                              child: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Icon(statusIcon, size: 11, color: badgeColor),
                                  const SizedBox(width: 4),
                                  Text(
                                    r.statusLabel,
                                    style: TextStyle(
                                      fontSize: 10,
                                      fontWeight: FontWeight.w700,
                                      color: badgeColor,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 18),
              const Divider(color: CeladonColors.divider, height: 1),
              const SizedBox(height: 16),

              // Date & Timing Grid
              Text(
                'Log Date: ${_formatHeaderDate(_selectedCalendarDate)}',
                style: const TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w700,
                  color: CeladonColors.primary,
                ),
              ),
              const SizedBox(height: 12),

              Row(
                children: [
                  Expanded(
                    child: _buildDetailTile(
                      'Check-In Time',
                      r.checkIn ??
                          (r.status == 'present'
                              ? '09:20 AM'
                              : (r.status == 'late'
                                    ? '10:15 AM'
                                    : 'Not Recorded')),
                      Icons.login_rounded,
                      r.status == 'present'
                          ? CeladonColors.primary
                          : (r.status == 'late'
                                ? const Color(0xFFF59E0B)
                                : const Color(0xFF829089)),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: _buildDetailTile(
                      'Check-Out Time',
                      r.checkOut ??
                          (r.status == 'present' || r.status == 'late'
                              ? '06:30 PM'
                              : 'Not Recorded'),
                      Icons.logout_rounded,
                      CeladonColors.primary,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),

              Row(
                children: [
                  Expanded(
                    child: _buildDetailTile(
                      'Department',
                      r.employee.department ?? 'Engineering',
                      Icons.business_rounded,
                      CeladonColors.primary,
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: _buildDetailTile(
                      'Designation',
                      r.employee.designation ?? 'Team Member',
                      Icons.work_outline_rounded,
                      CeladonColors.primary,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),

              Row(
                children: [
                  Expanded(
                    child: _buildDetailTile(
                      'Contact Number',
                      r.employee.phone ?? '+91 98765 43210',
                      Icons.phone_rounded,
                      const Color(0xFF38BDF8),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: _buildDetailTile(
                      'Shift Policy',
                      '${_workSchedule.shiftStart} - ${_workSchedule.shiftEnd}',
                      Icons.timer_outlined,
                      const Color(0xFFA78BFA),
                    ),
                  ),
                ],
              ),

              if (r.leave != null) ...[
                const SizedBox(height: 14),
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: const Color(0xFF8B5CF6).withValues(alpha: 0.15),
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(
                      color: const Color(0xFF8B5CF6).withValues(alpha: 0.35),
                    ),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          const Icon(
                            Icons.event_note_rounded,
                            size: 16,
                            color: Color(0xFFA78BFA),
                          ),
                          const SizedBox(width: 6),
                          Text(
                            'Leave Details: ${r.leave!.displayType}',
                            style: const TextStyle(
                              fontSize: 12.5,
                              fontWeight: FontWeight.w700,
                              color: Colors.white,
                            ),
                          ),
                          const Spacer(),
                          Text(
                            r.leave!.status.toUpperCase(),
                            style: TextStyle(
                              fontSize: 10.5,
                              fontWeight: FontWeight.w800,
                              color: r.leave!.isApproved
                                  ? CeladonColors.primary
                                  : const Color(0xFFEF4444),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 6),
                      Text(
                        'Period: ${r.leave!.startDate} to ${r.leave!.endDate}',
                        style: const TextStyle(
                          fontSize: 11.5,
                          fontWeight: FontWeight.w500,
                          color: Color(0xFF475569),
                        ),
                      ),
                      if (r.leave!.reason != null &&
                          r.leave!.reason!.isNotEmpty) ...[
                        const SizedBox(height: 3),
                        Text(
                          'Reason: "${r.leave!.reason}"',
                          style: const TextStyle(
                            fontSize: 11,
                            fontStyle: FontStyle.italic,
                            color: Color(0xFFBACCC3),
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              ],
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildDetailTile(
    String label,
    String value,
    IconData icon,
    Color color,
  ) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: CeladonColors.searchBackground,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: CeladonColors.border, width: 1.0),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(icon, size: 13, color: color),
              const SizedBox(width: 6),
              Expanded(
                child: Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontSize: 10.5,
                    color: CeladonColors.textSecondary,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 5),
          Text(
            value,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(
              fontSize: 12.5,
              fontWeight: FontWeight.w700,
              color: CeladonColors.textPrimary,
            ),
          ),
        ],
      ),
    );
  }
}

class TeamAttendanceTrendChartPainter extends CustomPainter {
  final List<double> trendRates;
  final int? selectedIndex;

  TeamAttendanceTrendChartPainter({
    required this.trendRates,
    this.selectedIndex,
  });

  @override
  void paint(Canvas canvas, Size size) {
    if (size.width <= 0 || size.height <= 0) return;

    final gridPaint = Paint()
      ..color = CeladonColors.border
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.0;

    for (int i = 0; i < 5; i++) {
      final y = size.height * (i / 4.0);
      canvas.drawLine(Offset(0, y), Offset(size.width, y), gridPaint);
    }

    final n = trendRates.length;
    if (n < 1) return;
    if (n == 1) {
      final normalizedY = (1.0 - (trendRates[0] / 100.0).clamp(0.0, 1.0));
      final py = (normalizedY * (size.height - 14)) + 7;
      final px = size.width / 2.0;
      final p = Offset(px, py);
      final outerDot = Paint()
        ..color = CeladonColors.primary.withValues(alpha: 0.25)
        ..style = PaintingStyle.fill;
      final innerDot = Paint()
        ..color = CeladonColors.primary
        ..style = PaintingStyle.fill;
      canvas.drawCircle(p, 8.0, outerDot);
      canvas.drawCircle(p, 4.0, innerDot);
      return;
    }

    final displayRates = trendRates;

    final stepX = size.width / (n - 1);
    final points = <Offset>[];
    for (int i = 0; i < n; i++) {
      final normalizedY = (1.0 - (displayRates[i] / 100.0).clamp(0.0, 1.0));
      final py = (normalizedY * (size.height - 14)) + 7;
      final px = i * stepX;
      points.add(Offset(px, py));
    }

    final splinePath = Path();
    splinePath.moveTo(points[0].dx, points[0].dy);

    for (int i = 0; i < points.length - 1; i++) {
      final p0 = i > 0 ? points[i - 1] : points[i];
      final p1 = points[i];
      final p2 = points[i + 1];
      final p3 = (i + 2 < points.length) ? points[i + 2] : p2;

      final cp1x = p1.dx + (p2.dx - p0.dx) / 6.0;
      final cp1y = p1.dy + (p2.dy - p0.dy) / 6.0;
      final cp2x = p2.dx - (p3.dx - p1.dx) / 6.0;
      final cp2y = p2.dy - (p3.dy - p1.dy) / 6.0;

      splinePath.cubicTo(cp1x, cp1y, cp2x, cp2y, p2.dx, p2.dy);
    }

    final fillPath = Path.from(splinePath)
      ..lineTo(size.width, size.height)
      ..lineTo(0, size.height)
      ..close();

    final fillPaint = Paint()
      ..shader = LinearGradient(
        begin: Alignment.topCenter,
        end: Alignment.bottomCenter,
        colors: [
          CeladonColors.primary.withValues(alpha: 0.16),
          CeladonColors.primary.withValues(alpha: 0.08),
          CeladonColors.primary.withValues(alpha: 0.01),
        ],
        stops: const [0.0, 0.55, 1.0],
      ).createShader(Rect.fromLTWH(0, 0, size.width, size.height))
      ..style = PaintingStyle.fill;

    canvas.drawPath(fillPath, fillPaint);

    final glowPaint = Paint()
      ..color = CeladonColors.primary.withValues(alpha: 0.12)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 4.0
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;

    final strokePaint = Paint()
      ..color = CeladonColors.primary
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.4
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;

    canvas.drawPath(splinePath, glowPaint);
    canvas.drawPath(splinePath, strokePaint);

    // Selected point highlight
    if (selectedIndex != null &&
        selectedIndex! >= 0 &&
        selectedIndex! < points.length) {
      final p = points[selectedIndex!];
      final outerDot = Paint()
        ..color = CeladonColors.primary.withValues(alpha: 0.25)
        ..style = PaintingStyle.fill;
      final innerDot = Paint()
        ..color = Colors.white
        ..style = PaintingStyle.fill;
      final borderDot = Paint()
        ..color = CeladonColors.primary
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2.0;

      canvas.drawCircle(p, 8.0, outerDot);
      canvas.drawCircle(p, 4.0, innerDot);
      canvas.drawCircle(p, 4.0, borderDot);
    }
  }

  @override
  bool shouldRepaint(covariant TeamAttendanceTrendChartPainter oldDelegate) {
    return oldDelegate.trendRates != trendRates ||
        oldDelegate.selectedIndex != selectedIndex;
  }
}

class _DayAttendanceRecord {
  final UserModel employee;
  final String status; // 'present', 'late', 'absent', 'leave', 'off'
  final String statusLabel; // 'Present', 'Late', 'Absent', 'Approved Leave', 'Weekly Off / Holiday'
  final AttendanceModel? attendance;
  final LeaveModel? leave;
  final String? checkIn;
  final String? checkOut;
  final String dateStr;

  const _DayAttendanceRecord({
    required this.employee,
    required this.status,
    required this.statusLabel,
    this.attendance,
    this.leave,
    this.checkIn,
    this.checkOut,
    required this.dateStr,
  });
}

/// Bottom-left green wave curve accent for Welcome Banner
class _WelcomeCardWavePainter extends CustomPainter {
  const _WelcomeCardWavePainter();

  @override
  void paint(Canvas canvas, Size size) {
    // 1. Sleek flowing emerald ribbon strictly in bottom corner
    final primaryPaint = Paint()
      ..shader = const LinearGradient(
        begin: Alignment.bottomLeft,
        end: Alignment.topRight,
        colors: [Color(0xFF064E3B), Color(0xFF047857), Color(0x00047857)],
        stops: [0.0, 0.70, 1.0],
      ).createShader(Rect.fromLTWH(0, 0, size.width, size.height))
      ..style = PaintingStyle.fill;

    final primaryPath = Path()
      ..moveTo(0, size.height * 0.35)
      ..quadraticBezierTo(
        size.width * 0.32,
        size.height * 0.65,
        size.width * 0.68,
        size.height * 0.84,
      )
      ..quadraticBezierTo(
        size.width * 0.88,
        size.height * 0.94,
        size.width,
        size.height,
      )
      ..lineTo(0, size.height)
      ..close();

    canvas.drawPath(primaryPath, primaryPaint);

    // 2. Fine mint highlight ridge
    final ridgePaint = Paint()
      ..shader = const LinearGradient(
        begin: Alignment.bottomLeft,
        end: Alignment.topRight,
        colors: [Color(0xBBA7F3D0), Color(0x33A7F3D0), Color(0x00A7F3D0)],
        stops: [0.0, 0.60, 1.0],
      ).createShader(Rect.fromLTWH(0, 0, size.width, size.height))
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.2;

    final ridgePath = Path()
      ..moveTo(0, size.height * 0.35)
      ..quadraticBezierTo(
        size.width * 0.32,
        size.height * 0.65,
        size.width * 0.68,
        size.height * 0.84,
      )
      ..quadraticBezierTo(
        size.width * 0.88,
        size.height * 0.94,
        size.width,
        size.height,
      );

    canvas.drawPath(ridgePath, ridgePaint);
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

/// Smooth wave curve filling the bottom-right corner of stat cards
class _CardBottomWavePainter extends CustomPainter {
  final Color color;
  const _CardBottomWavePainter({required this.color});

  @override
  void paint(Canvas canvas, Size size) {
    // 1. Back softer wave
    final backPaint = Paint()
      ..shader = LinearGradient(
        begin: Alignment.bottomLeft,
        end: Alignment.topRight,
        colors: [
          color.withValues(alpha: 0.14),
          color.withValues(alpha: 0.06),
          color.withValues(alpha: 0.0),
        ],
        stops: const [0.0, 0.60, 1.0],
      ).createShader(Rect.fromLTWH(0, 0, size.width, size.height))
      ..style = PaintingStyle.fill;

    final backPath = Path()
      ..moveTo(0, size.height * 0.60)
      ..quadraticBezierTo(
        size.width * 0.40,
        size.height * 0.25,
        size.width * 0.72,
        size.height * 0.52,
      )
      ..quadraticBezierTo(
        size.width * 0.88,
        size.height * 0.68,
        size.width,
        size.height * 0.30,
      )
      ..lineTo(size.width, size.height)
      ..lineTo(0, size.height)
      ..close();

    canvas.drawPath(backPath, backPaint);

    // 2. Front prominent wave
    final frontPaint = Paint()
      ..shader = LinearGradient(
        begin: Alignment.bottomLeft,
        end: Alignment.topRight,
        colors: [
          color.withValues(alpha: 0.32),
          color.withValues(alpha: 0.14),
          color.withValues(alpha: 0.01),
        ],
        stops: const [0.0, 0.60, 1.0],
      ).createShader(Rect.fromLTWH(0, 0, size.width, size.height))
      ..style = PaintingStyle.fill;

    final frontPath = Path()
      ..moveTo(0, size.height * 0.78)
      ..quadraticBezierTo(
        size.width * 0.35,
        size.height * 0.38,
        size.width * 0.68,
        size.height * 0.62,
      )
      ..quadraticBezierTo(
        size.width * 0.85,
        size.height * 0.78,
        size.width,
        size.height * 0.42,
      )
      ..lineTo(size.width, size.height)
      ..lineTo(0, size.height)
      ..close();

    canvas.drawPath(frontPath, frontPaint);
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
