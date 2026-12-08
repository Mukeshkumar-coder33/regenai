import 'package:flutter/material.dart';
import '../../../app/app_config.dart';
import '../../../core/theme/celadon_colors.dart';
import '../../../core/widgets/brand_logo.dart';

/// Shared SaaS authentication design tokens & reusable widgets
/// aligned with ReGen's Celadon green identity.
class AuthPalette {
  static const Color primaryDark = Color(0xFF075B43);
  static const Color primary = Color(0xFF087B55);
  static const Color accent = Color(0xFF119B69);
  static const Color background = Color(0xFFF3F7F5);
  static const Color cardBg = Color(0xFFFFFFFF);
  static const Color inputBg = Color(0xFFF5F8F6);
  static const Color border = Color(0xFFDFEAE4);
  static const Color textPrimary = Color(0xFF172B24);
  static const Color textSecondary = Color(0xFF71827A);
  static const Color success = Color(0xFF168653);
  static const Color error = Color(0xFFD94B4B);
}

/// Lightweight curved deep-green layered header wave background.
class AuthWaveBackground extends StatelessWidget {
  final Widget child;
  const AuthWaveBackground({super.key, required this.child});

  @override
  Widget build(BuildContext context) {
    return Container(
      color: AuthPalette.background,
      child: CustomPaint(
        painter: const _AuthCurvedHeaderPainter(),
        child: child,
      ),
    );
  }
}

class _AuthCurvedHeaderPainter extends CustomPainter {
  const _AuthCurvedHeaderPainter();

  @override
  void paint(Canvas canvas, Size size) {
    final topHeight = (size.height * 0.17).clamp(96.0, 145.0);

    // Primary deep-green curved top section
    final bgPaint = Paint()
      ..shader = const LinearGradient(
        begin: Alignment.topLeft,
        end: Alignment.bottomRight,
        colors: [
          AuthPalette.primaryDark,
          AuthPalette.primary,
          AuthPalette.accent,
        ],
      ).createShader(Rect.fromLTWH(0, 0, size.width, topHeight))
      ..style = PaintingStyle.fill;

    final mainCurve = Path()
      ..moveTo(0, 0)
      ..lineTo(size.width, 0)
      ..lineTo(size.width, topHeight * 0.72)
      ..quadraticBezierTo(
        size.width * 0.65,
        topHeight * 1.05,
        size.width * 0.28,
        topHeight * 0.84,
      )
      ..quadraticBezierTo(
        size.width * 0.10,
        topHeight * 0.73,
        0,
        topHeight * 0.86,
      )
      ..close();
    canvas.drawPath(mainCurve, bgPaint);

    // Subtle layered green overlay ribbon
    final layerPaint = Paint()
      ..color = Colors.white.withValues(alpha: 0.08)
      ..style = PaintingStyle.fill;
    final layerCurve = Path()
      ..moveTo(size.width * 0.22, 0)
      ..lineTo(size.width, 0)
      ..lineTo(size.width, topHeight * 0.56)
      ..quadraticBezierTo(
        size.width * 0.62,
        topHeight * 0.86,
        size.width * 0.22,
        0,
      )
      ..close();
    canvas.drawPath(layerCurve, layerPaint);

    // Very thin decorative curved contour lines
    final contourPaint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.0
      ..color = Colors.white.withValues(alpha: 0.18);

    for (int i = 0; i < 3; i++) {
      final offset = i * 11.0;
      final line = Path()
        ..moveTo(0, topHeight * 0.74 - offset)
        ..quadraticBezierTo(
          size.width * 0.42,
          topHeight * 0.98 - offset,
          size.width,
          topHeight * 0.62 - offset,
        );
      canvas.drawPath(line, contourPaint);
    }
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

/// Brand header used consistently across Portal Selection, Login, Registration, and Recovery.
class ReGenBrandHeader extends StatelessWidget {
  final String title;
  final String subtitle;
  final String? tagline;
  final double logoSize;
  final VoidCallback? onLogoLongPress;
  final bool darkSurface;

  const ReGenBrandHeader({
    super.key,
    required this.title,
    required this.subtitle,
    this.tagline,
    this.logoSize = 68,
    this.onLogoLongPress,
    this.darkSurface = false,
  });

  @override
  Widget build(BuildContext context) {
    final titleColor = darkSurface ? Colors.white : AuthPalette.textPrimary;
    final subColor = darkSurface ? Colors.white.withValues(alpha: 0.92) : const Color(0xFF405B50);

    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        GestureDetector(
          onLongPress: onLogoLongPress,
          child: Container(
            padding: const EdgeInsets.all(4),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(22),
              border: Border.all(color: AuthPalette.border),
              boxShadow: const [
                BoxShadow(
                  color: Color(0x1F075B43),
                  blurRadius: 18,
                  offset: Offset(0, 6),
                ),
              ],
            ),
            child: BrandLogo(
              size: logoSize,
              borderRadius: 18,
            ),
          ),
        ),
        const SizedBox(height: 12),
        Text(
          title,
          textAlign: TextAlign.center,
          style: TextStyle(
            fontSize: 26,
            fontWeight: FontWeight.w800,
            letterSpacing: -0.5,
            color: titleColor,
          ),
        ),
        if (tagline != null && tagline!.isNotEmpty) ...[
          const SizedBox(height: 3),
          Text(
            tagline!,
            textAlign: TextAlign.center,
            style: TextStyle(
              fontSize: 13.5,
              fontWeight: FontWeight.w700,
              color: darkSurface ? Colors.white : AuthPalette.primaryDark,
            ),
          ),
        ],
        const SizedBox(height: 4),
        Text(
          subtitle,
          textAlign: TextAlign.center,
          style: TextStyle(
            fontSize: 13.5,
            fontWeight: FontWeight.w500,
            color: subColor,
          ),
        ),
      ],
    );
  }
}

