import 'dart:math' as math;
import 'package:flutter/material.dart';
import '../../../core/theme/celadon_colors.dart';
import '../data/superadmin_portal_service.dart';

class SuperAdminAnalyticsView extends StatefulWidget {
  final VoidCallback? onOpenDrawer;
  const SuperAdminAnalyticsView({super.key, this.onOpenDrawer});

  @override
  State<SuperAdminAnalyticsView> createState() => _SuperAdminAnalyticsViewState();
}

class _SuperAdminAnalyticsViewState extends State<SuperAdminAnalyticsView> {
  final SuperAdminPortalService _service = SuperAdminPortalService();
  int _selectedYear = DateTime.now().year < 2027 ? 2027 : DateTime.now().year;
  Map<String, dynamic>? _data;
  bool _loading = true;
  String? _error;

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
      final res = await _service.getAnalytics(_selectedYear);
      if (mounted) setState(() => _data = res);
    } catch (e) {
      if (mounted) setState(() => _error = e.toString().replaceFirst('Exception: ', ''));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  String _fmtInr(dynamic v) {
    final n = (v is num) ? v.toDouble() : double.tryParse('$v') ?? 0;
    return '₹${n.toStringAsFixed(n % 1 == 0 ? 0 : 2)}';
  }

  @override
  Widget build(BuildContext context) {
    final years = (_data?['availableYears'] as List?)?.map((e) => int.tryParse('$e') ?? 2027).toList() ??
        [2027];
    if (!years.contains(_selectedYear)) years.add(_selectedYear);
    years.sort();

    final empMonths = (_data?['employeeGrowth'] as List? ?? [])
        .map((e) => Map<String, dynamic>.from(e as Map))
        .toList();
    final revMeta = (_data?['revenueAnalytics'] as Map?) ?? {};
    final revMonths = (revMeta['months'] as List? ?? [])
        .map((e) => Map<String, dynamic>.from(e as Map))
        .toList();
    final catMeta = (_data?['companyCategories'] as Map?) ?? {};
    final categories = (catMeta['categories'] as List? ?? [])
        .map((e) => Map<String, dynamic>.from(e as Map))
        .toList();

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
          'Analytics',
          style: TextStyle(color: CeladonColors.textPrimary, fontWeight: FontWeight.w700, fontSize: 18),
        ),
        actions: [
          Padding(
            padding: const EdgeInsets.only(right: 12),
            child: DropdownButtonHideUnderline(
              child: DropdownButton<int>(
                value: _selectedYear,
                items: years
                    .map((y) => DropdownMenuItem<int>(
                          value: y,
                          child: Text('$y', style: const TextStyle(fontWeight: FontWeight.w700, color: CeladonColors.primaryDark)),
                        ))
                    .toList(),
                onChanged: (y) {
                  if (y != null) {
                    setState(() => _selectedYear = y);
                    _load();
                  }
                },
              ),
            ),
          ),
        ],
      ),
      body: _loading && _data == null
          ? const Center(child: CircularProgressIndicator(color: CeladonColors.primary))
          : _error != null && _data == null
              ? Center(child: Text(_error!, style: const TextStyle(color: CeladonColors.error)))
              : RefreshIndicator(
                  color: CeladonColors.primary,
                  onRefresh: _load,
                  child: ListView(
                    padding: const EdgeInsets.all(16),
                    children: [
                      // A. User Growth Analytics
                      _chartCard(
                        title: 'Employee Growth ($_selectedYear)',
                        subtitle: 'Cumulative employees vs monthly new registrations (from Jan 2027, owners excluded)',
                        points: empMonths.map((m) => (m['totalEmployees'] as num? ?? 0).toDouble()).toList(),
                        secondaryPoints: empMonths.map((m) => (m['newEmployees'] as num? ?? 0).toDouble()).toList(),
                        labels: empMonths.map((m) => (m['shortLabel'] ?? '').toString()).toList(),
                        primaryColor: CeladonColors.primary,
                        secondaryColor: CeladonColors.info,
                        footer: empMonths.isEmpty
                            ? ''
                            : 'End of $_selectedYear: ${empMonths.last['totalEmployees'] ?? 0} employees',
                      ),
                      const SizedBox(height: 14),

                      // B. Revenue Analytics
                      _chartCard(
                        title: 'Subscription Revenue ($_selectedYear)',
                        subtitle: 'Monthly net revenue (verified payments minus refunds)',
                        points: revMonths.map((m) => (m['revenue'] as num? ?? 0).toDouble()).toList(),
                        labels: revMonths.map((m) => (m['shortLabel'] ?? '').toString()).toList(),
                        primaryColor: CeladonColors.primaryDark,
                        footer:
                            'Annual: ${_fmtInr(revMeta['totalAnnualRevenue'] ?? 0)} · Peak: ${(revMeta['highestMonth'] as Map?)?['label'] ?? '—'}',
                      ),
                      const SizedBox(height: 14),

                      // C. Company Category Analytics
                      Container(
                        padding: const EdgeInsets.all(16),
                        decoration: BoxDecoration(
                          color: Colors.white,
                          borderRadius: BorderRadius.circular(18),
                          border: Border.all(color: CeladonColors.border),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Company Categories (${catMeta['totalCompanies'] ?? 0} companies)',
                              style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15, color: CeladonColors.textPrimary),
                            ),
                            const SizedBox(height: 12),
                            if (categories.isEmpty)
                              const Text('No registered companies yet.', style: TextStyle(color: CeladonColors.textMuted))
                            else
                              ...categories.map((c) {
                                final pct = (c['percentage'] as num? ?? 0).toDouble();
                                return Padding(
                                  padding: const EdgeInsets.only(bottom: 10),
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Row(
                                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                        children: [
                                          Text('${c['category']}', style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600)),
                                          Text('${c['count']} (${pct.toStringAsFixed(1)}%)', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: CeladonColors.primaryDark)),
                                        ],
                                      ),
                                      const SizedBox(height: 4),
                                      ClipRRect(
                                        borderRadius: BorderRadius.circular(6),
                                        child: LinearProgressIndicator(
                                          value: (pct / 100).clamp(0.0, 1.0),
                                          minHeight: 7,
                                          backgroundColor: CeladonColors.softMint,
                                          color: CeladonColors.primary,
                                        ),
                                      ),
                                    ],
                                  ),
                                );
                              }),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
    );
  }

  Widget _chartCard({
    required String title,
    required String subtitle,
    required List<double> points,
    List<double>? secondaryPoints,
    required List<String> labels,
    required Color primaryColor,
    Color? secondaryColor,
    required String footer,
  }) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: CeladonColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(title, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15, color: CeladonColors.textPrimary)),
          const SizedBox(height: 2),
          Text(subtitle, style: const TextStyle(fontSize: 11, color: CeladonColors.textMuted)),
          const SizedBox(height: 14),
          SizedBox(
            height: 170,
            width: double.infinity,
            child: points.isEmpty
                ? const Center(child: Text('No data'))
                : CustomPaint(
                    painter: _LineChartPainter(
                      primary: points,
                      secondary: secondaryPoints,
                      labels: labels,
                      primaryColor: primaryColor,
                      secondaryColor: secondaryColor ?? CeladonColors.info,
                    ),
                  ),
          ),
          if (footer.isNotEmpty) ...[
            const SizedBox(height: 8),
            Text(footer, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: CeladonColors.primaryDark)),
          ],
        ],
      ),
    );
  }
}

