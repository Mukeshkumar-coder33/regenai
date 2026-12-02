import 'dart:convert';
import 'dart:io';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;

import '../../../app/app_config.dart';
import '../../../core/theme/celadon_colors.dart';
import '../../../core/widgets/regen_page_header.dart';
import '../../auth/data/user_model.dart';

class HelpSupportView extends StatefulWidget {
  final UserModel? user;

  const HelpSupportView({super.key, this.user});

  @override
  State<HelpSupportView> createState() => _HelpSupportViewState();
}

class _HelpSupportViewState extends State<HelpSupportView> {
  static const String _supportEmail = 'mukesh@krishub.in';
  static const String _supportPhone = '9025821152';
  static const MethodChannel _mediaChannel = MethodChannel(
    'com.mukeshkumar_coder33.regen_mobile/media_download',
  );

  static const List<String> _categories = [
    'General',
    'Attendance',
    'Payroll',
    'Tasks & Projects',
    'Account & Profile',
    'Bug Report',
    'Feature Request',
  ];

  final _formKey = GlobalKey<FormState>();
  final _subjectCtrl = TextEditingController();
  final _descCtrl = TextEditingController();

  String _selectedCategory = 'General';
  String? _attachmentName;
  String? _attachmentBase64;
  bool _isSubmitting = false;
  String? _statusMessage;
  bool _statusIsSuccess = false;

  @override
  void dispose() {
    _subjectCtrl.dispose();
    _descCtrl.dispose();
    super.dispose();
  }

