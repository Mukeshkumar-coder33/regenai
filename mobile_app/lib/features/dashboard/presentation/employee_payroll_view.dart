import 'package:flutter/material.dart';
import '../../../core/theme/celadon_colors.dart';
import '../../../core/widgets/regen_page_header.dart';
import '../../auth/data/user_model.dart';
import '../data/dashboard_service.dart';
import '../data/payroll_service.dart';

/// Employee Personal Payroll & My Earnings Page
///
/// Integrated strictly with the Company Role Payroll ledger (`GET /api/payroll/my-records`
/// and `GET /api/payroll/payslip`) using authenticated session identity.
class EmployeePayrollView extends StatefulWidget {
  final UserModel user;
  final VoidCallback? onBack;
  final bool embedded;
  final DashboardService? dashboardService;

  const EmployeePayrollView({
    super.key,
    required this.user,
    this.onBack,
    this.embedded = true,
    this.dashboardService,
  });

  @override
  State<EmployeePayrollView> createState() => _EmployeePayrollViewState();
}

class _EmployeePayrollViewState extends State<EmployeePayrollView> {
  late DashboardService _dashboardService;
  final PayrollService _payrollService = PayrollService();
  bool _isLoading = true;
  bool _isDownloadingPdf = false;
  late int _selectedYear;
  late String _selectedMonth; // YYYY-MM
  String _activeTab = 'breakdown'; // 'breakdown', 'payments', 'pending'

  Map<String, dynamic>? _currentPayroll;
  List<Map<String, dynamic>> _transactions = [];
  List<Map<String, dynamic>> _adjustments = [];
  List<Map<String, dynamic>> _pendingMonths = [];
  double _previousPendingBalance = 0.0;
  double _currentMonthPending = 0.0;
  double _totalPendingBalance = 0.0;

  @override
  void initState() {
    super.initState();
    _dashboardService = widget.dashboardService ?? DashboardService();
    final now = DateTime.now();
    _selectedYear = now.year;
    _selectedMonth = '${now.year}-${now.month.toString().padLeft(2, '0')}';
    _loadPayroll();
  }

  @override
  void didUpdateWidget(covariant EmployeePayrollView oldWidget) {
    super.didUpdateWidget(oldWidget);
    final oldUid = oldWidget.user.userId.isNotEmpty ? oldWidget.user.userId : oldWidget.user.id;
    final newUid = widget.user.userId.isNotEmpty ? widget.user.userId : widget.user.id;
    if (oldUid != newUid || oldWidget.user.role != widget.user.role || oldWidget.user.token != widget.user.token) {
      _dashboardService = widget.dashboardService ?? DashboardService();
      _loadPayroll();
    }
  }

  String _getCurrentMonthStr() {
    final now = DateTime.now();
    return '${now.year}-${now.month.toString().padLeft(2, '0')}';
  }

  bool get _isFutureMonth => _selectedMonth.compareTo(_getCurrentMonthStr()) > 0;

  double _toDouble(dynamic v) {
    if (v is num) return v.toDouble();
    return double.tryParse('${v ?? 0}') ?? 0.0;
  }

  String _formatInr(dynamic v) {
    final n = _toDouble(v);
    return '₹${n.toStringAsFixed(0)}';
  }

