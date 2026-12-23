import 'dart:convert';
import 'dart:typed_data';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:regen_mobile/core/network/connectivity_service.dart';
import 'package:regen_mobile/core/network/shared_http_client.dart';
import 'package:regen_mobile/core/storage/local_cache_db.dart';
import 'package:regen_mobile/core/storage/session_storage.dart';
import 'package:regen_mobile/features/attendance/data/attendance_service.dart';
import 'package:regen_mobile/features/auth/data/user_model.dart';
import 'package:regen_mobile/features/calendar/data/calendar_event_model.dart';
import 'package:regen_mobile/features/calendar/data/calendar_service.dart';
import 'package:regen_mobile/features/calendar/data/leave_service.dart';
import 'package:regen_mobile/features/company/data/company_report_service.dart';
import 'package:regen_mobile/features/dashboard/data/dashboard_service.dart';
import 'package:regen_mobile/features/messenger/data/messenger_service.dart';
import 'package:regen_mobile/features/notifications/data/notification_service.dart';
import 'package:regen_mobile/features/policies/data/policy_service.dart';
import 'package:regen_mobile/features/profile/data/profile_service.dart';
import 'package:regen_mobile/features/sales/data/sales_service.dart';
import 'package:regen_mobile/features/subscription/data/subscription_service.dart';
import 'package:regen_mobile/features/superadmin/data/superadmin_portal_service.dart';
import 'package:regen_mobile/features/tasks/data/task_service.dart';
import 'package:regen_mobile/features/wfh/data/wfh_service.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    await LocalCacheDb.instance.clearAll();
    ConnectivityService.instance.setTestOnlineState(true);
  });

  test('LocalCacheDb isolates data strictly by user and company scope', () async {
    final userA = UserModel(
      id: 'u1',
      userId: 'EMP-001',
      username: 'emp1@compA.com',
      name: 'Emp A',
      role: 'staff',
      token: 'tok-a',
      companyId: 'compA',
    );
    final userB = UserModel(
      id: 'u2',
      userId: 'EMP-001',
      username: 'emp1@compB.com',
      name: 'Emp B',
      role: 'staff',
      token: 'tok-b',
      companyId: 'compB',
    );

    final scopeA = SessionStorage.buildScopeKey(userA);
    final scopeB = SessionStorage.buildScopeKey(userB);
    expect(scopeA, isNot(equals(scopeB)));

    await LocalCacheDb.instance.putJson(scopeA, 'tasks', [
      {'id': 't1', 'title': 'Company A Secret Task'}
    ]);
    await LocalCacheDb.instance.putJson(scopeB, 'tasks', [
      {'id': 't2', 'title': 'Company B Secret Task'}
    ]);

    final snapA = await LocalCacheDb.instance.getJson(scopeA, 'tasks');
    final snapB = await LocalCacheDb.instance.getJson(scopeB, 'tasks');

    expect((snapA?.data as List).first['title'], 'Company A Secret Task');
    expect((snapB?.data as List).first['title'], 'Company B Secret Task');

    await LocalCacheDb.instance.clearScope(scopeA);
    expect(await LocalCacheDb.instance.getJson(scopeA, 'tasks'), isNull);
    expect(await LocalCacheDb.instance.getJson(scopeB, 'tasks'), isNotNull);
  });

  test('LocalCacheDb deduplicates DM messages, preserves order, and paginates with beforeMs', () async {
    const scope = 'company_compA_EMP-001';
    const convId = 'conv-123';

    await LocalCacheDb.instance.upsertDmMessages(scope, convId, [
      {
        '_id': 'm2',
        'conversationId': convId,
        'senderId': 'EMP-001',
        'content': 'Second',
        'createdAt': '2026-12-23T10:01:00.000Z',
      },
      {
        '_id': 'm1',
        'conversationId': convId,
        'senderId': 'OWN-001',
        'content': 'First',
        'createdAt': '2026-12-23T10:00:00.000Z',
      },
      {
        '_id': 'm3',
        'conversationId': convId,
        'senderId': 'EMP-001',
        'content': 'Third',
        'createdAt': '2026-12-23T10:02:00.000Z',
      },
    ]);

    // Upsert duplicate m2 with updated readBy
    await LocalCacheDb.instance.upsertDmMessages(scope, convId, [
      {
        '_id': 'm2',
        'conversationId': convId,
        'senderId': 'EMP-001',
        'content': 'Second',
        'readBy': ['OWN-001'],
        'createdAt': '2026-12-23T10:01:00.000Z',
      },
    ]);

    final latestTwo = await LocalCacheDb.instance.getDmMessages(scope, convId, limit: 2);
    expect(latestTwo.length, 2);
    expect(latestTwo[0]['_id'], 'm2');
    expect(latestTwo[0]['readBy'], ['OWN-001']);
    expect(latestTwo[1]['_id'], 'm3');

    final beforeM2Ms = DateTime.parse('2026-12-23T10:01:00.000Z').millisecondsSinceEpoch;
    final older = await LocalCacheDb.instance.getDmMessages(
      scope,
      convId,
      limit: 10,
      beforeMs: beforeM2Ms,
    );
    expect(older.length, 1);
    expect(older[0]['_id'], 'm1');
  });

  test('ConnectivityService triggers reconnect callback and OfflineGuard blocks offline writes', () {
    int reconnectCount = 0;
    void onReconnect() => reconnectCount += 1;

    ConnectivityService.instance.addReconnectListener(onReconnect);
    ConnectivityService.instance.setTestOnlineState(false);
    expect(ConnectivityService.instance.online, isFalse);
    expect(OfflineGuard.ensureOnline(null), isFalse);

    ConnectivityService.instance.setTestOnlineState(true);
    expect(ConnectivityService.instance.online, isTrue);
    expect(OfflineGuard.ensureOnline(null), isTrue);
    expect(reconnectCount, 1);

    ConnectivityService.instance.removeReconnectListener(onReconnect);
  });

  test('SessionStorage persists last visited page and clearSession wipes local cache', () async {
    final user = UserModel(
      id: 'u1',
      userId: 'OWN-001',
      username: 'owner@comp.com',
      name: 'Owner',
      role: 'owner',
      token: 'jwt-123',
      companyId: 'comp1',
    );
    await SessionStorage.saveSession(user, serverUrl: 'https://regen.krishub.in');
    final scope = SessionStorage.buildScopeKey(user);

    await SessionStorage.saveLastVisitedPage(scope, 'tasks');
    expect(await SessionStorage.getLastVisitedPage(scope), 'tasks');

    await LocalCacheDb.instance.putJson(scope, 'companies', [
      {'id': 'comp1', 'name': 'Acme'}
    ]);
    await SessionStorage.clearSession();

    expect(await SessionStorage.getToken(), isNull);
    expect(await LocalCacheDb.instance.getJson(scope, 'companies'), isNull);
  });

  test('Offline mutation guards block write operations across Flutter services', () async {
    ConnectivityService.instance.setTestOnlineState(false);

    await expectLater(
      AttendanceService().checkIn(latitude: 12.9, longitude: 77.6),
      throwsA(isA<OfflineMutationException>()),
    );
    await expectLater(
      LeaveService().applyLeave(type: 'casual', startDate: '2027-01-10', endDate: '2027-01-10'),
      throwsA(isA<OfflineMutationException>()),
    );
    await expectLater(
      SalesService().createSale(
        productName: 'Panel',
        configuration: '400W',
        quantity: 1,
        customerName: 'Acme',
        customerNumber: '+919876543210',
        customerAddress: 'HQ',
      ),
      throwsA(isA<OfflineMutationException>()),
    );
    await expectLater(
      TaskService().updateTask('t1', {'status': 'done'}),
      throwsA(isA<OfflineMutationException>()),
    );
    await expectLater(
      DashboardService().deleteUser('EMP-1'),
      throwsA(isA<OfflineMutationException>()),
    );
    await expectLater(
      MessengerService().sendTeamMessage(
        user: const UserModel(
          id: 'u1',
          userId: 'EMP-1',
          username: 'emp1@comp.com',
          name: 'Emp 1',
          role: 'staff',
          token: 'tok',
          companyId: 'comp1',
        ),
        content: 'hello',
      ),
      throwsA(isA<OfflineMutationException>()),
    );
    await expectLater(
      MessengerService().sendDirectMessage(
        user: const UserModel(
          id: 'u1',
          userId: 'EMP-1',
          username: 'emp1@comp.com',
          name: 'Emp 1',
          role: 'staff',
          token: 'tok',
          companyId: 'comp1',
        ),
        conversationId: 'conv-1',
        content: 'hi',
      ),
      throwsA(isA<OfflineMutationException>()),
    );
    await expectLater(
      MessengerService().uploadMediaBytes(
        user: const UserModel(
          id: 'u1',
          userId: 'EMP-1',
          username: 'emp1@comp.com',
          name: 'Emp 1',
          role: 'staff',
          token: 'tok',
          companyId: 'comp1',
        ),
        bytes: Uint8List.fromList([1, 2, 3]),
        fileName: 'test.png',
        mimeType: 'image/png',
      ),
      throwsA(isA<OfflineMutationException>()),
    );
    await expectLater(
      WfhService().submitRequest(startDate: '2027-01-10', endDate: '2027-01-12', reason: 'WFH'),
      throwsA(isA<OfflineMutationException>()),
    );
    await expectLater(
      PolicyService().acceptPolicy('pol-1'),
      throwsA(isA<OfflineMutationException>()),
    );
    await expectLater(
      ProfileService().updatePersonalDetails(userId: 'EMP-1', token: 'tok', name: 'Emp 1'),
      throwsA(isA<OfflineMutationException>()),
    );
    await expectLater(
      CalendarService().createEvent(
        user: const UserModel(
          id: 'u1',
          userId: 'OWN-1',
          username: 'own@comp.com',
          name: 'Owner',
          role: 'owner',
          token: 'tok',
          companyId: 'comp1',
        ),
        event: CalendarEventModel(
          id: 'ev-1',
          title: 'Holiday',
          category: 'holiday',
          dateTime: DateTime(2027, 1, 26),
          time: '09:00',
        ),
      ),
      throwsA(isA<OfflineMutationException>()),
    );
    await expectLater(
      NotificationService().markAsRead('n1'),
      throwsA(isA<OfflineMutationException>()),
    );
    await expectLater(
      SubscriptionService().activateTrial(),
      throwsA(isA<OfflineMutationException>()),
    );
    await expectLater(
      SuperAdminPortalService().deleteCompany('comp1', confirmationName: 'Acme'),
      throwsA(isA<OfflineMutationException>()),
    );
    await expectLater(
      CompanyReportService().clearReport(category: 'sales'),
      throwsA(isA<OfflineMutationException>()),
    );
  });

  test('SessionStorage treats 401 as unauthorized and 403 as non-logout authorization error', () async {
    final user = UserModel(
      id: 'u1',
      userId: 'EMP-1',
      username: 'emp1@comp.com',
      name: 'Emp 1',
      role: 'staff',
      token: 'valid.header.${base64Url.encode(utf8.encode(jsonEncode({'exp': 4102444800})))}',
      companyId: 'comp1',
    );
    await SessionStorage.saveSession(user, serverUrl: 'https://regen.krishub.in');

    final client401 = MockClient((_) async => http.Response('Unauthorized', 401));
    final res401 = await SessionStorage.validateTokenWithBackendDetailed(client: client401);
    expect(res401.valid, isFalse);
    expect(res401.unauthorized, isTrue);

    final client403 = MockClient((_) async => http.Response('Forbidden', 403));
    final res403 = await SessionStorage.validateTokenWithBackendDetailed(client: client403);
    expect(res403.valid, isFalse);
    expect(res403.unauthorized, isFalse);
  });

  test('MessengerService caches authorized contacts and persists E2E public keys for offline restart', () async {
    const user = UserModel(
      id: 'u1',
      userId: 'EMP-1',
      username: 'emp1@comp.com',
      name: 'Emp 1',
      role: 'staff',
      token: 'tok',
      companyId: 'comp1',
    );
    await SessionStorage.saveSession(user, serverUrl: 'https://regen.krishub.in');

    final mockClient = MockClient((req) async {
      if (req.url.path.endsWith('/api/dm/contacts')) {
        return http.Response(
          jsonEncode([
            {
              'id': 'u2',
              'userId': 'OWN-1',
              'username': 'owner@comp.com',
              'name': 'Company Owner',
              'role': 'owner',
            }
          ]),
          200,
        );
      }
      return http.Response('[]', 200);
    });

    final svc = MessengerService(client: mockClient);
    final onlineContacts = await svc.getAuthorizedContacts(user: user);
    expect(onlineContacts.length, 1);
    expect(onlineContacts.first.userId, 'OWN-1');

    // Simulate offline after restart
    ConnectivityService.instance.setTestOnlineState(false);
    final cachedContacts = await svc.getCachedAuthorizedContacts(user: user);
    expect(cachedContacts.length, 1);
    expect(cachedContacts.first.name, 'Company Owner');

    // Persist E2E public keys, clear memory cache, then verify restoration from LocalCacheDb
    svc.cacheKeys('conv-e2e-1', {'OWN-1': '{"kty":"EC","x":"abc","y":"def"}'}, user: user);
    await Future<void>.delayed(const Duration(milliseconds: 30));
    MessengerService.clearKeysCache();
    final restoredKeys = await svc.getPersistedKeys(user: user, conversationId: 'conv-e2e-1');
    expect(restoredKeys['OWN-1'], '{"kty":"EC","x":"abc","y":"def"}');
  });
}
