import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:regen_mobile/app/app_config.dart';
import 'package:regen_mobile/core/storage/session_storage.dart';
import 'package:regen_mobile/features/auth/data/auth_service.dart';
import 'package:regen_mobile/features/auth/data/user_model.dart';
import 'package:regen_mobile/features/profile/presentation/settings_view.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  group('AppConfig Dual-Environment Auto & Manual Switching', () {
    setUp(() async {
      SharedPreferences.setMockInitialValues({});
      await AppConfig.resetForTest();
    });

    test('Local mode stays strictly pinned to Local LAN URL and never falls back to Production', () async {
      await AppConfig.useLocalServer(localUrlOrIp: '192.168.1.38');
      expect(AppConfig.serverEnvironment, ServerEnvironment.local);
      expect(AppConfig.isCurrentlyUsingLocal, isTrue);
      expect(AppConfig.activeBaseUrl, 'http://192.168.1.38:5006');
      expect(AppConfig.socketBaseUrl, 'http://192.168.1.38:5006');
      expect(AppConfig.authServicePort, 3004);

      final switched = await AppConfig.handleConnectionErrorFailover();
      expect(switched, isFalse);
      expect(AppConfig.activeBaseUrl, 'http://192.168.1.38:5006');
    });

    test('Production mode stays strictly pinned to https://regen.krishub.in without :5006', () async {
      await AppConfig.useCompanyServer();
      expect(AppConfig.serverEnvironment, ServerEnvironment.company);
      expect(AppConfig.isCurrentlyUsingLocal, isFalse);
      expect(AppConfig.activeBaseUrl, 'https://regen.krishub.in');
      expect(AppConfig.socketBaseUrl, 'https://regen.krishub.in');
      expect(AppConfig.activeBaseUrl.contains(':5006'), isFalse);
      expect(AppConfig.loginUrl, 'https://regen.krishub.in/api/auth/login');
    });

    test('resolveBestBackend never cross-switches between Local and Production', () async {
      await AppConfig.useLocalServer(localUrlOrIp: '192.168.1.38');
      await AppConfig.resolveBestBackend(forceProbe: true);
      expect(AppConfig.activeBaseUrl, 'http://192.168.1.38:5006');

      await AppConfig.useCompanyServer();
      await AppConfig.resolveBestBackend(forceProbe: true);
      expect(AppConfig.activeBaseUrl, 'https://regen.krishub.in');
    });

    test('resolveMediaUrl rewrites relative and stale host paths to active backend cleanly', () async {
      await AppConfig.useCompanyServer();
      expect(
        AppConfig.resolveMediaUrl('/uploads/doc.pdf'),
        'https://regen.krishub.in/uploads/doc.pdf',
      );
      expect(
        AppConfig.resolveMediaUrl('http://192.168.1.38:5006/assets/profiles/a.png'),
        'https://regen.krishub.in/assets/profiles/a.png',
      );
      expect(
        AppConfig.resolveMediaUrl('https://api.dicebear.com/7.x/avataaars/svg?seed=x'),
        'https://api.dicebear.com/7.x/avataaars/svg?seed=x',
      );

      await AppConfig.useLocalServer(localUrlOrIp: '192.168.1.38');
      expect(
        AppConfig.resolveMediaUrl('https://regen.krishub.in/assets/logo.png'),
        'http://192.168.1.38:5006/assets/logo.png',
      );
    });

    test('Manual Company & Local overrides persist and normalize properly', () async {
      await AppConfig.useLocalServer(localUrlOrIp: '192.168.1.55');
      expect(AppConfig.activeBaseUrl, 'http://192.168.1.55:5006');

      await AppConfig.initCustomUrl(autoProbe: false);
      expect(AppConfig.serverEnvironment, ServerEnvironment.local);
      expect(AppConfig.activeBaseUrl, 'http://192.168.1.55:5006');

      await AppConfig.useCompanyServer();
      expect(AppConfig.activeBaseUrl, 'https://regen.krishub.in');

      expect(
        AppConfig.normalizeServerUrl('https://regen.krishub.in:5006/'),
        'https://regen.krishub.in',
      );
      expect(
        AppConfig.normalizeLocalUrl('http://192.168.1.38:5006/'),
        'http://192.168.1.38:5006',
      );
    });

    testWidgets('SettingsView displays PRODUCTION and LOCAL options', (tester) async {
      SharedPreferences.setMockInitialValues({});
      await AppConfig.initCustomUrl(autoProbe: false);

      await tester.pumpWidget(
        MaterialApp(
          home: SettingsView(
            user: const UserModel(
              id: 'u1',
              userId: 'EMP1',
              username: 'emp1',
              name: 'Employee One',
              role: 'staff',
              token: 'tok',
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Server Connection'), findsOneWidget);
      expect(find.text('PRODUCTION'), findsOneWidget);
      expect(find.text('https://regen.krishub.in'), findsOneWidget);
    });

    test('Startup init(autoProbe: false) is non-blocking and uses isolated Production default', () async {
      var probeCalls = 0;
      final mockClient = MockClient((req) async {
        if (req.url.path == '/api/health') {
          probeCalls++;
        }
        throw Exception('LAN unreachable');
      });

      await AppConfig.resetForTest(probeClient: mockClient);
      await AppConfig.initCustomUrl(autoProbe: false, probeClient: mockClient);
      expect(probeCalls, 0);
      expect(AppConfig.activeBaseUrl, 'https://regen.krishub.in');
    });

    test('SessionStorage detects cross-server token mismatch when switching Local <-> Company', () async {
      await AppConfig.useLocalServer(localUrlOrIp: '192.168.1.38');
      const user = UserModel(
        id: 'u1',
        userId: 'EMP1',
        username: 'emp1',
        name: 'Employee One',
        role: 'staff',
        token: 'local_jwt_token',
      );
      await SessionStorage.saveSession(user);
      expect(await SessionStorage.getSessionServerUrl(), 'http://192.168.1.38:5006');
      expect(await SessionStorage.isSessionValidForCurrentServer(), isTrue);

      await AppConfig.useCompanyServer();
      expect(await SessionStorage.isSessionValidForCurrentServer(), isFalse);
    });

    test('AuthService surfaces 403 server message on JSON and proxy responses cleanly', () async {
      await AppConfig.useCompanyServer();
      final json403Client = MockClient((req) async {
        return http.Response(
          jsonEncode({'message': 'Your account is blocked', 'code': 'USER_SUSPENDED'}),
          403,
        );
      });

      final auth = AuthService(client: json403Client);
      await expectLater(
        () => auth.login(username: 'emp1', password: 'secret'),
        throwsA(
          isA<AuthException>()
              .having((e) => e.statusCode, 'statusCode', 403)
              .having((e) => e.code, 'code', 'USER_SUSPENDED')
              .having((e) => e.message, 'message', 'Your account is blocked'),
        ),
      );

      final html403Client = MockClient((req) async {
        return http.Response('<html>403 Forbidden</html>', 403);
      });
      final authHtml = AuthService(client: html403Client);
      await expectLater(
        () => authHtml.login(username: 'emp1', password: 'secret'),
        throwsA(
          isA<AuthException>()
              .having((e) => e.statusCode, 'statusCode', 403)
              .having((e) => e.message, 'message', contains('HTTP 403')),
        ),
      );
    });
  });
}