/// Interactive Portal Selection Card with press feedback, light-green icon badge, and forward arrow.
class PortalSelectionCard extends StatefulWidget {
  final IconData icon;
  final String title;
  final String description;
  final String roleLabel;
  final VoidCallback onTap;

  const PortalSelectionCard({
    super.key,
    required this.icon,
    required this.title,
    required this.description,
    required this.roleLabel,
    required this.onTap,
  });

  @override
  State<PortalSelectionCard> createState() => _PortalSelectionCardState();
}

class _PortalSelectionCardState extends State<PortalSelectionCard> {
  bool _pressed = false;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTapDown: (_) => setState(() => _pressed = true),
      onTapUp: (_) => setState(() => _pressed = false),
      onTapCancel: () => setState(() => _pressed = false),
      onTap: widget.onTap,
      child: AnimatedScale(
        scale: _pressed ? 0.985 : 1.0,
        duration: const Duration(milliseconds: 120),
        curve: Curves.easeOut,
        child: Container(
          padding: const EdgeInsets.all(18),
          decoration: BoxDecoration(
            color: AuthPalette.cardBg,
            borderRadius: BorderRadius.circular(20),
            border: Border.all(
              color: _pressed ? AuthPalette.primary : AuthPalette.border,
              width: _pressed ? 1.4 : 1.1,
            ),
            boxShadow: const [
              BoxShadow(
                color: Color(0x0D075B43),
                blurRadius: 18,
                offset: Offset(0, 6),
              ),
            ],
          ),
          child: Row(
            children: [
              Container(
                width: 52,
                height: 52,
                decoration: BoxDecoration(
                  color: CeladonColors.primaryLight,
                  borderRadius: BorderRadius.circular(15),
                  border: Border.all(color: AuthPalette.border),
                ),
                child: Icon(widget.icon, color: AuthPalette.primary, size: 25),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2.5),
                      decoration: BoxDecoration(
                        color: CeladonColors.primaryLight,
                        borderRadius: BorderRadius.circular(6),
                      ),
                      child: Text(
                        widget.roleLabel,
                        style: const TextStyle(
                          fontSize: 10.5,
                          fontWeight: FontWeight.w700,
                          color: AuthPalette.primaryDark,
                          letterSpacing: 0.2,
                        ),
                      ),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      widget.title,
                      style: const TextStyle(
                        fontSize: 16.5,
                        fontWeight: FontWeight.w800,
                        color: AuthPalette.textPrimary,
                      ),
                    ),
                    const SizedBox(height: 3),
                    Text(
                      widget.description,
                      style: const TextStyle(
                        fontSize: 12.5,
                        height: 1.35,
                        color: AuthPalette.textSecondary,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 10),
              Container(
                width: 34,
                height: 34,
                decoration: BoxDecoration(
                  color: AuthPalette.inputBg,
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: AuthPalette.border),
                ),
                child: const Icon(
                  Icons.arrow_forward_rounded,
                  size: 18,
                  color: AuthPalette.primary,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Consistent SaaS input field with focus-border & icon-color transitions.
class AuthInputField extends StatefulWidget {
  final TextEditingController controller;
  final String labelText;
  final String hintText;
  final IconData prefixIcon;
  final bool obscureText;
  final Widget? suffixIcon;
  final TextInputType? keyboardType;
  final TextInputAction? textInputAction;
  final Iterable<String>? autofillHints;
  final bool enabled;
  final int maxLines;
  final int? maxLength;
  final TextCapitalization textCapitalization;
  final String? Function(String?)? validator;
  final ValueChanged<String>? onChanged;
  final ValueChanged<String>? onSubmitted;

  const AuthInputField({
    super.key,
    required this.controller,
    required this.labelText,
    required this.hintText,
    required this.prefixIcon,
    this.obscureText = false,
    this.suffixIcon,
    this.keyboardType,
    this.textInputAction,
    this.autofillHints,
    this.enabled = true,
    this.maxLines = 1,
    this.maxLength,
    this.textCapitalization = TextCapitalization.none,
    this.validator,
    this.onChanged,
    this.onSubmitted,
  });

  @override
  State<AuthInputField> createState() => _AuthInputFieldState();
}

class _AuthInputFieldState extends State<AuthInputField> {
  final FocusNode _focusNode = FocusNode();
  bool _focused = false;

  @override
  void initState() {
    super.initState();
    _focusNode.addListener(_onFocusChange);
  }

  void _onFocusChange() {
    if (mounted && _focused != _focusNode.hasFocus) {
      setState(() => _focused = _focusNode.hasFocus);
    }
  }

  @override
  void dispose() {
    _focusNode.removeListener(_onFocusChange);
    _focusNode.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return TextFormField(
      focusNode: _focusNode,
      controller: widget.controller,
      obscureText: widget.obscureText,
      keyboardType: widget.keyboardType,
      textInputAction: widget.textInputAction,
      autofillHints: widget.autofillHints,
      enabled: widget.enabled,
      maxLines: widget.maxLines,
      maxLength: widget.maxLength,
      textCapitalization: widget.textCapitalization,
      validator: widget.validator,
      onChanged: widget.onChanged,
      onFieldSubmitted: widget.onSubmitted,
      cursorColor: AuthPalette.primary,
      style: const TextStyle(
        fontSize: 15,
        color: Color(0xFF172B24),
        fontWeight: FontWeight.w600,
        decorationColor: Color(0xFF172B24),
      ),
      decoration: InputDecoration(
        labelText: widget.labelText,
        labelStyle: TextStyle(
          fontSize: 13.5,
          fontWeight: FontWeight.w600,
          color: _focused ? AuthPalette.primary : const Color(0xFF405B50),
        ),
        floatingLabelStyle: const TextStyle(
          fontSize: 13.5,
          fontWeight: FontWeight.w700,
          color: AuthPalette.primary,
        ),
        hintText: widget.hintText,
        hintStyle: const TextStyle(
          fontSize: 13.5,
          color: Color(0xFF71827A),
          fontWeight: FontWeight.w400,
        ),
        errorStyle: const TextStyle(
          fontSize: 12,
          color: AuthPalette.error,
          fontWeight: FontWeight.w600,
        ),
        counterText: '',
        filled: true,
        fillColor: _focused ? Colors.white : AuthPalette.inputBg,
        prefixIcon: Icon(
          widget.prefixIcon,
          size: 20,
          color: _focused ? AuthPalette.primary : const Color(0xFF405B50),
        ),
        suffixIcon: widget.suffixIcon,
        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 15),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: const BorderSide(color: AuthPalette.border, width: 1.2),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: const BorderSide(color: AuthPalette.border, width: 1.2),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: const BorderSide(color: AuthPalette.primary, width: 1.6),
        ),
        errorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: const BorderSide(color: AuthPalette.error, width: 1.2),
        ),
        focusedErrorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: const BorderSide(color: AuthPalette.error, width: 1.6),
        ),
      ),
    );
  }
}

/// Primary emerald action button with loading & disabled states.
class AuthPrimaryButton extends StatelessWidget {
  final String label;
  final IconData? trailingIcon;
  final bool isLoading;
  final VoidCallback? onPressed;

  const AuthPrimaryButton({
    super.key,
    required this.label,
    this.trailingIcon,
    this.isLoading = false,
    this.onPressed,
  });

  @override
  Widget build(BuildContext context) {
    final disabled = isLoading || onPressed == null;
    return SizedBox(
      width: double.infinity,
      height: 50,
      child: ElevatedButton(
        onPressed: disabled ? null : onPressed,
        style: ElevatedButton.styleFrom(
          backgroundColor: AuthPalette.primary,
          disabledBackgroundColor: const Color(0xFFDCE6E1),
          foregroundColor: Colors.white,
          disabledForegroundColor: const Color(0xFF4F635B),
          elevation: disabled ? 0 : 2,
          shadowColor: const Color(0x33075B43),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
        ),
        child: isLoading
            ? const SizedBox(
                width: 20,
                height: 20,
                child: CircularProgressIndicator(strokeWidth: 2.2, color: Colors.white),
              )
            : Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Flexible(
                    child: Text(
                      label,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700, letterSpacing: 0.2),
                    ),
                  ),
                  if (trailingIcon != null) ...[
                    const SizedBox(width: 8),
                    Icon(trailingIcon, size: 18),
                  ],
                ],
              ),
      ),
    );
  }
}