class _LineChartPainter extends CustomPainter {
  final List<double> primary;
  final List<double>? secondary;
  final List<String> labels;
  final Color primaryColor;
  final Color secondaryColor;

  _LineChartPainter({
    required this.primary,
    this.secondary,
    required this.labels,
    required this.primaryColor,
    required this.secondaryColor,
  });

  @override
  void paint(Canvas canvas, Size size) {
    if (primary.isEmpty) return;
    const bottomPad = 22.0;
    const topPad = 10.0;
    final chartH = size.height - bottomPad - topPad;
    final chartW = size.width;

    double maxVal = primary.fold<double>(0, math.max);
    if (secondary != null) {
      maxVal = math.max(maxVal, secondary!.fold<double>(0, math.max));
    }
    if (maxVal <= 0) maxVal = 1;

    final gridPaint = Paint()
      ..color = const Color(0xFFE4ECE8)
      ..strokeWidth = 1;
    for (int i = 0; i <= 3; i++) {
      final y = topPad + chartH * (i / 3);
      canvas.drawLine(Offset(0, y), Offset(chartW, y), gridPaint);
    }

    void drawSeries(List<double> vals, Color color) {
      final path = Path();
      final linePaint = Paint()
        ..color = color
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2.4;
      final dotPaint = Paint()..color = color;
      final stepX = vals.length > 1 ? chartW / (vals.length - 1) : chartW;
      for (int i = 0; i < vals.length; i++) {
        final x = vals.length > 1 ? i * stepX : chartW / 2;
        final y = topPad + chartH - ((vals[i] / maxVal) * chartH);
        if (i == 0) path.moveTo(x, y);
        else path.lineTo(x, y);
        canvas.drawCircle(Offset(x, y), 3, dotPaint);
      }
      canvas.drawPath(path, linePaint);
    }

    drawSeries(primary, primaryColor);
    if (secondary != null && secondary!.isNotEmpty) {
      drawSeries(secondary!, secondaryColor);
    }

    final stepX = labels.length > 1 ? chartW / (labels.length - 1) : chartW;
    for (int i = 0; i < labels.length; i++) {
      if (i % 2 != 0 && labels.length > 8) continue;
      final tp = TextPainter(
        text: TextSpan(text: labels[i], style: const TextStyle(color: Color(0xFF6B7B74), fontSize: 9)),
        textDirection: TextDirection.ltr,
      )..layout();
      final x = (i * stepX) - (tp.width / 2);
      tp.paint(canvas, Offset(x.clamp(0.0, chartW - tp.width), size.height - 16));
    }
  }

  @override
  bool shouldRepaint(covariant _LineChartPainter old) =>
      old.primary != primary || old.secondary != secondary;
}
