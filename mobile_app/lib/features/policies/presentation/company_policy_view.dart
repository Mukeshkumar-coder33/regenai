import 'package:flutter/material.dart';
import '../../../core/theme/celadon_colors.dart';
import '../../../core/widgets/regen_page_header.dart';
import '../data/policy_service.dart';

class CompanyPolicyView extends StatefulWidget {
  final bool isOwner;
  final String? initialPolicyId;
  final VoidCallback? onBack;

  const CompanyPolicyView({
    super.key,
    required this.isOwner,
    this.initialPolicyId,
    this.onBack,
  });

  @override
  State<CompanyPolicyView> createState() => _CompanyPolicyViewState();
}

class _CompanyPolicyViewState extends State<CompanyPolicyView> {
  final PolicyService _service = PolicyService();
  bool _isLoading = true;
  bool _isDownloading = false;
  String? _error;
  String _companyName = 'Company';
  List<CompanyPolicyRecord> _policies = [];
  Map<String, dynamic>? _lastDownloadedPdf;
  bool _openedInitial = false;

  @override
  void initState() {
    super.initState();
    _loadPolicies();
  }

  Future<void> _loadPolicies() async {
    setState(() {
      _isLoading = true;
      _error = null;
    });
    try {
      final result = widget.isOwner
          ? await _service.getCompanyPolicies()
          : await _service.getPublishedPolicies();
      if (!mounted) return;
      setState(() {
        _companyName = result.companyName;
        _policies = result.policies;
        _isLoading = false;
      });
      if (!_openedInitial &&
          widget.initialPolicyId != null &&
          widget.initialPolicyId!.isNotEmpty) {
        _openedInitial = true;
        final match = _policies.where((p) => p.policyId == widget.initialPolicyId);
        if (match.isNotEmpty) {
          WidgetsBinding.instance.addPostFrameCallback((_) {
            if (mounted) _showPolicyDetailDialog(match.first);
          });
        }
      }
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString();
        _isLoading = false;
      });
    }
  }

  String _fmtDate(String? iso) {
    if (iso == null || iso.isEmpty) return 'Not Published';
    return iso.length >= 10 ? iso.substring(0, 10) : iso;
  }

  Future<void> _downloadCompletePdf() async {
    setState(() => _isDownloading = true);
    try {
      final res = await _service.downloadCompletePolicyPdf(
        companyName: _companyName,
        workPolicyText: '',
        leavePolicyText: '',
        payrollPolicyText: '',
        policies: _policies,
        employeePublishedOnly: !widget.isOwner,
      );
      if (!mounted) return;
      setState(() {
        _isDownloading = false;
        _lastDownloadedPdf = res;
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          backgroundColor: CeladonColors.primary,
          content: const Text('Policy PDF Downloaded Successfully'),
          duration: const Duration(seconds: 5),
          action: SnackBarAction(
            label: 'Open File',
            textColor: Colors.white,
            onPressed: () => _openDownloadedPdf(res),
          ),
        ),
      );
    } catch (e) {
      if (!mounted) return;
      setState(() => _isDownloading = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          backgroundColor: CeladonColors.error,
          content: Text('Failed to download PDF: $e'),
        ),
      );
    }
  }

  Future<void> _downloadPdf(CompanyPolicyRecord policy) async {
    setState(() => _isDownloading = true);
    try {
      final res = await _service.downloadPolicyPdf(
        policyId: policy.policyId,
        policyTitle: policy.policyTitle,
        version: policy.version,
        companyName: _companyName,
        policyContent: policy.policyContent,
        categoryLabel: policy.categoryLabel,
        employeePublishedOnly: !widget.isOwner,
      );
      if (!mounted) return;
      setState(() {
        _isDownloading = false;
        _lastDownloadedPdf = res;
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          backgroundColor: CeladonColors.primary,
          content: const Text('Policy PDF Downloaded Successfully'),
          duration: const Duration(seconds: 5),
          action: SnackBarAction(
            label: 'Open File',
            textColor: Colors.white,
            onPressed: () => _openDownloadedPdf(res),
          ),
        ),
      );
    } catch (e) {
      if (!mounted) return;
      setState(() => _isDownloading = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          backgroundColor: CeladonColors.error,
          content: Text('Failed to download PDF: $e'),
        ),
      );
    }
  }

  Future<void> _openDownloadedPdf(Map<String, dynamic> info) async {
    final opened = await _service.openSavedPolicyPdf(
      uri: info['uri']?.toString(),
      filePath: info['filePath']?.toString(),
    );
    if (!opened && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          backgroundColor: CeladonColors.error,
          content: Text(
            'Could not open PDF viewer. File is saved at ${info['filePath'] ?? info['fileName']}.',
          ),
        ),
      );
    }
  }

  Future<void> _showCreateOrEditPolicyDialog({CompanyPolicyRecord? existing}) async {
    const presetCats = ['leave', 'work', 'payroll', 'general'];
    final existingCat = existing?.policyCategory ?? 'leave';
    String selectedCat = presetCats.contains(existingCat) ? existingCat : '__custom__';
    final customCatCtrl = TextEditingController(
      text: presetCats.contains(existingCat) ? '' : existingCat,
    );
    final titleCtrl = TextEditingController(text: existing?.policyTitle ?? '');
    final versionLabelCtrl = TextEditingController(
      text: existing != null
          ? (existing.status == 'published'
              ? '${existing.version + 1}.0'
              : (existing.versionLabel.isNotEmpty
                  ? existing.versionLabel
                  : '${existing.version}.0'))
          : '1.0',
    );
    final effectiveDateCtrl = TextEditingController(
      text: existing?.effectiveDate != null && existing!.effectiveDate!.isNotEmpty
          ? existing.effectiveDate!.substring(0, 10)
          : DateTime.now().toIso8601String().substring(0, 10),
    );
    final contentCtrl = TextEditingController(text: existing?.policyContent ?? '');
    bool requiresAcceptance = existing?.requiresAcceptance ?? true;
    final formKey = GlobalKey<FormState>();
    bool saving = false;

    await showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: Text(
            existing == null ? 'Add Company Policy' : 'Edit Policy (v${existing.versionLabel.isNotEmpty ? existing.versionLabel : existing.version})',
            style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800),
          ),
          content: SizedBox(
            width: 440,
            child: Form(
              key: formKey,
              child: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    DropdownButtonFormField<String>(
                      initialValue: selectedCat,
                      decoration: const InputDecoration(labelText: 'Policy Category'),
                      items: const [
                        DropdownMenuItem(value: 'leave', child: Text('Leave Policy')),
                        DropdownMenuItem(value: 'work', child: Text('Work Policy')),
                        DropdownMenuItem(value: 'payroll', child: Text('Payroll Policy')),
                        DropdownMenuItem(value: 'general', child: Text('General Policy')),
                        DropdownMenuItem(value: '__custom__', child: Text('Custom Category...')),
                      ],
                      onChanged: (v) {
                        if (v != null) setDialogState(() => selectedCat = v);
                      },
                    ),
                    if (selectedCat == '__custom__') ...[
                      const SizedBox(height: 10),
                      TextFormField(
                        controller: customCatCtrl,
                        decoration: const InputDecoration(labelText: 'Custom Category Name *'),
                        validator: (v) => selectedCat == '__custom__' &&
                                (v == null || v.trim().isEmpty)
                            ? 'Category name is required'
                            : null,
                      ),
                    ],
                    const SizedBox(height: 10),
                    TextFormField(
                      controller: titleCtrl,
                      decoration: const InputDecoration(labelText: 'Policy Title *'),
                      validator: (v) =>
                          (v == null || v.trim().isEmpty) ? 'Title is required' : null,
                    ),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: TextFormField(
                            controller: versionLabelCtrl,
                            decoration: const InputDecoration(labelText: 'Version Label'),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: TextFormField(
                            controller: effectiveDateCtrl,
                            decoration: const InputDecoration(
                              labelText: 'Effective Date (YYYY-MM-DD)',
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    CheckboxListTile(
                      value: requiresAcceptance,
                      contentPadding: EdgeInsets.zero,
                      controlAffinity: ListTileControlAffinity.leading,
                      title: const Text(
                        'Require mandatory employee acceptance',
                        style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600),
                      ),
                      onChanged: (v) =>
                          setDialogState(() => requiresAcceptance = v ?? true),
                    ),
                    const SizedBox(height: 8),
                    TextFormField(
                      controller: contentCtrl,
                      maxLines: 6,
                      decoration: const InputDecoration(
                        labelText: 'Policy Content / Sections *',
                        alignLabelWithHint: true,
                      ),
                      validator: (v) =>
                          (v == null || v.trim().isEmpty) ? 'Content is required' : null,
                    ),
                  ],
                ),
              ),
            ),
          ),
          actions: [
            TextButton(
              onPressed: saving ? null : () => Navigator.of(ctx).pop(),
              child: const Text('Cancel'),
            ),
            OutlinedButton(
              onPressed: saving
                  ? null
                  : () async {
                      if (!formKey.currentState!.validate()) return;
                      setDialogState(() => saving = true);
                      final resolvedCat = selectedCat == '__custom__'
                          ? customCatCtrl.text.trim()
                          : selectedCat;
                      try {
                        if (existing == null) {
                          await _service.createCompanyPolicy(
                            category: resolvedCat,
                            title: titleCtrl.text,
                            content: contentCtrl.text,
                            status: 'draft',
                            versionLabel: versionLabelCtrl.text,
                            effectiveDate: effectiveDateCtrl.text,
                            requiresAcceptance: requiresAcceptance,
                          );
                        } else {
                          await _service.updateCompanyPolicy(
                            policyId: existing.policyId,
                            category: resolvedCat,
                            title: titleCtrl.text,
                            content: contentCtrl.text,
                            publish: false,
                            versionLabel: versionLabelCtrl.text,
                            effectiveDate: effectiveDateCtrl.text,
                            requiresAcceptance: requiresAcceptance,
                          );
                        }
                        if (ctx.mounted) Navigator.of(ctx).pop();
                        await _loadPolicies();
                      } catch (e) {
                        setDialogState(() => saving = false);
                        if (mounted) {
                          ScaffoldMessenger.of(context).showSnackBar(
                            SnackBar(content: Text('Error: $e'), backgroundColor: CeladonColors.error),
                          );
                        }
                      }
                    },
              child: const Text('Save Draft'),
            ),
            ElevatedButton(
              style: ElevatedButton.styleFrom(
                backgroundColor: CeladonColors.primary,
                foregroundColor: Colors.white,
              ),
              onPressed: saving
                  ? null
                  : () async {
                      if (!formKey.currentState!.validate()) return;
                      setDialogState(() => saving = true);
                      final resolvedCat = selectedCat == '__custom__'
                          ? customCatCtrl.text.trim()
                          : selectedCat;
                      try {
                        if (existing == null) {
                          await _service.createCompanyPolicy(
                            category: resolvedCat,
                            title: titleCtrl.text,
                            content: contentCtrl.text,
                            status: 'published',
                            versionLabel: versionLabelCtrl.text,
                            effectiveDate: effectiveDateCtrl.text,
                            requiresAcceptance: requiresAcceptance,
                          );
                        } else {
                          await _service.updateCompanyPolicy(
                            policyId: existing.policyId,
                            category: resolvedCat,
                            title: titleCtrl.text,
                            content: contentCtrl.text,
                            publish: true,
                            versionLabel: versionLabelCtrl.text,
                            effectiveDate: effectiveDateCtrl.text,
                            requiresAcceptance: requiresAcceptance,
                          );
                        }
                        if (ctx.mounted) Navigator.of(ctx).pop();
                        await _loadPolicies();
                        if (mounted) {
                          ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(
                              content: Text('Policy published & active employees notified.'),
                              backgroundColor: CeladonColors.primary,
                            ),
                          );
                        }
                      } catch (e) {
                        setDialogState(() => saving = false);
                        if (mounted) {
                          ScaffoldMessenger.of(context).showSnackBar(
                            SnackBar(content: Text('Error: $e'), backgroundColor: CeladonColors.error),
                          );
                        }
                      }
                    },
              child: const Text('Publish'),
            ),
          ],
        ),
      ),
    );
    titleCtrl.dispose();
    contentCtrl.dispose();
  }

  Future<void> _confirmAndPublish(CompanyPolicyRecord policy) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Publish Policy?', style: TextStyle(fontWeight: FontWeight.w800)),
        content: Text(
          'Publishing "${policy.policyTitle}" will make it visible to all employees of $_companyName and send an in-app notification.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: CeladonColors.primary,
              foregroundColor: Colors.white,
            ),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('Publish Now'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;

    try {
      final res = await _service.publishCompanyPolicy(
        policy.policyId,
        bumpVersion: policy.status == 'published',
      );
      await _loadPolicies();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(res.message),
            backgroundColor: CeladonColors.primary,
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Publish failed: $e'), backgroundColor: CeladonColors.error),
        );
      }
    }
  }

  Future<void> _showVersionHistoryDialog(CompanyPolicyRecord policy) async {
    try {
      final history = await _service.getPolicyHistory(policy.policyId);
      if (!mounted) return;
      await showDialog<void>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: Text(
            'Version History — ${policy.policyTitle}',
            style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
          ),
          content: SizedBox(
            width: 400,
            height: 340,
            child: history.isEmpty
                ? const Center(child: Text('No previous versions recorded yet.'))
                : ListView.separated(
                    itemCount: history.length,
                    separatorBuilder: (_, _) => const Divider(),
                    itemBuilder: (_, i) {
                      final h = history[i];
                      return Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'v${h.version} • ${h.status.toUpperCase()} • ${_fmtDate(h.updatedAt)}',
                            style: const TextStyle(
                              fontSize: 12.5,
                              fontWeight: FontWeight.w800,
                              color: CeladonColors.primary,
                            ),
                          ),
                          if (h.updatedByName.isNotEmpty)
                            Text(
                              'By: ${h.updatedByName}',
                              style: const TextStyle(
                                fontSize: 11,
                                color: CeladonColors.textSecondary,
                              ),
                            ),
                          const SizedBox(height: 4),
                          Text(
                            h.policyContent,
                            style: const TextStyle(fontSize: 12.5, height: 1.4),
                          ),
                        ],
                      );
                    },
                  ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(),
              child: const Text('Close'),
            ),
          ],
        ),
      );
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not load history: $e'), backgroundColor: CeladonColors.error),
        );
      }
    }
  }

  void _showPolicyDetailDialog(CompanyPolicyRecord policy) {
    showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              '${policy.categoryLabel} • v${policy.version}',
              style: const TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w700,
                color: CeladonColors.primary,
              ),
            ),
            const SizedBox(height: 4),
            Text(
              policy.policyTitle,
              style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800),
            ),
          ],
        ),
        content: SizedBox(
          width: 420,
          child: SingleChildScrollView(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Published: ${_fmtDate(policy.publishedAt)}  •  Updated: ${_fmtDate(policy.updatedAt)}',
                  style: const TextStyle(fontSize: 11.5, color: CeladonColors.textSecondary),
                ),
                const Divider(height: 18),
                Text(
                  policy.policyContent,
                  style: const TextStyle(fontSize: 13.5, height: 1.5),
                ),
              ],
            ),
          ),
        ),
        actions: [
          TextButton.icon(
            onPressed: () {
              Navigator.of(ctx).pop();
              _downloadPdf(policy);
            },
            icon: const Icon(Icons.picture_as_pdf_outlined, size: 18),
            label: const Text('Download PDF'),
          ),
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(),
            child: const Text('Close'),
          ),
        ],
      ),
    );
  }

  Future<void> _confirmAndDelete(CompanyPolicyRecord p) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete Company Policy?'),
        content: Text(
          'Delete "${p.policyTitle}"? This will remove the policy and require employees to re-agree to remaining active policies.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: CeladonColors.error,
              foregroundColor: Colors.white,
            ),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    if (ok != true) return;
    try {
      await _service.deleteCompanyPolicy(p.policyId);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            backgroundColor: CeladonColors.primary,
            content: Text('Deleted "${p.policyTitle}"'),
          ),
        );
      }
      await _loadPolicies();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(backgroundColor: CeladonColors.error, content: Text('Delete failed: $e')),
        );
      }
    }
  }

  Widget _buildCategorySection(
    String category,
    String title,
    IconData icon, {
    String liveText = '',
    String? updatedAt,
  }) {
    final items = category == 'general'
        ? _policies.where((p) => !{'work', 'leave', 'payroll'}.contains(p.policyCategory)).toList()
        : _policies.where((p) => p.policyCategory == category).toList();
    return Container(
      margin: const EdgeInsets.only(bottom: 16),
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
              Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: CeladonColors.lightGreen,
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Icon(icon, color: CeladonColors.primary, size: 18),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  title,
                  style: const TextStyle(
                    fontSize: 15.5,
                    fontWeight: FontWeight.w800,
                    color: CeladonColors.textPrimary,
                  ),
                ),
              ),
              if (updatedAt != null && updatedAt.isNotEmpty)
                Text(
                  'Updated ${_fmtDate(updatedAt)}',
                  style: const TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w600,
                    color: CeladonColors.textSecondary,
                  ),
                ),
            ],
          ),
          const SizedBox(height: 10),
          if (liveText.isNotEmpty)
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: CeladonColors.background,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: CeladonColors.borderLight),
              ),
              child: Text(
                liveText,
                style: const TextStyle(
                  fontSize: 13,
                  height: 1.55,
                  color: CeladonColors.textPrimary,
                ),
              ),
            )
          else if (items.isEmpty)
            Text(
              'No $title details configured yet.',
              style: const TextStyle(fontSize: 12.5, color: CeladonColors.textSecondary),
            ),
          if (items.isNotEmpty) ...items.map(_buildPolicyCard),
        ],
      ),
    );
  }

  Widget _buildPolicyCard(CompanyPolicyRecord p) {
    final isDraft = p.status == 'draft';
    return Container(
      margin: const EdgeInsets.only(top: 10),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: CeladonColors.background,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: CeladonColors.borderLight),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  p.policyTitle,
                  style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w800,
                    color: CeladonColors.textPrimary,
                  ),
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(
                  color: isDraft ? const Color(0xFFFEF3C7) : CeladonColors.lightGreen,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Text(
                  '${isDraft ? 'DRAFT' : 'PUBLISHED'} • v${p.version}',
                  style: TextStyle(
                    fontSize: 10.5,
                    fontWeight: FontWeight.w800,
                    color: isDraft ? const Color(0xFFD97706) : CeladonColors.primary,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            p.policyContent,
            maxLines: 3,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(
              fontSize: 12.5,
              height: 1.4,
              color: CeladonColors.textSecondary,
            ),
          ),
          const SizedBox(height: 8),
          Text(
            'Published: ${_fmtDate(p.publishedAt)}  •  Updated: ${_fmtDate(p.updatedAt)}',
            style: const TextStyle(fontSize: 11, color: CeladonColors.textSecondary),
          ),
          const SizedBox(height: 8),
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: [
              TextButton.icon(
                onPressed: () => _showPolicyDetailDialog(p),
                icon: const Icon(Icons.visibility_outlined, size: 15),
                label: const Text('Read Full', style: TextStyle(fontSize: 12)),
                style: TextButton.styleFrom(visualDensity: VisualDensity.compact),
              ),
              TextButton.icon(
                onPressed: _isDownloading ? null : () => _downloadPdf(p),
                icon: const Icon(Icons.picture_as_pdf_outlined, size: 15),
                label: const Text('Download PDF', style: TextStyle(fontSize: 12)),
                style: TextButton.styleFrom(visualDensity: VisualDensity.compact),
              ),
              if (widget.isOwner) ...[
                TextButton.icon(
                  onPressed: () => _showCreateOrEditPolicyDialog(existing: p),
                  icon: const Icon(Icons.edit_outlined, size: 15),
                  label: const Text('Edit', style: TextStyle(fontSize: 12)),
                  style: TextButton.styleFrom(visualDensity: VisualDensity.compact),
                ),
                TextButton.icon(
                  onPressed: () => _confirmAndPublish(p),
                  icon: const Icon(Icons.publish_rounded, size: 15),
                  label: Text(
                    isDraft ? 'Publish' : 'Republish',
                    style: const TextStyle(fontSize: 12),
                  ),
                  style: TextButton.styleFrom(visualDensity: VisualDensity.compact),
                ),
                TextButton.icon(
                  onPressed: () => _showVersionHistoryDialog(p),
                  icon: const Icon(Icons.history_rounded, size: 15),
                  label: const Text('History', style: TextStyle(fontSize: 12)),
                  style: TextButton.styleFrom(visualDensity: VisualDensity.compact),
                ),
                TextButton.icon(
                  onPressed: () => _confirmAndDelete(p),
                  icon: const Icon(Icons.delete_outline_rounded, size: 15, color: CeladonColors.error),
                  label: const Text(
                    'Delete',
                    style: TextStyle(fontSize: 12, color: CeladonColors.error),
                  ),
                  style: TextButton.styleFrom(visualDensity: VisualDensity.compact),
                ),
              ],
            ],
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final additionalPolicies = _policies
        .where((p) => !{'work', 'leave', 'payroll'}.contains(p.policyCategory))
        .toList();

    return Scaffold(
      backgroundColor: CeladonColors.background,
      body: SafeArea(
        child: RefreshIndicator(
          color: CeladonColors.primary,
          onRefresh: _loadPolicies,
          child: ListView(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 28),
            children: [
              ReGenPageHeader(
                title: 'Company Policy',
                subtitle: widget.isOwner
                    ? '$_companyName • Work, Leave, Payroll & published policies'
                    : '$_companyName • Published company policies',
                onBack: widget.onBack ?? () => Navigator.of(context).pop(),
                trailing: IconButton(
                  onPressed: _loadPolicies,
                  icon: const Icon(Icons.refresh_rounded, color: CeladonColors.primary, size: 22),
                  tooltip: 'Refresh',
                ),
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  if (widget.isOwner) ...[
                    Expanded(
                      child: ElevatedButton.icon(
                        onPressed: () => _showCreateOrEditPolicyDialog(),
                        icon: const Icon(Icons.add_rounded, size: 18),
                        label: const Text('Add Policy', style: TextStyle(fontWeight: FontWeight.w700)),
                        style: ElevatedButton.styleFrom(
                          backgroundColor: CeladonColors.primary,
                          foregroundColor: Colors.white,
                          padding: const EdgeInsets.symmetric(vertical: 12),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                        ),
                      ),
                    ),
                    const SizedBox(width: 10),
                  ],
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: _isDownloading ? null : _downloadCompletePdf,
                      icon: _isDownloading
                          ? const SizedBox(
                              width: 16,
                              height: 16,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          : const Icon(Icons.picture_as_pdf_outlined, size: 18),
                      label: const Text('Download PDF', style: TextStyle(fontWeight: FontWeight.w700)),
                      style: OutlinedButton.styleFrom(
                        foregroundColor: CeladonColors.primary,
                        backgroundColor: Colors.white,
                        side: const BorderSide(color: CeladonColors.primary),
                        padding: const EdgeInsets.symmetric(vertical: 12),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      ),
                    ),
                  ),
                ],
              ),
              if (_lastDownloadedPdf != null) ...[
                const SizedBox(height: 10),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                  decoration: BoxDecoration(
                    color: CeladonColors.lightGreen,
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Row(
                    children: [
                      const Icon(Icons.check_circle_rounded, color: CeladonColors.primary, size: 18),
                      const SizedBox(width: 8),
                      const Expanded(
                        child: Text(
                          'Policy PDF Downloaded Successfully',
                          style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700),
                        ),
                      ),
                      TextButton(
                        onPressed: () => _openDownloadedPdf(_lastDownloadedPdf!),
                        child: const Text('Open File', style: TextStyle(fontWeight: FontWeight.w800)),
                      ),
                    ],
                  ),
                ),
              ],
              const SizedBox(height: 14),
              if (_isLoading)
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 48),
                  child: Center(child: CircularProgressIndicator(color: CeladonColors.primary)),
                )
              else if (_error != null)
                Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(16),
                  ),
                  child: Text(_error!, style: const TextStyle(color: CeladonColors.error)),
                )
              else if (_policies.isEmpty)
                Container(
                  padding: const EdgeInsets.all(24),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(18),
                    border: Border.all(color: CeladonColors.borderLight),
                  ),
                  child: Column(
                    children: [
                      const Icon(Icons.policy_outlined, size: 42, color: CeladonColors.textSecondary),
                      const SizedBox(height: 10),
                      const Text(
                        'No Company Policies Added Yet',
                        style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: CeladonColors.textPrimary),
                      ),
                      const SizedBox(height: 6),
                      Text(
                        widget.isOwner
                            ? 'Tap "Add Policy" above to create and publish company policies to the database.'
                            : 'No published company policies are currently available.',
                        textAlign: TextAlign.center,
                        style: const TextStyle(fontSize: 12.5, color: CeladonColors.textSecondary),
                      ),
                    ],
                  ),
                )
              else ...[
                if (_policies.any((p) => p.policyCategory == 'work'))
                  _buildCategorySection(
                    'work',
                    'Work Policy',
                    Icons.work_outline_rounded,
                  ),
                if (_policies.any((p) => p.policyCategory == 'leave'))
                  _buildCategorySection(
                    'leave',
                    'Leave Policy',
                    Icons.event_busy_outlined,
                  ),
                if (_policies.any((p) => p.policyCategory == 'payroll'))
                  _buildCategorySection(
                    'payroll',
                    'Payroll Policy',
                    Icons.payments_outlined,
                  ),
                if (additionalPolicies.isNotEmpty)
                  _buildCategorySection('general', 'Company Policies', Icons.policy_outlined),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
