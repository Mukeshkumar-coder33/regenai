import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:regen_mobile/app/app_config.dart';
import 'package:regen_mobile/features/auth/data/user_model.dart';
import 'package:regen_mobile/features/messenger/data/call_notification_service.dart';
import 'package:regen_mobile/features/messenger/data/messenger_model.dart';
import 'package:regen_mobile/features/messenger/data/messenger_service.dart';
import 'package:regen_mobile/features/messenger/data/webrtc_call_manager.dart';
import 'package:regen_mobile/features/messenger/presentation/call_overlay.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  tearDown(() async {
    CallNotificationService.lockScreenCallMode.value = false;
    await WebRtcCallManager.instance.resetOnLogout();
    await AppConfig.resetForTest();
  });

  testWidgets('CallOverlay centers incoming voice call card and buttons in portrait (390x844)', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(
      const MaterialApp(
        home: CallOverlay(
          child: Scaffold(body: Center(child: Text('Messenger Body'))),
        ),
      ),
    );

    WebRtcCallManager.instance.seedIncomingCallForTest(
      callId: 'call-layout-portrait',
      peerName: 'Aarav',
      mediaType: 'voice',
    );
    await tester.pump();

    expect(find.text('Incoming Voice Call'), findsOneWidget);
    expect(find.text('Decline'), findsOneWidget);
    expect(find.text('Accept'), findsOneWidget);

    final declineRect = tester.getRect(find.text('Decline'));
    final acceptRect = tester.getRect(find.text('Accept'));

    expect(declineRect.left, greaterThanOrEqualTo(0));
    expect(acceptRect.right, lessThanOrEqualTo(390));
    expect(declineRect.bottom, lessThanOrEqualTo(844));
    expect(acceptRect.bottom, lessThanOrEqualTo(844));
    expect((declineRect.center.dy - acceptRect.center.dy).abs(), lessThan(2.0));
  });

  testWidgets('CallOverlay centers incoming video call card and buttons in landscape (844x390)', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(844, 390);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(
      const MaterialApp(
        home: CallOverlay(
          child: Scaffold(body: Center(child: Text('Messenger Body'))),
        ),
      ),
    );

    WebRtcCallManager.instance.seedIncomingCallForTest(
      callId: 'call-layout-landscape',
      peerName: 'Diya',
      mediaType: 'video',
    );
    await tester.pump();

    expect(find.text('Incoming Video Call'), findsOneWidget);
    final titleRect = tester.getRect(find.text('Incoming Video Call'));
    expect((titleRect.center.dx - 422).abs(), lessThan(10.0));
    expect(find.text('Decline'), findsOneWidget);
    expect(find.text('Accept'), findsOneWidget);
  });

  test('persistRejectedCallId and loadPersistedRejectedCallIds reload SharedPreferences', () async {
    SharedPreferences.setMockInitialValues({});
    await CallNotificationService.persistRejectedCallId('call-bg-decline-1');
    final rejected = await CallNotificationService.loadPersistedRejectedCallIds();
    expect(rejected.contains('call-bg-decline-1'), isTrue);
    expect(await CallNotificationService.isCallIdRejected('call-bg-decline-1'), isTrue);
  });

  test('MessengerService.rejectCallRest uses baseUrlOverride without mutating AppConfig', () async {
    SharedPreferences.setMockInitialValues({});
    await AppConfig.resetForTest();
    final initialBase = AppConfig.activeBaseUrl;

    Uri? capturedUri;
    Map<String, String>? capturedHeaders;
    Map<String, dynamic>? capturedBody;

    final mockClient = MockClient((request) async {
      capturedUri = request.url;
      capturedHeaders = request.headers;
      capturedBody = jsonDecode(request.body) as Map<String, dynamic>;
      return http.Response(jsonEncode({'ok': true, 'state': 'rejected'}), 200);
    });

    const user = UserModel(
      id: 'u1',
      userId: 'EMP-1',
      username: 'emp1',
      name: 'Emp One',
      role: 'staff',
      token: 'jwt-test-token',
    );

    final ok = await MessengerService(client: mockClient).rejectCallRest(
      user: user,
      callId: 'call-rest-123',
      reason: 'declined',
      baseUrlOverride: 'http://192.168.1.38:5006',
    );

    expect(ok, isTrue);
    expect(
      capturedUri.toString(),
      'http://192.168.1.38:5006/api/notifications/calls/call-rest-123/reject',
    );
    expect(capturedHeaders?['Authorization'], 'Bearer jwt-test-token');
    expect(capturedBody?['reason'], 'declined');
    expect(AppConfig.activeBaseUrl, initialBase);
  });

  test('DirectMessageModel.displayContentFor shows Missed call to receiver when caller cancelled', () {
    const voiceCancelled = DirectMessageModel(
      id: 'm1',
      conversationId: 'c1',
      senderId: 'caller-1',
      senderName: 'Caller',
      content: '📞 Voice call cancelled',
      timestamp: '2026-11-30T10:00:00Z',
    );
    expect(voiceCancelled.displayContentFor(isMine: true), '📞 Voice call cancelled');
    expect(voiceCancelled.displayContentFor(isMine: false), '📞 Missed voice call');

    const videoCancelled = DirectMessageModel(
      id: 'm2',
      conversationId: 'c1',
      senderId: 'caller-1',
      senderName: 'Caller',
      content: '📹 Video call cancelled',
      timestamp: '2026-11-30T10:00:00Z',
    );
    expect(videoCancelled.displayContentFor(isMine: true), '📹 Video call cancelled');
    expect(videoCancelled.displayContentFor(isMine: false), '📹 Missed video call');
  });

  testWidgets('CallOverlay hides underlying app content during lockScreenCallMode', (
    tester,
  ) async {
    await tester.pumpWidget(
      const MaterialApp(
        home: CallOverlay(
          child: Scaffold(body: Center(child: Text('Sensitive Dashboard Data'))),
        ),
      ),
    );

    CallNotificationService.lockScreenCallMode.value = true;
    WebRtcCallManager.instance.seedIncomingCallForTest(
      callId: 'call-lock-screen-1',
      peerName: 'Santhosh',
      mediaType: 'voice',
    );
    await tester.pump();

    expect(find.text('Incoming Voice Call'), findsOneWidget);
    expect(find.text('Decline'), findsOneWidget);
    expect(find.text('Accept'), findsOneWidget);
    // Underlying Dashboard text must not be visible while lockScreenCallMode is true
    expect(find.text('Sensitive Dashboard Data'), findsNothing);

    CallNotificationService.lockScreenCallMode.value = false;
    await tester.pump();
    expect(find.text('Sensitive Dashboard Data'), findsOneWidget);
  });

  testWidgets('CallOverlay immediately renders incoming call UI on unlocked device without hiding app', (
    tester,
  ) async {
    CallNotificationService.lockScreenCallMode.value = false;

    await tester.pumpWidget(
      const MaterialApp(
        home: CallOverlay(
          child: Scaffold(body: Center(child: Text('Unlocked App Screen'))),
        ),
      ),
    );

    WebRtcCallManager.instance.seedIncomingCallForTest(
      callId: 'call-unlocked-1',
      peerName: 'Kiran',
      mediaType: 'video',
    );
    await tester.pump();

    expect(find.text('Incoming Video Call'), findsOneWidget);
    expect(find.text('Kiran'), findsOneWidget);
    expect(find.text('Accept'), findsOneWidget);
    expect(find.text('Decline'), findsOneWidget);
  });
}
