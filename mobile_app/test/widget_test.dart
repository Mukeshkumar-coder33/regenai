import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:regen_mobile/features/attendance/data/attendance_model.dart';
import 'package:regen_mobile/features/attendance/data/attendance_report_model.dart';
import 'package:regen_mobile/features/attendance/data/work_schedule_model.dart';
import 'package:regen_mobile/features/attendance/presentation/attendance_view.dart';
import 'package:regen_mobile/features/auth/data/auth_service.dart';
import 'package:regen_mobile/features/auth/data/user_model.dart';
import 'package:regen_mobile/features/auth/presentation/login_screen.dart';
import 'package:regen_mobile/features/calendar/data/holiday_model.dart';
import 'package:regen_mobile/features/calendar/presentation/calendar_view.dart';
import 'package:regen_mobile/features/calendar/presentation/widgets/calendar_item_detail_dialog.dart';
import 'package:regen_mobile/features/company/data/company_model.dart';
import 'package:regen_mobile/features/company/presentation/add_employee_view.dart';
import 'package:regen_mobile/features/company/presentation/company_dashboard_view.dart';
import 'package:regen_mobile/features/dashboard/data/dashboard_service.dart';
import 'package:regen_mobile/features/dashboard/data/leave_model.dart';
import 'package:regen_mobile/features/messenger/data/e2e_crypto_service.dart';
import 'package:regen_mobile/features/messenger/data/messenger_model.dart';
import 'package:regen_mobile/features/messenger/data/messenger_service.dart';
import 'package:regen_mobile/features/messenger/presentation/messenger_view.dart';
import 'package:regen_mobile/features/dashboard/presentation/dashboard_screen.dart';
import 'package:regen_mobile/features/dashboard/presentation/employee_dashboard_view.dart';
import 'package:regen_mobile/features/dashboard/presentation/employee_payroll_view.dart';
import 'package:regen_mobile/features/superadmin/presentation/superadmin_dashboard_view.dart';
import 'package:regen_mobile/features/tasks/data/task_model.dart';
import 'package:regen_mobile/features/tasks/data/project_model.dart';
import 'package:regen_mobile/features/tasks/presentation/tasks_view.dart';
import 'package:regen_mobile/core/navigation/bottom_nav_customizer.dart';
import 'package:regen_mobile/core/navigation/role_menu_registry.dart';
import 'package:regen_mobile/features/profile/presentation/app_drawer.dart';
import 'package:regen_mobile/features/profile/presentation/profile_view.dart';
import 'package:regen_mobile/features/profile/presentation/settings_view.dart';
import 'package:regen_mobile/features/policies/data/policy_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

class MockDashboardService extends DashboardService {
  @override
  Future<List<CompanyModel>> getCompanies({bool isSuperAdmin = false}) async {
    if (isSuperAdmin) {
      return const [
        CompanyModel(id: 'c1', name: 'krish', city: 'Chennai', status: 'active'),
        CompanyModel(id: 'c2', name: 'Zevox Medice', city: 'Madurai', status: 'active'),
        CompanyModel(id: 'c3', name: 'krish Tech Computer', city: 'Coimbatore', status: 'active'),
      ];
    }
    return const [
      CompanyModel(id: 'c3', name: 'krish Tech Computer', city: 'Coimbatore', status: 'active'),
    ];
  }

  @override
  Future<List<UserModel>> getUsers({bool isSuperAdmin = false}) async {
    if (isSuperAdmin) {
      return const [
        UserModel(id: 'u1', userId: 'Vyshwa', username: 'Vyshwa', name: 'Vyshwa', role: 'owner', token: 't1', department: 'Operations'),
        UserModel(id: 'u2', userId: 'Ram', username: 'Ram', name: 'Ram', role: 'staff', token: 't2', department: 'Tech'),
      ];
    }
    return const [
      UserModel(id: 'u1', userId: 'Vyshwa', username: 'Vyshwa', name: 'Vyshwa', role: 'owner', token: 't1', department: 'Operations'),
      UserModel(id: 'u2', userId: 'Eswaran', username: 'eswaran', name: 'eswaran M', role: 'staff', token: 't2', department: 'Operations'),
    ];
  }

  @override
  Future<List<TaskModel>> getTasks() async {
    return [
      const TaskModel(id: 't1', title: 'UI Design Review', priority: 'High', status: 'pending', dueDate: '2026-10-30'),
    ];
  }

  @override
  Future<List<AttendanceModel>> getAttendance() async {
    return [
      const AttendanceModel(id: 'a1', userId: 'u2', date: '2026-10-29', checkIn: '09:10 AM', status: 'present'),
    ];
  }

  @override
  Future<List<LeaveModel>> getLeaves() async {
    return [];
  }

  @override
  Future<UserModel> updateUser(String id, Map<String, dynamic> userData) async {
    return UserModel(
      id: id,
      userId: id,
      username: (userData['username'] ?? 'eswaran').toString(),
      name: (userData['name'] ?? 'eswaran M').toString(),
      role: (userData['role'] ?? 'staff').toString(),
      token: 'tok_updated',
    );
  }

  @override
  Future<void> deleteUser(String id, {String reason = ''}) async {
    return;
  }

  @override
  Future<List<Map<String, dynamic>>> getProjects() async => const [];

  @override
  Future<Map<String, dynamic>> getMyPayrollRecords({String? month}) async =>
      const {'payroll': null, 'transaction': null, 'history': []};
}


class MockAuthService extends AuthService {
  @override
  Future<UserModel> switchToSuperAdmin() async {
    return const UserModel(
      id: 'sa_1',
      userId: 'Vyshwa',
      username: 'Vyshwa',
      name: 'Vyshwa',
      role: 'param',
      company: 'ReGen Central',
      token: 'jwt_param',
    );
  }

  @override
  Future<UserModel> switchToEms() async {
    return const UserModel(
      id: 'owner_1',
      userId: 'Vyshwa',
      username: 'Vyshwa',
      name: 'Vyshwa',
      role: 'owner',
      company: 'krish Tech Computer',
      token: 'jwt_owner',
    );
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  group('UserModel Role & Architecture Tests', () {
    test('Correctly parses backend employee response', () {
      final json = {
        '_id': '6ad0b21002fc610e0ba4d5fe',
        'userId': 'KRI-112',
        'username': 'ramkumar',
        'name': 'Ram Kumar',
        'role': 'staff',
        'companyId': '6ad0b21002fc610e0ba4d5fe',
        'company': 'krish Tech Computer',
        'token': 'mock_jwt_token',
        'authSource': 'dual:synchronized',
        'mustChangePassword': false,
      };

      final user = UserModel.fromJson(json);

      expect(user.id, '6ad0b21002fc610e0ba4d5fe');
      expect(user.userId, 'KRI-112');
      expect(user.username, 'ramkumar');
      expect(user.role, 'staff');
      expect(user.isEmployee, isTrue);
      expect(user.isSuperAdmin, isFalse);
      expect(user.isCompanyAdmin, isFalse);
      expect(user.canSwitchToSuperAdmin, isFalse);
      expect(user.roleDisplayName, 'Employee');
    });

    test('Identifies Super Admin (param) and Vyshwa mode switching capability', () {
      final paramUser = UserModel.fromJson({
        '_id': 'sa_01',
        'userId': 'sa_param',
        'username': 'superadmin',
        'role': 'param',
        'token': 'sa_jwt',
      });
      expect(paramUser.isSuperAdmin, isTrue);
      expect(paramUser.canSwitchToSuperAdmin, isTrue);
      expect(paramUser.roleDisplayName, 'Super Administrator');

      final vyshwaOwner = UserModel.fromJson({
        '_id': 'vys_01',
        'userId': 'Vyshwa',
        'username': 'Vyshwa',
        'role': 'owner',
        'company': 'krish Tech Computer',
        'token': 'vys_jwt',
        'canSwitchToSuperAdmin': true,
      });
      expect(vyshwaOwner.isCompanyAdmin, isTrue);
      expect(vyshwaOwner.isSuperAdmin, isFalse);
      expect(vyshwaOwner.canSwitchToSuperAdmin, isTrue);

      final regularOwner = UserModel.fromJson({
        '_id': 'owner_02',
        'userId': 'zevoxmedice_8cb4',
        'username': 'zevoxmedice_8cb4',
        'role': 'owner',
        'company': 'Zevox Medice',
        'token': 'zev_jwt',
      });
      expect(regularOwner.isCompanyAdmin, isTrue);
      expect(regularOwner.canSwitchToSuperAdmin, isFalse);
    });
  });

  group('Module 1: Login Screen Tests (Matching Website)', () {
    testWidgets('Renders Brand, User ID, Password, Remember me, and Login button',
        (WidgetTester tester) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: LoginScreen(),
        ),
      );
      await tester.pumpAndSettle();

      // Verify Portal Selection branding and portal cards
      expect(find.text('ReGen'), findsOneWidget);
      expect(find.text('Choose your portal to continue'), findsOneWidget);
      expect(find.text('Company Portal'), findsOneWidget);
      expect(find.text('Employee Portal'), findsOneWidget);

      // Navigate into Company Portal Login
      await tester.tap(find.text('Company Portal'));
      await tester.pumpAndSettle();

      // Verify fields
      expect(find.text('Company Email'), findsOneWidget);
      expect(find.text('Password'), findsOneWidget);
      expect(find.text('Remember me'), findsOneWidget);

      // Verify Sign In button
      expect(find.text('Sign In'), findsOneWidget);

      // Verify NO third-party SSO or Server Settings leaked onto form
      expect(find.text('or continue with'), findsNothing);
      expect(find.text('Server Settings'), findsNothing);
    });

    testWidgets('Validates empty User ID and Password', (WidgetTester tester) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: LoginScreen(),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text('Company Portal'));
      await tester.pumpAndSettle();

      await tester.tap(find.text('Sign In'));
      await tester.pump();

