import 'dart:async';
import 'package:flutter/material.dart';
import '../../../app/app_config.dart';
import '../../../core/theme/celadon_colors.dart';
import '../data/superadmin_portal_service.dart';

class SuperAdminCompaniesView extends StatefulWidget {
  final VoidCallback? onOpenDrawer;
  final String? initialCompanyId;

  const SuperAdminCompaniesView({
    super.key,
    this.onOpenDrawer,
    this.initialCompanyId,
  });

  @override
  State<SuperAdminCompaniesView> createState() => _SuperAdminCompaniesViewState();
}

class _SuperAdminCompaniesViewState extends State<SuperAdminCompaniesView> {
  final SuperAdminPortalService _service = SuperAdminPortalService();
  final TextEditingController _searchCtrl = TextEditingController();
  final ScrollController _scrollCtrl = ScrollController();
  Timer? _debounce;

  List<Map<String, dynamic>> _companies = [];
  String _planFilter = 'all';
  bool _loading = true;
  bool _loadingMore = false;
  bool _hasMore = true;
  int _page = 1;
  static const int _pageSize = 25;
  String? _error;

  static const _filterOptions = <Map<String, String>>[
    {'value': 'all', 'label': 'All Companies'},
    {'value': 'trial', 'label': 'Free Trial'},
    {'value': 'monthly', 'label': 'Monthly'},
    {'value': 'yearly', 'label': 'One Year'},
    {'value': 'three_year', 'label': 'Three Years'},
  ];

