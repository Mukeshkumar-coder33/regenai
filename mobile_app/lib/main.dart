import 'dart:async';
import 'package:flutter/material.dart';
import 'app/app.dart';
import 'app/app_config.dart';
import 'core/network/connectivity_service.dart';
import 'features/dashboard/presentation/dashboard_navigation.dart';
import 'features/messenger/data/call_notification_service.dart';
import 'features/messenger/data/communication_diagnostics.dart';
import 'features/messenger/data/fcm_push_service.dart';

void main() async {
  StartupMetrics.markAppStart();
  WidgetsFlutterBinding.ensureInitialized();
  // Load local preferences in parallel (~20ms) without blocking on Firebase/network/LAN probes.
  await Future.wait([
    NotificationPreferences.instance.ensureLoaded(),
    AppConfig.initCustomUrl(autoProbe: false),
  ]);
  unawaited(AppConfig.resolveBestBackend());
  unawaited(ConnectivityService.instance.initialize());
  // Initialize FCM background handler & notification channels concurrently with frame 1.
  unawaited(FcmPushService.registerBackgroundHandlerEarly());
  unawaited(
    CallNotificationService.instance.initialize(
      onTap: (payload) {
        DashboardNavigation.handleNotificationTap(payload);
      },
    ),
  );
  runApp(const ReGenApp());
}
