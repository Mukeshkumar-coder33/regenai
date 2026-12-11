import 'package:flutter/material.dart';
import '../../../core/theme/celadon_colors.dart';
import '../../../core/widgets/regen_page_header.dart';
import '../../dashboard/data/payroll_service.dart';

/// Complete Company Role Payroll Management System
///
/// Implements:
/// - 12-Month Annual Payroll Dashboard (Jan-Dec) with year switcher & status badges
/// - Payroll Policy Configuration (Unpaid Leave, Coming Late, Overtime, Lunch/Casual Break 5-min rule, Optional EPF)
/// - Effective Date & Policy Version History
/// - Daily Employee Salary List with Add Bonus & Add Deduction above the list
/// - Calendar-based Employee Breakdown Details modal
/// - Partial/Full Salary Payment + Individual PDF Receipt download
/// - Pending Salary Management (previous pending + current pending + independent settlement)
/// - Transaction History & Optional PF / ECR / Challan workbench
class CompanyPayrollView extends StatefulWidget {
  final VoidCallback? onBack;
  final bool embedded;
  final PayrollService? payrollService;

  const CompanyPayrollView({
    super.key,
    this.onBack,
    this.embedded = true,
    this.payrollService,
  });

  @override
  State<CompanyPayrollView> createState() => _CompanyPayrollViewState();
}

class _CompanyPayrollViewState extends State<CompanyPayrollView> {
  late final PayrollService _payrollService = widget.payrollService ?? PayrollService();
  final TextEditingController _searchCtrl = TextEditingController();

  late int _selectedYear;
  late String _selectedMonth;
  String _activeSection = 'employees'; // 'employees', 'pending', 'transactions'
  bool _isLoading = true;
  String? _error;

  Map<String, dynamic> _summary = {};
  Map<String, dynamic> _settings = {};
  List<Map<String, dynamic>> _yearMonths = [];
  List<Map<String, dynamic>> _items = [];
  List<Map<String, dynamic>> _pendingPrior = [];
  List<Map<String, dynamic>> _transactions = [];
  double _totalPendingPrior = 0.0;