  @override
  void initState() {
    super.initState();
    _scrollCtrl.addListener(_onScroll);
    _loadCompanies();
    if (widget.initialCompanyId != null && widget.initialCompanyId!.isNotEmpty) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _openDetail(widget.initialCompanyId!);
      });
    }
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _scrollCtrl.removeListener(_onScroll);
    _scrollCtrl.dispose();
    _searchCtrl.dispose();
    super.dispose();
  }

  void _onScroll() {
    if (!_scrollCtrl.hasClients || _loading || _loadingMore || !_hasMore) return;
    if (_scrollCtrl.position.pixels >= _scrollCtrl.position.maxScrollExtent - 200) {
      _loadCompanies(loadMore: true);
    }
  }

  Future<void> _loadCompanies({bool loadMore = false}) async {
    if (loadMore) {
      if (_loadingMore || !_hasMore) return;
      setState(() => _loadingMore = true);
    } else {
      setState(() {
        _loading = true;
        _error = null;
        _page = 1;
        _hasMore = true;
      });
    }
    try {
      final targetPage = loadMore ? _page + 1 : 1;
      final res = await _service.getCompaniesDirectory(
        q: _searchCtrl.text.trim(),
        plan: _planFilter,
        page: targetPage,
        limit: _pageSize,
      );
      final list = (res['companies'] as List? ?? [])
          .map((e) => Map<String, dynamic>.from(e as Map))
          .toList();
      final totalPages = (res['totalPages'] as num?)?.toInt();
      if (mounted) {
        setState(() {
          if (loadMore) {
            _companies.addAll(list);
          } else {
            _companies = list;
          }
          _page = targetPage;
          _hasMore = totalPages != null
              ? targetPage < totalPages
              : list.length >= _pageSize;
        });
      }
    } catch (e) {
      if (mounted) setState(() => _error = e.toString().replaceFirst('Exception: ', ''));
    } finally {
      if (mounted) {
        setState(() {
          _loading = false;
          _loadingMore = false;
        });
      }
    }
  }

  String _resolveLogoUrl(dynamic rawLogo) {
    final s = (rawLogo ?? '').toString().trim();
    if (s.isEmpty) return '';
    if (s.startsWith('http://') || s.startsWith('https://')) return s;
    final cleanPath = s.startsWith('/') ? s : '/$s';
    return '${AppConfig.activeBaseUrl}$cleanPath';
  }

  void _onSearchChanged(String _) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 280), _loadCompanies);
  }

  Future<void> _openDetail(String companyId) async {
    final changed = await Navigator.of(context).push<bool>(
      MaterialPageRoute(
        builder: (_) => _CompanyDetailScreen(companyId: companyId),
      ),
    );
    if (changed == true && mounted) {
      _loadCompanies();
    }
  }

  Future<void> _openAuditHistory() async {
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) => FutureBuilder<Map<String, dynamic>>(
        future: _service.getDeletionAuditHistory(limit: 50),
        builder: (ctx, snap) {
          final items = (snap.data?['items'] as List? ?? [])
              .map((e) => Map<String, dynamic>.from(e as Map))
              .toList();
          return DraggableScrollableSheet(
            expand: false,
            initialChildSize: 0.7,
            maxChildSize: 0.9,
            builder: (_, ctrl) => Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Deletion Audit History',
                    style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: CeladonColors.textPrimary),
                  ),
                  const SizedBox(height: 10),
                  Expanded(
                    child: snap.connectionState == ConnectionState.waiting
                        ? const Center(child: CircularProgressIndicator(color: CeladonColors.primary))
                        : snap.hasError
                            ? Center(child: Text('${snap.error}', style: const TextStyle(color: CeladonColors.error)))
                            : items.isEmpty
                                ? const Center(child: Text('No deletion audit records yet.'))
                                : ListView.separated(
                                    controller: ctrl,
                                    itemCount: items.length,
                                    separatorBuilder: (_, __) => const SizedBox(height: 8),
                                    itemBuilder: (_, idx) {
                                      final it = items[idx];
                                      final isCompanyDel = it['actionType'] == 'company_delete';
                                      return Container(
                                        padding: const EdgeInsets.all(12),
                                        decoration: BoxDecoration(
                                          color: CeladonColors.background,
                                          borderRadius: BorderRadius.circular(14),
                                          border: Border.all(color: CeladonColors.border),
                                        ),
                                        child: Column(
                                          crossAxisAlignment: CrossAxisAlignment.start,
                                          children: [
                                            Row(
                                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                              children: [
                                                Text(
                                                  isCompanyDel ? 'COMPANY DELETED' : 'EMPLOYEE REMOVED',
                                                  style: TextStyle(
                                                    fontSize: 10.5,
                                                    fontWeight: FontWeight.w800,
                                                    color: isCompanyDel ? CeladonColors.error : const Color(0xFFB45309),
                                                  ),
                                                ),
                                                Text(_fmtDate(it['createdAt']), style: const TextStyle(fontSize: 11, color: CeladonColors.textMuted)),
                                              ],
                                            ),
                                            const SizedBox(height: 4),
                                            Text(
                                              '${it['companyName'] ?? it['companyId']}${it['employeeName'] != null ? ' · ${it['employeeName']} (${it['employeeId']})' : ''}',
                                              style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
                                            ),
                                            if ((it['reason'] ?? '').toString().isNotEmpty)
                                              Text('Reason: ${it['reason']}', style: const TextStyle(fontSize: 12, color: CeladonColors.textSecondary)),
                                            Text('By: ${it['initiatedBy']} (${it['initiatedRole']})', style: const TextStyle(fontSize: 11, color: CeladonColors.textMuted)),
                                          ],
                                        ),
                                      );
                                    },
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

  String _fmtDate(dynamic val) {
    if (val == null) return '—';
    final d = DateTime.tryParse(val.toString())?.toLocal();
    if (d == null) return '—';
    const m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return '${d.day.toString().padLeft(2, '0')} ${m[d.month - 1]} ${d.year}';
  }

  @override
  Widget build(BuildContext context) {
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
          'Companies',
          style: TextStyle(color: CeladonColors.textPrimary, fontWeight: FontWeight.w700, fontSize: 18),
        ),
        actions: [
          IconButton(
            icon: const Icon(Icons.history_rounded, color: CeladonColors.primary),
            tooltip: 'Deletion Audit History',
            onPressed: _openAuditHistory,
          ),
          IconButton(
            icon: const Icon(Icons.refresh_rounded, color: CeladonColors.primary),
            onPressed: _loadCompanies,
          ),
        ],
      ),
      body: Column(
        children: [
          Container(
            color: Colors.white,
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 12),
            child: Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _searchCtrl,
                    onChanged: _onSearchChanged,
                    style: const TextStyle(color: CeladonColors.textPrimary, fontSize: 14),
                    decoration: InputDecoration(
                      hintText: 'Search company, owner, email...',
                      hintStyle: const TextStyle(color: CeladonColors.textMuted, fontSize: 13),
                      prefixIcon: const Icon(Icons.search_rounded, color: CeladonColors.primary, size: 20),
                      filled: true,
                      fillColor: CeladonColors.background,
                      contentPadding: const EdgeInsets.symmetric(vertical: 10, horizontal: 12),
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(14),
                        borderSide: const BorderSide(color: CeladonColors.border),
                      ),
                      enabledBorder: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(14),
                        borderSide: const BorderSide(color: CeladonColors.border),
                      ),
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                PopupMenuButton<String>(
                  initialValue: _planFilter,
                  onSelected: (val) {
                    setState(() => _planFilter = val);
                    _loadCompanies();
                  },
                  itemBuilder: (_) => _filterOptions
                      .map((o) => PopupMenuItem<String>(
                            value: o['value']!,
                            child: Text(o['label']!),
                          ))
                      .toList(),
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 11),
                    decoration: BoxDecoration(
                      color: _planFilter == 'all' ? CeladonColors.background : CeladonColors.softMint,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(
                        color: _planFilter == 'all' ? CeladonColors.border : CeladonColors.primary,
                      ),
                    ),
                    child: const Icon(Icons.filter_list_rounded, color: CeladonColors.primary, size: 20),
                  ),
                ),
              ],
            ),
          ),
          if (_planFilter != 'all')
            Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
              color: CeladonColors.softMint,
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    'Filter: ${_filterOptions.firstWhere((e) => e['value'] == _planFilter)['label']}',
                    style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: CeladonColors.primaryDark),
                  ),
                  GestureDetector(
                    onTap: () {
                      setState(() => _planFilter = 'all');
                      _loadCompanies();
                    },
                    child: const Text('Clear', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: CeladonColors.primary)),
                  ),
                ],
              ),
            ),
          Expanded(
            child: _loading && _companies.isEmpty
                ? const Center(child: CircularProgressIndicator(color: CeladonColors.primary))
                : _error != null && _companies.isEmpty
                    ? Center(
                        child: Padding(
                          padding: const EdgeInsets.all(24),
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Text(_error!, textAlign: TextAlign.center, style: const TextStyle(color: CeladonColors.error)),
                              const SizedBox(height: 12),
                              ElevatedButton(onPressed: _loadCompanies, child: const Text('Retry')),
                            ],
                          ),
                        ),
                      )
                    : _companies.isEmpty
                        ? const Center(
                            child: Text('No companies matched your filters.', style: TextStyle(color: CeladonColors.textMuted)),
                          )
                        : RefreshIndicator(
                            color: CeladonColors.primary,
                            onRefresh: _loadCompanies,
                            child: ListView.separated(
                              controller: _scrollCtrl,
                              padding: const EdgeInsets.all(16),
                              itemCount: _companies.length + (_loadingMore ? 1 : 0),
                              separatorBuilder: (_, __) => const SizedBox(height: 12),
                              itemBuilder: (_, idx) {
                                if (idx >= _companies.length) {
                                  return const Padding(
                                    padding: EdgeInsets.symmetric(vertical: 16),
                                    child: Center(child: CircularProgressIndicator(color: CeladonColors.primary)),
                                  );
                                }
                                final c = _companies[idx];
                                final logoUrl = _resolveLogoUrl(c['logo']);
                                return InkWell(
                                  onTap: () => _openDetail((c['companyId'] ?? '').toString()),
                                  borderRadius: BorderRadius.circular(18),
                                  child: Container(
                                    padding: const EdgeInsets.all(16),
                                    decoration: BoxDecoration(
                                      color: Colors.white,
                                      borderRadius: BorderRadius.circular(18),
                                      border: Border.all(color: CeladonColors.border),
                                      boxShadow: [
                                        BoxShadow(
                                          color: Colors.black.withValues(alpha: 0.03),
                                          blurRadius: 10,
                                          offset: const Offset(0, 3),
                                        ),
                                      ],
                                    ),
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Row(
                                          children: [
                                            Container(
                                              width: 42,
                                              height: 42,
                                              clipBehavior: Clip.antiAlias,
                                              decoration: BoxDecoration(
                                                color: CeladonColors.softMint,
                                                borderRadius: BorderRadius.circular(12),
                                              ),
                                              child: logoUrl.isNotEmpty
                                                  ? Image.network(
                                                      logoUrl,
                                                      fit: BoxFit.cover,
                                                      errorBuilder: (_, __, ___) => const Icon(
                                                        Icons.business_rounded,
                                                        color: CeladonColors.primary,
                                                      ),
                                                    )
                                                  : const Icon(Icons.business_rounded, color: CeladonColors.primary),
                                            ),
                                            const SizedBox(width: 12),
                                            Expanded(
                                              child: Column(
                                                crossAxisAlignment: CrossAxisAlignment.start,
                                                children: [
                                                  Text(
                                                    (c['companyName'] ?? '').toString(),
                                                    maxLines: 1,
                                                    overflow: TextOverflow.ellipsis,
                                                    style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15, color: CeladonColors.textPrimary),
                                                  ),
                                                  Text(
                                                    'Owner: ${c['ownerName'] ?? '—'} · ${c['category'] ?? 'Uncategorized'}',
                                                    maxLines: 1,
                                                    overflow: TextOverflow.ellipsis,
                                                    style: const TextStyle(fontSize: 12, color: CeladonColors.textMuted),
                                                  ),
                                                ],
                                              ),
                                            ),
                                            Container(
                                              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                              decoration: BoxDecoration(
                                                color: CeladonColors.softMint,
                                                borderRadius: BorderRadius.circular(20),
                                              ),
                                              child: Text(
                                                (c['activePlanName'] ?? 'Not Activated').toString(),
                                                style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: CeladonColors.primaryDark),
                                              ),
                                            ),
                                          ],
                                        ),
                                        const SizedBox(height: 10),
                                        Wrap(
                                          spacing: 14,
                                          runSpacing: 4,
                                          children: [
                                            Text('Employees: ${c['employeeCount'] ?? 0}', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: CeladonColors.primary)),
                                            Text('Email: ${(c['email'] ?? '').toString().isEmpty ? '—' : c['email']}', style: const TextStyle(fontSize: 12, color: CeladonColors.textSecondary)),
                                            Text('Mobile: ${(c['phoneNumber'] ?? '').toString().isEmpty ? '—' : c['phoneNumber']}', style: const TextStyle(fontSize: 12, color: CeladonColors.textSecondary)),
                                          ],
                                        ),
                                        const SizedBox(height: 6),
                                        Row(
                                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                          children: [
                                            Text(
                                              'Start: ${_fmtDate(c['currentPeriodStart'])} · Expiry: ${_fmtDate(c['currentPeriodEnd'])}',
                                              style: const TextStyle(fontSize: 11, color: CeladonColors.textMuted),
                                            ),
                                            Text(
                                              'Reg: ${_fmtDate(c['createdAt'])}',
                                              style: const TextStyle(fontSize: 11, color: CeladonColors.textMuted),
                                            ),
                                          ],
                                        ),
                                      ],
                                    ),
                                  ),
                                );
                              },
                            ),
                          ),
          ),
        ],
      ),
    );
  }
}