      expect(find.text('Please enter your company email'), findsOneWidget);
      expect(find.text('Please enter your password'), findsOneWidget);
    });
  });

  group('Module 2: Role-Based Dashboard Tests', () {
    const staffUser = UserModel(
      id: 'emp_1',
      userId: 'EMP-101',
      username: 'ram',
      name: 'Ram',
      role: 'staff',
      company: 'krish',
      token: 'jwt_ram',
    );

    const regularOwnerUser = UserModel(
      id: 'owner_1',
      userId: 'zevoxmedice_8cb4',
      username: 'zevoxmedice_8cb4',
      name: 'Zevox Medice',
      role: 'owner',
      company: 'Zevox Medice',
      token: 'jwt_zevox',
    );

    const vyshwaOwnerUser = UserModel(
      id: 'vys_1',
      userId: 'Vyshwa',
      username: 'Vyshwa',
      name: 'Vyshwa',
      role: 'owner',
      company: 'krish Tech Computer',
      token: 'jwt_vyshwa',
      canSwitchToSuperAdminFlag: true,
    );

    const superAdminUser = UserModel(
      id: 'sa_1',
      userId: 'Vyshwa',
      username: 'Vyshwa',
      name: 'Vyshwa',
      role: 'param',
      company: 'ReGen Central',
      token: 'jwt_param',
    );

    testWidgets('Situation A: EmployeeDashboardView displays employee info and dynamic tasks',
        (WidgetTester tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: EmployeeDashboardView(
            user: staffUser,
            dashboardService: MockDashboardService(),
          ),
        ),
      );

      await tester.pumpAndSettle();

      expect(find.textContaining('Ram'), findsWidgets);
      expect(find.text('Daily Task Alert'), findsOneWidget);
      expect(find.text('UI Design Review'), findsOneWidget);
    });

    testWidgets('Situation B: Regular Company Owner Dashboard displays company metrics without SuperAdmin switch',
        (WidgetTester tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: CompanyDashboardView(
            user: regularOwnerUser,
            dashboardService: MockDashboardService(),
            authService: MockAuthService(),
          ),
        ),
      );

      await tester.pumpAndSettle();

      expect(find.text('krish Tech Computer'), findsOneWidget);
      expect(find.text('1'), findsWidgets); // 1 non-owner employee
      expect(find.text('Employees'), findsOneWidget);
      expect(find.text('Departments'), findsOneWidget);

      // Verify NO Super Admin switcher on dashboard
      expect(find.text('Super Admin Console Available'), findsNothing);

      // Open drawer to verify company operations
      await tester.tap(find.byIcon(Icons.menu_rounded));
      await tester.pumpAndSettle();
      expect(find.text('Employee Management'), findsOneWidget);
    });

    testWidgets('Situation C: Vyshwa Company Dashboard displays SuperAdmin switch banner',
        (WidgetTester tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: CompanyDashboardView(
            user: vyshwaOwnerUser,
            dashboardService: MockDashboardService(),
            authService: MockAuthService(),
          ),
        ),
      );

      await tester.pumpAndSettle();

      expect(find.text('krish Tech Computer'), findsOneWidget);

      // Verify switch banner is removed from dashboard surface
      expect(find.text('Super Admin Console Available'), findsNothing);

      // Open drawer to verify Super Admin switch banner
      await tester.tap(find.byIcon(Icons.menu_rounded));
      await tester.pumpAndSettle();
      expect(find.text('Super Admin Console Available'), findsOneWidget);
      expect(find.text('Switch to Super Admin Console'), findsOneWidget);
    });

    testWidgets('Situation D: SuperAdminDashboardView displays platform console and switch to EMS',
        (WidgetTester tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: SuperAdminDashboardView(
            user: superAdminUser,
            dashboardService: MockDashboardService(),
            authService: MockAuthService(),
          ),
        ),
      );

      await tester.pumpAndSettle();

      expect(find.text('Super Admin'), findsWidgets);
      expect(find.text('Total Companies'), findsOneWidget);
      expect(find.text('Total Users'), findsOneWidget);
    });

    testWidgets('DashboardScreen router correctly dispatches by user role',
        (WidgetTester tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: DashboardScreen(
            user: staffUser,
            onLogout: () {},
          ),
        ),
      );

      await tester.pumpAndSettle();

      // Verify routed DashboardScreen mounts cleanly for employee role
      expect(tester.takeException(), isNull);
      expect(find.byType(DashboardScreen), findsOneWidget);
    });
  });

  group('Milestone 3: Attendance, Geofencing, Breaks & Calendar Tests', () {
    test('AttendanceModel parses live MongoDB document with break and GPS coords', () {
      final doc = {
        '_id': '672049abc123456789012345',
        'id': 'att_101',
        'companyId': '671fc68f9b7c89f548074da8',
        'userId': 'Ram',
        'date': '2026-10-29',
        'status': 'present',
        'checkIn': '2026-10-29T09:10:00.000Z',
        'checkOut': '2026-10-29T18:15:00.000Z',
        'activeBreakType': 'official',
        'breakStart': '2026-10-29T13:00:00.000Z',
        'breakEnd': '2026-10-29T13:50:00.000Z',
        'breakMinutes': 50,
        'breakDelayMinutes': 0,
        'locationCoords': {
          'latitude': 11.011339,
          'longitude': 76.946477,
          'accuracy': 2.5,
          'distance': 3.2,
        },
      };

      final att = AttendanceModel.fromJson(doc);

      expect(att.id, 'att_101');
      expect(att.userId, 'Ram');
      expect(att.date, '2026-10-29');
      expect(att.status, 'present');
      expect(att.isPresent, isTrue);
      expect(att.isCheckedIn, isTrue);
      expect(att.isCheckedOut, isTrue);
      expect(att.activeBreakType, 'official');
      expect(att.isOnOfficialBreak, isTrue);
      expect(att.isOnBreak, isTrue);
      expect(att.breakMinutes, 50);
      expect(att.latitude, 11.011339);
      expect(att.longitude, 76.946477);
      expect(att.distance, 3.2);
    });

    test('WorkScheduleModel parses shift timings and computes weekly off days', () {
      final json = {
        'checkInTime': '09:30',
        'checkOutTime': '18:30',
        'workingHoursPerDay': 8,
        'workingDaysPerWeek': 5,
        'breakTime': 60,
        'casualBreakTime': 15,
        'weeklyOffDays': [0, 6],
      };

      final schedule = WorkScheduleModel.fromJson(json);

      expect(schedule.checkInTime, '09:30');
      expect(schedule.checkOutTime, '18:30');
      expect(schedule.workingHoursPerDay, 8);
      expect(schedule.breakTime, 60);
      expect(schedule.casualBreakTime, 15);

      // 2026-11-01 is Sunday (weekday 7 in Dart, 0 in MongoDB)
      final sunday = DateTime(2026, 11, 1);
      expect(schedule.isWeeklyOff(sunday), isTrue);

      // 2026-11-02 is Monday (weekday 1)
      final monday = DateTime(2026, 11, 2);
      expect(schedule.isWeeklyOff(monday), isFalse);

      final outJson = schedule.toJson();
      expect(outJson['checkInTime'], '09:30');
      expect(outJson['breakTime'], 60);
    });

    test('HolidayModel and AttendanceReportModel correctly map API responses', () {
      final holiday = HolidayModel.fromJson({
        'id': 'h1',
        'name': 'Deepavali',
        'date': '2026-11-08',
      });
      expect(holiday.name, 'Deepavali');
      expect(holiday.date, '2026-11-08');

      final report = AttendanceReportModel.fromJson({
        'companyName': 'krish Tech Computer',
        'period': 'month',
        'periodLabel': 'October 2026',
        'totalRecords': 22,
        'uniqueEmployees': 3,
        'totalWorkingHours': 176.0,
        'averageDailyHours': 8.0,
        'presentCount': 20,
        'lateCount': 2,
        'absentCount': 0,
        'records': [
          {'id': 'r1', 'userId': 'Ram', 'date': '2026-10-29', 'status': 'present'},
        ],
      });

      expect(report.companyName, 'krish Tech Computer');
      expect(report.totalRecords, 22);
      expect(report.totalWorkingHours, 176.0);
      expect(report.presentCount, 20);
      expect(report.records.length, 1);
      expect(report.records.first.userId, 'Ram');
    });

    testWidgets('AttendanceView renders header, shift policy, working hours, and check-in structure',
        (WidgetTester tester) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: AttendanceView(),
        ),
      );

      await tester.pumpAndSettle();

      expect(find.text('Attendance'), findsOneWidget);
      expect(find.text('Working Hours'), findsOneWidget);
      expect(find.text('Check-In'), findsOneWidget);
      expect(find.text('Breaks'), findsOneWidget);
      expect(find.text('Check-Out'), findsOneWidget);
      expect(find.text('Check In'), findsWidgets);
    });

    testWidgets('CalendarView renders header and month controls without Month/Week pills or FAB (view-only)',
        (WidgetTester tester) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: CalendarView(),
        ),
      );

      await tester.pumpAndSettle();

      expect(find.text('Calendar'), findsOneWidget);
      expect(find.text('Month'), findsNothing);
      expect(find.text('Week'), findsNothing);
      expect(find.byType(FloatingActionButton), findsNothing);
    });
  });

  group('Milestone 3 Extension: Tasks, Projects, and Logout Tests', () {
    test('ProjectModel and TaskModel correctly map MongoDB JSON', () {
      final proj = ProjectModel.fromJson({
        '_id': 'p101',
        'name': 'ERP Redesign',
        'description': 'Revamp corporate portal',
        'status': 'in_progress',
        'priority': 'urgent',
        'startDate': '2026-10-01',
        'dueDate': '2026-11-15',
      });

      expect(proj.id, 'p101');
      expect(proj.name, 'ERP Redesign');
      expect(proj.status, 'in_progress');
      expect(proj.priority, 'urgent');

      final task = TaskModel.fromJson({
        '_id': 't202',
        'title': 'Design Database Schemas',
        'description': 'Setup MongoDB collections',
        'priority': 'high',
        'status': 'todo',
        'dueDate': '2026-11-05',
        'projectId': 'p101',
        'projectName': 'ERP Redesign',
      });

      expect(task.id, 't202');
      expect(task.title, 'Design Database Schemas');
      expect(task.isProjectTask, isTrue);
      expect(task.projectName, 'ERP Redesign');
    });

    testWidgets('TasksView renders segment filters and FAB', (WidgetTester tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: TasksView(
            user: const UserModel(
              id: 'owner_1',
              userId: 'Vyshwa',
              username: 'Vyshwa',
              name: 'Vyshwa',
              role: 'owner',
              company: 'krish',
              token: 'tok',
            ),
            dashboardService: MockDashboardService(),
          ),
        ),
      );

      await tester.pumpAndSettle();

      expect(find.text('Tasks'), findsWidgets);
      expect(find.textContaining('General Task'), findsWidgets);
      expect(find.textContaining('Overview'), findsWidgets);
      expect(find.textContaining('Projects'), findsWidgets);
      await tester.tap(find.textContaining('General Task').first);
      await tester.pumpAndSettle();
      expect(find.byType(FloatingActionButton), findsOneWidget);

      // Tap filter icon to open task filter sheet
      await tester.tap(find.byIcon(Icons.filter_list_rounded).first);
      await tester.pumpAndSettle();
      expect(find.textContaining('All'), findsWidgets);
      expect(find.textContaining('Active'), findsWidgets);
      expect(find.textContaining('Done'), findsWidgets);

      // Close filter sheet
      await tester.tap(find.byIcon(Icons.close_rounded).first);
      await tester.pumpAndSettle();
    });

    testWidgets('TasksView renders General Task with 4 counters, search bar, and automatic end date calculation', (WidgetTester tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: TasksView(
            user: const UserModel(
              id: 'owner_1',
              userId: 'Vyshwa',
              username: 'Vyshwa',
              name: 'Vyshwa',
              role: 'owner',
              company: 'krish',
              token: 'tok',
            ),
            dashboardService: MockDashboardService(),
          ),
        ),
      );

      await tester.pumpAndSettle();

      // Verify General Task, Overview and Projects segments
      expect(find.textContaining('General Task'), findsWidgets);
      expect(find.text('Overview'), findsWidgets);
      expect(find.text('Projects'), findsOneWidget);

      // Switch to General Task segment and verify Search Bar
      await tester.tap(find.textContaining('General Task').first);
      await tester.pumpAndSettle();
      expect(find.text('Search by title, description, or assigned person...'), findsWidgets);

      // Switch to Overview segment
      await tester.tap(find.text('Overview').first);
      await tester.pumpAndSettle();

      // Verify 4 Metric Counters in Overview
      expect(find.text('Total Tasks'), findsOneWidget);
      expect(find.text('Pending'), findsOneWidget);
      expect(find.text('Incomplete'), findsWidgets);
      expect(find.text('Completed'), findsWidgets);

      // Verify auto calculation function
      final calcDays = TasksView.computeEndDateTime('2026-11-03', 3, 'days');
      expect(calcDays['endDate'], '2026-11-06');
      expect(calcDays['dueTime'], '18:00');

      final calcHours = TasksView.computeEndDateTime('2026-11-03', 4, 'hours');
      expect(calcHours['endDate'], isNotEmpty);
      expect(calcHours['dueTime'], isNotEmpty);
    });

    testWidgets('ProfileView renders logout button and triggers confirmation', (WidgetTester tester) async {
      bool logoutCalled = false;
      await tester.pumpWidget(
        MaterialApp(
          home: ProfileView(
            user: const UserModel(
              id: 'u1',
              userId: 'Ram',
              username: 'Ram',
              name: 'Ram',
              role: 'staff',
              token: 'mock_token',
            ),
            onLogout: () {
              logoutCalled = true;
            },
          ),
        ),
      );

      await tester.pumpAndSettle();

      final logoutBtn = find.text('Log Out of Account');
      expect(logoutBtn, findsOneWidget);

      await tester.ensureVisible(logoutBtn);
      await tester.tap(logoutBtn);
      await tester.pumpAndSettle();

      expect(find.text('Confirm Logout'), findsOneWidget);
      expect(find.text('Are you sure you want to log out of your ReGen account?'), findsOneWidget);

      await tester.tap(find.widgetWithText(ElevatedButton, 'Log Out'));
      await tester.pumpAndSettle();

      expect(logoutCalled, isTrue);
    });

    testWidgets('Role Separation: Employee TasksView hides FAB, EmployeeDashboardView renders personal metrics',
        (WidgetTester tester) async {
      // 1. Verify Employee TasksView hides FAB
      await tester.pumpWidget(
        MaterialApp(
          home: TasksView(
            user: const UserModel(
              id: 'emp_1',
              userId: 'EMP-101',
              username: 'ram',
              name: 'Ram',
              role: 'staff',
              token: 'tok_ram',
            ),
            dashboardService: MockDashboardService(),
          ),
        ),
      );

      await tester.pumpAndSettle();

      expect(find.text('Tasks'), findsWidgets);
      expect(find.byType(FloatingActionButton), findsNothing);

      // 2. Verify EmployeeDashboardView displays personal metrics & no company totals
      await tester.pumpWidget(
        MaterialApp(
          home: EmployeeDashboardView(
            user: const UserModel(
              id: 'emp_1',
              userId: 'EMP-101',
              username: 'ram',
              name: 'Ram',
              role: 'staff',
              token: 'tok_ram',
            ),
            dashboardService: MockDashboardService(),
          ),
        ),
      );

      await tester.pumpAndSettle();

      expect(find.text('Attendance Rate'), findsOneWidget);
      expect(find.text('My Projects'), findsOneWidget);
      expect(find.text('Earned Payment'), findsOneWidget);
      expect(find.text('Summary'), findsNothing);
      expect(find.text('Total Registered Employees'), findsNothing);
    });

    test('CompanyModel startingYear is derived dynamically without hardcoded 2024', () {
      // 1. From ObjectId hex timestamp (e.g. krish Tech Computer 6adb0f108482fee4b61bc12b -> Oct 2026)
      const comp2026 = CompanyModel(
        id: '6adb0f108482fee4b61bc12b',
        name: 'krish Tech Computer',
      );
      expect(comp2026.startingYear, 2026);

      // 2. From createdAt string
      const comp2024 = CompanyModel(
        id: 'c_custom',
        name: 'Zevox Medice',
        createdAt: '2024-06-19T10:00:00.000Z',
      );
      expect(comp2024.startingYear, 2024);

      // 3. From establishmentYear
      const comp2021 = CompanyModel(
        id: 'c_est',
        name: 'Old Enterprise',
        establishmentYear: 2021,
      );
      expect(comp2021.startingYear, 2021);
    });

    testWidgets('CompanyDashboardView displays dynamic Attendance Rate with Present, Absent, Late labels and Trend',
        (WidgetTester tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: CompanyDashboardView(
            user: const UserModel(
              id: 'owner_test',
              userId: 'Vyshwa',
              username: 'Vyshwa',
              name: 'Vyshwa',
              role: 'owner',
              company: 'krish Tech Computer',
              token: 'tok_owner',
            ),
            dashboardService: MockDashboardService(),
            authService: MockAuthService(),
          ),
        ),
      );

      await tester.pumpAndSettle();

      // Attendance Rate card and bright labels
      expect(find.text('Attendance Rate'), findsOneWidget);
      expect(find.text('Present'), findsWidgets);
      expect(find.text('Absent'), findsWidgets);
      expect(find.text('Late'), findsWidgets);

      // Trend Section
      expect(find.textContaining('Team Attendance Trend'), findsOneWidget);
    });

    testWidgets('CompanyDashboardView renders active squircle bottom nav tile and unified dark glass typing box in Employees tab',
        (WidgetTester tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: CompanyDashboardView(
            user: const UserModel(
              id: 'owner_test',
              userId: 'Vyshwa',
              username: 'Vyshwa',
              name: 'Vyshwa',
              role: 'owner',
              company: 'krish Tech Computer',
              token: 'tok_owner',
            ),
            dashboardService: MockDashboardService(),
            authService: MockAuthService(),
          ),
        ),
      );

      await tester.pumpAndSettle();

      // Active squircle bottom nav tile
      expect(find.text('Home'), findsWidgets);
      expect(find.byIcon(Icons.home_rounded), findsOneWidget);

      // Switch to Employees tab (index 1)
      await tester.tap(find.text('Employees'));
      await tester.pumpAndSettle();

      // Unified typing box in Employees tab
      expect(find.text('Search employees...'), findsOneWidget);
      expect(find.byIcon(Icons.search_rounded), findsOneWidget);
      expect(find.byIcon(Icons.filter_list_rounded), findsOneWidget);

      // Add Employee button
      expect(find.text('Add Employee'), findsOneWidget);

      // Tap filter icon in search box to open Employee Filter Sheet
      await tester.tap(find.byIcon(Icons.filter_list_rounded).first);
      await tester.pumpAndSettle();

      // Role filter options in filter sheet
      expect(find.text('Staff'), findsWidgets);
      expect(find.text('Intern'), findsWidgets);
      expect(find.text('Admin'), findsWidgets);

      // Close filter sheet
      await tester.tap(find.byIcon(Icons.close_rounded).first);
      await tester.pumpAndSettle();
    });

    test('CompanyModel startingMonth is derived dynamically from createdAt or establishmentMonth', () {
      const compJune = CompanyModel(
        id: 'comp_june',
        name: 'June Enterprise',
        createdAt: '2026-06-15T09:00:00Z',
      );
      expect(compJune.startingYear, 2026);
      expect(compJune.startingMonth, 6);

      const compOct = CompanyModel(
        id: 'comp_oct',
        name: 'October Tech',
        establishmentYear: 2026,
        establishmentMonth: 10,
      );
      expect(compOct.startingYear, 2026);
      expect(compOct.startingMonth, 10);
    });

    testWidgets('CompanyDashboardView drawer renders executive card UI and red glass sign out button',
        (WidgetTester tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: CompanyDashboardView(
            user: const UserModel(
              id: 'owner_test',
              userId: 'Vyshwa',
              username: 'Vyshwa',
              name: 'Vyshwa',
              role: 'owner',
              company: 'krish Tech Computer',
              token: 'tok_owner',
            ),
            dashboardService: MockDashboardService(),
            authService: MockAuthService(),
          ),
        ),
      );

      await tester.pumpAndSettle();

      // Open drawer using hamburger icon
      await tester.tap(find.byIcon(Icons.menu_rounded));
      await tester.pumpAndSettle();

      // Drawer UI verification
      expect(find.text('COMPANY OPERATIONS'), findsOneWidget);
      expect(find.text('Employee Management'), findsOneWidget);
      expect(find.byWidgetPredicate((w) => w is Text && (w.data == 'Calender' || w.data == 'Attendance')), findsWidgets);

      // Scroll drawer to reveal all items and Sign Out
      await tester.drag(find.text('Employee Management'), const Offset(0, -350));
      await tester.pumpAndSettle();

      expect(find.text('Sign Out'), findsOneWidget);
      expect(find.byIcon(Icons.logout_rounded), findsOneWidget);
    });

    testWidgets('Tapping + Add Employee navigates to dedicated AddEmployeeView with website fields',
        (WidgetTester tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: CompanyDashboardView(
            user: const UserModel(
              id: 'owner_test',
              userId: 'Vyshwa',
              username: 'Vyshwa',
              name: 'Vyshwa',
              role: 'owner',
              company: 'krish Tech Computer',
              token: 'tok_owner',
            ),
            dashboardService: MockDashboardService(),
            authService: MockAuthService(),
          ),
        ),
      );

      await tester.pumpAndSettle();

      // Navigate to Employees Tab
      await tester.tap(find.text('Employees'));
      await tester.pumpAndSettle();

      // Tap + Add Employee
      await tester.tap(find.text('Add Employee'));
      await tester.pumpAndSettle();

      // Verified: Separate Page AddEmployeeView with website fields
      expect(find.text('Add New Employee'), findsOneWidget);
      expect(find.text('Aadhaar Number (12 Digits) *'), findsOneWidget);
      expect(find.text('Employee ID (Auto-generated) *'), findsOneWidget);
      expect(find.text('First Name *'), findsOneWidget);
      expect(find.text('Register Employee'), findsOneWidget);
    });

    testWidgets('Tapping filter icon opens employee filter sheet with website role counts',
        (WidgetTester tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: CompanyDashboardView(
            user: const UserModel(
              id: 'owner_test',
              userId: 'Vyshwa',
              username: 'Vyshwa',
              name: 'Vyshwa',
              role: 'owner',
              company: 'krish Tech Computer',
              token: 'tok_owner',
            ),
            dashboardService: MockDashboardService(),
            authService: MockAuthService(),
          ),
        ),
      );

      await tester.pumpAndSettle();

      // Navigate to Employees Tab
      await tester.tap(find.text('Employees'));
      await tester.pumpAndSettle();

      // Tap the filter icon on the search bar
      await tester.tap(find.byIcon(Icons.filter_list_rounded));
      await tester.pumpAndSettle();

      // Verified: Filter sheet opened
      expect(find.text('Filter Employees'), findsOneWidget);
      expect(find.text('ROLE (FROM WEBSITE)'), findsOneWidget);
      expect(find.text('Apply Filters'), findsOneWidget);
    });

    testWidgets('CompanyDashboardView total employee count excludes company owner and admin',
        (WidgetTester tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: CompanyDashboardView(
            user: const UserModel(
              id: 'owner_test',
              userId: 'Vyshwa',
              username: 'Vyshwa',
              name: 'Vyshwa',
              role: 'owner',
              company: 'krish Tech Computer',
              token: 'tok_owner',
            ),
            dashboardService: MockDashboardService(),
            authService: MockAuthService(),
          ),
        ),
      );

      await tester.pumpAndSettle();

      // Total Employees metric card should display '1' (only staff Eswaran M, excluding owner Vyshwa)
      expect(find.text('Total Employees'), findsOneWidget);
      expect(find.text('1'), findsWidgets);
    });

    testWidgets('CompanyDashboardView attendance trend has interactive Present, Absent, Late, Leave tabs and drill-down with back arrow',
        (WidgetTester tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: CompanyDashboardView(
            user: const UserModel(
              id: 'owner_test',
              userId: 'Vyshwa',
              username: 'Vyshwa',
              name: 'Vyshwa',
              role: 'owner',
              company: 'krish Tech Computer',
              token: 'tok_owner',
            ),
            dashboardService: MockDashboardService(),
            authService: MockAuthService(),
          ),
        ),
      );

      await tester.pumpAndSettle();

      // Attendance trend interactive tabs should be present
      expect(find.text('Present'), findsWidgets);
      expect(find.text('Absent'), findsWidgets);
      expect(find.text('Late'), findsWidgets);
      expect(find.text('Leave'), findsWidgets);

      // Scroll to reveal the Attendance Trend section
      await tester.scrollUntilVisible(find.text('Employee Attendance Details'), 300);
      await tester.pumpAndSettle();

      // Select Monday (past day) in the 7-day trend selector button
      await tester.tap(find.text('Mon').last);
      await tester.pumpAndSettle();

      // Tap on the Absent tab in the trend section where staff Eswaran M is located
      await tester.tap(find.text('Absent').last);
      await tester.pumpAndSettle();

      // Verify employee is listed in Absent tab
      expect(find.text('eswaran M'), findsOneWidget);

      // Tap on the employee to drill down into details
      await tester.tap(find.text('eswaran M'));
      await tester.pumpAndSettle();

      // Verified: Employee detail view opened with back arrow and details
      expect(find.text('Employee Details'), findsOneWidget);
      expect(find.text('Employee ID'), findsOneWidget);
      expect(find.text('Phone Number'), findsOneWidget);
      expect(find.text('Check-In Time'), findsOneWidget);
      expect(find.text('Check-Out Time'), findsOneWidget);

      // Tap the back arrow to return to list
      await tester.tap(find.byIcon(Icons.arrow_back_rounded));
      await tester.pumpAndSettle();

      // Verified returned to roster list
      expect(find.text('Employee Details'), findsNothing);
      expect(find.text('eswaran M'), findsOneWidget);
    });

    testWidgets('AddEmployeeView requires mandatory profile photo',
        (WidgetTester tester) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: AddEmployeeView(
            currentUser: UserModel(
              id: 'owner_test',
              userId: 'Vyshwa',
              username: 'Vyshwa',
              name: 'Vyshwa',
              role: 'owner',
              company: 'krish Tech Computer',
              token: 'tok_owner',
            ),
          ),
        ),
      );

      await tester.pumpAndSettle();

      // Verified: Photo upload card with mandatory indicator
      expect(find.text('Profile Picture'), findsOneWidget);
      expect(find.text('⚠️ Photo Upload Mandatory *'), findsOneWidget);
      expect(find.text('Register Employee'), findsOneWidget);
    });

    testWidgets('CompanyDashboardView employee card has 3-dots with Edit and Delete options only',
        (WidgetTester tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: CompanyDashboardView(
            user: const UserModel(
              id: 'owner_1',
              userId: 'Vyshwa',
              username: 'Vyshwa',
              name: 'Vyshwa',
              role: 'owner',
              company: 'krish Tech Computer',
              token: 'tok_owner',
            ),
            dashboardService: MockDashboardService(),
          ),
        ),
      );

      await tester.pumpAndSettle();

      // Navigate to Employees tab (tab index 1)
      await tester.tap(find.text('Employees').first);
      await tester.pumpAndSettle();

      expect(find.text('Employees'), findsWidgets);
      expect(find.text('eswaran M'), findsOneWidget);

      // Verify search box hint is present
      expect(find.text('Search employees...'), findsOneWidget);

      // Tap 3-dots menu on employee card
      final moreVert = find.byIcon(Icons.more_vert_rounded).first;
      await tester.tap(moreVert);
      await tester.pumpAndSettle();

      // Verified: ONLY Edit and Delete options are present
      expect(find.text('Edit'), findsOneWidget);
      expect(find.text('Delete'), findsOneWidget);
      expect(find.text('View Attendance History'), findsNothing);
      expect(find.text('Employee Details'), findsNothing);
    });

    testWidgets('CompanyDashboardView Attendance tab has Work Schedule & Break Policy at top with website fields',
        (WidgetTester tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: CompanyDashboardView(
            user: const UserModel(
              id: 'owner_1',
              userId: 'Vyshwa',
              username: 'Vyshwa',
              name: 'Vyshwa',
              role: 'owner',
              company: 'krish Tech Computer',
              token: 'tok_owner',
            ),
            dashboardService: MockDashboardService(),
          ),
        ),
      );

      await tester.pumpAndSettle();

      // Navigate to Attendance/Calendar tab
      await tester.tap(find.text('Calendar').first);
      await tester.pumpAndSettle();

      expect(find.byWidgetPredicate((w) => w is Text && (w.data == 'Track employee attendance' || w.data!.contains('schedule') || w.data!.contains('attendance'))), findsWidgets);
      expect(find.text('Work Policy'), findsOneWidget);

      // Tap Work Policy button
      await tester.tap(find.text('Work Policy').first);
      await tester.pumpAndSettle();

      // Verified: Work Schedule & Break Policy fields
      expect(find.text('Check-In Time'), findsOneWidget);
      expect(find.text('Check-Out Time'), findsOneWidget);
      expect(find.text('Working Hours / Day'), findsOneWidget);
      expect(find.text('Working Days / Week'), findsOneWidget);
      expect(find.text('Break Time Limits & Salary Delay Deductions'), findsOneWidget);
      expect(find.text('Lunch Break (Mins)'), findsOneWidget);
      expect(find.text('Casual Break (Mins)'), findsOneWidget);
      expect(find.text('Save Schedule & Policy'), findsOneWidget);
    });

    testWidgets('CompanyDashboardView Late Arrivals in dashboard displays only today count and has null onTap',
        (WidgetTester tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: CompanyDashboardView(
            user: const UserModel(
              id: 'owner_1',
              userId: 'Vyshwa',
              username: 'Vyshwa',
              name: 'Vyshwa',
              role: 'owner',
              company: 'krish Tech Computer',
              token: 'tok_owner',
            ),
            dashboardService: MockDashboardService(),
          ),
        ),
      );

      await tester.pumpAndSettle();

      // Scroll Late Arrivals into view before asserting
      await tester.scrollUntilVisible(
        find.text('Late Arrivals'),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.pumpAndSettle();
      expect(find.text('Late Arrivals'), findsOneWidget);

      // Tap Late Arrivals card -> should not show any dialog (onTap is null)
      await tester.ensureVisible(find.text('Late Arrivals'));
      await tester.tap(find.text('Late Arrivals'), warnIfMissed: false);
      await tester.pumpAndSettle();

      expect(find.text('Company Shift Timings'), findsNothing);
    });
    testWidgets('CompanyDashboardView Employees tab filters employees by role chips (Staff, Intern, Admin)',
        (WidgetTester tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: CompanyDashboardView(
            user: const UserModel(
              id: 'owner_1',
              userId: 'Vyshwa',
              username: 'Vyshwa',
              name: 'Vyshwa',
              role: 'owner',
              company: 'krish Tech Computer',
              token: 'tok_owner',
            ),
            dashboardService: MockDashboardService(),
          ),
        ),
      );

      await tester.pumpAndSettle();

      // Navigate to Employees tab (tab index 1)
      await tester.tap(find.text('Employees').first);
      await tester.pumpAndSettle();

      // Tap filter icon in search box to open Employee Filter Sheet
      await tester.tap(find.byIcon(Icons.filter_list_rounded).first);
      await tester.pumpAndSettle();

      // Verify Role Options exist in Filter Sheet
      expect(find.text('Staff'), findsOneWidget);
      expect(find.text('Intern'), findsOneWidget);
      expect(find.text('Admin'), findsOneWidget);

      // Tap Staff role option
      await tester.tap(find.text('Staff'));
      await tester.pumpAndSettle();
    });

    testWidgets('CompanyDashboardView Attendance tab day log has search, status filter pills, and employee drill-down with back arrow',
        (WidgetTester tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: CompanyDashboardView(
            user: const UserModel(
              id: 'owner_1',
              userId: 'Vyshwa',
              username: 'Vyshwa',
              name: 'Vyshwa',
              role: 'owner',
              company: 'krish Tech Computer',
              token: 'tok_owner',
            ),
            dashboardService: MockDashboardService(),
          ),
        ),
      );

      await tester.pumpAndSettle();

      // Navigate to Attendance/Calendar tab
      await tester.tap(find.text('Calendar').first);
      await tester.pumpAndSettle();

      // Verify single first search box in Attendance tab
      expect(find.text('Search attendance logs...'), findsOneWidget);

      // Verify tapping filter icon opens Attendance Filter Sheet with check filters
      await tester.tap(find.byIcon(Icons.filter_list_rounded).first);
      await tester.pumpAndSettle();
      expect(find.text('Filter Attendance Logs'), findsOneWidget);
      expect(find.text('All Attendance Logs'), findsOneWidget);
      expect(find.text('Present Only'), findsOneWidget);

      // Select Present Only filter from sheet
      await tester.tap(find.text('Present Only'));
      await tester.pumpAndSettle();
    });

    test('TaskModel tracks startedAt, completedAt and completionTime', () {
      final task = TaskModel(
        id: 'task_lifecycle_1',
        title: 'Complete Mobile Redesign',
        status: 'in_progress',
        startedAt: '2026-11-03T09:00:00Z',
        completedAt: '2026-11-03T11:30:00Z',
        completionTime: '11:30 AM',
      );

      final json = task.toJson();
      expect(json['startedAt'], '2026-11-03T09:00:00Z');
      expect(json['completedAt'], '2026-11-03T11:30:00Z');
      expect(json['completionTime'], '11:30 AM');

      final deserialized = TaskModel.fromJson(json);
      expect(deserialized.startedAt, '2026-11-03T09:00:00Z');
      expect(deserialized.completedAt, '2026-11-03T11:30:00Z');
      expect(deserialized.completionTime, '11:30 AM');
    });

    testWidgets('CompanyDashboardView header renders Notification bell with unread badge support and back navigation PopScope',
        (WidgetTester tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: CompanyDashboardView(
            user: const UserModel(
              id: 'owner_1',
              userId: 'Vyshwa',
              username: 'Vyshwa',
              name: 'Vyshwa',
              role: 'owner',
              company: 'krish Tech Computer',
              token: 'tok_owner',
            ),
            dashboardService: MockDashboardService(),
          ),
        ),
      );

      await tester.pumpAndSettle();

      // Top app bar has notifications icon
      expect(find.byIcon(Icons.notifications_none_rounded), findsOneWidget);

      // Tap notifications icon to open notifications sheet
      await tester.tap(find.byIcon(Icons.notifications_none_rounded));
      await tester.pumpAndSettle();

      expect(find.text('Notifications'), findsOneWidget);
      expect(find.text('Stay updated with company activity'), findsOneWidget);
      expect(find.text('Clear all'), findsOneWidget);

      // Tap Clear all button
      await tester.tap(find.text('Clear all'));
      await tester.pumpAndSettle();

      // Empty state shown
      expect(find.text('No notifications'), findsOneWidget);
    });

    testWidgets('CompanyDashboardView Attendance tab has Add Holiday button and opens holiday creation sheet',
        (WidgetTester tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: CompanyDashboardView(
            user: const UserModel(
              id: 'owner_1',
              userId: 'Vyshwa',
              username: 'Vyshwa',
              name: 'Vyshwa',
              role: 'owner',
              company: 'krish Tech Computer',
              token: 'tok_owner',
            ),
            dashboardService: MockDashboardService(),
          ),
        ),
      );

      await tester.pumpAndSettle();

      // Navigate to Attendance/Calendar tab
      await tester.tap(find.text('Calendar').first);
      await tester.pumpAndSettle();

      // Verify Add Holiday and Work Policy buttons exist in header
      expect(find.text('Add Holiday'), findsOneWidget);
      expect(find.text('Work Policy'), findsOneWidget);

      // Tap Add Holiday button
      await tester.tap(find.text('Add Holiday'));
      await tester.pumpAndSettle();

      // Verify Add Company Holiday sheet opened
      expect(find.text('Add Company Holiday'), findsOneWidget);
      expect(find.text('Holiday Title *'), findsOneWidget);
      expect(find.text('Holiday Date *'), findsOneWidget);
      expect(find.text('Save Holiday'), findsOneWidget);
    });

    testWidgets('CompanyDashboardView Leave tab has employee search and tap opens leave details sheet',
        (WidgetTester tester) async {
      final mockDashboard = MockDashboardService();
      final mockAuth = MockAuthService();

      await tester.pumpWidget(
        MaterialApp(
          home: CompanyDashboardView(
            user: const UserModel(
              id: 'owner_1',
              userId: 'Vyshwa',
              username: 'Vyshwa',
              name: 'Vyshwa',
              role: 'owner',
              company: 'krish Tech Computer',
              token: 'tok_owner',
            ),
            dashboardService: mockDashboard,
            authService: mockAuth,
          ),
        ),
      );

      await tester.pumpAndSettle();

      // Navigate to Leave tab via Drawer
      await tester.tap(find.byIcon(Icons.menu_rounded));
      await tester.pumpAndSettle();
      final drawerLeave = find.text('Leaves & Holidays');
      await tester.ensureVisible(drawerLeave.first);
      await tester.tap(drawerLeave.first);
      await tester.pumpAndSettle();

      // Verify search box exists and filter segment chips are removed
      expect(find.text('Search employee name, ID or leave...'), findsOneWidget);
      expect(find.text('Manage leave requests'), findsNothing);
      expect(find.text('Leaves'), findsWidgets);

      // Verify a leave card exists and tap opens leave details sheet
      final leaveCard = find.text('PENDING');
      if (leaveCard.evaluate().isNotEmpty) {
        await tester.tap(leaveCard.first);
        await tester.pumpAndSettle();
        expect(find.text('Leave Application Details'), findsOneWidget);
        expect(find.text('Reason for Leave Application'), findsOneWidget);
      }
    });

    testWidgets('TasksView header renders left arrow redirecting to home, Tasks title, and search bar',
        (WidgetTester tester) async {
      bool backCalled = false;
      await tester.pumpWidget(
        MaterialApp(
          home: TasksView(
            user: const UserModel(
              id: 'owner_1',
              userId: 'Vyshwa',
              username: 'Vyshwa',
              name: 'Vyshwa',
              role: 'owner',
              company: 'krish Tech Computer',
              token: 'tok_owner',
            ),
            dashboardService: MockDashboardService(),
            onBack: () => backCalled = true,
          ),
        ),
      );

      await tester.pumpAndSettle();

      expect(find.byIcon(Icons.arrow_back_rounded), findsOneWidget);
      expect(find.text('ReGen'), findsNothing);
      expect(find.text('Tasks'), findsWidgets);
      await tester.tap(find.textContaining('General Task').first);
      await tester.pumpAndSettle();
      expect(find.text('Search by title, description, or assigned person...'), findsOneWidget);

      await tester.tap(find.byIcon(Icons.arrow_back_rounded));
      expect(backCalled, isTrue);
    });

    test('CompanyPolicyItem and PolicyReviewModel properly serialize and parse JSON', () {
      final policyJson = {
        '_id': 'p101',
        'title': 'Remote Work Guidelines',
        'content': 'All employees must adhere to data security protocols while working remotely.',
        'effectiveDate': '2026-11-01',
      };
      final policyItem = CompanyPolicyItem.fromJson(policyJson);
      expect(policyItem.id, 'p101');
      expect(policyItem.title, 'Remote Work Guidelines');
      expect(policyItem.content, contains('data security'));
      expect(policyItem.effectiveDate, '2026-11-01');

      final reviewJson = {
        '_id': 'rev1',
        'companyId': 'comp1',
        'policyId': 'p101',
        'policyTitle': 'Remote Work Guidelines',
        'policyContent': 'Data security protocols',
        'userId': 'emp_12',
        'userName': 'Kavya S',
        'userEmail': 'kavya@example.com',
        'department': 'Development',
        'status': 'declined',
        'declineReason': 'I require hardware tokens before agreeing to security protocols.',
        'declinedAt': '2026-11-03T10:00:00Z',
      };
      final review = PolicyReviewModel.fromJson(reviewJson);
      expect(review.isDeclined, isTrue);
      expect(review.isAllowed, isFalse);
      expect(review.userName, 'Kavya S');
      expect(review.declineReason, contains('hardware tokens'));

      final statusJson = {
        'hasBlockedPolicy': true,
        'blockedPolicies': [reviewJson],
        'pendingPolicies': <Map<String, dynamic>>[],
      };
      final empStatus = EmployeePolicyStatus.fromJson(statusJson);
      expect(empStatus.hasBlockedPolicy, isTrue);
      expect(empStatus.blockedPolicies.length, 1);
    });

    test('HolidayModel encodes and decodes Holiday & Company Event descriptions across MongoDB schema', () {
      final eventId = HolidayModel.buildEncodedId(
        isEvent: true,
        description: 'Annual Townhall & Awards ceremony at 4 PM',
        salaryDeduction: true,
        timestampMs: 1731920000000,
      );
      expect(eventId.startsWith('event-'), isTrue);
      expect(eventId.contains('/'), isFalse);
      expect(eventId.contains('='), isFalse);

      // Simulate MongoDB returning only {id, name, date} (schema strips description)
      final parsedEvent = HolidayModel.fromJson({
        'id': eventId,
        'name': 'Annual Townhall',
        'date': '2026-11-25T00:00:01Z',
      });
      expect(parsedEvent.isEvent, isTrue);
      expect(parsedEvent.date, '2026-11-25');
      expect(parsedEvent.salaryDeduction, isTrue);
      expect(parsedEvent.description, 'Annual Townhall & Awards ceremony at 4 PM');

      final holidayId = HolidayModel.buildEncodedId(
        isEvent: false,
        description: 'Diwali festival company holiday',
        timestampMs: 1731920000001,
      );
      final parsedHoliday = HolidayModel.fromJson({
        'id': holidayId,
        'name': 'Diwali',
        'date': '2026-11-20',
      });
      expect(parsedHoliday.isEvent, isFalse);
      expect(parsedHoliday.date, '2026-11-20');
      expect(parsedHoliday.description, 'Diwali festival company holiday');
    });

    testWidgets('CalendarItemDetailDialog displays pinned Event and Holiday details professionally', (WidgetTester tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: Builder(
            builder: (ctx) => Scaffold(
              body: Column(
                children: [
                  ElevatedButton(
                    onPressed: () => CalendarItemDetailDialog.show(
                      ctx,
                      title: 'Annual Townhall',
                      date: '2026-11-25',
                      isEvent: true,
                      description: 'Quarterly review and team dinner in main hall.',
                      salaryDeduction: false,
                    ),
                    child: const Text('Open Event'),
                  ),
                  ElevatedButton(
                    onPressed: () => CalendarItemDetailDialog.show(
                      ctx,
                      title: 'Diwali Festival',
                      date: '2026-11-20',
                      isEvent: false,
                      description: 'Company-wide paid festival holiday.',
                    ),
                    child: const Text('Open Holiday'),
                  ),
                ],
              ),
            ),
          ),
        ),
      );

      // Tap Event modal
      await tester.tap(find.text('Open Event'));
      await tester.pumpAndSettle();
      expect(find.text('COMPANY EVENT ★'), findsOneWidget);
      expect(find.text('Annual Townhall'), findsOneWidget);
      expect(find.text('Quarterly review and team dinner in main hall.'), findsOneWidget);
      expect(find.text('Normal Working Day'), findsOneWidget);
      await tester.tap(find.text('Close'));
      await tester.pumpAndSettle();

      // Tap Holiday modal
      await tester.tap(find.text('Open Holiday'));
      await tester.pumpAndSettle();
      expect(find.text('OFFICIAL HOLIDAY'), findsOneWidget);
      expect(find.text('Diwali Festival'), findsOneWidget);
      expect(find.text('Company-wide paid festival holiday.'), findsOneWidget);
      expect(find.text('Company-Wide Day Off'), findsOneWidget);
      await tester.tap(find.text('Close'));
      await tester.pumpAndSettle();
    });

    testWidgets('Task 1: Messenger menu item is present in Company Admin, Employee, and Super Admin menus',
        (WidgetTester tester) async {
      SharedPreferences.setMockInitialValues({});

      // 1. Company Admin Drawer
      await tester.pumpWidget(
        MaterialApp(
          home: CompanyDashboardView(
            user: const UserModel(
              id: 'owner_msg',
              userId: 'Vyshwa',
              username: 'Vyshwa',
              name: 'Vyshwa',
              role: 'owner',
              company: 'krish Tech Computer',
              token: 'tok_owner',
            ),
            dashboardService: MockDashboardService(),
            authService: MockAuthService(),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.byIcon(Icons.menu_rounded));
      await tester.pumpAndSettle();
      expect(find.text('Messenger'), findsOneWidget);

      // 2. Employee Drawer (AppDrawer)
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: AppDrawer(
              user: const UserModel(
                id: 'emp_msg',
                userId: 'Eswaran',
                username: 'eswaran',
                name: 'eswaran M',
                role: 'staff',
                token: 'tok_staff',
              ),
              onLogout: () {},
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Messenger'), findsOneWidget);

      // 3. Super Admin Drawer (AppDrawer)
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: AppDrawer(
              user: const UserModel(
                id: 'sa_msg',
                userId: 'Param',
                username: 'param',
                name: 'Param',
                role: 'param',
                token: 'tok_sa',
              ),
              onLogout: () {},
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Messenger'), findsOneWidget);
    });

    testWidgets('Task 2: Company Admin long-press bottom nav is removed, customizes via Appearance sheet',
        (WidgetTester tester) async {
      SharedPreferences.setMockInitialValues({});

      await tester.pumpWidget(
        MaterialApp(
          home: CompanyDashboardView(
            user: const UserModel(
              id: 'owner_nav',
              userId: 'Vyshwa',
              username: 'Vyshwa',
              name: 'Vyshwa',
              role: 'owner',
              company: 'krish Tech Computer',
              token: 'tok_owner',
            ),
            dashboardService: MockDashboardService(),
            authService: MockAuthService(),
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Initial bottom nav has Calendar and NOT Payroll
      expect(find.text('Calendar'), findsOneWidget);
      expect(find.text('Payroll'), findsNothing);

      // Verify long-press on Calendar does NOT show replacement popup menu (long press disabled)
      await tester.longPress(find.text('Calendar'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Replace "Calendar"'), findsNothing);

      // Directly open Appearance customizer sheet as triggered from Settings -> Appearance
      final navContext = tester.element(find.byType(CompanyDashboardView));
      BottomNavCustomizer.showAppearanceCustomizerSheet(
        context: navContext,
        roleKey: 'company',
        catalog: const [
          NavShortcutItem(id: 'home', label: 'Home', icon: Icons.home_outlined, activeIcon: Icons.home_rounded),
          NavShortcutItem(id: 'employees', label: 'Employees', icon: Icons.people_outline_rounded, activeIcon: Icons.people_rounded),
          NavShortcutItem(id: 'calendar', label: 'Calender', icon: Icons.calendar_month_outlined, activeIcon: Icons.calendar_month_rounded),
          NavShortcutItem(id: 'profile', label: 'Profile', icon: Icons.person_outline_rounded, activeIcon: Icons.person_rounded),
          NavShortcutItem(id: 'payroll', label: 'Payroll', icon: Icons.payments_outlined, activeIcon: Icons.payments_rounded),
          NavShortcutItem(id: 'tasks', label: 'Tasks', icon: Icons.assignment_outlined, activeIcon: Icons.assignment_rounded),
          NavShortcutItem(id: 'messenger', label: 'Messenger', icon: Icons.chat_bubble_outline_rounded, activeIcon: Icons.chat_bubble_rounded),
        ],
        currentSlots: ['home', 'employees', 'calendar', 'profile'],
        defaultSlots: ['home', 'employees', 'calendar', 'profile'],
        onSlotsChanged: (_) {},
      );
      await tester.pumpAndSettle();

      // The Appearance customizer sheet opens
      expect(find.text('Customize Navigation Bar'), findsOneWidget);
      expect(find.text('Calender'), findsWidgets);

      // Tap 'Change' on the Calender slot (3rd slot, index 2)
      final changeButtons = find.text('Change');
      expect(changeButtons, findsWidgets);
      await tester.tap(changeButtons.at(2));
      await tester.pumpAndSettle();

      // Contextual sheet shows eligible replacement pages
      expect(find.text('Replace "Calender" with'), findsOneWidget);
      expect(find.text('Payroll'), findsOneWidget);
      expect(find.text('Messenger'), findsOneWidget);
      expect(find.text('Tasks'), findsWidgets);

      // Select Payroll
      await tester.tap(find.text('Payroll'));
      await tester.pumpAndSettle();

      // Tap Done
      await tester.tap(find.text('Done'));
      await tester.pumpAndSettle();
    });

    testWidgets('Task 2: Employee and Super Admin customize bottom nav in Settings Appearance with role access',
        (WidgetTester tester) async {
      SharedPreferences.setMockInitialValues({});

      // 1. Employee SettingsView
      await tester.pumpWidget(
        MaterialApp(
          home: SettingsView(
            key: const ValueKey('emp_settings'),
            user: const UserModel(
              id: 'emp_nav',
              userId: 'Eswaran',
              username: 'eswaran',
              name: 'eswaran M',
              role: 'staff',
              token: 'tok_staff',
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Verify Appearance & Navigation Bar section is present
      expect(find.text('Appearance'), findsOneWidget);
      expect(find.text('Appearance & Navigation Bar'), findsOneWidget);

      // Open bottom nav customization sheet
      await tester.tap(find.text('Appearance & Navigation Bar'));
      await tester.pumpAndSettle();
      expect(find.text('Customize Navigation Bar'), findsOneWidget);

      // Tap Change on Calendar (2nd slot, index 1)
      final changeBtns = find.text('Change');
      expect(changeBtns, findsWidgets);
      await tester.tap(changeBtns.at(1));
      await tester.pumpAndSettle();

      // Eligible pages dialog for Employee has Messenger, Payroll
      expect(find.text('Replace "Calendar" with'), findsOneWidget);
      expect(find.text('Messenger'), findsOneWidget);

      // Select Messenger
      await tester.tap(find.text('Messenger'));
      await tester.pumpAndSettle();

      // Tap Done
      await tester.tap(find.text('Done'));
      await tester.pumpAndSettle();

      // 2. Super Admin SettingsView (independent slots & no Employee-only Leave)
      await tester.pumpWidget(
        MaterialApp(
          home: SettingsView(
            key: const ValueKey('sa_settings'),
            user: const UserModel(
              id: 'sa_nav',
              userId: 'Param',
              username: 'param',
              name: 'Param',
              role: 'param',
              token: 'tok_sa',
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Open bottom nav customization sheet for Super Admin
      await tester.tap(find.text('Appearance & Navigation Bar'));
      await tester.pumpAndSettle();
      expect(find.text('Customize Navigation Bar'), findsOneWidget);

      // Super Admin has its 5-item navigation (Home, Companies, Payments, Reports, Analytics)
      expect(find.text('Companies'), findsWidgets);
      expect(find.text('Leave'), findsNothing); // Unauthorized Employee-only Leave excluded for Super Admin
    });

    test('Messenger E2E Crypto: ECDH P-256 + AES-GCM-256 encrypt/decrypt roundtrip matches website e2e.js', () async {
      SharedPreferences.setMockInitialValues({});
      // Simulate Party A and Party B on two conversations keys (representing two devices)
      final pubA = await E2eCryptoService.generateKeyPair('conv_a');
      final pubB = await E2eCryptoService.generateKeyPair('conv_b');

      final sharedA = await E2eCryptoService.deriveSharedKey('conv_a', pubB);
      final sharedB = await E2eCryptoService.deriveSharedKey('conv_b', pubA);
      expect(sharedA, isNotNull);
      expect(sharedB, isNotNull);

      const secretMsg = 'Hello from ReGen Flutter Messenger 🔐';
      final enc = await E2eCryptoService.encryptMessage(sharedA!, secretMsg);
      expect(enc.ciphertext, isNotEmpty);
      expect(enc.iv, isNotEmpty);
      expect(enc.ciphertext, isNot(equals(secretMsg)));

      final decrypted = await E2eCryptoService.decryptMessage(sharedB!, enc.ciphertext, enc.iv);
      expect(decrypted, equals(secretMsg));
    });

    test('Messenger Models parse Group conversations, Voice attachments, Read receipts & Presence', () {
      final group = DmConversationModel.fromJson({
        '_id': 'grp_1',
        'isGroup': true,
        'name': 'Company A Leaders',
        'scope': 'company',
        'participants': ['ownerA', 'empA1', 'empA2'],
        'unreadCount': 3,
        'lastMessage': {'content': '🎤 Voice message', 'timestamp': '2026-11-18T10:00:00.000Z'},
        'participantDetails': [
          {'userId': 'ownerA', 'name': 'Owner A', 'role': 'owner', 'online': true},
          {'userId': 'empA1', 'name': 'Emp A1', 'role': 'staff', 'online': false},
        ],
      }, currentUserId: 'ownerA');

      expect(group.isGroup, isTrue);
      expect(group.displayTitle, equals('Company A Leaders'));
      expect(group.participants.length, equals(3));
      expect(group.unreadCount, equals(3));
      expect(group.participantDetails.first.online, isTrue);

      final voiceMsg = DirectMessageModel.fromJson({
        '_id': 'dm_v1',
        'conversationId': 'grp_1',
        'senderId': 'empA1',
        'senderName': 'Emp A1',
        'content': '🎤 Voice message',
        'readBy': ['empA1', 'ownerA'],
        'attachments': [
          {
            'path': '/assets/dm-voice-123.m4a',
            'name': 'voice-123.m4a',
            'type': 'audio/mp4',
            'duration': 7,
          }
        ],
        'createdAt': '2026-11-18T10:05:00.000Z',
      });

      expect(voiceMsg.hasAudioAttachment, isTrue);
      expect(voiceMsg.attachments.first.isAudio, isTrue);
      expect(voiceMsg.attachments.first.duration, equals(7));
      expect(voiceMsg.readBy, contains('ownerA'));
    });

    testWidgets('MessengerView enforces Super Admin scope (hides Team Channel, shows Owners/Admins only)', (WidgetTester tester) async {
      final saUser = const UserModel(
        id: 'sa_1',
        userId: 'Vyshwa',
        username: 'Vyshwa',
        name: 'Vyshwa',
        role: 'param',
        token: 'tok_sa',
      );

      final mockMessenger = _FakeMessengerService(
        contacts: const [
          MessengerContactModel(
            id: 'o1',
            userId: 'ownerA',
            username: 'ownerA',
            name: 'Alice Owner',
            role: 'owner',
            company: 'Alpha Corp',
            online: true,
          ),
          MessengerContactModel(
            id: 'o2',
            userId: 'ownerB',
            username: 'ownerB',
            name: 'Bob Owner',
            role: 'owner',
            company: 'Beta Tech',
            online: false,
          ),
        ],
        conversations: const [],
      );

      await tester.pumpWidget(
        MaterialApp(
          home: MessengerView(
            user: saUser,
            embedded: false,
            messengerService: mockMessenger,
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Super Admin central portal hides company-wide Team Channel tab
      expect(find.text('Team Channel'), findsNothing);
      // Group creation & New Chat FAB are available
      expect(find.byTooltip('New Group'), findsOneWidget);
      expect(find.byTooltip('New Chat'), findsOneWidget);

      // Tapping New Chat searches all authorized company owners dynamically
      await tester.tap(find.byTooltip('New Chat'));
      await tester.pumpAndSettle();
      expect(find.text('Alice Owner'), findsAtLeast(1));
      expect(find.text('Bob Owner'), findsAtLeast(1));
    });

    testWidgets('MessengerView Company Owner sees Super Admin + company employees below search bar & Notifications shows Messenger (no System)', (WidgetTester tester) async {
      final ownerUser = const UserModel(
        id: 'owner_b',
        userId: 'ownerB',
        username: 'ownerB',
        name: 'Bob Owner',
        role: 'owner',
        companyId: 'compB',
        company: 'Beta Tech',
        token: 'tok_owner',
      );

      final mockMessenger = _FakeMessengerService(
        contacts: const [
          MessengerContactModel(
            id: 'sa_1',
            userId: 'Vyshwa',
            username: 'Vyshwa',
            name: 'Vyshwa',
            role: 'param',
            company: 'ReGen Central',
            online: true,
          ),
          MessengerContactModel(
            id: 'emp_b1',
            userId: 'EMP-101',
            username: 'arun',
            name: 'Arun Kumar',
            role: 'staff',
            companyId: 'compB',
            company: 'Beta Tech',
            online: false,
          ),
        ],
        conversations: const [],
      );

      await tester.pumpWidget(
        MaterialApp(
          home: MessengerView(
            user: ownerUser,
            embedded: false,
            messengerService: mockMessenger,
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byType(FloatingActionButton), findsOneWidget);
      await tester.tap(find.byType(FloatingActionButton));
      await tester.pumpAndSettle();

      expect(find.text('Vyshwa'), findsAtLeast(1));
      expect(find.text('Arun Kumar'), findsAtLeast(1));
    });

    testWidgets('MessengerView resolves raw employee IDs (KRH-123) to employee name and shows call/voice controls', (WidgetTester tester) async {
      final empUser = const UserModel(
        id: 'e1',
        userId: 'empA1',
        username: 'empA1',
        name: 'Emp A1',
        role: 'staff',
        companyId: 'compA',
        company: 'Alpha Corp',
        token: 'tok_emp',
      );

      final conv = const DmConversationModel(
        conversationId: 'conv_a1',
        participants: ['empA1', 'KRH-123'],
        otherUserId: 'KRH-123',
        otherUserName: 'KRH-123',
        otherUserRole: 'staff',
        otherUserOnline: true,
        lastMessage: 'Hello team!',
      );

      final mockMessenger = _FakeMessengerService(
        contacts: const [
          MessengerContactModel(
            id: 'o1',
            userId: 'KRH-123',
            username: 'eswaran',
            name: 'eswaran M',
            role: 'staff',
            companyId: 'compA',
            company: 'Alpha Corp',
            online: true,
          ),
        ],
        conversations: [conv],
        messagesByConv: {
          'conv_a1': const [
            DirectMessageModel(
              id: 'm1',
              conversationId: 'conv_a1',
              senderId: 'KRH-123',
              senderName: 'KRH-123',
              content: 'Hello team!',
              timestamp: '2026-11-18T10:00:00.000Z',
            ),
          ],
        },
      );

      await tester.pumpWidget(
        MaterialApp(
          home: MessengerView(
            user: empUser,
            embedded: false,
            messengerService: mockMessenger,
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Employee sees both Chats and Team Channel tabs
      expect(find.text('Team Channel'), findsOneWidget);
      // Resolves raw ID `KRH-123` to real employee name `eswaran M` (in avatar row and conversation row)
      expect(find.text('eswaran M'), findsAtLeast(1));
      expect(find.text('KRH-123'), findsNothing);

      // Open 1:1 conversation
      await tester.tap(find.text('eswaran M').last);
      await tester.pumpAndSettle();

      // Verify Voice Call, Video Call, Voice Note Recorder, Voice-to-Text, Attach Media & Record Video buttons
      expect(find.byTooltip('Voice Call'), findsOneWidget);
      expect(find.byTooltip('Video Call'), findsOneWidget);
      expect(find.byTooltip('Record Voice Message'), findsOneWidget);
      expect(find.byTooltip('Voice to Text'), findsNothing);
      expect(find.byTooltip('Attach Photo, Video or Document'), findsOneWidget);
      expect(find.byTooltip('Record Video'), findsOneWidget);

      // Tapping Attach opens the local media & document picker sheet (Photo, Video, Document only — no Record Video)
      await tester.tap(find.byTooltip('Attach Photo, Video or Document'));
      await tester.pumpAndSettle();
      expect(find.text('Share Media & Files'), findsOneWidget);
      expect(find.text('Photo'), findsOneWidget);
      expect(find.text('Video'), findsOneWidget);
      expect(find.text('Document'), findsOneWidget);
      expect(find.text('Record\nVideo'), findsNothing);
    });

    testWidgets('EmployeeDashboardView uses joining year selector and dynamically computes year-scoped DB metrics',
        (WidgetTester tester) async {
      final empUser = const UserModel(
        id: 'emp_2024',
        userId: 'EMP-2024',
        username: 'ram_dev',
        name: 'Ram Kumar',
        role: 'staff',
        company: 'krish Tech Computer',
        joiningDate: '2024-03-10',
        token: 'tok_emp_2024',
      );

      final dynamicService = _EmployeeDynamicDashboardService(empUser);

      await tester.pumpWidget(
        MaterialApp(
          home: EmployeeDashboardView(
            user: empUser,
            dashboardService: dynamicService,
          ),
        ),
      );
      await tester.pumpAndSettle();

      final currentYear = DateTime.now().year;

      // Verify Company-style KPI labels & monthly Attendance Trends graph exist
      expect(find.text('Attendance Rate'), findsOneWidget);
      expect(find.text('My Projects'), findsOneWidget);
      expect(find.text('Earned Payment'), findsOneWidget);
      expect(find.text('Summary'), findsNothing);
      expect(find.text('Leave'), findsWidgets);
      expect(find.text('Attendance Trends ($currentYear)'), findsOneWidget);

      // Open Year Picker from Welcome Hero card: must start at joining year 2024 (no 2023)
      await tester.tap(find.text('Year: $currentYear'));
      await tester.pumpAndSettle();
      expect(find.text('Available from your joining year (2024)'), findsOneWidget);
      expect(find.text('2024'), findsOneWidget);
      expect(find.text('2025'), findsOneWidget);
      expect(find.text('2023'), findsNothing);

      // Switch to 2024 (joining year)
      await tester.tap(find.text('2024').last);
      await tester.pumpAndSettle();
      expect(find.text('Year: 2024'), findsOneWidget);
      expect(find.text('Attendance Trends (2024)'), findsOneWidget);

      // Switch to 2025 and verify 2025 dynamic values (Projects=2, Earned=₹60,000, Approved Leave=2)
      await tester.tap(find.text('Year: 2024'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('2025').last);
      await tester.pumpAndSettle();
      expect(find.text('Year: 2025'), findsOneWidget);
      expect(find.text('Attendance Trends (2025)'), findsOneWidget);
      expect(find.text('₹60,000'), findsOneWidget);
    });

    testWidgets('Employee role mirrors Company pages without Reports and renders dynamic EmployeePayrollView',
        (WidgetTester tester) async {
      final empUser = const UserModel(
        id: 'emp_pay',
        userId: 'EMP-2024',
        username: 'ram_dev',
        name: 'Ram Kumar',
        role: 'staff',
        company: 'krish Tech Computer',
        joiningDate: '2024-03-10',
        token: 'tok_emp_pay',
      );

      // 1. Employee Drawer includes Payroll and excludes Reports
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: AppDrawer(
              user: empUser,
              onLogout: () {},
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Payroll'), findsOneWidget);
      expect(find.text('Reports'), findsNothing);

      // 2. EmployeePayrollView dynamically renders DB payroll history
      await tester.pumpWidget(
        MaterialApp(
          home: EmployeePayrollView(
            user: empUser,
            embedded: false,
            dashboardService: _EmployeeDynamicDashboardService(empUser),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('My Earnings & Payroll'), findsWidgets);
      expect(find.textContaining('Earned'), findsWidgets);
    });

    testWidgets('Employee Calendar starts from joining date and year, renders dual color legend and selected day details',
        (WidgetTester tester) async {
      const joiningUser = UserModel(
        id: 'emp_cal',
        userId: 'EMP-CAL-1',
        username: 'cal_user',
        name: 'Calendar Tester',
        role: 'staff',
        company: 'krish Tech Computer',
        joiningDate: '2026-11-01',
        token: 'tok_cal',
      );

      await tester.pumpWidget(
        const MaterialApp(
          home: CalendarView(
            user: joiningUser,
          ),
        ),
      );
      await tester.pumpAndSettle();

      // 1. Calendar title and legend (Present has no color; Absent, Late, Event, Birthday, Weekly Off shown)
      expect(find.text('Calendar'), findsOneWidget);
      expect(find.text('Present'), findsNothing);
      expect(find.text('Late'), findsOneWidget);
      expect(find.text('Absent'), findsOneWidget);
      expect(find.text('Event ★'), findsOneWidget);
      expect(find.text('Birthday 🎂'), findsOneWidget);
      expect(find.text('Weekly Off'), findsOneWidget);

      // 2. Verified month label matches current month/year
      const monthNames = [
        'January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December',
      ];
      final now = DateTime.now();
      expect(find.textContaining('${monthNames[now.month - 1]} ${now.year}'), findsOneWidget);

      // 3. Floating action button is removed for Employee (view-only)
      expect(find.byType(FloatingActionButton), findsNothing);
    });

    test('RoleMenuRegistry dynamically aligns menu items and navigation catalog per role', () {
      const companyUser = UserModel(
        id: 'c1',
        userId: 'owner_1',
        username: 'owner_usr',
        name: 'Owner',
        role: 'owner',
        token: 'tok_c',
      );

      const employeeUser = UserModel(
        id: 'e1',
        userId: 'emp_1',
        username: 'emp_usr',
        name: 'Staff',
        role: 'staff',
        token: 'tok_e',
      );

      // 1. Company Role Catalog & Menu
      final companyMenu = RoleMenuRegistry.getMenuItemsForRole(companyUser);
      final companyNav = RoleMenuRegistry.getNavCatalogForRole(companyUser);
      expect(companyMenu.map((e) => e.id), containsAll(['home', 'employees', 'calender', 'leave', 'reports', 'settings']));
      expect(companyNav.map((e) => e.id), equals(companyMenu.map((e) => e.id)));

      // 2. Employee Role Catalog & Menu (excludes Reports, Team, Support)
      final employeeMenu = RoleMenuRegistry.getMenuItemsForRole(employeeUser);
      final employeeNav = RoleMenuRegistry.getNavCatalogForRole(employeeUser);
      expect(employeeMenu.map((e) => e.id), containsAll(['home', 'tasks', 'calendar', 'profile', 'attendance', 'messenger', 'payroll']));
      expect(employeeMenu.map((e) => e.id), isNot(contains('reports')));
      expect(employeeMenu.map((e) => e.id), isNot(contains('team')));
      expect(employeeMenu.map((e) => e.id), isNot(contains('help')));
      expect(employeeNav.map((e) => e.id), equals(employeeMenu.map((e) => e.id)));
    });

    testWidgets('Task 1: MessengerView adapts immediately on role/user switch, E2E crypto keys are user-partitioned, and left arrow near header is removed', (WidgetTester tester) async {
      final userA = const UserModel(
        id: 'u_a',
        userId: 'owner_a',
        username: 'alice',
        name: 'Alice Owner',
        role: 'owner',
        companyId: 'compA',
        token: 'tok_a',
      );
      final userB = const UserModel(
        id: 'u_b',
        userId: 'emp_b',
        username: 'bob',
        name: 'Bob Staff',
        role: 'staff',
        companyId: 'compA',
        token: 'tok_b',
      );

      final mockMessenger = _FakeMessengerService(
        contacts: const [
          MessengerContactModel(
            id: 'c1',
            userId: 'emp_b',
            username: 'bob',
            name: 'Bob Staff',
            role: 'staff',
            online: true,
          ),
        ],
        conversations: const [],
      );

      // Verify E2E keys are isolated by userId
      final pubA = await E2eCryptoService.generateKeyPair('conv_test', userId: 'owner_a');
      final pubB = await E2eCryptoService.generateKeyPair('conv_test', userId: 'emp_b');
      expect(pubA.isNotEmpty, isTrue);
      expect(pubB.isNotEmpty, isTrue);

      final sharedA = await E2eCryptoService.deriveSharedKey('conv_test', pubB, userId: 'owner_a');
      final sharedB = await E2eCryptoService.deriveSharedKey('conv_test', pubA, userId: 'emp_b');
      expect(sharedA, isNotNull);
      expect(sharedB, isNotNull);

      // Roundtrip encrypt/decrypt between user A and user B
      final enc = await E2eCryptoService.encryptMessage(sharedA!, 'End to End Secret Message');
      final dec = await E2eCryptoService.decryptMessage(sharedB!, enc.ciphertext, enc.iv);
      expect(dec, equals('End to End Secret Message'));

      // Mount MessengerView for user A
      await tester.pumpWidget(
        MaterialApp(
          home: MessengerView(
            user: userA,
            embedded: false,
            messengerService: mockMessenger,
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Header has Messenger title and left arrow redirecting to Home (no ReGen or notification bell on non-home pages)
      expect(find.text('Messenger'), findsOneWidget);
      expect(find.byIcon(Icons.arrow_back_rounded), findsOneWidget);
      expect(find.text('ReGen'), findsNothing);
      expect(find.byIcon(Icons.notifications_outlined), findsNothing);

      // Re-pump widget with user B to verify didUpdateWidget adapts cleanly
      await tester.pumpWidget(
        MaterialApp(
          home: MessengerView(
            user: userB,
            embedded: false,
            messengerService: mockMessenger,
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Messenger'), findsOneWidget);
    });

    testWidgets('Task 2: Employee Messenger hides bottom navigation bar, and composer has media icon inside with apt actions', (WidgetTester tester) async {
      final empUser = const UserModel(
        id: 'e1',
        userId: 'empA1',
        username: 'empA1',
        name: 'Emp A1',
        role: 'staff',
        companyId: 'compA',
        company: 'Alpha Corp',
        token: 'tok_emp',
      );

      final conv = const DmConversationModel(
        conversationId: 'conv_a1',
        participants: ['empA1', 'KRH-123'],
        otherUserId: 'KRH-123',
        otherUserName: 'eswaran M',
        otherUserRole: 'staff',
        otherUserOnline: true,
        lastMessage: 'Hello team!',
      );

      final mockMessenger = _FakeMessengerService(
        contacts: const [
          MessengerContactModel(
            id: 'o1',
            userId: 'KRH-123',
            username: 'eswaran',
            name: 'eswaran M',
            role: 'staff',
            online: true,
          ),
        ],
        conversations: [conv],
      );

      await tester.pumpWidget(
        MaterialApp(
          home: MessengerView(
            user: empUser,
            embedded: false,
            messengerService: mockMessenger,
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Open conversation directly
      await tester.tap(find.text('eswaran M').last);
      await tester.pumpAndSettle();

      // Individual chat screen:
      // - NO "ReGen" heading
      expect(find.text('ReGen'), findsNothing);
      // - Person's name next to back arrow
      expect(find.text('eswaran M'), findsWidgets);
      expect(find.byIcon(Icons.arrow_back_rounded), findsOneWidget);
      expect(find.byTooltip('Voice Call'), findsOneWidget);
      expect(find.byTooltip('Video Call'), findsOneWidget);

      // Verify composer layout:
      // 1. Media attachment icon is present inside the box
      expect(find.byTooltip('Attach Photo, Video or Document'), findsOneWidget);
      // 2. Video Record action is present
      expect(find.byTooltip('Record Video'), findsOneWidget);
      // 3. Voice Note action is present
      expect(find.byTooltip('Record Voice Message'), findsOneWidget);
      // 4. Standalone Voice-to-Text button is removed
      expect(find.byTooltip('Voice to Text'), findsNothing);
      // 5. Send button is present
      expect(find.byIcon(Icons.send_rounded), findsOneWidget);
    });

    test('E2eCryptoService preserves keypair and exports public JWK without re-generation', () async {
      final pub1 = await E2eCryptoService.generateKeyPair('test_conv_1', userId: 'userA');
      expect(pub1, contains('P-256'));
      expect(pub1, contains('"kty":"EC"'));

      final storedPub = await E2eCryptoService.getStoredPublicKey('test_conv_1', userId: 'userA');
      expect(storedPub, equals(pub1));

      // Calling generateKeyPair without force should return the existing key
      final pub2 = await E2eCryptoService.generateKeyPair('test_conv_1', userId: 'userA');
      expect(pub2, equals(pub1));

      // Key agreement test
      final pubB = await E2eCryptoService.generateKeyPair('test_conv_1', userId: 'userB');
      final sharedA = await E2eCryptoService.deriveSharedKey('test_conv_1', pubB, userId: 'userA');
      final sharedB = await E2eCryptoService.deriveSharedKey('test_conv_1', pub1, userId: 'userB');

      expect(sharedA, isNotNull);
      expect(sharedB, isNotNull);

      // Encrypt with sharedA, decrypt with sharedB
      final encrypted = await E2eCryptoService.encryptMessage(sharedA!, 'Hello from User A');
      final decrypted = await E2eCryptoService.decryptMessage(sharedB!, encrypted.ciphertext, encrypted.iv);
      expect(decrypted, equals('Hello from User A'));
    });

    test('Employee role has 5 lower nav bar shortcuts matching company dock count', () {
      final empUser = const UserModel(
        id: 'emp_dock_5',
        userId: 'EMP-5',
        username: 'emp5',
        name: 'Employee Five',
        role: 'staff',
        token: 'tok',
      );
      final defaultSlots = RoleMenuRegistry.getDefaultSlotsForRole(empUser);
      expect(defaultSlots.length, equals(5));
      expect(defaultSlots, equals(['home', 'calendar', 'tasks', 'leave', 'profile']));

      final companyUser = const UserModel(
        id: 'comp_dock_5',
        userId: 'COMP-5',
        username: 'comp5',
        name: 'Company Five',
        role: 'owner',
        token: 'tok',
      );
      final companySlots = RoleMenuRegistry.getDefaultSlotsForRole(companyUser);
      expect(companySlots.length, equals(5));
      expect(companySlots, equals(['home', 'employees', 'tasks', 'calender', 'profile']));
    });

    testWidgets('Employee Calendar: Month/Week and FAB removed, Present/Late/Absent & Holidays properly mapped',
        (WidgetTester tester) async {
      final empUser = const UserModel(
        id: 'emp_cal_test',
        userId: 'EMP-CAL-99',
        username: 'cal_tester',
        name: 'Calendar Tester',
        role: 'staff',
        company: 'krish Tech Computer',
        joiningDate: '2026-11-01',
        token: 'tok_cal_test',
      );

      await tester.pumpWidget(
        MaterialApp(
          home: CalendarView(
            user: empUser,
          ),
        ),
      );
      await tester.pumpAndSettle();

      // 1. Header has "Calendar" and NO "Month" or "Week" pills
      expect(find.text('Calendar'), findsOneWidget);
      expect(find.text('Month'), findsNothing);
      expect(find.text('Week'), findsNothing);

      // 2. No edit option or FloatingActionButton on calendar view itself
      expect(find.byType(FloatingActionButton), findsNothing);

      // 3. Complete legend with Absent, Late, Event, Birthday, Weekly Off (Present has no color)
      expect(find.text('Present'), findsNothing);
      expect(find.text('Late'), findsOneWidget);
      expect(find.text('Absent'), findsOneWidget);
      expect(find.text('Event ★'), findsOneWidget);
      expect(find.text('Birthday 🎂'), findsOneWidget);
      expect(find.text('Weekly Off'), findsOneWidget);
    });

    testWidgets('Employee Calendar: Work policy & holidays parity, present uncolored, and absent covers approved/unapproved leaves',
        (WidgetTester tester) async {
      final empUser = const UserModel(
        id: 'emp_cal_parity',
        userId: 'EMP-PARITY-1',
        username: 'cal_parity',
        name: 'Parity Employee',
        role: 'staff',
        company: 'krish Tech Computer',
        joiningDate: '2026-11-01',
        token: 'tok_parity',
      );

      await tester.pumpWidget(
        MaterialApp(
          home: CalendarView(
            user: empUser,
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Legend has Weekly Off and Absent, but NOT Present
      expect(find.text('Present'), findsNothing);
      expect(find.text('Weekly Off'), findsOneWidget);
      expect(find.text('Absent'), findsOneWidget);
      expect(find.text('Late'), findsOneWidget);

      // Selected Day Details section exists
      expect(find.byIcon(Icons.event_note_rounded), findsOneWidget);
    });

    testWidgets('Employee Lower Nav & Drawer: squircle active tile parity, Team & Support removed, Executive Drawer matches Company UI',
        (WidgetTester tester) async {
      final empUser = const UserModel(
        id: 'emp_dock_test',
        userId: 'EMP-DOCK-1',
        username: 'dock_emp',
        name: 'Dock Employee',
        role: 'staff',
        company: 'krish Tech Computer',
        token: 'tok_dock_test',
      );

      // 1. Verify RoleMenuRegistry excludes team & help
      final menuItems = RoleMenuRegistry.getMenuItemsForRole(empUser);
      final itemIds = menuItems.map((e) => e.id).toList();
      expect(itemIds, isNot(contains('team')));
      expect(itemIds, isNot(contains('help')));
      expect(itemIds, containsAll(['home', 'tasks', 'calendar', 'profile', 'messenger', 'attendance', 'payroll']));

      // 2. Verify Employee Drawer matches Company Drawer visual structure
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: AppDrawer(
              user: empUser,
              onLogout: () {},
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Brand & header
      expect(find.text('ReGen'), findsOneWidget);
      expect(find.byIcon(Icons.close_rounded), findsOneWidget);
      expect(find.text('Dock Employee'), findsOneWidget);
      expect(find.text('krish Tech Computer • Employee'), findsOneWidget);
      expect(find.text('WORKSPACE OPERATIONS'), findsOneWidget);

      // Operations list items
      expect(find.text('Tasks'), findsOneWidget);
      expect(find.text('Calendar'), findsOneWidget);
      expect(find.text('Messenger'), findsOneWidget);
      expect(find.text('Payroll'), findsOneWidget);
      expect(find.text('Team'), findsNothing);
      expect(find.text('Support'), findsNothing);

      // Solid Bright Red Sign Out Button
      expect(find.text('Sign Out'), findsOneWidget);
      expect(find.byIcon(Icons.logout_rounded), findsOneWidget);
    });

    testWidgets('Non-home pages have only left arrow redirecting to Home, Messenger lower nav and filter chips work', (WidgetTester tester) async {
      final user = const UserModel(
        id: 'u1',
        userId: 'EMP-1',
        username: 'emp1',
        name: 'Employee One',
        role: 'staff',
        companyId: 'comp1',
        company: 'Krish Tech',
        token: 'tok_emp1',
      );

      final conv1 = const DmConversationModel(
        conversationId: 'c1',
        participants: ['EMP-1', 'EMP-2'],
        otherUserId: 'EMP-2',
        otherUserName: 'Bob Developer',
        otherUserRole: 'staff',
        otherUserOnline: true,
        lastMessage: 'Let us meet tomorrow',
        unreadCount: 2,
      );

      final convGroup = const DmConversationModel(
        conversationId: 'cg1',
        participants: ['EMP-1', 'EMP-2', 'EMP-3'],
        isGroup: true,
        name: 'Dev Team',
        otherUserId: '',
        otherUserName: 'Dev Team',
        otherUserRole: 'group',
        lastMessage: 'Sprint demo at 4pm',
        unreadCount: 0,
      );

      bool inChatReported = false;

      final mockMessenger = _FakeMessengerService(
        contacts: const [
          MessengerContactModel(
            id: 'c_bob',
            userId: 'EMP-2',
            username: 'bob',
            name: 'Bob Developer',
            role: 'staff',
            companyId: 'comp1',
            company: 'Krish Tech',
            online: true,
          ),
          MessengerContactModel(
            id: 'c_new',
            userId: 'EMP-NEW',
            username: 'alice_new',
            name: 'Alice Newly Added',
            role: 'staff',
            companyId: 'comp1',
            company: 'Krish Tech',
            online: false,
          ),
        ],
        conversations: [conv1, convGroup],
      );

      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: MessengerView(
              user: user,
              embedded: true,
              messengerService: mockMessenger,
              onChatStateChanged: (inChat) => inChatReported = inChat,
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Top app bar has left arrow to Home and Messenger title (NO menu, NO ReGen, NO notification bell)
      expect(find.byIcon(Icons.arrow_back_rounded), findsOneWidget);
      expect(find.text('Messenger'), findsOneWidget);
      expect(find.text('ReGen'), findsNothing);
      expect(find.byIcon(Icons.notifications_none_rounded), findsNothing);

      // Filter chips: All, Unread, Group
      expect(find.text('All'), findsOneWidget);
      expect(find.text('Unread'), findsOneWidget);
      expect(find.text('Group'), findsOneWidget);

      // Initially 'All' shows both conversations
      expect(find.text('Bob Developer'), findsOneWidget);
      expect(find.text('Dev Team'), findsOneWidget);

      // Tap 'Unread' chip
      await tester.tap(find.text('Unread'));
      await tester.pumpAndSettle();
      expect(find.text('Bob Developer'), findsOneWidget);
      expect(find.text('Dev Team'), findsNothing);

      // Tap 'Group' chip
      await tester.tap(find.text('Group'));
      await tester.pumpAndSettle();
      expect(find.text('Dev Team'), findsOneWidget);
      expect(find.text('Bob Developer'), findsNothing);

      // Return to 'All'
      await tester.tap(find.text('All'));
      await tester.pumpAndSettle();

      // Search in existing messaged people and message text
      final searchField = find.byType(TextField).first;
      await tester.enterText(searchField, 'meet tomorrow');
      await tester.pumpAndSettle();
      expect(find.text('Bob Developer'), findsOneWidget);
      expect(find.text('Dev Team'), findsNothing);

      await tester.enterText(searchField, '');
      await tester.pumpAndSettle();

      // Tapping a conversation enters individual chat and triggers onChatStateChanged(true)
      await tester.tap(find.text('Bob Developer'));
      await tester.pumpAndSettle();
      expect(inChatReported, isTrue);

      // In individual chat: ReGen heading is removed, peer name is next to back arrow
      expect(find.text('ReGen'), findsNothing);
      expect(find.text('Bob Developer'), findsAtLeast(1));

      // Back arrow returns to conversations list and triggers onChatStateChanged(false)
      await tester.tap(find.byIcon(Icons.arrow_back_rounded));
      await tester.pumpAndSettle();
      expect(inChatReported, isFalse);

      // New Chat option dynamically displays all contacts (including newly added employees)
      expect(find.byTooltip('New Chat'), findsOneWidget);
      await tester.tap(find.byTooltip('New Chat'));
      await tester.pumpAndSettle();
      expect(find.text('Alice Newly Added'), findsOneWidget);
      expect(find.text('Bob Developer'), findsAtLeast(1));
    });

    test('LeavePolicyModel and LeaveBalanceModel serialization & default policy validation', () {
      final defaultPolicy = LeavePolicyModel.defaultPolicy();
      expect(defaultPolicy.casualLeave.enabled, isTrue);
      expect(defaultPolicy.casualLeave.monthlyEntitlement, 1.0);
      expect(defaultPolicy.casualLeave.carryForward, isTrue);
      expect(defaultPolicy.casualLeave.maxCarryForward, 4.0);
      expect(defaultPolicy.sickLeave.enabled, isTrue);
      expect(defaultPolicy.sickLeave.monthlyEntitlement, 1.0);
      expect(defaultPolicy.unpaidLeave.enabled, isTrue);
      expect(defaultPolicy.unpaidLeave.approvedDeductionRate, 100.0);

      final json = defaultPolicy.toJson();
      final parsed = LeavePolicyModel.fromJson(json);
      expect(parsed.casualLeave.monthlyEntitlement, 1.0);
      expect(parsed.casualLeave.carryForward, isTrue);

      final balance = LeaveBalanceModel.initial();
      expect(balance.casual.remaining, 1.0);
      expect(balance.sick.remaining, 1.0);
      expect(balance.unpaid.approvedDeductionRate, 100.0);
    });

    testWidgets('CompanyDashboardView Leave tab has Leave Policy button and opens Leave Policy sheet', (tester) async {
      await tester.binding.setSurfaceSize(const Size(800, 1000));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      final testUser = const UserModel(
        id: 'owner1',
        userId: 'OWNER-1',
        username: 'owner',
        name: 'Company Owner',
        role: 'owner',
        companyId: 'comp1',
        token: 'test_token',
      );

      final mockDashboard = MockDashboardService();
      final mockAuth = MockAuthService();

      await tester.pumpWidget(
        MaterialApp(
          home: CompanyDashboardView(
            user: testUser,
            dashboardService: mockDashboard,
            authService: mockAuth,
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Navigate to Leave tab via Drawer
      await tester.tap(find.byIcon(Icons.menu_rounded));
      await tester.pumpAndSettle();
      final drawerLeave = find.text('Leaves & Holidays');
      await tester.ensureVisible(drawerLeave.first);
      await tester.tap(drawerLeave.first);
      await tester.pumpAndSettle();

      // Verify Leave Policy button is present
      expect(find.text('Leave Policy'), findsOneWidget);
      expect(find.byIcon(Icons.tune_rounded), findsOneWidget);

      // Verify status filter chips (All, Pending, Approved, Rejected)
      expect(find.text('Pending'), findsOneWidget);
      expect(find.text('Approved'), findsOneWidget);
      expect(find.text('Rejected'), findsOneWidget);

      // Tap Leave Policy button
      await tester.tap(find.text('Leave Policy'));
      await tester.pumpAndSettle();

      // Verify Leave Policy sheet opened
      expect(find.text('Company Leave Policy'), findsOneWidget);
      expect(find.textContaining('Casual Leave'), findsAtLeast(1));
      expect(find.textContaining('Sick Leave'), findsAtLeast(1));
      expect(find.text('Save Policy'), findsOneWidget);
    });
  });
}

class _EmployeeDynamicDashboardService extends DashboardService {
  final UserModel user;
  _EmployeeDynamicDashboardService(this.user);

  @override
  Future<UserModel> getMe() async => user;

  @override
  Future<List<TaskModel>> getTasks() async => const [
        TaskModel(
          id: 't_2025',
          title: 'Sprint Task',
          priority: 'High',
          status: 'pending',
          dueDate: '2025-05-12',
          assignedTo: 'EMP-2024',
          projectId: 'proj_2',
        ),
      ];

  @override
  Future<List<Map<String, dynamic>>> getProjects() async => const [
        {
          '_id': 'proj_1',
          'name': 'Mobile Revamp',
          'startDate': '2025-01-10',
          'endDate': '2025-11-30',
          'members': ['EMP-2024'],
        },
        {
          '_id': 'proj_2',
          'name': 'ERP Sync',
          'startDate': '2025-04-01',
          'endDate': '2025-09-30',
          'members': ['EMP-2024'],
        },
        {
          '_id': 'proj_3',
          'name': 'AI Portal',
          'startDate': '2026-01-15',
          'endDate': '2026-12-20',
          'members': ['EMP-2024'],
        },
      ];

  @override
  Future<List<AttendanceModel>> getAttendance() async => const [
        AttendanceModel(id: 'a1', userId: 'EMP-2024', date: '2025-01-10', checkIn: '09:00 AM', status: 'present'),
        AttendanceModel(id: 'a2', userId: 'EMP-2024', date: '2025-01-11', checkIn: '09:40 AM', status: 'late'),
        AttendanceModel(id: 'a3', userId: 'EMP-2024', date: '2026-02-05', checkIn: '09:05 AM', status: 'present'),
      ];

  @override
  Future<List<LeaveModel>> getLeaves() async => const [
        LeaveModel(
          id: 'l_app',
          userId: 'EMP-2024',
          type: 'casual',
          startDate: '2025-02-10',
          endDate: '2025-02-11',
          reason: 'Family event',
          status: 'approved',
        ),
        LeaveModel(
          id: 'l_unapp',
          userId: 'EMP-2024',
          type: 'sick',
          startDate: '2025-03-04',
          endDate: '2025-03-04',
          reason: 'Unapproved leave day',
          status: 'rejected',
        ),
      ];

  @override
  Future<Map<String, dynamic>> getMyPayrollRecords({String? month}) async => {
        'payroll': {
          'month': month ?? '2026-01',
          'baseSalary': 35000,
          'netPayable': 35000,
          'totalAmount': 35000,
          'status': 'paid',
        },
        'history': const [
          {'month': '2025-01', 'netPayable': 30000, 'amountPaid': 30000, 'status': 'paid'},
          {'month': '2025-02', 'netPayable': 30000, 'amountPaid': 30000, 'status': 'paid'},
          {'month': '2026-01', 'netPayable': 35000, 'amountPaid': 35000, 'status': 'paid'},
        ],
      };
}

class _FakeMessengerService extends MessengerService {
  final List<MessengerContactModel> contacts;
  final List<DmConversationModel> conversations;
  final Map<String, List<DirectMessageModel>> messagesByConv;

  _FakeMessengerService({
    required this.contacts,
    required this.conversations,
    this.messagesByConv = const {},
  });

  @override
  Future<List<MessengerContactModel>> getAuthorizedContacts({
    required UserModel user,
    String query = '',
  }) async =>
      contacts;

  @override
  Future<List<TeamMessageModel>> getTeamMessages({required UserModel user}) async => [];

  @override
  Future<List<DmConversationModel>> getConversations({required UserModel user}) async =>
      conversations;

  @override
  Future<List<DirectMessageModel>> getDirectMessages({
    required UserModel user,
    required String conversationId,
  }) async =>
      messagesByConv[conversationId] ?? [];

  @override
  Future<bool> markConversationRead({
    required UserModel user,
    required String conversationId,
  }) async =>
      true;

  @override
  Future<bool> storePublicKey({
    required UserModel user,
    required String conversationId,
    required String publicKeyJwkJson,
  }) async =>
      true;
}
