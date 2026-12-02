import 'package:flutter/material.dart';
import '../../../core/theme/celadon_colors.dart';
import '../../../core/widgets/regen_page_header.dart';

class AppInfoAboutView extends StatelessWidget {
  const AppInfoAboutView({super.key});

  static const String appName = 'ReGen';
  static const String appVersion = '1.0.0';
  static const String appBuild = '1';
  static const String appDescription =
      'ReGen is a workforce and office management platform designed to simplify company operations through employee management, attendance, leave management, payroll, task management, project management, scheduling, communication and reporting.';

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: CeladonColors.background,
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 28),
          children: [
            ReGenPageHeader(
              title: 'App Info & About',
              subtitle: 'Application version and platform overview.',
              onBack: () => Navigator.of(context).pop(),
            ),
            const SizedBox(height: 18),
            Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(18),
                border: Border.all(color: CeladonColors.borderLight),
              ),
              child: Column(
                children: [
                  Container(
                    width: 68,
                    height: 68,
                    decoration: BoxDecoration(
                      color: CeladonColors.lightGreen,
                      shape: BoxShape.circle,
                      border: Border.all(color: CeladonColors.primary, width: 2),
                    ),
                    child: const Icon(
                      Icons.business_center_rounded,
                      color: CeladonColors.primary,
                      size: 32,
                    ),
                  ),
                  const SizedBox(height: 12),
                  const Text(
                    appName,
                    style: TextStyle(
                      fontSize: 22,
                      fontWeight: FontWeight.w800,
                      color: CeladonColors.textPrimary,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
                    decoration: BoxDecoration(
                      color: CeladonColors.lightGreen,
                      borderRadius: BorderRadius.circular(20),
                    ),
                    child: const Text(
                      'Version $appVersion (Build $appBuild)',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                        color: CeladonColors.primary,
                      ),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            Container(
              padding: const EdgeInsets.all(18),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(18),
                border: Border.all(color: CeladonColors.borderLight),
              ),
              child: const Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'About ReGen',
                    style: TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w800,
                      color: CeladonColors.textPrimary,
                    ),
                  ),
                  SizedBox(height: 8),
                  Text(
                    appDescription,
                    style: TextStyle(
                      fontSize: 13.5,
                      height: 1.5,
                      color: CeladonColors.textSecondary,
                    ),
                  ),
                  SizedBox(height: 16),
                  Divider(color: CeladonColors.divider),
                  SizedBox(height: 10),
                  _InfoRow(label: 'Application Name', value: appName),
                  SizedBox(height: 8),
                  _InfoRow(label: 'Application Version', value: appVersion),
                  SizedBox(height: 8),
                  _InfoRow(label: 'Build Number', value: appBuild),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _InfoRow extends StatelessWidget {
  final String label;
  final String value;
  const _InfoRow({required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(
          label,
          style: const TextStyle(
            fontSize: 13,
            fontWeight: FontWeight.w600,
            color: CeladonColors.textSecondary,
          ),
        ),
        Text(
          value,
          style: const TextStyle(
            fontSize: 13,
            fontWeight: FontWeight.w700,
            color: CeladonColors.textPrimary,
          ),
        ),
      ],
    );
  }
}