class _CompanyDetailScreen extends StatefulWidget {
  final String companyId;
  const _CompanyDetailScreen({required this.companyId});

  @override
  State<_CompanyDetailScreen> createState() => _CompanyDetailScreenState();
}

class _CompanyDetailScreenState extends State<_CompanyDetailScreen> {
  final SuperAdminPortalService _service = SuperAdminPortalService();
  final TextEditingController _empCtrl = TextEditingController();
  Timer? _debounce;
  Map<String, dynamic>? _detail;
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _empCtrl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await _service.getCompanyDetail(
        widget.companyId,
        employeeSearch: _empCtrl.text.trim(),
      );
      if (mounted) setState(() => _detail = res);
    } catch (e) {
      if (mounted) setState(() => _error = e.toString().replaceFirst('Exception: ', ''));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  String _fmtDate(dynamic val) {
    if (val == null) return '—';
    final d = DateTime.tryParse(val.toString())?.toLocal();
    if (d == null) return '—';
    return '${d.day.toString().padLeft(2, '0')}/${d.month.toString().padLeft(2, '0')}/${d.year}';
  }

  @override
  Widget build(BuildContext context) {
    final comp = _detail?['company'] as Map<String, dynamic>?;
    final owner = _detail?['owner'] as Map<String, dynamic>?;
    final sub = _detail?['subscription'] as Map<String, dynamic>?;
    final employees = (_detail?['employees'] as List? ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) Navigator.of(context).pop(_mutating);
      },
      child: Scaffold(
      backgroundColor: CeladonColors.background,
      appBar: AppBar(
        backgroundColor: Colors.white,
        elevation: 0,
        iconTheme: const IconThemeData(color: CeladonColors.textPrimary),
        title: Text(
          comp?['name']?.toString() ?? 'Company Details',
          style: const TextStyle(color: CeladonColors.textPrimary, fontWeight: FontWeight.w700, fontSize: 17),
        ),
        actions: [
          if (comp != null)
            IconButton(
              icon: const Icon(Icons.delete_forever_rounded, color: Color(0xFFD94B4B)),
              tooltip: 'Delete Company',
              onPressed: () => _confirmDeleteCompany(comp, owner, sub),
            ),
        ],
      ),
      body: _loading && _detail == null
          ? const Center(child: CircularProgressIndicator(color: CeladonColors.primary))
          : _error != null && _detail == null
              ? Center(child: Text(_error!, style: const TextStyle(color: CeladonColors.error)))
              : ListView(
                  padding: const EdgeInsets.all(16),
                  children: [
                    _sectionCard('Company & Owner Information', [
                      _kv('Company', comp?['name']),
                      _kv('Category', comp?['category']),
                      _kv('Owner', owner?['name']),
                      _kv('Owner Email', owner?['email']),
                      _kv('Company Email', comp?['email']),
                      _kv('Phone', comp?['phoneNumber']),
                      _kv('Registered', _fmtDate(comp?['createdAt'])),
                      _kv('Active Employees', '${_detail?['employeeCount'] ?? 0}'),
                    ]),
                    const SizedBox(height: 12),
                    _sectionCard('Subscription Overview', [
                      _kv('Plan', sub?['activePlanName'] ?? 'Not Activated'),
                      _kv('Status', (sub?['status'] ?? 'none').toString().toUpperCase()),
                      _kv('Start Date', _fmtDate(sub?['currentPeriodStart'])),
                      _kv('Expiry Date', _fmtDate(sub?['currentPeriodEnd'])),
                    ]),
                    const SizedBox(height: 16),
                    Text(
                      'Employees (${employees.length})',
                      style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: CeladonColors.textPrimary),
                    ),
                    const SizedBox(height: 8),
                    TextField(
                      controller: _empCtrl,
                      onChanged: (_) {
                        _debounce?.cancel();
                        _debounce = Timer(const Duration(milliseconds: 250), _load);
                      },
                      style: const TextStyle(color: CeladonColors.textPrimary, fontSize: 14),
                      decoration: InputDecoration(
                        hintText: 'Search employees in this company...',
                        prefixIcon: const Icon(Icons.search_rounded, color: CeladonColors.primary),
                        filled: true,
                        fillColor: Colors.white,
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(14),
                          borderSide: const BorderSide(color: CeladonColors.border),
                        ),
                      ),
                    ),
                    const SizedBox(height: 10),
                    if (employees.isEmpty)
                      const Padding(
                        padding: EdgeInsets.all(24),
                        child: Center(child: Text('No employees found for this company.', style: TextStyle(color: CeladonColors.textMuted))),
                      )
                    else
                      ...employees.map((e) => Container(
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
                                        (e['name'] ?? '').toString(),
                                        style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14, color: CeladonColors.textPrimary),
                                      ),
                                    ),
                                      Text(
                                        (e['status'] ?? 'active').toString().toUpperCase(),
                                        style: TextStyle(
                                          fontSize: 10,
                                          fontWeight: FontWeight.w700,
                                          color: e['status'] == 'active' ? CeladonColors.primary : CeladonColors.textMuted,
                                        ),
                                      ),
                                      const SizedBox(width: 6),
                                      IconButton(
                                        padding: EdgeInsets.zero,
                                        constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
                                        icon: const Icon(Icons.person_remove_outlined, size: 18, color: Color(0xFFD94B4B)),
                                        tooltip: 'Remove Employee',
                                        onPressed: () => _confirmRemoveEmployee(e, comp),
                                      ),
                                    ],
                                  ),
                                const SizedBox(height: 4),
                                Text('Username: ${e['username'] ?? e['userId'] ?? '—'}', style: const TextStyle(fontSize: 12, color: CeladonColors.textSecondary)),
                                Text('Email: ${(e['email'] ?? '').toString().isEmpty ? '—' : e['email']}', style: const TextStyle(fontSize: 12, color: CeladonColors.textSecondary)),
                                Text('Mobile: ${(e['phone'] ?? '').toString().isEmpty ? '—' : e['phone']}', style: const TextStyle(fontSize: 12, color: CeladonColors.textSecondary)),
                                Text(
                                  'Role: ${[e['designation'], e['department']].where((v) => v != null && v.toString().isNotEmpty).join(' · ').isEmpty ? 'Employee' : [e['designation'], e['department']].where((v) => v != null && v.toString().isNotEmpty).join(' · ')}',
                                  style: const TextStyle(fontSize: 12, color: CeladonColors.textMuted),
                                ),
                              ],
                            ),
                          )),
                  ],
                ),
      ),
    );
  }

  bool _mutating = false;

  Future<void> _confirmDeleteCompany(
    Map<String, dynamic> comp,
    Map<String, dynamic>? owner,
    Map<String, dynamic>? sub,
  ) async {
    final compName = (comp['name'] ?? '').toString();
    final confirmCtrl = TextEditingController();
    String? errMsg;
    bool deleting = false;

    final deleted = await showDialog<bool>(
      context: context,
      barrierDismissible: false,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlgState) => AlertDialog(
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
          title: const Row(
            children: [
              Icon(Icons.warning_amber_rounded, color: Color(0xFFD94B4B)),
              SizedBox(width: 8),
              Expanded(child: Text('Delete Company', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800))),
            ],
          ),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Company: $compName', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13)),
                Text('Owner: ${owner?['name'] ?? comp['ownerName'] ?? '—'}', style: const TextStyle(fontSize: 12.5)),
                Text('Total Employees: ${_detail?['employeeCount'] ?? 0}', style: const TextStyle(fontSize: 12.5)),
                Text('Plan: ${sub?['activePlanName'] ?? 'Not Activated'}', style: const TextStyle(fontSize: 12.5)),
                const SizedBox(height: 10),
                const Text(
                  'Warning: This permanently deletes the company, all employee accounts, attendance, leaves, tasks, projects, messages, and company-owned media. Financial/tax records are preserved for compliance.',
                  style: TextStyle(fontSize: 12, color: Color(0xFFB42318), height: 1.4),
                ),
                const SizedBox(height: 12),
                Text('Type "$compName" to confirm:', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                const SizedBox(height: 6),
                TextField(
                  controller: confirmCtrl,
                  onChanged: (_) => setDlgState(() => errMsg = null),
                  decoration: InputDecoration(
                    hintText: compName,
                    isDense: true,
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(10)),
                  ),
                ),
                if (errMsg != null) ...[
                  const SizedBox(height: 6),
                  Text(errMsg!, style: const TextStyle(color: Color(0xFFD94B4B), fontSize: 12)),
                ],
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: deleting ? null : () => Navigator.of(ctx).pop(false),
              child: const Text('Cancel'),
            ),
            ElevatedButton(
              onPressed: deleting
                  ? null
                  : () async {
                      if (confirmCtrl.text.trim().toLowerCase() != compName.trim().toLowerCase()) {
                        setDlgState(() => errMsg = 'Please enter the exact company name.');
                        return;
                      }
                      setDlgState(() {
                        deleting = true;
                        errMsg = null;
                      });
                      try {
                        await _service.deleteCompany(
                          widget.companyId,
                          confirmationName: confirmCtrl.text.trim(),
                        );
                        if (ctx.mounted) Navigator.of(ctx).pop(true);
                      } catch (e) {
                        setDlgState(() {
                          deleting = false;
                          errMsg = e.toString().replaceFirst('Exception: ', '');
                        });
                      }
                    },
              style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFFD94B4B), foregroundColor: Colors.white),
              child: Text(deleting ? 'Deleting...' : 'Permanently Delete Company'),
            ),
          ],
        ),
      ),
    );
    confirmCtrl.dispose();
    if (deleted == true && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(backgroundColor: CeladonColors.primary, content: Text('Company "$compName" permanently deleted.')),
      );
      Navigator.of(context).pop(true);
    }
  }

  Future<void> _confirmRemoveEmployee(Map<String, dynamic> emp, Map<String, dynamic>? comp) async {
    final empId = (emp['id'] ?? emp['userId'] ?? '').toString();
    final empName = (emp['name'] ?? emp['username'] ?? empId).toString();
    const presets = [
      'Employment terminated',
      'Employee resignation',
      'Duplicate employee account',
      'Account created incorrectly',
      'Other administrative reason',
    ];
    String selectedPreset = presets.first;
    final customCtrl = TextEditingController();
    String? errMsg;
    bool removing = false;

    final removed = await showDialog<bool>(
      context: context,
      barrierDismissible: false,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlgState) => AlertDialog(
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
          title: const Row(
            children: [
              Icon(Icons.person_remove_rounded, color: Color(0xFFD94B4B)),
              SizedBox(width: 8),
              Expanded(child: Text('Remove Employee', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800))),
            ],
          ),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Employee: $empName', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13)),
                Text('ID: $empId', style: const TextStyle(fontSize: 12)),
                Text('Company: ${comp?['name'] ?? '—'}', style: const TextStyle(fontSize: 12)),
                Text(
                  'Role: ${[emp['designation'], emp['department']].where((v) => v != null && v.toString().isNotEmpty).join(' · ')}',
                  style: const TextStyle(fontSize: 12),
                ),
                const SizedBox(height: 12),
                const Text('Removal Reason *', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                const SizedBox(height: 6),
                DropdownButtonFormField<String>(
                  initialValue: selectedPreset,
                  isExpanded: true,
                  decoration: InputDecoration(
                    isDense: true,
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(10)),
                  ),
                  items: presets.map((p) => DropdownMenuItem(value: p, child: Text(p, overflow: TextOverflow.ellipsis))).toList(),
                  onChanged: (v) {
                    if (v != null) setDlgState(() => selectedPreset = v);
                  },
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: customCtrl,
                  maxLines: 2,
                  decoration: InputDecoration(
                    labelText: selectedPreset == 'Other administrative reason' ? 'Custom Reason (Required) *' : 'Additional Details (Optional)',
                    isDense: true,
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(10)),
                  ),
                ),
                if (errMsg != null) ...[
                  const SizedBox(height: 6),
                  Text(errMsg!, style: const TextStyle(color: Color(0xFFD94B4B), fontSize: 12)),
                ],
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: removing ? null : () => Navigator.of(ctx).pop(false),
              child: const Text('Cancel'),
            ),
            ElevatedButton(
              onPressed: removing
                  ? null
                  : () async {
                      final reason = selectedPreset == 'Other administrative reason'
                          ? customCtrl.text.trim()
                          : (customCtrl.text.trim().isNotEmpty ? customCtrl.text.trim() : selectedPreset);
                      if (reason.length < 3) {
                        setDlgState(() => errMsg = 'Removal reason is mandatory (min 3 characters).');
                        return;
                      }
                      setDlgState(() {
                        removing = true;
                        errMsg = null;
                      });
                      try {
                        await _service.removeEmployee(widget.companyId, empId, reason: reason);
                        if (ctx.mounted) Navigator.of(ctx).pop(true);
                      } catch (e) {
                        setDlgState(() {
                          removing = false;
                          errMsg = e.toString().replaceFirst('Exception: ', '');
                        });
                      }
                    },
              style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFFD94B4B), foregroundColor: Colors.white),
              child: Text(removing ? 'Removing...' : 'Confirm Employee Removal'),
            ),
          ],
        ),
      ),
    );
    customCtrl.dispose();
    if (removed == true && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(backgroundColor: CeladonColors.primary, content: Text('Removed "$empName" and notified company owner.')),
      );
      await _load();
      if (mounted) setState(() => _mutating = true);
    }
  }

  Widget _sectionCard(String title, List<Widget> children) {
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
          Text(title, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14, color: CeladonColors.textPrimary)),
          const Divider(height: 16),
          ...children,
        ],
      ),
    );
  }

  Widget _kv(String k, dynamic v) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(k, style: const TextStyle(fontSize: 12, color: CeladonColors.textMuted)),
          const SizedBox(width: 12),
          Flexible(
            child: Text(
              (v ?? '—').toString().isEmpty ? '—' : (v ?? '—').toString(),
              textAlign: TextAlign.right,
              style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: CeladonColors.textPrimary),
            ),
          ),
        ],
      ),
    );
  }
}
