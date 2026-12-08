import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:regen_mobile/features/auth/data/auth_service.dart';
import 'package:regen_mobile/features/auth/presentation/company_registration_view.dart';
import 'package:regen_mobile/features/auth/presentation/forgot_password_view.dart';
import 'package:regen_mobile/features/auth/presentation/login_screen.dart';

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  Widget wrapWithSize(Widget child, Size size) {
    return MaterialApp(
      home: MediaQuery(
        data: MediaQueryData(size: size),
        child: SizedBox(width: size.width, height: size.height, child: child),
      ),
    );
  }

  testWidgets('Portal selection -> Company Login -> Switch Portal -> Employee Login (no overflow on 320x640)', (tester) async {
    tester.view.physicalSize = const Size(320, 640);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(() {
      tester.view.resetPhysicalSize();
      tester.view.resetDevicePixelRatio();
    });

    await tester.pumpWidget(wrapWithSize(const LoginScreen(), const Size(320, 640)));
    await tester.pumpAndSettle();

    expect(find.text('ReGen'), findsOneWidget);
    expect(find.text('Your Workplace. Connected.'), findsOneWidget);
    expect(find.text('Company Portal'), findsOneWidget);
    expect(find.text('Employee Portal'), findsOneWidget);

    // Select Company Portal
    await tester.tap(find.text('Company Portal'));
    await tester.pumpAndSettle();

    expect(find.text('Welcome Back'), findsOneWidget);
    expect(find.text('Company Email'), findsOneWidget);
    expect(find.text('Sign In'), findsOneWidget);
    expect(find.text('Register Your Company'), findsOneWidget);
    expect(find.text('Switch Portal'), findsOneWidget);

    // Type into Company Email & Password and verify entered text remains intact & visible
    await tester.enterText(find.byType(TextFormField).at(0), 'admin@acme.com');
    await tester.enterText(find.byType(TextFormField).at(1), 'Secret@123');
    await tester.pumpAndSettle();
    expect(find.text('admin@acme.com'), findsOneWidget);
    expect(find.text('Secret@123'), findsOneWidget);

    // Toggle password visibility and confirm text is preserved
    await tester.tap(find.byIcon(Icons.visibility_off_outlined));
    await tester.pumpAndSettle();
    expect(find.text('Secret@123'), findsOneWidget);
    expect(find.byIcon(Icons.visibility_outlined), findsOneWidget);

    // Switch back to Portal Selection
    await tester.ensureVisible(find.text('Switch Portal'));
    await tester.tap(find.text('Switch Portal'));
    await tester.pumpAndSettle();
    expect(find.text('Choose your portal to continue'), findsOneWidget);

    // Select Employee Portal (must NOT show Register Your Company)
    await tester.tap(find.text('Employee Portal'));
    await tester.pumpAndSettle();

    expect(find.text('Employee Email'), findsOneWidget);
    expect(find.text('Sign In'), findsOneWidget);
    expect(find.text('Register Your Company'), findsNothing);
  });

  testWidgets('CompanyRegistrationView renders 3 sections cleanly on compact screen', (tester) async {
    tester.view.physicalSize = const Size(360, 740);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(() {
      tester.view.resetPhysicalSize();
      tester.view.resetDevicePixelRatio();
    });

    await tester.pumpWidget(
      wrapWithSize(CompanyRegistrationView(authService: AuthService()), const Size(360, 740)),
    );
    await tester.pumpAndSettle();

    expect(find.text('Register Your Company'), findsOneWidget);
    expect(find.text('Company Details'), findsOneWidget);
    expect(find.text('Business Verification'), findsOneWidget);
    expect(find.text('Send OTP'), findsOneWidget);
    expect(find.text('Verify GST'), findsOneWidget);
    expect(find.text('Create Your Login'), findsOneWidget);
    expect(find.text('Create Company Account'), findsOneWidget);
    expect(find.text('Already registered? Sign In'), findsOneWidget);
  });

  testWidgets('ForgotPasswordView renders progress steps and email input cleanly', (tester) async {
    tester.view.physicalSize = const Size(360, 740);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(() {
      tester.view.resetPhysicalSize();
      tester.view.resetDevicePixelRatio();
    });

    await tester.pumpWidget(
      wrapWithSize(
        ForgotPasswordView(authService: AuthService(), portal: 'employee'),
        const Size(360, 740),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Reset Your Password'), findsOneWidget);
    expect(find.text('Email'), findsOneWidget);
    expect(find.text('Verify OTP'), findsOneWidget);
    expect(find.text('New Password'), findsOneWidget);
    expect(find.text('Send OTP'), findsOneWidget);
  });
}
