import 'package:flutter/material.dart';
import '../../../app/app_config.dart';
import '../../../core/network/connectivity_service.dart';
import '../../../core/theme/celadon_colors.dart';
import '../../../core/widgets/server_connection_dialog.dart';
import '../../dashboard/presentation/dashboard_screen.dart';
import '../data/auth_service.dart';
import 'auth_controller.dart';
import 'auth_ui_components.dart';
import 'company_registration_view.dart';
import 'forgot_password_view.dart';

/// ReGen Enterprise Authentication Entry
///
/// Hosts:
/// 1. Initial Portal Selection Screen (Company Portal / Employee Portal)
/// 2. Company Portal Login Screen
/// 3. Employee Portal Login Screen
class LoginScreen extends StatefulWidget {
  final AuthController? controller;
  final String? initialErrorMessage;

  const LoginScreen({super.key, this.controller, this.initialErrorMessage});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _formKey = GlobalKey<FormState>();
  final _usernameController = TextEditingController();
  final _passwordController = TextEditingController();

  late final AuthController _authController;
  bool _obscurePassword = true;
  bool _rememberMe = true;
  String? _selectedPortal; // null = portal selection, 'company' | 'employee'

  @override
  void initState() {
    super.initState();
    AppConfig.baseUrlNotifier.addListener(_onBaseUrlChanged);
    AppConfig.resolveBestBackend();
    _authController = widget.controller ?? AuthController();
    if (widget.initialErrorMessage != null &&
        widget.initialErrorMessage!.isNotEmpty) {
      _authController.setError(widget.initialErrorMessage!);
    }
    _authController.addListener(_onAuthStateChanged);
  }

  void _onBaseUrlChanged() {
    if (mounted) setState(() {});
  }

