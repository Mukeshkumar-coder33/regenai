import 'package:flutter/material.dart';
import '../../../core/theme/celadon_colors.dart';
import '../../../core/widgets/brand_logo.dart';
import '../../auth/data/auth_service.dart';
import '../../auth/data/user_model.dart';
import '../../company/data/company_model.dart';
import '../../dashboard/data/dashboard_service.dart';
import '../../dashboard/presentation/dashboard_navigation.dart';
import '../../notifications/data/notification_service.dart';
import '../../notifications/data/notification_store.dart';

/// Situation D: Global Super Admin Dashboard
///
/// Dedicated high-level platform administration console for `role == 'param'`:
/// - Executive Corporate Office Header matching ReGen design system
/// - Hamburger Drawer Menu button to access `AppDrawer`
/// - Direct Logout button in top bar and bottom quick actions
/// - Mode Switcher: "Switch to Company Workspace" (POST /api/auth/switch-to-ems)
/// - 4 Dynamic Platform KPI Tiles backed by MongoDB collections
/// - Live Companies Directory with status badges, city, owner, and detail view
/// - Live Platform User Directory with roles, organization, and contact info
/// - Interactive search filter across companies and platform users
/// - 100% Dynamic data backed by live ReGen Node.js backend.
class SuperAdminDashboardView extends StatefulWidget {
  final UserModel user;
  final VoidCallback? onOpenDrawer;
  final VoidCallback? onLogout;
  final void Function(UserModel updatedUser)? onUserUpdated;
  final void Function(int tabIndex)? onNavigateToTab;
  final DashboardService? dashboardService;
  final AuthService? authService;

  const SuperAdminDashboardView({
    super.key,
    required this.user,
    this.onOpenDrawer,
    this.onLogout,
    this.onUserUpdated,
    this.onNavigateToTab,
    this.dashboardService,
    this.authService,
  });

  @override
  State<SuperAdminDashboardView> createState() => _SuperAdminDashboardViewState();
}

class _SuperAdminDashboardViewState extends State<SuperAdminDashboardView> {
  late final DashboardService _dashboardService;
  late final AuthService _authService;

  bool _isLoading = true;
  String? _errorMessage;
  bool _isSwitchingToEms = false;
  int _selectedSectionIndex = 0; // 0 = Companies, 1 = Platform Users
  final TextEditingController _searchController = TextEditingController();
  String _searchQuery = '';

  List<CompanyModel> _companies = [];
  List<UserModel> _users = [];
  final NotificationService _notificationService = NotificationService();
  int _selectedNotificationFilter = 0;
  int get _unreadNotificationCount => NotificationStore.instance.unreadCount;

  void _onNotifStoreChanged() {
    if (!mounted) return;
    setState(() {});
  }

  @override
  void initState() {
    super.initState();
    _dashboardService = widget.dashboardService ?? DashboardService();
    _authService = widget.authService ?? AuthService();
    NotificationStore.instance.addListener(_onNotifStoreChanged);
    _loadGlobalData();
  }

  @override
  void didUpdateWidget(covariant SuperAdminDashboardView oldWidget) {
    super.didUpdateWidget(oldWidget);
    final oldUid = oldWidget.user.userId.isNotEmpty ? oldWidget.user.userId : oldWidget.user.id;
    final newUid = widget.user.userId.isNotEmpty ? widget.user.userId : widget.user.id;
    if (oldUid != newUid || oldWidget.user.role != widget.user.role || oldWidget.user.token != widget.user.token) {
      _dashboardService = widget.dashboardService ?? DashboardService();
      _authService = widget.authService ?? AuthService();
      _loadGlobalData();
    }
  }

