import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:regen_mobile/app/app_config.dart';
import 'package:regen_mobile/core/storage/session_storage.dart';
import 'package:regen_mobile/features/auth/data/user_model.dart';
import 'package:regen_mobile/features/auth/presentation/login_screen.dart';
import 'package:regen_mobile/features/dashboard/presentation/dashboard_screen.dart';
import 'package:regen_mobile/features/splash/presentation/splash_screen.dart';

String _makeJwt({required int expEpochSeconds}) {
  final header = base64Url.encode(utf8.encode('{"alg":"HS256","typ":"JWT"}')).replaceAll('=', '');
  final payload = base64Url
      .encode(utf8.encode('{"sub":"EMP-101","exp":$expEpochSeconds}'))
      .replaceAll('=', '');
  return '$header.$payload.sig';
}

UserModel _sampleUser(String token, {String role = 'staff'}) {
  return UserModel(
    id: 'EMP-101',
    userId: 'EMP-101',
    username: 'emp101',
    name: 'Test Employee',
    role: role,
    token: token,
    company: 'KRISH',
    companyId: 'comp-1',
  );
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    await AppConfig.resetForTest();
  });

  testWidgets('Fresh install / no session navigates to LoginScreen under 2000ms', (tester) async {
    final sw = Stopwatch()..start();
    await tester.pumpWidget(const MaterialApp(home: SplashScreen()));
    await tester.pumpAndSettle(const Duration(milliseconds: 100));
    sw.stop();

    expect(find.byType(LoginScreen), findsOneWidget);
    expect(sw.elapsedMilliseconds, lessThan(2000));
  });

  testWidgets('Valid saved session navigates to DashboardScreen immediately without network wait', (tester) async {
    final futureExp = (DateTime.now().toUtc().millisecondsSinceEpoch ~/ 1000) + 3600;
    final token = _makeJwt(expEpochSeconds: futureExp);
    await SessionStorage.saveSession(_sampleUser(token));

    final sw = Stopwatch()..start();
    await tester.pumpWidget(const MaterialApp(home: SplashScreen()));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));
    await tester.pump(const Duration(milliseconds: 400));
    sw.stop();

    expect(find.byType(DashboardScreen), findsOneWidget);
    expect(sw.elapsedMilliseconds, lessThan(2000));
  });

  testWidgets('Locally expired JWT clears session and routes to LoginScreen under 2000ms', (tester) async {
    final pastExp = (DateTime.now().toUtc().millisecondsSinceEpoch ~/ 1000) - 300;
    final expiredToken = _makeJwt(expEpochSeconds: pastExp);
    await SessionStorage.saveSession(_sampleUser(expiredToken));

    final sw = Stopwatch()..start();
    await tester.pumpWidget(const MaterialApp(home: SplashScreen()));
    await tester.pumpAndSettle(const Duration(milliseconds: 100));
    sw.stop();

    expect(find.byType(LoginScreen), findsOneWidget);
    expect(await SessionStorage.getUserSession(), isNull);
    expect(sw.elapsedMilliseconds, lessThan(2000));
  });

  testWidgets('Server mismatch clears session and routes to LoginScreen under 2000ms', (tester) async {
    final futureExp = (DateTime.now().toUtc().millisecondsSinceEpoch ~/ 1000) + 3600;
    final token = _makeJwt(expEpochSeconds: futureExp);
    await SessionStorage.saveSession(
      _sampleUser(token),
      serverUrl: 'http://192.168.1.45:5006',
    );

    final sw = Stopwatch()..start();
    await tester.pumpWidget(const MaterialApp(home: SplashScreen()));
    await tester.pumpAndSettle(const Duration(milliseconds: 100));
    sw.stop();

    expect(find.byType(LoginScreen), findsOneWidget);
    expect(await SessionStorage.getUserSession(), isNull);
    expect(sw.elapsedMilliseconds, lessThan(2000));
  });

  test('SessionStorage.validateTokenWithBackendDetailed distinguishes 401/403 from offline', () async {
    final futureExp = (DateTime.now().toUtc().millisecondsSinceEpoch ~/ 1000) + 3600;
    final token = _makeJwt(expEpochSeconds: futureExp);
    await SessionStorage.saveSession(_sampleUser(token));

    final okClient = MockClient((_) async => http.Response('{"ok":true}', 200));
    final okRes = await SessionStorage.validateTokenWithBackendDetailed(client: okClient);
    expect(okRes.valid, isTrue);
    expect(okRes.unauthorized, isFalse);

    final unauthClient = MockClient((_) async => http.Response('{"message":"Unauthorized"}', 401));
    final unauthRes = await SessionStorage.validateTokenWithBackendDetailed(client: unauthClient);
    expect(unauthRes.valid, isFalse);
    expect(unauthRes.unauthorized, isTrue);

    final offlineClient = MockClient((_) async => throw const SocketException('Offline'));
    final offlineRes = await SessionStorage.validateTokenWithBackendDetailed(client: offlineClient);
    expect(offlineRes.valid, isFalse);
    expect(offlineRes.unauthorized, isFalse);
  });
}