  @override
  void initState() {
    super.initState();
    final now = DateTime.now();
    _selectedYear = now.year;
    _selectedMonth = '${now.year}-${now.month.toString().padLeft(2, '0')}';
    _loadData();
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  String _getCurrentMonthStr() {
    final now = DateTime.now();
    return '${now.year}-${now.month.toString().padLeft(2, '0')}';
  }

  bool get _isFutureMonth => _selectedMonth.compareTo(_getCurrentMonthStr()) > 0;

  Future<void> _loadData() async {
    if (!mounted) return;
    setState(() {
      _isLoading = true;
      _error = null;
    });

    try {
      final results = await Future.wait([
        _payrollService.getYearDashboard(_selectedYear).catchError((_) => <String, dynamic>{'months': []}),
        _payrollService.getPayrollSummary(
          month: _selectedMonth,
          search: _searchCtrl.text.trim(),
        ),
        _payrollService.getPayrollSettings().catchError((_) => <String, dynamic>{}),
        _payrollService.getPendingPayrolls().catchError((_) => <String, dynamic>{'pendingPayrolls': [], 'totalPendingAmount': 0.0}),
        _payrollService.getRecentTransactions(month: _selectedMonth, limit: 100).catchError((_) => <Map<String, dynamic>>[]),
      ]);

      final yearDash = results[0] as Map<String, dynamic>;
      final summaryRes = results[1] as Map<String, dynamic>;
      final settingsRes = results[2] as Map<String, dynamic>;
      final pendingRes = results[3] as Map<String, dynamic>;
      final txList = (results[4] as List).whereType<Map<String, dynamic>>().toList();

      if (!mounted) return;
      setState(() {
        _yearMonths = ((yearDash['months'] as List?) ?? [])
            .whereType<Map<String, dynamic>>()
            .toList();
        _summary = (summaryRes['summary'] as Map<String, dynamic>?) ?? {};
        _items = ((summaryRes['items'] as List?) ?? [])
            .whereType<Map<String, dynamic>>()
            .toList();
        _settings = settingsRes;
        _pendingPrior = ((pendingRes['pendingPayrolls'] as List?) ?? [])
            .whereType<Map<String, dynamic>>()
            .toList();
        _totalPendingPrior = (pendingRes['totalPendingAmount'] as num?)?.toDouble() ?? 0.0;
        _transactions = txList;
        _isLoading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString();
        _isLoading = false;
      });
    }
  }

  void _shiftYear(int delta) {
    final nextYear = (_selectedYear + delta).clamp(2020, 2100);
    final mPart = _selectedMonth.split('-').last;
    setState(() {
      _selectedYear = nextYear;
      _selectedMonth = '$nextYear-$mPart';
    });
    _loadData();
  }

  void _selectMonth(String monthStr) {
    setState(() => _selectedMonth = monthStr);
    _loadData();
  }

  String _formatMoney(dynamic val) {
    final num n = (val is num) ? val : (double.tryParse('${val ?? 0}') ?? 0);
    return '₹${n.toStringAsFixed(0)}';
  }

  String _formatMonthLabel(String yyyyMm) {
    final parts = yyyyMm.split('-');
    if (parts.length != 2) return yyyyMm;
    const months = [
      'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
      'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
    ];
    final mIdx = int.tryParse(parts[1]) ?? 1;
    return '${months[(mIdx - 1).clamp(0, 11)]} ${parts[0]}';
  }

  // ---------------------------------------------------------------------------
  // FINALIZE MONTH
  // ---------------------------------------------------------------------------
  Future<void> _finalizeWholeMonth() async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Finalize & Close Month', style: TextStyle(fontWeight: FontWeight.w800)),
        content: Text(
          'Finalize payroll for ${_formatMonthLabel(_selectedMonth)}? '
          'Finalized historical payrolls are preserved and will not be overwritten by future policy changes.',
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: CeladonColors.primary, foregroundColor: Colors.white),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Finalize'),
          ),
        ],
      ),
    );
    if (confirm != true) return;
    try {
      await _payrollService.finalizeMonth(month: _selectedMonth);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            backgroundColor: CeladonColors.primary,
            content: Text('Payroll finalized for ${_formatMonthLabel(_selectedMonth)}'),
          ),
        );
        _loadData();
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(backgroundColor: Colors.red, content: Text('$e')));
      }
    }
  }

  // ---------------------------------------------------------------------------
  // PAYROLL POLICY CONFIGURATION SHEET (Sections 3, 4, 5)
  // ---------------------------------------------------------------------------
  Future<void> _showPolicySheet() async {
    final historyFuture = _payrollService.getPolicyHistory();

    bool approvedUnpaidEnabled = _settings['approvedLeaveDeductionEnabled'] != false;
    final approvedUnpaidPctCtrl = TextEditingController(
      text: '${(_settings['approvedLeaveDeductionPct'] ?? 100)}',
    );

    bool lateEnabled = _settings['lateDeductionEnabled'] != false;
    final latePctCtrl = TextEditingController(text: '${(_settings['lateDeductionRate'] ?? 100)}');
    final graceCtrl = TextEditingController(text: '${(_settings['graceMinutes'] ?? 0)}');
    final freeLateCtrl = TextEditingController(text: '${(_settings['freeLateOccurrencesPerMonth'] ?? 0)}');

    bool overtimeEnabled = _settings['overtimeEnabled'] != false;
    bool overtimeRequiresApproval = _settings['overtimeRequiresApproval'] != false;
    final overtimePctCtrl = TextEditingController(text: '${(_settings['hourlyOvertimePct'] ?? 100)}');
    final overtimeMinCtrl = TextEditingController(text: '${(_settings['overtimeMinMinutes'] ?? 15)}');

    bool lunchBreakEnabled = _settings['lunchBreakDeductionEnabled'] != false;
    bool casualBreakEnabled = _settings['casualBreakDeductionEnabled'] != false;
    String breakRule = (_settings['breakDelayRuleType'] ?? 'five_min_block').toString();
    final breakIntervalCtrl = TextEditingController(text: '${(_settings['breakDelayIntervalMinutes'] ?? 5)}');

    bool pfEnabled = _settings['pfEnabled'] == true;
    String pfRegStatus = (_settings['pfRegistrationStatus'] ?? 'not_registered').toString();
    final pfCodeCtrl = TextEditingController(text: '${_settings['pfEstablishmentCode'] ?? ''}');
    final pfNameCtrl = TextEditingController(text: '${_settings['pfEstablishmentName'] ?? ''}');
    bool pfCeiling = _settings['pfApplyWageCeiling'] != false;
    final pfCeilingAmtCtrl = TextEditingController(text: '${(_settings['pfWageCeiling'] ?? 15000)}');

    DateTime effectiveDate = DateTime.now();
    int sheetTab = 0; // 0=Rules, 1=PF, 2=Summary & Versions

    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: CeladonColors.cardBackground,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (context, setSheetState) {
          final effStr = '${effectiveDate.year}-${effectiveDate.month.toString().padLeft(2, '0')}-${effectiveDate.day.toString().padLeft(2, '0')}';

          return SizedBox(
            height: MediaQuery.of(context).size.height * 0.90,
            child: Padding(
              padding: EdgeInsets.fromLTRB(16, 12, 16, 16 + MediaQuery.of(ctx).viewInsets.bottom),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Center(
                    child: Container(
                      width: 40,
                      height: 4,
                      decoration: BoxDecoration(color: CeladonColors.border, borderRadius: BorderRadius.circular(2)),
                    ),
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      const Icon(Icons.tune_rounded, color: CeladonColors.primary),
                      const SizedBox(width: 8),
                      const Expanded(
                        child: Text(
                          'Company Payroll Policy',
                          style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
                        ),
                      ),
                      IconButton(onPressed: () => Navigator.pop(ctx), icon: const Icon(Icons.close_rounded)),
                    ],
                  ),
                  SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    child: Row(
                      children: [
                        ChoiceChip(
                          label: const Text('Deductions & OT'),
                          selected: sheetTab == 0,
                          onSelected: (_) => setSheetState(() => sheetTab = 0),
                        ),
                        const SizedBox(width: 8),
                        ChoiceChip(
                          label: const Text('Provident Fund (PF)'),
                          selected: sheetTab == 1,
                          onSelected: (_) => setSheetState(() => sheetTab = 1),
                        ),
                        const SizedBox(width: 8),
                        ChoiceChip(
                          label: const Text('Summary & Versions'),
                          selected: sheetTab == 2,
                          onSelected: (_) => setSheetState(() => sheetTab = 2),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 10),
                  Expanded(
                    child: SingleChildScrollView(
                      child: sheetTab == 0
                          ? Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                _policySectionCard(
                                  title: 'A. Approved Unpaid Leave Deduction',
                                  subtitle: 'Daily salary = Monthly salary / Scheduled working days in month',
                                  children: [
                                    SwitchListTile(
                                      contentPadding: EdgeInsets.zero,
                                      title: const Text('Enable Approved Unpaid Leave Deduction', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700)),
                                      value: approvedUnpaidEnabled,
                                      onChanged: (v) => setSheetState(() => approvedUnpaidEnabled = v),
                                    ),
                                    if (approvedUnpaidEnabled)
                                      _numField('Deduction Percentage (%)', approvedUnpaidPctCtrl, 'e.g. 100, 50, 25'),
                                  ],
                                ),
                                const SizedBox(height: 10),
                                _policySectionCard(
                                  title: 'B. Unapproved Absence',
                                  subtitle: 'Confirmed unapproved absence deducts 100% of 1 daily salary (excludes weekly offs, holidays, and approved leaves).',
                                  children: const [],
                                ),
                                const SizedBox(height: 10),
                                _policySectionCard(
                                  title: 'C. Coming-Late Deduction',
                                  subtitle: 'Hourly salary = Monthly salary / Scheduled working hours in month',
                                  children: [
                                    SwitchListTile(
                                      contentPadding: EdgeInsets.zero,
                                      title: const Text('Enable Coming-Late Deduction', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700)),
                                      value: lateEnabled,
                                      onChanged: (v) => setSheetState(() => lateEnabled = v),
                                    ),
                                    if (lateEnabled) ...[
                                      Row(
                                        children: [
                                          Expanded(child: _numField('Late Deduction % of Hourly', latePctCtrl, '100 / 50 / 25')),
                                          const SizedBox(width: 8),
                                          Expanded(child: _numField('Grace Minutes', graceCtrl, '0')),
                                        ],
                                      ),
                                      const SizedBox(height: 8),
                                      _numField('Free Late Occurrences / Month', freeLateCtrl, '0'),
                                    ],
                                  ],
                                ),
                                const SizedBox(height: 10),
                                _policySectionCard(
                                  title: 'D. Extra Working Hours (Overtime)',
                                  subtitle: 'Verified extra hours added to employee salary balance',
                                  children: [
                                    SwitchListTile(
                                      contentPadding: EdgeInsets.zero,
                                      title: const Text('Enable Extra Working Hours', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700)),
                                      value: overtimeEnabled,
                                      onChanged: (v) => setSheetState(() => overtimeEnabled = v),
                                    ),
                                    if (overtimeEnabled) ...[
                                      SwitchListTile(
                                        contentPadding: EdgeInsets.zero,
                                        title: const Text('Require Overtime Approval', style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600)),
                                        subtitle: const Text('Prevents unapproved late departures from auto-paying overtime', style: TextStyle(fontSize: 11)),
                                        value: overtimeRequiresApproval,
                                        onChanged: (v) => setSheetState(() => overtimeRequiresApproval = v),
                                      ),
                                      Row(
                                        children: [
                                          Expanded(child: _numField('Overtime Rate % of Hourly', overtimePctCtrl, '100')),
                                          const SizedBox(width: 8),
                                          Expanded(child: _numField('Min Overtime Mins', overtimeMinCtrl, '15')),
                                        ],
                                      ),
                                    ],
                                  ],
                                ),
                                const SizedBox(height: 10),
                                _policySectionCard(
                                  title: 'E. Lunch & Casual Break Deductions',
                                  subtitle: 'Per-minute salary = Monthly salary / Scheduled hours / 60',
                                  children: [
                                    SwitchListTile(
                                      contentPadding: EdgeInsets.zero,
                                      title: const Text('Enable Lunch Break Excess Deduction', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700)),
                                      value: lunchBreakEnabled,
                                      onChanged: (v) => setSheetState(() => lunchBreakEnabled = v),
                                    ),
                                    SwitchListTile(
                                      contentPadding: EdgeInsets.zero,
                                      title: const Text('Enable Casual Break Excess Deduction', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700)),
                                      value: casualBreakEnabled,
                                      onChanged: (v) => setSheetState(() => casualBreakEnabled = v),
                                    ),
                                    DropdownButtonFormField<String>(
                                      initialValue: breakRule,
                                      decoration: const InputDecoration(labelText: 'Break Excess Rule', border: OutlineInputBorder()),
                                      items: const [
                                        DropdownMenuItem(value: 'five_min_block', child: Text('Every 5-min excess block')),
                                        DropdownMenuItem(value: 'salary_minute_rate', child: Text('Exact excess minutes × per-min salary')),
                                      ],
                                      onChanged: (v) => setSheetState(() => breakRule = v ?? 'five_min_block'),
                                    ),
                                    if (breakRule == 'five_min_block') ...[
                                      const SizedBox(height: 8),
                                      _numField('Block Interval (Minutes)', breakIntervalCtrl, '5'),
                                    ],
                                  ],
                                ),
                              ],
                            )
                          : sheetTab == 1
                              ? Column(
                                  crossAxisAlignment: CrossAxisAlignment.stretch,
                                  children: [
                                    _policySectionCard(
                                      title: 'Is Provident Fund required for this company?',
                                      subtitle: 'Optional EPF enrollment and statutory payroll integration',
                                      children: [
                                        SwitchListTile(
                                          contentPadding: EdgeInsets.zero,
                                          title: Text(
                                            pfEnabled ? 'Yes – PF Enabled' : 'No – PF Disabled',
                                            style: const TextStyle(fontWeight: FontWeight.w800),
                                          ),
                                          value: pfEnabled,
                                          onChanged: (v) => setSheetState(() => pfEnabled = v),
                                        ),
                                        if (pfEnabled) ...[
                                          DropdownButtonFormField<String>(
                                            initialValue: pfRegStatus,
                                            decoration: const InputDecoration(labelText: 'EPFO Registration Status', border: OutlineInputBorder()),
                                            items: const [
                                              DropdownMenuItem(value: 'existing_code', child: Text('Existing EPFO Establishment Code')),
                                              DropdownMenuItem(value: 'guided_registration', child: Text('New Registration (Unified Shram Suvidha)')),
                                              DropdownMenuItem(value: 'not_registered', child: Text('Not Registered Yet')),
                                            ],
                                            onChanged: (v) => setSheetState(() => pfRegStatus = v ?? 'existing_code'),
                                          ),
                                          const SizedBox(height: 8),
                                          TextField(
                                            controller: pfCodeCtrl,
                                            decoration: const InputDecoration(
                                              labelText: 'EPFO Establishment Code',
                                              hintText: 'e.g. TNMAS0012345000',
                                              border: OutlineInputBorder(),
                                            ),
                                          ),
                                          const SizedBox(height: 8),
                                          TextField(
                                            controller: pfNameCtrl,
                                            decoration: const InputDecoration(
                                              labelText: 'Registered Establishment Name',
                                              border: OutlineInputBorder(),
                                            ),
                                          ),
                                          const SizedBox(height: 8),
                                          SwitchListTile(
                                            contentPadding: EdgeInsets.zero,
                                            title: const Text('Apply Statutory Wage Ceiling', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700)),
                                            subtitle: const Text('Default ₹15,000 cap per EPF rules', style: TextStyle(fontSize: 11)),
                                            value: pfCeiling,
                                            onChanged: (v) => setSheetState(() => pfCeiling = v),
                                          ),
                                          if (pfCeiling)
                                            _numField('PF Wage Ceiling (₹)', pfCeilingAmtCtrl, '15000'),
                                          const SizedBox(height: 8),
                                          Container(
                                            padding: const EdgeInsets.all(10),
                                            decoration: BoxDecoration(
                                              color: CeladonColors.background,
                                              borderRadius: BorderRadius.circular(10),
                                              border: Border.all(color: CeladonColors.border),
                                            ),
                                            child: const Text(
                                              'EPF Portal Guidance: Register at unifiedportal-emp.epfindia.gov.in / Shram Suvidha, enter your verified Establishment Code above, and enroll each eligible employee UAN in the PF / ECR screen.',
                                              style: TextStyle(fontSize: 11, color: CeladonColors.textSecondary),
                                            ),
                                          ),
                                        ],
                                      ],
                                    ),
                                  ],
                                )
                              : Column(
                                  crossAxisAlignment: CrossAxisAlignment.stretch,
                                  children: [
                                    _policySectionCard(
                                      title: 'Effective Date & Policy Summary',
                                      subtitle: 'Applies to non-finalized payrolls from effective date; preserves paid/finalized history.',
                                      children: [
                                        OutlinedButton.icon(
                                          icon: const Icon(Icons.calendar_today_rounded, size: 16),
                                          label: Text('Effective From: $effStr'),
                                          onPressed: () async {
                                            final picked = await showDatePicker(
                                              context: context,
                                              initialDate: effectiveDate,
                                              firstDate: DateTime(2024),
                                              lastDate: DateTime(2030),
                                            );
                                            if (picked != null) setSheetState(() => effectiveDate = picked);
                                          },
                                        ),
                                        const SizedBox(height: 8),
                                        Text(
                                          '• Approved Unpaid Leave: ${approvedUnpaidEnabled ? "${approvedUnpaidPctCtrl.text}%" : "Disabled"}\n'
                                          '• Coming Late: ${lateEnabled ? "${latePctCtrl.text}% of hourly (grace ${graceCtrl.text}m)" : "Disabled"}\n'
                                          '• Overtime: ${overtimeEnabled ? "${overtimePctCtrl.text}% (${overtimeRequiresApproval ? "Approval required" : "Auto"})" : "Disabled"}\n'
                                          '• Breaks: Lunch=${lunchBreakEnabled ? "On" : "Off"}, Casual=${casualBreakEnabled ? "On" : "Off"} ($breakRule)\n'
                                          '• PF: ${pfEnabled ? "Enabled (${pfCodeCtrl.text.isEmpty ? "No code yet" : pfCodeCtrl.text})" : "Disabled"}',
                                          style: const TextStyle(fontSize: 12, height: 1.45),
                                        ),
                                      ],
                                    ),
                                    const SizedBox(height: 10),
                                    const Text('Previous Policy Versions', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5)),
                                    const SizedBox(height: 6),
                                    FutureBuilder<List<Map<String, dynamic>>>(
                                      future: historyFuture,
                                      builder: (c, snap) {
                                        final list = snap.data ?? [];
                                        if (list.isEmpty) {
                                          return const Text('No previous policy versions recorded yet.', style: TextStyle(fontSize: 12, color: CeladonColors.textMuted));
                                        }
                                        return Column(
                                          children: list.take(10).map((h) {
                                            return ListTile(
                                              dense: true,
                                              contentPadding: EdgeInsets.zero,
                                              leading: CircleAvatar(
                                                radius: 14,
                                                backgroundColor: CeladonColors.primaryLight,
                                                child: Text('v${h['policyVersion'] ?? 1}', style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w800)),
                                              ),
                                              title: Text('Effective: ${h['effectiveFrom'] ?? '-'}', style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700)),
                                              subtitle: Text('Updated by: ${h['updatedBy'] ?? 'Owner'}', style: const TextStyle(fontSize: 11)),
                                            );
                                          }).toList(),
                                        );
                                      },
                                    ),
                                  ],
                                ),
                    ),
                  ),
                  const SizedBox(height: 10),
                  ElevatedButton(
                    style: ElevatedButton.styleFrom(
                      backgroundColor: CeladonColors.primary,
                      foregroundColor: Colors.white,
                      padding: const EdgeInsets.symmetric(vertical: 14),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    ),
                    onPressed: () async {
                      final payload = {
                        'effectiveFrom': effStr,
                        'approvedLeaveDeductionEnabled': approvedUnpaidEnabled,
                        'approvedLeaveDeductionPct': double.tryParse(approvedUnpaidPctCtrl.text) ?? 100,
                        'lateDeductionEnabled': lateEnabled,
                        'lateDeductionMode': 'hourly_occurrence',
                        'lateDeductionRate': double.tryParse(latePctCtrl.text) ?? 100,
                        'graceMinutes': int.tryParse(graceCtrl.text) ?? 0,
                        'freeLateOccurrencesPerMonth': int.tryParse(freeLateCtrl.text) ?? 0,
                        'overtimeEnabled': overtimeEnabled,
                        'overtimeRequiresApproval': overtimeRequiresApproval,
                        'hourlyOvertimePct': double.tryParse(overtimePctCtrl.text) ?? 100,
                        'overtimeMinMinutes': int.tryParse(overtimeMinCtrl.text) ?? 15,
                        'lunchBreakDeductionEnabled': lunchBreakEnabled,
                        'casualBreakDeductionEnabled': casualBreakEnabled,
                        'breakDelayDeductionEnabled': lunchBreakEnabled || casualBreakEnabled,
                        'breakDelayRuleType': breakRule,
                        'breakDelayIntervalMinutes': int.tryParse(breakIntervalCtrl.text) ?? 5,
                        'pfEnabled': pfEnabled,
                        'pfRegistrationStatus': pfRegStatus,
                        'pfEstablishmentCode': pfCodeCtrl.text.trim(),
                        'pfEstablishmentName': pfNameCtrl.text.trim(),
                        'pfApplyWageCeiling': pfCeiling,
                        'pfWageCeiling': double.tryParse(pfCeilingAmtCtrl.text) ?? 15000,
                      };
                      final nav = Navigator.of(ctx);
                      final messenger = ScaffoldMessenger.of(context);
                      try {
                        await _payrollService.updatePayrollSettings(payload);
                        if (mounted) {
                          nav.pop();
                          messenger.showSnackBar(
                            const SnackBar(
                              backgroundColor: CeladonColors.primary,
                              content: Text('Payroll policy saved and applied to non-finalized records.'),
                            ),
                          );
                          _loadData();
                        }
                      } catch (e) {
                        if (mounted) {
                          messenger.showSnackBar(SnackBar(backgroundColor: Colors.red, content: Text('$e')));
                        }
                      }
                    },
                    child: const Text('Save & Approve Policy', style: TextStyle(fontWeight: FontWeight.w800)),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  // ---------------------------------------------------------------------------
  // OPTIONAL PF & ECR WORKBENCH MODAL (Section 4)
  // ---------------------------------------------------------------------------
  Future<void> _showPfWorkbenchModal() async {
    if (_settings['pfEnabled'] != true) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Enable Provident Fund in Payroll Policy first.')),
      );
      return;
    }

    Map<String, dynamic> pfData = {};
    try {
      pfData = await _payrollService.getPfSummary(month: _selectedMonth);
    } catch (_) {}
    if (!mounted) return;

    final employees = ((pfData['employees'] as List?) ?? []).whereType<Map<String, dynamic>>().toList();
    final totals = (pfData['totals'] as Map<String, dynamic>?) ?? {};
    final filing = pfData['filing'] as Map<String, dynamic>?;

    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: CeladonColors.cardBackground,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
      builder: (ctx) => SizedBox(
        height: MediaQuery.of(context).size.height * 0.85,
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  const Icon(Icons.account_balance_rounded, color: CeladonColors.primary),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      'EPF & ECR (${_formatMonthLabel(_selectedMonth)})',
                      style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800),
                    ),
                  ),
                  IconButton(onPressed: () => Navigator.pop(ctx), icon: const Icon(Icons.close_rounded)),
                ],
              ),
              Text(
                'Code: ${pfData['establishmentCode'] ?? 'Not Set'} • Status: ${filing?['status'] ?? 'draft'}',
                style: const TextStyle(fontSize: 12, color: CeladonColors.textSecondary),
              ),
              const SizedBox(height: 10),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  _miniChip('PF Wages: ${_formatMoney(totals['totalPfWages'])}'),
                  _miniChip('Emp PF: ${_formatMoney(totals['totalEmployeePf'])}'),
                  _miniChip('Er EPF+EPS: ${_formatMoney(((totals['totalEmployerEpf'] as num?) ?? 0) + ((totals['totalEmployerEps'] as num?) ?? 0))}'),
                  _miniChip('EDLI+Admin: ${_formatMoney(((totals['totalEdli'] as num?) ?? 0) + ((totals['totalAdminCharges'] as num?) ?? 0))}'),
                ],
              ),
              const SizedBox(height: 12),
              Expanded(
                child: employees.isEmpty
                    ? const Center(child: Text('No PF-enrolled employees found.'))
                    : ListView.builder(
                        itemCount: employees.length,
                        itemBuilder: (c, i) {
                          final e = employees[i];
                          return ListTile(
                            dense: true,
                            title: Text('${e['name']} (${e['staffId']})', style: const TextStyle(fontWeight: FontWeight.w700)),
                            subtitle: Text('UAN: ${(e['uan'] ?? '').toString().isEmpty ? 'Not linked' : e['uan']} • Emp PF: ${_formatMoney(e['employeePfContribution'])}'),
                            trailing: TextButton(
                              onPressed: () => _editEmployeeUanDialog(e, ctx),
                              child: const Text('UAN'),
                            ),
                          );
                        },
                      ),
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton(
                      onPressed: () async {
                        try {
                          await _payrollService.generatePfEcr(month: _selectedMonth);
                          if (mounted) {
                            Navigator.pop(ctx);
                            ScaffoldMessenger.of(context).showSnackBar(
                              const SnackBar(backgroundColor: CeladonColors.primary, content: Text('Monthly ECR generated.')),
                            );
                          }
                        } catch (e) {
                          if (mounted) {
                            ScaffoldMessenger.of(context).showSnackBar(SnackBar(backgroundColor: Colors.red, content: Text('$e')));
                          }
                        }
                      },
                      child: const Text('Generate ECR'),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: ElevatedButton(
                      style: ElevatedButton.styleFrom(backgroundColor: CeladonColors.primary, foregroundColor: Colors.white),
                      onPressed: () => _showChallanDialog(ctx),
                      child: const Text('Record Challan'),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _editEmployeeUanDialog(Map<String, dynamic> emp, BuildContext sheetCtx) async {
    final uanCtrl = TextEditingController(text: '${emp['uan'] ?? ''}');
    final ok = await showDialog<bool>(
      context: context,
      builder: (dCtx) => AlertDialog(
        title: Text('Update UAN – ${emp['name']}'),
        content: TextField(
          controller: uanCtrl,
          decoration: const InputDecoration(labelText: '12-digit Verified UAN', border: OutlineInputBorder()),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(dCtx, false), child: const Text('Cancel')),
          ElevatedButton(onPressed: () => Navigator.pop(dCtx, true), child: const Text('Save')),
        ],
      ),
    );
    if (ok == true) {
      await _payrollService.updateEmployeePf(emp['userId'].toString(), {'uan': uanCtrl.text.trim(), 'pfEligible': true, 'pfOptedIn': true});
      if (sheetCtx.mounted) Navigator.pop(sheetCtx);
      _showPfWorkbenchModal();
    }
  }

  Future<void> _showChallanDialog(BuildContext sheetCtx) async {
    final trrnCtrl = TextEditingController();
    final challanCtrl = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (dCtx) => AlertDialog(
        title: const Text('Record Verified EPFO Challan'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(controller: trrnCtrl, decoration: const InputDecoration(labelText: 'TRRN Number', border: OutlineInputBorder())),
            const SizedBox(height: 8),
            TextField(controller: challanCtrl, decoration: const InputDecoration(labelText: 'Challan Reference', border: OutlineInputBorder())),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(dCtx, false), child: const Text('Cancel')),
          ElevatedButton(onPressed: () => Navigator.pop(dCtx, true), child: const Text('Save')),
        ],
      ),
    );
    if (ok == true) {
      await _payrollService.updatePfChallan(
        month: _selectedMonth,
        trrn: trrnCtrl.text.trim(),
        challanNumber: challanCtrl.text.trim(),
      );
      if (sheetCtx.mounted) Navigator.pop(sheetCtx);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(backgroundColor: CeladonColors.primary, content: Text('EPF Challan filing recorded.')),
        );
      }
    }
  }

  // ---------------------------------------------------------------------------
  // BONUS / MANUAL DEDUCTION DIALOG (Section 11)
  // ---------------------------------------------------------------------------
  Future<void> _showAdjustmentDialog({String initialType = 'bonus', Map<String, dynamic>? presetEmp}) async {
    if (_items.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('No active employees in selected month.')));
      return;
    }

    String selectedUid = (presetEmp?['userId'] ?? _items.first['userId']).toString();
    String type = initialType;
    final amountCtrl = TextEditingController();
    final reasonCtrl = TextEditingController();
    DateTime effDate = DateTime.now();
    final idemKey = 'adj_${DateTime.now().microsecondsSinceEpoch}';

    await showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (context, setDlgState) {
          final effStr = '${effDate.year}-${effDate.month.toString().padLeft(2, '0')}-${effDate.day.toString().padLeft(2, '0')}';
          return AlertDialog(
            title: Text(type == 'bonus' ? 'Add Bonus' : 'Add Manual Deduction', style: const TextStyle(fontWeight: FontWeight.w800)),
            content: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  SegmentedButton<String>(
                    segments: const [
                      ButtonSegment(value: 'bonus', label: Text('Bonus')),
                      ButtonSegment(value: 'deduction', label: Text('Deduction')),
                    ],
                    selected: {type},
                    onSelectionChanged: (s) => setDlgState(() => type = s.first),
                  ),
                  const SizedBox(height: 10),
                  DropdownButtonFormField<String>(
                    initialValue: _items.any((e) => e['userId'].toString() == selectedUid)
                        ? selectedUid
                        : _items.first['userId'].toString(),
                    isExpanded: true,
                    decoration: const InputDecoration(labelText: 'Employee', border: OutlineInputBorder()),
                    items: _items.map((e) {
                      return DropdownMenuItem<String>(
                        value: e['userId'].toString(),
                        child: Text('${e['name']} (${e['staffId'] ?? e['userId']})', overflow: TextOverflow.ellipsis),
                      );
                    }).toList(),
                    onChanged: (v) {
                      if (v != null) setDlgState(() => selectedUid = v);
                    },
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: amountCtrl,
                    keyboardType: const TextInputType.numberWithOptions(decimal: true),
                    decoration: const InputDecoration(labelText: 'Amount (₹)', border: OutlineInputBorder()),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: reasonCtrl,
                    decoration: const InputDecoration(labelText: 'Reason', border: OutlineInputBorder()),
                  ),
                  const SizedBox(height: 8),
                  OutlinedButton.icon(
                    icon: const Icon(Icons.calendar_today_rounded, size: 15),
                    label: Text('Effective Date: $effStr'),
                    onPressed: () async {
                      final picked = await showDatePicker(
                        context: context,
                        initialDate: effDate,
                        firstDate: DateTime(2024),
                        lastDate: DateTime(2030),
                      );
                      if (picked != null) setDlgState(() => effDate = picked);
                    },
                  ),
                ],
              ),
            ),
            actions: [
              TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
              ElevatedButton(
                style: ElevatedButton.styleFrom(backgroundColor: CeladonColors.primary, foregroundColor: Colors.white),
                onPressed: () async {
                  final amt = double.tryParse(amountCtrl.text.trim()) ?? 0;
                  if (amt <= 0) return;
                  try {
                    await _payrollService.addAdjustment(
                      userId: selectedUid,
                      month: _selectedMonth,
                      type: type,
                      amount: amt,
                      reason: reasonCtrl.text.trim(),
                      effectiveDate: effStr,
                      idempotencyKey: idemKey,
                    );
                    if (mounted) {
                      Navigator.pop(ctx);
                      _loadData();
                    }
                  } catch (e) {
                    if (mounted) {
                      ScaffoldMessenger.of(context).showSnackBar(SnackBar(backgroundColor: Colors.red, content: Text('$e')));
                    }
                  }
                },
                child: const Text('Save'),
              ),
            ],
          );
        },
      ),
    );
  }

  // ---------------------------------------------------------------------------
  // PAY SALARY DIALOG + INDIVIDUAL PDF RECEIPT (Sections 12 & 13)
  // ---------------------------------------------------------------------------
  Future<void> _showPayDialog(Map<String, dynamic> emp, {String? overrideMonth, double? overridePending}) async {
    final targetMonth = overrideMonth ?? _selectedMonth;
    final remaining = overridePending ??
        ((emp['pendingAmount'] as num?)?.toDouble() ?? (emp['netPayable'] as num?)?.toDouble() ?? 0.0);
    if (remaining <= 0.01) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('No pending salary remaining.')));
      return;
    }

    final amountCtrl = TextEditingController(text: remaining.toStringAsFixed(0));
    final refCtrl = TextEditingController(text: 'PAY-${targetMonth.replaceAll('-', '')}-${DateTime.now().millisecondsSinceEpoch.toString().substring(7)}');
    final notesCtrl = TextEditingController();
    String method = 'bank_transfer';
    DateTime payDate = DateTime.now();

    await showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (context, setDlgState) {
          final payDateStr = '${payDate.year}-${payDate.month.toString().padLeft(2, '0')}-${payDate.day.toString().padLeft(2, '0')}';
          return AlertDialog(
            title: Text('Pay ${emp['name'] ?? emp['employeeName']}', style: const TextStyle(fontWeight: FontWeight.w800)),
            content: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    'Period: ${_formatMonthLabel(targetMonth)} • Remaining: ${_formatMoney(remaining)}',
                    style: const TextStyle(fontWeight: FontWeight.w700, color: CeladonColors.primary),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: amountCtrl,
                    keyboardType: const TextInputType.numberWithOptions(decimal: true),
                    decoration: const InputDecoration(labelText: 'Payment Amount (₹)', border: OutlineInputBorder()),
                  ),
                  const SizedBox(height: 8),
                  DropdownButtonFormField<String>(
                    initialValue: method,
                    decoration: const InputDecoration(labelText: 'Payment Mode', border: OutlineInputBorder()),
                    items: const [
                      DropdownMenuItem(value: 'bank_transfer', child: Text('Bank Transfer')),
                      DropdownMenuItem(value: 'upi', child: Text('UPI')),
                      DropdownMenuItem(value: 'cash', child: Text('Cash')),
                      DropdownMenuItem(value: 'cheque', child: Text('Cheque')),
                    ],
                    onChanged: (v) => setDlgState(() => method = v ?? 'bank_transfer'),
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: refCtrl,
                    decoration: const InputDecoration(labelText: 'Transaction / Reference ID *', border: OutlineInputBorder()),
                  ),
                  const SizedBox(height: 8),
                  OutlinedButton.icon(
                    icon: const Icon(Icons.calendar_today_rounded, size: 15),
                    label: Text('Payment Date: $payDateStr'),
                    onPressed: () async {
                      final picked = await showDatePicker(
                        context: context,
                        initialDate: payDate,
                        firstDate: DateTime(2024),
                        lastDate: DateTime(2030),
                      );
                      if (picked != null) setDlgState(() => payDate = picked);
                    },
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: notesCtrl,
                    decoration: const InputDecoration(labelText: 'Notes (optional)', border: OutlineInputBorder()),
                  ),
                ],
              ),
            ),
            actions: [
              TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
              ElevatedButton(
                style: ElevatedButton.styleFrom(backgroundColor: CeladonColors.primary, foregroundColor: Colors.white),
                onPressed: () async {
                  final amt = double.tryParse(amountCtrl.text.trim()) ?? 0;
                  if (amt <= 0 || refCtrl.text.trim().isEmpty) return;
                  try {
                    final nav = Navigator.of(ctx);
                    await _payrollService.processPayment(
                      payrollId: emp['payrollId']?.toString(),
                      userId: emp['userId']?.toString(),
                      month: targetMonth,
                      amount: amt,
                      paymentMethod: method,
                      referenceId: refCtrl.text.trim(),
                      notes: notesCtrl.text.trim(),
                    );
                    if (mounted) {
                      nav.pop();
                      _loadData();
                      await _openAndViewReceipt(
                        userId: emp['userId']?.toString(),
                        month: targetMonth,
                      );
                    }
                  } catch (e) {
                    if (mounted) {
                      ScaffoldMessenger.of(context).showSnackBar(SnackBar(backgroundColor: Colors.red, content: Text('$e')));
                    }
                  }
                },
                child: const Text('Record Pay & Receipt'),
              ),
            ],
          );
        },
      ),
    );
  }

  // ---------------------------------------------------------------------------
  // IN-APP RECEIPT VIEWER + SAVE TO DOWNLOADS + OPEN PDF
  // ---------------------------------------------------------------------------
  Future<void> _openAndViewReceipt({String? userId, required String month}) async {
    Map<String, dynamic> dl = {};
    Map<String, dynamic> slip = {};
    try {
      final results = await Future.wait([
        _payrollService.downloadPayslipToDevice(userId: userId, month: month),
        _payrollService.getPayslipJson(userId: userId, month: month).catchError((_) => <String, dynamic>{}),
      ]);
      dl = results[0];
      slip = results[1];
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(backgroundColor: Colors.red, content: Text('Receipt error: $e')),
        );
      }
      return;
    }
    if (!mounted) return;

    final savedUri = dl['uri']?.toString();
    final savedPath = dl['filePath']?.toString();
    final fileName = (dl['fileName'] ?? 'Payslip.pdf').toString();

    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        backgroundColor: CeladonColors.primary,
        content: Text('Receipt saved to Downloads: $fileName'),
        action: SnackBarAction(
          label: 'Open PDF',
          textColor: Colors.white,
          onPressed: () => _payrollService.openSavedPayslip(uri: savedUri, filePath: savedPath),
        ),
      ),
    );

    final empInfo = (slip['employee'] as Map<String, dynamic>?) ?? {};
    final earn = (slip['earnings'] as Map<String, dynamic>?) ?? {};
    final ded = (slip['deductions'] as Map<String, dynamic>?) ?? {};
    final pay = (slip['paymentSummary'] as Map<String, dynamic>?) ?? {};
    final pf = (slip['pfSummary'] as Map<String, dynamic>?) ?? {};
    final txs = ((slip['transactions'] as List?) ?? []).whereType<Map<String, dynamic>>().toList();

    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: CeladonColors.cardBackground,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
      builder: (ctx) => SizedBox(
        height: MediaQuery.of(context).size.height * 0.88,
        child: Padding(
          padding: const EdgeInsets.all(18),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Container(
                    padding: const EdgeInsets.all(8),
                    decoration: BoxDecoration(
                      color: CeladonColors.primaryLight,
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: const Icon(Icons.receipt_long_rounded, color: CeladonColors.primary),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          '${slip['companyName'] ?? 'Payment Receipt'}',
                          style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
                        ),
                        Text(
                          '${slip['payslipNumber'] ?? '-'} • ${_formatMonthLabel(month)}',
                          style: const TextStyle(fontSize: 11.5, color: CeladonColors.textSecondary),
                        ),
                      ],
                    ),
                  ),
                  IconButton(onPressed: () => Navigator.pop(ctx), icon: const Icon(Icons.close_rounded)),
                ],
              ),
              const SizedBox(height: 10),
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: const Color(0xFFECFDF5),
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: const Color(0xFFA7F3D0)),
                ),
                child: Row(
                  children: [
                    const Icon(Icons.download_done_rounded, color: CeladonColors.primary, size: 18),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        'Saved to Downloads: $fileName',
                        style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700, color: CeladonColors.primary),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 12),
              Expanded(
                child: SingleChildScrollView(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      _policySectionCard(
                        title: '${empInfo['name'] ?? userId ?? 'Employee'} (${empInfo['staffId'] ?? userId ?? '-'})',
                        subtitle: '${empInfo['department'] ?? 'General'} • ${empInfo['designation'] ?? 'Staff'}',
                        children: [
                          _receiptRow('Monthly Salary', _formatMoney(earn['baseSalary'])),
                          _receiptRow('Overtime Addition', '+ ${_formatMoney(earn['overtimeAddition'])}'),
                          _receiptRow('Bonuses', '+ ${_formatMoney(earn['bonus'])}'),
                          const Divider(height: 14),
                          _receiptRow('Unapproved Absence', '- ${_formatMoney(ded['unapprovedLeaveDeduction'])}'),
                          _receiptRow('Approved Unpaid Leave', '- ${_formatMoney(ded['approvedLeaveDeduction'])}'),
                          _receiptRow('Late Arrival Deduction', '- ${_formatMoney(ded['lateDeduction'])}'),
                          _receiptRow('Break Delay Deduction', '- ${_formatMoney(ded['breakDeduction'])}'),
                          _receiptRow('Manual Deductions', '- ${_formatMoney(ded['manualDeduction'])}'),
                          if (pf['isPfApplicable'] == true || ((ded['employeePfContribution'] as num?) ?? 0) > 0) ...[
                            _receiptRow('Employee PF', '- ${_formatMoney(ded['employeePfContribution'])}'),
                            _receiptRow('Employer PF/EPS (Info)', _formatMoney(((pf['employerEpfContribution'] as num?) ?? 0) + ((pf['employerEpsContribution'] as num?) ?? 0))),
                          ],
                          const Divider(height: 14),
                          _receiptRow('Net Salary Payable', _formatMoney(pay['netPayable']), bold: true),
                          _receiptRow('Total Paid', _formatMoney(pay['amountPaid']), bold: true),
                          _receiptRow('Remaining Pending', _formatMoney(pay['pendingAmount']), bold: true),
                        ],
                      ),
                      if (txs.isNotEmpty) ...[
                        const SizedBox(height: 10),
                        _policySectionCard(
                          title: 'Payment Transactions',
                          subtitle: 'Verified payment entries for ${_formatMonthLabel(month)}',
                          children: txs.map((t) {
                            return Padding(
                              padding: const EdgeInsets.only(bottom: 6),
                              child: _receiptRow(
                                '${t['paidAt'].toString().split('T').first} • ${t['paymentMethod']} (${t['referenceId']})',
                                _formatMoney(t['amount']),
                              ),
                            );
                          }).toList(),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      icon: const Icon(Icons.download_rounded, size: 18),
                      label: const Text('Save Again'),
                      onPressed: () async {
                        await _payrollService.downloadPayslipToDevice(userId: userId, month: month);
                        if (mounted) {
                          ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(backgroundColor: CeladonColors.primary, content: Text('PDF saved to device Downloads.')),
                          );
                        }
                      },
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: ElevatedButton.icon(
                      style: ElevatedButton.styleFrom(
                        backgroundColor: CeladonColors.primary,
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(vertical: 12),
                      ),
                      icon: const Icon(Icons.open_in_new_rounded, size: 18),
                      label: const Text('Open PDF'),
                      onPressed: () async {
                        final opened = await _payrollService.openSavedPayslip(uri: savedUri, filePath: savedPath);
                        if (!opened && mounted) {
                          ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(content: Text('No external PDF viewer found; view full receipt above.')),
                          );
                        }
                      },
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _receiptRow(String label, String value, {bool bold = false}) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 3),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Expanded(
            child: Text(
              label,
              style: TextStyle(
                fontSize: 12,
                fontWeight: bold ? FontWeight.w800 : FontWeight.w500,
                color: bold ? CeladonColors.textPrimary : CeladonColors.textSecondary,
              ),
            ),
          ),
          Text(
            value,
            style: TextStyle(
              fontSize: 12.5,
              fontWeight: bold ? FontWeight.w800 : FontWeight.w700,
              color: bold ? CeladonColors.primary : CeladonColors.textPrimary,
            ),
          ),
        ],
      ),
    );
  }

  // ---------------------------------------------------------------------------
  // EMPLOYEE DETAILS CALENDAR BREAKDOWN MODAL (Section 10)
  // ---------------------------------------------------------------------------
  Future<void> _showEmployeeBreakdownModal(Map<String, dynamic> emp) async {
    final userId = emp['userId'].toString();
    Map<String, dynamic> preview = {};
    try {
      preview = await _payrollService.getEmployeePayrollPreview(userId: userId, month: _selectedMonth);
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Failed to load details: $e')));
      }
      return;
    }
    if (!mounted) return;

    final p = (preview['payroll'] as Map<String, dynamic>?) ?? emp;
    final days = ((p['dailyBreakdown'] as List?) ?? []).whereType<Map<String, dynamic>>().toList();
    final adjustments = ((preview['adjustments'] as List?) ?? []).whereType<Map<String, dynamic>>().toList();
    final transactions = ((preview['transactions'] as List?) ?? []).whereType<Map<String, dynamic>>().toList();
    Map<String, dynamic>? selectedDay = days.isNotEmpty ? days.first : null;

    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: CeladonColors.cardBackground,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
      builder: (ctx) => StatefulBuilder(
        builder: (context, setModalState) {
          return SizedBox(
            height: MediaQuery.of(context).size.height * 0.90,
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text('${p['name'] ?? emp['name']}', style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
                            Text('${emp['staffId'] ?? userId} • ${_formatMonthLabel(_selectedMonth)}', style: const TextStyle(fontSize: 12, color: CeladonColors.textSecondary)),
                          ],
                        ),
                      ),
                      IconButton(
                        tooltip: 'View & Download PDF Receipt',
                        icon: const Icon(Icons.picture_as_pdf_rounded, color: CeladonColors.primary),
                        onPressed: () => _openAndViewReceipt(userId: userId, month: _selectedMonth),
                      ),
                      IconButton(onPressed: () => Navigator.pop(ctx), icon: const Icon(Icons.close_rounded)),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Expanded(
                    child: SingleChildScrollView(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          // Metrics Grid
                          Wrap(
                            spacing: 6,
                            runSpacing: 6,
                            children: [
                              _miniChip('Present: ${p['presentDays'] ?? 0}d'),
                              _miniChip('Absent: ${p['absentDays'] ?? p['unapprovedLeaveDays'] ?? 0}d'),
                              _miniChip('Casual: ${p['casualLeaveDays'] ?? 0}d'),
                              _miniChip('Sick: ${p['sickLeaveDays'] ?? 0}d'),
                              _miniChip('Unpaid: ${p['unpaidLeaveDays'] ?? 0}d'),
                              _miniChip('Lunch Excess: ${p['lunchBreakExcessMinutes'] ?? 0}m'),
                              _miniChip('Casual Brk Excess: ${p['casualBreakExcessMinutes'] ?? 0}m'),
                              _miniChip('OT: ${p['overtimeHours'] ?? 0}h'),
                              _miniChip('Bonus: ${_formatMoney(p['bonus'])}'),
                              _miniChip('Manual Ded: ${_formatMoney(p['manualDeduction'])}'),
                              if (p['isPfApplicable'] == true) ...[
                                _miniChip('Emp PF: ${_formatMoney(p['employeePfContribution'])}'),
                                _miniChip('Er PF+EPS: ${_formatMoney(((p['employerEpfContribution'] as num?) ?? 0) + ((p['employerEpsContribution'] as num?) ?? 0))}'),
                              ],
                              _miniChip('Paid: ${_formatMoney(p['amountPaid'])}'),
                              _miniChip('Remaining: ${_formatMoney(p['pendingAmount'] ?? p['netPayable'])}'),
                            ],
                          ),
                          const SizedBox(height: 12),

                          // Calendar Grid for the Month
                          const Text('Monthly Payroll Calendar', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5)),
                          const SizedBox(height: 6),
                          GridView.builder(
                            shrinkWrap: true,
                            physics: const NeverScrollableScrollPhysics(),
                            gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                              crossAxisCount: 7,
                              mainAxisSpacing: 6,
                              crossAxisSpacing: 6,
                              childAspectRatio: 1.0,
                            ),
                            itemCount: days.length,
                            itemBuilder: (c, i) {
                              final d = days[i];
                              final st = (d['attendanceStatus'] ?? '').toString();
                              final isSelected = selectedDay?['date'] == d['date'];
                              Color bg = Colors.white;
                              Color fg = CeladonColors.textPrimary;
                              if (d['isFuture'] == true || st == 'scheduled' || st == 'not_joined') {
                                bg = const Color(0xFFF1F5F9);
                                fg = CeladonColors.textMuted;
                              } else if (d['isWeeklyOff'] == true || d['isHoliday'] == true) {
                                bg = const Color(0xFF475569);
                                fg = Colors.white;
                              } else if (st == 'absent') {
                                bg = const Color(0xFFEF4444);
                                fg = Colors.white;
                              } else if (st == 'late') {
                                bg = const Color(0xFFF97316);
                                fg = Colors.white;
                              } else if (st == 'leave') {
                                bg = const Color(0xFF2563EB);
                                fg = Colors.white;
                              } else if (st == 'present') {
                                bg = CeladonColors.primary;
                                fg = Colors.white;
                              }
                              final dayNum = d['date'].toString().split('-').last;
                              return InkWell(
                                onTap: () => setModalState(() => selectedDay = d),
                                child: Container(
                                  decoration: BoxDecoration(
                                    color: bg,
                                    borderRadius: BorderRadius.circular(8),
                                    border: Border.all(
                                      color: isSelected ? Colors.black : Colors.transparent,
                                      width: isSelected ? 2 : 1,
                                    ),
                                  ),
                                  alignment: Alignment.center,
                                  child: Text(dayNum, style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800, color: fg)),
                                ),
                              );
                            },
                          ),
                          if (selectedDay != null) ...[
                            const SizedBox(height: 10),
                            Container(
                              padding: const EdgeInsets.all(10),
                              decoration: BoxDecoration(
                                color: CeladonColors.background,
                                borderRadius: BorderRadius.circular(12),
                                border: Border.all(color: CeladonColors.border),
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    '${selectedDay!['date']} • ${selectedDay!['attendanceStatus'].toString().toUpperCase()}',
                                    style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 12.5),
                                  ),
                                  const SizedBox(height: 4),
                                  Text('${selectedDay!['explanation'] ?? selectedDay!['notes'] ?? '-'}', style: const TextStyle(fontSize: 11.5)),
                                  if (selectedDay!['checkIn'] != null)
                                    Text('In: ${selectedDay!['checkIn']} • Out: ${selectedDay!['checkOut'] ?? '--'}', style: const TextStyle(fontSize: 11, color: CeladonColors.textSecondary)),
                                ],
                              ),
                            ),
                          ],
                          if (adjustments.isNotEmpty) ...[
                            const SizedBox(height: 12),
                            const Text('Bonuses & Manual Deductions', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5)),
                            ...adjustments.map((a) => ListTile(
                                  dense: true,
                                  contentPadding: EdgeInsets.zero,
                                  title: Text('${a['type'].toString().toUpperCase()} • ${_formatMoney(a['amount'])}'),
                                  subtitle: Text('${a['reason'] ?? '-'} (${a['effectiveDate'] ?? _selectedMonth})'),
                                )),
                          ],
                          if (transactions.isNotEmpty) ...[
                            const SizedBox(height: 12),
                            const Text('Payment Transactions', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5)),
                            ...transactions.map((t) => ListTile(
                                  dense: true,
                                  contentPadding: EdgeInsets.zero,
                                  title: Text('${_formatMoney(t['amount'])} • ${t['paymentMethod']}'),
                                  subtitle: Text('Ref: ${t['referenceId']} • ${t['paidAt'].toString().split('T').first}'),
                                )),
                          ],
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  // ---------------------------------------------------------------------------
  // MAIN BUILD
  // ---------------------------------------------------------------------------
  @override
  Widget build(BuildContext context) {
    final content = _isLoading
        ? const Center(child: CircularProgressIndicator(color: CeladonColors.primary))
        : _error != null
            ? Center(
                child: Padding(
                  padding: const EdgeInsets.all(24),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(_error!, textAlign: TextAlign.center, style: const TextStyle(color: Colors.red)),
                      const SizedBox(height: 10),
                      ElevatedButton(onPressed: _loadData, child: const Text('Retry')),
                    ],
                  ),
                ),
              )
            : RefreshIndicator(
                onRefresh: _loadData,
                color: CeladonColors.primary,
                child: ListView(
                  padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
                  children: [
                    if (!widget.embedded)
                      ReGenPageHeader(
                        title: 'Company Payroll',
                        subtitle: 'Dynamic attendance payroll, PF, payments & receipts',
                        onBack: widget.onBack ?? () => Navigator.of(context).maybePop(),
                        trailing: IconButton(
                          tooltip: 'Payroll Policy',
                          icon: const Icon(Icons.tune_rounded, color: CeladonColors.primary),
                          onPressed: _showPolicySheet,
                        ),
                      ),

                    // Executive Payroll Header & Year Dashboard Card
                    Container(
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        gradient: const LinearGradient(
                          colors: [CeladonColors.primary, Color(0xFF14532D)],
                          begin: Alignment.topLeft,
                          end: Alignment.bottomRight,
                        ),
                        borderRadius: BorderRadius.circular(18),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Row(
                            children: [
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      _formatMonthLabel(_selectedMonth),
                                      style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: Colors.white),
                                    ),
                                    Text(
                                      'Company Payroll • $_selectedYear',
                                      style: const TextStyle(fontSize: 11.5, color: Colors.white70),
                                    ),
                                  ],
                                ),
                              ),
                              IconButton(
                                tooltip: 'Previous Year',
                                onPressed: () => _shiftYear(-1),
                                icon: const Icon(Icons.chevron_left_rounded, color: Colors.white),
                              ),
                              Text('$_selectedYear', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800)),
                              IconButton(
                                tooltip: 'Next Year',
                                onPressed: () => _shiftYear(1),
                                icon: const Icon(Icons.chevron_right_rounded, color: Colors.white),
                              ),
                            ],
                          ),
                          const SizedBox(height: 10),
                          Row(
                            children: [
                              Expanded(
                                child: _heroActionPill(
                                  icon: Icons.tune_rounded,
                                  label: 'Policy',
                                  onTap: _showPolicySheet,
                                ),
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: _heroActionPill(
                                  icon: Icons.account_balance_rounded,
                                  label: _settings['pfEnabled'] == true ? 'PF / ECR' : 'PF (Off)',
                                  onTap: _showPfWorkbenchModal,
                                ),
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: _heroActionPill(
                                  icon: Icons.lock_clock_rounded,
                                  label: 'Finalize',
                                  onTap: _finalizeWholeMonth,
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 12),
                          SizedBox(
                            height: 58,
                            child: ListView.separated(
                              scrollDirection: Axis.horizontal,
                              itemCount: _yearMonths.length,
                              separatorBuilder: (_, _) => const SizedBox(width: 8),
                              itemBuilder: (c, i) {
                                final m = _yearMonths[i];
                                final mStr = m['month'].toString();
                                final isSel = mStr == _selectedMonth;
                                final status = (m['status'] ?? 'Upcoming').toString();
                                return InkWell(
                                  onTap: () => _selectMonth(mStr),
                                  borderRadius: BorderRadius.circular(12),
                                  child: Container(
                                    width: 90,
                                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
                                    decoration: BoxDecoration(
                                      color: isSel ? Colors.white : Colors.white.withValues(alpha: 0.14),
                                      borderRadius: BorderRadius.circular(12),
                                    ),
                                    child: Column(
                                      mainAxisAlignment: MainAxisAlignment.center,
                                      children: [
                                        Text(
                                          (m['monthName'] ?? '').toString().substring(0, 3),
                                          style: TextStyle(
                                            fontWeight: FontWeight.w800,
                                            fontSize: 12.5,
                                            color: isSel ? CeladonColors.primary : Colors.white,
                                          ),
                                        ),
                                        const SizedBox(height: 2),
                                        Text(
                                          status,
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: TextStyle(
                                            fontSize: 9.5,
                                            fontWeight: FontWeight.w600,
                                            color: isSel ? CeladonColors.textSecondary : Colors.white70,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                );
                              },
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 12),

                    // Polished Segmented Section Switcher
                    Container(
                      padding: const EdgeInsets.all(4),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: CeladonColors.border),
                      ),
                      child: Row(
                        children: [
                          _segmentTab('Employees (${_items.length})', 'employees'),
                          _segmentTab('Pending (${_pendingPrior.length})', 'pending'),
                          _segmentTab('Ledger (${_transactions.length})', 'transactions'),
                        ],
                      ),
                    ),
                    const SizedBox(height: 12),

                    if (_activeSection == 'employees') ...[
                      // Future Month Notice
                      if (_isFutureMonth)
                        Container(
                          margin: const EdgeInsets.only(bottom: 10),
                          padding: const EdgeInsets.all(12),
                          decoration: BoxDecoration(
                            color: const Color(0xFFEFF6FF),
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(color: const Color(0xFFBFDBFE)),
                          ),
                          child: Text(
                            '${_formatMonthLabel(_selectedMonth)} is a future payroll period. Payroll has not started yet—showing active employees and configured monthly salaries without fabricated attendance or deductions.',
                            style: const TextStyle(fontSize: 12, color: Color(0xFF1E3A8A)),
                          ),
                        )
                      else ...[
                        // 2-Column KPI Summary Grid
                        GridView.count(
                          crossAxisCount: 2,
                          shrinkWrap: true,
                          physics: const NeverScrollableScrollPhysics(),
                          mainAxisSpacing: 8,
                          crossAxisSpacing: 8,
                          childAspectRatio: 2.35,
                          children: [
                            _kpiTile('Net Payable', _formatMoney(_summary['totalNetPayable'])),
                            _kpiTile('Additions', _formatMoney((_summary['totalOvertime'] ?? 0) + (_summary['totalBonus'] ?? 0))),
                            _kpiTile('Deductions', _formatMoney(_summary['totalDeductions'])),
                            _kpiTile('Remaining', _formatMoney(_summary['totalAmountToPay'])),
                          ],
                        ),
                        if (_totalPendingPrior > 0) ...[
                          const SizedBox(height: 8),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                            decoration: BoxDecoration(
                              color: const Color(0xFFFEF3C7),
                              borderRadius: BorderRadius.circular(10),
                            ),
                            child: Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                const Text('Previous Months Pending', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Color(0xFF92400E))),
                                Text(_formatMoney(_totalPendingPrior), style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w800, color: Color(0xFF92400E))),
                              ],
                            ),
                          ),
                        ],
                        const SizedBox(height: 10),
                        Row(
                          children: [
                            Expanded(
                              child: ElevatedButton.icon(
                                style: ElevatedButton.styleFrom(
                                  backgroundColor: CeladonColors.primary,
                                  foregroundColor: Colors.white,
                                  padding: const EdgeInsets.symmetric(vertical: 11),
                                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                                ),
                                icon: const Icon(Icons.add_rounded, size: 17),
                                label: const Text('Add Bonus', style: TextStyle(fontWeight: FontWeight.w700)),
                                onPressed: () => _showAdjustmentDialog(initialType: 'bonus'),
                              ),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: OutlinedButton.icon(
                                style: OutlinedButton.styleFrom(
                                  padding: const EdgeInsets.symmetric(vertical: 11),
                                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                                ),
                                icon: const Icon(Icons.remove_circle_outline_rounded, size: 17),
                                label: const Text('Add Deduction', style: TextStyle(fontWeight: FontWeight.w700)),
                                onPressed: () => _showAdjustmentDialog(initialType: 'deduction'),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 10),
                      ],

                      // Search Bar
                      TextField(
                        controller: _searchCtrl,
                        decoration: InputDecoration(
                          hintText: 'Search employee name or ID...',
                          prefixIcon: const Icon(Icons.search_rounded),
                          suffixIcon: _searchCtrl.text.isNotEmpty
                              ? IconButton(
                                  icon: const Icon(Icons.close_rounded),
                                  onPressed: () {
                                    _searchCtrl.clear();
                                    _loadData();
                                  },
                                )
                              : null,
                          border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                          isDense: true,
                        ),
                        onSubmitted: (_) => _loadData(),
                      ),
                      const SizedBox(height: 10),

                      if (_items.isEmpty)
                        const Padding(
                          padding: EdgeInsets.all(24),
                          child: Center(child: Text('No employees found for this period.')),
                        )
                      else
                        ..._items.map(_buildEmployeePayrollCard),
                    ] else if (_activeSection == 'pending') ...[
                      if (_pendingPrior.isEmpty)
                        const Padding(
                          padding: EdgeInsets.all(24),
                          child: Center(child: Text('No pending salary balances from earlier months.')),
                        )
                      else
                        ..._pendingPrior.map((p) {
                          return Card(
                            margin: const EdgeInsets.only(bottom: 10),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                            child: Padding(
                              padding: const EdgeInsets.all(14),
                              child: Row(
                                children: [
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Text('${p['employeeName'] ?? p['userId']}', style: const TextStyle(fontWeight: FontWeight.w800)),
                                        Text('ID: ${p['userId']} • ${_formatMonthLabel(p['month'].toString())}', style: const TextStyle(fontSize: 11.5, color: CeladonColors.textSecondary)),
                                        const SizedBox(height: 4),
                                        Text('Pending: ${_formatMoney(p['pendingAmount'])}', style: const TextStyle(fontWeight: FontWeight.w800, color: Color(0xFFB45309))),
                                      ],
                                    ),
                                  ),
                                  ElevatedButton(
                                    style: ElevatedButton.styleFrom(backgroundColor: CeladonColors.primary, foregroundColor: Colors.white),
                                    onPressed: () => _showPayDialog(
                                      p,
                                      overrideMonth: p['month'].toString(),
                                      overridePending: (p['pendingAmount'] as num?)?.toDouble(),
                                    ),
                                    child: const Text('Pay'),
                                  ),
                                ],
                              ),
                            ),
                          );
                        }),
                    ] else ...[
                      if (_transactions.isEmpty)
                        const Padding(
                          padding: EdgeInsets.all(24),
                          child: Center(child: Text('No payment transactions recorded for this month.')),
                        )
                      else
                        ..._transactions.map((tx) {
                          return Card(
                            margin: const EdgeInsets.only(bottom: 8),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                            child: ListTile(
                              title: Text('${tx['userId']} • ${_formatMoney(tx['amount'])}', style: const TextStyle(fontWeight: FontWeight.w800)),
                              subtitle: Text('${tx['paymentMethod']} • Ref: ${tx['referenceId']} • ${tx['paidAt'].toString().split('T').first}'),
                              trailing: IconButton(
                                tooltip: 'View & Download Receipt',
                                icon: const Icon(Icons.picture_as_pdf_rounded, color: CeladonColors.primary),
                                onPressed: () => _openAndViewReceipt(
                                  userId: tx['userId']?.toString(),
                                  month: (tx['month'] ?? _selectedMonth).toString(),
                                ),
                              ),
                            ),
                          );
                        }),
                    ],
                  ],
                ),
              );

    return Scaffold(
      backgroundColor: CeladonColors.background,
      body: SafeArea(child: content),
    );
  }

  Widget _heroActionPill({required IconData icon, required String label, required VoidCallback onTap}) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(10),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 7),
        decoration: BoxDecoration(
          color: Colors.white.withValues(alpha: 0.16),
          borderRadius: BorderRadius.circular(10),
        ),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(icon, size: 14, color: Colors.white),
            const SizedBox(width: 5),
            Flexible(
              child: Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700, color: Colors.white),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _segmentTab(String label, String value) {
    final active = _activeSection == value;
    return Expanded(
      child: InkWell(
        onTap: () => setState(() => _activeSection = value),
        borderRadius: BorderRadius.circular(9),
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 9),
          decoration: BoxDecoration(
            color: active ? CeladonColors.primary : Colors.transparent,
            borderRadius: BorderRadius.circular(9),
          ),
          alignment: Alignment.center,
          child: Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 11.5,
              fontWeight: FontWeight.w700,
              color: active ? Colors.white : CeladonColors.textSecondary,
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildEmployeePayrollCard(Map<String, dynamic> emp) {
    final remaining = (emp['pendingAmount'] as num?)?.toDouble() ?? (emp['netPayable'] as num?)?.toDouble() ?? 0.0;
    final paidStatus = (emp['paymentStatus'] ?? 'unpaid').toString();
    final empName = '${emp['name'] ?? 'Employee'}';
    final initial = empName.isNotEmpty ? empName[0].toUpperCase() : 'E';
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: CeladonColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              CircleAvatar(
                radius: 18,
                backgroundColor: CeladonColors.primaryLight,
                child: Text(initial, style: const TextStyle(fontWeight: FontWeight.w800, color: CeladonColors.primary)),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(empName, style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w800)),
                    Text('${emp['staffId'] ?? emp['userId']} • ${emp['department'] ?? 'Staff'}', style: const TextStyle(fontSize: 11.5, color: CeladonColors.textSecondary)),
                  ],
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                decoration: BoxDecoration(
                  color: paidStatus == 'paid' ? CeladonColors.primaryLight : const Color(0xFFFEF3C7),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Text(
                  paidStatus.toUpperCase(),
                  style: TextStyle(
                    fontSize: 10,
                    fontWeight: FontWeight.w800,
                    color: paidStatus == 'paid' ? CeladonColors.primary : const Color(0xFF92400E),
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
            decoration: BoxDecoration(
              color: CeladonColors.background,
              borderRadius: BorderRadius.circular(10),
            ),
            child: Row(
              children: [
                _metricCol('Monthly', _formatMoney(emp['baseSalary'])),
                _metricCol('Additions', _formatMoney(emp['totalAdditions']), color: CeladonColors.primary),
                _metricCol('Deductions', _formatMoney(emp['totalDeductions']), color: const Color(0xFFDC2626)),
                _metricCol('Remaining', _formatMoney(remaining), bold: true),
              ],
            ),
          ),
          if ((emp['previousPendingAmount'] as num? ?? 0) > 0) ...[
            const SizedBox(height: 6),
            Text(
              'Previous Pending: ${_formatMoney(emp['previousPendingAmount'])}',
              style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700, color: Color(0xFFB45309)),
            ),
          ],
          if (!_isFutureMonth) ...[
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton(
                    style: OutlinedButton.styleFrom(shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10))),
                    onPressed: () => _showEmployeeBreakdownModal(emp),
                    child: const Text('Details'),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: ElevatedButton(
                    style: ElevatedButton.styleFrom(
                      backgroundColor: CeladonColors.primary,
                      foregroundColor: Colors.white,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                    ),
                    onPressed: remaining > 0.01 ? () => _showPayDialog(emp) : null,
                    child: Text(remaining > 0.01 ? 'Pay' : 'Paid'),
                  ),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }

  Widget _metricCol(String label, String value, {Color? color, bool bold = false}) {
    return Expanded(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: const TextStyle(fontSize: 10, color: CeladonColors.textMuted, fontWeight: FontWeight.w600)),
          const SizedBox(height: 2),
          Text(
            value,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 12,
              fontWeight: bold ? FontWeight.w800 : FontWeight.w700,
              color: color ?? CeladonColors.textPrimary,
            ),
          ),
        ],
      ),
    );
  }

  Widget _policySectionCard({
    required String title,
    required String subtitle,
    required List<Widget> children,
  }) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: CeladonColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(title, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5)),
          const SizedBox(height: 2),
          Text(subtitle, style: const TextStyle(fontSize: 11, color: CeladonColors.textMuted)),
          if (children.isNotEmpty) const SizedBox(height: 8),
          ...children,
        ],
      ),
    );
  }

  Widget _numField(String label, TextEditingController ctrl, String hint) {
    return TextField(
      controller: ctrl,
      keyboardType: const TextInputType.numberWithOptions(decimal: true),
      decoration: InputDecoration(labelText: label, hintText: hint, border: const OutlineInputBorder(), isDense: true),
    );
  }

  Widget _kpiTile(String label, String value) {
    return Container(
      width: 155,
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: CeladonColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: const TextStyle(fontSize: 11, color: CeladonColors.textMuted, fontWeight: FontWeight.w600)),
          const SizedBox(height: 4),
          Text(value, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800, color: CeladonColors.textPrimary)),
        ],
      ),
    );
  }

  Widget _miniChip(String text) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: CeladonColors.background,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: CeladonColors.border),
      ),
      child: Text(text, style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700)),
    );
  }
}
