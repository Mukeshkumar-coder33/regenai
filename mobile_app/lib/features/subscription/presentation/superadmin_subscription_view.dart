import 'package:flutter/material.dart';
import '../../../core/theme/celadon_colors.dart';
import '../../../core/widgets/regen_page_header.dart';
import '../data/subscription_model.dart';
import '../data/subscription_service.dart';

class SuperAdminSubscriptionView extends StatefulWidget {
  final VoidCallback? onBack;

  const SuperAdminSubscriptionView({super.key, this.onBack});

  @override
  State<SuperAdminSubscriptionView> createState() => _SuperAdminSubscriptionViewState();
}

class _SuperAdminSubscriptionViewState extends State<SuperAdminSubscriptionView> {
  static const Color _primary = CeladonColors.primary;
  final SubscriptionService _service = SubscriptionService();
  final TextEditingController _searchCtrl = TextEditingController();

  int _subTab = 0; // 0=Dashboard & Txns, 1=Companies, 2=Revenue
  Map<String, dynamic> _dash = const {};
  List<SubscriptionTransactionModel> _txns = const [];
  List<Map<String, dynamic>> _companies = const [];
  List<Map<String, dynamic>> _revRows = const [];
  String _planFilter = 'all';
  String _statusFilter = 'all';
  String _granularity = 'monthly';
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final results = await Future.wait([
        _service.getSuperAdminDashboard(),
        _service.getSuperAdminTransactions(
          search: _searchCtrl.text,
          planCode: _planFilter,
          status: _statusFilter,
        ),
        _service.getSuperAdminCompanies(search: _searchCtrl.text),
        _service.getSuperAdminRevenueReport(_granularity),
      ]);
      if (!mounted) return;
      final txMap = results[1] as Map<String, dynamic>;
      final compMap = results[2] as Map<String, dynamic>;
      setState(() {
        _dash = results[0] as Map<String, dynamic>;
        _txns = (txMap['transactions'] as List<SubscriptionTransactionModel>?) ?? const [];
        _companies = (compMap['companies'] as List? ?? const [])
            .map((e) => Map<String, dynamic>.from(e as Map))
            .toList();
        _revRows = results[3] as List<Map<String, dynamic>>;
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

  void _showCompanyHistory(String companyId, String companyName) async {
    showDialog(
      context: context,
      barrierDismissible: false,
      builder: (_) => const Center(child: CircularProgressIndicator()),
    );
    try {
      final data = await _service.getSuperAdminCompanyHistory(companyId);
      if (!mounted) return;
      Navigator.pop(context);
      final cur = data['currentSubscription'] as Map?;
      final hist = data['subscriptionHistory'] as List? ?? const [];
      final txs = data['transactions'] as List? ?? const [];
      showModalBottomSheet(
        context: context,
        isScrollControlled: true,
        builder: (ctx) => DraggableScrollableSheet(
          expand: false,
          initialChildSize: 0.75,
          builder: (_, sc) => ListView(
            controller: sc,
            padding: const EdgeInsets.all(16),
            children: [
              Text(
                '$companyName — Subscription History',
                style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 17),
              ),
              const SizedBox(height: 8),
              Text(
                'Status: ${cur?['status'] ?? 'none'} • Plan: ${cur?['activePlanName'] ?? '—'} • Trial Used: ${cur?['trialUsed'] == true ? 'Yes' : 'No'}',
              ),
              const Divider(height: 24),
              Text('Subscriptions (${hist.length})', style: const TextStyle(fontWeight: FontWeight.bold)),
              ...hist.map((r) => ListTile(
                    dense: true,
                    title: Text('${r['planName']} (${r['status']})'),
                    subtitle: Text('${r['startDate']?.toString().substring(0, 10) ?? ''} → ${r['expiryDate']?.toString().substring(0, 10) ?? ''}'),
                    trailing: Text('₹${r['totalAmount'] ?? 0}'),
                  )),
              const Divider(height: 24),
              Text('Transactions (${txs.length})', style: const TextStyle(fontWeight: FontWeight.bold)),
              ...txs.map((tx) => ListTile(
                    dense: true,
                    title: Text('${tx['transactionId']} • ${tx['planName']}'),
                    subtitle: Text('${tx['invoiceNumber'] ?? ''} • ${tx['status']}'),
                    trailing: Text('₹${tx['totalAmount'] ?? 0}'),
                  )),
            ],
          ),
        ),
      );
    } catch (e) {
      if (mounted) {
        Navigator.pop(context);
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final subs = (_dash['subscriptions'] as Map?) ?? const {};
    final txs = (_dash['transactions'] as Map?) ?? const {};

    return Scaffold(
      backgroundColor: CeladonColors.background,
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 6),
              child: ReGenPageHeader(
                title: 'Subscriptions & Ledger',
                subtitle: 'Platform billing, plans & revenue ledger',
                onBack: widget.onBack ?? () => Navigator.of(context).maybePop(),
                trailing: Container(
                  width: 38,
                  height: 38,
                  decoration: BoxDecoration(
                    color: CeladonColors.cardBackground,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: CeladonColors.borderLight),
                  ),
                  child: IconButton(
                    padding: EdgeInsets.zero,
                    icon: const Icon(
                      Icons.refresh_rounded,
                      color: CeladonColors.primary,
                      size: 20,
                    ),
                    onPressed: _load,
                  ),
                ),
              ),
            ),
            Expanded(
              child: _loading
                  ? const Center(
                      child: CircularProgressIndicator(color: _primary),
                    )
                  : _error != null
                  ? Center(
                      child: Padding(
                        padding: const EdgeInsets.all(20),
                        child: Text(
                          _error!,
                          style: const TextStyle(color: CeladonColors.error),
                        ),
                      ),
                    )
                  : ListView(
                      padding: const EdgeInsets.fromLTRB(16, 10, 16, 24),
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: _SaKpi(
                                label: 'Companies',
                                value: '${subs['totalCompanies'] ?? 0}',
                              ),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: _SaKpi(
                                label: 'Active',
                                value: '${subs['activeCount'] ?? 0}',
                              ),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: _SaKpi(
                                label: 'Expired',
                                value: '${subs['expiredCount'] ?? 0}',
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 8),
                        Row(
                          children: [
                            Expanded(
                              child: _SaKpi(
                                label: 'Collected Rev',
                                value: '₹${txs['collectedRevenue'] ?? 0}',
                              ),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: _SaKpi(
                                label: 'Month Rev',
                                value: '₹${txs['currentMonthRevenue'] ?? 0}',
                              ),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: _SaKpi(
                                label: 'Success Txns',
                                value: '${txs['totalSuccessful'] ?? 0}',
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 14),
                        Container(
                          padding: const EdgeInsets.all(4),
                          decoration: BoxDecoration(
                            color: CeladonColors.softMint,
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(color: CeladonColors.borderLight),
                          ),
                          child: Row(
                            children: [
                              for (final tab in const [
                                (0, 'Transactions'),
                                (1, 'Companies'),
                                (2, 'Revenue'),
                              ])
                                Expanded(
                                  child: InkWell(
                                    onTap: () =>
                                        setState(() => _subTab = tab.$1),
                                    borderRadius: BorderRadius.circular(10),
                                    child: Container(
                                      padding: const EdgeInsets.symmetric(
                                        vertical: 9,
                                      ),
                                      alignment: Alignment.center,
                                      decoration: BoxDecoration(
                                        color: _subTab == tab.$1
                                            ? Colors.white
                                            : Colors.transparent,
                                        borderRadius: BorderRadius.circular(10),
                                        boxShadow: _subTab == tab.$1
                                            ? const [
                                                BoxShadow(
                                                  color: Color(0x0A000000),
                                                  blurRadius: 4,
                                                ),
                                              ]
                                            : null,
                                      ),
                                      child: Text(
                                        tab.$2,
                                        style: TextStyle(
                                          fontSize: 12.5,
                                          fontWeight: _subTab == tab.$1
                                              ? FontWeight.w800
                                              : FontWeight.w600,
                                          color: _subTab == tab.$1
                                              ? CeladonColors.textPrimary
                                              : CeladonColors.textSecondary,
                                        ),
                                      ),
                                    ),
                                  ),
                                ),
                            ],
                          ),
                        ),
                        const SizedBox(height: 12),
                    if (_subTab == 0) ...[
                      Row(
                        children: [
                          Expanded(
                            child: TextField(
                              controller: _searchCtrl,
                              decoration: const InputDecoration(
                                hintText: 'Search company or TXN ID...',
                                border: OutlineInputBorder(),
                                isDense: true,
                              ),
                              onSubmitted: (_) => _load(),
                            ),
                          ),
                          const SizedBox(width: 8),
                          IconButton.filled(
                            style: IconButton.styleFrom(backgroundColor: _primary),
                            onPressed: _load,
                            icon: const Icon(Icons.search_rounded),
                          ),
                        ],
                      ),
                      const SizedBox(height: 8),
                      Row(
                        children: [
                          Expanded(
                            child: DropdownButtonFormField<String>(
                              initialValue: _planFilter,
                              decoration: const InputDecoration(
                                labelText: 'Plan',
                                border: OutlineInputBorder(),
                                isDense: true,
                              ),
                              items: const [
                                DropdownMenuItem(value: 'all', child: Text('All Plans')),
                                DropdownMenuItem(value: 'monthly', child: Text('Monthly')),
                                DropdownMenuItem(value: 'yearly', child: Text('Yearly')),
                                DropdownMenuItem(value: 'three_year', child: Text('3-Year')),
                              ],
                              onChanged: (v) {
                                if (v != null) {
                                  setState(() => _planFilter = v);
                                  _load();
                                }
                              },
                            ),
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: DropdownButtonFormField<String>(
                              initialValue: _statusFilter,
                              decoration: const InputDecoration(
                                labelText: 'Status',
                                border: OutlineInputBorder(),
                                isDense: true,
                              ),
                              items: const [
                                DropdownMenuItem(value: 'all', child: Text('All')),
                                DropdownMenuItem(value: 'successful', child: Text('Successful')),
                                DropdownMenuItem(value: 'pending', child: Text('Pending')),
                                DropdownMenuItem(value: 'failed', child: Text('Failed')),
                                DropdownMenuItem(value: 'refunded', child: Text('Refunded')),
                              ],
                              onChanged: (v) {
                                if (v != null) {
                                  setState(() => _statusFilter = v);
                                  _load();
                                }
                              },
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 10),
                      if (_txns.isEmpty)
                        const Card(
                          child: Padding(
                            padding: EdgeInsets.all(20),
                            child: Center(child: Text('No transactions found.')),
                          ),
                        )
                      else
                        ..._txns.map(
                          (tx) => Card(
                            margin: const EdgeInsets.only(bottom: 8),
                            child: ListTile(
                              title: Text('${tx.companyNameSnapshot} • ₹${tx.totalAmount}'),
                              subtitle: Text(
                                '${tx.transactionId} • ${tx.planName}\n${tx.invoiceNumber} • ${tx.razorpayPaymentId.isNotEmpty ? tx.razorpayPaymentId : 'No Gateway Payment ID'}',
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
                    ] else if (_subTab == 1) ...[
                      TextField(
                        decoration: const InputDecoration(
                          prefixIcon: Icon(Icons.search),
                          hintText: 'Search company...',
                          isDense: true,
                          border: OutlineInputBorder(),
                        ),
                        onChanged: (v) {
                          _searchCtrl.text = v;
                          _load();
                        },
                      ),
                      const SizedBox(height: 10),
                      ..._companies.map(
                        (c) => Card(
                          margin: const EdgeInsets.only(bottom: 8),
                          child: ListTile(
                            onTap: () => _showCompanyHistory(
                              c['companyId'].toString(),
                              c['companyName'].toString(),
                            ),
                            title: Text(c['companyName'].toString()),
                            subtitle: Text(
                              '${c['activePlanName']} • Expires: ${c['currentPeriodEnd'] != null ? c['currentPeriodEnd'].toString().split('T').first : '—'}\nStaff: ${c['enrolledEmployeeCountSnapshot']} • ${c['subscriptionStatus'].toString().toUpperCase()}',
                            ),
                            isThreeLine: true,
                            trailing: ElevatedButton(
                              style: ElevatedButton.styleFrom(
                                backgroundColor: _primary,
                                foregroundColor: Colors.white,
                                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                                minimumSize: Size.zero,
                              ),
                              onPressed: () => _showExtendPackDialog(c),
                              child: const Text('Extend', style: TextStyle(fontSize: 11.5)),
                            ),
                          ),
                        ),
                      ),
                    ] else ...[
                      Wrap(
                        spacing: 6,
                        children: ['daily', 'weekly', 'monthly', 'yearly', 'company', 'plan']
                            .map(
                              (g) => ChoiceChip(
                                label: Text(g),
                                selected: _granularity == g,
                                onSelected: (_) {
                                  setState(() => _granularity = g);
                                  _load();
                                },
                              ),
                            )
                            .toList(),
                      ),
                      const SizedBox(height: 10),
                      ..._revRows.map(
                        (r) => Card(
                          margin: const EdgeInsets.only(bottom: 8),
                          child: ListTile(
                            title: Text(
                              (r['companyName'] ?? r['planName'] ?? r['_id'] ?? '—').toString(),
                            ),
                            subtitle: Text('${r['count'] ?? 0} txn(s)'),
                            trailing: Text(
                              '₹${r['totalAmount'] ?? 0}',
                              style: const TextStyle(
                                fontWeight: FontWeight.bold,
                                color: _primary,
                              ),
                            ),
                          ),
                        ),
                      ),
                    ],
                  ],
                ),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _showExtendPackDialog(Map<String, dynamic> company) async {
    String planCode = (company['activePlanCode'] ?? 'trial').toString();
    if (!['trial', 'monthly', 'yearly', 'three_year'].contains(planCode)) {
      planCode = 'trial';
    }
    String unit = 'months';
    final durationCtrl = TextEditingController(text: '1');
    final noteCtrl = TextEditingController();
    bool saving = false;

    await showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => AlertDialog(
          title: const Text('Subscription Pack Extender', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  '${company['companyName']} (${company['activePlanName'] ?? 'None'})',
                  style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600),
                ),
                const SizedBox(height: 10),
                DropdownButtonFormField<String>(
                  initialValue: planCode,
                  decoration: const InputDecoration(labelText: 'Plan', border: OutlineInputBorder(), isDense: true),
                  items: const [
                    DropdownMenuItem(value: 'trial', child: Text('Free Trial')),
                    DropdownMenuItem(value: 'monthly', child: Text('Monthly')),
                    DropdownMenuItem(value: 'yearly', child: Text('Yearly')),
                    DropdownMenuItem(value: 'three_year', child: Text('Three-Year Plan')),
                  ],
                  onChanged: (v) {
                    if (v != null) setModalState(() => planCode = v);
                  },
                ),
                const SizedBox(height: 10),
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: [
                    for (final preset in const [
                      ('15 Days', '15', 'days'),
                      ('1 Month', '1', 'months'),
                      ('2 Months', '2', 'months'),
                      ('1 Year', '1', 'years'),
                    ])
                      ActionChip(
                        label: Text(preset.$1, style: const TextStyle(fontSize: 11)),
                        onPressed: () => setModalState(() {
                          durationCtrl.text = preset.$2;
                          unit = preset.$3;
                        }),
                      ),
                  ],
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: durationCtrl,
                        keyboardType: TextInputType.number,
                        decoration: const InputDecoration(labelText: 'Duration', border: OutlineInputBorder(), isDense: true),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: DropdownButtonFormField<String>(
                        initialValue: unit,
                        decoration: const InputDecoration(labelText: 'Unit', border: OutlineInputBorder(), isDense: true),
                        items: const [
                          DropdownMenuItem(value: 'days', child: Text('Days')),
                          DropdownMenuItem(value: 'months', child: Text('Months')),
                          DropdownMenuItem(value: 'years', child: Text('Years')),
                        ],
                        onChanged: (v) {
                          if (v != null) setModalState(() => unit = v);
                        },
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: noteCtrl,
                  decoration: const InputDecoration(labelText: 'Note (Optional)', border: OutlineInputBorder(), isDense: true),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: saving ? null : () => Navigator.pop(ctx), child: const Text('Cancel')),
            ElevatedButton(
              style: ElevatedButton.styleFrom(backgroundColor: _primary, foregroundColor: Colors.white),
              onPressed: saving
                  ? null
                  : () async {
                      final val = int.tryParse(durationCtrl.text.trim()) ?? 0;
                      if (val <= 0) return;
                      setModalState(() => saving = true);
                      try {
                        await _service.extendCompanySubscription(
                          companyId: company['companyId'].toString(),
                          planCode: planCode,
                          durationValue: val,
                          durationUnit: unit,
                          note: noteCtrl.text.trim(),
                          idempotencyKey: 'ext-${company['companyId']}-${DateTime.now().millisecondsSinceEpoch}',
                        );
                        if (ctx.mounted) Navigator.pop(ctx);
                        if (mounted) {
                          ScaffoldMessenger.of(context).showSnackBar(
                            SnackBar(content: Text('Extended ${company['companyName']} successfully')),
                          );
                          _load();
                        }
                      } catch (e) {
                        setModalState(() => saving = false);
                        if (mounted) {
                          ScaffoldMessenger.of(context).showSnackBar(
                            SnackBar(content: Text('Failed: $e')),
                          );
                        }
                      }
                    },
              child: Text(saving ? 'Extending...' : 'Confirm'),
            ),
          ],
        ),
      ),
    );
  }
}

class _SaKpi extends StatelessWidget {
  final String label;
  final String value;

  const _SaKpi({required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: CeladonColors.cardBackground,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: CeladonColors.borderLight),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.03),
            blurRadius: 8,
            offset: const Offset(0, 2),
          ),
        ],
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 11, horizontal: 8),
        child: Column(
          children: [
            Text(
              value,
              style: const TextStyle(
                fontWeight: FontWeight.w800,
                fontSize: 15,
                color: CeladonColors.primary,
              ),
            ),
            const SizedBox(height: 2),
            Text(
              label,
              style: const TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.w600,
                color: CeladonColors.textMuted,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
