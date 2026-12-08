import 'dart:async';
import 'package:flutter/material.dart';
import '../data/auth_service.dart';
import 'auth_ui_components.dart';

class CompanyRegistrationView extends StatefulWidget {
  final AuthService authService;
  const CompanyRegistrationView({super.key, required this.authService});

  @override
  State<CompanyRegistrationView> createState() => _CompanyRegistrationViewState();
}

class _CompanyRegistrationViewState extends State<CompanyRegistrationView> {
  final _formKey = GlobalKey<FormState>();
  final _nameCtrl = TextEditingController();
  final _addressCtrl = TextEditingController();
  final _mobileCtrl = TextEditingController();
  final _emailCtrl = TextEditingController();
  final _otpCtrl = TextEditingController();
  final _gstCtrl = TextEditingController();
  final _passCtrl = TextEditingController();
  final _confirmCtrl = TextEditingController();

  bool _otpSent = false;
  bool _otpBusy = false;
  int _cooldown = 0;
  Timer? _cooldownTimer;
  String _verificationToken = '';

  bool _gstBusy = false;
  bool _gstVerified = false;
  String _gstLegalName = '';
  String _gstStatusMsg = '';

  bool _obscurePass = true;
  bool _obscureConfirm = true;
  bool _submitting = false;
  String? _error;

  @override
  void dispose() {
    _cooldownTimer?.cancel();
    _nameCtrl.dispose();
    _addressCtrl.dispose();
    _mobileCtrl.dispose();
    _emailCtrl.dispose();
    _otpCtrl.dispose();
    _gstCtrl.dispose();
    _passCtrl.dispose();
    _confirmCtrl.dispose();
    super.dispose();
  }

