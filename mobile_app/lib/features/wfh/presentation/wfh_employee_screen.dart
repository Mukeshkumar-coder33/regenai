import 'package:flutter/material.dart';
import '../../../core/theme/celadon_colors.dart';
import '../../../core/widgets/regen_page_header.dart';
import '../data/wfh_models.dart';
import '../data/wfh_service.dart';

class WfhEmployeeScreen extends StatefulWidget {
  final VoidCallback? onBack;

  const WfhEmployeeScreen({super.key, this.onBack});

  @override
  State<WfhEmployeeScreen> createState() => _WfhEmployeeScreenState();
}

class _WfhEmployeeScreenState extends State<WfhEmployeeScreen> {
  final WfhService _wfhService = WfhService();
  final TextEditingController _reasonController = TextEditingController();

  bool _isLoading = true;
  bool _isSubmitting = false;
  String? _errorMessage;
  WfhEmployeeOverview? _overview;

  DateTime? _startDate;
  DateTime? _endDate;

  @override
  void initState() {
    super.initState();
    _loadData();
  }

  @override
  void dispose() {
    _reasonController.dispose();
    super.dispose();
  }

  DateTime? _parseYmd(String ymd) {
    final parts = ymd.split('-');
    if (parts.length != 3) return null;
    final y = int.tryParse(parts[0]);
    final m = int.tryParse(parts[1]);
    final d = int.tryParse(parts[2]);
    if (y == null || m == null || d == null) return null;
    return DateTime(y, m, d);
  }

  String _formatYmd(DateTime dt) {
    final y = dt.year.toString().padLeft(4, '0');
    final m = dt.month.toString().padLeft(2, '0');
    final d = dt.day.toString().padLeft(2, '0');
    return '$y-$m-$d';
  }

  String _formatDisplay(String ymd) {
    final dt = _parseYmd(ymd);
    if (dt == null) return ymd;
    const months = [
      'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
      'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
    ];
    return '${dt.day.toString().padLeft(2, '0')} ${months[dt.month - 1]} ${dt.year}';
  }

  DateTime get _minAllowedStartDate {
    final parsed = _overview != null ? _parseYmd(_overview!.minStartDate) : null;
    if (parsed != null) return parsed;
    final now = DateTime.now();
    return DateTime(now.year, now.month, now.day).add(const Duration(days: 7));
  }

  DateTime get _serverTodayDate {
    final parsed = _overview != null ? _parseYmd(_overview!.serverToday) : null;
    if (parsed != null) return parsed;
    final now = DateTime.now();
    return DateTime(now.year, now.month, now.day);
  }

