import 'dart:async';
import 'package:flutter/material.dart';
import '../data/auth_service.dart';
import 'auth_ui_components.dart';

class ForgotPasswordView extends StatefulWidget {
  final AuthService authService;
  final String portal; // 'company' | 'employee'
  final String initialEmail;

  const ForgotPasswordView({
    super.key,
    required this.authService,
    required this.portal,
    this.initialEmail = '',
  });

  @override
  State<ForgotPasswordView> createState() => _ForgotPasswordViewState();
}

class _ForgotPasswordViewState extends State<ForgotPasswordView> {
  final _emailCtrl = TextEditingController();
  final _otpCtrl = TextEditingController();
  final _passCtrl = TextEditingController();
  final _confirmCtrl = TextEditingController();

  int _step = 0; // 0: email, 1: otp, 2: new password
  bool _busy = false;
  bool _obscurePass = true;
  bool _obscureConfirm = true;
  int _cooldown = 0;
  Timer? _timer;
  String _verificationToken = '';
  String? _error;

  @override
  void initState() {
    super.initState();
    _emailCtrl.text = widget.initialEmail;
  }

  @override
  void dispose() {
    _timer?.cancel();
    _emailCtrl.dispose();
    _otpCtrl.dispose();
    _passCtrl.dispose();
    _confirmCtrl.dispose();
    super.dispose();
  }

  void _startCooldown(int sec) {
    _timer?.cancel();
    setState(() => _cooldown = sec);
    _timer = Timer.periodic(const Duration(seconds: 1), (t) {
      if (!mounted) {
        t.cancel();
        return;
      }
      if (_cooldown <= 1) {
        t.cancel();
        setState(() => _cooldown = 0);
      } else {
        setState(() => _cooldown--);
      }
    });
  }