/// Outlined secondary button (white background, green border & green text).
class AuthSecondaryButton extends StatelessWidget {
  final String label;
  final IconData? icon;
  final VoidCallback? onPressed;

  const AuthSecondaryButton({
    super.key,
    required this.label,
    this.icon,
    this.onPressed,
  });

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: double.infinity,
      height: 48,
      child: OutlinedButton(
        onPressed: onPressed,
        style: OutlinedButton.styleFrom(
          backgroundColor: Colors.white,
          foregroundColor: AuthPalette.primary,
          side: const BorderSide(color: AuthPalette.primary, width: 1.25),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (icon != null) ...[
              Icon(icon, size: 18),
              const SizedBox(width: 8),
            ],
            Flexible(
              child: Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Section header for multi-section forms like Company Registration.
class AuthSectionHeader extends StatelessWidget {
  final String stepLabel;
  final String title;
  final String subtitle;

  const AuthSectionHeader({
    super.key,
    required this.stepLabel,
    required this.title,
    required this.subtitle,
  });

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
              decoration: BoxDecoration(
                color: CeladonColors.primaryLight,
                borderRadius: BorderRadius.circular(6),
                border: Border.all(color: AuthPalette.border),
              ),
              child: Text(
                stepLabel,
                style: const TextStyle(
                  fontSize: 10.5,
                  fontWeight: FontWeight.w800,
                  color: AuthPalette.primaryDark,
                ),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                title,
                style: const TextStyle(
                  fontSize: 15.5,
                  fontWeight: FontWeight.w800,
                  color: AuthPalette.textPrimary,
                ),
              ),
            ),
          ],
        ),
        const SizedBox(height: 4),
        Text(
          subtitle,
          style: const TextStyle(fontSize: 12.5, color: AuthPalette.textSecondary),
        ),
      ],
    );
  }
}