  void _onAuthStateChanged() {
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    AppConfig.baseUrlNotifier.removeListener(_onBaseUrlChanged);
    _authController.removeListener(_onAuthStateChanged);
    _usernameController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  Future<void> _handleLogin() async {
    if (_authController.isLoading) return;
    _authController.clearError();

    if (!_formKey.currentState!.validate()) {
      return;
    }

    if (!ConnectivityService.instance.online) {
      final reachable = await ConnectivityService.instance.checkBackendReachability();
      if (!reachable && mounted) {
        ScaffoldMessenger.of(context)
          ..hideCurrentSnackBar()
          ..showSnackBar(
            const SnackBar(
              content: Text('Internet connection is required to sign in.'),
              behavior: SnackBarBehavior.floating,
            ),
          );
        return;
      }
    }

    final success = await _authController.login(
      username: _usernameController.text.trim(),
      password: _passwordController.text,
      portal: _selectedPortal ?? 'company',
    );

    if (success && mounted) {
      final user = _authController.currentUser!;
      final effectiveUid = user.userId.isNotEmpty ? user.userId : user.id;
      Navigator.of(context).pushAndRemoveUntil(
        MaterialPageRoute(
          builder: (_) => DashboardScreen(
            key: ValueKey('dashboard_${effectiveUid}_${user.role}_${user.token.hashCode}'),
            user: user,
            onLogout: () async {
              await _authController.logout();
            },
          ),
        ),
        (route) => false,
      );
    }
  }

  void _selectPortal(String portal) {
    _authController.clearError();
    setState(() {
      _selectedPortal = portal;
      _usernameController.clear();
      _passwordController.clear();
    });
  }

  Future<void> _showServerUrlDialog() async {
    final saved = await showServerConnectionDialog(
      context,
      isAuthenticatedSession: false,
    );
    if (saved && mounted) {
      setState(() {});
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Server set to ${AppConfig.serverDisplayName} (${AppConfig.activeBaseUrl})'),
          backgroundColor: AuthPalette.primary,
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final isPortalSelection = _selectedPortal == null;
    final isEmployee = _selectedPortal == 'employee';

    return Scaffold(
      backgroundColor: AuthPalette.background,
      body: AuthWaveBackground(
        child: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 430),
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    // Brand Header
                    AnimatedSwitcher(
                      duration: const Duration(milliseconds: 240),
                      switchInCurve: Curves.easeOut,
                      switchOutCurve: Curves.easeIn,
                      child: isPortalSelection
                          ? ReGenBrandHeader(
                              key: const ValueKey('header_portal'),
                              title: 'ReGen',
                              tagline: 'Your Workplace. Connected.',
                              subtitle: 'Choose your portal to continue',
                              logoSize: 68,
                              onLogoLongPress: _showServerUrlDialog,
                            )
                          : ReGenBrandHeader(
                              key: ValueKey('header_${_selectedPortal!}'),
                              title: 'Welcome Back',
                              subtitle: isEmployee
                                  ? 'Employee Portal · Your Workplace Access'
                                  : 'Company Portal · Owners & Administrators',
                              logoSize: 54,
                              onLogoLongPress: _showServerUrlDialog,
                            ),
                    ),
                    const SizedBox(height: 22),

                    // Main Content with Fade + Slide Transition
                    AnimatedSwitcher(
                      duration: const Duration(milliseconds: 260),
                      switchInCurve: Curves.easeOutCubic,
                      switchOutCurve: Curves.easeInCubic,
                      transitionBuilder: (child, anim) => FadeTransition(
                        opacity: anim,
                        child: SlideTransition(
                          position: Tween<Offset>(
                            begin: const Offset(0, 0.04),
                            end: Offset.zero,
                          ).animate(anim),
                          child: child,
                        ),
                      ),
                      child: isPortalSelection
                          ? _buildPortalSelectionBody()
                          : _buildLoginCard(isEmployee: isEmployee),
                    ),

                    const SizedBox(height: 18),
                    AuthEnvironmentIndicator(onTap: _showServerUrlDialog),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildPortalSelectionBody() {
    return Column(
      key: const ValueKey('portal_selection_body'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (_authController.errorMessage != null) ...[
          _buildErrorBanner(),
          const SizedBox(height: 14),
        ],
        PortalSelectionCard(
          icon: Icons.business_rounded,
          title: 'Company Portal',
          description: 'Manage your organisation, team and workplace.',
          roleLabel: 'Owners & Administrators',
          onTap: () => _selectPortal('company'),
        ),
        const SizedBox(height: 14),
        PortalSelectionCard(
          icon: Icons.badge_outlined,
          title: 'Employee Portal',
          description: 'Access your tasks, attendance and workplace.',
          roleLabel: 'Employees',
          onTap: () => _selectPortal('employee'),
        ),
      ],
    );
  }

  Widget _buildLoginCard({required bool isEmployee}) {
    return Container(
      key: ValueKey('login_card_${_selectedPortal ?? 'company'}'),
      padding: const EdgeInsets.all(22),
      decoration: BoxDecoration(
        color: AuthPalette.cardBg,
        borderRadius: BorderRadius.circular(22),
        border: Border.all(color: AuthPalette.border),
        boxShadow: const [
          BoxShadow(
            color: Color(0x0F075B43),
            blurRadius: 22,
            offset: Offset(0, 8),
          ),
        ],
      ),
      child: Form(
        key: _formKey,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (_authController.errorMessage != null) ...[
              _buildErrorBanner(),
              const SizedBox(height: 16),
            ],

            AuthInputField(
              controller: _usernameController,
              labelText: isEmployee ? 'Employee Email' : 'Company Email',
              hintText: isEmployee ? 'employee@company.com' : 'owner@company.com',
              prefixIcon: Icons.mail_outline_rounded,
              keyboardType: TextInputType.emailAddress,
              textInputAction: TextInputAction.next,
              autofillHints: const [AutofillHints.email, AutofillHints.username],
              enabled: !_authController.isLoading,
              validator: (value) {
                final v = (value ?? '').trim();
                if (v.isEmpty) {
                  return isEmployee
                      ? 'Please enter your employee email'
                      : 'Please enter your company email';
                }
                if (isEmployee && !v.contains('@')) {
                  return 'Please enter a valid employee email address';
                }
                return null;
              },
            ),
            const SizedBox(height: 14),

            AuthInputField(
              controller: _passwordController,
              labelText: 'Password',
              hintText: 'Enter your password',
              prefixIcon: Icons.lock_outline_rounded,
              obscureText: _obscurePassword,
              textInputAction: TextInputAction.done,
              autofillHints: const [AutofillHints.password],
              enabled: !_authController.isLoading,
              onSubmitted: (_) => _handleLogin(),
              suffixIcon: IconButton(
                icon: Icon(
                  _obscurePassword
                      ? Icons.visibility_off_outlined
                      : Icons.visibility_outlined,
                  size: 20,
                  color: const Color(0xFF405B50),
                ),
                onPressed: () => setState(() => _obscurePassword = !_obscurePassword),
              ),
              validator: (value) {
                if (value == null || value.isEmpty) {
                  return 'Please enter your password';
                }
                return null;
              },
            ),
            const SizedBox(height: 12),

            // Remember Me & Forgot Password
            Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              runSpacing: 6,
              children: [
                InkWell(
                  onTap: () => setState(() => _rememberMe = !_rememberMe),
                  borderRadius: BorderRadius.circular(8),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      SizedBox(
                        width: 22,
                        height: 22,
                        child: Checkbox(
                          value: _rememberMe,
                          activeColor: AuthPalette.primary,
                          checkColor: Colors.white,
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(5)),
                          side: const BorderSide(color: AuthPalette.border, width: 1.4),
                          onChanged: (val) => setState(() => _rememberMe = val ?? true),
                        ),
                      ),
                      const SizedBox(width: 7),
                      const Text(
                        'Remember me',
                        style: TextStyle(
                          fontSize: 12.5,
                          fontWeight: FontWeight.w600,
                          color: AuthPalette.textSecondary,
                        ),
                      ),
                    ],
                  ),
                ),
                TextButton(
                  onPressed: _authController.isLoading
                      ? null
                      : () async {
                          final portal = _selectedPortal ?? 'company';
                          final updatedEmail = await Navigator.of(context).push<String>(
                            _buildSlideRoute(
                              ForgotPasswordView(
                                authService: AuthService(),
                                portal: portal,
                                initialEmail: _usernameController.text.contains('@')
                                    ? _usernameController.text.trim()
                                    : '',
                              ),
                            ),
                          );
                          if (updatedEmail != null && updatedEmail.isNotEmpty && mounted) {
                            setState(() {
                              _usernameController.text = updatedEmail;
                              _passwordController.clear();
                            });
                          }
                        },
                  style: TextButton.styleFrom(
                    padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 2),
                    minimumSize: Size.zero,
                    tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                  ),
                  child: const Text(
                    'Forgot Password?',
                    style: TextStyle(
                      fontSize: 12.5,
                      fontWeight: FontWeight.w700,
                      color: AuthPalette.primary,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 18),

            AuthPrimaryButton(
              label: 'Sign In',
              trailingIcon: Icons.arrow_forward_rounded,
              isLoading: _authController.isLoading,
              onPressed: _handleLogin,
            ),

            if (!isEmployee) ...[
              const SizedBox(height: 12),
              AuthSecondaryButton(
                label: 'Register Your Company',
                icon: Icons.add_business_outlined,
                onPressed: _authController.isLoading
                    ? null
                    : () async {
                        final registeredEmail = await Navigator.of(context).push<String>(
                          _buildSlideRoute(
                            CompanyRegistrationView(authService: AuthService()),
                          ),
                        );
                        if (registeredEmail != null && registeredEmail.isNotEmpty && mounted) {
                          setState(() {
                            _usernameController.text = registeredEmail;
                            _passwordController.clear();
                          });
                        }
                      },
              ),
            ],

            const SizedBox(height: 12),
            TextButton.icon(
              onPressed: _authController.isLoading
                  ? null
                  : () {
                      _authController.clearError();
                      setState(() => _selectedPortal = null);
                    },
              icon: const Icon(Icons.swap_horiz_rounded, size: 17, color: AuthPalette.textSecondary),
              label: const Text(
                'Switch Portal',
                style: TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                  color: AuthPalette.textSecondary,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildErrorBanner() {
    final msg = _authController.errorMessage ?? '';
    final isNetworkError = msg.contains('Cannot reach') ||
        msg.contains('Network connection error') ||
        msg.contains('SocketException') ||
        msg.contains('Company server is unavailable') ||
        msg.contains('192.168.');

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
      decoration: BoxDecoration(
        color: const Color(0xFFFEF2F2),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: AuthPalette.error.withValues(alpha: 0.7)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Padding(
                padding: EdgeInsets.only(top: 1),
                child: Icon(Icons.error_outline_rounded, size: 18, color: AuthPalette.error),
              ),
              const SizedBox(width: 9),
              Expanded(
                child: Text(
                  msg,
                  style: const TextStyle(
                    fontSize: 12.5,
                    color: AuthPalette.error,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
            ],
          ),
          if (isNetworkError) ...[
            const SizedBox(height: 8),
            Wrap(
              alignment: WrapAlignment.end,
              spacing: 8,
              runSpacing: 6,
              children: [
                if (AppConfig.isCompanyServer)
                  InkWell(
                    onTap: () async {
                      _authController.clearError();
                      final res = await AppConfig.verifyProductionHealth();
                      if (!mounted) return;
                      if (!res.ok) _authController.setError(res.message);
                    },
                    borderRadius: BorderRadius.circular(8),
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                      decoration: BoxDecoration(
                        color: const Color(0xFFECFDF3),
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(color: AuthPalette.primary.withValues(alpha: 0.3)),
                      ),
                      child: const Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(Icons.refresh_rounded, size: 14, color: AuthPalette.primary),
                          SizedBox(width: 4),
                          Text(
                            'Retry',
                            style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700, color: AuthPalette.primary),
                          ),
                        ],
                      ),
                    ),
                  ),
                InkWell(
                  onTap: _showServerUrlDialog,
                  borderRadius: BorderRadius.circular(8),
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                    decoration: BoxDecoration(
                      color: CeladonColors.primaryLight,
                      borderRadius: BorderRadius.circular(8),
                      border: Border.all(color: AuthPalette.primary.withValues(alpha: 0.3)),
                    ),
                    child: const Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(Icons.settings_ethernet_rounded, size: 14, color: AuthPalette.primary),
                        SizedBox(width: 5),
                        Text(
                          'Switch Server',
                          style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700, color: AuthPalette.primary),
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }

  PageRoute<T> _buildSlideRoute<T>(Widget page) {
    return PageRouteBuilder<T>(
      pageBuilder: (_, _, _) => page,
      transitionDuration: const Duration(milliseconds: 240),
      transitionsBuilder: (_, animation, _, child) {
        final curved = CurvedAnimation(parent: animation, curve: Curves.easeOutCubic);
        return FadeTransition(
          opacity: curved,
          child: SlideTransition(
            position: Tween<Offset>(begin: const Offset(0.05, 0), end: Offset.zero).animate(curved),
            child: child,
          ),
        );
      },
    );
  }
}