  Future<void> _launchExternal(String uri) async {
    try {
      final ok = await _mediaChannel.invokeMethod<bool>('openExternalUri', {
        'uri': uri,
      });
      if (ok != true && mounted) {
        await Clipboard.setData(
          ClipboardData(text: uri.startsWith('tel:') ? _supportPhone : _supportEmail),
        );
        if (!mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Copied support contact to clipboard.'),
            backgroundColor: CeladonColors.primary,
          ),
        );
      }
    } catch (_) {}
  }

  Future<void> _pickAttachment() async {
    try {
      final files = await FilePicker.pickFiles();
      if (files.isEmpty) return;
      final file = files.first;
      if (file.path == null) return;
      final bytes = await File(file.path!).readAsBytes();
      if (bytes.length > 5 * 1024 * 1024) {
        if (!mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Attachment must be under 5 MB.'),
            backgroundColor: CeladonColors.error,
          ),
        );
        return;
      }
      setState(() {
        _attachmentName = file.name;
        _attachmentBase64 = base64Encode(bytes);
      });
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Could not pick attachment: $e'),
          backgroundColor: CeladonColors.error,
        ),
      );
    }
  }

  Future<void> _submitTicket() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() {
      _isSubmitting = true;
      _statusMessage = null;
    });

    try {
      final token = widget.user?.token ?? '';
      final url = Uri.parse('${AppConfig.activeBaseUrl}/api/support/ticket');
      final payload = <String, dynamic>{
        'subject': _subjectCtrl.text.trim(),
        'category': _selectedCategory,
        'description': _descCtrl.text.trim(),
        if (_attachmentName != null && _attachmentBase64 != null)
          'attachment': {
            'name': _attachmentName,
            'contentBase64': _attachmentBase64,
          },
      };

      final res = await http
          .post(
            url,
            headers: {
              'Content-Type': 'application/json',
              'Accept': 'application/json',
              if (token.isNotEmpty) 'Authorization': 'Bearer $token',
            },
            body: jsonEncode(payload),
          )
          .timeout(const Duration(seconds: 20));

      final body = jsonDecode(res.body) as Map<String, dynamic>;
      if (res.statusCode == 200 && body['success'] == true) {
        if (!mounted) return;
        setState(() {
          _isSubmitting = false;
          _statusIsSuccess = true;
          _statusMessage = body['message']?.toString() ??
              'Support request sent to $_supportEmail';
          _subjectCtrl.clear();
          _descCtrl.clear();
          _attachmentName = null;
          _attachmentBase64 = null;
        });
      } else {
        if (!mounted) return;
        setState(() {
          _isSubmitting = false;
          _statusIsSuccess = false;
          _statusMessage =
              body['message']?.toString() ?? 'Failed to send support request.';
        });
      }
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _isSubmitting = false;
        _statusIsSuccess = false;
        _statusMessage = 'Could not submit support request: $e';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final user = widget.user;
    return Scaffold(
      backgroundColor: CeladonColors.background,
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 28),
          children: [
            ReGenPageHeader(
              title: 'Help & Support',
              subtitle: 'Contact support or submit a query directly.',
              onBack: () => Navigator.of(context).pop(),
            ),
            const SizedBox(height: 16),

            // Direct Contact Details
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(18),
                border: Border.all(color: CeladonColors.borderLight),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Direct Support Contact',
                    style: TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w800,
                      color: CeladonColors.textPrimary,
                    ),
                  ),
                  const SizedBox(height: 12),
                  _ContactTile(
                    icon: Icons.email_outlined,
                    label: 'Support Email',
                    value: _supportEmail,
                    actionLabel: 'Email',
                    onTap: () => _launchExternal('mailto:$_supportEmail'),
                  ),
                  const Divider(color: CeladonColors.divider, height: 20),
                  _ContactTile(
                    icon: Icons.phone_outlined,
                    label: 'Support Phone',
                    value: _supportPhone,
                    actionLabel: 'Call Now',
                    onTap: () => _launchExternal('tel:$_supportPhone'),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),

            // Auto-Included User Context
            if (user != null) ...[
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: CeladonColors.lightGreen.withValues(alpha: 0.45),
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: CeladonColors.borderLight),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'Included Account Details',
                      style: TextStyle(
                        fontSize: 12.5,
                        fontWeight: FontWeight.w800,
                        color: CeladonColors.primary,
                      ),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      'Name: ${user.name.isNotEmpty ? user.name : user.username}  •  ID: ${user.userId}\n'
                      'Company: ${user.company ?? 'N/A'}  •  Role: ${user.roleDisplayName}\n'
                      'Email: ${user.email?.isNotEmpty == true ? user.email : 'N/A'}  •  Phone: ${user.phone?.isNotEmpty == true ? user.phone : 'N/A'}',
                      style: const TextStyle(
                        fontSize: 12,
                        height: 1.45,
                        color: CeladonColors.textSecondary,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),
            ],

            // Query Submission Form
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(18),
                border: Border.all(color: CeladonColors.borderLight),
              ),
              child: Form(
                key: _formKey,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const Text(
                      'Submit Support Query',
                      style: TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w800,
                        color: CeladonColors.textPrimary,
                      ),
                    ),
                    const SizedBox(height: 12),
                    DropdownButtonFormField<String>(
                      initialValue: _selectedCategory,
                      decoration: InputDecoration(
                        labelText: 'Query Category',
                        filled: true,
                        fillColor: CeladonColors.background,
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                      ),
                      items: _categories
                          .map(
                            (c) => DropdownMenuItem(value: c, child: Text(c)),
                          )
                          .toList(),
                      onChanged: (v) {
                        if (v != null) setState(() => _selectedCategory = v);
                      },
                    ),
                    const SizedBox(height: 12),
                    TextFormField(
                      controller: _subjectCtrl,
                      decoration: InputDecoration(
                        labelText: 'Subject *',
                        hintText: 'Brief summary of your issue',
                        filled: true,
                        fillColor: CeladonColors.background,
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                      ),
                      validator: (v) =>
                          (v == null || v.trim().isEmpty)
                              ? 'Subject is required'
                              : null,
                    ),
                    const SizedBox(height: 12),
                    TextFormField(
                      controller: _descCtrl,
                      maxLines: 4,
                      decoration: InputDecoration(
                        labelText: 'Description *',
                        hintText: 'Describe the issue or request in detail...',
                        filled: true,
                        fillColor: CeladonColors.background,
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                      ),
                      validator: (v) =>
                          (v == null || v.trim().isEmpty)
                              ? 'Description is required'
                              : null,
                    ),
                    const SizedBox(height: 12),
                    OutlinedButton.icon(
                      onPressed: _isSubmitting ? null : _pickAttachment,
                      icon: const Icon(Icons.attach_file_rounded, size: 18),
                      label: Text(
                        _attachmentName != null
                            ? 'Attached: $_attachmentName'
                            : 'Optional Attachment (Max 5 MB)',
                        overflow: TextOverflow.ellipsis,
                      ),
                      style: OutlinedButton.styleFrom(
                        foregroundColor: CeladonColors.primary,
                        side: const BorderSide(color: CeladonColors.borderLight),
                        padding: const EdgeInsets.symmetric(
                          vertical: 12,
                          horizontal: 14,
                        ),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                      ),
                    ),
                    if (_statusMessage != null) ...[
                      const SizedBox(height: 12),
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: _statusIsSuccess
                              ? CeladonColors.lightGreen
                              : const Color(0xFFFEE2E2),
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Text(
                          _statusMessage!,
                          style: TextStyle(
                            fontSize: 12.5,
                            fontWeight: FontWeight.w600,
                            color: _statusIsSuccess
                                ? CeladonColors.primary
                                : CeladonColors.error,
                          ),
                        ),
                      ),
                    ],
                    const SizedBox(height: 16),
                    ElevatedButton.icon(
                      onPressed: _isSubmitting ? null : _submitTicket,
                      icon: _isSubmitting
                          ? const SizedBox(
                              width: 18,
                              height: 18,
                              child: CircularProgressIndicator(
                                strokeWidth: 2,
                                color: Colors.white,
                              ),
                            )
                          : const Icon(Icons.send_rounded, size: 18),
                      label: Text(
                        _isSubmitting ? 'Sending...' : 'Send Support Request',
                        style: const TextStyle(fontWeight: FontWeight.w700),
                      ),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: CeladonColors.primary,
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(vertical: 14),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ContactTile extends StatelessWidget {
  final IconData icon;
  final String label;
  final String value;
  final String actionLabel;
  final VoidCallback onTap;

  const _ContactTile({
    required this.icon,
    required this.label,
    required this.value,
    required this.actionLabel,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Container(
          padding: const EdgeInsets.all(9),
          decoration: BoxDecoration(
            color: CeladonColors.lightGreen,
            borderRadius: BorderRadius.circular(10),
          ),
          child: Icon(icon, color: CeladonColors.primary, size: 20),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                label,
                style: const TextStyle(
                  fontSize: 11.5,
                  color: CeladonColors.textSecondary,
                ),
              ),
              Text(
                value,
                style: const TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w700,
                  color: CeladonColors.textPrimary,
                ),
              ),
            ],
          ),
        ),
        TextButton(
          onPressed: onTap,
          child: Text(
            actionLabel,
            style: const TextStyle(
              fontWeight: FontWeight.w700,
              color: CeladonColors.primary,
            ),
          ),
        ),
      ],
    );
  }
}
