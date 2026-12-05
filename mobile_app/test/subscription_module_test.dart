import 'package:flutter_test/flutter_test.dart';
import 'package:regen_mobile/features/dashboard/presentation/dashboard_navigation.dart';
import 'package:regen_mobile/features/subscription/data/subscription_model.dart';

void main() {
  group('Subscription Module Models & Routing', () {
    test('SubscriptionStateModel parses trial, monthly quote & razorpay state', () {
      final state = SubscriptionStateModel.fromJson({
        'company': {'id': 'c1', 'name': 'Apex Co'},
        'subscription': {
          'status': 'trial',
          'activePlanCode': 'trial',
          'activePlanName': 'Free Trial',
          'trialUsed': true,
          'remainingDays': 25,
          'isEntitled': true,
          'needsInitialSetup': false,
          'isExpired': false,
          'showExpiryWarning': false,
        },
        'monthlyQuote': {
          'employeeCount': 10,
          'baseFee': 1000,
          'perEmployeeFee': 30,
          'employeeCharge': 300,
          'totalAmount': 1300,
          'eligible': true,
        },
        'plans': [
          {
            'code': 'trial',
            'name': 'Free Trial',
            'planType': 'free_trial',
            'baseFee': 0,
            'perEmployeeFee': 0,
            'durationLabel': '30 Days',
            'unlimitedEmployees': true,
            'isFree': true,
            'description': '30 days free',
          }
        ],
        'razorpay': {
          'configured': false,
          'mode': 'unconfigured',
          'keyId': '',
        },
      });

      expect(state.companyName, 'Apex Co');
      expect(state.subscription.isEntitled, isTrue);
      expect(state.subscription.remainingDays, 25);
      expect(state.monthlyQuote.totalAmount, 1300);
      expect(state.razorpayConfigured, isFalse);
      expect(state.plans.length, 1);
    });

    test('SubscriptionTransactionModel parses ledger entry', () {
      final tx = SubscriptionTransactionModel.fromJson({
        'transactionId': 'TXN-123',
        'companyId': 'c1',
        'companyNameSnapshot': 'Apex Co',
        'planCode': 'yearly',
        'planName': 'Yearly Plan',
        'durationLabel': '365 Days',
        'baseFee': 20000,
        'employeeCountAtPurchase': 15,
        'totalAmount': 20000,
        'status': 'successful',
        'invoiceNumber': 'INV-123',
        'invoiceStatus': 'paid',
        'paymentMethod': 'upi',
        'razorpayOrderId': 'order_123',
        'razorpayPaymentId': 'pay_123',
        'transactionAt': '2026-12-05T10:00:00Z',
      });
      expect(tx.transactionId, 'TXN-123');
      expect(tx.totalAmount, 20000);
      expect(tx.status, 'successful');
    });

    test('DashboardNavigation routes subscription_expiry to subscription', () {
      expect(
        DashboardNavigation.resolvePageIdForPayload({'type': 'subscription_expiry'}),
        'subscription',
      );
      expect(
        DashboardNavigation.resolvePageIdForPayload({'type': 'subscription'}),
        'subscription',
      );
    });
  });
}
