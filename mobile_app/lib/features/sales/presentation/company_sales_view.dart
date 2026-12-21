import 'package:flutter/material.dart';
import '../data/sales_model.dart';
import '../data/sales_service.dart';
import 'employee_sales_view.dart';

class CompanySalesView extends StatefulWidget {
  final VoidCallback? onOpenDrawer;
  final String? initialEmployeeId;
  final String? initialSalesId;

  const CompanySalesView({
    super.key,
    this.onOpenDrawer,
    this.initialEmployeeId,
    this.initialSalesId,
  });

  @override
  State<CompanySalesView> createState() => _CompanySalesViewState();
}

class _CompanySalesViewState extends State<CompanySalesView> {
  static const Color _primary = Color(0xFF0D9488);
  static const List<String> _monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];

  final SalesService _service = SalesService();
  CompanySalesEmployeesResponse? _data;
  bool _loading = true;
  bool _exportingAll = false;
  String? _error;
  String _search = '';
  bool _didOpenInitialEmployee = false;

  int _selectedYear = DateTime.now().year;
  int _selectedMonth = DateTime.now().month;
  int _activeTab = 0;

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
      final res = await _service.getCompanyEmployees(
        month: _selectedMonth,
        year: _selectedYear,
      );
      if (!mounted) return;
      setState(() {
        _data = res;
        _loading = false;
      });
      final targetEmpId = widget.initialEmployeeId?.trim();
      if (!_didOpenInitialEmployee && targetEmpId != null && targetEmpId.isNotEmpty) {
        _didOpenInitialEmployee = true;
        final matched = res.employees.where((e) => e.employeeId == targetEmpId).firstOrNull;
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (!mounted) return;
          Navigator.push(
            context,
            MaterialPageRoute(
              builder: (_) => _CompanyEmployeeSalesDetailPage(
                employeeId: targetEmpId,
                employeeName: matched?.employeeName ?? targetEmpId,
                initialMonth: _selectedMonth,
                initialYear: _selectedYear,
                highlightSalesId: widget.initialSalesId,
              ),
            ),
          );
        });
      }
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString();
        _loading = false;
      });
    }
  }

  Future<void> _downloadAllEmployeesExcel() async {
    setState(() => _exportingAll = true);
    try {
      final saved = await _service.exportSalesExcel(
        month: _selectedMonth,
        year: _selectedYear,
      );
      if (!mounted) return;
      _showDownloadSuccessSheet(_service, saved);
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString())),
        );
      }
    } finally {
      if (mounted) setState(() => _exportingAll = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final data = _data;
    final now = DateTime.now();
    final years = <int>[for (int y = now.year; y >= now.year - 4; y--) y];
    final filtered = (data?.employees ?? const <EmployeeSalesSummaryItem>[])
        .where((e) {
      if (_search.trim().isEmpty) return true;
      final q = _search.trim().toLowerCase();
      return e.employeeName.toLowerCase().contains(q) ||
          e.employeeId.toLowerCase().contains(q);
    }).toList();

    return DefaultTabController(
      length: 2,
      initialIndex: _activeTab,
      child: Scaffold(
        appBar: AppBar(
          leading: widget.onOpenDrawer != null
              ? IconButton(
                  icon: const Icon(Icons.menu_rounded),
                  onPressed: widget.onOpenDrawer,
                )
              : null,
          title: Text(
            _activeTab == 1
                ? 'My Sales'
                : data != null
                    ? 'Company Sales • ${data.monthName} ${data.year}'
                    : 'Company Sales',
          ),
          actions: [
            if (_activeTab == 0)
              IconButton(
                icon: const Icon(Icons.refresh_rounded),
                onPressed: _load,
              ),
          ],
          bottom: TabBar(
            indicatorColor: _primary,
            labelColor: _primary,
            onTap: (index) => setState(() => _activeTab = index),
            tabs: const [
              Tab(text: 'Company Sales'),
              Tab(text: 'My Sales & Calendar'),
            ],
          ),
        ),
        body: _activeTab == 1
            ? const EmployeeSalesView(isCompanyRole: true, embedded: true)
            : _loading
                ? const Center(child: CircularProgressIndicator(color: _primary))
                : _error != null
              ? Center(
                  child: Padding(
                    padding: const EdgeInsets.all(24),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(_error!, textAlign: TextAlign.center),
                        const SizedBox(height: 12),
                        ElevatedButton(onPressed: _load, child: const Text('Retry')),
                      ],
                    ),
                  ),
                )
              : RefreshIndicator(
                  color: _primary,
                  onRefresh: _load,
                  child: ListView(
                    padding: const EdgeInsets.all(16),
                    children: [
                      // Month / Year Selector + Download All Sales
                      Card(
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(16),
                        ),
                        child: Padding(
                          padding: const EdgeInsets.all(12),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              Row(
                                children: [
                                  Expanded(
                                    child: DropdownButtonFormField<int>(
                                      initialValue: _selectedMonth,
                                      decoration: const InputDecoration(
                                        labelText: 'Month',
                                        border: OutlineInputBorder(),
                                        isDense: true,
                                      ),
                                      items: List.generate(
                                        12,
                                        (i) => DropdownMenuItem(
                                          value: i + 1,
                                          child: Text(_monthNames[i]),
                                        ),
                                      ),
                                      onChanged: (v) {
                                        if (v != null) {
                                          setState(() => _selectedMonth = v);
                                          _load();
                                        }
                                      },
                                    ),
                                  ),
                                  const SizedBox(width: 10),
                                  Expanded(
                                    child: DropdownButtonFormField<int>(
                                      initialValue: _selectedYear,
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
                                          setState(() => _selectedYear = v);
                                          _load();
                                        }
                                      },
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 10),
                              ElevatedButton.icon(
                                style: ElevatedButton.styleFrom(
                                  backgroundColor: const Color(0xFF15803D),
                                  foregroundColor: Colors.white,
                                  padding: const EdgeInsets.symmetric(vertical: 12),
                                  shape: RoundedRectangleBorder(
                                    borderRadius: BorderRadius.circular(12),
                                  ),
                                ),
                                onPressed: _exportingAll ? null : _downloadAllEmployeesExcel,
                                icon: _exportingAll
                                    ? const SizedBox(
                                        width: 16,
                                        height: 16,
                                        child: CircularProgressIndicator(
                                          strokeWidth: 2,
                                          color: Colors.white,
                                        ),
                                      )
                                    : const Icon(Icons.download_rounded),
                                label: Text(
                                  _exportingAll
                                      ? 'Preparing Excel...'
                                      : 'Download All Sales (${_monthNames[_selectedMonth - 1]} $_selectedYear)',
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                      const SizedBox(height: 12),
                      Row(
                        children: [
                          Expanded(
                            child: _SummaryChip(
                              label: 'Employees',
                              value: '${data?.totalEmployees ?? 0}',
                            ),
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: _SummaryChip(
                              label: 'Entries',
                              value: '${data?.totalEntries ?? 0}',
                            ),
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: _SummaryChip(
                              label: 'Products Sold',
                              value: '${data?.totalProducts ?? 0}',
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 14),
                      TextField(
                        onChanged: (v) => setState(() => _search = v),
                        decoration: InputDecoration(
                          hintText: 'Search employee...',
                          prefixIcon: const Icon(Icons.search_rounded),
                          border: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(14),
                          ),
                          isDense: true,
                        ),
                      ),
                      const SizedBox(height: 14),
                      if (filtered.isEmpty)
                        const Padding(
                          padding: EdgeInsets.symmetric(vertical: 36),
                          child: Center(child: Text('No employees found.')),
                        )
                      else
                        ...filtered.map(
                          (emp) => Card(
                            margin: const EdgeInsets.only(bottom: 10),
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(14),
                            ),
                            child: ListTile(
                              onTap: () {
                                Navigator.push(
                                  context,
                                  MaterialPageRoute(
                                    builder: (_) => _CompanyEmployeeSalesDetailPage(
                                      employeeId: emp.employeeId,
                                      employeeName: emp.employeeName,
                                      initialMonth: _selectedMonth,
                                      initialYear: _selectedYear,
                                    ),
                                  ),
                                );
                              },
                              leading: CircleAvatar(
                                backgroundColor: _primary.withValues(alpha: 0.14),
                                foregroundColor: _primary,
                                child: Text(
                                  emp.employeeName.isNotEmpty
                                      ? emp.employeeName[0].toUpperCase()
                                      : 'E',
                                ),
                              ),
                              title: Text(
                                emp.employeeName,
                                style: const TextStyle(fontWeight: FontWeight.w600),
                              ),
                              subtitle: Text(
                                '${emp.employeeId}${emp.lastSalesDate != null ? ' • Last: ${emp.lastSalesDate}' : ''}',
                                style: const TextStyle(fontSize: 12),
                              ),
                              trailing: Column(
                                mainAxisAlignment: MainAxisAlignment.center,
                                crossAxisAlignment: CrossAxisAlignment.end,
                                children: [
                                  Text(
                                    '${emp.totalProducts} pcs',
                                    style: const TextStyle(
                                      fontWeight: FontWeight.bold,
                                      color: _primary,
                                    ),
                                  ),
                                  Text(
                                    '${emp.totalEntries} entries • ₹${_fmtPrice(emp.totalPrice)}',
                                    style: const TextStyle(fontSize: 11),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ),
                    ],
                  ),
                ),
      ),
    );
  }

  void _showDownloadSuccessSheet(SalesService service, Map<String, dynamic> saved) {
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
                        service.openExcelFile(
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
                        service.shareExcelFile(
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
  }
}

class _CompanyEmployeeSalesDetailPage extends StatefulWidget {
  final String employeeId;
  final String employeeName;
  final int initialMonth;
  final int initialYear;
  final String? highlightSalesId;

  const _CompanyEmployeeSalesDetailPage({
    required this.employeeId,
    required this.employeeName,
    required this.initialMonth,
    required this.initialYear,
    this.highlightSalesId,
  });

  @override
  State<_CompanyEmployeeSalesDetailPage> createState() =>
      _CompanyEmployeeSalesDetailPageState();
}

class _CompanyEmployeeSalesDetailPageState
    extends State<_CompanyEmployeeSalesDetailPage> {
  static const Color _primary = Color(0xFF0D9488);
  static const List<String> _monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];

  final SalesService _service = SalesService();
  CompanyEmployeeSalesResponse? _detail;
  bool _loading = true;
  bool _exporting = false;
  String? _error;

  late int _month;
  late int _year;

  @override
  void initState() {
    super.initState();
    _month = widget.initialMonth;
    _year = widget.initialYear;
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await _service.getCompanyEmployeeDetails(
        widget.employeeId,
        month: _month,
        year: _year,
      );
      if (!mounted) return;
      setState(() {
        _detail = res;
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

  Future<void> _downloadEmployeeExcel() async {
    setState(() => _exporting = true);
    try {
      final saved = await _service.exportSalesExcel(
        month: _month,
        year: _year,
        employeeId: widget.employeeId,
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
    final detail = _detail;
    final now = DateTime.now();
    final years = <int>[for (int y = now.year; y >= now.year - 4; y--) y];

    return Scaffold(
      appBar: AppBar(
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(widget.employeeName, style: const TextStyle(fontSize: 16)),
            Text(
              '${widget.employeeId} • ${_monthNames[_month - 1]} $_year',
              style: const TextStyle(fontSize: 12, fontWeight: FontWeight.normal),
            ),
          ],
        ),
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator(color: _primary))
          : _error != null
              ? Center(child: Text(_error!))
              : ListView(
                  padding: const EdgeInsets.all(16),
                  children: [
                    // Month/Year + Download Excel
                    Card(
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(16),
                      ),
                      child: Padding(
                        padding: const EdgeInsets.all(12),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Row(
                              children: [
                                Expanded(
                                  child: DropdownButtonFormField<int>(
                                    initialValue: _month,
                                    decoration: const InputDecoration(
                                      labelText: 'Month',
                                      border: OutlineInputBorder(),
                                      isDense: true,
                                    ),
                                    items: List.generate(
                                      12,
                                      (i) => DropdownMenuItem(
                                        value: i + 1,
                                        child: Text(_monthNames[i]),
                                      ),
                                    ),
                                    onChanged: (v) {
                                      if (v != null) {
                                        setState(() => _month = v);
                                        _load();
                                      }
                                    },
                                  ),
                                ),
                                const SizedBox(width: 10),
                                Expanded(
                                  child: DropdownButtonFormField<int>(
                                    initialValue: _year,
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
                              ],
                            ),
                            const SizedBox(height: 10),
                            ElevatedButton.icon(
                              style: ElevatedButton.styleFrom(
                                backgroundColor: const Color(0xFF15803D),
                                foregroundColor: Colors.white,
                                padding: const EdgeInsets.symmetric(vertical: 12),
                                shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(12),
                                ),
                              ),
                              onPressed: _exporting ? null : _downloadEmployeeExcel,
                              icon: _exporting
                                  ? const SizedBox(
                                      width: 16,
                                      height: 16,
                                      child: CircularProgressIndicator(
                                        strokeWidth: 2,
                                        color: Colors.white,
                                      ),
                                    )
                                  : const Icon(Icons.download_rounded),
                              label: Text(_exporting ? 'Preparing Excel...' : 'Download Excel'),
                            ),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        Expanded(
                          child: _SummaryChip(
                            label: 'Total Entries',
                            value: '${detail?.totalEntries ?? 0}',
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: _SummaryChip(
                            label: 'Total Products Sold',
                            value: '${detail?.totalProducts ?? 0}',
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 14),
                    if (detail == null || detail.groupedByDate.isEmpty)
                      const Padding(
                        padding: EdgeInsets.symmetric(vertical: 32),
                        child: Center(
                          child: Text('No sales recorded in this month.'),
                        ),
                      )
                    else
                      ...detail.groupedByDate.map(
                        (group) => Card(
                          margin: const EdgeInsets.only(bottom: 12),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(14),
                          ),
                          child: Column(
                            children: [
                              Container(
                                width: double.infinity,
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 14,
                                  vertical: 10,
                                ),
                                decoration: BoxDecoration(
                                  color: _primary.withValues(alpha: 0.08),
                                  borderRadius: const BorderRadius.vertical(
                                    top: Radius.circular(14),
                                  ),
                                ),
                                child: Row(
                                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                  children: [
                                    Text(
                                      group.date,
                                      style: const TextStyle(fontWeight: FontWeight.bold),
                                    ),
                                    Text(
                                      '${group.totalEntries} entries • ${group.totalProducts} pcs',
                                      style: const TextStyle(
                                        fontSize: 12,
                                        color: _primary,
                                        fontWeight: FontWeight.w600,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              ...group.entries.map((entry) {
                                final isHighlighted = widget.highlightSalesId != null &&
                                    widget.highlightSalesId!.isNotEmpty &&
                                    entry.id == widget.highlightSalesId;
                                return Container(
                                  width: double.infinity,
                                  padding: const EdgeInsets.all(14),
                                  decoration: BoxDecoration(
                                    color: isHighlighted
                                        ? _primary.withValues(alpha: 0.12)
                                        : null,
                                    border: Border(
                                      top: BorderSide(
                                        color: Theme.of(context)
                                            .dividerColor
                                            .withValues(alpha: 0.35),
                                      ),
                                    ),
                                  ),
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Row(
                                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                        children: [
                                          Expanded(
                                            child: Text(
                                              entry.productName,
                                              style: const TextStyle(
                                                fontWeight: FontWeight.bold,
                                                fontSize: 15,
                                              ),
                                            ),
                                          ),
                                          Container(
                                            padding: const EdgeInsets.symmetric(
                                              horizontal: 8,
                                              vertical: 3,
                                            ),
                                            decoration: BoxDecoration(
                                              color: _primary.withValues(alpha: 0.12),
                                              borderRadius: BorderRadius.circular(8),
                                            ),
                                            child: Text(
                                              'Qty: ${entry.quantity}',
                                              style: const TextStyle(
                                                fontSize: 12,
                                                fontWeight: FontWeight.bold,
                                                color: _primary,
                                              ),
                                            ),
                                          ),
                                        ],
                                      ),
                                      const SizedBox(height: 4),
                                      _DetailLine(label: 'Date', value: entry.salesDate),
                                      _DetailLine(
                                        label: 'Employee',
                                        value: '${entry.employeeName.isNotEmpty ? entry.employeeName : widget.employeeName} (${entry.employeeId})',
                                      ),
                                      _DetailLine(label: 'Configuration', value: entry.configuration),
                                      _DetailLine(label: 'Price', value: '₹${_fmtPrice(entry.price)}'),
                                      _DetailLine(label: 'Customer', value: entry.customerName),
                                      _DetailLine(
                                        label: 'Customer Number',
                                        value: entry.customerNumber.isNotEmpty
                                            ? entry.customerNumber
                                            : 'Not provided',
                                      ),
                                      _DetailLine(label: 'Address', value: entry.customerAddress),
                                    ],
                                  ),
                                );
                              }),
                            ],
                          ),
                        ),
                      ),
                  ],
                ),
    );
  }
}

class _DetailLine extends StatelessWidget {
  final String label;
  final String value;

  const _DetailLine({required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(top: 2),
      child: RichText(
        text: TextSpan(
          style: DefaultTextStyle.of(context).style.copyWith(fontSize: 12.5),
          children: [
            TextSpan(
              text: '$label: ',
              style: TextStyle(
                fontWeight: FontWeight.w600,
                color: Colors.grey.shade700,
              ),
            ),
            TextSpan(text: value),
          ],
        ),
      ),
    );
  }
}

class _SummaryChip extends StatelessWidget {
  final String label;
  final String value;

  const _SummaryChip({required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return Card(
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 10),
        child: Column(
          children: [
            Text(
              value,
              style: const TextStyle(
                fontSize: 18,
                fontWeight: FontWeight.bold,
                color: Color(0xFF0D9488),
              ),
            ),
            const SizedBox(height: 2),
            Text(label, style: const TextStyle(fontSize: 11)),
          ],
        ),
      ),
    );
  }
}

String _fmtPrice(double v) =>
    v == v.truncateToDouble() ? v.toStringAsFixed(0) : v.toStringAsFixed(2);