  String _formatMonthLabel(String yyyyMm) {
    final parts = yyyyMm.split('-');
    if (parts.length != 2) return yyyyMm;
    const months = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December',
    ];
    final mIdx = int.tryParse(parts[1]) ?? 1;
    return '${months[(mIdx - 1).clamp(0, 11)]} ${parts[0]}';
  }

  Future<void> _loadPayroll({String? month}) async {
    final targetMonth = month ?? _selectedMonth;
    setState(() => _isLoading = true);
    try {
      final data = await _dashboardService.getMyPayrollRecords(month: targetMonth);
      if (!mounted) return;
      final payroll = data['payroll'] is Map<String, dynamic>
          ? data['payroll'] as Map<String, dynamic>
          : null;
      final rawTxs = data['transactions'] as List<dynamic>? ?? const [];
      final singleTx = data['transaction'];
      final txs = rawTxs.whereType<Map<String, dynamic>>().toList();
      if (txs.isEmpty && singleTx is Map<String, dynamic>) txs.add(singleTx);
      final rawAdjs = data['adjustments'] as List<dynamic>? ?? const [];
      final rawPending = data['pendingMonths'] as List<dynamic>? ?? const [];

      setState(() {
        _selectedMonth = targetMonth;
        _currentPayroll = payroll;
        _transactions = txs;
        _adjustments = rawAdjs.whereType<Map<String, dynamic>>().toList();
        _pendingMonths = rawPending.whereType<Map<String, dynamic>>().toList();
        _previousPendingBalance = _toDouble(data['previousPendingBalance']);
        _currentMonthPending = _toDouble(data['currentMonthPending'] ?? payroll?['pendingAmount']);
        _totalPendingBalance = _toDouble(data['totalPendingBalance'] ?? payroll?['pendingAmount']);
        _isLoading = false;
      });
    } catch (_) {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  void _shiftYear(int delta) {
    final nextYear = (_selectedYear + delta).clamp(2020, 2100);
    final mPart = _selectedMonth.split('-').last;
    setState(() {
      _selectedYear = nextYear;
      _selectedMonth = '$nextYear-$mPart';
    });
    _loadPayroll(month: _selectedMonth);
  }

  Future<void> _downloadAndViewPayslip() async {
    if (_isFutureMonth) return;
    setState(() => _isDownloadingPdf = true);
    try {
      final results = await Future.wait([
        _payrollService.downloadPayslipToDevice(month: _selectedMonth),
        _payrollService.getPayslipJson(month: _selectedMonth).catchError((_) => <String, dynamic>{}),
      ]);
      if (!mounted) return;
      final dl = results[0];
      final slip = results[1];
      final savedUri = dl['uri']?.toString();
      final savedPath = dl['filePath']?.toString();
      final fileName = (dl['fileName'] ?? 'Payslip.pdf').toString();

      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          backgroundColor: CeladonColors.primary,
          content: Text('Payslip saved to Downloads: $fileName'),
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

      await showModalBottomSheet(
        context: context,
        isScrollControlled: true,
        backgroundColor: CeladonColors.cardBackground,
        shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
        builder: (ctx) => SizedBox(
          height: MediaQuery.of(context).size.height * 0.85,
          child: Padding(
            padding: const EdgeInsets.all(18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    const Icon(Icons.receipt_long_rounded, color: CeladonColors.primary),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('${slip['companyName'] ?? 'Official Payslip'}', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                          Text('${slip['payslipNumber'] ?? '-'} • ${_formatMonthLabel(_selectedMonth)}', style: const TextStyle(fontSize: 11.5, color: CeladonColors.textSecondary)),
                        ],
                      ),
                    ),
                    IconButton(onPressed: () => Navigator.pop(ctx), icon: const Icon(Icons.close_rounded)),
                  ],
                ),
                const SizedBox(height: 10),
                Expanded(
                  child: SingleChildScrollView(
                    child: Container(
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(color: CeladonColors.border),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Text('${empInfo['name'] ?? widget.user.name} (${empInfo['staffId'] ?? widget.user.userId})', style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14)),
                          Text('${empInfo['department'] ?? 'General'} • ${empInfo['designation'] ?? 'Staff'}', style: const TextStyle(fontSize: 11.5, color: CeladonColors.textSecondary)),
                          if ((empInfo['maskedUan'] ?? '').toString().isNotEmpty)
                            Text('UAN: ${empInfo['maskedUan']}', style: const TextStyle(fontSize: 11.5, color: CeladonColors.textSecondary)),
                          const Divider(height: 18),
                          _kvRow('Monthly Salary', _formatInr(earn['baseSalary'])),
                          _kvRow('Overtime Addition', '+ ${_formatInr(earn['overtimeAddition'])}'),
                          _kvRow('Bonuses', '+ ${_formatInr(earn['bonus'])}'),
                          const Divider(height: 14),
                          _kvRow('Unapproved Absence', '- ${_formatInr(ded['unapprovedLeaveDeduction'])}'),
                          _kvRow('Approved Unpaid Leave', '- ${_formatInr(ded['approvedLeaveDeduction'])}'),
                          _kvRow('Late Deduction', '- ${_formatInr(ded['lateDeduction'])}'),
                          _kvRow('Break Delay Deduction', '- ${_formatInr(ded['breakDeduction'])}'),
                          _kvRow('Manual Deductions', '- ${_formatInr(ded['manualDeduction'])}'),
                          if (pf['isPfApplicable'] == true || _toDouble(ded['employeePfContribution']) > 0) ...[
                            _kvRow('Employee EPF Contribution', '- ${_formatInr(ded['employeePfContribution'])}'),
                            _kvRow('Employer EPF + EPS (Info)', _formatInr(_toDouble(pf['employerEpfContribution']) + _toDouble(pf['employerEpsContribution']))),
                          ],
                          const Divider(height: 16),
                          _kvRow('Net Salary Payable', _formatInr(pay['netPayable']), bold: true),
                          _kvRow('Amount Received', _formatInr(pay['amountPaid']), bold: true),
                          _kvRow('Remaining Pending', _formatInr(pay['pendingAmount']), bold: true),
                        ],
                      ),
                    ),
                  ),
                ),
                const SizedBox(height: 12),
                ElevatedButton.icon(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: CeladonColors.primary,
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(vertical: 12),
                  ),
                  icon: const Icon(Icons.open_in_new_rounded, size: 18),
                  label: const Text('Open PDF'),
                  onPressed: () => _payrollService.openSavedPayslip(uri: savedUri, filePath: savedPath),
                ),
              ],
            ),
          ),
        ),
      );
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(backgroundColor: Colors.red, content: Text('Failed to download payslip: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _isDownloadingPdf = false);
    }
  }

  Widget _kvRow(String label, String val, {bool bold = false}) {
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
            val,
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

  @override
  Widget build(BuildContext context) {
    final p = _currentPayroll ?? {};
    final currMonth = _getCurrentMonthStr();
    final isFuture = _isFutureMonth || p['isFuture'] == true;
    final days = ((p['dailyBreakdown'] as List?) ?? [])
        .whereType<Map<String, dynamic>>()
        .where((d) => d['isFuture'] != true && d['attendanceStatus'] != 'scheduled')
        .toList();

    final body = _isLoading
        ? const Center(child: CircularProgressIndicator(color: CeladonColors.primary))
        : RefreshIndicator(
            onRefresh: () => _loadPayroll(),
            color: CeladonColors.primary,
            child: ListView(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
              children: [
                if (!widget.embedded || widget.onBack != null)
                  ReGenPageHeader(
                    title: 'My Earnings & Payroll',
                    subtitle: 'Monthly salary, finalized deductions, payments & payslips',
                    onBack: widget.onBack ?? () => Navigator.of(context).maybePop(),
                  ),

                // Hero Summary + Year & Horizontal Month Selector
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
                                  isFuture
                                      ? 'Upcoming Period'
                                      : (_selectedMonth == currMonth ? 'Current Month' : 'Historical Record'),
                                  style: const TextStyle(fontSize: 11.5, color: Colors.white70),
                                ),
                              ],
                            ),
                          ),
                          IconButton(
                            onPressed: () => _shiftYear(-1),
                            icon: const Icon(Icons.chevron_left_rounded, color: Colors.white),
                          ),
                          Text('$_selectedYear', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800)),
                          IconButton(
                            onPressed: () => _shiftYear(1),
                            icon: const Icon(Icons.chevron_right_rounded, color: Colors.white),
                          ),
                        ],
                      ),
                      const SizedBox(height: 10),
                      // Horizontal Month Selector (Jan-Dec)
                      SizedBox(
                        height: 54,
                        child: ListView.separated(
                          scrollDirection: Axis.horizontal,
                          itemCount: 12,
                          separatorBuilder: (_, _) => const SizedBox(width: 8),
                          itemBuilder: (c, i) {
                            const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
                            final mStr = '$_selectedYear-${(i + 1).toString().padLeft(2, '0')}';
                            final isSel = mStr == _selectedMonth;
                            final tag = mStr.compareTo(currMonth) > 0
                                ? 'Upcoming'
                                : (mStr == currMonth ? 'Current' : 'Past');
                            return InkWell(
                              onTap: () => _loadPayroll(month: mStr),
                              borderRadius: BorderRadius.circular(10),
                              child: Container(
                                width: 76,
                                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 6),
                                decoration: BoxDecoration(
                                  color: isSel ? Colors.white : Colors.white.withValues(alpha: 0.14),
                                  borderRadius: BorderRadius.circular(10),
                                ),
                                child: Column(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                    Text(
                                      names[i],
                                      style: TextStyle(
                                        fontWeight: FontWeight.w800,
                                        fontSize: 12,
                                        color: isSel ? CeladonColors.primary : Colors.white,
                                      ),
                                    ),
                                    Text(
                                      tag,
                                      style: TextStyle(
                                        fontSize: 9.5,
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

                if (isFuture) ...[
                  Container(
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(16),
                      border: Border.all(color: CeladonColors.border),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                              decoration: BoxDecoration(
                                color: const Color(0xFFEFF6FF),
                                borderRadius: BorderRadius.circular(8),
                              ),
                              child: const Text('UPCOMING', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: Color(0xFF1D4ED8))),
                            ),
                            const Spacer(),
                            Text(_formatMonthLabel(_selectedMonth), style: const TextStyle(fontWeight: FontWeight.w700)),
                          ],
                        ),
                        const SizedBox(height: 12),
                        _kvRow('Configured Monthly Salary', _formatInr(p['baseSalary']), bold: true),
                        _kvRow('PF Applicability', p['isPfApplicable'] == true ? 'Applicable' : 'Not Applicable'),
                        const SizedBox(height: 8),
                        const Text(
                          'Payroll for this future month has not started yet. Attendance, deductions, and payslips will appear once the period begins.',
                          style: TextStyle(fontSize: 12, color: CeladonColors.textSecondary),
                        ),
                      ],
                    ),
                  ),
                ] else ...[
                  // 2-Column Earnings & Payment Summary Grid
                  GridView.count(
                    crossAxisCount: 2,
                    shrinkWrap: true,
                    physics: const NeverScrollableScrollPhysics(),
                    mainAxisSpacing: 8,
                    crossAxisSpacing: 8,
                    childAspectRatio: 1.95,
                    children: [
                      _statTile('Monthly Salary', _formatInr(p['baseSalary'])),
                      _statTile('Earned So Far', _formatInr(p['earnedSalary'] ?? p['baseSalary'])),
                      _statTile('Total Deductions', _formatInr(p['totalDeductions']), valueColor: const Color(0xFFDC2626)),
                      _statTile('Net Payable', _formatInr(p['netPayable'] ?? p['totalAmount'])),
                      _statTile('Amount Received', _formatInr(p['amountPaid']), valueColor: CeladonColors.primary),
                      _statTile('Current Pending', _formatInr(_currentMonthPending), valueColor: const Color(0xFFB45309)),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: CeladonColors.border),
                    ),
                    child: Column(
                      children: [
                        _kvRow('Previous Months Pending', _formatInr(_previousPendingBalance)),
                        _kvRow('Total Outstanding Salary', _formatInr(_totalPendingBalance), bold: true),
                        if (p['isPfApplicable'] == true)
                          _kvRow('Employee PF Contribution', _formatInr(p['employeePfContribution'])),
                      ],
                    ),
                  ),
                  const SizedBox(height: 10),
                  ElevatedButton.icon(
                    style: ElevatedButton.styleFrom(
                      backgroundColor: CeladonColors.primary,
                      foregroundColor: Colors.white,
                      padding: const EdgeInsets.symmetric(vertical: 12),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    ),
                    icon: _isDownloadingPdf
                        ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                        : const Icon(Icons.picture_as_pdf_rounded, size: 18),
                    label: Text(_isDownloadingPdf ? 'Preparing Payslip...' : 'View & Download Payslip PDF', style: const TextStyle(fontWeight: FontWeight.w800)),
                    onPressed: _isDownloadingPdf ? null : _downloadAndViewPayslip,
                  ),
                  const SizedBox(height: 12),

                  // Section Tabs: Daily Breakdown | Payments | Pending
                  Container(
                    padding: const EdgeInsets.all(4),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: CeladonColors.border),
                    ),
                    child: Row(
                      children: [
                        _segTab('Daily (${days.length})', 'breakdown'),
                        _segTab('Payments (${_transactions.length})', 'payments'),
                        _segTab('Pending (${_pendingMonths.length})', 'pending'),
                      ],
                    ),
                  ),
                  const SizedBox(height: 10),

                  if (_activeTab == 'breakdown') ...[
                    if (_adjustments.isNotEmpty) ...[
                      Container(
                        margin: const EdgeInsets.only(bottom: 10),
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: Colors.white,
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: CeladonColors.border),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Text('Bonuses & Manual Deductions', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 13)),
                            const SizedBox(height: 6),
                            ..._adjustments.map((a) {
                              final isBonus = a['type'] == 'bonus';
                              return _kvRow(
                                '${isBonus ? "Bonus" : "Deduction"}: ${a['reason'] ?? '-'}',
                                '${isBonus ? "+" : "-"}${_formatInr(a['amount'])}',
                              );
                            }),
                          ],
                        ),
                      ),
                    ],
                    if (days.isEmpty)
                      const Padding(
                        padding: EdgeInsets.all(24),
                        child: Center(child: Text('No finalized daily records yet for this period.')),
                      )
                    else
                      ...days.map(_buildDailyRowCard),
                  ] else if (_activeTab == 'payments') ...[
                    if (_transactions.isEmpty)
                      const Padding(
                        padding: EdgeInsets.all(24),
                        child: Center(child: Text('No salary payments received for this month yet.')),
                      )
                    else
                      ..._transactions.map((tx) {
                        return Container(
                          margin: const EdgeInsets.only(bottom: 8),
                          padding: const EdgeInsets.all(12),
                          decoration: BoxDecoration(
                            color: Colors.white,
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(color: CeladonColors.border),
                          ),
                          child: Row(
                            children: [
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(_formatInr(tx['amount']), style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800, color: CeladonColors.primary)),
                                    Text('${tx['paidAt'].toString().split('T').first} • ${tx['paymentMethod']} • Ref: ${tx['referenceId']}', style: const TextStyle(fontSize: 11.5, color: CeladonColors.textSecondary)),
                                  ],
                                ),
                              ),
                              IconButton(
                                icon: const Icon(Icons.picture_as_pdf_rounded, color: CeladonColors.primary),
                                onPressed: _downloadAndViewPayslip,
                              ),
                            ],
                          ),
                        );
                      }),
                  ] else ...[
                    if (_pendingMonths.isEmpty && _currentMonthPending <= 0.01)
                      const Padding(
                        padding: EdgeInsets.all(24),
                        child: Center(child: Text('No pending salary balances.')),
                      )
                    else ...[
                      if (_currentMonthPending > 0.01)
                        _pendingCard(
                          month: _selectedMonth,
                          payable: _toDouble(p['netPayable'] ?? p['totalAmount']),
                          paid: _toDouble(p['amountPaid']),
                          pending: _currentMonthPending,
                          tag: 'Current Month',
                        ),
                      ..._pendingMonths.map((pm) => _pendingCard(
                            month: pm['month'].toString(),
                            payable: _toDouble(pm['netPayable'] ?? pm['totalAmount']),
                            paid: _toDouble(pm['amountPaid']),
                            pending: _toDouble(pm['pendingAmount']),
                            tag: 'Previous Month',
                          )),
                    ],
                  ],
                ],
              ],
            ),
          );

    return Scaffold(
      backgroundColor: CeladonColors.background,
      body: SafeArea(child: body),
    );
  }

  Widget _buildDailyRowCard(Map<String, dynamic> d) {
    final st = (d['attendanceStatus'] ?? '').toString();
    final ded = _toDouble(d['shortfallDeduction']) +
        _toDouble(d['lateDeduction']) +
        _toDouble(d['breakDeduction']) +
        _toDouble(d['leaveDeduction']);
    final add = _toDouble(d['overtimeAddition']);
    final netDelta = add - ded;
    final amountStr = netDelta > 0
        ? '+${_formatInr(netDelta)}'
        : (netDelta < 0 ? '-${_formatInr(netDelta.abs())}' : '₹0');
    final amountColor = netDelta > 0
        ? CeladonColors.primary
        : (netDelta < 0 ? const Color(0xFFDC2626) : CeladonColors.textSecondary);
    final details = (d['explanation'] ?? d['notes'] ?? (ded == 0 && add == 0 ? 'No deduction' : '')).toString();

    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: CeladonColors.border),
      ),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  '${d['date']} • ${st.toUpperCase()}',
                  style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800),
                ),
                const SizedBox(height: 2),
                Text(
                  details.isEmpty ? 'No deduction' : details,
                  style: const TextStyle(fontSize: 11.5, color: CeladonColors.textSecondary),
                ),
              ],
            ),
          ),
          const SizedBox(width: 8),
          Text(amountStr, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w800, color: amountColor)),
        ],
      ),
    );
  }

  Widget _pendingCard({
    required String month,
    required double payable,
    required double paid,
    required double pending,
    required String tag,
  }) {
    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: CeladonColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(_formatMonthLabel(month), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5)),
              Text(tag, style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: Color(0xFFB45309))),
            ],
          ),
          const SizedBox(height: 6),
          _kvRow('Salary Payable', _formatInr(payable)),
          _kvRow('Amount Paid', _formatInr(paid)),
          _kvRow('Remaining Pending', _formatInr(pending), bold: true),
        ],
      ),
    );
  }

  Widget _statTile(String label, String value, {Color? valueColor}) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: CeladonColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.center,
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11, color: CeladonColors.textMuted, fontWeight: FontWeight.w600)),
          const SizedBox(height: 2),
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerLeft,
            child: Text(value, style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800, color: valueColor ?? CeladonColors.textPrimary)),
          ),
        ],
      ),
    );
  }

  Widget _segTab(String label, String val) {
    final active = _activeTab == val;
    return Expanded(
      child: InkWell(
        onTap: () => setState(() => _activeTab = val),
        borderRadius: BorderRadius.circular(9),
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 8),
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
}
