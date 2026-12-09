import 'dart:async';
import 'package:flutter/material.dart';
import '../../../core/theme/celadon_colors.dart';
import '../data/superadmin_portal_service.dart';

class SuperAdminPaymentsView extends StatefulWidget {
  final VoidCallback? onOpenDrawer;

  const SuperAdminPaymentsView({super.key, this.onOpenDrawer});

  @override
  State<SuperAdminPaymentsView> createState() => _SuperAdminPaymentsViewState();
}

class _SuperAdminPaymentsViewState extends State<SuperAdminPaymentsView>
    with SingleTickerProviderStateMixin {
  late final TabController _tabCtrl;
  final SuperAdminPortalService _service = SuperAdminPortalService();
  final TextEditingController _searchCtrl = TextEditingController();
  Timer? _debounce;

  Map<String, dynamic>? _paymentsData;
  bool _loadingPayments = true;
  String _planFilter = 'all';
  String _statusFilter = 'all';
  String _datePreset = 'all';

  Map<String, dynamic>? _plansData;
  bool _loadingPlans = false;

  @override
  void initState() {
    super.initState();
    _tabCtrl = TabController(length: 2, vsync: this);
    _loadPayments();
    _loadPlans();
  }

  @override
  void dispose() {
    _tabCtrl.dispose();
    _debounce?.cancel();
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadPayments() async {
    setState(() => _loadingPayments = true);
    try {
      final res = await _service.getPayments(
        q: _searchCtrl.text.trim(),
        planCode: _planFilter,
        status: _statusFilter,
        datePreset: _datePreset,
        limit: 40,
      );
      if (mounted) setState(() => _paymentsData = res);
    } catch (_) {
    } finally {
      if (mounted) setState(() => _loadingPayments = false);
    }
  }

  Future<void> _loadPlans() async {
    setState(() => _loadingPlans = true);
    try {
      final res = await _service.getPlans();
      if (mounted) setState(() => _plansData = res);
    } catch (_) {
    } finally {
      if (mounted) setState(() => _loadingPlans = false);
    }
  }

  String _fmtInr(dynamic v) {
    final n = (v is num) ? v.toDouble() : double.tryParse('$v') ?? 0;
    return '₹${n.toStringAsFixed(n % 1 == 0 ? 0 : 2)}';
  }

  String _fmtDate(dynamic v) {
    if (v == null) return '—';
    final d = DateTime.tryParse(v.toString())?.toLocal();
    if (d == null) return '—';
    return '${d.day.toString().padLeft(2, '0')}/${d.month.toString().padLeft(2, '0')}/${d.year}';
  }

  void _openEditPlanDialog(Map<String, dynamic> plan) {
    final code = (plan['code'] ?? plan['planCode'] ?? '').toString();
    final baseCtrl = TextEditingController(text: '${plan['baseFee'] ?? 0}');
    final perEmpCtrl = TextEditingController(text: '${plan['perEmployeeFee'] ?? 0}');
    final daysCtrl = TextEditingController(text: '${plan['durationDays'] ?? ''}');
    final yearsCtrl = TextEditingController(text: '${plan['durationYears'] ?? ''}');
    final reasonCtrl = TextEditingController();
    int previewEmployees = 10;

    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) {
          final baseVal = double.tryParse(baseCtrl.text) ?? 0;
          final perEmpVal = double.tryParse(perEmpCtrl.text) ?? 0;
          final previewTotal = baseVal + (perEmpVal * previewEmployees);
          return AlertDialog(
            title: Text('Edit ${plan['name']} (v${plan['version'] ?? 1})'),
            content: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Active subscribers keep their current price until expiry. New pricing applies to future purchases & renewals.',
                    style: TextStyle(fontSize: 12, color: CeladonColors.textMuted),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: baseCtrl,
                    enabled: code != 'trial',
                    keyboardType: TextInputType.number,
                    onChanged: (_) => setDialogState(() {}),
                    decoration: const InputDecoration(labelText: 'Company Base Price (INR)'),
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: perEmpCtrl,
                    enabled: code != 'trial',
                    keyboardType: TextInputType.number,
                    onChanged: (_) => setDialogState(() {}),
                    decoration: const InputDecoration(labelText: 'Per-Employee Price (INR)'),
                  ),
                  if (code == 'trial' || code == 'yearly') ...[
                    const SizedBox(height: 8),
                    TextField(
                      controller: daysCtrl,
                      keyboardType: TextInputType.number,
                      decoration: const InputDecoration(labelText: 'Duration (Days)'),
                    ),
                  ],
                  if (code == 'three_year') ...[
                    const SizedBox(height: 8),
                    TextField(
                      controller: yearsCtrl,
                      keyboardType: TextInputType.number,
                      decoration: const InputDecoration(labelText: 'Duration (Years)'),
                    ),
                  ],
                  const SizedBox(height: 8),
                  TextField(
                    controller: reasonCtrl,
                    decoration: const InputDecoration(labelText: 'Audit Reason'),
                  ),
                  const SizedBox(height: 12),
                  Container(
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: CeladonColors.softMint,
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text('Preview ($previewEmployees employees):', style: const TextStyle(fontSize: 12)),
                            Text(_fmtInr(previewTotal), style: const TextStyle(fontWeight: FontWeight.w700, color: CeladonColors.primaryDark)),
                          ],
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            actions: [
              TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
              ElevatedButton(
                style: ElevatedButton.styleFrom(backgroundColor: CeladonColors.primary, foregroundColor: Colors.white),
                onPressed: () async {
                  try {
                    final payload = <String, dynamic>{
                      'baseFee': double.tryParse(baseCtrl.text) ?? 0,
                      'perEmployeeFee': double.tryParse(perEmpCtrl.text) ?? 0,
                      'changeReason': reasonCtrl.text.trim().isEmpty ? 'Super Admin mobile update' : reasonCtrl.text.trim(),
                    };
                    if (code == 'trial' || code == 'yearly') {
                      payload['durationDays'] = int.tryParse(daysCtrl.text) ?? plan['durationDays'];
                    }
                    if (code == 'three_year') {
                      payload['durationYears'] = int.tryParse(yearsCtrl.text) ?? plan['durationYears'];
                    }
                    await _service.updatePlan(code, payload);
                    if (ctx.mounted) Navigator.pop(ctx);
                    await _loadPlans();
                    if (mounted) {
                      ScaffoldMessenger.of(context).showSnackBar(
                        const SnackBar(content: Text('Plan pricing published for future renewals/purchases.')),
                      );
                    }
                  } catch (e) {
                    if (mounted) {
                      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
                    }
                  }
                },
                child: const Text('Publish Pricing'),
              ),
            ],
          );
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final summary = (_paymentsData?['summary'] as Map?) ?? {};
    final txs = (_paymentsData?['transactions'] as List? ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
    final plans = (_plansData?['plans'] as List? ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
    final history = (_plansData?['history'] as List? ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();

    return Scaffold(
      backgroundColor: CeladonColors.background,
      appBar: AppBar(
        backgroundColor: Colors.white,
        elevation: 0,
        leading: widget.onOpenDrawer != null
            ? IconButton(
                icon: const Icon(Icons.menu_rounded, color: CeladonColors.textPrimary),
                onPressed: widget.onOpenDrawer,
              )
            : null,
        title: const Text(
          'Payments & Plans',
          style: TextStyle(color: CeladonColors.textPrimary, fontWeight: FontWeight.w700, fontSize: 18),
        ),
        bottom: TabBar(
          controller: _tabCtrl,
          labelColor: CeladonColors.primaryDark,
          unselectedLabelColor: CeladonColors.textMuted,
          indicatorColor: CeladonColors.primary,
          tabs: const [
            Tab(text: 'Revenue & Ledger'),
            Tab(text: 'Subscription Plans'),
          ],
        ),
      ),
      body: TabBarView(
        controller: _tabCtrl,
        children: [
          // Tab 1: Revenue & Ledger
          RefreshIndicator(
            color: CeladonColors.primary,
            onRefresh: _loadPayments,
            child: ListView(
              padding: const EdgeInsets.all(16),
              children: [
                GridView.count(
                  crossAxisCount: 2,
                  shrinkWrap: true,
                  physics: const NeverScrollableScrollPhysics(),
                  mainAxisSpacing: 10,
                  crossAxisSpacing: 10,
                  childAspectRatio: 1.55,
                  children: [
                    _kpi('Total Collected', _fmtInr(summary['totalRevenue'] ?? 0)),
                    _kpi('Financial Year', _fmtInr(summary['financialYearRevenue'] ?? 0)),
                    _kpi('This Month', _fmtInr(summary['monthlyRevenue'] ?? 0)),
                    _kpi('Paid / Pending / Failed', '${summary['successfulCount'] ?? 0} / ${summary['pendingCount'] ?? 0} / ${summary['failedCount'] ?? 0}'),
                  ],
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _searchCtrl,
                  onChanged: (_) {
                    _debounce?.cancel();
                    _debounce = Timer(const Duration(milliseconds: 280), _loadPayments);
                  },
                  style: const TextStyle(color: CeladonColors.textPrimary, fontSize: 13),
                  decoration: InputDecoration(
                    hintText: 'Search company, owner, plan, TX ID...',
                    prefixIcon: const Icon(Icons.search_rounded, color: CeladonColors.primary, size: 20),
                    filled: true,
                    fillColor: Colors.white,
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: CeladonColors.border)),
                  ),
                ),
                const SizedBox(height: 10),
                SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  child: Row(
                    children: [
                      _dropdownChip('Plan', _planFilter, const {
                        'all': 'All Plans',
                        'trial': 'Free Trial',
                        'monthly': 'Monthly',
                        'yearly': 'One Year',
                        'three_year': 'Three Years',
                      }, (v) {
                        setState(() => _planFilter = v);
                        _loadPayments();
                      }),
                      const SizedBox(width: 8),
                      _dropdownChip('Status', _statusFilter, const {
                        'all': 'All Statuses',
                        'successful': 'Success',
                        'pending': 'Pending',
                        'failed': 'Failed',
                        'refunded': 'Refunded',
                      }, (v) {
                        setState(() => _statusFilter = v);
                        _loadPayments();
                      }),
                      const SizedBox(width: 8),
                      _dropdownChip('Period', _datePreset, const {
                        'all': 'All Time',
                        'today': 'Today',
                        'this_month': 'This Month',
                        'prev_month': 'Prev Month',
                        'this_year': 'This Year',
                      }, (v) {
                        setState(() => _datePreset = v);
                        _loadPayments();
                      }),
                    ],
                  ),
                ),
                const SizedBox(height: 12),
                if (_loadingPayments && txs.isEmpty)
                  const Padding(padding: EdgeInsets.all(32), child: Center(child: CircularProgressIndicator()))
                else if (txs.isEmpty)
                  const Padding(padding: EdgeInsets.all(32), child: Center(child: Text('No payment records found.', style: TextStyle(color: CeladonColors.textMuted))))
                else
                  ...txs.map((tx) => Container(
                        margin: const EdgeInsets.only(bottom: 10),
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(
                          color: Colors.white,
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(color: CeladonColors.border),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Expanded(
                                  child: Text(
                                    (tx['companyName'] ?? 'Company').toString(),
                                    style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14, color: CeladonColors.textPrimary),
                                  ),
                                ),
                                Text(
                                  _fmtInr(tx['amount']),
                                  style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15, color: CeladonColors.primaryDark),
                                ),
                              ],
                            ),
                            const SizedBox(height: 4),
                            Text('${tx['planName']} · ${tx['isRenewal'] == true ? 'Renewal' : 'New'} · ${tx['status']}', style: const TextStyle(fontSize: 12, color: CeladonColors.textSecondary)),
                            Text('TX: ${tx['transactionId']} · ${_fmtDate(tx['paymentDate'])}', style: const TextStyle(fontSize: 11, color: CeladonColors.textMuted)),
                          ],
                        ),
                      )),
              ],
            ),
          ),

          // Tab 2: Subscription Plans
          RefreshIndicator(
            color: CeladonColors.primary,
            onRefresh: _loadPlans,
            child: _loadingPlans && plans.isEmpty
                ? const Center(child: CircularProgressIndicator())
                : ListView(
                    padding: const EdgeInsets.all(16),
                    children: [
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: CeladonColors.softMint,
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(color: CeladonColors.borderSubtleGreen),
                        ),
                        child: const Text(
                          'Future Pricing Guarantee: Price changes create a new version for future purchases/renewals. Active company subscriptions retain their current price until expiry.',
                          style: TextStyle(fontSize: 12, color: CeladonColors.primaryDark, fontWeight: FontWeight.w600),
                        ),
                      ),
                      const SizedBox(height: 12),
                      ...plans.map((p) => Container(
                            margin: const EdgeInsets.only(bottom: 12),
                            padding: const EdgeInsets.all(16),
                            decoration: BoxDecoration(
                              color: Colors.white,
                              borderRadius: BorderRadius.circular(18),
                              border: Border.all(color: CeladonColors.border),
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                  children: [
                                    Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Text('${p['name']}', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16, color: CeladonColors.textPrimary)),
                                        Text('${p['durationLabel'] ?? ''} · v${p['version'] ?? 1}', style: const TextStyle(fontSize: 12, color: CeladonColors.textMuted)),
                                      ],
                                    ),
                                    OutlinedButton(
                                      onPressed: () => _openEditPlanDialog(p),
                                      child: const Text('Edit Price'),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 10),
                                Row(
                                  children: [
                                    Expanded(child: _kpi('Base Fee', _fmtInr(p['baseFee'] ?? 0))),
                                    const SizedBox(width: 8),
                                    Expanded(child: _kpi('Per-Employee', _fmtInr(p['perEmployeeFee'] ?? 0))),
                                  ],
                                ),
                              ],
                            ),
                          )),
                      if (history.isNotEmpty) ...[
                        const SizedBox(height: 8),
                        const Text('Pricing History', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14, color: CeladonColors.textPrimary)),
                        const SizedBox(height: 8),
                        ...history.take(15).map((h) => ListTile(
                              dense: true,
                              contentPadding: const EdgeInsets.symmetric(horizontal: 12),
                              tileColor: Colors.white,
                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                              title: Text('${h['name']} v${h['version']}', style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600)),
                              subtitle: Text('Base ${_fmtInr(h['baseFee'])} + ${_fmtInr(h['perEmployeeFee'])}/emp · ${h['updatedByName'] ?? h['updatedBy']}', style: const TextStyle(fontSize: 11)),
                              trailing: Text(h['isActive'] == true ? 'ACTIVE' : 'OLD', style: TextStyle(fontSize: 10, fontWeight: FontWeight.w700, color: h['isActive'] == true ? CeladonColors.primary : CeladonColors.textMuted)),
                            )),
                      ],
                    ],
                  ),
          ),
        ],
      ),
    );
  }

  Widget _kpi(String label, String val) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: CeladonColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11, color: CeladonColors.textMuted)),
          const SizedBox(height: 4),
          Text(val, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800, color: CeladonColors.textPrimary)),
        ],
      ),
    );
  }

  Widget _dropdownChip(String title, String current, Map<String, String> options, ValueChanged<String> onSelected) {
    return PopupMenuButton<String>(
      onSelected: onSelected,
      itemBuilder: (_) => options.entries.map((e) => PopupMenuItem(value: e.key, child: Text(e.value))).toList(),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(color: CeladonColors.border),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text('$title: ${options[current] ?? current}', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: CeladonColors.textPrimary)),
            const SizedBox(width: 4),
            const Icon(Icons.arrow_drop_down_rounded, size: 18, color: CeladonColors.primary),
          ],
        ),
      ),
    );
  }
}