/// Status badge for Email OTP / GST verification states.
class VerificationStatusIndicator extends StatelessWidget {
  final bool verified;
  final String message;
  final bool isError;

  const VerificationStatusIndicator({
    super.key,
    required this.verified,
    required this.message,
    this.isError = false,
  });

  @override
  Widget build(BuildContext context) {
    final Color fg = verified
        ? AuthPalette.success
        : (isError ? AuthPalette.error : AuthPalette.textSecondary);
    final Color bg = verified
        ? const Color(0xFFECFDF3)
        : (isError ? const Color(0xFFFEF2F2) : AuthPalette.inputBg);
    final Color border = verified
        ? AuthPalette.success.withValues(alpha: 0.35)
        : (isError ? AuthPalette.error.withValues(alpha: 0.35) : AuthPalette.border);

    return AnimatedContainer(
      duration: const Duration(milliseconds: 200),
      padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 8),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: border),
      ),
      child: Row(
        children: [
          Icon(
            verified
                ? Icons.check_circle_rounded
                : (isError ? Icons.error_outline_rounded : Icons.info_outline_rounded),
            size: 16,
            color: fg,
          ),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              message,
              style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: fg),
            ),
          ),
        ],
      ),
    );
  }
}

/// Subtle environment indicator backed by AppConfig.
class AuthEnvironmentIndicator extends StatelessWidget {
  final VoidCallback onTap;

  const AuthEnvironmentIndicator({super.key, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Center(
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(20),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
          decoration: BoxDecoration(
            color: Colors.white.withValues(alpha: 0.8),
            borderRadius: BorderRadius.circular(20),
            border: Border.all(color: AuthPalette.border),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(
                AppConfig.isCompanyServer ? Icons.cloud_done_outlined : Icons.lan_outlined,
                size: 13.5,
                color: AuthPalette.primary,
              ),
              const SizedBox(width: 6),
              Flexible(
                child: Text(
                  '${AppConfig.serverDisplayName} • ${AppConfig.activeBaseUrl}',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w600,
                    color: AuthPalette.textSecondary,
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