  @override
  void dispose() {
    NotificationStore.instance.removeListener(_onNotifStoreChanged);
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _loadGlobalData() async {
    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    try {
      final results = await Future.wait([
        _dashboardService.getCompanies(isSuperAdmin: true),
        _dashboardService.getUsers(isSuperAdmin: true),
      ]);

      if (mounted) {
        setState(() {
          _companies = results[0] as List<CompanyModel>;
          _users = results[1] as List<UserModel>;
          _isLoading = false;
        });
      }

      final myId = widget.user.userId.isNotEmpty ? widget.user.userId : widget.user.id;
      if (myId.isNotEmpty) {
        _notificationService.getUserNotifications(myId).then((notifs) {
          NotificationStore.instance.setFromList(notifs);
          if (mounted) setState(() {});
        }).catchError((_) {});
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

  Future<void> _handleSwitchToEms() async {
    setState(() => _isSwitchingToEms = true);

    try {
      final updatedUser = await _authService.switchToEms();
      if (mounted) {
        setState(() => _isSwitchingToEms = false);
        widget.onUserUpdated?.call(updatedUser);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            backgroundColor: CeladonColors.primary,
            content: Text('Switched to ${updatedUser.companyName ?? 'Company'} Workspace'),
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        setState(() => _isSwitchingToEms = false);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            backgroundColor: CeladonColors.error,
            content: Text('Failed to switch to Company mode: $e'),
          ),
        );
      }
    }
  }

  void _confirmLogout() {
    if (widget.onLogout == null) return;
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        title: const Text('Sign Out', style: TextStyle(fontWeight: FontWeight.w800)),
        content: const Text('Are you sure you want to sign out of the Super Admin Console?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            onPressed: () {
              Navigator.pop(ctx);
              widget.onLogout!();
            },
            style: ElevatedButton.styleFrom(
              backgroundColor: const Color(0xFFDC4C4C),
              foregroundColor: Colors.white,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
            ),
            child: const Text('Sign Out'),
          ),
        ],
      ),
    );
  }

  List<CompanyModel> get _filteredCompanies {
    if (_searchQuery.isEmpty) return _companies;
    final q = _searchQuery.toLowerCase();
    return _companies.where((c) {
      return c.name.toLowerCase().contains(q) ||
          (c.city != null && c.city!.toLowerCase().contains(q)) ||
          (c.email != null && c.email!.toLowerCase().contains(q)) ||
          (c.ownerName != null && c.ownerName!.toLowerCase().contains(q));
    }).toList();
  }

  List<UserModel> get _filteredUsers {
    if (_searchQuery.isEmpty) return _users;
    final q = _searchQuery.toLowerCase();
    return _users.where((u) {
      return u.name.toLowerCase().contains(q) ||
          u.username.toLowerCase().contains(q) ||
          (u.email != null && u.email!.toLowerCase().contains(q)) ||
          u.role.toLowerCase().contains(q) ||
          (u.company != null && u.company!.toLowerCase().contains(q));
    }).toList();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: CeladonColors.background,
      body: RefreshIndicator(
        onRefresh: _loadGlobalData,
        color: CeladonColors.primary,
        child: SingleChildScrollView(
          physics: const AlwaysScrollableScrollPhysics(),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              // 1. Executive Corporate Header with Office Background & Hamburger Menu
              _buildExecutiveHeader(),

              // Body Content
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    // 2. Mode Switch Banner: "Switch to Company Workspace"
                    _buildEmsSwitchBanner(),
                    const SizedBox(height: 16),

                    // Loading / Error / Content
                    if (_isLoading)
                      _buildLoadingState()
                    else if (_errorMessage != null)
                      _buildErrorState()
                    else
                      _buildSuperAdminContent(),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  /// 1. Executive Header matching Employee & Company Celadon UI
  Widget _buildExecutiveHeader() {
    final displayName = widget.user.name.isNotEmpty
        ? widget.user.name
        : (widget.user.username.isNotEmpty ? widget.user.username : 'Super Admin');

    return SafeArea(
      bottom: false,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(20, 12, 20, 4),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // Top Bar matching Employee & Company Dashboard
            Row(
              children: [
                Container(
                  width: 40,
                  height: 40,
                  decoration: BoxDecoration(
                    color: CeladonColors.cardBackground,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: CeladonColors.borderLight),
                  ),
                  child: IconButton(
                    padding: EdgeInsets.zero,
                    icon: const Icon(
                      Icons.menu_rounded,
                      color: CeladonColors.textPrimary,
                      size: 22,
                    ),
                    tooltip: 'Menu',
                    onPressed: () {
                      if (widget.onOpenDrawer != null) {
                        widget.onOpenDrawer!();
                      } else {
                        Scaffold.maybeOf(context)?.openDrawer();
                      }
                    },
                  ),
                ),
                const SizedBox(width: 10),
                const BrandLogo(size: 30, borderRadius: 9),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Text(
                        'ReGen Central Console',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 16.5,
                          fontWeight: FontWeight.w800,
                          color: CeladonColors.textPrimary,
                          letterSpacing: -0.2,
                        ),
                      ),
                      const SizedBox(height: 1),
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 7,
                          vertical: 1.5,
                        ),
                        decoration: BoxDecoration(
                          color: CeladonColors.softMint,
                          borderRadius: BorderRadius.circular(6),
                        ),
                        child: const Text(
                          'SUPER ADMIN',
                          style: TextStyle(
                            fontSize: 9.5,
                            fontWeight: FontWeight.w800,
                            letterSpacing: 0.9,
                            color: CeladonColors.primary,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
                Stack(
                  clipBehavior: Clip.none,
                  children: [
                    Container(
                      width: 38,
                      height: 38,
                      decoration: BoxDecoration(
                        color: CeladonColors.cardBackground,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: CeladonColors.borderLight),
                      ),
                      child: IconButton(
                        padding: EdgeInsets.zero,
                        icon: const Icon(
                          Icons.notifications_none_rounded,
                          color: CeladonColors.textPrimary,
                          size: 20,
                        ),
                        tooltip: 'Notifications',
                        onPressed: _showNotificationsSheet,
                      ),
                    ),
                    if (_unreadNotificationCount > 0)
                      Positioned(
                        right: -3,
                        top: -3,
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
                const SizedBox(width: 8),
                Container(
                  width: 38,
                  height: 38,
                  decoration: BoxDecoration(
                    color: CeladonColors.cardBackground,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: CeladonColors.borderLight),
                  ),
                  child: IconButton(
                    padding: EdgeInsets.zero,
                    icon: const Icon(
                      Icons.refresh_rounded,
                      color: CeladonColors.primary,
                      size: 20,
                    ),
                    tooltip: 'Refresh Data',
                    onPressed: _loadGlobalData,
                  ),
                ),
                if (widget.onLogout != null) ...[
                  const SizedBox(width: 8),
                  Container(
                    width: 38,
                    height: 38,
                    decoration: BoxDecoration(
                      color: CeladonColors.errorLight,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(
                        color: CeladonColors.error.withValues(alpha: 0.25),
                      ),
                    ),
                    child: IconButton(
                      padding: EdgeInsets.zero,
                      icon: const Icon(
                        Icons.logout_rounded,
                        color: CeladonColors.error,
                        size: 19,
                      ),
                      tooltip: 'Sign Out',
                      onPressed: _confirmLogout,
                    ),
                  ),
                ],
              ],
            ),
            const SizedBox(height: 16),

            // Clean White Executive Welcome Card matching Company/Employee Home
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: CeladonColors.cardBackground,
                borderRadius: BorderRadius.circular(20),
                border: Border.all(color: CeladonColors.borderLight),
                boxShadow: [
                  BoxShadow(
                    color: Colors.black.withValues(alpha: 0.04),
                    blurRadius: 12,
                    offset: const Offset(0, 3),
                  ),
                ],
              ),
              child: Row(
                children: [
                  Container(
                    width: 50,
                    height: 50,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: CeladonColors.softMint,
                      border: Border.all(
                        color: CeladonColors.primary.withValues(alpha: 0.25),
                        width: 1.5,
                      ),
                    ),
                    child: Center(
                      child: Text(
                        displayName.isNotEmpty
                            ? displayName[0].toUpperCase()
                            : 'S',
                        style: const TextStyle(
                          fontSize: 20,
                          fontWeight: FontWeight.w800,
                          color: CeladonColors.primary,
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Welcome, $displayName',
                          style: const TextStyle(
                            fontSize: 16.5,
                            fontWeight: FontWeight.w800,
                            color: CeladonColors.textPrimary,
                          ),
                        ),
                        const SizedBox(height: 5),
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 9,
                            vertical: 3,
                          ),
                          decoration: BoxDecoration(
                            color: CeladonColors.softMint,
                            borderRadius: BorderRadius.circular(99),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Container(
                                width: 7,
                                height: 7,
                                decoration: const BoxDecoration(
                                  color: CeladonColors.primary,
                                  shape: BoxShape.circle,
                                ),
                              ),
                              const SizedBox(width: 6),
                              const Text(
                                'MongoDB Live Cluster Active',
                                style: TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.w700,
                                  color: CeladonColors.primary,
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
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildLoadingState() {
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 48),
      alignment: Alignment.center,
      child: Column(
        children: const [
          CircularProgressIndicator(color: CeladonColors.primary),
          SizedBox(height: 16),
          Text(
            'Querying platform cluster databases...',
            style: TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w500,
              color: CeladonColors.textSecondary,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildErrorState() {
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: CeladonColors.error.withValues(alpha: 0.3)),
      ),
      child: Column(
        children: [
          const Icon(Icons.error_outline_rounded, color: CeladonColors.error, size: 36),
          const SizedBox(height: 12),
          Text(
            _errorMessage ?? 'Unable to connect to Super Admin APIs',
            textAlign: TextAlign.center,
            style: const TextStyle(fontSize: 13, color: CeladonColors.textPrimary),
          ),
          const SizedBox(height: 14),
          ElevatedButton.icon(
            onPressed: _loadGlobalData,
            icon: const Icon(Icons.refresh_rounded, size: 16),
            label: const Text('Retry Connection'),
            style: ElevatedButton.styleFrom(
              backgroundColor: CeladonColors.primary,
              foregroundColor: Colors.white,
            ),
          ),
        ],
      ),
    );
  }

  /// Banner allowing Super Admin to switch back to their company workspace
  Widget _buildEmsSwitchBanner() {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: CeladonColors.cardBackground,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: CeladonColors.borderSubtleGreen),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.03),
            blurRadius: 10,
            offset: const Offset(0, 3),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: CeladonColors.softMint,
                  borderRadius: BorderRadius.circular(10),
                ),
                child: const Icon(
                  Icons.business_rounded,
                  color: CeladonColors.primary,
                  size: 19,
                ),
              ),
              const SizedBox(width: 10),
              const Expanded(
                child: Text(
                  'Company Workspace (krish Tech Computer)',
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w800,
                    color: CeladonColors.textPrimary,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          const Text(
            'Switch to your primary company environment to access staff attendance, company tasks, and local department configuration.',
            style: TextStyle(
              fontSize: 12,
              color: CeladonColors.textMuted,
              height: 1.35,
            ),
          ),
          const SizedBox(height: 12),
          ElevatedButton.icon(
            onPressed: _isSwitchingToEms ? null : _handleSwitchToEms,
            icon: _isSwitchingToEms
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
              _isSwitchingToEms
                  ? 'Switching...'
                  : 'Switch to Company Workspace',
              style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700),
            ),
            style: ElevatedButton.styleFrom(
              backgroundColor: CeladonColors.primary,
              foregroundColor: Colors.white,
              elevation: 0,
              padding: const EdgeInsets.symmetric(vertical: 12),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildSuperAdminContent() {
    final activeCompaniesCount = _companies.where((c) => c.isActive).length;
    final totalOwnersCount = _users.where((u) => u.isCompanyAdmin).length;
    final totalStaffCount = _users.where((u) => u.isEmployee).length;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        // 3. 2x2 Platform Overview Metric Cards (100% Dynamic MongoDB Data)
        Row(
          children: [
            Expanded(
              child: _buildMetricTile(
                icon: Icons.corporate_fare_rounded,
                iconBg: CeladonColors.softMint,
                iconColor: CeladonColors.primary,
                count: '${_companies.length}',
                label: 'Total Tenants',
                subtitle: '$activeCompaniesCount Active instances',
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: _buildMetricTile(
                icon: Icons.domain_verification_rounded,
                iconBg: CeladonColors.successLight,
                iconColor: CeladonColors.primary,
                count: '$activeCompaniesCount',
                label: 'Active Tenants',
                subtitle: 'Operational cluster',
              ),
            ),
          ],
        ),
        const SizedBox(height: 12),
        Row(
          children: [
            Expanded(
              child: _buildMetricTile(
                icon: Icons.people_alt_outlined,
                iconBg: CeladonColors.infoLight,
                iconColor: CeladonColors.info,
                count: '${_users.length}',
                label: 'Global Users',
                subtitle: 'Platform-wide accounts',
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: _buildMetricTile(
                icon: Icons.admin_panel_settings_outlined,
                iconBg: CeladonColors.warningLight,
                iconColor: CeladonColors.warning,
                count: '$totalOwnersCount',
                label: 'Owners & Admins',
                subtitle: '$totalStaffCount Staff members',
              ),
            ),
          ],
        ),
        const SizedBox(height: 20),

        // 4. Search Filter Bar
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 2),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: CeladonColors.borderLight),
            boxShadow: const [
              BoxShadow(color: Color(0x062D6A4F), blurRadius: 6, offset: Offset(0, 2)),
            ],
          ),
          child: Row(
            children: [
              const Icon(Icons.search_rounded, color: CeladonColors.textMuted, size: 22),
              const SizedBox(width: 10),
              Expanded(
                child: TextField(
                  controller: _searchController,
                  decoration: InputDecoration(
                    hintText: _selectedSectionIndex == 0
                        ? 'Search companies by name, city, email...'
                        : 'Search platform users by name, role, email...',
                    hintStyle: const TextStyle(fontSize: 13, color: CeladonColors.textMuted),
                    border: InputBorder.none,
                  ),
                  onChanged: (val) => setState(() => _searchQuery = val.trim()),
                ),
              ),
              if (_searchQuery.isNotEmpty)
                IconButton(
                  icon: const Icon(Icons.clear_rounded, size: 18, color: CeladonColors.textMuted),
                  onPressed: () {
                    _searchController.clear();
                    setState(() => _searchQuery = '');
                  },
                ),
            ],
          ),
        ),
        const SizedBox(height: 16),

        // 5. Section Toggle: Companies vs Global Users
        Container(
          padding: const EdgeInsets.all(4),
          decoration: BoxDecoration(
            color: CeladonColors.softMint,
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: CeladonColors.borderLight),
          ),
          child: Row(
            children: [
              Expanded(
                child: InkWell(
                  onTap: () => setState(() => _selectedSectionIndex = 0),
                  borderRadius: BorderRadius.circular(10),
                  child: Container(
                    padding: const EdgeInsets.symmetric(vertical: 10),
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      color: _selectedSectionIndex == 0 ? Colors.white : Colors.transparent,
                      borderRadius: BorderRadius.circular(10),
                      boxShadow: _selectedSectionIndex == 0
                          ? const [BoxShadow(color: Color(0x0A000000), blurRadius: 4)]
                          : null,
                    ),
                    child: Text(
                      'Companies (${_filteredCompanies.length})',
                      style: TextStyle(
                        fontSize: 13,
                        fontWeight: _selectedSectionIndex == 0 ? FontWeight.w800 : FontWeight.w600,
                        color: _selectedSectionIndex == 0 ? CeladonColors.textPrimary : CeladonColors.textSecondary,
                      ),
                    ),
                  ),
                ),
              ),
              Expanded(
                child: InkWell(
                  onTap: () => setState(() => _selectedSectionIndex = 1),
                  borderRadius: BorderRadius.circular(10),
                  child: Container(
                    padding: const EdgeInsets.symmetric(vertical: 10),
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      color: _selectedSectionIndex == 1 ? Colors.white : Colors.transparent,
                      borderRadius: BorderRadius.circular(10),
                      boxShadow: _selectedSectionIndex == 1
                          ? const [BoxShadow(color: Color(0x0A000000), blurRadius: 4)]
                          : null,
                    ),
                    child: Text(
                      'Platform Users (${_filteredUsers.length})',
                      style: TextStyle(
                        fontSize: 13,
                        fontWeight: _selectedSectionIndex == 1 ? FontWeight.w800 : FontWeight.w600,
                        color: _selectedSectionIndex == 1 ? CeladonColors.textPrimary : CeladonColors.textSecondary,
                      ),
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),

        // 6. Content for selected section
        if (_selectedSectionIndex == 0)
          _buildCompaniesList()
        else
          _buildUsersList(),

        const SizedBox(height: 24),

        // 7. Bottom Sign Out Action Card
        if (widget.onLogout != null) ...[
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(18),
              border: Border.all(color: CeladonColors.borderLight),
            ),
            child: Row(
              children: [
                Container(
                  width: 44,
                  height: 44,
                  decoration: BoxDecoration(
                    color: const Color(0xFFFEE2E2),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: const Icon(Icons.logout_rounded, color: Color(0xFFDC4C4C), size: 22),
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: const [
                      Text(
                        'Super Admin Session',
                        style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: CeladonColors.textPrimary),
                      ),
                      Text(
                        'Securely end console session on this device',
                        style: TextStyle(fontSize: 12, color: CeladonColors.textMuted),
                      ),
                    ],
                  ),
                ),
                ElevatedButton(
                  onPressed: _confirmLogout,
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFFDC4C4C),
                    foregroundColor: Colors.white,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                  ),
                  child: const Text('Logout', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13)),
                ),
              ],
            ),
          ),
          const SizedBox(height: 20),
        ],
      ],
    );
  }

  Widget _buildMetricTile({
    required IconData icon,
    required Color iconBg,
    required Color iconColor,
    required String count,
    required String label,
    required String subtitle,
  }) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: CeladonColors.borderLight),
        boxShadow: const [
          BoxShadow(
            color: Color(0x062D6A4F),
            blurRadius: 6,
            offset: Offset(0, 2),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Container(
                width: 38,
                height: 38,
                decoration: BoxDecoration(
                  color: iconBg,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Icon(icon, color: iconColor, size: 20),
              ),
              Text(
                count,
                style: const TextStyle(
                  fontSize: 22,
                  fontWeight: FontWeight.w800,
                  color: CeladonColors.textPrimary,
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Text(
            label,
            style: const TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w700,
              color: CeladonColors.textPrimary,
            ),
          ),
          const SizedBox(height: 2),
          Text(
            subtitle,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(
              fontSize: 11,
              fontWeight: FontWeight.w500,
              color: CeladonColors.textMuted,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildCompaniesList() {
    final list = _filteredCompanies;
    if (list.isEmpty) {
      return Container(
        padding: const EdgeInsets.symmetric(vertical: 36),
        alignment: Alignment.center,
        child: Column(
          children: const [
            Icon(Icons.search_off_rounded, size: 40, color: CeladonColors.textMuted),
            SizedBox(height: 10),
            Text('No tenant companies match your search', style: TextStyle(fontSize: 13, color: CeladonColors.textMuted)),
          ],
        ),
      );
    }

    return ListView.separated(
      shrinkWrap: true,
      physics: const NeverScrollableScrollPhysics(),
      itemCount: list.length,
      separatorBuilder: (_, index) => const SizedBox(height: 10),
      itemBuilder: (ctx, idx) {
        final comp = list[idx];
        return Material(
          color: Colors.white,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(16),
            side: const BorderSide(color: CeladonColors.borderLight),
          ),
          child: ListTile(
            contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            leading: Container(
              width: 44,
              height: 44,
              decoration: BoxDecoration(
                color: CeladonColors.primaryContainer,
                borderRadius: BorderRadius.circular(12),
              ),
              child: Center(
                child: Text(
                  comp.name.isNotEmpty ? comp.name[0].toUpperCase() : 'C',
                  style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: CeladonColors.primary),
                ),
              ),
            ),
            title: Text(
              comp.name,
              style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700, color: CeladonColors.textPrimary),
            ),
            subtitle: Text(
              '${comp.city ?? 'Tamil Nadu'} • Owner: ${comp.ownerName ?? comp.ownerId ?? 'Admin'}',
              style: const TextStyle(fontSize: 12, color: CeladonColors.textSecondary),
            ),
            trailing: Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
              decoration: BoxDecoration(
                color: comp.isActive ? const Color(0xFFDEF7EC) : const Color(0xFFFDE8E8),
                borderRadius: BorderRadius.circular(8),
              ),
              child: Text(
                comp.status.toUpperCase(),
                style: TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.w800,
                  color: comp.isActive ? const Color(0xFF03543F) : const Color(0xFF9B1C1C),
                ),
              ),
            ),
            onTap: () => _showCompanyDetailDialog(comp),
          ),
        );
      },
    );
  }

  Widget _buildUsersList() {
    final list = _filteredUsers;
    if (list.isEmpty) {
      return Container(
        padding: const EdgeInsets.symmetric(vertical: 36),
        alignment: Alignment.center,
        child: Column(
          children: const [
            Icon(Icons.search_off_rounded, size: 40, color: CeladonColors.textMuted),
            SizedBox(height: 10),
            Text('No platform users match your search', style: TextStyle(fontSize: 13, color: CeladonColors.textMuted)),
          ],
        ),
      );
    }

    return ListView.separated(
      shrinkWrap: true,
      physics: const NeverScrollableScrollPhysics(),
      itemCount: list.length,
      separatorBuilder: (_, index) => const SizedBox(height: 8),
      itemBuilder: (ctx, idx) {
        final u = list[idx];
        return Material(
          color: Colors.white,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(16),
            side: const BorderSide(color: CeladonColors.borderLight),
          ),
          child: ListTile(
            contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
            leading: CircleAvatar(
              backgroundColor: CeladonColors.primaryContainer,
              child: Text(
                u.name.isNotEmpty ? u.name[0].toUpperCase() : 'U',
                style: const TextStyle(fontWeight: FontWeight.w700, color: CeladonColors.primary),
              ),
            ),
            title: Text(
              u.name,
              style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700),
            ),
            subtitle: Text(
              '${u.roleDisplayName} • ${u.company ?? 'ReGen Platform'}',
              style: const TextStyle(fontSize: 12, color: CeladonColors.textSecondary),
            ),
            trailing: Text(
              u.role.toUpperCase(),
              style: TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.w700,
                color: u.role == 'owner'
                    ? const Color(0xFFD97706)
                    : u.role == 'param'
                        ? CeladonColors.primary
                        : CeladonColors.textMuted,
              ),
            ),
          ),
        );
      },
    );
  }

  void _showCompanyDetailDialog(CompanyModel company) {
    showModalBottomSheet(
      context: context,
      backgroundColor: Colors.transparent,
      isScrollControlled: true,
      builder: (ctx) => Container(
        padding: const EdgeInsets.all(24),
        decoration: const BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
        ),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Expanded(
                    child: Text(
                      company.name,
                      style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: CeladonColors.textPrimary),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                    decoration: BoxDecoration(
                      color: company.isActive ? const Color(0xFFDEF7EC) : const Color(0xFFFDE8E8),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Text(
                      company.status.toUpperCase(),
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w800,
                        color: company.isActive ? const Color(0xFF03543F) : const Color(0xFF9B1C1C),
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 16),
              _buildDetailRow('Owner', company.ownerName ?? company.ownerId ?? 'N/A'),
              _buildDetailRow('City / Location', company.city ?? 'N/A'),
              _buildDetailRow('Phone', company.phoneNumber ?? 'N/A'),
              _buildDetailRow('Email', company.email ?? 'N/A'),
              _buildDetailRow('Category', company.category?.toUpperCase() ?? 'GENERAL'),
              const SizedBox(height: 16),
            ],
          ),
        ),
      ),
    );
  }

  void _showNotificationsSheet() {
    final myId = widget.user.userId.isNotEmpty ? widget.user.userId : widget.user.id;
    if (myId.isNotEmpty) {
      _notificationService.getUserNotifications(myId).then((notifs) {
        NotificationStore.instance.setFromList(notifs);
      }).catchError((_) {});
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
            final filtered = currentNotifs.where((n) {
            if (_selectedNotificationFilter == 1 && n.read) return false;
            if (_selectedNotificationFilter == 2 && !n.isTask) return false;
            if (_selectedNotificationFilter == 3 && !n.type.contains('leave')) return false;
            return true;
          }).toList();

          final tabs = ['All', 'Unread', 'Tasks', 'Leave'];

          return SizedBox(
            height: MediaQuery.of(context).size.height * 0.85,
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
                        borderRadius: BorderRadius.circular(99),
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      const Text(
                        'Notifications',
                        style: TextStyle(
                          fontSize: 20,
                          fontWeight: FontWeight.w800,
                          color: CeladonColors.textPrimary,
                        ),
                      ),
                      const Spacer(),
                      IconButton(
                        tooltip: 'Mark all as read',
                        icon: const Icon(Icons.done_all_rounded, color: CeladonColors.primary),
                        onPressed: () async {
                          if (myId.isNotEmpty) {
                            await NotificationStore.instance.markAllAsRead(myId);
                            if (mounted) setState(() {});
                            setSheetState(() {});
                          }
                        },
                      ),
                      TextButton.icon(
                        style: TextButton.styleFrom(
                          backgroundColor: CeladonColors.errorLight,
                          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                        ),
                        icon: const Icon(Icons.delete_sweep_rounded, color: CeladonColors.error, size: 16),
                        label: const Text('Clear all', style: TextStyle(color: CeladonColors.error, fontSize: 11.5, fontWeight: FontWeight.w700)),
                        onPressed: () async {
                          if (myId.isNotEmpty) {
                            await NotificationStore.instance.clearAll(myId);
                            if (mounted) setState(() {});
                            setSheetState(() {});
                          }
                        },
                      ),
                      IconButton(
                        icon: const Icon(Icons.close_rounded),
                        onPressed: () => Navigator.pop(ctx),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    child: Row(
                      children: List.generate(tabs.length, (i) {
                        final active = _selectedNotificationFilter == i;
                        return Padding(
                          padding: const EdgeInsets.only(right: 8),
                          child: ChoiceChip(
                            label: Text(tabs[i]),
                            selected: active,
                            selectedColor: CeladonColors.primary,
                            labelStyle: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w700,
                              color: active ? Colors.white : CeladonColors.textPrimary,
                            ),
                            onSelected: (_) => setSheetState(() => _selectedNotificationFilter = i),
                          ),
                        );
                      }),
                    ),
                  ),
                  const SizedBox(height: 12),
                  Expanded(
                    child: filtered.isEmpty
                        ? const Center(
                            child: Text(
                              'No notifications in this category.',
                              style: TextStyle(fontSize: 13, color: Color(0xFF64748B)),
                            ),
                          )
                        : ListView.separated(
                            itemCount: filtered.length,
                            separatorBuilder: (_, _) => const SizedBox(height: 8),
                            itemBuilder: (_, i) {
                              final notif = filtered[i];
                              IconData icon = Icons.notifications_active_outlined;
                              if (notif.isCall) {
                                icon = notif.type == 'video_call'
                                    ? Icons.videocam_rounded
                                    : Icons.phone_in_talk_rounded;
                              } else if (notif.isMeeting) {
                                icon = Icons.groups_rounded;
                              } else if (notif.type == 'voice_message') {
                                icon = Icons.mic_rounded;
                              } else if (notif.isMessenger) {
                                icon = Icons.chat_bubble_rounded;
                              } else if (notif.isTask) {
                                icon = Icons.assignment_rounded;
                              } else if (notif.isAttendance) {
                                icon = Icons.event_available_rounded;
                              }

                              return Dismissible(
                                key: Key(notif.id),
                                direction: DismissDirection.horizontal,
                                background: Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 16),
                                  decoration: BoxDecoration(
                                    color: CeladonColors.error,
                                    borderRadius: BorderRadius.circular(14),
                                  ),
                                  alignment: Alignment.centerLeft,
                                  child: const Row(
                                    children: [
                                      Icon(Icons.delete_outline_rounded, color: Colors.white, size: 20),
                                      SizedBox(width: 8),
                                      Text('Dismiss', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 12)),
                                    ],
                                  ),
                                ),
                                secondaryBackground: Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 16),
                                  decoration: BoxDecoration(
                                    color: CeladonColors.error,
                                    borderRadius: BorderRadius.circular(14),
                                  ),
                                  alignment: Alignment.centerRight,
                                  child: const Row(
                                    mainAxisAlignment: MainAxisAlignment.end,
                                    children: [
                                      Text('Dismiss', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 12)),
                                      SizedBox(width: 8),
                                      Icon(Icons.delete_outline_rounded, color: Colors.white, size: 20),
                                    ],
                                  ),
                                ),
                                onDismissed: (_) {
                                  NotificationStore.instance.deleteNotification(notif.id);
                                  if (mounted) setState(() {});
                                  setSheetState(() {});
                                },
                                child: Material(
                                  color: notif.read ? Colors.white : CeladonColors.softMint,
                                  shape: RoundedRectangleBorder(
                                    borderRadius: BorderRadius.circular(14),
                                    side: const BorderSide(color: CeladonColors.border),
                                  ),
                                  child: ListTile(
                                    leading: CircleAvatar(
                                      backgroundColor: CeladonColors.primary.withValues(alpha: 0.12),
                                      child: Icon(icon, color: CeladonColors.primary, size: 19),
                                    ),
                                    title: Text(
                                      notif.title,
                                      style: const TextStyle(
                                        fontWeight: FontWeight.w700,
                                        fontSize: 13.5,
                                      ),
                                    ),
                                    subtitle: Text(
                                      notif.message,
                                      maxLines: 2,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(fontSize: 12),
                                    ),
                                    trailing: IconButton(
                                      icon: const Icon(Icons.close_rounded, size: 16, color: CeladonColors.textMuted),
                                      tooltip: 'Dismiss',
                                      onPressed: () {
                                        NotificationStore.instance.deleteNotification(notif.id);
                                        if (mounted) setState(() {});
                                        setSheetState(() {});
                                      },
                                    ),
                                    onTap: () {
                                      NotificationStore.instance.markAsRead(notif);
                                      if (mounted) setState(() {});
                                      Navigator.pop(ctx);
                                      if (notif.isMessenger ||
                                          notif.isTask ||
                                          notif.type.toLowerCase().contains('leave') ||
                                          notif.type.toLowerCase().contains('payroll') ||
                                          notif.type.toLowerCase().contains('attendance')) {
                                        DashboardNavigation.handleNotificationTap(
                                          notif.toJson(),
                                        );
                                      }
                                    },
                                  ),
                                ),
                              );
                            },
                          ),
                  ),
                ],
              ),
            ),
          );
        },
        ),
      ),
    );
  }

  Widget _buildDetailRow(String label, String value) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(label, style: const TextStyle(fontSize: 13, color: CeladonColors.textSecondary)),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              value,
              textAlign: TextAlign.end,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: CeladonColors.textPrimary),
            ),
          ),
        ],
      ),
    );
  }
}
