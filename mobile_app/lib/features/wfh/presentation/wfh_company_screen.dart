import 'package:flutter/material.dart';
import '../../../core/theme/celadon_colors.dart';
import '../../../core/widgets/regen_page_header.dart';
import '../data/wfh_models.dart';
import '../data/wfh_service.dart';

class WfhCompanyScreen extends StatefulWidget {
  final VoidCallback? onBack;
  final String? initialRequestId;

  const WfhCompanyScreen({
    super.key,
    this.onBack,
    this.initialRequestId,
  });

  @override
  State<WfhCompanyScreen> createState() => _WfhCompanyScreenState();
}

class _WfhCompanyScreenState extends State<WfhCompanyScreen> {
  final WfhService _wfhService = WfhService();
  final TextEditingController _searchController = TextEditingController();

  bool _isLoading = true;
  bool _isToggling = false;
  String? _errorMessage;
  WfhCompanyOverview? _overview;
  String _selectedFilter = 'all';
  String _searchQuery = '';
  bool _handledInitialRequest = false;

  @override
  void initState() {
    super.initState();
    _loadData();
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  String _formatDisplay(String ymd) {
    final parts = ymd.split('-');
    if (parts.length != 3) return ymd;
    final y = int.tryParse(parts[0]);
    final m = int.tryParse(parts[1]);
    final d = int.tryParse(parts[2]);
    if (y == null || m == null || d == null || m < 1 || m > 12) return ymd;
    const months = [
      'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
      'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
    ];
    return '${d.toString().padLeft(2, '0')} ${months[m - 1]} $y';
  }

  Future<void> _loadData() async {
    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });
    try {
      final data = await _wfhService.getCompanyRequests();
      if (!mounted) return;
      setState(() {
        _overview = data;
        _isLoading = false;
      });

      if (!_handledInitialRequest &&
          widget.initialRequestId != null &&
          widget.initialRequestId!.isNotEmpty) {
        _handledInitialRequest = true;
        final match = data.requests.where(
          (r) => r.requestId == widget.initialRequestId,
        );
        if (match.isNotEmpty) {
          WidgetsBinding.instance.addPostFrameCallback((_) {
            if (mounted) _openRequestDetail(match.first);
          });
        }
      }
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _isLoading = false;
        _errorMessage = e.toString().replaceFirst('Exception: ', '');
      });
    }
  }

  Future<void> _toggleWfhEnabled(bool next) async {
    setState(() => _isToggling = true);
    try {
      await _wfhService.updateSettings(enabled: next);
      if (!mounted) return;
      _showSnack(next ? 'WFH feature enabled' : 'WFH feature disabled');
      await _loadData();
    } catch (e) {
      if (!mounted) return;
      _showSnack(e.toString().replaceFirst('Exception: ', ''), isError: true);
    } finally {
      if (mounted) setState(() => _isToggling = false);
    }
  }

  List<WfhRequestModel> get _activeEmployees {
    final list = _overview?.requests ?? [];
    return list
        .where(
          (r) =>
              r.status == 'approved' &&
              (r.displayStatus == 'active' || r.displayStatus == 'extension_pending'),
        )
        .toList();
  }

  List<WfhRequestModel> get _filteredRequests {
    final list = _overview?.requests ?? [];
    final q = _searchQuery.trim().toLowerCase();
    return list.where((r) {
      if (_selectedFilter == 'pending' && r.status != 'pending') return false;
      if (_selectedFilter == 'active' &&
          !(r.status == 'approved' && r.displayStatus == 'active')) {
        return false;
      }
      if (_selectedFilter == 'upcoming' &&
          !(r.status == 'approved' &&
              r.startDate.compareTo(_overview?.serverToday ?? '') > 0)) {
        return false;
      }
      if (_selectedFilter == 'extensions' && !r.hasPendingExtension) {
        return false;
      }
      if (_selectedFilter == 'rejected' && r.status != 'rejected') {
        return false;
      }
      if (_selectedFilter == 'completed' && r.displayStatus != 'expired') {
        return false;
      }

      if (q.isNotEmpty) {
        final haystack =
            '${r.employeeName} ${r.staffId} ${r.department} ${r.designation} ${r.reason}'
                .toLowerCase();
        if (!haystack.contains(q)) return false;
      }
      return true;
    }).toList();
  }

  Future<String?> _promptRejectionReason(String title) async {
    final controller = TextEditingController();
    return showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(title, style: const TextStyle(fontWeight: FontWeight.w800)),
        content: TextField(
          controller: controller,
          maxLines: 3,
          decoration: const InputDecoration(
            hintText: 'Optional rejection reason...',
            border: OutlineInputBorder(),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(null),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: CeladonColors.error,
              foregroundColor: Colors.white,
            ),
            onPressed: () => Navigator.of(ctx).pop(controller.text.trim()),
            child: const Text('Reject'),
          ),
        ],
      ),
    );
  }

  Future<void> _openRequestDetail(WfhRequestModel req) async {
    bool busy = false;
    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) {
          final pendingExt = req.pendingExtension;
          final badge = _statusStyle(req.displayStatus);
          return Padding(
            padding: const EdgeInsets.fromLTRB(20, 20, 20, 28),
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              req.employeeName,
                              style: const TextStyle(
                                fontSize: 18,
                                fontWeight: FontWeight.w800,
                                color: CeladonColors.textPrimary,
                              ),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              [
                                if (req.staffId.isNotEmpty) req.staffId,
                                if (req.department.isNotEmpty) req.department,
                                if (req.designation.isNotEmpty) req.designation,
                              ].join(' • '),
                              style: const TextStyle(
                                fontSize: 12,
                                color: CeladonColors.textSecondary,
                              ),
                            ),
                          ],
                        ),
                      ),
                      Container(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 10, vertical: 4),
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
                  const SizedBox(height: 16),
                  _detailRow('Period',
                      '${_formatDisplay(req.startDate)} – ${_formatDisplay(req.endDate)}'),
                  _detailRow('Remaining Days', '${req.remainingDays} day(s)'),
                  _detailRow('Reason', req.reason),
                  if (req.rejectionReason != null &&
                      req.rejectionReason!.trim().isNotEmpty)
                    _detailRow('Rejection Reason', req.rejectionReason!),
                  if (pendingExt != null) ...[
                    const SizedBox(height: 12),
                    Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: const Color(0xFFFFFBEB),
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(
                            color: const Color(0xFFF59E0B).withValues(alpha: 0.4)),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text(
                            'PENDING EXTENSION REQUEST',
                            style: TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w800,
                              color: Color(0xFFB45309),
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            'Requested End Date: ${_formatDisplay(pendingExt.requestedEndDate)}',
                            style: const TextStyle(
                              fontSize: 13,
                              fontWeight: FontWeight.w700,
                              color: CeladonColors.textPrimary,
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            pendingExt.reason,
                            style: const TextStyle(
                              fontSize: 12,
                              color: CeladonColors.textSecondary,
                            ),
                          ),
                          const SizedBox(height: 10),
                          Row(
                            children: [
                              Expanded(
                                child: OutlinedButton(
                                  onPressed: busy
                                      ? null
                                      : () async {
                                          final reason =
                                              await _promptRejectionReason(
                                                  'Reject Extension');
                                          if (reason == null) return;
                                          setModalState(() => busy = true);
                                          try {
                                            await _wfhService.rejectExtension(
                                              req.requestId,
                                              rejectionReason: reason,
                                            );
                                            if (ctx.mounted) {
                                              Navigator.of(ctx).pop();
                                            }
                                            _showSnack('Extension rejected.');
                                            await _loadData();
                                          } catch (e) {
                                            setModalState(() => busy = false);
                                            _showSnack(
                                              e
                                                  .toString()
                                                  .replaceFirst('Exception: ', ''),
                                              isError: true,
                                            );
                                          }
                                        },
                                  style: OutlinedButton.styleFrom(
                                    foregroundColor: CeladonColors.error,
                                    side: const BorderSide(
                                        color: CeladonColors.error),
                                  ),
                                  child: const Text('Reject Ext'),
                                ),
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: ElevatedButton(
                                  onPressed: busy
                                      ? null
                                      : () async {
                                          setModalState(() => busy = true);
                                          try {
                                            await _wfhService.approveExtension(
                                                req.requestId);
                                            if (ctx.mounted) {
                                              Navigator.of(ctx).pop();
                                            }
                                            _showSnack('Extension approved.');
                                            await _loadData();
                                          } catch (e) {
                                            setModalState(() => busy = false);
                                            _showSnack(
                                              e
                                                  .toString()
                                                  .replaceFirst('Exception: ', ''),
                                              isError: true,
                                            );
                                          }
                                        },
                                  style: ElevatedButton.styleFrom(
                                    backgroundColor: CeladonColors.primary,
                                    foregroundColor: Colors.white,
                                  ),
                                  child: const Text('Approve Ext'),
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ],
                  if (req.status == 'pending') ...[
                    const SizedBox(height: 18),
                    Row(
                      children: [
                        Expanded(
                          child: OutlinedButton(
                            onPressed: busy
                                ? null
                                : () async {
                                    final reason =
                                        await _promptRejectionReason(
                                            'Reject WFH Request');
                                    if (reason == null) return;
                                    setModalState(() => busy = true);
                                    try {
                                      await _wfhService.rejectRequest(
                                        req.requestId,
                                        rejectionReason: reason,
                                      );
                                      if (ctx.mounted) Navigator.of(ctx).pop();
                                      _showSnack('WFH request rejected.');
                                      await _loadData();
                                    } catch (e) {
                                      setModalState(() => busy = false);
                                      _showSnack(
                                        e
                                            .toString()
                                            .replaceFirst('Exception: ', ''),
                                        isError: true,
                                      );
                                    }
                                  },
                            style: OutlinedButton.styleFrom(
                              foregroundColor: CeladonColors.error,
                              side:
                                  const BorderSide(color: CeladonColors.error),
                              padding: const EdgeInsets.symmetric(vertical: 14),
                            ),
                            child: const Text('Reject'),
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: ElevatedButton(
                            onPressed: busy
                                ? null
                                : () async {
                                    setModalState(() => busy = true);
                                    try {
                                      await _wfhService
                                          .approveRequest(req.requestId);
                                      if (ctx.mounted) Navigator.of(ctx).pop();
                                      _showSnack('WFH request approved.');
                                      await _loadData();
                                    } catch (e) {
                                      setModalState(() => busy = false);
                                      _showSnack(
                                        e
                                            .toString()
                                            .replaceFirst('Exception: ', ''),
                                        isError: true,
                                      );
                                    }
                                  },
                            style: ElevatedButton.styleFrom(
                              backgroundColor: CeladonColors.primary,
                              foregroundColor: Colors.white,
                              padding: const EdgeInsets.symmetric(vertical: 14),
                            ),
                            child: const Text('Approve'),
                          ),
                        ),
                      ],
                    ),
                  ],
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  Widget _detailRow(String label, String value) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            label,
            style: const TextStyle(
              fontSize: 11,
              fontWeight: FontWeight.w700,
              color: CeladonColors.textSecondary,
            ),
          ),
          const SizedBox(height: 2),
          Text(
            value,
            style: const TextStyle(
              fontSize: 14,
              fontWeight: FontWeight.w600,
              color: CeladonColors.textPrimary,
            ),
          ),
        ],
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
    final summary = _overview?.summary ?? const WfhSummaryModel();
    final filtered = _filteredRequests;
    final activeList = _activeEmployees;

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
                            'Manage remote work policy, approvals & active staff.',
                        onBack: () {
                          if (widget.onBack != null) {
                            widget.onBack!();
                          } else {
                            Navigator.of(context).pop();
                          }
                        },
                      ),
                      const SizedBox(height: 14),

                      if (_errorMessage != null) ...[
                        Container(
                          padding: const EdgeInsets.all(12),
                          decoration: BoxDecoration(
                            color: const Color(0xFFFEF2F2),
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(
                              color: CeladonColors.error.withValues(alpha: 0.3),
                            ),
                          ),
                          child: Text(
                            _errorMessage!,
                            style: const TextStyle(
                              color: CeladonColors.error,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ),
                        const SizedBox(height: 14),
                      ],

                      // Feature toggle card
                      Container(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 16, vertical: 12),
                        decoration: BoxDecoration(
                          color: Colors.white,
                          borderRadius: BorderRadius.circular(18),
                          border: Border.all(color: CeladonColors.borderLight),
                        ),
                        child: Row(
                          children: [
                            const Icon(Icons.home_work_rounded,
                                color: CeladonColors.primary),
                            const SizedBox(width: 12),
                            const Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    'Enable WFH Requests',
                                    style: TextStyle(
                                      fontSize: 15,
                                      fontWeight: FontWeight.w700,
                                      color: CeladonColors.textPrimary,
                                    ),
                                  ),
                                  Text(
                                    'Allow employees to submit 7-day advance WFH requests',
                                    style: TextStyle(
                                      fontSize: 12,
                                      color: CeladonColors.textSecondary,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            Switch(
                              value: _overview?.enabled != false,
                              activeThumbColor: CeladonColors.primary,
                              onChanged:
                                  _isToggling ? null : _toggleWfhEnabled,
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 14),

                      // 5 Status Summary Cards
                      SizedBox(
                        height: 92,
                        child: ListView(
                          scrollDirection: Axis.horizontal,
                          children: [
                            _summaryCard('Pending', summary.pending,
                                const Color(0xFFD97706), 'pending'),
                            _summaryCard('Active WFH', summary.active,
                                CeladonColors.primary, 'active'),
                            _summaryCard('Upcoming', summary.upcoming,
                                const Color(0xFF2563EB), 'upcoming'),
                            _summaryCard('Extensions', summary.extensions,
                                const Color(0xFF7C3AED), 'extensions'),
                            _summaryCard('Rejected', summary.rejected,
                                CeladonColors.error, 'rejected'),
                          ],
                        ),
                      ),
                      const SizedBox(height: 18),

                      // Currently Working From Home section
                      if (activeList.isNotEmpty) ...[
                        const Text(
                          'Currently Working From Home',
                          style: TextStyle(
                            fontSize: 15,
                            fontWeight: FontWeight.w800,
                            color: CeladonColors.textPrimary,
                          ),
                        ),
                        const SizedBox(height: 10),
                        ...activeList.map(_buildActiveEmployeeCard),
                        const SizedBox(height: 18),
                      ],

                      // Search + Filters
                      TextField(
                        controller: _searchController,
                        onChanged: (v) => setState(() => _searchQuery = v),
                        decoration: InputDecoration(
                          hintText: 'Search employee, ID, department...',
                          prefixIcon: const Icon(Icons.search_rounded),
                          filled: true,
                          fillColor: Colors.white,
                          border: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(14),
                            borderSide: const BorderSide(
                                color: CeladonColors.borderLight),
                          ),
                          enabledBorder: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(14),
                            borderSide: const BorderSide(
                                color: CeladonColors.borderLight),
                          ),
                        ),
                      ),
                      const SizedBox(height: 10),
                      SingleChildScrollView(
                        scrollDirection: Axis.horizontal,
                        child: Row(
                          children: [
                            _filterChip('All', 'all'),
                            _filterChip('Pending', 'pending'),
                            _filterChip('Active', 'active'),
                            _filterChip('Upcoming', 'upcoming'),
                            _filterChip('Extensions', 'extensions'),
                            _filterChip('Rejected', 'rejected'),
                            _filterChip('Completed', 'completed'),
                          ],
                        ),
                      ),
                      const SizedBox(height: 14),

                      if (filtered.isEmpty)
                        Container(
                          padding: const EdgeInsets.all(24),
                          alignment: Alignment.center,
                          decoration: BoxDecoration(
                            color: Colors.white,
                            borderRadius: BorderRadius.circular(18),
                            border: Border.all(color: CeladonColors.borderLight),
                          ),
                          child: const Text(
                            'No WFH requests match the selected filter.',
                            style: TextStyle(color: CeladonColors.textSecondary),
                          ),
                        )
                      else
                        ...filtered.map(_buildRequestCard),
                    ],
                  ),
                ),
              ),
      ),
    );
  }

  Widget _summaryCard(
    String label,
    int count,
    Color color,
    String filterKey,
  ) {
    final selected = _selectedFilter == filterKey;
    return GestureDetector(
      onTap: () => setState(() {
        _selectedFilter = selected ? 'all' : filterKey;
      }),
      child: Container(
        width: 122,
        margin: const EdgeInsets.only(right: 10),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: selected ? color.withValues(alpha: 0.1) : Colors.white,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(
            color: selected ? color : CeladonColors.borderLight,
            width: selected ? 1.5 : 1,
          ),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Text(
              '$count',
              style: TextStyle(
                fontSize: 22,
                fontWeight: FontWeight.w800,
                color: color,
              ),
            ),
            const SizedBox(height: 4),
            Text(
              label,
              style: const TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w700,
                color: CeladonColors.textSecondary,
              ),
              overflow: TextOverflow.ellipsis,
            ),
          ],
        ),
      ),
    );
  }

  Widget _filterChip(String label, String key) {
    final selected = _selectedFilter == key;
    return Padding(
      padding: const EdgeInsets.only(right: 8),
      child: ChoiceChip(
        label: Text(label),
        selected: selected,
        selectedColor: CeladonColors.primary.withValues(alpha: 0.16),
        labelStyle: TextStyle(
          color: selected ? CeladonColors.primary : CeladonColors.textSecondary,
          fontWeight: FontWeight.w700,
          fontSize: 12,
        ),
        onSelected: (_) => setState(() => _selectedFilter = key),
      ),
    );
  }

  Widget _buildActiveEmployeeCard(WfhRequestModel req) {
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: const Color(0xFFECFDF5),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: CeladonColors.primary.withValues(alpha: 0.3)),
      ),
      child: Row(
        children: [
          CircleAvatar(
            radius: 20,
            backgroundColor: CeladonColors.primary,
            child: Text(
              req.employeeName.isNotEmpty
                  ? req.employeeName[0].toUpperCase()
                  : 'E',
              style: const TextStyle(
                color: Colors.white,
                fontWeight: FontWeight.w800,
              ),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  req.employeeName,
                  style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w800,
                    color: CeladonColors.textPrimary,
                  ),
                ),
                Text(
                  [
                    if (req.department.isNotEmpty) req.department,
                    if (req.designation.isNotEmpty) req.designation,
                  ].join(' • '),
                  style: const TextStyle(
                    fontSize: 12,
                    color: CeladonColors.textSecondary,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  '${_formatDisplay(req.startDate)} – ${_formatDisplay(req.endDate)}',
                  style: const TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                    color: CeladonColors.primary,
                  ),
                ),
              ],
            ),
          ),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(20),
            ),
            child: Text(
              '${req.remainingDays}d left',
              style: const TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.w800,
                color: CeladonColors.primary,
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildRequestCard(WfhRequestModel req) {
    final badge = _statusStyle(req.displayStatus);
    return InkWell(
      onTap: () => _openRequestDetail(req),
      borderRadius: BorderRadius.circular(18),
      child: Container(
        margin: const EdgeInsets.only(bottom: 10),
        padding: const EdgeInsets.all(14),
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
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        req.employeeName,
                        style: const TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w800,
                          color: CeladonColors.textPrimary,
                        ),
                      ),
                      if (req.staffId.isNotEmpty || req.department.isNotEmpty)
                        Text(
                          [
                            if (req.staffId.isNotEmpty) req.staffId,
                            if (req.department.isNotEmpty) req.department,
                          ].join(' • '),
                          style: const TextStyle(
                            fontSize: 12,
                            color: CeladonColors.textSecondary,
                          ),
                        ),
                    ],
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
              '${_formatDisplay(req.startDate)} – ${_formatDisplay(req.endDate)}',
              style: const TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w700,
                color: CeladonColors.primary,
              ),
            ),
            const SizedBox(height: 4),
            Text(
              req.reason,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                fontSize: 13,
                color: CeladonColors.textSecondary,
              ),
            ),
          ],
        ),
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
