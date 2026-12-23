import 'dart:async';

import '../../auth/presentation/login_screen.dart';

import 'package:flutter/material.dart';

import '../../../core/navigation/bottom_nav_customizer.dart';
import '../../../core/navigation/role_menu_registry.dart';
import '../../../core/network/connectivity_service.dart';
import '../../../core/storage/local_cache_db.dart';
import '../../../core/storage/session_storage.dart';
import '../../../core/theme/celadon_colors.dart';
import '../../attendance/presentation/attendance_view.dart';
import '../../auth/data/auth_service.dart';
import '../../auth/data/user_model.dart';
import '../../calendar/presentation/calendar_view.dart';
import '../../company/presentation/company_dashboard_view.dart';
import '../../messenger/data/communication_coordinator.dart';
import '../../messenger/presentation/messenger_view.dart';
import '../../policies/data/policy_service.dart';
import '../../profile/presentation/app_drawer.dart';
import '../../profile/presentation/leave_request_view.dart';
import '../../profile/presentation/profile_view.dart';
import '../../profile/presentation/settings_view.dart';
import '../../wfh/presentation/wfh_employee_screen.dart';
import '../../superadmin/presentation/superadmin_dashboard_view.dart';
import '../../superadmin/presentation/superadmin_companies_view.dart';
import '../../superadmin/presentation/superadmin_payments_view.dart';
import '../../superadmin/presentation/superadmin_reports_view.dart';
import '../../superadmin/presentation/superadmin_analytics_view.dart';
import '../../tasks/presentation/tasks_view.dart';
import '../../sales/data/sales_service.dart';
import '../../sales/presentation/employee_sales_view.dart';
import '../../subscription/data/subscription_model.dart';
import '../../subscription/data/subscription_service.dart';
import '../../subscription/presentation/company_subscription_view.dart';
import '../../subscription/presentation/superadmin_subscription_view.dart';
import 'dashboard_navigation.dart';
import 'employee_dashboard_view.dart';
import 'employee_payroll_view.dart';

/// Role-Based Main App Shell with Bottom Navigation
///
/// Unifies the screens from the "8. Premium Celadon" design specification:
/// - Tab 0: Home (Screen 3: Employee Dashboard, Screen 8: Company Dashboard, or Super Admin Dashboard)
/// - Tab 1: Tasks (Screen 6: Tasks Screen with priority filters & badges)
/// - Tab 2: Calendar & Attendance (Screen 5: Calendar & Screen 4: Attendance with quick toggle)
/// - Tab 3: Profile (Screen 7: Sidebar / Profile with SuperAdmin switcher & Logout)
class DashboardScreen extends StatefulWidget {
  final UserModel user;
  final VoidCallback onLogout;

  const DashboardScreen({
    super.key,
    required this.user,
    required this.onLogout,
  });

  @override
  State<DashboardScreen> createState() => _DashboardScreenState();
}