  void _startCooldown(int seconds) {
    _cooldownTimer?.cancel();
    setState(() => _cooldown = seconds);
    _cooldownTimer = Timer.periodic(const Duration(seconds: 1), (t) {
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
      setState(() => _error = 'Please enter a valid company email address.');
      return;
    }
    setState(() {
      _otpBusy = true;
      _error = null;
    });
    try {
      final res = await widget.authService.sendOtp(
        email: email,
        purpose: 'company_register',
        companyName: _nameCtrl.text.trim(),
      );
      if (!mounted) return;
      setState(() {
        _otpSent = true;
        _verificationToken = '';
      });
      _startCooldown((res['cooldownSeconds'] as num?)?.toInt() ?? 60);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Verification OTP sent to your company email'),
          backgroundColor: AuthPalette.primary,
        ),
      );
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _otpBusy = false);
    }
  }

  Future<void> _verifyOtp() async {
    if (_otpCtrl.text.trim().length != 6) {
      setState(() => _error = 'Please enter the 6-digit OTP.');
      return;
    }
    setState(() {
      _otpBusy = true;
      _error = null;
    });
    try {
      final res = await widget.authService.verifyOtp(
        email: _emailCtrl.text.trim().toLowerCase(),
        otp: _otpCtrl.text.trim(),
        purpose: 'company_register',
      );
      if (!mounted) return;
      setState(() => _verificationToken = res['verificationToken']?.toString() ?? '');
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Company email verified!'),
          backgroundColor: AuthPalette.success,
        ),
      );
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _otpBusy = false);
    }
  }

  Future<void> _verifyGst() async {
    final gst = _gstCtrl.text.trim().toUpperCase();
    if (gst.isEmpty) return;
    setState(() {
      _gstBusy = true;
      _error = null;
      _gstVerified = false;
      _gstLegalName = '';
      _gstStatusMsg = '';
    });
    try {
      final res = await widget.authService.verifyGst(gstNumber: gst);
      if (!mounted) return;
      setState(() {
        _gstCtrl.text = res['gstNumber']?.toString() ?? gst;
        _gstVerified = true;
        _gstLegalName = res['legalName']?.toString() ?? '';
        _gstStatusMsg = 'Verified (${res['status'] ?? 'Active'})';
      });
    } catch (e) {
      if (mounted) {
        setState(() {
          _gstVerified = false;
          _gstStatusMsg = e.toString();
        });
      }
    } finally {
      if (mounted) setState(() => _gstBusy = false);
    }
  }

  Future<void> _submit() async {
    if (_submitting) return;
    if (!_formKey.currentState!.validate()) return;
    if (_verificationToken.isEmpty) {
      setState(() => _error = 'Please verify your company email via OTP first.');
      return;
    }
    if (_gstCtrl.text.trim().isNotEmpty && !_gstVerified) {
      setState(() => _error = 'Please verify the entered GSTIN or leave GST blank.');
      return;
    }
    if (_passCtrl.text != _confirmCtrl.text) {
      setState(() => _error = 'Password and Confirm Password do not match.');
      return;
    }

    setState(() {
      _submitting = true;
      _error = null;
    });
    try {
      await widget.authService.registerCompany(
        companyName: _nameCtrl.text.trim(),
        address: _addressCtrl.text.trim(),
        mobile: _mobileCtrl.text.trim(),
        email: _emailCtrl.text.trim().toLowerCase(),
        verificationToken: _verificationToken,
        gstNumber: _gstCtrl.text.trim().toUpperCase(),
        password: _passCtrl.text,
        confirmPassword: _confirmCtrl.text,
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Company registered! Sign in with your email & password.'),
          backgroundColor: AuthPalette.success,
        ),
      );
      Navigator.of(context).pop(_emailCtrl.text.trim().toLowerCase());
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  bool get _canSubmit {
    if (_submitting || _verificationToken.isEmpty) return false;
    if (_gstCtrl.text.trim().isNotEmpty && !_gstVerified) return false;
    return true;
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AuthPalette.background,
      body: AuthWaveBackground(
        child: SafeArea(
          child: Column(
            children: [
              // Clean Top Bar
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
                  padding: const EdgeInsets.fromLTRB(18, 0, 18, 24),
                  child: Center(
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(maxWidth: 460),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          const ReGenBrandHeader(
                            title: 'Register Your Company',
                            subtitle: 'Get your organisation started with ReGen.',
                            logoSize: 52,
                          ),
                          const SizedBox(height: 18),

                          Container(
                            padding: const EdgeInsets.all(20),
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
                            child: Form(
                              key: _formKey,
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.stretch,
                                children: [
                                  if (_error != null) ...[
                                    VerificationStatusIndicator(
                                      verified: false,
                                      isError: true,
                                      message: _error!,
                                    ),
                                    const SizedBox(height: 16),
                                  ],

                                  // ── Section A: Company Details ──────────────────
                                  const AuthSectionHeader(
                                    stepLabel: 'STEP 1',
                                    title: 'Company Details',
                                    subtitle: 'Tell us about your organisation.',
                                  ),
                                  const SizedBox(height: 14),

                                  AuthInputField(
                                    controller: _nameCtrl,
                                    labelText: 'Company Name *',
                                    hintText: 'e.g. Acme Innovations Pvt Ltd',
                                    prefixIcon: Icons.business_rounded,
                                    textInputAction: TextInputAction.next,
                                    validator: (v) => (v == null || v.trim().isEmpty) ? 'Company name is required' : null,
                                  ),
                                  const SizedBox(height: 12),

                                  AuthInputField(
                                    controller: _addressCtrl,
                                    labelText: 'Company Address *',
                                    hintText: 'Street, City, State, PIN',
                                    prefixIcon: Icons.location_on_outlined,
                                    maxLines: 2,
                                    textInputAction: TextInputAction.next,
                                    validator: (v) => (v == null || v.trim().isEmpty) ? 'Company address is required' : null,
                                  ),
                                  const SizedBox(height: 12),

                                  AuthInputField(
                                    controller: _mobileCtrl,
                                    labelText: 'Mobile Number *',
                                    hintText: 'e.g. +91 98765 43210',
                                    prefixIcon: Icons.phone_outlined,
                                    keyboardType: TextInputType.phone,
                                    textInputAction: TextInputAction.next,
                                    validator: (v) => (v == null || v.trim().length < 7) ? 'Enter a valid mobile number' : null,
                                  ),

                                  const Padding(
                                    padding: EdgeInsets.symmetric(vertical: 18),
                                    child: Divider(color: AuthPalette.border, height: 1),
                                  ),

                                  // ── Section B: Business Verification ─────────────
                                  const AuthSectionHeader(
                                    stepLabel: 'STEP 2',
                                    title: 'Business Verification',
                                    subtitle: 'Verify your business contact and registration details.',
                                  ),
                                  const SizedBox(height: 14),

                                  LayoutBuilder(
                                    builder: (context, constraints) {
                                      final compact = constraints.maxWidth < 330;
                                      final emailField = AuthInputField(
                                        controller: _emailCtrl,
                                        labelText: 'Company Email *',
                                        hintText: 'owner@company.com',
                                        prefixIcon: Icons.email_outlined,
                                        keyboardType: TextInputType.emailAddress,
                                        autofillHints: const [AutofillHints.email],
                                        onChanged: (_) => setState(() {
                                          _verificationToken = '';
                                          _otpSent = false;
                                        }),
                                        validator: (v) => (v == null || !v.contains('@')) ? 'Valid company email required' : null,
                                      );
                                      final sendBtn = SizedBox(
                                        height: 48,
                                        child: ElevatedButton(
                                          onPressed: (_otpBusy || _cooldown > 0) ? null : _sendOtp,
                                          style: ElevatedButton.styleFrom(
                                            backgroundColor: AuthPalette.primary,
                                            foregroundColor: Colors.white,
                                            padding: const EdgeInsets.symmetric(horizontal: 14),
                                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                                          ),
                                          child: Text(
                                            _cooldown > 0 ? '${_cooldown}s' : (_otpSent ? 'Resend' : 'Send OTP'),
                                            style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700),
                                          ),
                                        ),
                                      );

                                      if (compact) {
                                        return Column(
                                          crossAxisAlignment: CrossAxisAlignment.stretch,
                                          children: [
                                            emailField,
                                            const SizedBox(height: 8),
                                            sendBtn,
                                          ],
                                        );
                                      }
                                      return Row(
                                        crossAxisAlignment: CrossAxisAlignment.start,
                                        children: [
                                          Expanded(child: emailField),
                                          const SizedBox(width: 8),
                                          sendBtn,
                                        ],
                                      );
                                    },
                                  ),

                                  if (_otpSent && _verificationToken.isEmpty) ...[
                                    const SizedBox(height: 10),
                                    const VerificationStatusIndicator(
                                      verified: false,
                                      message: 'OTP sent. Code expires in 10 minutes.',
                                    ),
                                    const SizedBox(height: 10),
                                    Row(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Expanded(
                                          child: AuthInputField(
                                            controller: _otpCtrl,
                                            labelText: 'Email OTP *',
                                            hintText: '6-digit code',
                                            prefixIcon: Icons.pin_outlined,
                                            keyboardType: TextInputType.number,
                                            maxLength: 6,
                                          ),
                                        ),
                                        const SizedBox(width: 8),
                                        SizedBox(
                                          height: 48,
                                          child: ElevatedButton(
                                            onPressed: _otpBusy ? null : _verifyOtp,
                                            style: ElevatedButton.styleFrom(
                                              backgroundColor: AuthPalette.primaryDark,
                                              foregroundColor: Colors.white,
                                              padding: const EdgeInsets.symmetric(horizontal: 14),
                                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                                            ),
                                            child: const Text('Verify Email', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700)),
                                          ),
                                        ),
                                      ],
                                    ),
                                  ],

                                  if (_verificationToken.isNotEmpty) ...[
                                    const SizedBox(height: 10),
                                    const VerificationStatusIndicator(
                                      verified: true,
                                      message: 'Company email verified successfully.',
                                    ),
                                  ],

                                  const SizedBox(height: 14),
                                  Row(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Expanded(
                                        child: AuthInputField(
                                          controller: _gstCtrl,
                                          labelText: 'GST Number (Optional)',
                                          hintText: '15-digit GSTIN',
                                          prefixIcon: Icons.receipt_long_outlined,
                                          textCapitalization: TextCapitalization.characters,
                                          maxLength: 15,
                                          onChanged: (_) => setState(() {
                                            _gstVerified = false;
                                            _gstLegalName = '';
                                            _gstStatusMsg = '';
                                          }),
                                        ),
                                      ),
                                      const SizedBox(width: 8),
                                      SizedBox(
                                        height: 48,
                                        child: OutlinedButton(
                                          onPressed: _gstBusy ? null : _verifyGst,
                                          style: OutlinedButton.styleFrom(
                                            foregroundColor: AuthPalette.primary,
                                            side: const BorderSide(color: AuthPalette.primary),
                                            padding: const EdgeInsets.symmetric(horizontal: 12),
                                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                                          ),
                                          child: Text(
                                            _gstBusy ? '...' : 'Verify GST',
                                            style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700),
                                          ),
                                        ),
                                      ),
                                    ],
                                  ),
                                  if (_gstVerified && _gstLegalName.isNotEmpty) ...[
                                    const SizedBox(height: 8),
                                    VerificationStatusIndicator(
                                      verified: true,
                                      message: '$_gstLegalName • $_gstStatusMsg',
                                    ),
                                  ] else if (_gstStatusMsg.isNotEmpty) ...[
                                    const SizedBox(height: 8),
                                    VerificationStatusIndicator(
                                      verified: false,
                                      isError: true,
                                      message: _gstStatusMsg,
                                    ),
                                  ],

                                  const Padding(
                                    padding: EdgeInsets.symmetric(vertical: 18),
                                    child: Divider(color: AuthPalette.border, height: 1),
                                  ),

                                  // ── Section C: Account Security ──────────────────
                                  const AuthSectionHeader(
                                    stepLabel: 'STEP 3',
                                    title: 'Create Your Login',
                                    subtitle: 'Set a secure password for your company account.',
                                  ),
                                  const SizedBox(height: 14),

                                  AuthInputField(
                                    controller: _passCtrl,
                                    labelText: 'Password *',
                                    hintText: 'Minimum 6 characters',
                                    prefixIcon: Icons.lock_outline_rounded,
                                    obscureText: _obscurePass,
                                    textInputAction: TextInputAction.next,
                                    suffixIcon: IconButton(
                                      icon: Icon(
                                        _obscurePass ? Icons.visibility_off_outlined : Icons.visibility_outlined,
                                        size: 20,
                                        color: AuthPalette.textSecondary,
                                      ),
                                      onPressed: () => setState(() => _obscurePass = !_obscurePass),
                                    ),
                                    validator: (v) => (v == null || v.length < 6) ? 'Minimum 6 characters required' : null,
                                  ),
                                  const SizedBox(height: 12),

                                  AuthInputField(
                                    controller: _confirmCtrl,
                                    labelText: 'Confirm Password *',
                                    hintText: 'Re-enter password',
                                    prefixIcon: Icons.lock_outline_rounded,
                                    obscureText: _obscureConfirm,
                                    textInputAction: TextInputAction.done,
                                    suffixIcon: IconButton(
                                      icon: Icon(
                                        _obscureConfirm ? Icons.visibility_off_outlined : Icons.visibility_outlined,
                                        size: 20,
                                        color: AuthPalette.textSecondary,
                                      ),
                                      onPressed: () => setState(() => _obscureConfirm = !_obscureConfirm),
                                    ),
                                    validator: (v) => (v != _passCtrl.text) ? 'Passwords do not match' : null,
                                  ),
                                  const SizedBox(height: 20),

                                  AuthPrimaryButton(
                                    label: 'Create Company Account',
                                    trailingIcon: Icons.arrow_forward_rounded,
                                    isLoading: _submitting,
                                    onPressed: _canSubmit ? _submit : null,
                                  ),

                                  const SizedBox(height: 12),
                                  TextButton(
                                    onPressed: () => Navigator.of(context).pop(),
                                    child: const Text(
                                      'Already registered? Sign In',
                                      style: TextStyle(
                                        fontSize: 13,
                                        fontWeight: FontWeight.w700,
                                        color: AuthPalette.primary,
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
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
