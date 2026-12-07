import 'package:flutter/material.dart';
import '../data/sales_model.dart';
import '../data/sales_service.dart';

enum _ReportScope { allHistory, day, week, monthly, fullYear, range }

class CompanySalesReportView extends StatefulWidget {
  const CompanySalesReportView({super.key});

  @override
  State<CompanySalesReportView> createState() => _CompanySalesReportViewState();
}

class _CompanySalesReportViewState extends State<CompanySalesReportView> {
  static const Color _primary = Color(0xFF0D9488);

  final SalesService _service = SalesService();
  final TextEditingController _searchCtrl = TextEditingController();

  _ReportScope _scope = _ReportScope.monthly;
  DateTime _selectedDate = DateTime.now();
  DateTime _startDate = DateTime.now();
  DateTime _endDate = DateTime.now();
  int _year = DateTime.now().year;
  int _month = DateTime.now().month;
  String _employeeId = 'all';

  CompanySalesReportResponse? _report;
  bool _loading = true;
  bool _exporting = false;
  String? _error;

  static const List<String> _monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];

  String _fmtDate(DateTime d) =>
      '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

  String get _periodParam {
    switch (_scope) {
      case _ReportScope.allHistory:
        return 'all';
      case _ReportScope.day:
        return 'day';
      case _ReportScope.week:
        return 'week';
      case _ReportScope.monthly:
        return 'month';
      case _ReportScope.fullYear:
        return 'year';
      case _ReportScope.range:
        return 'range';
    }
  }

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
      final res = await _service.getCompanyReports(
        period: _periodParam,
        date: (_scope == _ReportScope.day || _scope == _ReportScope.week)
            ? _fmtDate(_selectedDate)
            : null,
        startDate: _scope == _ReportScope.range ? _fmtDate(_startDate) : null,
        endDate: _scope == _ReportScope.range ? _fmtDate(_endDate) : null,
        allTime: _scope == _ReportScope.allHistory,
        fullYear: _scope == _ReportScope.fullYear,
        month: _scope == _ReportScope.monthly ? _month : null,
        year: (_scope == _ReportScope.monthly || _scope == _ReportScope.fullYear)
            ? _year
            : null,
        employeeId: _employeeId,
        search: _searchCtrl.text,
      );
      if (!mounted) return;
      setState(() {
        _report = res;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString();
        _loading = false;
      });
    }
  }

  Future<void> _exportExcel() async {
    setState(() => _exporting = true);
    try {
      final saved = await _service.exportSalesExcel(
        period: _periodParam,
        date: (_scope == _ReportScope.day || _scope == _ReportScope.week)
            ? _fmtDate(_selectedDate)
            : null,
        startDate: _scope == _ReportScope.range ? _fmtDate(_startDate) : null,
        endDate: _scope == _ReportScope.range ? _fmtDate(_endDate) : null,
        allTime: _scope == _ReportScope.allHistory,
        fullYear: _scope == _ReportScope.fullYear,
        month: _scope == _ReportScope.monthly ? _month : null,
        year: (_scope == _ReportScope.monthly || _scope == _ReportScope.fullYear)
            ? _year
            : null,
        employeeId: _employeeId,
        search: _searchCtrl.text,
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          backgroundColor: _primary,
          duration: const Duration(seconds: 6),
          content: Text('Saved ${saved['fileName']}'),
          action: SnackBarAction(
            label: 'Open / Share',
            textColor: Colors.white,
            onPressed: () {
              showModalBottomSheet(
                context: context,
                builder: (ctx) => SafeArea(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      ListTile(
                        leading: const Icon(Icons.open_in_new_rounded, color: _primary),
                        title: const Text('Open Excel File'),
                        onTap: () {
                          Navigator.pop(ctx);
                          _service.openExcelFile(
                            uri: saved['uri']?.toString(),
                            filePath: saved['filePath']?.toString(),
                          );
                        },
                      ),
                      ListTile(
                        leading: const Icon(Icons.share_rounded, color: _primary),
                        title: const Text('Share Excel File'),
                        onTap: () {
                          Navigator.pop(ctx);
                          _service.shareExcelFile(
                            uri: saved['uri']?.toString(),
                            filePath: saved['filePath']?.toString(),
                            fileName: saved['fileName']?.toString(),
                          );
                        },
                      ),
                    ],
                  ),
                ),
              );
            },
          ),
        ),
      );
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString())),
        );
      }
    } finally {
      if (mounted) setState(() => _exporting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final now = DateTime.now();
    final startYear = _report?.companyStartYear ?? (now.year - 2);
    final startMonth = _report?.companyStartMonth ?? 1;

    final years = <int>[
      for (int y = now.year; y >= startYear; y--) y,
    ];
    if (!years.contains(_year)) years.add(_year);

    final minMonth = _year == startYear ? startMonth : 1;
    final maxMonth = _year == now.year ? now.month : 12;
    final validMonths = <int>[
      for (int m = minMonth; m <= maxMonth; m++) m,
    ];
    if (!validMonths.contains(_month) && validMonths.isNotEmpty) {
      _month = validMonths.first;
    }

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Card(
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  child: Row(
                    children: [
                      for (final entry in const [
                        (_ReportScope.allHistory, 'All History'),
                        (_ReportScope.day, 'Day'),
                        (_ReportScope.week, 'Week'),
                        (_ReportScope.monthly, 'Month'),
                        (_ReportScope.fullYear, 'Year'),
                        (_ReportScope.range, 'Custom'),
                      ])
                        Padding(
                          padding: const EdgeInsets.only(right: 6),
                          child: ChoiceChip(
                            label: Text(entry.$2),
                            selected: _scope == entry.$1,
                            onSelected: (v) {
                              if (v) {
                                setState(() => _scope = entry.$1);
                                _load();
                              }
                            },
                          ),
                        ),
                    ],
                  ),
                ),
                if (_scope == _ReportScope.day || _scope == _ReportScope.week) ...[
                  const SizedBox(height: 10),
                  OutlinedButton.icon(
                    onPressed: () async {
                      final picked = await showDatePicker(
                        context: context,
                        initialDate: _selectedDate,
                        firstDate: DateTime(2020),
                        lastDate: DateTime.now().add(const Duration(days: 365)),
                      );
                      if (picked != null) {
                        setState(() => _selectedDate = picked);
                        _load();
                      }
                    },
                    icon: const Icon(Icons.calendar_today_rounded, size: 16),
                    label: Text(
                      _scope == _ReportScope.week
                          ? 'Week of ${_fmtDate(_selectedDate)}'
                          : 'Date: ${_fmtDate(_selectedDate)}',
                    ),
                  ),
                ],
                if (_scope == _ReportScope.range) ...[
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: OutlinedButton.icon(
                          onPressed: () async {
                            final picked = await showDatePicker(
                              context: context,
                              initialDate: _startDate,
                              firstDate: DateTime(2020),
                              lastDate: DateTime.now().add(const Duration(days: 365)),
                            );
                            if (picked != null) {
                              setState(() => _startDate = picked);
                              _load();
                            }
                          },
                          icon: const Icon(Icons.date_range_rounded, size: 15),
                          label: Text('From: ${_fmtDate(_startDate)}', style: const TextStyle(fontSize: 12)),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: OutlinedButton.icon(
                          onPressed: () async {
                            final picked = await showDatePicker(
                              context: context,
                              initialDate: _endDate,
                              firstDate: DateTime(2020),
                              lastDate: DateTime.now().add(const Duration(days: 365)),
                            );
                            if (picked != null) {
                              setState(() => _endDate = picked);
                              _load();
                            }
                          },
                          icon: const Icon(Icons.date_range_rounded, size: 15),
                          label: Text('To: ${_fmtDate(_endDate)}', style: const TextStyle(fontSize: 12)),
                        ),
                      ),
                    ],
                  ),
                ],
                if (_scope == _ReportScope.monthly || _scope == _ReportScope.fullYear) ...[
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: DropdownButtonFormField<int>(
                          initialValue: years.contains(_year) ? _year : years.first,
                          decoration: const InputDecoration(
                            labelText: 'Year',
                            border: OutlineInputBorder(),
                            isDense: true,
                          ),
                          items: years
                              .map((y) => DropdownMenuItem(value: y, child: Text('$y')))
                              .toList(),
                          onChanged: (v) {
                            if (v != null) {
                              setState(() => _year = v);
                              _load();
                            }
                          },
                        ),
                      ),
                      if (_scope == _ReportScope.monthly) ...[
                        const SizedBox(width: 10),
                        Expanded(
                          child: DropdownButtonFormField<int>(
                            initialValue: validMonths.contains(_month) ? _month : validMonths.first,
                            decoration: const InputDecoration(
                              labelText: 'Month',
                              border: OutlineInputBorder(),
                              isDense: true,
                            ),
                            items: validMonths
                                .map(
                                  (m) => DropdownMenuItem(
                                    value: m,
                                    child: Text(_monthNames[m - 1]),
                                  ),
                                )
                                .toList(),
                            onChanged: (v) {
                              if (v != null) {
                                setState(() => _month = v);
                                _load();
                              }
                            },
                          ),
                        ),
                      ],
                    ],
                  ),
                ],
                const SizedBox(height: 10),
                DropdownButtonFormField<String>(
                  initialValue: (_report?.employeeSummary ?? const <EmployeeSalesSummaryItem>[])
                          .any((e) => e.employeeId == _employeeId)
                      ? _employeeId
                      : 'all',
                  decoration: const InputDecoration(
                    labelText: 'Employee',
                    border: OutlineInputBorder(),
                    isDense: true,
                  ),
                  items: [
                    const DropdownMenuItem(value: 'all', child: Text('All Employees')),
                    ...(_report?.employeeSummary ?? const <EmployeeSalesSummaryItem>[])
                        .map(
                      (e) => DropdownMenuItem(
                        value: e.employeeId,
                        child: Text('${e.employeeName} (${e.employeeId})'),
                      ),
                    ),
                  ],
                  onChanged: (v) {
                    if (v != null) {
                      setState(() => _employeeId = v);
                      _load();
                    }
                  },
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _searchCtrl,
                        decoration: const InputDecoration(
                          labelText: 'Search product, customer, employee',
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
                const SizedBox(height: 12),
                ElevatedButton.icon(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF15803D),
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(vertical: 12),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                    ),
                  ),
                  onPressed: _exporting || _loading ? null : _exportExcel,
                  icon: _exporting
                      ? const SizedBox(
                          width: 16,
                          height: 16,
                          child: CircularProgressIndicator(
                            strokeWidth: 2,
                            color: Colors.white,
                          ),
                        )
                      : const Icon(Icons.table_view_rounded),
                  label: Text(
                    _exporting ? 'Exporting...' : 'Download Excel (.xlsx)',
                  ),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),
        if (_loading)
          const Padding(
            padding: EdgeInsets.all(32),
            child: Center(child: CircularProgressIndicator(color: _primary)),
          )
        else if (_error != null)
          Padding(
            padding: const EdgeInsets.all(20),
            child: Center(child: Text(_error!)),
          )
        else ...[
          Row(
            children: [
              Expanded(
                child: _ReportKpi(
                  label: 'Employees',
                  value: '${_report?.employeeSummary.length ?? 0}',
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: _ReportKpi(
                  label: 'Entries',
                  value: '${_report?.totalEntries ?? 0}',
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: _ReportKpi(
                  label: 'Products Sold',
                  value: '${_report?.totalProducts ?? 0}',
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: _ReportKpi(
                  label: 'Total Price',
                  value: '₹${_fmtPrice(_report?.totalPrice ?? 0)}',
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          const Text(
            'Employee Summary',
            style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
          ),
          const SizedBox(height: 6),
          if (_report == null || _report!.employeeSummary.isEmpty)
            const Card(
              child: Padding(
                padding: EdgeInsets.all(20),
                child: Center(child: Text('No sales found for selected filters.')),
              ),
            )
          else
            ..._report!.employeeSummary.map(
              (emp) => Card(
                margin: const EdgeInsets.only(bottom: 8),
                child: ListTile(
                  title: Text(
                    emp.employeeName,
                    style: const TextStyle(fontWeight: FontWeight.w600),
                  ),
                  subtitle: Text(emp.employeeId),
                  trailing: Text(
                    '${emp.totalProducts} pcs • ₹${_fmtPrice(emp.totalPrice)}',
                    style: const TextStyle(
                      fontWeight: FontWeight.bold,
                      color: _primary,
                    ),
                  ),
                ),
              ),
            ),
          const SizedBox(height: 14),
          const Text(
            'Detailed Sales',
            style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
          ),
          const SizedBox(height: 6),
          ...(_report?.entries ?? const <SalesEntry>[]).map(
            (e) => Card(
              margin: const EdgeInsets.only(bottom: 8),
              child: ListTile(
                title: Text(
                  '${e.productName} (${e.configuration}) • Qty ${e.quantity} • ₹${_fmtPrice(e.price)}',
                  style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
                ),
                subtitle: Text(
                  '${e.salesDate} • ${e.employeeName} (${e.employeeId})\n${e.customerName}${e.customerNumber.isNotEmpty ? ' • ${e.customerNumber}' : ''}\n${e.customerAddress}',
                  style: const TextStyle(fontSize: 12),
                ),
                isThreeLine: true,
              ),
            ),
          ),
        ],
      ],
    );
  }
}

class _ReportKpi extends StatelessWidget {
  final String label;
  final String value;

  const _ReportKpi({required this.label, required this.value});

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
                fontSize: 17,
                fontWeight: FontWeight.bold,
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

String _fmtPrice(double v) =>
    v == v.truncateToDouble() ? v.toStringAsFixed(0) : v.toStringAsFixed(2);
