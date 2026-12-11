import 'package:flutter/material.dart';
import '../theme/celadon_colors.dart';

/// ReGen Brand Logo Emblem Widget
///
/// Displays the official ReGen badge with crisp emerald styling,
/// matching the official ReGen visual design specification.
class BrandLogo extends StatelessWidget {
  final double size;
  final double borderRadius;
  final bool showBackground;
  final Color? backgroundColor;

  const BrandLogo({
    super.key,
    this.size = 64,
    this.borderRadius = 18,
    this.showBackground = true,
    this.backgroundColor,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        color: showBackground ? (backgroundColor ?? Colors.transparent) : Colors.transparent,
        borderRadius: BorderRadius.circular(borderRadius),
        boxShadow: const [
          BoxShadow(
            color: Color(0x22075438),
            blurRadius: 10,
            offset: Offset(0, 4),
          ),
        ],
      ),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(borderRadius),
        child: Image.asset(
          'assets/images/logo.png',
          width: size,
          height: size,
          fit: BoxFit.cover,
        ),
      ),
    );
  }
}