  Future<void> _sendOtp() async {
    final email = _emailCtrl.text.trim().toLowerCase();
    if (!email.contains('@')) {
      setState(() => _error = 'Please enter your registered email address.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final res = await widget.authService.forgotPasswordSendOtp(
        email: email,
        portal: widget.portal,
      );
      if (!mounted) return;
      setState(() => _step = 1);
      _startCooldown((res['cooldownSeconds'] as num?)?.toInt() ?? 60);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Verification OTP sent to your registered email'),
          backgroundColor: AuthPalette.primary,
        ),
      );
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _verifyOtp() async {
    if (_otpCtrl.text.trim().length != 6) {
      setState(() => _error = 'Please enter the 6-digit OTP.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final res = await widget.authService.forgotPasswordVerifyOtp(
        email: _emailCtrl.text.trim().toLowerCase(),
        portal: widget.portal,
        otp: _otpCtrl.text.trim(),
      );
      if (!mounted) return;
      setState(() {
        _verificationToken = res['verificationToken']?.toString() ?? '';
        _step = 2;
      });
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _resetPassword() async {
    if (_passCtrl.text.length < 6) {
      setState(() => _error = 'Password must be at least 6 characters.');
      return;
    }
    if (_passCtrl.text != _confirmCtrl.text) {
      setState(() => _error = 'Passwords do not match.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.authService.forgotPasswordReset(
        email: _emailCtrl.text.trim().toLowerCase(),
        portal: widget.portal,
        verificationToken: _verificationToken,
        newPassword: _passCtrl.text,
        confirmPassword: _confirmCtrl.text,
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Password updated! Please sign in.'),
          backgroundColor: AuthPalette.success,
        ),
      );
      Navigator.of(context).pop(_emailCtrl.text.trim().toLowerCase());
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final portalLabel = widget.portal == 'employee' ? 'Employee Portal' : 'Company Portal';

    return Scaffold(
      backgroundColor: AuthPalette.background,
      body: AuthWaveBackground(
        child: SafeArea(
          child: Column(
            children: [
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                child: Row(
                  children: [
                    Material(
                      color: Colors.white,
                      shape: const CircleBorder(),
                      elevation: 1,
                      child: IconButton(
                        onPressed: () => Navigator.of(context).pop(),
                        icon: const Icon(Icons.arrow_back_rounded, color: AuthPalette.textPrimary),
                        tooltip: 'Back',
                      ),
                    ),
                    const Spacer(),
                  ],
                ),
              ),
              Expanded(
                child: SingleChildScrollView(
                  keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
                  padding: const EdgeInsets.fromLTRB(20, 4, 20, 24),
                  child: Center(
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(maxWidth: 430),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          ReGenBrandHeader(
                            title: 'Reset Your Password',
                            subtitle: '$portalLabel · We\'ll send a verification code to your registered email.',
                            logoSize: 52,
                          ),
                          const SizedBox(height: 20),

                          Container(
                            padding: const EdgeInsets.all(22),
                            decoration: BoxDecoration(
                              color: AuthPalette.cardBg,
                              borderRadius: BorderRadius.circular(22),
                              border: Border.all(color: AuthPalette.border),
                              boxShadow: const [
                                BoxShadow(
                                  color: Color(0x0F075B43),
                                  blurRadius: 20,
                                  offset: Offset(0, 8),
                                ),
                              ],
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                // Step Progress Bar
                                Row(
                                  children: [
                                    _buildStepPill(0, 'Email'),
                                    const SizedBox(width: 6),
                                    _buildStepPill(1, 'Verify OTP'),
                                    const SizedBox(width: 6),
                                    _buildStepPill(2, 'New Password'),
                                  ],
                                ),
                                const SizedBox(height: 18),

                                if (_error != null) ...[
                                  VerificationStatusIndicator(
                                    verified: false,
                                    isError: true,
                                    message: _error!,
                                  ),
                                  const SizedBox(height: 14),
                                ],

                                if (_step == 0) ...[
                                  AuthInputField(
                                    controller: _emailCtrl,
                                    labelText: 'Registered Email Address',
                                    hintText: 'name@company.com',
                                    prefixIcon: Icons.email_outlined,
                                    keyboardType: TextInputType.emailAddress,
                                    autofillHints: const [AutofillHints.email],
                                  ),
                                  const SizedBox(height: 18),
                                  AuthPrimaryButton(
                                    label: 'Send OTP',
                                    trailingIcon: Icons.arrow_forward_rounded,
                                    isLoading: _busy,
                                    onPressed: _sendOtp,
                                  ),
                                ] else if (_step == 1) ...[
                                  VerificationStatusIndicator(
                                    verified: false,
                                    message: 'Code sent to ${_emailCtrl.text.trim().toLowerCase()} (expires in 10m).',
                                  ),
                                  const SizedBox(height: 14),
                                  AuthInputField(
                                    controller: _otpCtrl,
                                    labelText: 'Enter 6-Digit OTP',
                                    hintText: '123456',
                                    prefixIcon: Icons.pin_outlined,
                                    keyboardType: TextInputType.number,
                                    maxLength: 6,
                                  ),
                                  const SizedBox(height: 16),
                                  AuthPrimaryButton(
                                    label: 'Verify OTP',
                                    trailingIcon: Icons.check_circle_outline_rounded,
                                    isLoading: _busy,
                                    onPressed: _verifyOtp,
                                  ),
                                  const SizedBox(height: 10),
                                  AuthSecondaryButton(
                                    label: _cooldown > 0 ? 'Resend OTP in ${_cooldown}s' : 'Resend OTP',
                                    onPressed: (_busy || _cooldown > 0) ? null : _sendOtp,
                                  ),
                                ] else ...[
                                  const VerificationStatusIndicator(
                                    verified: true,
                                    message: 'OTP verified. Create your new password below.',
                                  ),
                                  const SizedBox(height: 14),
                                  AuthInputField(
                                    controller: _passCtrl,
                                    labelText: 'New Password',
                                    hintText: 'Minimum 6 characters',
                                    prefixIcon: Icons.lock_outline_rounded,
                                    obscureText: _obscurePass,
                                    suffixIcon: IconButton(
                                      icon: Icon(
                                        _obscurePass ? Icons.visibility_off_outlined : Icons.visibility_outlined,
                                        size: 20,
                                        color: AuthPalette.textSecondary,
                                      ),
                                      onPressed: () => setState(() => _obscurePass = !_obscurePass),
                                    ),
                                  ),
                                  const SizedBox(height: 12),
                                  AuthInputField(
                                    controller: _confirmCtrl,
                                    labelText: 'Confirm Password',
                                    hintText: 'Re-enter new password',
                                    prefixIcon: Icons.lock_outline_rounded,
                                    obscureText: _obscureConfirm,
                                    suffixIcon: IconButton(
                                      icon: Icon(
                                        _obscureConfirm ? Icons.visibility_off_outlined : Icons.visibility_outlined,
                                        size: 20,
                                        color: AuthPalette.textSecondary,
                                      ),
                                      onPressed: () => setState(() => _obscureConfirm = !_obscureConfirm),
                                    ),
                                  ),
                                  const SizedBox(height: 18),
                                  AuthPrimaryButton(
                                    label: 'Reset Password',
                                    trailingIcon: Icons.check_rounded,
                                    isLoading: _busy,
                                    onPressed: _resetPassword,
                                  ),
                                ],
                              ],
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
    );
  }

  Widget _buildStepPill(int index, String label) {
    final active = _step == index;
    final done = _step > index;
    final bg = done
        ? AuthPalette.success.withValues(alpha: 0.14)
        : (active ? AuthPalette.primary : AuthPalette.inputBg);
    final fg = done
        ? AuthPalette.success
        : (active ? Colors.white : AuthPalette.textSecondary);

    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 7, horizontal: 6),
        decoration: BoxDecoration(
          color: bg,
          borderRadius: BorderRadius.circular(10),
          border: Border.all(
            color: active ? AuthPalette.primary : AuthPalette.border,
          ),
        ),
        child: Text(
          label,
          textAlign: TextAlign.center,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: fg),
        ),
      ),
    );
  }
}
