import 'package:flutter/material.dart';
import '../../../app/app_config.dart';
import '../../../core/storage/session_storage.dart';
import '../../../core/theme/celadon_colors.dart';
import '../../../core/widgets/botanical_background.dart';
import '../../../core/widgets/brand_logo.dart';
import '../../auth/data/user_model.dart';
import '../../auth/presentation/login_screen.dart';
import '../../dashboard/presentation/dashboard_screen.dart';
import '../../messenger/data/communication_coordinator.dart';

/// ReGen Premium Celadon Splash Screen
///
/// Matches Screen 1 of the official UI specification:
/// - Official ReGen brand emblem
/// - Subtitle: "Staff & Employee Management"
/// - Tagline: "People • Process • Performance"
/// - Bottom loading bar pill
class SplashScreen extends StatefulWidget {
  final VoidCallback? onInitializationComplete;

  const SplashScreen({super.key, this.onInitializationComplete});

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen>
    with SingleTickerProviderStateMixin {
  late final AnimationController _animController;
  late final Animation<double> _fadeAnimation;
  late final Animation<double> _scaleAnimation;
  late final Animation<double> _progressAnimation;

  @override
  void initState() {
    super.initState();
    _animController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1400),
    );

    _fadeAnimation = CurvedAnimation(
      parent: _animController,
      curve: Curves.easeOut,
    );

    _scaleAnimation = Tween<double>(begin: 0.85, end: 1.0).animate(
      CurvedAnimation(
        parent: _animController,
        curve: Curves.easeOutBack,
      ),
    );

    _progressAnimation = Tween<double>(begin: 0.1, end: 1.0).animate(
      CurvedAnimation(
        parent: _animController,
        curve: Curves.easeInOut,
      ),
    );

    _animController.forward();
    _checkInitialRoute();
  }

  Future<void> _checkInitialRoute() async {
    await AppConfig.initCustomUrl(autoProbe: false);

    if (widget.onInitializationComplete == null && AppConfig.isCompanyServer) {
      final prodHealth = await AppConfig.verifyProductionHealth();
      if (!prodHealth.ok) {
        _routeAfterSplash(null, initialError: prodHealth.message);
        return;
      }
    }

    final savedUser = await SessionStorage.getUserSession();

    if (savedUser != null && savedUser.token.isNotEmpty) {
      // 1. Ensure the session was issued by the currently selected backend.
      await AppConfig.ensureReadyForRequest();
      final matchesServer = await SessionStorage.isSessionValidForCurrentServer();
      if (!matchesServer) {
        await CommunicationCoordinator.instance.shutdownOnLogout();
        await SessionStorage.clearSession();
        _routeAfterSplash(null);
        return;
      }

      // 2. Validate the JWT with the backend before allowing home-page access.
      //    This rejects: expired tokens, revoked tokens, deleted-user tokens,
      //    tokens restored by Android Auto Backup, and tokens issued by a different
      //    backend instance.
      final isBackendValid = await SessionStorage.validateTokenWithBackend();
      if (!isBackendValid) {
        await CommunicationCoordinator.instance.shutdownOnLogout();
        await SessionStorage.clearSession();
        _routeAfterSplash(null);
        return;
      }

      _routeAfterSplash(savedUser);
      return;
    }

    // No saved session: navigate straight to LoginScreen without blocking on LAN probe.
    AppConfig.resolveBestBackend();
    _routeAfterSplash(null);
  }

  void _routeAfterSplash(UserModel? savedUser, {String? initialError}) {
    if (!mounted) return;

    if (widget.onInitializationComplete != null) {
      if (_animController.isAnimating) _animController.stop();
      widget.onInitializationComplete!();
      return;
    }

    if (_animController.isAnimating) {
      _animController.stop();
    }

    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      if (savedUser != null && savedUser.token.isNotEmpty) {
        final effectiveUid = savedUser.userId.isNotEmpty ? savedUser.userId : savedUser.id;
        Navigator.of(context).pushAndRemoveUntil(
          MaterialPageRoute(
            builder: (_) => DashboardScreen(
              key: ValueKey('dashboard_${effectiveUid}_${savedUser.role}_${savedUser.token.hashCode}'),
              user: savedUser,
              onLogout: () async {
                await CommunicationCoordinator.instance.shutdownOnLogout();
                await SessionStorage.clearSession();
              },
            ),
          ),
          (route) => false,
        );
      } else {
        Navigator.of(context).pushAndRemoveUntil(
          MaterialPageRoute(
            builder: (_) => LoginScreen(initialErrorMessage: initialError),
          ),
          (route) => false,
        );
      }
    });
  }

  @override
  void dispose() {
    if (_animController.isAnimating) {
      _animController.stop();
    }
    _animController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: BotanicalBackground(
        showLeaves: true,
        child: SafeArea(
          child: Column(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              const SizedBox(height: 40),

              // Center Logo & Brand Identity
              Center(
                child: FadeTransition(
                  opacity: _fadeAnimation,
                  child: ScaleTransition(
                    scale: _scaleAnimation,
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        // Official ReGen Logo
                        const BrandLogo(
                          size: 110,
                          borderRadius: 28,
                          backgroundColor: CeladonColors.primary,
                        ),
                        const SizedBox(height: 18),

                        // Title: ReGen
                        const Text(
                          'ReGen',
                          style: TextStyle(
                            fontSize: 32,
                            fontWeight: FontWeight.w800,
                            letterSpacing: -0.5,
                            color: CeladonColors.textPrimary,
                          ),
                        ),
                        const SizedBox(height: 8),

                        // Subtitle matching reference: "Staff & Employee Management"
                        const Text(
                          'Staff & Employee\nManagement',
                          textAlign: TextAlign.center,
                          style: TextStyle(
                            fontSize: 15,
                            fontWeight: FontWeight.w600,
                            color: CeladonColors.textSecondary,
                            height: 1.35,
                            letterSpacing: 0.2,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),

              // Bottom Section: Tagline & Progress Bar
              Padding(
                padding: const EdgeInsets.only(bottom: 32),
                child: Column(
                  children: [
                    const Text(
                      'People\nProcess\nPerformance',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w500,
                        color: CeladonColors.textSecondary,
                        letterSpacing: 0.4,
                        height: 1.4,
                      ),
                    ),
                    const SizedBox(height: 20),

                    // Thin loading bar pill matching reference
                    AnimatedBuilder(
                      animation: _progressAnimation,
                      builder: (context, child) {
                        return Container(
                          width: 120,
                          height: 4,
                          decoration: BoxDecoration(
                            color: CeladonColors.border,
                            borderRadius: BorderRadius.circular(10),
                          ),
                          alignment: Alignment.centerLeft,
                          child: Container(
                            width: 120 * _progressAnimation.value,
                            height: 4,
                            decoration: BoxDecoration(
                              color: CeladonColors.primary,
                              borderRadius: BorderRadius.circular(10),
                            ),
                          ),
                        );
                      },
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
}