  Future<void> _loadData() async {
    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });
    try {
      final data = await _wfhService.getMyRequests();
      if (!mounted) return;
      setState(() {
        _overview = data;
        _isLoading = false;
        if (_startDate == null || _startDate!.isBefore(_minAllowedStartDate)) {
          _startDate = _minAllowedStartDate;
        }
        if (_endDate == null || _endDate!.isBefore(_startDate!)) {
          _endDate = _startDate;
        }
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _isLoading = false;
        _errorMessage = e.toString().replaceFirst('Exception: ', '');
      });
    }
  }

  Future<void> _pickStartDate() async {
    final minDate = _minAllowedStartDate;
    final initial = (_startDate != null && !_startDate!.isBefore(minDate))
        ? _startDate!
        : minDate;
    final picked = await showDatePicker(
      context: context,
      initialDate: initial,
      firstDate: minDate,
      lastDate: minDate.add(const Duration(days: 365)),
    );
    if (picked != null && mounted) {
      setState(() {
        _startDate = picked;
        if (_endDate == null || _endDate!.isBefore(picked)) {
          _endDate = picked;
        }
      });
    }
  }

  Future<void> _pickEndDate() async {
    final minEnd = _startDate ?? _minAllowedStartDate;
    final initial = (_endDate != null && !_endDate!.isBefore(minEnd))
        ? _endDate!
        : minEnd;
    final picked = await showDatePicker(
      context: context,
      initialDate: initial,
      firstDate: minEnd,
      lastDate: minEnd.add(const Duration(days: 365)),
    );
    if (picked != null && mounted) {
      setState(() {
        _endDate = picked;
      });
    }
  }

  Future<void> _submitRequest() async {
    if (_overview?.enabled == false) {
      _showSnack('Work From Home requests are currently disabled by your company.', isError: true);
      return;
    }
    if (_startDate == null || _endDate == null) {
      _showSnack('Please select both From Date and End Date.', isError: true);
      return;
    }
    if (_startDate!.isBefore(_minAllowedStartDate)) {
      _showSnack(
        'WFH requests must be submitted at least ${_overview?.advanceDaysRequired ?? 7} calendar days in advance.',
        isError: true,
      );
      return;
    }
    if (_endDate!.isBefore(_startDate!)) {
      _showSnack('End date must be on or after start date.', isError: true);
      return;
    }
    final reason = _reasonController.text.trim();
    if (reason.isEmpty) {
      _showSnack('Please enter a reason for Work From Home.', isError: true);
      return;
    }

    setState(() => _isSubmitting = true);
    try {
      await _wfhService.submitRequest(
        startDate: _formatYmd(_startDate!),
        endDate: _formatYmd(_endDate!),
        reason: reason,
      );
      if (!mounted) return;
      _reasonController.clear();
      setState(() => _isSubmitting = false);
      _showSnack('Work From Home request submitted successfully.');
      await _loadData();
    } catch (e) {
      if (!mounted) return;
      setState(() => _isSubmitting = false);
      _showSnack(e.toString().replaceFirst('Exception: ', ''), isError: true);
    }
  }

  bool _canRequestExtension(WfhRequestModel req) {
    if (req.status != 'approved' || req.hasPendingExtension) return false;
    final end = _parseYmd(req.endDate);
    if (end == null) return false;
    final daysUntilEnd = end.difference(_serverTodayDate).inDays;
    return daysUntilEnd >= (_overview?.advanceDaysRequired ?? 7);
  }

  Future<void> _openExtensionDialog(WfhRequestModel req) async {
    final currentEnd = _parseYmd(req.endDate);
    if (currentEnd == null) return;
    DateTime selectedEnd = currentEnd.add(const Duration(days: 1));
    final extReasonController = TextEditingController();
    bool submitting = false;

    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => Padding(
          padding: EdgeInsets.fromLTRB(
            20,
            20,
            20,
            MediaQuery.of(ctx).viewInsets.bottom + 24,
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Text(
                'Request WFH Extension',
                style: TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.w800,
                  color: CeladonColors.textPrimary,
                ),
              ),
              const SizedBox(height: 6),
              Text(
                'Current approved end date: ${_formatDisplay(req.endDate)}',
                style: const TextStyle(
                  fontSize: 13,
                  color: CeladonColors.textSecondary,
                ),
              ),
              const SizedBox(height: 16),
              InkWell(
                onTap: () async {
                  final minNewEnd = currentEnd.add(const Duration(days: 1));
                  final picked = await showDatePicker(
                    context: ctx,
                    initialDate: selectedEnd,
                    firstDate: minNewEnd,
                    lastDate: minNewEnd.add(const Duration(days: 365)),
                  );
                  if (picked != null) {
                    setModalState(() => selectedEnd = picked);
                  }
                },
                borderRadius: BorderRadius.circular(14),
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
                  decoration: BoxDecoration(
                    color: CeladonColors.background,
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: CeladonColors.borderLight),
                  ),
                  child: Row(
                    children: [
                      const Icon(Icons.calendar_today_rounded,
                          size: 18, color: CeladonColors.primary),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Text(
                          'Extended End Date: ${_formatDisplay(_formatYmd(selectedEnd))}',
                          style: const TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w600,
                            color: CeladonColors.textPrimary,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: extReasonController,
                maxLines: 3,
                decoration: InputDecoration(
                  hintText: 'Reason for extension...',
                  filled: true,
                  fillColor: CeladonColors.background,
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(14),
                    borderSide: const BorderSide(color: CeladonColors.borderLight),
                  ),
                ),
              ),
              const SizedBox(height: 16),
              ElevatedButton(
                onPressed: submitting
                    ? null
                    : () async {
                        final reason = extReasonController.text.trim();
                        if (reason.isEmpty) {
                          _showSnack('Please provide a reason for extension.', isError: true);
                          return;
                        }
                        setModalState(() => submitting = true);
                        try {
                          await _wfhService.submitExtension(
                            requestId: req.requestId,
                            requestedEndDate: _formatYmd(selectedEnd),
                            reason: reason,
                          );
                          if (ctx.mounted) Navigator.of(ctx).pop();
                          _showSnack('Extension request submitted.');
                          await _loadData();
                        } catch (e) {
                          setModalState(() => submitting = false);
                          _showSnack(
                            e.toString().replaceFirst('Exception: ', ''),
                            isError: true,
                          );
                        }
                      },
                style: ElevatedButton.styleFrom(
                  backgroundColor: CeladonColors.primary,
                  foregroundColor: Colors.white,
                  padding: const EdgeInsets.symmetric(vertical: 14),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(14),
                  ),
                ),
                child: submitting
                    ? const SizedBox(
                        width: 20,
                        height: 20,
                        child: CircularProgressIndicator(
                          strokeWidth: 2,
                          color: Colors.white,
                        ),
                      )
                    : const Text(
                        'Submit Extension Request',
                        style: TextStyle(fontWeight: FontWeight.w700),
                      ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  void _showSnack(String msg, {bool isError = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        backgroundColor: isError ? CeladonColors.error : CeladonColors.primary,
        content: Text(msg, style: const TextStyle(fontWeight: FontWeight.w600)),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: CeladonColors.background,
      body: SafeArea(
        child: _isLoading
            ? const Center(
                child: CircularProgressIndicator(color: CeladonColors.primary),
              )
            : RefreshIndicator(
                onRefresh: _loadData,
                color: CeladonColors.primary,
                child: SingleChildScrollView(
                  physics: const AlwaysScrollableScrollPhysics(),
                  padding: const EdgeInsets.fromLTRB(18, 14, 18, 28),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      ReGenPageHeader(
                        title: 'Work From Home',
                        subtitle:
                            'Request remote work and track approval status.',
                        onBack: () {
                          if (widget.onBack != null) {
                            widget.onBack!();
                          } else {
                            Navigator.of(context).pop();
                          }
                        },
                      ),
                      const SizedBox(height: 16),

                      if (_errorMessage != null) ...[
                        _buildAlertBanner(
                          icon: Icons.error_outline_rounded,
                          color: CeladonColors.error,
                          bg: const Color(0xFFFEF2F2),
                          text: _errorMessage!,
                        ),
                        const SizedBox(height: 14),
                      ],

                      if (_overview?.activeWfh != null) ...[
                        _buildActiveWfhBanner(_overview!.activeWfh!),
                        const SizedBox(height: 16),
                      ],

                      if (_overview?.enabled == false) ...[
                        _buildAlertBanner(
                          icon: Icons.block_rounded,
                          color: const Color(0xFFD97706),
                          bg: const Color(0xFFFFFBEB),
                          text:
                              'Work From Home requests are currently disabled by your company administrator.',
                        ),
                        const SizedBox(height: 16),
                      ],

                      _buildRequestFormCard(),
                      const SizedBox(height: 20),
                      _buildHistorySection(),
                    ],
                  ),
                ),
              ),
      ),
    );
  }

  Widget _buildAlertBanner({
    required IconData icon,
    required Color color,
    required Color bg,
    required String text,
  }) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: color.withValues(alpha: 0.35)),
      ),
      child: Row(
        children: [
          Icon(icon, color: color, size: 20),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              text,
              style: TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w600,
                color: color,
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildActiveWfhBanner(WfhRequestModel active) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: [Color(0xFFECFDF5), Color(0xFFD1FAE5)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: CeladonColors.primary.withValues(alpha: 0.35)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: CeladonColors.primary,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: const Icon(Icons.home_work_rounded,
                    color: Colors.white, size: 20),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'WORKING FROM HOME',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w800,
                        letterSpacing: 0.8,
                        color: CeladonColors.primary,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      '${_formatDisplay(active.startDate)} – ${_formatDisplay(active.endDate)}',
                      style: const TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w700,
                        color: CeladonColors.textPrimary,
                      ),
                    ),
                  ],
                ),
              ),
              Container(
                padding:
                    const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(20),
                ),
                child: Text(
                  '${active.remainingDays}d left',
                  style: const TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w700,
                    color: CeladonColors.primary,
                  ),
                ),
              ),
            ],
          ),
          if (_canRequestExtension(active)) ...[
            const SizedBox(height: 12),
            SizedBox(
              width: double.infinity,
              child: OutlinedButton.icon(
                onPressed: () => _openExtensionDialog(active),
                icon: const Icon(Icons.update_rounded, size: 18),
                label: const Text('Request Extension'),
                style: OutlinedButton.styleFrom(
                  foregroundColor: CeladonColors.primary,
                  side: const BorderSide(color: CeladonColors.primary),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(12),
                  ),
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildRequestFormCard() {
    final enabled = _overview?.enabled != false;
    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: CeladonColors.borderLight),
        boxShadow: const [
          BoxShadow(
            color: Color(0x062D6A4F),
            blurRadius: 10,
            offset: Offset(0, 3),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const Text(
            'New WFH Request',
            style: TextStyle(
              fontSize: 16,
              fontWeight: FontWeight.w800,
              color: CeladonColors.textPrimary,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            'Advance policy: Submit at least ${_overview?.advanceDaysRequired ?? 7} calendar days before start date (earliest: ${_formatDisplay(_formatYmd(_minAllowedStartDate))}).',
            style: const TextStyle(
              fontSize: 12,
              color: CeladonColors.textSecondary,
            ),
          ),
          const SizedBox(height: 14),
          Row(
            children: [
              Expanded(
                child: _buildDateTile(
                  label: 'From Date',
                  value: _startDate != null
                      ? _formatDisplay(_formatYmd(_startDate!))
                      : 'Select',
                  onTap: enabled ? _pickStartDate : null,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: _buildDateTile(
                  label: 'End Date',
                  value: _endDate != null
                      ? _formatDisplay(_formatYmd(_endDate!))
                      : 'Select',
                  onTap: enabled ? _pickEndDate : null,
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          TextField(
            controller: _reasonController,
            enabled: enabled,
            maxLines: 3,
            decoration: InputDecoration(
              labelText: 'Reason for Work From Home *',
              hintText: 'Explain why you are requesting Work From Home...',
              filled: true,
              fillColor: CeladonColors.background,
              border: OutlineInputBorder(
                borderRadius: BorderRadius.circular(14),
                borderSide: const BorderSide(color: CeladonColors.borderLight),
              ),
              enabledBorder: OutlineInputBorder(
                borderRadius: BorderRadius.circular(14),
                borderSide: const BorderSide(color: CeladonColors.borderLight),
              ),
            ),
          ),
          const SizedBox(height: 16),
          ElevatedButton(
            onPressed: (!enabled || _isSubmitting) ? null : _submitRequest,
            style: ElevatedButton.styleFrom(
              backgroundColor: CeladonColors.primary,
              foregroundColor: Colors.white,
              padding: const EdgeInsets.symmetric(vertical: 14),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(14),
              ),
            ),
            child: _isSubmitting
                ? const SizedBox(
                    width: 20,
                    height: 20,
                    child: CircularProgressIndicator(
                      strokeWidth: 2,
                      color: Colors.white,
                    ),
                  )
                : const Text(
                    'Submit Request',
                    style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
                  ),
          ),
        ],
      ),
    );
  }

  Widget _buildDateTile({
    required String label,
    required String value,
    VoidCallback? onTap,
  }) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(14),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
        decoration: BoxDecoration(
          color: CeladonColors.background,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: CeladonColors.borderLight),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              label,
              style: const TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.w600,
                color: CeladonColors.textSecondary,
              ),
            ),
            const SizedBox(height: 4),
            Row(
              children: [
                const Icon(Icons.calendar_month_rounded,
                    size: 16, color: CeladonColors.primary),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    value,
                    style: const TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w700,
                      color: CeladonColors.textPrimary,
                    ),
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildHistorySection() {
    final list = _overview?.requests ?? [];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Padding(
          padding: EdgeInsets.only(left: 4, bottom: 10),
          child: Text(
            'Request History',
            style: TextStyle(
              fontSize: 15,
              fontWeight: FontWeight.w800,
              color: CeladonColors.textPrimary,
            ),
          ),
        ),
        if (list.isEmpty)
          Container(
            padding: const EdgeInsets.all(24),
            alignment: Alignment.center,
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(20),
              border: Border.all(color: CeladonColors.borderLight),
            ),
            child: const Text(
              'No Work From Home requests yet.',
              style: TextStyle(color: CeladonColors.textSecondary),
            ),
          )
        else
          ...list.map(_buildHistoryCard),
      ],
    );
  }

  Widget _buildHistoryCard(WfhRequestModel req) {
    final badge = _statusStyle(req.displayStatus);
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: CeladonColors.borderLight),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  '${_formatDisplay(req.startDate)} – ${_formatDisplay(req.endDate)}',
                  style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w700,
                    color: CeladonColors.textPrimary,
                  ),
                ),
              ),
              Container(
                padding:
                    const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(
                  color: badge.bg,
                  borderRadius: BorderRadius.circular(20),
                ),
                child: Text(
                  badge.label,
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w700,
                    color: badge.fg,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Text(
            req.reason,
            style: const TextStyle(
              fontSize: 13,
              color: CeladonColors.textSecondary,
            ),
          ),
          if (req.rejectionReason != null &&
              req.rejectionReason!.trim().isNotEmpty) ...[
            const SizedBox(height: 8),
            Text(
              'Rejection note: ${req.rejectionReason}',
              style: const TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w600,
                color: CeladonColors.error,
              ),
            ),
          ],
          if (_canRequestExtension(req)) ...[
            const SizedBox(height: 10),
            Align(
              alignment: Alignment.centerRight,
              child: TextButton.icon(
                onPressed: () => _openExtensionDialog(req),
                icon: const Icon(Icons.update_rounded, size: 17),
                label: const Text('Request Extension'),
              ),
            ),
          ],
        ],
      ),
    );
  }

  ({String label, Color fg, Color bg}) _statusStyle(String displayStatus) {
    switch (displayStatus) {
      case 'active':
        return (
          label: 'ACTIVE',
          fg: const Color(0xFF047857),
          bg: const Color(0xFFD1FAE5),
        );
      case 'approved':
        return (
          label: 'APPROVED',
          fg: CeladonColors.primary,
          bg: const Color(0xFFECFDF5),
        );
      case 'extension_pending':
        return (
          label: 'EXTENSION PENDING',
          fg: const Color(0xFFB45309),
          bg: const Color(0xFFFEF3C7),
        );
      case 'rejected':
        return (
          label: 'REJECTED',
          fg: CeladonColors.error,
          bg: const Color(0xFFFEE2E2),
        );
      case 'expired':
        return (
          label: 'EXPIRED',
          fg: const Color(0xFF4B5563),
          bg: const Color(0xFFF3F4F6),
        );
      default:
        return (
          label: 'PENDING',
          fg: const Color(0xFFD97706),
          bg: const Color(0xFFFFFBEB),
        );
    }
  }
}
