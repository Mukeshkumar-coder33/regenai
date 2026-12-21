import 'package:flutter/material.dart';
import '../data/sales_model.dart';
import '../data/sales_service.dart';

class EmployeeSalesView extends StatefulWidget {
  final VoidCallback? onOpenDrawer;
  final bool isCompanyRole;
  final bool embedded;

  const EmployeeSalesView({
    super.key,
    this.onOpenDrawer,
    this.isCompanyRole = false,
    this.embedded = false,
  });

  @override
  State<EmployeeSalesView> createState() => _EmployeeSalesViewState();
}

class _EmployeeSalesViewState extends State<EmployeeSalesView> {
  static const Color _primary = Color(0xFF0D9488);
  static const List<String> _countryCodes = [
    '+91',
    '+1',
    '+44',
    '+971',
    '+65',
    '+61',
  ];

  final SalesService _service = SalesService();
  MySalesResponse? _data;
  bool _loading = true;
  String? _error;
  int? _selectedDay;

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
      final res = await _service.getMySales();
      if (!mounted) return;
      setState(() {
        _data = res;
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

  String _pad2(int n) => n.toString().padLeft(2, '0');

  String _formatPrice(double v) {
    return v == v.truncateToDouble() ? v.toStringAsFixed(0) : v.toStringAsFixed(2);
  }

  (String, String) _splitCountryAndPhone(String raw) {
    final trimmed = raw.trim();
    for (final code in _countryCodes) {
      if (trimmed.startsWith(code)) {
        return (code, trimmed.substring(code.length).trim());
      }
    }
    return ('+91', trimmed);
  }

  Future<void> _openFormSheet({SalesEntry? existing}) async {
    final data = _data;
    final defaultDate = _selectedDay != null && data != null
        ? '${data.year}-${_pad2(data.month)}-${_pad2(_selectedDay!)}'
        : (data?.todayDate ?? DateTime.now().toIso8601String().substring(0, 10));

    final (initCode, initPhone) = _splitCountryAndPhone(existing?.customerNumber ?? '');
    String selectedCode = initCode;

    final productCtrl = TextEditingController(text: existing?.productName ?? '');
    final configCtrl = TextEditingController(text: existing?.configuration ?? '');
    final qtyCtrl = TextEditingController(
      text: existing != null ? existing.quantity.toString() : '1',
    );
    final priceCtrl = TextEditingController(
      text: existing != null ? _formatPrice(existing.price) : '',
    );
    final customerCtrl = TextEditingController(text: existing?.customerName ?? '');
    final phoneCtrl = TextEditingController(text: initPhone);
    final addressCtrl = TextEditingController(text: existing?.customerAddress ?? '');
    String salesDate = existing?.salesDate ?? defaultDate;
    bool saving = false;
    String? formError;

    final saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (sheetCtx) {
        return StatefulBuilder(
          builder: (ctx, setSheetState) {
            final theme = Theme.of(ctx);
            return Padding(
              padding: EdgeInsets.only(
                bottom: MediaQuery.of(ctx).viewInsets.bottom,
              ),
              child: Container(
                decoration: BoxDecoration(
                  color: theme.scaffoldBackgroundColor,
                  borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
                ),
                padding: const EdgeInsets.fromLTRB(20, 14, 20, 24),
                child: SingleChildScrollView(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Center(
                        child: Container(
                          width: 42,
                          height: 4,
                          decoration: BoxDecoration(
                            color: Colors.grey.shade400,
                            borderRadius: BorderRadius.circular(4),
                          ),
                        ),
                      ),
                      const SizedBox(height: 14),
                      Row(
                        children: [
                          Container(
                            padding: const EdgeInsets.all(10),
                            decoration: BoxDecoration(
                              color: _primary.withValues(alpha: 0.12),
                              borderRadius: BorderRadius.circular(12),
                            ),
                            child: const Icon(Icons.trending_up_rounded, color: _primary),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  existing != null ? 'Edit Sales Entry' : 'New Sales Entry',
                                  style: theme.textTheme.titleMedium?.copyWith(
                                    fontWeight: FontWeight.bold,
                                  ),
                                ),
                                Text(
                                  'Enter product & customer contact details',
                                  style: theme.textTheme.bodySmall?.copyWith(
                                    color: Colors.grey.shade600,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                      if (formError != null) ...[
                        const SizedBox(height: 12),
                        Container(
                          padding: const EdgeInsets.all(10),
                          decoration: BoxDecoration(
                            color: Colors.red.withValues(alpha: 0.1),
                            borderRadius: BorderRadius.circular(10),
                            border: Border.all(color: Colors.red.withValues(alpha: 0.3)),
                          ),
                          child: Text(
                            formError!,
                            style: const TextStyle(color: Colors.red, fontSize: 12),
                          ),
                        ),
                      ],
                      const SizedBox(height: 14),
                      TextField(
                        controller: productCtrl,
                        textCapitalization: TextCapitalization.words,
                        decoration: InputDecoration(
                          labelText: 'Product Name *',
                          hintText: 'e.g. Industrial Motor',
                          prefixIcon: const Icon(Icons.inventory_2_outlined),
                          border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                        ),
                      ),
                      const SizedBox(height: 12),
                      Row(
                        children: [
                          Expanded(
                            flex: 2,
                            child: TextField(
                              controller: configCtrl,
                              decoration: InputDecoration(
                                labelText: 'Configuration *',
                                hintText: 'e.g. 5 HP, 3-Phase',
                                border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                              ),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: TextField(
                              controller: qtyCtrl,
                              keyboardType: TextInputType.number,
                              decoration: InputDecoration(
                                labelText: 'Products *',
                                border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 12),
                      TextField(
                        controller: priceCtrl,
                        keyboardType: const TextInputType.numberWithOptions(decimal: true),
                        decoration: InputDecoration(
                          labelText: 'Price (₹) *',
                          hintText: 'e.g. 25000',
                          border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                        ),
                      ),
                      const SizedBox(height: 12),
                      InkWell(
                        onTap: () async {
                          final initial = DateTime.tryParse(salesDate) ?? DateTime.now();
                          final picked = await showDatePicker(
                            context: ctx,
                            initialDate: initial,
                            firstDate: DateTime(2020),
                            lastDate: DateTime(2100),
                          );
                          if (picked != null) {
                            setSheetState(() {
                              salesDate =
                                  '${picked.year}-${_pad2(picked.month)}-${_pad2(picked.day)}';
                            });
                          }
                        },
                        child: InputDecorator(
                          decoration: InputDecoration(
                            labelText: 'Sales Date *',
                            prefixIcon: const Icon(Icons.calendar_today_rounded, size: 18),
                            border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                          ),
                          child: Text(salesDate),
                        ),
                      ),
                      const SizedBox(height: 12),
                      TextField(
                        controller: customerCtrl,
                        textCapitalization: TextCapitalization.words,
                        decoration: InputDecoration(
                          labelText: 'Customer Name *',
                          hintText: 'e.g. ABC Industries',
                          prefixIcon: const Icon(Icons.person_outline_rounded),
                          border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                        ),
                      ),
                      const SizedBox(height: 12),
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          SizedBox(
                            width: 96,
                            child: DropdownButtonFormField<String>(
                              initialValue: selectedCode,
                              decoration: InputDecoration(
                                labelText: 'Code',
                                border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                              ),
                              items: _countryCodes
                                  .map((c) => DropdownMenuItem(value: c, child: Text(c)))
                                  .toList(),
                              onChanged: (v) {
                                if (v != null) setSheetState(() => selectedCode = v);
                              },
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: TextField(
                              controller: phoneCtrl,
                              keyboardType: TextInputType.phone,
                              decoration: InputDecoration(
                                labelText: 'Customer Mobile Number *',
                                hintText: '9876543210',
                                prefixIcon: const Icon(Icons.phone_outlined),
                                border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 12),
                      TextField(
                        controller: addressCtrl,
                        maxLines: 2,
                        textCapitalization: TextCapitalization.sentences,
                        decoration: InputDecoration(
                          labelText: 'Customer Address *',
                          hintText: 'City, State / Delivery Address',
                          prefixIcon: const Icon(Icons.location_on_outlined),
                          border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                        ),
                      ),
                      const SizedBox(height: 18),
                      ElevatedButton.icon(
                        style: ElevatedButton.styleFrom(
                          backgroundColor: _primary,
                          foregroundColor: Colors.white,
                          padding: const EdgeInsets.symmetric(vertical: 14),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(14),
                          ),
                        ),
                        onPressed: saving
                            ? null
                            : () async {
                                final qty = int.tryParse(qtyCtrl.text.trim()) ?? 0;
                                final priceVal = double.tryParse(priceCtrl.text.trim());
                                final rawPhone = phoneCtrl.text.trim();
                                final fullNumber = rawPhone.startsWith('+')
                                    ? rawPhone
                                    : '$selectedCode $rawPhone'.trim();
                                final digits = fullNumber.replaceAll(RegExp(r'\D'), '');

                                if (productCtrl.text.trim().isEmpty ||
                                    configCtrl.text.trim().isEmpty ||
                                    customerCtrl.text.trim().isEmpty ||
                                    addressCtrl.text.trim().isEmpty) {
                                  setSheetState(() {
                                    formError = 'All required fields must be filled.';
                                  });
                                  return;
                                }
                                if (qty < 1) {
                                  setSheetState(() {
                                    formError = 'Number of Products must be at least 1.';
                                  });
                                  return;
                                }
                                if (priceVal == null || priceVal < 0) {
                                  setSheetState(() {
                                    formError = 'Enter a valid Price (0 or more).';
                                  });
                                  return;
                                }
                                if (rawPhone.isEmpty ||
                                    digits.length < 7 ||
                                    digits.length > 15 ||
                                    !RegExp(r'^[+\d][\d\s()-]{5,24}$').hasMatch(fullNumber)) {
                                  setSheetState(() {
                                    formError =
                                        'Enter a valid Customer Mobile Number (7-15 digits).';
                                  });
                                  return;
                                }

                                setSheetState(() {
                                  saving = true;
                                  formError = null;
                                });
                                try {
                                  if (existing != null) {
                                    await _service.updateSale(
                                      id: existing.id,
                                      productName: productCtrl.text.trim(),
                                      configuration: configCtrl.text.trim(),
                                      quantity: qty,
                                      price: priceVal,
                                      customerName: customerCtrl.text.trim(),
                                      customerNumber: fullNumber,
                                      customerAddress: addressCtrl.text.trim(),
                                      salesDate: salesDate,
                                    );
                                  } else {
                                    await _service.createSale(
                                      productName: productCtrl.text.trim(),
                                      configuration: configCtrl.text.trim(),
                                      quantity: qty,
                                      price: priceVal,
                                      customerName: customerCtrl.text.trim(),
                                      customerNumber: fullNumber,
                                      customerAddress: addressCtrl.text.trim(),
                                      salesDate: salesDate,
                                    );
                                  }
                                  if (ctx.mounted) Navigator.pop(ctx, true);
                                } catch (e) {
                                  setSheetState(() {
                                    saving = false;
                                    formError = e.toString().replaceFirst('AuthException: ', '');
                                  });
                                }
                              },
                        icon: saving
                            ? const SizedBox(
                                width: 16,
                                height: 16,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                  color: Colors.white,
                                ),
                              )
                            : const Icon(Icons.check_circle_outline_rounded),
                        label: Text(
                          saving
                              ? 'Saving...'
                              : existing != null
                                  ? 'Save Changes'
                                  : 'Submit Sales Entry',
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            );
          },
        );
      },
    );

    if (saved == true) {
      await _load();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            backgroundColor: _primary,
            content: Text(existing != null ? 'Sales entry updated' : 'Sales entry recorded'),
          ),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final data = _data;

    return Scaffold(
      appBar: widget.embedded
          ? null
          : AppBar(
              leading: widget.onOpenDrawer != null
                  ? IconButton(
                      icon: const Icon(Icons.menu_rounded),
                      onPressed: widget.onOpenDrawer,
                    )
                  : null,
              title: const Text('Sales'),
              actions: [
                IconButton(
                  icon: const Icon(Icons.refresh_rounded),
                  onPressed: _load,
                ),
              ],
            ),
      floatingActionButton: FloatingActionButton.extended(
        backgroundColor: _primary,
        foregroundColor: Colors.white,
        onPressed: _loading ? null : () => _openFormSheet(),
        icon: const Icon(Icons.add_rounded),
        label: const Text('Add Sale'),
      ),
      body: _loading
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
                    padding: const EdgeInsets.fromLTRB(16, 12, 16, 96),
                    children: [
                      // Professional CRM Month Banner
                      if (data != null)
                        Container(
                          padding: const EdgeInsets.all(16),
                          decoration: BoxDecoration(
                            gradient: const LinearGradient(
                              colors: [Color(0xFF0D9488), Color(0xFF0F766E)],
                              begin: Alignment.topLeft,
                              end: Alignment.bottomRight,
                            ),
                            borderRadius: BorderRadius.circular(18),
                          ),
                          child: Row(
                            children: [
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      '${data.monthName} ${data.year}',
                                      style: const TextStyle(
                                        color: Colors.white,
                                        fontSize: 20,
                                        fontWeight: FontWeight.bold,
                                      ),
                                    ),
                                    const SizedBox(height: 4),
                                    Text(
                                      '${data.daysInMonth} Days • Current Month Sales Summary',
                                      style: const TextStyle(
                                        color: Colors.white70,
                                        fontSize: 12,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 12,
                                  vertical: 8,
                                ),
                                decoration: BoxDecoration(
                                  color: Colors.white.withValues(alpha: 0.16),
                                  borderRadius: BorderRadius.circular(12),
                                ),
                                child: Column(
                                  children: [
                                    Text(
                                      '${data.totalProducts}',
                                      style: const TextStyle(
                                        color: Colors.white,
                                        fontSize: 18,
                                        fontWeight: FontWeight.bold,
                                      ),
                                    ),
                                    const Text(
                                      'Sold',
                                      style: TextStyle(color: Colors.white70, fontSize: 11),
                                    ),
                                  ],
                                ),
                              ),
                            ],
                          ),
                        ),
                      const SizedBox(height: 12),

                      // KPI Strip
                      Row(
                        children: [
                          Expanded(
                            child: _KpiCard(
                              label: 'Total Entries',
                              value: '${data?.totalEntries ?? 0}',
                              icon: Icons.receipt_long_rounded,
                            ),
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: _KpiCard(
                              label: 'Products Sold',
                              value: '${data?.totalProducts ?? 0}',
                              icon: Icons.inventory_2_rounded,
                            ),
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: _KpiCard(
                              label: 'Today Qty',
                              value: '${data?.todayProducts ?? 0}',
                              icon: Icons.today_rounded,
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 16),

                      // Calendar Date Strip
                      if (data != null) ...[
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text(
                              'Select Date (${data.monthName})',
                              style: theme.textTheme.titleSmall?.copyWith(
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                            if (_selectedDay != null)
                              TextButton(
                                onPressed: () => setState(() => _selectedDay = null),
                                child: const Text('Show All Days'),
                              ),
                          ],
                        ),
                        const SizedBox(height: 6),
                        SizedBox(
                          height: 68,
                          child: ListView.separated(
                            scrollDirection: Axis.horizontal,
                            itemCount: data.daysInMonth,
                            separatorBuilder: (_, _) => const SizedBox(width: 6),
                            itemBuilder: (_, idx) {
                              final day = idx + 1;
                              final iso =
                                  '${data.year}-${_pad2(data.month)}-${_pad2(day)}';
                              final group = data.groupedByDate
                                  .where((g) => g.date == iso)
                                  .firstOrNull;
                              final hasSales = group != null;
                              final isSelected = _selectedDay == day;
                              final isToday = iso == data.todayDate;
                              return InkWell(
                                borderRadius: BorderRadius.circular(14),
                                onTap: () => setState(() {
                                  _selectedDay = isSelected ? null : day;
                                }),
                                child: Container(
                                  width: 52,
                                  decoration: BoxDecoration(
                                    color: isSelected
                                        ? _primary
                                        : isToday
                                            ? _primary.withValues(alpha: 0.12)
                                            : hasSales
                                                ? const Color(0xFF10B981).withValues(alpha: 0.08)
                                                : theme.cardColor,
                                    borderRadius: BorderRadius.circular(14),
                                    border: Border.all(
                                      width: isToday && !isSelected ? 1.5 : 1,
                                      color: isSelected || isToday
                                          ? _primary
                                          : hasSales
                                              ? const Color(0xFF10B981).withValues(alpha: 0.45)
                                              : theme.dividerColor,
                                    ),
                                  ),
                                  child: Column(
                                    mainAxisAlignment: MainAxisAlignment.center,
                                    children: [
                                      Text(
                                        '$day',
                                        style: TextStyle(
                                          fontWeight: FontWeight.bold,
                                          color: isSelected ? Colors.white : null,
                                        ),
                                      ),
                                      const SizedBox(height: 2),
                                      Text(
                                        hasSales ? '${group.totalProducts} pcs' : '—',
                                        style: TextStyle(
                                          fontSize: 10,
                                          color: isSelected
                                              ? Colors.white70
                                              : hasSales
                                                  ? _primary
                                                  : Colors.grey,
                                          fontWeight: FontWeight.w600,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              );
                            },
                          ),
                        ),
                        const SizedBox(height: 16),
                      ],

                      // Grouped Sales Cards
                      ..._filteredGroups(data).map((group) {
                        return Card(
                          margin: const EdgeInsets.only(bottom: 14),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(16),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 14,
                                  vertical: 10,
                                ),
                                decoration: BoxDecoration(
                                  color: _primary.withValues(alpha: 0.08),
                                  borderRadius: const BorderRadius.vertical(
                                    top: Radius.circular(16),
                                  ),
                                ),
                                child: Row(
                                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                  children: [
                                    Row(
                                      children: [
                                        const Icon(
                                          Icons.calendar_today_rounded,
                                          size: 15,
                                          color: _primary,
                                        ),
                                        const SizedBox(width: 6),
                                        Text(
                                          group.date,
                                          style: const TextStyle(fontWeight: FontWeight.bold),
                                        ),
                                      ],
                                    ),
                                    Text(
                                      '${group.totalEntries} entries • ${group.totalProducts} products',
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
                                return Container(
                                  padding: const EdgeInsets.all(14),
                                  decoration: BoxDecoration(
                                    border: Border(
                                      top: BorderSide(color: theme.dividerColor.withValues(alpha: 0.4)),
                                    ),
                                  ),
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Row(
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
                                          if (widget.isCompanyRole || (data?.allowEmployeeEdit ?? true))
                                            IconButton(
                                              icon: const Icon(Icons.edit_outlined, size: 19),
                                              onPressed: () => _openFormSheet(existing: entry),
                                            ),
                                        ],
                                      ),
                                      Text(
                                        'Config: ${entry.configuration} • ₹${_formatPrice(entry.price)}',
                                        style: TextStyle(
                                          fontSize: 12,
                                          color: Colors.grey.shade700,
                                        ),
                                      ),
                                      const SizedBox(height: 6),
                                      Row(
                                        children: [
                                          const Icon(Icons.person_outline_rounded, size: 14, color: _primary),
                                          const SizedBox(width: 4),
                                          Expanded(
                                            child: Text(
                                              entry.customerName,
                                              style: const TextStyle(
                                                fontSize: 13,
                                                fontWeight: FontWeight.w500,
                                              ),
                                            ),
                                          ),
                                        ],
                                      ),
                                      if (entry.customerNumber.isNotEmpty) ...[
                                        const SizedBox(height: 3),
                                        Row(
                                          children: [
                                            const Icon(Icons.phone_outlined, size: 14, color: _primary),
                                            const SizedBox(width: 4),
                                            Text(
                                              entry.customerNumber,
                                              style: const TextStyle(fontSize: 12),
                                            ),
                                          ],
                                        ),
                                      ],
                                      const SizedBox(height: 3),
                                      Row(
                                        crossAxisAlignment: CrossAxisAlignment.start,
                                        children: [
                                          const Icon(Icons.location_on_outlined, size: 14, color: _primary),
                                          const SizedBox(width: 4),
                                          Expanded(
                                            child: Text(
                                              entry.customerAddress,
                                              style: TextStyle(
                                                fontSize: 12,
                                                color: Colors.grey.shade700,
                                              ),
                                            ),
                                          ),
                                        ],
                                      ),
                                    ],
                                  ),
                                );
                              }),
                            ],
                          ),
                        );
                      }),
                      if (_filteredGroups(data).isEmpty)
                        const Padding(
                          padding: EdgeInsets.symmetric(vertical: 40),
                          child: Center(
                            child: Text('No sales recorded for the selected period.'),
                          ),
                        ),
                    ],
                  ),
                ),
    );
  }

  List<SalesDateGroup> _filteredGroups(MySalesResponse? data) {
    if (data == null) return const [];
    if (_selectedDay == null) return data.groupedByDate;
    final iso = '${data.year}-${_pad2(data.month)}-${_pad2(_selectedDay!)}';
    return data.groupedByDate.where((g) => g.date == iso).toList();
  }
}

class _KpiCard extends StatelessWidget {
  final String label;
  final String value;
  final IconData icon;

  const _KpiCard({
    required this.label,
    required this.value,
    required this.icon,
  });

  @override
  Widget build(BuildContext context) {
    return Card(
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(icon, size: 18, color: const Color(0xFF0D9488)),
            const SizedBox(height: 6),
            Text(
              value,
              style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
            ),
            Text(
              label,
              style: TextStyle(fontSize: 11, color: Colors.grey.shade600),
            ),
          ],
        ),
      ),
    );
  }
}
