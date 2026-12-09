import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:regen_mobile/core/services/location_service.dart';
import 'package:regen_mobile/features/attendance/presentation/attendance_view.dart';
import 'package:regen_mobile/features/company/data/company_model.dart';

void main() {
  test('LocationService.getMaxAcceptableAccuracy aligns with backend geofence tiers', () {
    expect(LocationService.getMaxAcceptableAccuracy(5), 65.0);
    expect(LocationService.getMaxAcceptableAccuracy(10), 65.0);
    expect(LocationService.getMaxAcceptableAccuracy(25), 100.0);
    expect(LocationService.getMaxAcceptableAccuracy(50), 200.0);
  });

  test('CompanyModel parses attendanceLocation and geolocationEnabled', () {
    final comp = CompanyModel.fromJson({
      '_id': 'comp-1',
      'name': 'ReGen Office',
      'attendanceLocation': {
        'latitude': 11.0168,
        'longitude': 76.9558,
        'address': 'ReGen Office, Coimbatore',
        'radius': 25,
        'enabled': true,
      },
    });
    expect(comp.latitude, 11.0168);
    expect(comp.longitude, 76.9558);
    expect(comp.radius, 25);
    expect(comp.attendanceAddress, 'ReGen Office, Coimbatore');
    expect(comp.geolocationEnabled, isTrue);
    expect(comp.hasOfficeLocation, isTrue);
  });

  for (final width in [320.0, 360.0, 412.0]) {
    testWidgets('AttendanceView renders cleanly at ${width.toInt()}px width without overflow', (tester) async {
      tester.view.physicalSize = Size(width * 2, 1600);
      tester.view.devicePixelRatio = 2.0;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      await tester.pumpWidget(
        const MaterialApp(
          home: AttendanceView(),
        ),
      );
      await tester.pump(const Duration(milliseconds: 200));

      expect(tester.takeException(), isNull);
    });
  }
}
