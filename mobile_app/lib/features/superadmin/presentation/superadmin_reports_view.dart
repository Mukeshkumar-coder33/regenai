import 'package:flutter/material.dart';
import '../../../core/theme/celadon_colors.dart';
import '../data/superadmin_portal_service.dart';

class SuperAdminReportsView extends StatefulWidget {
  final VoidCallback? onOpenDrawer;
  const SuperAdminReportsView({super.key, this.onOpenDrawer});

  @override
  State<SuperAdminReportsView> createState() => _SuperAdminReportsViewState();
}

class _SuperAdminReportsViewState extends State<SuperAdminReportsView> {
  final SuperAdminPortalService _service = SuperAdminPortalService();
  final TextEditingController _searchCtrl = TextEditingController();

  String _mode = 'year_month'; // year_month | specific_date | custom_range
  String _year = '${DateTime.now().year < 2027 ? 2027 : DateTime.now().year}';
  String _month = 'all';
  String _specificDate = '';
  String _startDate = '';
  String _endDate = '';
  String _planCode = 'all';
  String _status = 'all';

  Map<String, dynamic>? _report;
  bool _loading = true;
  bool _exporting = false;
  String? _error;

  static const _months = <Map<String, String>>[
    {'v': 'all', 'l': 'All Months'},
    {'v': '1', 'l': 'January'},
    {'v': '2', 'l': 'February'},
    {'v': '3', 'l': 'March'},
    {'v': '4', 'l': 'April'},
    {'v': '5', 'l': 'May'},
    {'v': '6', 'l': 'June'},
    {'v': '7', 'l': 'July'},
    {'v': '8', 'l': 'August'},
    {'v': '9', 'l': 'September'},
    {'v': '10', 'l': 'October'},
    {'v': '11', 'l': 'November'},
    {'v': '12', 'l': 'December'},
  ];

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
      final res = await _service.getPeriodReport(
        year: _mode == 'year_month' ? _year : '',
        month: _mode == 'year_month' ? _month : '',
        date: _mode == 'specific_date' ? _specificDate : '',
        startDate: _mode == 'custom_range' ? _startDate : '',
        endDate: _mode == 'custom_range' ? _endDate : '',
        planCode: _planCode,
        status: _status,
        q: _searchCtrl.text.trim(),
      );
      if (mounted) setState(() => _report = res);
    } catch (e) {
      if (mounted) setState(() => _error = e.toString().replaceFirst('Exception: ', ''));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _downloadExcel() async {
    setState(() => _exporting = true);
    try {
      final label = ((_report?['periodMeta'] as Map?)?['periodLabel'] ?? 'report').toString();
      final path = await _service.downloadPeriodReportExcel(
        year: _mode == 'year_month' ? _year : '',
        month: _mode == 'year_month' ? _month : '',
        date: _mode == 'specific_date' ? _specificDate : '',
        startDate: _mode == 'custom_range' ? _startDate : '',
        endDate: _mode == 'custom_range' ? _endDate : '',
        planCode: _planCode,
        status: _status,
        q: _searchCtrl.text.trim(),
        filenameSuffix: label,
      );
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Excel report saved: $path')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Export failed: ${e.toString().replaceFirst('Exception: ', '')}')),
        );
      }
    } finally {
      if (mounted) setState(() => _exporting = false);
    }
  }

  Future<void> _pickDate(ValueChanged<String> onPicked) async {
    final picked = await showDatePicker(
      context: context,
      initialDate: DateTime.now(),
      firstDate: DateTime(2025),
      lastDate: DateTime(2040),
    );
    if (picked != null) {
      final iso =
          '${picked.year}-${picked.month.toString().padLeft(2, '0')}-${picked.day.toString().padLeft(2, '0')}';
      onPicked(iso);
      _load();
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

  @override
  Widget build(BuildContext context) {
    final s = (_report?['summary'] as Map?) ?? {};
    final companyPayments = (_report?['companyPayments'] as List? ?? [])
        .map((e) => Map<String, dynamic>.from(e as Map))
        .toList();
    final pendingFailed = (_report?['pendingAndFailedRecords'] as List? ?? [])
        .map((e) => Map<String, dynamic>.from(e as Map))
        .toList();
    final periodLabel = ((_report?['periodMeta'] as Map?)?['periodLabel'] ?? '').toString();

    final years = List.generate(12, (i) => '${2027 + i}');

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
          'Reports',
          style: TextStyle(color: CeladonColors.textPrimary, fontWeight: FontWeight.w700, fontSize: 18),
        ),
        actions: [
          Padding(
            padding: const EdgeInsets.only(right: 12),
            child: ElevatedButton.icon(
              onPressed: _exporting ? null : _downloadExcel,
              style: ElevatedButton.styleFrom(
                backgroundColor: CeladonColors.primary,
                foregroundColor: Colors.white,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
              ),
              icon: _exporting
                  ? const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                  : const Icon(Icons.download_rounded, size: 18),
              label: Text(_exporting ? 'Exporting' : 'Excel', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
            ),
          ),
        ],
      ),
      body: RefreshIndicator(
        color: CeladonColors.primary,
        onRefresh: _load,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            // Date mode & filters card
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(18),
                border: Border.all(color: CeladonColors.border),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (periodLabel.isNotEmpty)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 10),
                      child: Text('Period: $periodLabel', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13, color: CeladonColors.primaryDark)),
                    ),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      ChoiceChip(
                        label: const Text('Year / Month'),
                        selected: _mode == 'year_month',
                        onSelected: (_) {
                          setState(() => _mode = 'year_month');
                          _load();
                        },
                      ),
                      ChoiceChip(
                        label: const Text('Specific Date'),
                        selected: _mode == 'specific_date',
                        onSelected: (_) {
                          setState(() => _mode = 'specific_date');
                          _pickDate((d) => setState(() => _specificDate = d));
                        },
                      ),
                      ChoiceChip(
                        label: const Text('Custom Range'),
                        selected: _mode == 'custom_range',
                        onSelected: (_) => setState(() => _mode = 'custom_range'),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  if (_mode == 'year_month')
                    Row(
                      children: [
                        Expanded(
                          child: DropdownButtonFormField<String>(
                            value: _year,
                            isExpanded: true,
                            decoration: const InputDecoration(labelText: 'Year', isDense: true),
                            items: years.map((y) => DropdownMenuItem(value: y, child: Text(y, overflow: TextOverflow.ellipsis))).toList(),
                            onChanged: (v) {
                              if (v != null) {
                                setState(() => _year = v);
                                _load();
                              }
                            },
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: DropdownButtonFormField<String>(
                            value: _month,
                            isExpanded: true,
                            decoration: const InputDecoration(labelText: 'Month', isDense: true),
                            items: _months.map((m) => DropdownMenuItem(value: m['v']!, child: Text(m['l']!, overflow: TextOverflow.ellipsis))).toList(),
                            onChanged: (v) {
                              if (v != null) {
                                setState(() => _month = v);
                                _load();
                              }
                            },
                          ),
                        ),
                      ],
                    ),
                  if (_mode == 'specific_date')
                    OutlinedButton.icon(
                      onPressed: () => _pickDate((d) => setState(() => _specificDate = d)),
                      icon: const Icon(Icons.calendar_today_rounded, size: 16),
                      label: Text(_specificDate.isEmpty ? 'Choose Date' : _specificDate),
                    ),
                  if (_mode == 'custom_range')
                    Row(
                      children: [
                        Expanded(
                          child: OutlinedButton(
                            onPressed: () => _pickDate((d) => setState(() => _startDate = d)),
                            child: Text(_startDate.isEmpty ? 'Start Date' : _startDate, style: const TextStyle(fontSize: 12)),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: OutlinedButton(
                            onPressed: () => _pickDate((d) => setState(() => _endDate = d)),
                            child: Text(_endDate.isEmpty ? 'End Date' : _endDate, style: const TextStyle(fontSize: 12)),
                          ),
                        ),
                      ],
                    ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: DropdownButtonFormField<String>(
                          value: _planCode,
                          isExpanded: true,
                          decoration: const InputDecoration(labelText: 'Plan', isDense: true),
                          items: const [
                            DropdownMenuItem(value: 'all', child: Text('All Plans', overflow: TextOverflow.ellipsis)),
                            DropdownMenuItem(value: 'monthly', child: Text('Monthly', overflow: TextOverflow.ellipsis)),
                            DropdownMenuItem(value: 'yearly', child: Text('One Year', overflow: TextOverflow.ellipsis)),
                            DropdownMenuItem(value: 'three_year', child: Text('Three Years', overflow: TextOverflow.ellipsis)),
                          ],
                          onChanged: (v) {
                            if (v != null) {
                              setState(() => _planCode = v);
                              _load();
                            }
                          },
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: DropdownButtonFormField<String>(
                          value: _status,
                          isExpanded: true,
                          decoration: const InputDecoration(labelText: 'Status', isDense: true),
                          items: const [
                            DropdownMenuItem(value: 'all', child: Text('All', overflow: TextOverflow.ellipsis)),
                            DropdownMenuItem(value: 'successful', child: Text('Success', overflow: TextOverflow.ellipsis)),
                            DropdownMenuItem(value: 'pending', child: Text('Pending', overflow: TextOverflow.ellipsis)),
                            DropdownMenuItem(value: 'failed', child: Text('Failed', overflow: TextOverflow.ellipsis)),
                            DropdownMenuItem(value: 'refunded', child: Text('Refunded', overflow: TextOverflow.ellipsis)),
                          ],
                          onChanged: (v) {
                            if (v != null) {
                              setState(() => _status = v);
                              _load();
                            }
                          },
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(height: 14),

            if (_error != null)
              Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: Text(_error!, style: const TextStyle(color: CeladonColors.error)),
              ),

            if (_loading && _report == null)
              const Padding(padding: EdgeInsets.all(40), child: Center(child: CircularProgressIndicator()))
            else ...[
              GridView.count(
                crossAxisCount: 2,
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                mainAxisSpacing: 10,
                crossAxisSpacing: 10,
                childAspectRatio: 1.7,
                children: [
                  _kpi('Total Revenue', _fmtInr(s['totalRevenue'] ?? 0)),
                  _kpi('Successful / Companies', '${s['successfulPaymentsCount'] ?? 0} / ${s['purchasingCompaniesCount'] ?? 0}'),
                  _kpi('Monthly Plan Rev', _fmtInr(s['monthlyRevenue'] ?? 0)),
                  _kpi('1-Year Plan Rev', _fmtInr(s['yearlyRevenue'] ?? 0)),
                  _kpi('3-Year Plan Rev', _fmtInr(s['threeYearRevenue'] ?? 0)),
                  _kpi('New / Renewals', '${s['newSubscriptionsCount'] ?? 0} / ${s['renewalsCount'] ?? 0}'),
                ],
              ),
              const SizedBox(height: 16),
              Text(
                'Company-wise Report (${companyPayments.length})',
                style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15, color: CeladonColors.textPrimary),
              ),
              const SizedBox(height: 8),
              if (companyPayments.isEmpty)
                const Padding(
                  padding: EdgeInsets.all(24),
                  child: Center(child: Text('No successful payments in this reporting period.', style: TextStyle(color: CeladonColors.textMuted))),
                )
              else
                ...companyPayments.map((r) => Container(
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
                                child: Text('${r['companyName']}', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                              ),
                              Text(_fmtInr(r['amount']), style: const TextStyle(fontWeight: FontWeight.w800, color: CeladonColors.primaryDark)),
                            ],
                          ),
                          const SizedBox(height: 4),
                          Text('Owner: ${r['ownerName'] ?? '—'} · ${r['planName']} (${r['isRenewal'] == true ? 'Renewal' : 'New'})', style: const TextStyle(fontSize: 12, color: CeladonColors.textSecondary)),
                          Text('Paid: ${_fmtDate(r['paymentDate'])} · Period: ${_fmtDate(r['subscriptionStartDate'])} → ${_fmtDate(r['subscriptionExpiryDate'])}', style: const TextStyle(fontSize: 11, color: CeladonColors.textMuted)),
                        ],
                      ),
                    )),
              if (pendingFailed.isNotEmpty) ...[
                const SizedBox(height: 14),
                Text(
                  'Pending & Failed (${pendingFailed.length}) — Excluded from Revenue',
                  style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14, color: CeladonColors.error),
                ),
                const SizedBox(height: 8),
                ...pendingFailed.map((r) => ListTile(
                      tileColor: Colors.white,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                      title: Text('${r['companyName']} · ${r['planName']}', style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600)),
                      subtitle: Text('${_fmtDate(r['paymentDate'])} · ${r['status']}', style: const TextStyle(fontSize: 11)),
                      trailing: Text(_fmtInr(r['amount']), style: const TextStyle(fontWeight: FontWeight.w700)),
                    )),
              ],
            ],
          ],
        ),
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
}
