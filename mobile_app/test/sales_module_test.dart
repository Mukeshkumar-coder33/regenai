import 'package:flutter_test/flutter_test.dart';
import 'package:regen_mobile/features/dashboard/presentation/dashboard_navigation.dart';
import 'package:regen_mobile/features/notifications/data/notification_model.dart';
import 'package:regen_mobile/features/sales/data/sales_model.dart';

void main() {
  group('Sales Module Models & Notification Routing', () {
    test('SalesSettings parses JSON safely', () {
      final s = SalesSettings.fromJson({
        'enabled': true,
        'allowEmployeeEdit': false,
        'timezone': 'Asia/Kolkata',
        'companyStartYear': 2022,
        'companyStartMonth': 4,
      });
      expect(s.enabled, isTrue);
      expect(s.allowEmployeeEdit, isFalse);
      expect(s.companyStartYear, 2022);
      expect(s.companyStartMonth, 4);
    });

    test('MySalesResponse parses groupedByDate and summary', () {
      final resp = MySalesResponse.fromJson({
        'month': 12,
        'monthName': 'December',
        'year': 2026,
        'daysInMonth': 31,
        'todayDate': '2026-12-05',
        'allowEmployeeEdit': true,
        'summary': {
          'totalEntries': 1,
          'totalProducts': 4,
          'todayEntries': 1,
          'todayProducts': 4,
        },
        'groupedByDate': [
          {
            'date': '2026-12-05',
            'totalEntries': 1,
            'totalProducts': 4,
            'entries': [
              {
                '_id': 's1',
                'companyId': 'c1',
                'employeeId': 'EMP001',
                'employeeName': 'Asha',
                'salesDate': '2026-12-05',
                'productName': 'Inverter',
                'configuration': '5kW',
                'quantity': 4,
                'customerName': 'Apex',
                'customerAddress': 'MG Road',
                'createdAt': '2026-12-05T10:00:00Z',
              }
            ],
          }
        ],
      });
      expect(resp.totalProducts, 4);
      expect(resp.groupedByDate.length, 1);
      expect(resp.groupedByDate.first.entries.first.productName, 'Inverter');
    });

    test('NotificationModel.isSales and DashboardNavigation routing', () {
      final notif = NotificationModel.fromJson({
        'id': 'n1',
        'userId': 'OWN001',
        'title': 'New Sale Recorded',
        'message': 'Asha recorded 4x Inverter',
        'type': 'sales_created',
        'createdAt': '2026-12-05T10:00:00Z',
      });
      expect(notif.isSales, isTrue);
      expect(
        DashboardNavigation.resolvePageIdForPayload({'type': 'sales_created'}),
        'sales',
      );
      expect(
        DashboardNavigation.resolvePageIdForPayload({'type': 'sales'}),
        'sales',
      );
    });
  });
}
