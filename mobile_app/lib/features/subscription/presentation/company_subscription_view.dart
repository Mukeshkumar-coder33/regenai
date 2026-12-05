import 'package:flutter/material.dart';
import '../data/subscription_model.dart';
import '../data/subscription_service.dart';

class SubscriptionGateOverlay extends StatefulWidget {
  final SubscriptionStateModel state;
  final bool isCompanyAdmin;
  final VoidCallback onLogout;
  final ValueChanged<SubscriptionStateModel> onStateUpdated;

  const SubscriptionGateOverlay({
    super.key,
    required this.state,
    required this.isCompanyAdmin,
    required this.onLogout,
    required this.onStateUpdated,
  });

  @override
  State<SubscriptionGateOverlay> createState() => _SubscriptionGateOverlayState();
}

class _SubscriptionGateOverlayState extends State<SubscriptionGateOverlay> {
  static const Color _primary = Color(0xFF0D9488);
  final SubscriptionService _service = SubscriptionService();
  String? _busyPlan;

  Future<void> _activateTrial() async {
    setState(() => _busyPlan = 'trial');
    try {
      final updated = await _service.activateTrial();
      if (!mounted) return;
      widget.onStateUpdated(updated);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          backgroundColor: _primary,
          content: Text('30-day Free Trial activated!'),
        ),
      );
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString().replaceFirst('AuthException: ', ''))),
        );
      }
    } finally {
      if (mounted) setState(() => _busyPlan = null);
    }
  }

  Future<void> _startPaid(String planCode) async {
    setState(() => _busyPlan = planCode);
    try {
      await _service.createOrder(planCode);
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString().replaceFirst('AuthException: ', ''))),
        );
      }
    } finally {
      if (mounted) setState(() => _busyPlan = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final sub = widget.state.subscription;
    final quote = widget.state.monthlyQuote;
    final showTrial = sub.needsInitialSetup && !sub.trialUsed;
    final rzReady = widget.state.razorpayConfigured;

    return Material(
      color: Theme.of(context).scaffoldBackgroundColor,
      child: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(20),
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        showTrial
                            ? 'Choose Your Subscription'
                            : 'Subscription Expired',
                        style: const TextStyle(
                          fontSize: 22,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        widget.state.companyName,
                        style: TextStyle(color: Colors.grey.shade600, fontSize: 13),
                      ),
                    ],
                  ),
                ),
                OutlinedButton.icon(
                  onPressed: widget.onLogout,
                  icon: const Icon(Icons.logout_rounded, size: 18),
                  label: const Text('Sign Out'),
                ),
              ],
            ),
            const SizedBox(height: 16),
            if (!widget.isCompanyAdmin)
              Card(
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                child: Padding(
                  padding: const EdgeInsets.all(24),
                  child: Column(
                    children: [
                      const Icon(Icons.lock_outline_rounded, size: 42, color: _primary),
                      const SizedBox(height: 12),
                      Text(
                        showTrial
                            ? 'Subscription Not Activated Yet'
                            : 'Company Subscription Expired',
                        style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
                      ),
                      const SizedBox(height: 6),
                      const Text(
                        'Please contact your company owner or administrator to activate or renew the subscription.',
                        textAlign: TextAlign.center,
                      ),
                    ],
                  ),
                ),
              )
            else ...[
              if (!rzReady)
                Container(
                  margin: const EdgeInsets.only(bottom: 14),
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: Colors.amber.withValues(alpha: 0.14),
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: Colors.amber.withValues(alpha: 0.5)),
                  ),
                  child: const Text(
                    'Razorpay credentials are not configured on the server yet. Paid plans cannot be activated until Razorpay keys are configured.',
                    style: TextStyle(fontSize: 12),
                  ),
                ),
              if (showTrial)
                _PlanCard(
                  title: 'Free Trial',
                  price: '₹0',
                  duration: '30 Days',
                  highlight: true,
                  details: const [
                    'One-time per company',
                    'All employees included (₹0)',
                    'All ReGen modules unlocked',
                  ],
                  buttonLabel: 'OK, Continue with Free Trial',
                  busy: _busyPlan == 'trial',
                  enabled: _busyPlan == null,
                  onPressed: _activateTrial,
                ),
              _PlanCard(
                title: 'Monthly Plan',
                price: '₹${quote.totalAmount}',
                duration: 'Per Month',
                details: [
                  '₹1,000 base + ₹30 × ${quote.employeeCount} employees',
                  'Minimum 1 enrolled employee (owner excluded)',
                  'All ReGen modules included',
                ],
                buttonLabel: !rzReady
                    ? 'Payment Not Configured'
                    : (quote.eligible ? 'Pay & Activate Monthly' : 'Requires ≥ 1 Employee'),
                busy: _busyPlan == 'monthly',
                enabled: _busyPlan == null && rzReady && quote.eligible,
                onPressed: () => _startPaid('monthly'),
              ),
              _PlanCard(
                title: 'Yearly Plan',
                price: '₹20,000',
                duration: '365 Days',
                details: const [
                  'Unlimited employees',
                  'No per-employee charges',
                  'All ReGen modules included',
                ],
                buttonLabel: !rzReady ? 'Payment Not Configured' : 'Pay & Activate Yearly',
                busy: _busyPlan == 'yearly',
                enabled: _busyPlan == null && rzReady,
                onPressed: () => _startPaid('yearly'),
              ),
              _PlanCard(
                title: 'Three-Year Plan',
                price: '₹60,000',
                duration: '3 Years',
                details: const [
                  'Unlimited employees for 3 calendar years',
                  'No per-employee charges',
                  'All ReGen modules included',
                ],
                buttonLabel: !rzReady ? 'Payment Not Configured' : 'Pay & Activate 3-Year',
                busy: _busyPlan == 'three_year',
                enabled: _busyPlan == null && rzReady,
                onPressed: () => _startPaid('three_year'),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class CompanySubscriptionView extends StatefulWidget {
  final VoidCallback? onBack;

  const CompanySubscriptionView({super.key, this.onBack});

  @override
  State<CompanySubscriptionView> createState() => _CompanySubscriptionViewState();
}

class _CompanySubscriptionViewState extends State<CompanySubscriptionView> {
  static const Color _primary = Color(0xFF0D9488);
  final SubscriptionService _service = SubscriptionService();

  SubscriptionStateModel? _state;
  List<SubscriptionTransactionModel> _transactions = const [];
  List<SubscriptionRecordModel> _history = const [];
  bool _loading = true;
  String? _error;
  String? _busyPlan;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final results = await Future.wait([
        _service.getStatus(),
        _service.getTransactions(limit: 50),
        _service.getHistory(),
      ]);
      if (!mounted) return;
      setState(() {
        _state = results[0] as SubscriptionStateModel;
        _transactions = results[1] as List<SubscriptionTransactionModel>;
        _history = results[2] as List<SubscriptionRecordModel>;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString().replaceFirst('AuthException: ', '');
        _loading = false;
      });
    }
  }

  Future<void> _startPaid(String planCode) async {
    setState(() => _busyPlan = planCode);
    try {
      await _service.createOrder(planCode);
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString().replaceFirst('AuthException: ', ''))),
        );
      }
    } finally {
      if (mounted) setState(() => _busyPlan = null);
    }
  }

  String _fmtDate(String? iso) {
    if (iso == null || iso.isEmpty) return '—';
    return iso.length >= 10 ? iso.substring(0, 10) : iso;
  }

  @override
  Widget build(BuildContext context) {
    final st = _state;
    final sub = st?.subscription;
    final quote = st?.monthlyQuote;
    final rzReady = st?.razorpayConfigured == true;

    return Scaffold(
      appBar: AppBar(
        leading: widget.onBack != null
            ? IconButton(
                icon: const Icon(Icons.arrow_back_rounded),
                onPressed: widget.onBack,
              )
            : null,
        title: const Text('Subscription & Billing'),
        actions: [
          IconButton(icon: const Icon(Icons.refresh_rounded), onPressed: _load),
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator(color: _primary))
          : _error != null
              ? Center(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(_error!),
                      const SizedBox(height: 12),
                      ElevatedButton(onPressed: _load, child: const Text('Retry')),
                    ],
                  ),
                )
              : RefreshIndicator(
                  color: _primary,
                  onRefresh: _load,
                  child: ListView(
                    padding: const EdgeInsets.all(16),
                    children: [
                      Container(
                        padding: const EdgeInsets.all(16),
                        decoration: BoxDecoration(
                          gradient: const LinearGradient(
                            colors: [Color(0xFF0D9488), Color(0xFF0F766E)],
                          ),
                          borderRadius: BorderRadius.circular(18),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Text(
                                  sub?.activePlanName.isNotEmpty == true
                                      ? sub!.activePlanName
                                      : 'No Active Plan',
                                  style: const TextStyle(
                                    color: Colors.white,
                                    fontSize: 20,
                                    fontWeight: FontWeight.bold,
                                  ),
                                ),
                                Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                  decoration: BoxDecoration(
                                    color: Colors.white.withValues(alpha: 0.2),
                                    borderRadius: BorderRadius.circular(10),
                                  ),
                                  child: Text(
                                    (sub?.status ?? 'none').toUpperCase(),
                                    style: const TextStyle(
                                      color: Colors.white,
                                      fontSize: 11,
                                      fontWeight: FontWeight.bold,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 8),
                            Text(
                              'Valid: ${_fmtDate(sub?.currentPeriodStart)} → ${_fmtDate(sub?.currentPeriodEnd)} (${sub?.remainingDays ?? 0} days left)',
                              style: const TextStyle(color: Colors.white70, fontSize: 12),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 12),
                      Row(
                        children: [
                          Expanded(
                            child: _InfoCard(
                              label: 'Enrolled Staff',
                              value: '${quote?.employeeCount ?? 0}',
                            ),
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: _InfoCard(
                              label: 'Base Fee',
                              value: '₹${quote?.baseFee ?? 1000}',
                            ),
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: _InfoCard(
                              label: 'Monthly Total',
                              value: '₹${quote?.totalAmount ?? 1000}',
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 16),
                      const Text(
                        'Upgrade / Renewal Plans',
                        style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
                      ),
                      const SizedBox(height: 8),
                      if (!rzReady)
                        Container(
                          margin: const EdgeInsets.only(bottom: 10),
                          padding: const EdgeInsets.all(10),
                          decoration: BoxDecoration(
                            color: Colors.amber.withValues(alpha: 0.14),
                            borderRadius: BorderRadius.circular(12),
                          ),
                          child: const Text(
                            'Razorpay payment gateway is not configured yet.',
                            style: TextStyle(fontSize: 12),
                          ),
                        ),
                      _PlanCard(
                        title: 'Monthly Plan',
                        price: '₹${quote?.totalAmount ?? 1000}',
                        duration: '1 Month',
                        details: [
                          'Base ₹1,000 + ₹30 × ${quote?.employeeCount ?? 0} employees',
                        ],
                        buttonLabel: rzReady ? 'Upgrade to Monthly' : 'Payment Not Configured',
                        busy: _busyPlan == 'monthly',
                        enabled: _busyPlan == null && rzReady && (quote?.eligible == true),
                        onPressed: () => _startPaid('monthly'),
                      ),
                      _PlanCard(
                        title: 'Yearly Plan',
                        price: '₹20,000',
                        duration: '365 Days',
                        details: const ['Unlimited employees • All modules'],
                        buttonLabel: rzReady ? 'Upgrade to Yearly' : 'Payment Not Configured',
                        busy: _busyPlan == 'yearly',
                        enabled: _busyPlan == null && rzReady,
                        onPressed: () => _startPaid('yearly'),
                      ),
                      _PlanCard(
                        title: 'Three-Year Plan',
                        price: '₹60,000',
                        duration: '3 Years',
                        details: const ['Unlimited employees • 3 calendar years'],
                        buttonLabel: rzReady ? 'Upgrade to 3-Year' : 'Payment Not Configured',
                        busy: _busyPlan == 'three_year',
                        enabled: _busyPlan == null && rzReady,
                        onPressed: () => _startPaid('three_year'),
                      ),
                      const SizedBox(height: 16),
                      const Text(
                        'Payment & Invoice History',
                        style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
                      ),
                      const SizedBox(height: 6),
                      if (_transactions.isEmpty)
                        const Card(
                          child: Padding(
                            padding: EdgeInsets.all(16),
                            child: Center(child: Text('No transactions recorded yet.')),
                          ),
                        )
                      else
                        ..._transactions.map(
                          (tx) => Card(
                            margin: const EdgeInsets.only(bottom: 8),
                            child: ListTile(
                              title: Text('${tx.planName} • ₹${tx.totalAmount}'),
                              subtitle: Text(
                                '${tx.transactionId} • ${tx.invoiceNumber}\n${_fmtDate(tx.transactionAt)}',
                              ),
                              isThreeLine: true,
                              trailing: Text(
                                tx.status.toUpperCase(),
                                style: const TextStyle(
                                  fontWeight: FontWeight.bold,
                                  fontSize: 11,
                                  color: _primary,
                                ),
                              ),
                            ),
                          ),
                        ),
                      const SizedBox(height: 16),
                      const Text(
                        'Subscription History',
                        style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
                      ),
                      const SizedBox(height: 6),
                      ..._history.map(
                        (h) => Card(
                          margin: const EdgeInsets.only(bottom: 8),
                          child: ListTile(
                            title: Text('${h.planName} (${h.durationLabel})'),
                            subtitle: Text(
                              '${_fmtDate(h.startDate)} → ${_fmtDate(h.expiryDate)}',
                            ),
                            trailing: Text(
                              h.status.toUpperCase(),
                              style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 11),
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
    );
  }
}

class _PlanCard extends StatelessWidget {
  final String title;
  final String price;
  final String duration;
  final List<String> details;
  final String buttonLabel;
  final bool highlight;
  final bool busy;
  final bool enabled;
  final VoidCallback onPressed;

  const _PlanCard({
    required this.title,
    required this.price,
    required this.duration,
    required this.details,
    required this.buttonLabel,
    this.highlight = false,
    required this.busy,
    required this.enabled,
    required this.onPressed,
  });

  @override
  Widget build(BuildContext context) {
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: highlight
            ? const BorderSide(color: Color(0xFF0D9488), width: 1.8)
            : BorderSide.none,
      ),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(title, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                Text(
                  '$price / $duration',
                  style: const TextStyle(
                    fontWeight: FontWeight.bold,
                    color: Color(0xFF0D9488),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            ...details.map(
              (d) => Padding(
                padding: const EdgeInsets.only(bottom: 3),
                child: Text('• $d', style: const TextStyle(fontSize: 12.5)),
              ),
            ),
            const SizedBox(height: 10),
            ElevatedButton(
              style: ElevatedButton.styleFrom(
                backgroundColor: highlight ? const Color(0xFF0D9488) : null,
                foregroundColor: highlight ? Colors.white : null,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
              ),
              onPressed: enabled ? onPressed : null,
              child: Text(busy ? 'Please wait...' : buttonLabel),
            ),
          ],
        ),
      ),
    );
  }
}

class _InfoCard extends StatelessWidget {
  final String label;
  final String value;

  const _InfoCard({required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return Card(
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 8),
        child: Column(
          children: [
            Text(
              value,
              style: const TextStyle(
                fontWeight: FontWeight.bold,
                fontSize: 16,
                color: Color(0xFF0D9488),
              ),
            ),
            Text(label, style: const TextStyle(fontSize: 11)),
          ],
        ),
      ),
    );
  }
}