class _DashboardScreenState extends State<DashboardScreen>
    with WidgetsBindingObserver {
  final GlobalKey<ScaffoldState> _scaffoldKey = GlobalKey<ScaffoldState>();
  int _currentTabIndex = 0;
  late UserModel _currentUser;

  // Independent role-based bottom nav shortcut customization (Employee & Super Admin)
  List<String> get _defaultSlotIds =>
      RoleMenuRegistry.getDefaultSlotsForRole(_currentUser);
  late List<String> _bottomNavSlots;
  final List<GlobalKey> _bottomNavSlotKeys = List.generate(
    5,
    (_) => GlobalKey(),
  );
  String? _overridePageId;
  bool _messengerInChat = false;
  final Map<String, Widget> _cachedPages = {};
  final List<String> _visitedPageIds = [];

  final PolicyService _policyService = PolicyService();
  EmployeePolicyStatus? _policyStatus;
  bool _isLoadingPolicy = false;
  bool _isPolicySubmitting = false;
  bool _policyAcknowledged = false;
  SubscriptionStateModel? _subscriptionState;

  String get _roleStorageKey =>
      RoleMenuRegistry.getRoleStorageKey(_currentUser);

  List<NavShortcutItem> get _roleNavCatalog =>
      RoleMenuRegistry.getNavCatalogForRole(_currentUser);

  NavShortcutItem _shortcutForId(String id) {
    final catalog = _roleNavCatalog;
    return catalog.firstWhere((e) => e.id == id, orElse: () => catalog.first);
  }

  String get _activePageId =>
      _overridePageId ??
      _bottomNavSlots[_currentTabIndex.clamp(0, _bottomNavSlots.length - 1)];

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _currentUser = widget.user;
    SalesService().getSettings().then((_) {
      if (mounted) setState(() {});
    });
    if (!_currentUser.isSuperAdmin && !_currentUser.isCompanyAdmin) {
      SubscriptionService().getStatus().then((st) {
        if (mounted) setState(() => _subscriptionState = st);
      }).catchError((_) {});
    }
    if (!_currentUser.isCompanyAdmin) {
      DashboardNavigation.navigateToPage = _navigateToPage;
      DashboardNavigation.onOpenWfh = _openEmployeeWfhScreen;
      if (DashboardNavigation.pendingTargetPage != null) {
        final target = DashboardNavigation.pendingTargetPage!;
        final isWfh = DashboardNavigation.pendingWfhSubTab == 'wfh';
        DashboardNavigation.pendingTargetPage = null;
        DashboardNavigation.pendingWfhSubTab = null;
        DashboardNavigation.pendingWfhRequestId = null;
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (!mounted) return;
          _navigateToPage(target);
          if (isWfh) {
            _openEmployeeWfhScreen(null);
          }
        });
      }
    }
    _bottomNavSlots = List<String>.from(_defaultSlotIds);
    _loadRoleBottomNavSlots().then((_) => _restoreLastVisitedPage());
    ConnectivityService.instance.addReconnectListener(_onConnectivityRestored);
    _initRealtimeCommunication(_currentUser);
    unawaited(_verifySessionInBackground());
    if (!_currentUser.isCompanyAdmin && !_currentUser.isSuperAdmin) {
      _checkPolicyStatus();
    }
  }

  void _onConnectivityRestored() {
    if (!mounted) return;
    unawaited(_verifySessionInBackground());
    if (!_currentUser.isCompanyAdmin && !_currentUser.isSuperAdmin) {
      unawaited(_checkPolicyStatus());
    }
  }

  Future<void> _restoreLastVisitedPage() async {
    if (DashboardNavigation.pendingTargetPage != null) return;
    final scope = SessionStorage.buildScopeKey(_currentUser);
    final savedPage = await SessionStorage.getLastVisitedPage(scope);
    if (!mounted || savedPage == null || savedPage.isEmpty || savedPage == 'home') {
      return;
    }
    _navigateToPage(savedPage);
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    super.didChangeAppLifecycleState(state);
    if (state == AppLifecycleState.resumed &&
        !_currentUser.isCompanyAdmin &&
        !_currentUser.isSuperAdmin) {
      _checkPolicyStatus();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    ConnectivityService.instance.removeReconnectListener(_onConnectivityRestored);
    if (DashboardNavigation.navigateToPage == _navigateToPage) {
      DashboardNavigation.navigateToPage = null;
    }
    if (DashboardNavigation.onOpenWfh == _openEmployeeWfhScreen) {
      DashboardNavigation.onOpenWfh = null;
    }
    // Note: Do NOT disconnect MessengerSocketService here — CommunicationCoordinator
    // owns the app-level socket lifecycle so route transitions/rebuilds never kill calls.
    super.dispose();
  }

  void _openEmployeeWfhScreen(String? _) {
    if (!mounted) return;
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => const WfhEmployeeScreen(),
      ),
    );
  }

  Future<void> _initRealtimeCommunication(UserModel user) async {
    await CommunicationCoordinator.instance.initializeForUser(
      user,
      onSessionInvalidated: _handleLogout,
    );
  }

  Future<void> _verifySessionInBackground() async {
    if (WidgetsBinding.instance.runtimeType.toString().contains('Test')) {
      return;
    }
    final storedToken = await SessionStorage.getToken();
    if (storedToken == null || storedToken.isEmpty) return;
    final result = await SessionStorage.validateTokenWithBackendDetailed();
    if (!mounted) return;
    if (result.unauthorized) {
      await _handleLogout();
    }
  }

  String get _effectiveUserId =>
      _currentUser.userId.isNotEmpty ? _currentUser.userId : _currentUser.id;

  @override
  void didUpdateWidget(covariant DashboardScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.user.id != widget.user.id ||
        oldWidget.user.userId != widget.user.userId ||
        oldWidget.user.role != widget.user.role ||
        oldWidget.user.companyId != widget.user.companyId ||
        oldWidget.user.token != widget.user.token) {
      _currentUser = widget.user;
      _currentTabIndex = 0;
      _overridePageId = null;
      _bottomNavSlots = List<String>.from(_defaultSlotIds);
      _loadRoleBottomNavSlots();
      _initRealtimeCommunication(_currentUser);
      if (!_currentUser.isCompanyAdmin && !_currentUser.isSuperAdmin) {
        _checkPolicyStatus();
      }
    }
  }

  Future<void> _loadRoleBottomNavSlots() async {
    if (_currentUser.isCompanyAdmin) return;
    final validIds = _roleNavCatalog.map((e) => e.id).toSet();
    final loaded = await BottomNavCustomizer.loadSlots(
      roleKey: _roleStorageKey,
      defaults: _defaultSlotIds,
      validIds: validIds,
      serverSlots: _currentUser.navSlots,
    );
    final resolved = (_currentUser.isSuperAdmin && !loaded.contains('companies'))
        ? List<String>.from(_defaultSlotIds)
        : loaded;
    if (mounted) {
      setState(() {
        _bottomNavSlots = resolved;
      });
    }
  }

  Future<void> _checkPolicyStatus() async {
    setState(() => _isLoadingPolicy = true);
    final scope = SessionStorage.buildScopeKey(_currentUser);
    try {
      final status = await _policyService.getEmployeePolicyStatus();
      if (!status.fetchFailed &&
          !status.hasBlockedPolicy &&
          status.pendingPolicies.isEmpty &&
          scope.isNotEmpty) {
        unawaited(
          LocalCacheDb.instance.putJson(scope, 'policy_compliant', {'ok': true}),
        );
      }
      if (status.fetchFailed && !ConnectivityService.instance.online && scope.isNotEmpty) {
        final cached = await LocalCacheDb.instance.getJson(scope, 'policy_compliant');
        if (cached != null && mounted) {
          setState(() {
            _policyStatus = const EmployeePolicyStatus(
              hasBlockedPolicy: false,
              blockedPolicies: [],
              pendingPolicies: [],
              fetchFailed: false,
            );
            _isLoadingPolicy = false;
          });
          return;
        }
      }
      if (mounted) {
        setState(() {
          _policyStatus = status;
          _isLoadingPolicy = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _isLoadingPolicy = false);
    }
  }

  void _persistLastPage(String pageId) {
    final scope = SessionStorage.buildScopeKey(_currentUser);
    unawaited(SessionStorage.saveLastVisitedPage(scope, pageId));
  }

  void _navigateToTab(int index) {
    if (index >= 0 && index < _bottomNavSlots.length) {
      setState(() {
        _currentTabIndex = index;
        _overridePageId = null;
      });
      _persistLastPage(_bottomNavSlots[index]);
      return;
    }
    setState(() {
      _currentTabIndex = index.clamp(0, _bottomNavSlots.length - 1);
      _overridePageId = null;
    });
  }

  void _navigateToPage(String pageId) {
    if (_currentUser.isSuperAdmin && pageId == 'switch_company') {
      _handleSwitchToCompany();
      return;
    }
    if (!_currentUser.isSuperAdmin &&
        _currentUser.canSwitchToSuperAdmin &&
        pageId == 'switch_superadmin') {
      _handleSwitchToSuperAdmin();
      return;
    }
    if (_currentUser.isSuperAdmin &&
        const {'tasks', 'calendar', 'attendance', 'team', 'help'}.contains(pageId)) {
      pageId = 'home';
    }
    if (pageId != 'messenger') {
      _messengerInChat = false;
    }
    _persistLastPage(pageId);
    final slotIdx = _bottomNavSlots.indexOf(pageId);
    if (slotIdx != -1) {
      setState(() {
        _currentTabIndex = slotIdx;
        _overridePageId = null;
      });
      return;
    }
    if (pageId == 'attendance') {
      _openAttendance();
      return;
    }
    setState(() {
      _overridePageId = pageId;
    });
  }

  Future<void> _handleSwitchToCompany() async {
    try {
      final updatedUser = await AuthService().switchToEms();
      if (!mounted) return;
      setState(() {
        _currentUser = updatedUser;
        _currentTabIndex = 0;
        _overridePageId = null;
        _bottomNavSlots = List<String>.from(_defaultSlotIds);
      });
      _loadRoleBottomNavSlots();
      _initRealtimeCommunication(updatedUser);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          backgroundColor: CeladonColors.primary,
          content: Text(
            'Switched to ${updatedUser.companyName ?? 'Company'} Workspace',
          ),
        ),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          backgroundColor: CeladonColors.error,
          content: Text('Failed to switch to Company: $e'),
        ),
      );
    }
  }

  Future<void> _handleSwitchToSuperAdmin() async {
    try {
      final updatedUser = await AuthService().switchToSuperAdmin();
      if (!mounted) return;
      setState(() {
        _currentUser = updatedUser;
        _currentTabIndex = 0;
        _overridePageId = null;
        _bottomNavSlots = List<String>.from(_defaultSlotIds);
      });
      _loadRoleBottomNavSlots();
      _initRealtimeCommunication(updatedUser);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          backgroundColor: CeladonColors.primary,
          content: Text('Switched to Super Admin Console'),
        ),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          backgroundColor: CeladonColors.error,
          content: Text('Failed to switch to Super Admin: $e'),
        ),
      );
    }
  }

  void _openAttendance() {
    final attIdx = _bottomNavSlots.indexOf('attendance');
    if (attIdx != -1) {
      setState(() {
        _currentTabIndex = attIdx;
        _overridePageId = null;
      });
      return;
    }
    setState(() {
      _overridePageId = 'attendance';
    });
  }

  Widget _buildLazyCachedBody(String pageId) {
    if (pageId == 'messenger') {
      return _buildPageById(pageId);
    }
    if (!_cachedPages.containsKey(pageId)) {
      _cachedPages[pageId] = _buildPageById(pageId);
      _visitedPageIds.add(pageId);
    }
    final activeIdx = _visitedPageIds.indexOf(pageId);
    return IndexedStack(
      index: activeIdx < 0 ? 0 : activeIdx,
      children: _visitedPageIds.map((id) => _cachedPages[id]!).toList(),
    );
  }

  Widget _buildPageById(String pageId) {
    switch (pageId) {
      case 'home':
        return _buildHomeView();
      case 'tasks':
        return TasksView(
          key: ValueKey('page_tasks_${_effectiveUserId}_${_currentUser.role}'),
          user: _currentUser,
          onOpenDrawer: _openDrawer,
          onBack: () => _navigateToPage('home'),
        );
      case 'calendar':
        return CalendarView(
          key: ValueKey(
            'page_calendar_${_effectiveUserId}_${_currentUser.role}',
          ),
          user: _currentUser,
          onOpenDrawer: _openDrawer,
          onBack: () => _navigateToPage('home'),
        );
      case 'profile':
        return ProfileView(
          key: ValueKey(
            'page_profile_${_effectiveUserId}_${_currentUser.role}',
          ),
          user: _currentUser,
          onLogout: _handleLogout,
          onNavigateToTab: _navigateToTab,
          onOpenAttendance: _openAttendance,
          onUserUpdated: (updatedUser) {
            setState(() => _currentUser = updatedUser);
            _loadRoleBottomNavSlots();
          },
        );
      case 'messenger':
        return MessengerView(
          key: ValueKey('messenger_${_effectiveUserId}_${_currentUser.role}'),
          user: _currentUser,
          embedded: true,
          onOpenDrawer: _openDrawer,
          onBack: () => _navigateToPage('home'),
          onChatStateChanged: (inChat) {
            if (_messengerInChat != inChat && mounted) {
              setState(() => _messengerInChat = inChat);
            }
          },
        );
      case 'attendance':
        return AttendanceView(
          key: ValueKey(
            'page_attendance_${_effectiveUserId}_${_currentUser.role}',
          ),
          onOpenDrawer: _openDrawer,
          onBack: () => _navigateToPage('home'),
        );
      case 'leave':
        return LeaveRequestView(
          key: ValueKey('page_leave_${_effectiveUserId}_${_currentUser.role}'),
          user: _currentUser,
          onBack: () => _navigateToPage('home'),
        );
      case 'payroll':
        return EmployeePayrollView(
          key: ValueKey(
            'page_payroll_${_effectiveUserId}_${_currentUser.role}',
          ),
          user: _currentUser,
          embedded: true,
          onBack: () => _navigateToPage('home'),
        );
      case 'sales':
        return EmployeeSalesView(
          key: ValueKey('page_sales_${_effectiveUserId}_${_currentUser.role}'),
          onOpenDrawer: _openDrawer,
        );
      case 'companies':
        if (_currentUser.isSuperAdmin) {
          return SuperAdminCompaniesView(
            key: ValueKey('page_sa_companies_${_effectiveUserId}_${_currentUser.role}'),
            onOpenDrawer: _openDrawer,
          );
        }
        return _buildHomeView();
      case 'payments':
        if (_currentUser.isSuperAdmin) {
          return SuperAdminPaymentsView(
            key: ValueKey('page_sa_payments_${_effectiveUserId}_${_currentUser.role}'),
            onOpenDrawer: _openDrawer,
          );
        }
        return _buildHomeView();
      case 'reports':
        if (_currentUser.isSuperAdmin) {
          return SuperAdminReportsView(
            key: ValueKey('page_sa_reports_${_effectiveUserId}_${_currentUser.role}'),
            onOpenDrawer: _openDrawer,
          );
        }
        return _buildHomeView();
      case 'analytics':
        if (_currentUser.isSuperAdmin) {
          return SuperAdminAnalyticsView(
            key: ValueKey('page_sa_analytics_${_effectiveUserId}_${_currentUser.role}'),
            onOpenDrawer: _openDrawer,
          );
        }
        return _buildHomeView();
      case 'subscriptions':
        return SuperAdminSubscriptionView(
          key: ValueKey(
            'page_subscriptions_${_effectiveUserId}_${_currentUser.role}',
          ),
          onBack: () => _navigateToPage('home'),
        );
      case 'settings':
        return SettingsView(
          key: ValueKey(
            'page_settings_${_effectiveUserId}_${_currentUser.role}',
          ),
          user: _currentUser,
          currentSlots: _bottomNavSlots,
          onNavSlotsChanged: (updated) {
            setState(() {
              _bottomNavSlots = updated;
            });
          },
          onSwitchServerLogout: _handleLogout,
          onBack: () => _navigateToPage('home'),
        );
      default:
        return _buildHomeView();
    }
  }

  void _openDrawer() {
    _scaffoldKey.currentState?.openDrawer();
  }

  Future<void> _handleLogout() async {
    await CommunicationCoordinator.instance.shutdownOnLogout();
    await SessionStorage.clearSession();
    try {
      widget.onLogout();
    } catch (_) {}
    if (mounted) {
      Navigator.of(context).pushAndRemoveUntil(
        MaterialPageRoute(builder: (_) => const LoginScreen()),
        (route) => false,
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    // Dedicated high-end Company Workspace Experience matching ReGen Design Specification
    if (_currentUser.isCompanyAdmin) {
      return CompanyDashboardView(
        key: ValueKey(
          'company_dashboard_${_effectiveUserId}_${_currentUser.role}',
        ),
        user: _currentUser,
        onOpenDrawer: _openDrawer,
        onLogout: _handleLogout,
        onUserUpdated: (updatedUser) {
          setState(() {
            _currentUser = updatedUser;
            _overridePageId = null;
          });
          _loadRoleBottomNavSlots();
          _initRealtimeCommunication(updatedUser);
        },
      );
    }

    // Mandatory Employee Policy Barrier (Locked until acknowledged or owner allows)
    if (!_currentUser.isSuperAdmin &&
        _subscriptionState != null &&
        !_subscriptionState!.subscription.isEntitled) {
      return SubscriptionGateOverlay(
        state: _subscriptionState!,
        isCompanyAdmin: false,
        onLogout: _handleLogout,
        onStateUpdated: (updated) {
          if (mounted) setState(() => _subscriptionState = updated);
        },
      );
    }

    if (!_currentUser.isCompanyAdmin && !_currentUser.isSuperAdmin) {
      if (_policyStatus == null || _policyStatus!.fetchFailed) {
        return _buildPolicyCheckingScreen(
          failed: _policyStatus?.fetchFailed == true,
        );
      }
      if (_policyStatus!.hasBlockedPolicy ||
          _policyStatus!.pendingPolicies.isNotEmpty) {
        return _buildPolicyBarrierScreen();
      }
    }

    return Scaffold(
      key: _scaffoldKey,
      backgroundColor: CeladonColors.background,
      drawer: AppDrawer(
        user: _currentUser,
        onLogout: _handleLogout,
        onNavigateToTab: _navigateToTab,
        onNavigateToPage: _navigateToPage,
        onOpenAttendance: _openAttendance,
        currentTabIndex: _currentTabIndex,
        currentPageId: _activePageId,
      ),
      body: Column(
        children: [
          const OfflineStatusBanner(),
          Expanded(
            child: ValueListenableBuilder<bool>(
              valueListenable: ConnectivityService.instance.isOnline,
              builder: (context, online, child) {
                return MediaQuery.removePadding(
                  context: context,
                  removeTop: !online,
                  child: child!,
                );
              },
              child: _buildLazyCachedBody(_activePageId),
            ),
          ),
        ],
      ),
      bottomNavigationBar:
          (_overridePageId != null ||
              (_activePageId == 'messenger' && _messengerInChat))
          ? null
          : Container(
              decoration: const BoxDecoration(
                color: Colors.white,
                border: Border(
                  top: BorderSide(color: Color(0xFFE2E8F0), width: 1.0),
                ),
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
                    final item = _shortcutForId(_bottomNavSlots[slotIndex]);
                    return _buildNavItem(
                      index: slotIndex,
                      label: item.label,
                      icon: item.icon,
                      activeIcon: item.activeIcon,
                    );
                  }),
                ),
              ),
            ),
    );
  }

  Widget _buildHomeView() {
    // 1. Super Admin Dashboard (param)
    if (_currentUser.isSuperAdmin) {
      return SuperAdminDashboardView(
        key: ValueKey(
          'superadmin_home_${_effectiveUserId}_${_currentUser.role}',
        ),
        user: _currentUser,
        onOpenDrawer: _openDrawer,
        onLogout: _handleLogout,
        onNavigateToTab: _navigateToTab,
        onUserUpdated: (updatedUser) {
          setState(() => _currentUser = updatedUser);
          _initRealtimeCommunication(updatedUser);
        },
      );
    }

    // 2. Company Owner/Admin Dashboard (owner, admin)
    if (_currentUser.isCompanyAdmin) {
      return CompanyDashboardView(
        key: ValueKey(
          'company_dashboard_${_effectiveUserId}_${_currentUser.role}',
        ),
        user: _currentUser,
        onOpenDrawer: _openDrawer,
        onLogout: _handleLogout,
        onNavigateToTab: _navigateToTab,
        onUserUpdated: (updatedUser) {
          setState(() => _currentUser = updatedUser);
          _initRealtimeCommunication(updatedUser);
        },
      );
    }

    // 3. Employee / Staff Dashboard (staff, intern)
    return EmployeeDashboardView(
      key: ValueKey('emp_home_${_effectiveUserId}_${_currentUser.role}'),
      user: _currentUser,
      onOpenDrawer: _openDrawer,
      onLogout: _handleLogout,
      onOpenAttendance: _openAttendance,
      onNavigateToPage: _navigateToPage,
      onNavigateToTab: (index) {
        if (index == 2) {
          _openAttendance();
        } else {
          _navigateToTab(index);
        }
      },
    );
  }

  Widget _buildNavItem({
    required int index,
    required String label,
    required IconData icon,
    required IconData activeIcon,
  }) {
    final isSelected = _overridePageId == null && _currentTabIndex == index;

    return Expanded(
      child: InkWell(
        key: _bottomNavSlotKeys[index],
        onTap: () => setState(() {
          _currentTabIndex = index;
          _overridePageId = null;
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
    ),
    );
  }

  Widget _buildPolicyCheckingScreen({bool failed = false}) {
    return Scaffold(
      backgroundColor: const Color(0xFFF5F7F6),
      body: SafeArea(
        child: Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (!failed || _isLoadingPolicy) ...[
                  const CircularProgressIndicator(color: Color(0xFF087A4B)),
                  const SizedBox(height: 16),
                  const Text(
                    'Checking Company Policy Compliance...',
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w700,
                      color: Color(0xFF17231F),
                    ),
                  ),
                ] else ...[
                  const Icon(
                    Icons.wifi_off_rounded,
                    size: 42,
                    color: Color(0xFFDC4C4C),
                  ),
                  const SizedBox(height: 14),
                  const Text(
                    'Unable to verify company policy status',
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w700,
                      color: Color(0xFF17231F),
                    ),
                  ),
                  const SizedBox(height: 8),
                  const Text(
                    'Please retry to confirm policy compliance before accessing your workspace.',
                    textAlign: TextAlign.center,
                    style: TextStyle(fontSize: 13, color: Color(0xFF64748B)),
                  ),
                  const SizedBox(height: 20),
                  ElevatedButton.icon(
                    onPressed: _checkPolicyStatus,
                    icon: const Icon(Icons.refresh_rounded, size: 18),
                    label: const Text('Retry Check'),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: const Color(0xFF087A4B),
                      foregroundColor: Colors.white,
                    ),
                  ),
                  const SizedBox(height: 8),
                  TextButton.icon(
                    onPressed: _handleLogout,
                    icon: const Icon(Icons.logout_rounded, size: 16, color: Color(0xFFDC4C4C)),
                    label: const Text(
                      'Sign Out',
                      style: TextStyle(color: Color(0xFFDC4C4C)),
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildPolicyDocumentContent(Map<String, dynamic> item) {
    final sectionsRaw = item['sections'];
    final sections = sectionsRaw is List
        ? sectionsRaw.whereType<Map<String, dynamic>>().toList()
        : const <Map<String, dynamic>>[];
    final fallbackContent = (item['content'] ?? '').toString();

    if (sections.isEmpty) {
      return Text(
        fallbackContent,
        style: const TextStyle(
          fontSize: 12.5,
          color: Color(0xFF52615B),
          height: 1.45,
        ),
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: List.generate(sections.length, (i) {
        final sec = sections[i];
        final heading = (sec['heading'] ?? '').toString().trim();
        final body = (sec['body'] ?? '').toString().trim();
        final bullets = (sec['bullets'] as List? ?? [])
            .map((e) => e.toString().trim())
            .where((e) => e.isNotEmpty)
            .toList();

        return Padding(
          padding: EdgeInsets.only(bottom: i == sections.length - 1 ? 0 : 12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (heading.isNotEmpty)
                Text(
                  '${i + 1}. $heading',
                  style: const TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w700,
                    color: Color(0xFF17231F),
                  ),
                ),
              if (body.isNotEmpty) ...[
                const SizedBox(height: 4),
                Text(
                  body,
                  style: const TextStyle(
                    fontSize: 12.5,
                    color: Color(0xFF52615B),
                    height: 1.45,
                  ),
                ),
              ],
              if (bullets.isNotEmpty) ...[
                const SizedBox(height: 4),
                ...bullets.map(
                  (b) => Padding(
                    padding: const EdgeInsets.only(left: 8, top: 2),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          '• ',
                          style: TextStyle(
                            fontSize: 12.5,
                            fontWeight: FontWeight.bold,
                            color: Color(0xFF087A4B),
                          ),
                        ),
                        Expanded(
                          child: Text(
                            b,
                            style: const TextStyle(
                              fontSize: 12.5,
                              color: Color(0xFF52615B),
                              height: 1.4,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            ],
          ),
        );
      }),
    );
  }

  Widget _buildPolicyBarrierScreen() {
    final isBlocked = _policyStatus!.hasBlockedPolicy;
    final blockedItem = isBlocked && _policyStatus!.blockedPolicies.isNotEmpty
        ? _policyStatus!.blockedPolicies.first
        : null;
    final pendingList = _policyStatus!.pendingPolicies;
    final pendingItem = !isBlocked && pendingList.isNotEmpty
        ? pendingList.first
        : null;

    final pendingPolicyIds = pendingList
        .map((e) => (e['policyId'] ?? '').toString())
        .where((id) => id.isNotEmpty)
        .toList();

    final policyTitle = isBlocked
        ? (blockedItem?['title'] ?? 'Company Policy')
        : (pendingItem?['title'] ?? 'Company Policy');
    final effectiveDate = isBlocked
        ? (blockedItem?['effectiveDate'] ?? '').toString()
        : (pendingItem?['effectiveDate'] ?? '').toString();
    final declineReason = blockedItem?['declineReason']?.toString();
    final policyId =
        (pendingItem?['policyId'] ?? blockedItem?['policyId'] ?? '').toString();

    return Scaffold(
      backgroundColor: const Color(0xFFF5F7F6),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 32),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Center(
                  child: Container(
                    width: 72,
                    height: 72,
                    decoration: BoxDecoration(
                      color: isBlocked
                          ? const Color(0xFFFEF2F2)
                          : const Color(0xFFE8F3EC),
                      shape: BoxShape.circle,
                      border: Border.all(
                        color: isBlocked
                            ? const Color(0xFFDC4C4C)
                            : const Color(0xFF087A4B),
                        width: 1.5,
                      ),
                    ),
                    child: Icon(
                      isBlocked
                          ? Icons.lock_clock_rounded
                          : Icons.gavel_rounded,
                      color: isBlocked
                          ? const Color(0xFFDC4C4C)
                          : const Color(0xFF087A4B),
                      size: 34,
                    ),
                  ),
                ),
                const SizedBox(height: 20),

                Text(
                  isBlocked ? 'Work Access Paused' : 'Company Policy Required',
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    fontSize: 22,
                    fontWeight: FontWeight.w800,
                    color: Color(0xFF17231F),
                    letterSpacing: -0.3,
                  ),
                ),
                const SizedBox(height: 8),

                Text(
                  isBlocked
                      ? 'Your work access is paused pending management review.'
                      : 'Please review and acknowledge the organizational policy to continue working.',
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    fontSize: 13,
                    color: Color(0xFF829089),
                    height: 1.4,
                  ),
                ),
                const SizedBox(height: 24),

                if (isBlocked && blockedItem != null) ...[
                  Container(
                    padding: const EdgeInsets.all(18),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(18),
                      border: Border.all(color: const Color(0xFFE1E8E4)),
                      boxShadow: const [
                        BoxShadow(
                          color: Color(0x06000000),
                          blurRadius: 10,
                          offset: Offset(0, 3),
                        ),
                      ],
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Expanded(
                              child: Text(
                                policyTitle,
                                style: const TextStyle(
                                  fontSize: 15,
                                  fontWeight: FontWeight.w700,
                                  color: Color(0xFF17231F),
                                ),
                              ),
                            ),
                            if (effectiveDate.isNotEmpty)
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 8,
                                  vertical: 3,
                                ),
                                decoration: BoxDecoration(
                                  color: const Color(0xFFE8F3EC),
                                  borderRadius: BorderRadius.circular(6),
                                ),
                                child: Text(
                                  effectiveDate,
                                  style: const TextStyle(
                                    color: Color(0xFF087A4B),
                                    fontSize: 10.5,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                              ),
                          ],
                        ),
                        const SizedBox(height: 12),
                        Container(
                          constraints: const BoxConstraints(maxHeight: 200),
                          child: SingleChildScrollView(
                            child: _buildPolicyDocumentContent(blockedItem),
                          ),
                        ),
                        if (declineReason != null &&
                            declineReason.isNotEmpty) ...[
                          const SizedBox(height: 14),
                          Container(
                            padding: const EdgeInsets.all(12),
                            decoration: BoxDecoration(
                              color: const Color(0xFFFEF2F2),
                              borderRadius: BorderRadius.circular(10),
                              border: Border.all(
                                color: const Color(0xFFDC4C4C),
                              ),
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                const Text(
                                  'Submitted Decline Reason:',
                                  style: TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.w700,
                                    color: Color(0xFFDC4C4C),
                                  ),
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  '"$declineReason"',
                                  style: const TextStyle(
                                    fontSize: 12,
                                    color: Color(0xFF991B1B),
                                    fontStyle: FontStyle.italic,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                ] else ...[
                  ...List.generate(pendingList.length, (idx) {
                    final item = pendingList[idx];
                    final itemTitle =
                        (item['title'] ?? 'Company Policy').toString();
                    final itemVersion =
                        (item['versionLabel'] ?? item['version'] ?? 1)
                            .toString();
                    final itemCategory = (item['category'] ?? '').toString();
                    final itemEff = (item['effectiveDate'] ?? '').toString();
                    return Container(
                      margin: const EdgeInsets.only(bottom: 14),
                      padding: const EdgeInsets.all(18),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(18),
                        border: Border.all(color: const Color(0xFFE1E8E4)),
                        boxShadow: const [
                          BoxShadow(
                            color: Color(0x06000000),
                            blurRadius: 10,
                            offset: Offset(0, 3),
                          ),
                        ],
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Expanded(
                                child: Text(
                                  '${idx + 1}. $itemTitle',
                                  style: const TextStyle(
                                    fontSize: 15,
                                    fontWeight: FontWeight.w700,
                                    color: Color(0xFF17231F),
                                  ),
                                ),
                              ),
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 8,
                                  vertical: 3,
                                ),
                                decoration: BoxDecoration(
                                  color: const Color(0xFFE8F3EC),
                                  borderRadius: BorderRadius.circular(6),
                                ),
                                child: Text(
                                  'v$itemVersion',
                                  style: const TextStyle(
                                    color: Color(0xFF087A4B),
                                    fontSize: 10.5,
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                              ),
                            ],
                          ),
                          if (itemCategory.isNotEmpty || itemEff.isNotEmpty) ...[
                            const SizedBox(height: 6),
                            Text(
                              [
                                if (itemCategory.isNotEmpty) itemCategory,
                                if (itemEff.isNotEmpty) 'Effective: $itemEff',
                              ].join(' · '),
                              style: const TextStyle(
                                fontSize: 11,
                                color: Color(0xFF64748B),
                                fontWeight: FontWeight.w500,
                              ),
                            ),
                          ],
                          const SizedBox(height: 12),
                          _buildPolicyDocumentContent(item),
                        ],
                      ),
                    );
                  }),
                  const SizedBox(height: 4),
                  InkWell(
                    onTap: () => setState(
                      () => _policyAcknowledged = !_policyAcknowledged,
                    ),
                    borderRadius: BorderRadius.circular(12),
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 12,
                        vertical: 10,
                      ),
                      decoration: BoxDecoration(
                        color: const Color(0xFFE8F3EC),
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(
                          color: _policyAcknowledged
                              ? const Color(0xFF087A4B)
                              : const Color(0xFFCBD5E1),
                        ),
                      ),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Checkbox(
                            value: _policyAcknowledged,
                            activeColor: const Color(0xFF087A4B),
                            onChanged: (v) => setState(
                              () => _policyAcknowledged = v ?? false,
                            ),
                          ),
                          const Expanded(
                            child: Padding(
                              padding: EdgeInsets.only(top: 10),
                              child: Text(
                                'I have read and understood the above Company Policies. I agree to comply with all applicable company policies.',
                                style: TextStyle(
                                  fontSize: 12.5,
                                  fontWeight: FontWeight.w600,
                                  color: Color(0xFF17231F),
                                  height: 1.35,
                                ),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
                const SizedBox(height: 24),

                if (isBlocked) ...[
                  ElevatedButton.icon(
                    onPressed: _isPolicySubmitting
                        ? null
                        : () async {
                            setState(() => _isPolicySubmitting = true);
                            final ok = await _policyService
                                .acceptAllPendingPolicies([policyId]);
                            if (mounted) {
                              setState(() => _isPolicySubmitting = false);
                              if (ok) {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  const SnackBar(
                                    backgroundColor: Color(0xFF087A4B),
                                    content: Text(
                                      'Policy accepted. Workspace unlocked!',
                                    ),
                                  ),
                                );
                                _checkPolicyStatus();
                              } else {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  const SnackBar(
                                    backgroundColor: Color(0xFFDC4C4C),
                                    content: Text(
                                      'Failed to accept policy. Please try again.',
                                    ),
                                  ),
                                );
                              }
                            }
                          },
                    icon: _isPolicySubmitting
                        ? const SizedBox(
                            width: 16,
                            height: 16,
                            child: CircularProgressIndicator(
                              strokeWidth: 2,
                              color: Colors.white,
                            ),
                          )
                        : const Icon(Icons.check_circle_outline_rounded, size: 18),
                    label: const Text(
                      'Accept & Continue',
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: const Color(0xFF087A4B),
                      foregroundColor: Colors.white,
                      padding: const EdgeInsets.symmetric(vertical: 14),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14),
                      ),
                      elevation: 0,
                    ),
                  ),
                  const SizedBox(height: 12),
                  OutlinedButton.icon(
                    onPressed: _handleLogout,
                    icon: const Icon(
                      Icons.logout_rounded,
                      size: 18,
                      color: Color(0xFFDC4C4C),
                    ),
                    label: const Text(
                      'Sign Out',
                      style: TextStyle(
                        color: Color(0xFFDC4C4C),
                        fontSize: 13,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    style: OutlinedButton.styleFrom(
                      side: const BorderSide(color: Color(0xFFE1E8E4)),
                      backgroundColor: Colors.white,
                      padding: const EdgeInsets.symmetric(vertical: 12),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14),
                      ),
                    ),
                  ),
                ] else ...[
                  ElevatedButton.icon(
                    onPressed: (_isPolicySubmitting || !_policyAcknowledged)
                        ? null
                        : () async {
                            setState(() => _isPolicySubmitting = true);
                            final ok = await _policyService
                                .acceptAllPendingPolicies(pendingPolicyIds);
                            if (mounted) {
                              setState(() {
                                _isPolicySubmitting = false;
                                if (ok) _policyAcknowledged = false;
                              });
                              if (ok) {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  const SnackBar(
                                    backgroundColor: Color(0xFF087A4B),
                                    content: Text(
                                      'Policies accepted. Workspace unlocked!',
                                    ),
                                  ),
                                );
                                _checkPolicyStatus();
                              } else {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  const SnackBar(
                                    backgroundColor: Color(0xFFDC4C4C),
                                    content: Text(
                                      'Failed to accept policy. Please try again.',
                                    ),
                                  ),
                                );
                              }
                            }
                          },
                    icon: _isPolicySubmitting
                        ? const SizedBox(
                            width: 16,
                            height: 16,
                            child: CircularProgressIndicator(
                              strokeWidth: 2,
                              color: Colors.white,
                            ),
                          )
                        : const Icon(
                            Icons.check_circle_outline_rounded,
                            size: 18,
                          ),
                    label: const Text(
                      'Agree & Continue',
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: const Color(0xFF087A4B),
                      foregroundColor: Colors.white,
                      padding: const EdgeInsets.symmetric(vertical: 14),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14),
                      ),
                      elevation: 0,
                    ),
                  ),
                  const SizedBox(height: 12),
                  OutlinedButton.icon(
                    onPressed: _isPolicySubmitting
                        ? null
                        : () => _showDeclineReasonDialog(policyId),
                    icon: const Icon(
                      Icons.close_rounded,
                      size: 18,
                      color: Color(0xFFDC4C4C),
                    ),
                    label: const Text(
                      'Decline with Reason',
                      style: TextStyle(
                        color: Color(0xFFDC4C4C),
                        fontSize: 13,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    style: OutlinedButton.styleFrom(
                      side: const BorderSide(color: Color(0xFFE1E8E4)),
                      backgroundColor: Colors.white,
                      padding: const EdgeInsets.symmetric(vertical: 12),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14),
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  TextButton.icon(
                    onPressed: _handleLogout,
                    icon: const Icon(
                      Icons.logout_rounded,
                      size: 16,
                      color: Color(0xFF829089),
                    ),
                    label: const Text(
                      'Sign Out',
                      style: TextStyle(
                        color: Color(0xFF829089),
                        fontSize: 12.5,
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }

  void _showDeclineReasonDialog(String policyId) {
    final reasonCtrl = TextEditingController();
    bool isSending = false;

    showDialog(
      context: context,
      barrierDismissible: false,
      builder: (ctx) => StatefulBuilder(
        builder: (context, setDlgState) => AlertDialog(
          backgroundColor: Colors.white,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(20),
            side: const BorderSide(color: Color(0xFFE1E8E4)),
          ),
          title: const Row(
            children: [
              Icon(
                Icons.report_problem_rounded,
                color: Color(0xFFDC4C4C),
                size: 22,
              ),
              SizedBox(width: 8),
              Text(
                'Decline Policy Reason',
                style: TextStyle(
                  color: Color(0xFF17231F),
                  fontWeight: FontWeight.w800,
                  fontSize: 16,
                ),
              ),
            ],
          ),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Text(
                'Please explain why you are declining this policy. Your reason will be submitted to the company owner for review, and your work access will be paused until approved.',
                style: TextStyle(fontSize: 12, color: Color(0xFF829089)),
              ),
              const SizedBox(height: 14),
              TextField(
                controller: reasonCtrl,
                maxLines: 4,
                cursorColor: const Color(0xFF087A4B),
                style: const TextStyle(color: Color(0xFF17231F), fontSize: 13),
                decoration: InputDecoration(
                  hintText: 'Enter your reason here...',
                  hintStyle: const TextStyle(
                    color: Color(0xFF829089),
                    fontSize: 12.5,
                  ),
                  filled: true,
                  fillColor: const Color(0xFFF8FAF9),
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(12),
                    borderSide: const BorderSide(color: Color(0xFFE1E8E4)),
                  ),
                  focusedBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(12),
                    borderSide: const BorderSide(color: Color(0xFF087A4B)),
                  ),
                ),
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text(
                'Cancel',
                style: TextStyle(color: Color(0xFF829089)),
              ),
            ),
            ElevatedButton(
              onPressed: isSending
                  ? null
                  : () async {
                      final reason = reasonCtrl.text.trim();
                      if (reason.isEmpty) {
                        ScaffoldMessenger.of(context).showSnackBar(
                          const SnackBar(
                            backgroundColor: Colors.red,
                            content: Text('Please provide a reason.'),
                          ),
                        );
                        return;
                      }
                      setDlgState(() => isSending = true);
                      final nav = Navigator.of(ctx);
                      final messenger = ScaffoldMessenger.of(context);
                      final ok = await _policyService.declinePolicy(
                        policyId,
                        reason,
                      );
                      nav.pop();
                      if (mounted) {
                        if (ok) {
                          messenger.showSnackBar(
                            const SnackBar(
                              backgroundColor: Color(0xFFEF4444),
                              content: Text(
                                'Reason submitted to company owner. Work access paused.',
                              ),
                            ),
                          );
                          _checkPolicyStatus();
                        } else {
                          messenger.showSnackBar(
                            const SnackBar(
                              backgroundColor: Colors.red,
                              content: Text(
                                'Failed to submit reason. Please try again.',
                              ),
                            ),
                          );
                        }
                      }
                    },
              style: ElevatedButton.styleFrom(
                backgroundColor: const Color(0xFFDC4C4C),
                foregroundColor: Colors.white,
              ),
              child: isSending
                  ? const SizedBox(
                      width: 16,
                      height: 16,
                      child: CircularProgressIndicator(
                        strokeWidth: 2,
                        color: Colors.white,
                      ),
                    )
                  : const Text('Submit Reason'),
            ),
          ],
        ),
      ),
    );
  }
}
