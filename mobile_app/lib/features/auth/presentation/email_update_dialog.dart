import 'dart:async';
import 'package:flutter/material.dart';
import '../../../core/theme/celadon_colors.dart';
import '../data/auth_service.dart';

Future<void> showProfileEmailUpdateDialog(
  BuildContext context, {
  required String currentEmail,
  required String bearerToken,
  required ValueChanged<String> onEmailUpdated,
}) async {
  final authService = AuthService();
  final emailCtrl = TextEditingController(text: currentEmail);
  final otpCtrl = TextEditingController();

  bool otpSent = false;
  bool busy = false;
  int cooldown = 0;
  Timer? timer;
  String? error;

  await showDialog<void>(
    context: context,
    barrierDismissible: !busy,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setDlgState) {
        void startCooldown(int sec) {
          timer?.cancel();
          setDlgState(() => cooldown = sec);
          timer = Timer.periodic(const Duration(seconds: 1), (t) {
            if (!ctx.mounted) {
              t.cancel();
              return;
            }
            if (cooldown <= 1) {
              t.cancel();
              setDlgState(() => cooldown = 0);
            } else {
              setDlgState(() => cooldown--);
            }
          });
        }

        return AlertDialog(
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
          title: const Text(
            'Update Login Email',
            style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: CeladonColors.textPrimary),
          ),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (error != null) ...[
                  Container(
                    padding: const EdgeInsets.all(10),
                    margin: const EdgeInsets.only(bottom: 12),
                    decoration: BoxDecoration(
                      color: const Color(0xFFFEF2F2),
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(color: const Color(0xFFDC4C4C)),
                    ),
                    child: Text(error!, style: const TextStyle(color: Color(0xFFDC4C4C), fontSize: 12, fontWeight: FontWeight.w600)),
                  ),
                ],
                TextField(
                  controller: emailCtrl,
                  keyboardType: TextInputType.emailAddress,
                  cursorColor: CeladonColors.primary,
                  style: const TextStyle(fontSize: 15, color: Color(0xFF172B24), fontWeight: FontWeight.w600),
                  onChanged: (_) => setDlgState(() => otpSent = false),
                  decoration: InputDecoration(
                    labelText: 'New Email Address',
                    labelStyle: const TextStyle(color: Color(0xFF405B50), fontWeight: FontWeight.w600),
                    filled: true,
                    fillColor: const Color(0xFFF5F8F6),
                    prefixIcon: const Icon(Icons.email_outlined, color: CeladonColors.primary),
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                ),
                const SizedBox(height: 10),
                ElevatedButton(
                  onPressed: (busy || cooldown > 0)
                      ? null
                      : () async {
                          final nextEmail = emailCtrl.text.trim().toLowerCase();
                          if (!nextEmail.contains('@')) {
                            setDlgState(() => error = 'Enter a valid email address.');
                            return;
                          }
                          setDlgState(() {
                            busy = true;
                            error = null;
                          });
                          try {
                            final res = await authService.profileEmailSendOtp(
                              newEmail: nextEmail,
                              bearerToken: bearerToken,
                            );
                            if (!ctx.mounted) return;
                            setDlgState(() => otpSent = true);
                            startCooldown((res['cooldownSeconds'] as num?)?.toInt() ?? 60);
                          } catch (e) {
                            if (ctx.mounted) setDlgState(() => error = e.toString());
                          } finally {
                            if (ctx.mounted) setDlgState(() => busy = false);
                          }
                        },
                  style: ElevatedButton.styleFrom(
                    backgroundColor: CeladonColors.primary,
                    foregroundColor: Colors.white,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                  child: Text(cooldown > 0 ? 'Resend OTP in ${cooldown}s' : (otpSent ? 'Resend OTP' : 'Verify Email (Send OTP)')),
                ),
                if (otpSent) ...[
                  const SizedBox(height: 12),
                  TextField(
                    controller: otpCtrl,
                    keyboardType: TextInputType.number,
                    maxLength: 6,
                    cursorColor: CeladonColors.primary,
                    style: const TextStyle(fontSize: 16, color: Color(0xFF172B24), fontWeight: FontWeight.w700, letterSpacing: 2),
                    decoration: InputDecoration(
                      labelText: '6-Digit OTP',
                      labelStyle: const TextStyle(color: Color(0xFF405B50), fontWeight: FontWeight.w600),
                      counterText: '',
                      filled: true,
                      fillColor: const Color(0xFFF5F8F6),
                      prefixIcon: const Icon(Icons.pin_outlined, color: CeladonColors.primary),
                      border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                    ),
                  ),
                ],
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: busy ? null : () => Navigator.of(ctx).pop(),
              child: const Text('Cancel', style: TextStyle(color: CeladonColors.textMuted)),
            ),
            if (otpSent)
              ElevatedButton(
                onPressed: busy
                    ? null
                    : () async {
                        final nextEmail = emailCtrl.text.trim().toLowerCase();
                        final otp = otpCtrl.text.trim();
                        if (otp.length != 6) {
                          setDlgState(() => error = 'Enter the 6-digit OTP.');
                          return;
                        }
                        setDlgState(() {
                          busy = true;
                          error = null;
                        });
                        try {
                          final vRes = await authService.profileEmailVerifyOtp(
                            newEmail: nextEmail,
                            otp: otp,
                            bearerToken: bearerToken,
                          );
                          final token = vRes['verificationToken']?.toString() ?? '';
                          await authService.profileEmailUpdate(
                            newEmail: nextEmail,
                            verificationToken: token,
                            bearerToken: bearerToken,
                          );
                          onEmailUpdated(nextEmail);
                          if (ctx.mounted) Navigator.of(ctx).pop();
                          if (context.mounted) {
                            ScaffoldMessenger.of(context).showSnackBar(
                              const SnackBar(
                                content: Text('Email updated & verified! Use your new email on next login.'),
                                backgroundColor: CeladonColors.primary,
                              ),
                            );
                          }
                        } catch (e) {
                          if (ctx.mounted) setDlgState(() => error = e.toString());
                        } finally {
                          if (ctx.mounted) setDlgState(() => busy = false);
                        }
                      },
                style: ElevatedButton.styleFrom(
                  backgroundColor: CeladonColors.primary,
                  foregroundColor: Colors.white,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                ),
                child: const Text('Confirm & Update'),
              ),
          ],
        );
      },
    ),
  );
  timer?.cancel();
  emailCtrl.dispose();
  otpCtrl.dispose();
}
