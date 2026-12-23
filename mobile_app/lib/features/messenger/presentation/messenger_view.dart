import 'dart:async';
import 'dart:convert';
import 'package:cryptography/cryptography.dart';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:speech_to_text/speech_to_text.dart' as stt;
import '../../../core/network/connectivity_service.dart';
import '../../../core/theme/celadon_colors.dart';
import '../../../core/utils/json_normalizer.dart';
import '../../../core/widgets/regen_page_header.dart';
import '../../auth/data/user_model.dart';
import '../../dashboard/data/dashboard_service.dart';
import '../../dashboard/presentation/dashboard_navigation.dart';
import '../data/e2e_crypto_service.dart';
import '../data/media_download_service.dart';
import '../data/messenger_model.dart';
import '../data/messenger_service.dart';
import '../data/messenger_socket_service.dart';
import '../data/messenger_store.dart';
import '../data/webrtc_call_manager.dart';
import 'media_attachment_widgets.dart';
import 'voice_recorder_sheet.dart';

/// Unified Role-Aware ReGen Messenger Screen
///
/// Modern mobile messenger design (WhatsApp / Slack / Teams inspired) built in
/// ReGen's Premium Celadon design system, connected directly to ReGen's MERN +
/// Socket.IO (`/ws`) + WebRTC backend.
class MessengerView extends StatefulWidget {
  final UserModel user;
  final VoidCallback? onBack;
  final VoidCallback? onOpenDrawer;
  final bool embedded;
  final MessengerService? messengerService;
  final DashboardService? dashboardService;
  final void Function(bool inChatOrTeam)? onChatStateChanged;

  const MessengerView({
    super.key,
    required this.user,
    this.onBack,
    this.onOpenDrawer,
    this.embedded = false,
    this.messengerService,
    this.dashboardService,
    this.onChatStateChanged,
  });

  @override
  State<MessengerView> createState() => _MessengerViewState();
}

class _MessengerViewState extends State<MessengerView>
    with WidgetsBindingObserver {
  late MessengerService _messengerService;
  late DashboardService _dashboardService;

  // Tab 0 = Chats (1:1 & Groups), Tab 1 = Team Channel (hidden for Super Admin central portal)
  int _activeTab = 0;
  bool _isLoading = true;
  bool _isSending = false;
  bool _socketConnected = MessengerSocketService.instance.isConnected;

  List<TeamMessageModel> _teamMessages = [];
  List<DmConversationModel> _conversations = [];
  List<MessengerContactModel> _contacts = [];
  String _searchQuery = '';
  int _chatFilterIndex = 0; // 0 = All, 1 = Unread, 2 = Group

  DmConversationModel? _activeConversation;
  List<DirectMessageModel> _directMessages = [];
  List<SupportCompanyDirectoryItem> _supportDirectory = [];
  bool _isLoadingSupportDirectory = false;
  String? _supportDirectoryError;
  bool _isLoadingDm = false;
  bool _isLoadingOlderDm = false;
  bool _hasMoreDmMessages = true;
  SecretKey? _activeSharedKey;
  bool _e2eActive = false;

  final TextEditingController _messageController = TextEditingController();
  final TextEditingController _searchController = TextEditingController();
  final ScrollController _scrollController = ScrollController();
  bool _isAtBottom = true;
  int _unreadBelowCount = 0;

  final List<StreamSubscription<dynamic>> _socketSubs = [];

  static const Color _chatCanvasBg = Color(0xFFEEF4F1);
  static const Color _searchFill = Color(0xFFEDF3F0);
  static const Color _subtleDivider = Color(0xFFE6EEEA);

  String get _myUserId =>
      widget.user.userId.isNotEmpty ? widget.user.userId : widget.user.id;

  Set<String> get _myIdentitySet => <String>{
        _myUserId.trim().toLowerCase(),
        widget.user.userId.trim().toLowerCase(),
        widget.user.id.trim().toLowerCase(),
        widget.user.username.trim().toLowerCase(),
      }..removeWhere((s) => s.isEmpty);

  bool _isFromMe(String? rawId) {
    final normalized = (rawId ?? '').trim().toLowerCase();
    if (normalized.isEmpty) return false;
    return _myIdentitySet.contains(normalized);
  }

  bool get _showTeamChannelTab => !widget.user.isSuperAdmin;

  bool get _isInChatOrTeam =>
      _activeConversation != null || (_activeTab == 1 && _showTeamChannelTab);

  void _notifyChatState() {
    widget.onChatStateChanged?.call(_isInChatOrTeam);
  }

  @override
  void initState() {
    super.initState();
    _messengerService = widget.messengerService ?? MessengerService();
    _dashboardService = widget.dashboardService ?? DashboardService();
    MessengerStore.instance.init(widget.user);
    WebRtcCallManager.instance.bindUser(widget.user);
    MessengerSocketService.instance.connect(user: widget.user);
    DashboardNavigation.onOpenConversation = _openConversationFromPayload;
    _activeTab = 0;
    WidgetsBinding.instance.addObserver(this);
    _scrollController.addListener(_handleScroll);
    _attachSocketListeners();
    _loadMessengerData();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _notifyChatState();
    });
  }

  void _handleScroll() {
    if (!_scrollController.hasClients) return;
    final max = _scrollController.position.maxScrollExtent;
    final current = _scrollController.position.pixels;
    if (current <= 100 &&
        _activeConversation != null &&
        _hasMoreDmMessages &&
        !_isLoadingOlderDm &&
        !_isLoadingDm) {
      unawaited(_loadOlderDmMessages());
    }
    final atBottom = (max - current) <= 60;
    if (atBottom != _isAtBottom) {
      setState(() {
        _isAtBottom = atBottom;
        if (atBottom) {
          _unreadBelowCount = 0;
        }
      });
      if (atBottom && _activeConversation != null) {
        _markCurrentConversationRead();
      }
    }
  }

  void _markCurrentConversationRead() {
    if (_activeConversation == null) return;
    final convId = _activeConversation!.conversationId;
    final hasUnread = _directMessages.any(
      (m) => !_isFromMe(m.senderId) && !m.readBy.any(_isFromMe),
    );
    if (!hasUnread) return;

    setState(() {
      _directMessages = _directMessages.map((m) {
        if (!m.readBy.any(_isFromMe)) {
          return m.copyWith(readBy: [...m.readBy, _myUserId]);
        }
        return m;
      }).toList();
      _conversations = _conversations
          .map((c) => c.conversationId == convId ? c.copyWith(unreadCount: 0) : c)
          .toList();
    });

    MessengerSocketService.instance.emit('dm:read', {
      'conversationId': convId,
      'userId': _myUserId,
    });
    _messengerService.markConversationRead(
      user: widget.user,
      conversationId: convId,
    );
  }

  @override
  void didUpdateWidget(MessengerView oldWidget) {
    super.didUpdateWidget(oldWidget);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _notifyChatState();
    });
    final userChanged = widget.user.userId != oldWidget.user.userId ||
        widget.user.id != oldWidget.user.id ||
        widget.user.role != oldWidget.user.role ||
        widget.user.companyId != oldWidget.user.companyId ||
        widget.user.token != oldWidget.user.token;
    if (userChanged) {
      _messengerService = widget.messengerService ?? MessengerService();
      _dashboardService = widget.dashboardService ?? DashboardService();
      MessengerStore.instance.init(widget.user);
      WebRtcCallManager.instance.bindUser(widget.user);
      MessengerSocketService.instance.connect(user: widget.user);
      setState(() {
        _activeConversation = null;
        _directMessages = [];
        _conversations = [];
        _contacts = [];
        _teamMessages = [];
        _activeSharedKey = null;
        _e2eActive = false;
        _isLoading = true;
      });
      _loadMessengerData();
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (!mounted) return;
    if (state == AppLifecycleState.resumed) {
      if (_activeTab == 0 && _activeConversation != null) {
        MessengerSocketService.instance.setActiveConversation(
          _activeConversation!.conversationId,
        );
        MessengerStore.instance.dispatch(
          const SetConversationVisibilityAction(true),
        );
      } else if (_activeTab == 1 && _showTeamChannelTab) {
        MessengerSocketService.instance.setTeamChannelActive(true);
      }
    } else if (state == AppLifecycleState.paused ||
        state == AppLifecycleState.inactive ||
        state == AppLifecycleState.hidden) {
      MessengerSocketService.instance.setActiveConversation(null);
      MessengerSocketService.instance.setTeamChannelActive(false);
      MessengerStore.instance.dispatch(
        const SetConversationVisibilityAction(false),
      );
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    MessengerStore.instance.dispatch(const CloseConversationAction());
    MessengerSocketService.instance.setActiveConversation(null);
    MessengerSocketService.instance.setTeamChannelActive(false);
    for (final s in _socketSubs) {
      s.cancel();
    }
    _socketSubs.clear();
    _messageController.dispose();
    if (DashboardNavigation.onOpenConversation == _openConversationFromPayload) {
      DashboardNavigation.onOpenConversation = null;
    }
    _searchController.dispose();
    _scrollController.removeListener(_handleScroll);
    _scrollController.dispose();
    super.dispose();
  }

  // ═══════════════════════════════════════════════════════════════
  // EMPLOYEE NAME RESOLUTION (ALWAYS SHOW NAME, NEVER RAW ID)
  // ═══════════════════════════════════════════════════════════════

  MessengerContactModel? _findContactById(String rawId) {
    final id = rawId.trim().toLowerCase();
    if (id.isEmpty) return null;
    for (final c in _contacts) {
      if (c.userId.trim().toLowerCase() == id ||
          c.id.trim().toLowerCase() == id ||
          c.username.trim().toLowerCase() == id) {
        return c;
      }
    }
    return null;
  }

  /// Resolves the actual other peer identifier for 1-to-1 chats,
  /// guaranteeing it never returns the current user themselves.
  String _resolvePeerId(DmConversationModel conv) {
    final mySet = <String>{
      _myUserId.trim().toLowerCase(),
      widget.user.userId.trim().toLowerCase(),
      widget.user.id.trim().toLowerCase(),
      widget.user.username.trim().toLowerCase(),
    }..removeWhere((s) => s.isEmpty);

    if (conv.otherUserId.trim().isNotEmpty &&
        !mySet.contains(conv.otherUserId.trim().toLowerCase())) {
      return conv.otherUserId.trim();
    }
    for (final p in conv.participants) {
      final pTrim = p.trim();
      if (pTrim.isNotEmpty && !mySet.contains(pTrim.toLowerCase())) {
        return pTrim;
      }
    }
    for (final d in conv.participantDetails) {
      final dId = d.userId.trim();
      if (dId.isNotEmpty && !mySet.contains(dId.toLowerCase())) {
        return dId;
      }
    }
    for (final c in _contacts) {
      final cId = c.userId.trim();
      if (cId.isNotEmpty && !mySet.contains(cId.toLowerCase())) {
        if (conv.participants.any((p) =>
            p.toLowerCase() == cId.toLowerCase() ||
            p.toLowerCase() == c.username.toLowerCase())) {
          return cId;
        }
      }
    }
    return conv.otherUserId;
  }

  /// Resolves a conversation's display title to the real Employee / Owner Name
  /// (never falling back to raw staff codes like `KRH-123` when the employee exists).
  String _resolveConversationName(DmConversationModel conv) {
    if (conv.isGroup) return conv.displayTitle;

    // 1. Check directory contacts first (always has real employee name)
    final contact = _findContactById(conv.otherUserId);
    if (contact != null && contact.displayName.isNotEmpty) {
      return contact.displayName;
    }

    // 2. Check participantDetails attached by backend
    for (final p in conv.participantDetails) {
      if (p.userId.trim().toLowerCase() == conv.otherUserId.trim().toLowerCase() &&
          p.name.trim().isNotEmpty) {
        return p.name.trim();
      }
    }

    // 3. Fallback to backend-supplied otherUserName
    return conv.otherUserName.isNotEmpty ? conv.otherUserName : 'Colleague';
  }

  bool _resolveConversationOnline(DmConversationModel conv) {
    if (conv.isGroup) return false;
    final contact = _findContactById(conv.otherUserId);
    if (contact != null) return contact.online;
    return conv.otherUserOnline;
  }

  String _resolveConversationRoleSubtitle(DmConversationModel conv) {
    if (conv.isGroup) {
      return '${conv.participants.length} members';
    }
    final contact = _findContactById(conv.otherUserId);
    if (contact != null) {
      if (contact.online) return 'Online';
      if (contact.company.isNotEmpty && widget.user.isSuperAdmin) {
        return '${contact.roleLabel} • ${contact.company}';
      }
      return contact.designation.isNotEmpty ? contact.designation : contact.roleLabel;
    }
    return conv.otherUserOnline ? 'Online' : 'Offline';
  }

  String _resolveSenderName(String senderId, String fallbackName) {
    if (senderId == _myUserId) {
      return widget.user.isSuperAdmin
          ? 'REGEN-SUPPORT'
          : (widget.user.name.isNotEmpty ? widget.user.name : widget.user.username);
    }
    if (fallbackName == 'REGEN-SUPPORT' || fallbackName == 'ReGen Support') {
      return 'REGEN-SUPPORT';
    }
    final contact = _findContactById(senderId);
    if (contact != null) {
      if (contact.role.toLowerCase() == 'param' && !widget.user.isSuperAdmin) {
        return 'REGEN-SUPPORT';
      }
      if (contact.displayName.isNotEmpty) {
        return contact.displayName;
      }
    }
    return fallbackName;
  }

  // ═══════════════════════════════════════════════════════════════
  // REAL-TIME SOCKET & DATA LOADING
  // ═══════════════════════════════════════════════════════════════

  int _compareMessageTimestamps(DirectMessageModel a, DirectMessageModel b) {
    final dtA = DateTime.tryParse(a.timestamp);
    final dtB = DateTime.tryParse(b.timestamp);
    if (dtA != null && dtB != null) {
      return dtA.compareTo(dtB);
    }
    return a.timestamp.compareTo(b.timestamp);
  }

  List<DirectMessageModel> _mergeDirectMessages(
    List<DirectMessageModel> base,
    List<DirectMessageModel> incoming,
  ) {
    final merged = List<DirectMessageModel>.from(base);
    for (final msg in incoming) {
      final idx = merged.indexWhere((m) =>
          (msg.id.isNotEmpty && m.id == msg.id) ||
          (m.id.startsWith('local-dm-') &&
              (_isFromMe(m.senderId) && _isFromMe(msg.senderId) || m.senderId == msg.senderId) &&
              m.content == msg.content));
      if (idx >= 0) {
        final prev = merged[idx];
        final preservedPlain = msg.decryptedContent ??
            (prev.decryptedContent != null && prev.content == msg.content
                ? prev.decryptedContent
                : null);
        final mergedReadBy = <String>{...prev.readBy, ...msg.readBy}.toList();
        merged[idx] = msg.copyWith(
          decryptedContent: preservedPlain,
          readBy: mergedReadBy,
        );
      } else {
        merged.add(msg);
      }
    }
    merged.sort(_compareMessageTimestamps);
    return merged;
  }

  int _compareTeamMessageTimestamps(TeamMessageModel a, TeamMessageModel b) {
    final dtA = DateTime.tryParse(a.timestamp);
    final dtB = DateTime.tryParse(b.timestamp);
    if (dtA != null && dtB != null) {
      return dtA.compareTo(dtB);
    }
    return a.timestamp.compareTo(b.timestamp);
  }

  bool _isSameTeamMessage(TeamMessageModel a, TeamMessageModel b) {
    if (a.id.isNotEmpty && b.id.isNotEmpty && a.id == b.id) return true;
    if (a.messageId.isNotEmpty && b.messageId.isNotEmpty && a.messageId == b.messageId) {
      return true;
    }
    if (a.messageId.isNotEmpty && b.id.isNotEmpty && a.messageId == b.id) return true;
    if (b.messageId.isNotEmpty && a.id.isNotEmpty && b.messageId == a.id) return true;
    final isLocalOpt = a.id.startsWith('local-') || b.id.startsWith('local-');
    if (isLocalOpt &&
        a.senderId == b.senderId &&
        a.content == b.content &&
        a.attachments.length == b.attachments.length) {
      return true;
    }
    return false;
  }

  /// Idempotently merges team messages across optimistic sends, HTTP responses,
  /// Socket.IO `message:change` broadcasts, and REST history refreshes.
  List<TeamMessageModel> _mergeTeamMessages(
    List<TeamMessageModel> base,
    List<TeamMessageModel> incoming,
  ) {
    final merged = List<TeamMessageModel>.from(base);
    for (final msg in incoming) {
      final idx = merged.indexWhere((m) => _isSameTeamMessage(m, msg));
      if (idx >= 0) {
        final existing = merged[idx];
        // Prefer canonical persisted record (non-local id, or fuller metadata)
        if (existing.id.startsWith('local-') || !msg.id.startsWith('local-')) {
          merged[idx] = msg;
        }
      } else {
        merged.add(msg);
      }
    }
    merged.sort(_compareTeamMessageTimestamps);
    return merged;
  }

  void _attachSocketListeners() {
    final socket = MessengerSocketService.instance;
    _socketSubs.addAll([
      socket.onConnectionChange.listen((connected) {
        if (!mounted) return;
        setState(() => _socketConnected = connected);
        if (connected) {
          if (_activeTab == 0 && _activeConversation != null) {
            socket.setActiveConversation(_activeConversation!.conversationId);
            _refreshActiveDmMessages();
          }
          if (_activeTab == 1 && _showTeamChannelTab) {
            socket.setTeamChannelActive(true);
            _refreshTeamMessages();
          }
          _refreshConversations();
        }
      }),
      socket.onMessageChange.listen((payload) {
        if (!_showTeamChannelTab || !mounted) return;
        final rawMsg = payload['message'];
        final action = (payload['action'] ?? '').toString();
        if ((action == 'create' || action == 'created') && rawMsg is Map) {
          final teamMsg = TeamMessageModel.fromJson(normalizeJsonMap(rawMsg));
          if (teamMsg.id.isNotEmpty || teamMsg.messageId.isNotEmpty) {
            final hadBefore = _teamMessages.any((m) => _isSameTeamMessage(m, teamMsg));
            setState(() {
              _teamMessages = _mergeTeamMessages(_teamMessages, [teamMsg]);
            });
            if (!hadBefore && (_isAtBottom || teamMsg.senderId == _myUserId)) {
              _scrollToBottom();
            }
            return;
          }
        }
        _refreshTeamMessages();
      }),
      socket.onDmChange.listen((payload) async {
        try {
          final action = (payload['action'] ?? '').toString();
          final rawMsg = payload['message'];
          String convId = (payload['conversationId'] ?? '').toString().trim();
          if (convId.isEmpty && rawMsg is Map) {
            convId = (rawMsg['conversationId'] ?? '').toString().trim();
          }

          if (_activeConversation != null &&
              convId.isNotEmpty &&
              convId == _activeConversation!.conversationId.trim()) {
            if (payload['publicKeys'] is Map) {
              final newKeys = <String, String>{};
              (payload['publicKeys'] as Map).forEach((k, v) {
                if (v != null) newKeys[k.toString()] = v.toString();
              });
              _messengerService.cacheKeys(_activeConversation!.conversationId, newKeys);
              final merged = Map<String, String>.from(_activeConversation!.publicKeys)..addAll(newKeys);
              _activeConversation = _activeConversation!.copyWith(publicKeys: merged);
            }

            // Real-time WhatsApp-like in-place read receipt updates (grey ticks -> blue ticks)
            if (action == 'read') {
              final readUserId = (payload['userId'] ?? '').toString().trim();
              final readByList = (payload['readBy'] is List)
                  ? (payload['readBy'] as List).map((e) => e.toString()).where((s) => s.isNotEmpty).toList()
                  : <String>[];
              if (mounted) {
                setState(() {
                  _directMessages = _directMessages.map<DirectMessageModel>((m) {
                    final updatedReadBy = Set<String>.from(m.readBy);
                    if (readUserId.isNotEmpty) updatedReadBy.add(readUserId);
                    if (readByList.isNotEmpty) updatedReadBy.addAll(readByList);
                    return m.copyWith(readBy: updatedReadBy.toList());
                  }).toList();
                  if (_isFromMe(readUserId)) {
                    _conversations = _conversations
                        .map((c) => c.conversationId == convId ? c.copyWith(unreadCount: 0) : c)
                        .toList();
                  }
                });
              }
            }

            // Real-time instant append & decryption for zero latency (insert BEFORE any network key-setup awaits)
            if (rawMsg is Map && (action == 'create' || action == 'created' || action.isEmpty)) {
              final incomingMsg = DirectMessageModel.fromJson(normalizeJsonMap(rawMsg));
              final targetConvId = incomingMsg.conversationId.trim().isNotEmpty
                  ? incomingMsg.conversationId.trim()
                  : convId;
              if (targetConvId != _activeConversation!.conversationId.trim()) {
                return;
              }
              final isMine = _isFromMe(incomingMsg.senderId);

              DirectMessageModel initialMsg = incomingMsg;
              if (incomingMsg.encrypted && incomingMsg.iv.isNotEmpty && _activeSharedKey != null) {
                final plain = await E2eCryptoService.decryptMessage(
                  _activeSharedKey!,
                  incomingMsg.content,
                  incomingMsg.iv,
                );
                initialMsg = incomingMsg.copyWith(
                  decryptedContent: (plain != '🔒 Unable to decrypt') ? plain : '🔒 Encrypted message',
                );
              } else if (incomingMsg.encrypted) {
                initialMsg = incomingMsg.copyWith(decryptedContent: '🔒 Encrypted message');
              }

              // Insert immediately so UI updates without waiting on extra HTTP roundtrips
              if (mounted && _activeConversation?.conversationId.trim() == targetConvId) {
                setState(() {
                  final beforeCount = _directMessages.length;
                  _directMessages = _mergeDirectMessages(_directMessages, [initialMsg]);
                  final addedNew = _directMessages.length > beforeCount;
                  if (addedNew && !_isAtBottom && !isMine) {
                    _unreadBelowCount++;
                  }
                });

                if (_isAtBottom || isMine) {
                  _scrollToBottom();
                }

                // Only emit receiver read receipt AFTER the message is actually inserted & visible in the active foreground chat
                final isForeground = WidgetsBinding.instance.lifecycleState == null ||
                    WidgetsBinding.instance.lifecycleState == AppLifecycleState.resumed;
                if (!isMine && (_isAtBottom || _directMessages.isNotEmpty) && isForeground) {
                  _markCurrentConversationRead();
                }
              }

              // Extract latest publicKeys from socket payload if provided
              if (payload['publicKeys'] is Map) {
                final freshKeys = <String, String>{};
                (payload['publicKeys'] as Map).forEach((k, v) {
                  if (v != null) freshKeys[k.toString()] = v.toString();
                });
                if (freshKeys.isNotEmpty) {
                  _messengerService.cacheKeys(targetConvId, freshKeys);
                  final merged = Map<String, String>.from(_activeConversation!.publicKeys)..addAll(freshKeys);
                  _activeConversation = _activeConversation!.copyWith(publicKeys: merged);
                }
              }

              // If encrypted and either shared key wasn't cached yet OR decryption failed with a stale key, refresh E2E & retry
              final needsKeyRetry = incomingMsg.encrypted &&
                  incomingMsg.iv.isNotEmpty &&
                  (initialMsg.decryptedContent == null ||
                      initialMsg.decryptedContent == '🔒 Encrypted message');
              if (needsKeyRetry) {
                await _setupE2eForConversation(_activeConversation!);
                if (_activeSharedKey != null && mounted && _activeConversation?.conversationId.trim() == targetConvId) {
                  final plain = await E2eCryptoService.decryptMessage(
                    _activeSharedKey!,
                    incomingMsg.content,
                    incomingMsg.iv,
                  );
                  final resolved = incomingMsg.copyWith(
                    decryptedContent: (plain != '🔒 Unable to decrypt') ? plain : '🔒 Encrypted message',
                  );
                  if (mounted && _activeConversation?.conversationId.trim() == targetConvId) {
                    setState(() {
                      _directMessages = _mergeDirectMessages(_directMessages, [resolved]);
                    });
                  }
                }
              }
            } else if (action == 'edit' || action == 'update') {
              if (rawMsg is Map) {
                final editedMsg = DirectMessageModel.fromJson(normalizeJsonMap(rawMsg));
                if (mounted) {
                  setState(() {
                    _directMessages = _mergeDirectMessages(_directMessages, [editedMsg]);
                  });
                }
              } else {
                await _refreshActiveDmMessages();
              }
            } else if (action == 'delete') {
              final delId = (payload['messageId'] ?? '').toString();
              if (delId.isNotEmpty && mounted) {
                setState(() {
                  _directMessages.removeWhere((m) => m.id == delId);
                });
              }
            }
          }
        } catch (_) {}
        _refreshConversations();
      }),
      socket.onDmKeyExchange.listen((payload) async {
        final convId = (payload['conversationId'] ?? '').toString();
        if (_activeConversation != null && convId == _activeConversation!.conversationId) {
          final newKeys = <String, String>{};
          if (payload['publicKeys'] is Map) {
            (payload['publicKeys'] as Map).forEach((k, v) {
              if (v != null) newKeys[k.toString()] = v.toString();
            });
          }
          if (payload['userId'] != null && payload['publicKey'] != null) {
            newKeys[payload['userId'].toString()] = payload['publicKey'].toString();
          }
          if (newKeys.isNotEmpty) {
            _messengerService.cacheKeys(convId, newKeys);
            final merged = Map<String, String>.from(_activeConversation!.publicKeys)..addAll(newKeys);
            _activeConversation = _activeConversation!.copyWith(publicKeys: merged);
          }
          await _setupE2eForConversation(_activeConversation!);
          await _refreshActiveDmMessages();
        }
        _refreshConversations();
      }),
      socket.onPresenceUpdate.listen((payload) {
        final uid = (payload['userId'] ?? '').toString();
        final online = payload['online'] == true;
        final lastActive = payload['lastActive']?.toString();
        if (uid.isEmpty || !mounted) return;
        setState(() {
          _contacts = _contacts
              .map((c) => c.userId == uid ? c.copyWith(online: online, lastActive: lastActive) : c)
              .toList();
          _conversations = _conversations
              .map((c) => (!c.isGroup && c.otherUserId == uid)
                  ? c.copyWith(otherUserOnline: online)
                  : c)
              .toList();
          if (_activeConversation != null &&
              !_activeConversation!.isGroup &&
              _activeConversation!.otherUserId == uid) {
            _activeConversation = _activeConversation!.copyWith(otherUserOnline: online);
          }
        });
      }),
    ]);
  }

  Future<void> _fetchSupportDirectory() async {
    if (!widget.user.isSuperAdmin) return;
    if (mounted) {
      setState(() {
        _isLoadingSupportDirectory = true;
        _supportDirectoryError = null;
      });
    }
    try {
      final list = await _messengerService.getSupportDirectory(user: widget.user);
      if (!mounted) return;
      setState(() {
        _supportDirectory = list;
        _isLoadingSupportDirectory = false;
        _supportDirectoryError = null;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _isLoadingSupportDirectory = false;
        _supportDirectoryError = e.toString().replaceFirst('Exception: ', '');
      });
    }
  }

  Future<void> _loadOlderDmMessages() async {
    final conv = _activeConversation;
    if (conv == null || _isLoadingOlderDm || !_hasMoreDmMessages) return;
    final currentMsgs = _directMessages
        .where((m) => m.conversationId == conv.conversationId)
        .toList();
    if (currentMsgs.isEmpty) return;

    setState(() => _isLoadingOlderDm = true);
    final prevMaxExtent =
        _scrollController.hasClients ? _scrollController.position.maxScrollExtent : 0.0;
    final prevOffset =
        _scrollController.hasClients ? _scrollController.position.pixels : 0.0;

    try {
      final oldest = currentMsgs.first;
      final beforeIso = oldest.timestamp;
      if (beforeIso.isEmpty) return;
      final olderRaw = await _messengerService.getDirectMessagesPaginated(
        user: widget.user,
        conversationId: conv.conversationId,
        limit: 40,
        before: beforeIso,
      );
      if (!mounted || _activeConversation?.conversationId != conv.conversationId) return;
      if (olderRaw.length < 40) {
        _hasMoreDmMessages = false;
      }
      if (olderRaw.isNotEmpty) {
        final decrypted = await _decryptMessageList(olderRaw, _activeSharedKey);
        if (!mounted || _activeConversation?.conversationId != conv.conversationId) return;
        setState(() {
          _directMessages = _mergeDirectMessages(_directMessages, decrypted);
        });
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (_scrollController.hasClients) {
            final newMaxExtent = _scrollController.position.maxScrollExtent;
            final delta = newMaxExtent - prevMaxExtent;
            if (delta > 0) {
              _scrollController.jumpTo(prevOffset + delta);
            }
          }
        });
      }
    } finally {
      if (mounted) setState(() => _isLoadingOlderDm = false);
    }
  }

  Future<void> _loadMessengerData() async {
    // Immediately hydrate cached conversations & team messages from SQLite
    try {
      final cachedResults = await Future.wait([
        _showTeamChannelTab
            ? _messengerService.getCachedTeamMessages(user: widget.user, limit: 50)
            : Future.value(<TeamMessageModel>[]),
        _messengerService.getCachedConversations(user: widget.user),
        _messengerService.getCachedAuthorizedContacts(user: widget.user),
      ]);
      if (mounted &&
          ((cachedResults[0] as List).isNotEmpty ||
              (cachedResults[1] as List).isNotEmpty ||
              (cachedResults[2] as List).isNotEmpty)) {
        setState(() {
          if ((cachedResults[0] as List).isNotEmpty) {
            _teamMessages = cachedResults[0] as List<TeamMessageModel>;
          }
          if ((cachedResults[1] as List).isNotEmpty) {
            _conversations = cachedResults[1] as List<DmConversationModel>;
          }
          if ((cachedResults[2] as List).isNotEmpty) {
            _contacts = (cachedResults[2] as List<MessengerContactModel>)
                .where((c) => c.userId != _myUserId)
                .toList();
          }
          _isLoading = false;
        });
      } else {
        setState(() => _isLoading = true);
      }
    } catch (_) {
      setState(() => _isLoading = true);
    }

    try {
      final results = await Future.wait([
        _showTeamChannelTab
            ? _messengerService.getTeamMessages(user: widget.user)
            : Future.value(<TeamMessageModel>[]),
        _messengerService.getConversations(user: widget.user),
        _loadAuthorizedContacts(),
      ]);
      if (!mounted) return;
      setState(() {
        final fetchedTeam = results[0] as List<TeamMessageModel>;
        final fetchedConvos = results[1] as List<DmConversationModel>;
        if (fetchedTeam.isNotEmpty || ConnectivityService.instance.online) {
          _teamMessages = _mergeTeamMessages(_teamMessages, fetchedTeam);
        }
        if (fetchedConvos.isNotEmpty || ConnectivityService.instance.online) {
          _conversations = fetchedConvos;
        }
        _contacts = results[2] as List<MessengerContactModel>;
        _isLoading = false;
      });
      if (widget.user.isSuperAdmin) {
        unawaited(_fetchSupportDirectory());
      }
      final pendingPayload = DashboardNavigation.takePendingConversationPayload();
      if (pendingPayload != null) {
        unawaited(_openConversationFromPayload(pendingPayload));
      }
    } catch (_) {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  /// Opens a deep-linked conversation, caller thread, or Team Channel from a notification tap.
  Future<void> _openConversationFromPayload(Map<String, dynamic> payload) async {
    if (!mounted) return;
    final convId = (payload['conversationId'] ?? '').toString().trim();
    final peerId = (payload['callerId'] ?? payload['senderId'] ?? '').toString().trim();
    final type = (payload['type'] ?? '').toString().toLowerCase().trim();

    if (type == 'team_message' && convId.isEmpty && _showTeamChannelTab) {
      setState(() {
        _activeConversation = null;
        _activeTab = 1;
      });
      _notifyChatState();
      await _refreshTeamMessages();
      return;
    }

    if (_activeTab != 0) {
      setState(() => _activeTab = 0);
    }

    // 1. Direct match by conversationId in loaded list or fresh server fetch
    if (convId.isNotEmpty) {
      var target = _conversations
          .where((c) => c.conversationId.trim() == convId)
          .firstOrNull;
      if (target == null) {
        final refreshed = await _messengerService.getConversations(user: widget.user);
        if (!mounted) return;
        if (refreshed.isNotEmpty) {
          setState(() => _conversations = refreshed);
        }
        target = _conversations
            .where((c) => c.conversationId.trim() == convId)
            .firstOrNull;
      }
      if (target != null) {
        await _openConversation(target);
        return;
      }
    }

    // 2. Match or create 1:1 conversation by callerId / senderId (e.g. missed call tap)
    if (peerId.isNotEmpty) {
      final peerLower = peerId.toLowerCase();
      final existing = _conversations.where((c) {
        if (c.isGroup) return false;
        return _resolvePeerId(c).trim().toLowerCase() == peerLower ||
            c.otherUserId.trim().toLowerCase() == peerLower ||
            c.participants.any((p) => p.trim().toLowerCase() == peerLower);
      }).firstOrNull;
      if (existing != null) {
        await _openConversation(existing);
        return;
      }

      final contact = _findContactById(peerId);
      if (contact != null) {
        await _startNewChatWith(contact);
        return;
      }

      final conv = await _messengerService.getOrCreateConversation(
        user: widget.user,
        recipientId: peerId,
      );
      if (!mounted) return;
      if (conv != null) {
        final fallbackName =
            (payload['callerName'] ?? payload['senderName'] ?? 'Colleague')
                .toString()
                .trim();
        final hydrated = DmConversationModel(
          conversationId: conv.conversationId,
          participants: conv.participants,
          isGroup: conv.isGroup,
          name: conv.name,
          scope: conv.scope,
          createdBy: conv.createdBy,
          otherUserId: conv.otherUserId.isNotEmpty ? conv.otherUserId : peerId,
          otherUserName:
              conv.otherUserName.isNotEmpty ? conv.otherUserName : fallbackName,
          otherUserRole: conv.otherUserRole,
          otherUserOnline: conv.otherUserOnline,
          lastMessage: conv.lastMessage,
          lastTimestamp: conv.lastTimestamp,
          unreadCount: conv.unreadCount,
          publicKeys: conv.publicKeys,
          participantDetails: conv.participantDetails,
        );
        if (!_conversations.any((c) => c.conversationId == hydrated.conversationId)) {
          setState(() => _conversations.insert(0, hydrated));
        }
        await _openConversation(hydrated);
      }
    }
  }

  Future<List<MessengerContactModel>> _loadAuthorizedContacts() async {
    final serverContacts = await _messengerService.getAuthorizedContacts(user: widget.user);
    if (serverContacts.isNotEmpty) {
      return serverContacts.where((c) => c.userId != _myUserId).toList();
    }

    try {
      final rawUsers = await _dashboardService.getUsers(isSuperAdmin: widget.user.isSuperAdmin);
      return rawUsers
          .where((u) {
            final uid = u.userId.isNotEmpty ? u.userId : u.id;
            if (uid.isEmpty || uid == _myUserId) return false;
            final role = u.role.toLowerCase();
            if (widget.user.isSuperAdmin) {
              return role == 'owner' || role == 'admin';
            }
            if (widget.user.companyId != null &&
                widget.user.companyId!.isNotEmpty &&
                u.companyId != null &&
                u.companyId!.isNotEmpty) {
              return u.companyId == widget.user.companyId;
            }
            return true;
          })
          .map(
            (u) => MessengerContactModel(
              id: u.id,
              userId: u.userId.isNotEmpty ? u.userId : u.id,
              username: u.username,
              name: u.name.isNotEmpty ? u.name : u.username,
              role: u.role,
              companyId: u.companyId,
              company: u.company ?? '',
              designation: u.designation ?? '',
              department: u.department ?? '',
              avatar: u.avatar ?? '',
            ),
          )
          .toList();
    } catch (_) {
      return [];
    }
  }

  Future<void> _refreshTeamMessages() async {
    final msgs = await _messengerService.getTeamMessages(user: widget.user);
    if (mounted) {
      setState(() => _teamMessages = _mergeTeamMessages(_teamMessages, msgs));
      _scrollToBottom();
    }
  }

  Future<void> _refreshConversations() async {
    final convos = await _messengerService.getConversations(user: widget.user);
    if (mounted) {
      setState(() => _conversations = convos);
    }
  }

  Future<void> _refreshActiveDmMessages() async {
    final conv = _activeConversation;
    if (conv == null) return;
    final freshKeys = _messengerService.getCachedKeys(conv.conversationId);
    if (freshKeys != null && freshKeys.isNotEmpty) {
      final merged = Map<String, String>.from(conv.publicKeys)..addAll(freshKeys);
      _activeConversation = conv.copyWith(publicKeys: merged);
      if (_activeSharedKey == null) {
        await _setupE2eForConversation(_activeConversation!);
      }
    }
    final raw = await _messengerService.getDirectMessages(
      user: widget.user,
      conversationId: conv.conversationId,
    );
    final decrypted = await _decryptMessageList(raw, _activeSharedKey);
    if (mounted) {
      setState(() {
        _directMessages = _mergeDirectMessages(
          _directMessages.where((m) => m.conversationId == conv.conversationId).toList(),
          decrypted,
        );
      });
      if (_isAtBottom) _scrollToBottom();
    }
  }

  void _scrollToBottom() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scrollController.hasClients) {
        _scrollController.animateTo(
          _scrollController.position.maxScrollExtent,
          duration: const Duration(milliseconds: 220),
          curve: Curves.easeOut,
        );
      }
    });
  }

  // ═══════════════════════════════════════════════════════════════
  // E2E ENCRYPTION & MESSAGING ACTIONS
  // ═══════════════════════════════════════════════════════════════

  String? _findMyKeyOnServer(DmConversationModel conv) {
    final myCandidates = <String>{
      _myUserId.trim().toLowerCase(),
      widget.user.userId.trim().toLowerCase(),
      widget.user.username.trim().toLowerCase(),
      widget.user.id.trim().toLowerCase(),
    }..removeWhere((s) => s.isEmpty);

    for (final entry in conv.publicKeys.entries) {
      if (myCandidates.contains(entry.key.trim().toLowerCase()) && entry.value.trim().isNotEmpty) {
        return entry.value;
      }
    }
    return null;
  }

  String? _resolvePeerPublicKey(DmConversationModel conv) {
    final myCandidates = <String>{
      _myUserId.trim().toLowerCase(),
      widget.user.userId.trim().toLowerCase(),
      widget.user.username.trim().toLowerCase(),
      widget.user.id.trim().toLowerCase(),
    }..removeWhere((s) => s.isEmpty);

    final peerCandidates = <String>{
      conv.otherUserId.trim().toLowerCase(),
      conv.otherUserName.trim().toLowerCase(),
    }..removeWhere((s) => s.isEmpty);

    final contact = _findContactById(conv.otherUserId);
    if (contact != null) {
      if (contact.userId.trim().isNotEmpty) peerCandidates.add(contact.userId.trim().toLowerCase());
      if (contact.username.trim().isNotEmpty) peerCandidates.add(contact.username.trim().toLowerCase());
      if (contact.id.trim().isNotEmpty) peerCandidates.add(contact.id.trim().toLowerCase());
    }

    // 1. Direct match with peerCandidates
    for (final entry in conv.publicKeys.entries) {
      if (peerCandidates.contains(entry.key.trim().toLowerCase()) && entry.value.trim().isNotEmpty) {
        return entry.value;
      }
    }

    // 2. In 1-on-1 conversations, ANY key that is NOT mine is the peer's key!
    if (!conv.isGroup) {
      for (final entry in conv.publicKeys.entries) {
        if (!myCandidates.contains(entry.key.trim().toLowerCase()) && entry.value.trim().isNotEmpty) {
          return entry.value;
        }
      }
    }

    return null;
  }

  bool _keysMatch(String? a, String? b) {
    if (a == null || b == null) return false;
    if (a.trim() == b.trim()) return true;
    try {
      dynamic ma = jsonDecode(a);
      if (ma is String) ma = jsonDecode(ma);
      dynamic mb = jsonDecode(b);
      if (mb is String) mb = jsonDecode(mb);
      if (ma is Map && mb is Map) {
        return ma['x'] == mb['x'] && ma['y'] == mb['y'];
      }
    } catch (_) {}
    return false;
  }

  Future<void> _setupE2eForConversation(DmConversationModel conv) async {
    if (conv.isGroup || conv.scope == 'company_support') {
      if (mounted) {
        setState(() {
          _activeSharedKey = null;
          _e2eActive = false;
        });
      }
      return;
    }

    try {
      final persistedKeys = await _messengerService.getPersistedKeys(
        user: widget.user,
        conversationId: conv.conversationId,
      );
      if (persistedKeys.isNotEmpty) {
        final mergedKeys = Map<String, String>.from(persistedKeys)..addAll(conv.publicKeys);
        conv = conv.copyWith(publicKeys: mergedKeys);
        if (mounted && _activeConversation?.conversationId == conv.conversationId) {
          _activeConversation = conv;
        }
      }

      String? activeLocalPub;
      // 1. First check if server has our persistent keypair for this conversation
      final serverMyKey = await _messengerService.getUserConversationKey(
        user: widget.user,
        conversationId: conv.conversationId,
      );
      if (serverMyKey.privateKey != null && serverMyKey.privateKey!.isNotEmpty) {
        await E2eCryptoService.storeImportedPrivateKey(
          conv.conversationId,
          serverMyKey.privateKey!,
          userId: _myUserId,
        );
        activeLocalPub =
            await E2eCryptoService.getStoredPublicKey(conv.conversationId, userId: _myUserId) ??
            serverMyKey.publicKey;
      } else {
        // Fall back to local keypair or generate a new persistent keypair
        final hasLocal = await E2eCryptoService.hasKeyPair(conv.conversationId, userId: _myUserId);
        if (hasLocal) {
          activeLocalPub = await E2eCryptoService.getStoredPublicKey(conv.conversationId, userId: _myUserId);
        } else {
          activeLocalPub = await E2eCryptoService.generateKeyPair(conv.conversationId, userId: _myUserId);
        }
        final priv = await E2eCryptoService.getStoredPrivateKey(conv.conversationId, userId: _myUserId);
        if (serverMyKey.ok && priv != null && activeLocalPub != null) {
          await _messengerService.storeUserConversationKey(
            user: widget.user,
            conversationId: conv.conversationId,
            privateKeyJwkJson: priv,
            publicKeyJwkJson: activeLocalPub,
          );
        }
      }

      final myKeyOnServer = _findMyKeyOnServer(conv);
      if (activeLocalPub != null && activeLocalPub.isNotEmpty) {
        // Always ensure server has our current active public key so peers never encrypt with outdated keys
        if (myKeyOnServer == null || !_keysMatch(myKeyOnServer, activeLocalPub)) {
          await _messengerService.storePublicKey(
            user: widget.user,
            conversationId: conv.conversationId,
            publicKeyJwkJson: activeLocalPub,
          );
          final updatedKeys = Map<String, String>.from(conv.publicKeys)..[_myUserId] = activeLocalPub;
          conv = conv.copyWith(publicKeys: updatedKeys);
          if (mounted && _activeConversation?.conversationId == conv.conversationId) {
            _activeConversation = conv;
          }
        }
      }

      // Always fetch latest conversation public keys from server so we never encrypt/decrypt with stale cached peer keys
      final freshKeys = await _messengerService.getConversationKeys(
        user: widget.user,
        conversationId: conv.conversationId,
      );
      if (freshKeys.isNotEmpty) {
        final merged = Map<String, String>.from(conv.publicKeys)..addAll(freshKeys);
        conv = conv.copyWith(publicKeys: merged);
        if (mounted && _activeConversation?.conversationId == conv.conversationId) {
          _activeConversation = conv;
        }
      }
      var peerPub = _resolvePeerPublicKey(conv);

      if (peerPub != null && peerPub.isNotEmpty) {
        final shared = await E2eCryptoService.deriveSharedKey(
          conv.conversationId,
          peerPub,
          userId: _myUserId,
        );
        if (shared == null) {
          debugPrint('[ReGenE2E] deriveSharedKey returned null for conv=${conv.conversationId}');
        } else {
          debugPrint('[ReGenE2E] setup ok conv=${conv.conversationId}');
        }
        if (mounted) {
          setState(() {
            _activeSharedKey = shared;
            _e2eActive = shared != null;
          });
          if (shared != null && _directMessages.isNotEmpty) {
            final decrypted = await _decryptMessageList(_directMessages, shared);
            if (mounted) setState(() => _directMessages = decrypted);
          }
        }
      } else if (mounted) {
        debugPrint('[ReGenE2E] peerPub missing for conv=${conv.conversationId}');
        setState(() {
          _activeSharedKey = null;
          _e2eActive = false;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _activeSharedKey = null;
          _e2eActive = false;
        });
      }
    }
  }

  Future<List<DirectMessageModel>> _decryptMessageList(
    List<DirectMessageModel> list,
    SecretKey? key,
  ) async {
    final out = <DirectMessageModel>[];
    SecretKey? effectiveKey = key ?? _activeSharedKey;

    if (effectiveKey == null && _activeConversation != null && !_activeConversation!.isGroup) {
      var peerPub = _resolvePeerPublicKey(_activeConversation!);
      if (peerPub == null || peerPub.isEmpty) {
        final freshKeys = await _messengerService.getConversationKeys(
          user: widget.user,
          conversationId: _activeConversation!.conversationId,
        );
        if (freshKeys.isNotEmpty) {
          final merged = Map<String, String>.from(_activeConversation!.publicKeys)..addAll(freshKeys);
          _activeConversation = _activeConversation!.copyWith(publicKeys: merged);
          peerPub = _resolvePeerPublicKey(_activeConversation!);
        }
      }
      if (peerPub != null && peerPub.isNotEmpty) {
        effectiveKey = await E2eCryptoService.deriveSharedKey(
          _activeConversation!.conversationId,
          peerPub,
          userId: _myUserId,
        );
        if (effectiveKey != null && mounted) {
          _activeSharedKey = effectiveKey;
          _e2eActive = true;
        }
      }
    }

    bool didRetryKeyFetch = false;
    for (final m in list) {
      if (!m.encrypted || m.iv.isEmpty) {
        out.add(m);
        continue;
      }
      if (effectiveKey == null) {
        out.add(m.copyWith(decryptedContent: '🔒 Encrypted message'));
        continue;
      }
      var plain = await E2eCryptoService.decryptMessage(effectiveKey, m.content, m.iv);
      if (plain == '🔒 Unable to decrypt' && !didRetryKeyFetch && _activeConversation != null && !_activeConversation!.isGroup) {
        didRetryKeyFetch = true;
        final freshKeys = await _messengerService.getConversationKeys(
          user: widget.user,
          conversationId: _activeConversation!.conversationId,
        );
        if (freshKeys.isNotEmpty) {
          final merged = Map<String, String>.from(_activeConversation!.publicKeys)..addAll(freshKeys);
          _activeConversation = _activeConversation!.copyWith(publicKeys: merged);
          final freshPeerPub = _resolvePeerPublicKey(_activeConversation!);
          if (freshPeerPub != null && freshPeerPub.isNotEmpty) {
            final freshShared = await E2eCryptoService.deriveSharedKey(
              _activeConversation!.conversationId,
              freshPeerPub,
              userId: _myUserId,
            );
            if (freshShared != null) {
              effectiveKey = freshShared;
              if (mounted) {
                _activeSharedKey = freshShared;
                _e2eActive = true;
              }
              plain = await E2eCryptoService.decryptMessage(effectiveKey, m.content, m.iv);
            }
          }
        }
      }

      if (plain == '🔒 Unable to decrypt') {
        debugPrint('[ReGenE2E] decrypt failed msgId=${m.id}');
        out.add(m.copyWith(decryptedContent: '🔒 Encrypted message'));
      } else {
        out.add(m.copyWith(decryptedContent: plain));
      }
    }
    return out;
  }

  void _closeActiveConversation() {
    MessengerStore.instance.dispatch(const CloseConversationAction());
    setState(() {
      _activeConversation = null;
      _activeSharedKey = null;
      _e2eActive = false;
      _isAtBottom = true;
      _unreadBelowCount = 0;
    });
    _notifyChatState();
  }

  Future<void> _openConversation(DmConversationModel conv) async {
    final cached = _messengerService.getCachedKeys(conv.conversationId);
    if (cached != null && cached.isNotEmpty) {
      final merged = Map<String, String>.from(conv.publicKeys)..addAll(cached);
      conv = conv.copyWith(publicKeys: merged);
    }

    MessengerStore.instance.dispatch(OpenConversationAction(conv.conversationId));
    setState(() {
      _activeConversation = conv;
      _directMessages = [];
      _isLoadingDm = true;
      _activeSharedKey = null;
      _e2eActive = false;
      _isAtBottom = true;
      _unreadBelowCount = 0;
      _hasMoreDmMessages = true;
      _isLoadingOlderDm = false;
    });
    _notifyChatState();

    await _setupE2eForConversation(conv);

    // Immediately show cached messages from SQLite if available
    final cachedRaw = await _messengerService.getCachedDirectMessages(
      user: widget.user,
      conversationId: conv.conversationId,
      limit: 40,
    );
    if (cachedRaw.isNotEmpty && mounted && _activeConversation?.conversationId == conv.conversationId) {
      final cachedDecrypted = await _decryptMessageList(cachedRaw, _activeSharedKey);
      if (mounted && _activeConversation?.conversationId == conv.conversationId) {
        setState(() {
          _directMessages = _mergeDirectMessages(_directMessages, cachedDecrypted);
          _isLoadingDm = false;
        });
        _scrollToBottom();
      }
    }

    final rawMsgs = await _messengerService.getDirectMessages(
      user: widget.user,
      conversationId: conv.conversationId,
    );
    if (rawMsgs.length < 40) {
      _hasMoreDmMessages = false;
    }

    final freshKeys = _messengerService.getCachedKeys(conv.conversationId);
    if (freshKeys != null && freshKeys.isNotEmpty) {
      final oldPeerPub = _resolvePeerPublicKey(conv);
      final merged = Map<String, String>.from(conv.publicKeys)..addAll(freshKeys);
      conv = conv.copyWith(publicKeys: merged);
      if (mounted) setState(() => _activeConversation = conv);
      final newPeerPub = _resolvePeerPublicKey(conv);
      if (_activeSharedKey == null || !_keysMatch(oldPeerPub, newPeerPub)) {
        await _setupE2eForConversation(conv);
      }
    }

    final msgs = await _decryptMessageList(rawMsgs, _activeSharedKey);

    if (!mounted || _activeConversation?.conversationId != conv.conversationId) return;
    setState(() {
      _directMessages = _mergeDirectMessages(_directMessages, msgs);
      _isLoadingDm = false;
      _conversations = _conversations
          .map((c) => c.conversationId == conv.conversationId ? c.copyWith(unreadCount: 0) : c)
          .toList();
    });
    _scrollToBottom();
    _markCurrentConversationRead();
  }

  Future<void> _handleSendText({String? overrideText}) async {
    if (!OfflineGuard.ensureOnline(context, actionLabel: 'send messages')) return;
    final text = (overrideText ?? _messageController.text).trim();
    if (text.isEmpty || _isSending) return;

    setState(() => _isSending = true);
    try {
      if (_activeTab == 1 && _showTeamChannelTab) {
        final sent = await _messengerService.sendTeamMessage(
          user: widget.user,
          content: text,
        );
        if (mounted) {
          if (overrideText == null) _messageController.clear();
          final msgToDisplay = sent ??
              TeamMessageModel(
                id: 'local-${DateTime.now().millisecondsSinceEpoch}',
                messageId: 'local-${DateTime.now().millisecondsSinceEpoch}',
                senderId: _myUserId,
                senderName: widget.user.name.isNotEmpty
                    ? widget.user.name
                    : widget.user.username,
                content: text,
                timestamp: DateTime.now().toIso8601String(),
              );
          setState(() {
            _teamMessages = _mergeTeamMessages(_teamMessages, [msgToDisplay]);
            _isSending = false;
          });
          _scrollToBottom();
        }
      } else if (_activeConversation != null) {
        String contentToSend = text;
        bool encrypted = false;
        String iv = '';

        if (_activeSharedKey != null && _e2eActive) {
          try {
            final enc = await E2eCryptoService.encryptMessage(_activeSharedKey!, text);
            contentToSend = enc.ciphertext;
            encrypted = true;
            iv = enc.iv;
          } catch (_) {
            contentToSend = text;
            encrypted = false;
            iv = '';
          }
        }

        final sent = await _messengerService.sendDirectMessage(
          user: widget.user,
          conversationId: _activeConversation!.conversationId,
          content: contentToSend,
          encrypted: encrypted,
          iv: iv,
        );
        if (mounted) {
          if (overrideText == null) _messageController.clear();
          final msgToDisplay = (sent ??
                  DirectMessageModel(
                    id: 'local-dm-${DateTime.now().millisecondsSinceEpoch}',
                    conversationId: _activeConversation!.conversationId,
                    senderId: _myUserId,
                    senderName: widget.user.name.isNotEmpty
                        ? widget.user.name
                        : widget.user.username,
                    content: contentToSend,
                    iv: iv,
                    encrypted: encrypted,
                    timestamp: DateTime.now().toIso8601String(),
                  ))
              .copyWith(decryptedContent: text);
          setState(() {
            _directMessages = _mergeDirectMessages(_directMessages, [msgToDisplay]);
            _isSending = false;
          });
          _scrollToBottom();
        }
      } else {
        if (mounted) setState(() => _isSending = false);
      }
    } catch (_) {
      if (mounted) setState(() => _isSending = false);
    }
  }

  Future<void> _handleOpenVoiceRecorder() async {
    final result = await VoiceRecorderSheet.show(context);
    if (result == null || !mounted) return;

    switch (result.action) {
      case VoiceSendAction.discard:
        return;
      case VoiceSendAction.editInChat:
        _messageController.text = result.transcript;
        _messageController.selection = TextSelection.fromPosition(
          TextPosition(offset: _messageController.text.length),
        );
        return;
      case VoiceSendAction.sendText:
        await _handleSendText(overrideText: result.transcript);
        return;
      case VoiceSendAction.sendVoice:
        if (result.base64DataUri == null) return;
        await _sendVoiceAttachment(result);
        return;
    }
  }

  void _openVoiceToTextModal() {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) {
        bool isListening = false;
        bool userWantsListening = false;
        bool speechInitialized = false;
        bool isRestarting = false;
        bool sheetClosed = false;
        int consecutiveErrors = 0;
        String committedText = '';
        String currentSessionText = '';
        String recognizedText = '';
        String statusText = 'Tap mic to dictate message';
        final speech = stt.SpeechToText();

        String combineDictatedText(String committed, String current) {
          final a = committed.trim();
          final b = current.trim();
          if (a.isEmpty) return b;
          if (b.isEmpty) return a;
          return '$a $b';
        }

        void commitCurrentSegment() {
          final seg = currentSessionText.trim();
          if (seg.isNotEmpty) {
            committedText = combineDictatedText(committedText, seg);
            currentSessionText = '';
            recognizedText = committedText;
          }
        }

        return StatefulBuilder(
          builder: (context, setVoiceState) {
            Future<void> beginListeningPass() async {
              if (sheetClosed || !userWantsListening || isRestarting) return;
              isRestarting = true;
              try {
                if (speech.isListening) {
                  await speech.stop();
                }
                if (sheetClosed || !userWantsListening) return;
                if (context.mounted) {
                  setVoiceState(() {
                    isListening = true;
                    statusText = 'Listening... Speak clearly (pauses are preserved)';
                  });
                }
                await speech.listen(
                  onResult: (result) {
                    consecutiveErrors = 0;
                    final words = result.recognizedWords.trim();
                    if (!context.mounted) return;
                    setVoiceState(() {
                      if (result.finalResult) {
                        if (words.isNotEmpty) {
                          committedText = combineDictatedText(committedText, words);
                        }
                        currentSessionText = '';
                      } else {
                        currentSessionText = words;
                      }
                      recognizedText = combineDictatedText(committedText, currentSessionText);
                    });
                  },
                  listenOptions: stt.SpeechListenOptions(
                    partialResults: true,
                    cancelOnError: false,
                    listenMode: stt.ListenMode.dictation,
                    listenFor: const Duration(minutes: 5),
                    pauseFor: const Duration(seconds: 30),
                  ),
                );
              } catch (e) {
                if (context.mounted) {
                  setVoiceState(() {
                    isListening = false;
                    userWantsListening = false;
                    statusText = 'Microphone error: $e';
                  });
                }
              } finally {
                isRestarting = false;
              }
            }

            void scheduleRestartIfActive() {
              if (sheetClosed || !userWantsListening || isRestarting) return;
              commitCurrentSegment();
              Future.delayed(const Duration(milliseconds: 250), () {
                if (!sheetClosed && userWantsListening && context.mounted) {
                  beginListeningPass();
                }
              });
            }

            Future<void> toggleListening() async {
              if (userWantsListening || isListening) {
                userWantsListening = false;
                commitCurrentSegment();
                await speech.stop();
                if (context.mounted) {
                  setVoiceState(() {
                    isListening = false;
                    recognizedText = committedText;
                    statusText = 'Speech recorded. Tap mic to speak more.';
                  });
                }
                return;
              }

              if (!kIsWeb &&
                  (defaultTargetPlatform == TargetPlatform.android ||
                      defaultTargetPlatform == TargetPlatform.iOS)) {
                final perm = await Permission.microphone.request();
                if (!perm.isGranted) {
                  setVoiceState(() {
                    statusText = 'Microphone permission denied. Enable in device settings.';
                  });
                  return;
                }
              }

              try {
                if (!speechInitialized) {
                  speechInitialized = await speech.initialize(
                    onStatus: (status) {
                      if (sheetClosed) return;
                      if (status == 'done' || status == 'notListening') {
                        if (userWantsListening) {
                          scheduleRestartIfActive();
                        } else if (context.mounted) {
                          commitCurrentSegment();
                          setVoiceState(() {
                            isListening = false;
                            recognizedText = committedText;
                            statusText = 'Finished listening. Tap mic to add more.';
                          });
                        }
                      }
                    },
                    onError: (err) {
                      if (sheetClosed) return;
                      final msg = err.errorMsg.toLowerCase();
                      final isSilenceTimeout = msg.contains('no_match') ||
                          msg.contains('speech_timeout') ||
                          msg.contains('no-speech') ||
                          msg.contains('timeout');
                      if (userWantsListening && isSilenceTimeout && consecutiveErrors < 10) {
                        consecutiveErrors++;
                        scheduleRestartIfActive();
                        return;
                      }
                      userWantsListening = false;
                      commitCurrentSegment();
                      if (context.mounted) {
                        setVoiceState(() {
                          isListening = false;
                          recognizedText = committedText;
                          statusText = 'Speech: ${err.errorMsg}';
                        });
                      }
                    },
                  );
                }

                if (speechInitialized) {
                  consecutiveErrors = 0;
                  userWantsListening = true;
                  await beginListeningPass();
                } else {
                  setVoiceState(() {
                    statusText = 'Speech recognition not available on this device.';
                  });
                }
              } catch (e) {
                userWantsListening = false;
                setVoiceState(() {
                  isListening = false;
                  statusText = 'Microphone error: $e';
                });
              }
            }

            return Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                color: CeladonColors.cardBackground,
                borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
                border: Border.all(color: CeladonColors.border, width: 1.2),
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Row(
                        children: const [
                          Icon(Icons.mic_rounded, color: Color(0xFF8B5CF6), size: 20),
                          SizedBox(width: 8),
                          Text(
                            'Voice-to-Text Dictation',
                            style: TextStyle(
                              fontSize: 16,
                              fontWeight: FontWeight.w800,
                              color: CeladonColors.textPrimary,
                            ),
                          ),
                        ],
                      ),
                      IconButton(
                        icon: const Icon(Icons.close_rounded, color: CeladonColors.textMuted, size: 20),
                        onPressed: () {
                          speech.stop();
                          Navigator.pop(ctx);
                        },
                      ),
                    ],
                  ),
                  const Divider(color: CeladonColors.divider, height: 1),
                  const SizedBox(height: 16),
                  Center(
                    child: GestureDetector(
                      onTap: toggleListening,
                      child: AnimatedContainer(
                        duration: const Duration(milliseconds: 300),
                        width: 68,
                        height: 68,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          color: isListening ? CeladonColors.error : const Color(0xFF8B5CF6),
                          boxShadow: [
                            BoxShadow(
                              color: (isListening ? CeladonColors.error : const Color(0xFF8B5CF6)).withValues(alpha: 0.35),
                              blurRadius: 18,
                            ),
                          ],
                        ),
                        child: Icon(
                          isListening ? Icons.stop_rounded : Icons.mic_rounded,
                          size: 34,
                          color: Colors.white,
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: 10),
                  Center(
                    child: Text(
                      statusText,
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: isListening ? FontWeight.w700 : FontWeight.w500,
                        color: isListening ? CeladonColors.error : CeladonColors.textSecondary,
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  if (recognizedText.isNotEmpty) ...[
                    Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: CeladonColors.searchBackground,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: CeladonColors.border),
                      ),
                      child: Text(
                        recognizedText,
                        style: const TextStyle(color: CeladonColors.textPrimary, fontSize: 13),
                      ),
                    ),
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        Expanded(
                          child: ElevatedButton(
                            onPressed: () {
                              sheetClosed = true;
                              userWantsListening = false;
                              speech.stop();
                              if (_messageController.text.isNotEmpty) {
                                _messageController.text = '${_messageController.text.trim()} $recognizedText';
                              } else {
                                _messageController.text = recognizedText;
                              }
                              _messageController.selection = TextSelection.fromPosition(
                                TextPosition(offset: _messageController.text.length),
                              );
                              setState(() {});
                              Navigator.pop(ctx);
                            },
                            style: ElevatedButton.styleFrom(
                              backgroundColor: const Color(0xFF8B5CF6),
                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                            ),
                            child: const Text('Insert Text', style: TextStyle(fontWeight: FontWeight.w700, color: Colors.white)),
                          ),
                        ),
                        const SizedBox(width: 8),
                        ElevatedButton(
                          onPressed: () {
                            speech.stop();
                            Navigator.pop(ctx);
                            _handleSendText(overrideText: recognizedText);
                          },
                          style: ElevatedButton.styleFrom(
                            backgroundColor: CeladonColors.primary,
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                          ),
                          child: const Text('Send Now', style: TextStyle(fontWeight: FontWeight.w700, color: Colors.white)),
                        ),
                      ],
                    ),
                  ],
                ],
              ),
            );
          },
        );
      },
    );
  }

  Future<void> _sendVoiceAttachment(VoiceCaptureResult voice) async {
    if (_isSending) return;
    setState(() => _isSending = true);

    final attachment = <String, dynamic>{
      'name': voice.fileName ?? 'voice-${DateTime.now().millisecondsSinceEpoch}.m4a',
      'type': voice.mimeType ?? 'audio/mp4',
      'size': voice.fileSize,
      'duration': voice.durationSeconds,
      if (voice.transcript.isNotEmpty) 'transcript': voice.transcript,
      'data': voice.base64DataUri,
      'path': voice.base64DataUri,
    };

    try {
      if (_activeTab == 1 && _showTeamChannelTab) {
        final sent = await _messengerService.sendTeamMessage(
          user: widget.user,
          content: '🎤 Voice message',
          attachments: [attachment],
        );
        if (mounted) {
          if (sent != null) {
            setState(() => _teamMessages = _mergeTeamMessages(_teamMessages, [sent]));
          }
          setState(() => _isSending = false);
          _scrollToBottom();
        }
      } else if (_activeConversation != null) {
        final sent = await _messengerService.sendDirectMessage(
          user: widget.user,
          conversationId: _activeConversation!.conversationId,
          content: '🎤 Voice message',
          isVoice: true,
          attachments: [attachment],
        );
        if (mounted) {
          if (sent != null) {
            setState(() {
              _directMessages = _mergeDirectMessages(_directMessages, [sent]);
            });
          }
          setState(() => _isSending = false);
          _scrollToBottom();
        }
      } else {
        if (mounted) setState(() => _isSending = false);
      }
    } catch (_) {
      if (mounted) setState(() => _isSending = false);
    }
  }

  Future<void> _handleOpenMediaPicker() async {
    final picked = await MessengerMediaPicker.showAttachPickerSheet(context);
    if (picked == null || !mounted) return;
    await _sendPickedMedia(picked);
  }

  Future<void> _handleRecordVideo() async {
    final recorded = await MessengerMediaPicker.recordVideo(context);
    if (recorded == null || !mounted) return;
    await _sendPickedMedia(recorded);
  }

  Future<void> _sendPickedMedia(PickedMediaAttachment media) async {
    if (_isSending) return;
    setState(() => _isSending = true);

    final uploaded = await _messengerService.uploadMediaBytes(
      user: widget.user,
      bytes: media.bytes,
      fileName: media.name,
      mimeType: media.mimeType,
    );
    final attPayload = uploaded ?? media.toBackendAttachment();
    final contentText = media.defaultMessageText;

    try {
      if (_activeTab == 1 && _showTeamChannelTab) {
        final sent = await _messengerService.sendTeamMessage(
          user: widget.user,
          content: contentText,
          attachments: [attPayload],
        );
        if (mounted) {
          if (sent != null) {
            setState(() => _teamMessages = _mergeTeamMessages(_teamMessages, [sent]));
          } else {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(
                backgroundColor: CeladonColors.error,
                content: Text('Failed to upload attachment. Please check your connection.'),
              ),
            );
          }
          setState(() => _isSending = false);
          _scrollToBottom();
        }
      } else if (_activeConversation != null) {
        final sent = await _messengerService.sendDirectMessage(
          user: widget.user,
          conversationId: _activeConversation!.conversationId,
          content: contentText,
          isVoice: false,
          attachments: [attPayload],
        );
        if (mounted) {
          if (sent != null) {
            setState(() {
              _directMessages = _mergeDirectMessages(_directMessages, [sent]);
            });
          } else {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(
                backgroundColor: CeladonColors.error,
                content: Text('Failed to upload attachment. Please check your connection.'),
              ),
            );
          }
          setState(() => _isSending = false);
          _scrollToBottom();
        }
      } else {
        if (mounted) setState(() => _isSending = false);
      }
    } catch (_) {
      if (mounted) setState(() => _isSending = false);
    }
  }

  Future<void> _startNewChatWith(MessengerContactModel contact) async {
    // 1. Instant open if conversation already exists in memory
    final existing = _conversations.where((c) {
      if (c.isGroup) return false;
      final peerId = _resolvePeerId(c).toLowerCase();
      final target = contact.userId.trim().toLowerCase();
      final alt = contact.username.trim().toLowerCase();
      final other = c.otherUserId.trim().toLowerCase();
      return peerId == target || peerId == alt || other == target || other == alt;
    }).firstOrNull;

    if (existing != null) {
      await _openConversation(existing);
      return;
    }

    final conv = await _messengerService.getOrCreateConversation(
      user: widget.user,
      recipientId: contact.userId,
    );
    if (!mounted) return;
    if (conv != null) {
      final hydrated = DmConversationModel(
        conversationId: conv.conversationId,
        participants: conv.participants,
        isGroup: conv.isGroup,
        name: conv.name,
        scope: conv.scope,
        createdBy: conv.createdBy,
        otherUserId: contact.userId,
        otherUserName: contact.displayName,
        otherUserRole: contact.role,
        otherUserOnline: contact.online,
        lastMessage: conv.lastMessage,
        lastTimestamp: conv.lastTimestamp,
        unreadCount: conv.unreadCount,
        publicKeys: conv.publicKeys,
        participantDetails: conv.participantDetails,
      );
      if (!_conversations.any((c) => c.conversationId == hydrated.conversationId)) {
        setState(() => _conversations.insert(0, hydrated));
      }
      await _openConversation(hydrated);
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          backgroundColor: CeladonColors.error,
          content: Text('Unable to start conversation. Access may be restricted by role.'),
        ),
      );
    }
  }


  // ═══════════════════════════════════════════════════════════════
  // MODALS: NEW CHAT, CREATE GROUP, GROUP MEMBERS, EDIT/DELETE
  // ═══════════════════════════════════════════════════════════════

  void _showStartDmSheet() {
    String modalSearch = '';
    List<MessengerContactModel> modalContacts = List.from(_contacts);
    bool isFetchingFresh = true;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: CeladonColors.cardBackground,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) {
          if (isFetchingFresh) {
            _loadAuthorizedContacts().then((fresh) {
              if (ctx.mounted) {
                setModalState(() {
                  modalContacts = fresh;
                  isFetchingFresh = false;
                });
              }
              if (mounted) {
                setState(() => _contacts = fresh);
              }
            }).catchError((_) {
              if (ctx.mounted) {
                setModalState(() => isFetchingFresh = false);
              }
            });
          }

          final filtered = modalContacts.where((c) {
            if (modalSearch.trim().isEmpty) return true;
            final q = modalSearch.toLowerCase();
            return c.displayName.toLowerCase().contains(q) ||
                c.company.toLowerCase().contains(q) ||
                c.roleLabel.toLowerCase().contains(q) ||
                c.department.toLowerCase().contains(q) ||
                c.designation.toLowerCase().contains(q);
          }).toList();

          return SafeArea(
            child: Padding(
              padding: EdgeInsets.fromLTRB(
                20,
                14,
                20,
                18 + MediaQuery.of(ctx).viewInsets.bottom,
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Center(
                    child: Container(
                      width: 38,
                      height: 4,
                      margin: const EdgeInsets.only(bottom: 12),
                      decoration: BoxDecoration(
                        color: const Color(0xFFCBD5E1),
                        borderRadius: BorderRadius.circular(99),
                      ),
                    ),
                  ),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        widget.user.isSuperAdmin
                            ? 'Message Company Owner'
                            : 'New Conversation',
                        style: const TextStyle(
                          fontSize: 17,
                          fontWeight: FontWeight.w800,
                          color: CeladonColors.textPrimary,
                        ),
                      ),
                      TextButton.icon(
                        onPressed: () {
                          Navigator.pop(ctx);
                          _showCreateGroupSheet();
                        },
                        icon: const Icon(Icons.group_add_rounded, size: 17),
                        label: const Text('New Group', style: TextStyle(fontWeight: FontWeight.w700)),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    onChanged: (v) => setModalState(() => modalSearch = v),
                    decoration: InputDecoration(
                      hintText: widget.user.isSuperAdmin
                          ? 'Search company owners or admins...'
                          : 'Search employees by name...',
                      hintStyle: const TextStyle(fontSize: 13.5, color: Color(0xFF64748B)),
                      prefixIcon: const Icon(Icons.search_rounded, size: 19, color: Color(0xFF64748B)),
                      isDense: true,
                      filled: true,
                      fillColor: _searchFill,
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(24),
                        borderSide: BorderSide.none,
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  if (filtered.isEmpty)
                    const Padding(
                      padding: EdgeInsets.symmetric(vertical: 28),
                      child: Center(
                        child: Text(
                          'No authorized contacts found.',
                          style: TextStyle(fontSize: 13.5, color: CeladonColors.textSecondary),
                        ),
                      ),
                    )
                  else
                    ConstrainedBox(
                      constraints: const BoxConstraints(maxHeight: 350),
                      child: ListView.separated(
                        shrinkWrap: true,
                        itemCount: filtered.length,
                        separatorBuilder: (_, _) =>
                            const Divider(height: 1, indent: 60, color: _subtleDivider),
                        itemBuilder: (_, i) {
                          final person = filtered[i];
                          return ListTile(
                            contentPadding: const EdgeInsets.symmetric(horizontal: 2, vertical: 2),
                            leading: _buildAvatar(
                              name: person.displayName,
                              online: person.online,
                            ),
                            title: Text(
                              person.displayName,
                              style: const TextStyle(
                                fontSize: 14.5,
                                fontWeight: FontWeight.w700,
                                color: CeladonColors.textPrimary,
                              ),
                            ),
                            subtitle: Text(
                              person.company.isNotEmpty
                                  ? '${person.roleLabel} • ${person.company}'
                                  : person.roleLabel,
                              style: const TextStyle(
                                fontSize: 12,
                                color: Color(0xFF64748B),
                              ),
                            ),
                            trailing: const Icon(
                              Icons.chevron_right_rounded,
                              size: 20,
                              color: Color(0xFF94A3B8),
                            ),
                            onTap: () {
                              Navigator.pop(ctx);
                              _startNewChatWith(person);
                            },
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

  void _showCreateGroupSheet() {
    final nameCtrl = TextEditingController();
    final selectedIds = <String>{};
    String search = '';
    List<MessengerContactModel> modalContacts = List.from(_contacts);
    bool isFetchingFresh = true;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: CeladonColors.cardBackground,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) {
          if (isFetchingFresh) {
            _loadAuthorizedContacts().then((fresh) {
              if (ctx.mounted) {
                setModalState(() {
                  modalContacts = fresh;
                  isFetchingFresh = false;
                });
              }
              if (mounted) {
                setState(() => _contacts = fresh);
              }
            }).catchError((_) {
              if (ctx.mounted) {
                setModalState(() => isFetchingFresh = false);
              }
            });
          }

          final filtered = modalContacts.where((c) {
            if (search.trim().isEmpty) return true;
            final q = search.toLowerCase();
            return c.displayName.toLowerCase().contains(q) ||
                c.company.toLowerCase().contains(q) ||
                c.roleLabel.toLowerCase().contains(q);
          }).toList();

          return SafeArea(
            child: Padding(
              padding: EdgeInsets.fromLTRB(
                20,
                14,
                20,
                18 + MediaQuery.of(ctx).viewInsets.bottom,
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Center(
                    child: Container(
                      width: 38,
                      height: 4,
                      margin: const EdgeInsets.only(bottom: 12),
                      decoration: BoxDecoration(
                        color: const Color(0xFFCBD5E1),
                        borderRadius: BorderRadius.circular(99),
                      ),
                    ),
                  ),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        widget.user.isSuperAdmin
                            ? 'Create Owners Group'
                            : 'New Group Chat',
                        style: const TextStyle(
                          fontSize: 17,
                          fontWeight: FontWeight.w800,
                          color: CeladonColors.textPrimary,
                        ),
                      ),
                      IconButton(
                        icon: const Icon(Icons.close_rounded, size: 20),
                        onPressed: () => Navigator.pop(ctx),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: nameCtrl,
                    decoration: InputDecoration(
                      labelText: 'Group Name',
                      hintText: widget.user.isSuperAdmin
                          ? 'e.g. Company Owners Council'
                          : 'e.g. Project Delivery Team',
                      isDense: true,
                      filled: true,
                      fillColor: _searchFill,
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(14),
                        borderSide: BorderSide.none,
                      ),
                    ),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    onChanged: (v) => setModalState(() => search = v),
                    decoration: InputDecoration(
                      hintText: 'Search members (${selectedIds.length} selected)...',
                      prefixIcon: const Icon(Icons.search_rounded, size: 18),
                      isDense: true,
                      filled: true,
                      fillColor: _searchFill,
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(24),
                        borderSide: BorderSide.none,
                      ),
                    ),
                  ),
                  const SizedBox(height: 8),
                  ConstrainedBox(
                    constraints: const BoxConstraints(maxHeight: 260),
                    child: ListView.builder(
                      shrinkWrap: true,
                      itemCount: filtered.length,
                      itemBuilder: (_, i) {
                        final person = filtered[i];
                        final checked = selectedIds.contains(person.userId);
                        return CheckboxListTile(
                          dense: true,
                          contentPadding: EdgeInsets.zero,
                          activeColor: CeladonColors.primary,
                          value: checked,
                          title: Text(
                            person.displayName,
                            style: const TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.w700,
                              color: CeladonColors.textPrimary,
                            ),
                          ),
                          subtitle: Text(
                            person.company.isNotEmpty
                                ? '${person.roleLabel} • ${person.company}'
                                : person.roleLabel,
                            style: const TextStyle(fontSize: 11.5),
                          ),
                          onChanged: (val) {
                            setModalState(() {
                              if (val == true) {
                                selectedIds.add(person.userId);
                              } else {
                                selectedIds.remove(person.userId);
                              }
                            });
                          },
                        );
                      },
                    ),
                  ),
                  const SizedBox(height: 12),
                  ElevatedButton.icon(
                    style: ElevatedButton.styleFrom(
                      backgroundColor: CeladonColors.primary,
                      foregroundColor: Colors.white,
                      padding: const EdgeInsets.symmetric(vertical: 13),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                    ),
                    onPressed: () async {
                      final groupName = nameCtrl.text.trim();
                      if (groupName.isEmpty || selectedIds.isEmpty) {
                        ScaffoldMessenger.of(context).showSnackBar(
                          const SnackBar(
                            content: Text('Enter a group name and select at least 1 member.'),
                          ),
                        );
                        return;
                      }
                      Navigator.pop(ctx);
                      final created = await _messengerService.createGroupConversation(
                        user: widget.user,
                        name: groupName,
                        participantIds: selectedIds.toList(),
                      );
                      if (!mounted) return;
                      if (created != null) {
                        await _refreshConversations();
                        final full = _conversations
                                .where((c) => c.conversationId == created.conversationId)
                                .firstOrNull ??
                            created;
                        await _openConversation(full);
                      } else {
                        ScaffoldMessenger.of(context).showSnackBar(
                          const SnackBar(
                            backgroundColor: CeladonColors.error,
                            content: Text('Could not create group conversation.'),
                          ),
                        );
                      }
                    },
                    icon: const Icon(Icons.group_add_rounded, size: 18),
                    label: const Text(
                      'Create Group',
                      style: TextStyle(fontWeight: FontWeight.w800),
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

  void _showGroupMembersSheet(DmConversationModel conv) {
    showModalBottomSheet(
      context: context,
      backgroundColor: CeladonColors.cardBackground,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 14, 20, 20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Expanded(
                    child: Text(
                      '${conv.displayTitle} (${conv.participants.length})',
                      style: const TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w800,
                        color: CeladonColors.textPrimary,
                      ),
                    ),
                  ),
                  IconButton(
                    icon: const Icon(Icons.close_rounded),
                    onPressed: () => Navigator.pop(ctx),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              ConstrainedBox(
                constraints: const BoxConstraints(maxHeight: 300),
                child: ListView.separated(
                  shrinkWrap: true,
                  itemCount: conv.participantDetails.isNotEmpty
                      ? conv.participantDetails.length
                      : conv.participants.length,
                  separatorBuilder: (_, _) =>
                      const Divider(height: 1, indent: 56, color: _subtleDivider),
                  itemBuilder: (_, i) {
                    if (conv.participantDetails.isNotEmpty) {
                      final p = conv.participantDetails[i];
                      return ListTile(
                        dense: true,
                        contentPadding: EdgeInsets.zero,
                        leading: _buildAvatar(name: p.displayName, online: p.online),
                        title: Text(
                          p.userId == _myUserId ? '${p.displayName} (You)' : p.displayName,
                          style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14),
                        ),
                        subtitle: Text(
                          p.company.isNotEmpty ? '${p.roleLabel} • ${p.company}' : p.roleLabel,
                          style: const TextStyle(fontSize: 11.5),
                        ),
                      );
                    }
                    final pid = conv.participants[i];
                    final resolved = _resolveSenderName(pid, pid);
                    return ListTile(
                      dense: true,
                      contentPadding: EdgeInsets.zero,
                      leading: _buildAvatar(name: resolved, online: false),
                      title: Text(pid == _myUserId ? '$resolved (You)' : resolved),
                    );
                  },
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  void _showMessageOptions({
    required bool isTeam,
    required String id,
    required String currentContent,
    required bool isMine,
  }) {
    final canEditOrDelete = isMine || widget.user.isCompanyAdmin || widget.user.isSuperAdmin;
    showModalBottomSheet(
      context: context,
      backgroundColor: CeladonColors.cardBackground,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              leading: const Icon(Icons.forward_rounded, color: CeladonColors.primary),
              title: const Text('Forward Message', style: TextStyle(fontWeight: FontWeight.w700)),
              onTap: () {
                Navigator.pop(ctx);
                _showForwardMessageSheet(
                  isTeam: isTeam,
                  messageId: id,
                  previewContent: currentContent,
                );
              },
            ),
            if (canEditOrDelete && isMine && !currentContent.startsWith('🎤'))
              ListTile(
                leading: const Icon(Icons.edit_rounded, color: CeladonColors.primary),
                title: const Text('Edit Message', style: TextStyle(fontWeight: FontWeight.w700)),
                onTap: () {
                  Navigator.pop(ctx);
                  _promptEditMessage(isTeam: isTeam, id: id, initial: currentContent);
                },
              ),
            if (canEditOrDelete)
              ListTile(
                leading: const Icon(Icons.delete_outline_rounded, color: CeladonColors.error),
                title: const Text(
                  'Delete Message',
                  style: TextStyle(fontWeight: FontWeight.w700, color: CeladonColors.error),
                ),
                onTap: () {
                  Navigator.pop(ctx);
                  _showDeleteOptionsSheet(isTeam: isTeam, id: id, isMine: isMine);
                },
              ),
          ],
        ),
      ),
    );
  }

  Future<void> _showForwardMessageSheet({
    required bool isTeam,
    required String messageId,
    required String previewContent,
  }) async {
    if (_contacts.isEmpty) {
      final loaded = await _loadAuthorizedContacts();
      if (mounted) setState(() => _contacts = loaded);
    }
    if (!mounted) return;

    final selectedUsers = <String>{};
    final selectedConvos = <String>{};
    bool includeTeam = false;
    bool sending = false;
    String sheetQuery = '';

    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: CeladonColors.cardBackground,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(22)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) {
          final q = sheetQuery.trim().toLowerCase();
          final filteredContacts = _contacts.where((c) {
            if (q.isEmpty) return true;
            return c.displayName.toLowerCase().contains(q) ||
                c.username.toLowerCase().contains(q) ||
                c.phone.toLowerCase().contains(q) ||
                c.company.toLowerCase().contains(q);
          }).toList();
          final groupOrSupport = _conversations.where((c) {
            if (!c.isGroup && c.scope != 'company_support') return false;
            if (q.isEmpty) return true;
            return _resolveConversationName(c).toLowerCase().contains(q);
          }).toList();
          final totalSelected = selectedUsers.length + selectedConvos.length + (includeTeam ? 1 : 0);

          return DraggableScrollableSheet(
            expand: false,
            initialChildSize: 0.72,
            minChildSize: 0.45,
            maxChildSize: 0.92,
            builder: (_, sc) => Padding(
              padding: EdgeInsets.only(bottom: MediaQuery.of(ctx).viewInsets.bottom),
              child: Column(
                children: [
                  const SizedBox(height: 10),
                  Container(
                    width: 40,
                    height: 4,
                    decoration: BoxDecoration(
                      color: const Color(0xFFD1DDD7),
                      borderRadius: BorderRadius.circular(2),
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
                    child: Row(
                      children: [
                        const Icon(Icons.forward_rounded, color: CeladonColors.primary),
                        const SizedBox(width: 8),
                        const Expanded(
                          child: Text(
                            'Forward Message',
                            style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
                          ),
                        ),
                        ElevatedButton(
                          onPressed: (totalSelected == 0 || sending)
                              ? null
                              : () async {
                                  setSheetState(() => sending = true);
                                  final ok = await _messengerService.forwardMessages(
                                    user: widget.user,
                                    sourceType: isTeam ? 'team' : 'dm',
                                    messageId: messageId,
                                    targetUserIds: selectedUsers.toList(),
                                    targetConversationIds: selectedConvos.toList(),
                                    includeTeamChannel: includeTeam,
                                    contentOverride: previewContent,
                                  );
                                  if (ctx.mounted) Navigator.pop(ctx);
                                  if (mounted) {
                                    ScaffoldMessenger.of(context).showSnackBar(
                                      SnackBar(
                                        content: Text(
                                          ok
                                              ? 'Forwarded to $totalSelected recipient${totalSelected > 1 ? 's' : ''}'
                                              : 'Failed to forward message',
                                        ),
                                      ),
                                    );
                                    if (ok) _loadMessengerData();
                                  }
                                },
                          style: ElevatedButton.styleFrom(
                            backgroundColor: CeladonColors.primary,
                            foregroundColor: Colors.white,
                            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                          ),
                          child: sending
                              ? const SizedBox(
                                  width: 16,
                                  height: 16,
                                  child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                                )
                              : Text('Forward ($totalSelected)'),
                        ),
                      ],
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 16),
                    child: TextField(
                      onChanged: (v) => setSheetState(() => sheetQuery = v),
                      decoration: InputDecoration(
                        hintText: 'Search employees, groups, or mobile...',
                        prefixIcon: const Icon(Icons.search_rounded, size: 20),
                        isDense: true,
                        filled: true,
                        fillColor: _searchFill,
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(14),
                          borderSide: BorderSide.none,
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: 8),
                  Expanded(
                    child: ListView(
                      controller: sc,
                      padding: const EdgeInsets.symmetric(horizontal: 12),
                      children: [
                        if (_showTeamChannelTab)
                          CheckboxListTile(
                            value: includeTeam,
                            activeColor: CeladonColors.primary,
                            onChanged: (v) => setSheetState(() => includeTeam = v == true),
                            title: const Text('Team Channel', style: TextStyle(fontWeight: FontWeight.w700)),
                            subtitle: const Text('Company-wide team chat'),
                            secondary: const CircleAvatar(
                              backgroundColor: Color(0xFFE6F4EE),
                              child: Icon(Icons.groups_rounded, color: CeladonColors.primary),
                            ),
                          ),
                        ...groupOrSupport.map((c) {
                          final checked = selectedConvos.contains(c.conversationId);
                          return CheckboxListTile(
                            value: checked,
                            activeColor: CeladonColors.primary,
                            onChanged: (v) => setSheetState(() {
                              if (v == true) {
                                selectedConvos.add(c.conversationId);
                              } else {
                                selectedConvos.remove(c.conversationId);
                              }
                            }),
                            title: Text(_resolveConversationName(c), style: const TextStyle(fontWeight: FontWeight.w600)),
                            subtitle: Text(c.scope == 'company_support' ? 'REGEN-SUPPORT' : 'Group Chat'),
                          );
                        }),
                        ...filteredContacts.map((c) {
                          final checked = selectedUsers.contains(c.userId);
                          return CheckboxListTile(
                            value: checked,
                            activeColor: CeladonColors.primary,
                            onChanged: (v) => setSheetState(() {
                              if (v == true) {
                                selectedUsers.add(c.userId);
                              } else {
                                selectedUsers.remove(c.userId);
                              }
                            }),
                            title: Text(c.displayName, style: const TextStyle(fontWeight: FontWeight.w600)),
                            subtitle: Text(
                              [c.roleLabel, if (c.phone.isNotEmpty) c.phone, if (c.company.isNotEmpty) c.company].join(' • '),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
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
        },
      ),
    );
  }

  void _showDeleteOptionsSheet({
    required bool isTeam,
    required String id,
    required bool isMine,
  }) {
    showModalBottomSheet(
      context: context,
      backgroundColor: Colors.transparent,
      builder: (sheetCtx) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 20),
        decoration: BoxDecoration(
          color: CeladonColors.cardBackground,
          borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
          border: Border.all(color: CeladonColors.border, width: 1.2),
        ),
        child: SafeArea(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: const [
                  Icon(Icons.delete_sweep_rounded, color: CeladonColors.error, size: 22),
                  SizedBox(width: 8),
                  Text(
                    'Delete message?',
                    style: TextStyle(
                      fontSize: 16.5,
                      fontWeight: FontWeight.w800,
                      color: CeladonColors.textPrimary,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              const Text(
                'Choose how you want to delete this message:',
                style: TextStyle(fontSize: 12.5, color: CeladonColors.textSecondary),
              ),
              const SizedBox(height: 14),
              if (isMine)
                ListTile(
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  tileColor: const Color(0xFFFEF2F2),
                  leading: const Icon(Icons.delete_sweep_rounded, color: CeladonColors.error),
                  title: const Text(
                    'Delete for everyone',
                    style: TextStyle(fontWeight: FontWeight.w800, color: CeladonColors.error, fontSize: 14),
                  ),
                  subtitle: const Text(
                    'Delete this message for all participants in this chat',
                    style: TextStyle(fontSize: 11.5, color: CeladonColors.textSecondary),
                  ),
                  onTap: () {
                    Navigator.pop(sheetCtx);
                    _executeDeleteMessage(isTeam: isTeam, id: id, mode: 'for_everyone');
                  },
                ),
              if (isMine) const SizedBox(height: 8),
              ListTile(
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                tileColor: CeladonColors.searchBackground,
                leading: const Icon(Icons.delete_outline_rounded, color: Color(0xFFEA580C)),
                title: const Text(
                  'Delete for me',
                  style: TextStyle(fontWeight: FontWeight.w800, color: Color(0xFFEA580C), fontSize: 14),
                ),
                subtitle: const Text(
                  'Delete this message only from your device',
                  style: TextStyle(fontSize: 11.5, color: CeladonColors.textSecondary),
                ),
                onTap: () {
                  Navigator.pop(sheetCtx);
                  _executeDeleteMessage(isTeam: isTeam, id: id, mode: 'for_me');
                },
              ),
              const SizedBox(height: 8),
              TextButton(
                onPressed: () => Navigator.pop(sheetCtx),
                child: const Text('Cancel', style: TextStyle(fontWeight: FontWeight.w700, color: CeladonColors.textMuted)),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _executeDeleteMessage({
    required bool isTeam,
    required String id,
    required String mode,
  }) async {
    final messenger = ScaffoldMessenger.of(context);
    bool ok = false;
    if (isTeam) {
      ok = await _messengerService.deleteTeamMessage(
        user: widget.user,
        messageId: id,
        mode: mode,
      );
      if (ok && mounted) {
        setState(() => _teamMessages.removeWhere((m) => m.id == id || m.messageId == id));
      }
    } else {
      ok = await _messengerService.deleteDirectMessage(
        user: widget.user,
        messageId: id,
        mode: mode,
      );
      if (ok && mounted) {
        setState(() => _directMessages.removeWhere((m) => m.id == id));
      }
    }
    if (ok && mounted) {
      messenger.showSnackBar(
        SnackBar(
          backgroundColor: CeladonColors.primary,
          duration: const Duration(seconds: 2),
          content: Text(mode == 'for_everyone' ? 'Message deleted for everyone' : 'Message deleted for you'),
        ),
      );
    }
  }

  Future<void> _promptEditMessage({
    required bool isTeam,
    required String id,
    required String initial,
  }) async {
    final ctrl = TextEditingController(text: initial);
    final updated = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Edit Message'),
        content: TextField(controller: ctrl, maxLines: 3, autofocus: true),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: CeladonColors.primary,
              foregroundColor: Colors.white,
            ),
            onPressed: () => Navigator.pop(ctx, ctrl.text.trim()),
            child: const Text('Save'),
          ),
        ],
      ),
    );
    if (updated == null || updated.isEmpty || !mounted) return;

    if (isTeam) {
      final res = await _messengerService.editTeamMessage(
        user: widget.user,
        messageId: id,
        content: updated,
      );
      if (res != null && mounted) _refreshTeamMessages();
    } else {
      String payload = updated;
      bool enc = false;
      String iv = '';
      if (_activeConversation != null &&
          !_activeConversation!.isGroup &&
          _e2eActive &&
          _activeSharedKey != null) {
        final e = await E2eCryptoService.encryptMessage(_activeSharedKey!, updated);
        payload = e.ciphertext;
        iv = e.iv;
        enc = true;
      }
      final res = await _messengerService.editDirectMessage(
        user: widget.user,
        messageId: id,
        content: payload,
        encrypted: enc,
        iv: iv,
      );
      if (res != null && mounted) _refreshActiveDmMessages();
    }
  }

  // ═══════════════════════════════════════════════════════════════
  // UI HELPERS & PROFESSIONAL VISUAL COMPONENTS
  // ═══════════════════════════════════════════════════════════════

  String _formatTime(String raw) {
    if (raw.isEmpty) return '';
    final dt = DateTime.tryParse(raw)?.toLocal();
    if (dt == null) return '';
    final hour = dt.hour % 12 == 0 ? 12 : dt.hour % 12;
    final min = dt.minute.toString().padLeft(2, '0');
    final suffix = dt.hour >= 12 ? 'PM' : 'AM';
    return '$hour:$min $suffix';
  }

  String _initialsFromName(String name) {
    final cleaned = name.trim();
    if (cleaned.isEmpty) return 'U';
    final parts = cleaned.split(RegExp(r'\s+')).where((p) => p.isNotEmpty).toList();
    if (parts.length >= 2) {
      return '${parts[0][0]}${parts[1][0]}'.toUpperCase();
    }
    return cleaned[0].toUpperCase();
  }

  Color _avatarTintForName(String name) {
    const palette = [
      Color(0xFF1B5E4B),
      Color(0xFF0F766E),
      Color(0xFF1E40AF),
      Color(0xFF6D28D9),
      Color(0xFF047857),
      Color(0xFFB45309),
    ];
    final hash = name.codeUnits.fold<int>(0, (acc, c) => acc + c);
    return palette[hash % palette.length];
  }

  Widget _buildAvatar({
    required String name,
    required bool online,
    bool isGroup = false,
    double radius = 23,
  }) {
    final tint = isGroup ? CeladonColors.primary : _avatarTintForName(name);
    return Stack(
      clipBehavior: Clip.none,
      children: [
        Container(
          width: radius * 2,
          height: radius * 2,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            gradient: LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: [
                tint.withValues(alpha: 0.16),
                tint.withValues(alpha: 0.08),
              ],
            ),
            border: Border.all(color: tint.withValues(alpha: 0.2), width: 1),
          ),
          alignment: Alignment.center,
          child: isGroup
              ? Icon(Icons.groups_rounded, color: tint, size: radius * 0.95)
              : Text(
                  _initialsFromName(name),
                  style: TextStyle(
                    fontWeight: FontWeight.w800,
                    color: tint,
                    fontSize: radius * 0.66,
                    letterSpacing: -0.2,
                  ),
                ),
        ),
        // Show clean emerald online dot ONLY when user is actively online
        if (!isGroup && online)
          Positioned(
            right: 0,
            bottom: 0,
            child: Container(
              width: 12,
              height: 12,
              decoration: BoxDecoration(
                color: const Color(0xFF22C55E),
                shape: BoxShape.circle,
                border: Border.all(color: Colors.white, width: 2),
              ),
            ),
          ),
      ],
    );
  }

  Widget _buildTopTabs() {
    final totalUnread = _conversations.fold<int>(0, (sum, c) => sum + c.unreadCount);
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      child: Container(
        padding: const EdgeInsets.all(4),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: const Color(0xFFE2ECE7)),
        ),
        child: Row(
          children: [
            Expanded(
              child: GestureDetector(
                onTap: () {
                  MessengerSocketService.instance.setTeamChannelActive(false);
                  setState(() => _activeTab = 0);
                  _notifyChatState();
                },
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 180),
                  padding: const EdgeInsets.symmetric(vertical: 10),
                  decoration: BoxDecoration(
                    color: _activeTab == 0 ? CeladonColors.primary : Colors.transparent,
                    borderRadius: BorderRadius.circular(14),
                  ),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Icon(
                        Icons.chat_bubble_outline_rounded,
                        size: 16,
                        color: _activeTab == 0 ? Colors.white : CeladonColors.textPrimary,
                      ),
                      const SizedBox(width: 6),
                      Text(
                        totalUnread > 0 ? 'Chats ($totalUnread)' : 'Chats',
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w700,
                          color: _activeTab == 0 ? Colors.white : CeladonColors.textPrimary,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
            const SizedBox(width: 4),
            Expanded(
              child: GestureDetector(
                onTap: () {
                  _closeActiveConversation();
                  MessengerSocketService.instance.setTeamChannelActive(true);
                  setState(() {
                    _activeTab = 1;
                  });
                },
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 180),
                  padding: const EdgeInsets.symmetric(vertical: 10),
                  decoration: BoxDecoration(
                    color: _activeTab == 1 ? CeladonColors.primary : Colors.transparent,
                    borderRadius: BorderRadius.circular(14),
                  ),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Icon(
                        Icons.people_alt_rounded,
                        size: 16,
                        color: _activeTab == 1 ? Colors.white : CeladonColors.textPrimary,
                      ),
                      const SizedBox(width: 6),
                      Text(
                        'Team Channel',
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w700,
                          color: _activeTab == 1 ? Colors.white : CeladonColors.textPrimary,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildBodyContent() {
    // When inside an active 1:1 or Group conversation, give full vertical room to the chat thread
    if (_activeTab == 0 && _activeConversation != null) {
      return _buildActiveDmView(_activeConversation!);
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        // Rounded Pill Segmented Tabs (Chats | Team Channel)
        if (_showTeamChannelTab) _buildTopTabs(),

        // Main Content
        Expanded(
          child: _isLoading
              ? const Center(
                  child: CircularProgressIndicator(color: CeladonColors.primary),
                )
              : (_activeTab == 1 && _showTeamChannelTab)
                  ? _buildTeamChatView()
                  : _buildConversationsListView(),
        ),
      ],
    );
  }

  Widget _buildConversationsListView() {
    final q = _searchQuery.trim().toLowerCase();
    final filteredConvos = _conversations.where((c) {
      if (_chatFilterIndex == 1 && c.unreadCount <= 0) {
        return false;
      }
      if (_chatFilterIndex == 2 && !c.isGroup) {
        return false;
      }
      if (q.isNotEmpty) {
        final resolvedName = _resolveConversationName(c).toLowerCase();
        final matchesName = resolvedName.contains(q);
        final matchesMessage = c.lastMessage.toLowerCase().contains(q);
        if (!matchesName && !matchesMessage) return false;
      }
      return true;
    }).toList();

    final existingPeerIds = _conversations
        .where((c) => !c.isGroup)
        .map((c) => c.otherUserId.trim().toLowerCase())
        .toSet();
    final matchingNewContacts = q.isEmpty
        ? const <MessengerContactModel>[]
        : _contacts.where((c) {
            if (existingPeerIds.contains(c.userId.trim().toLowerCase())) return false;
            return c.displayName.toLowerCase().contains(q) ||
                c.username.toLowerCase().contains(q) ||
                c.phone.toLowerCase().contains(q) ||
                c.designation.toLowerCase().contains(q) ||
                c.company.toLowerCase().contains(q);
          }).toList();

    final filteredSupportCompanies = _supportDirectory.where((item) {
      if (q.isEmpty) return true;
      return item.companyName.toLowerCase().contains(q) ||
          (item.owner?.displayName.toLowerCase().contains(q) ?? false) ||
          (item.owner?.phone.toLowerCase().contains(q) ?? false) ||
          item.companyPhone.toLowerCase().contains(q) ||
          item.companyEmail.toLowerCase().contains(q);
    }).toList();

    return Container(
      color: CeladonColors.background,
      child: Column(
        children: [
          // Search Bar across existing chats AND all authorized employees (name, username, mobile)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 4),
            child: Container(
              height: 44,
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(22),
                border: Border.all(color: const Color(0xFFE2ECE7)),
              ),
              child: TextField(
                controller: _searchController,
                onChanged: (v) => setState(() => _searchQuery = v),
                style: const TextStyle(fontSize: 13.5, color: CeladonColors.textPrimary),
                decoration: InputDecoration(
                  hintText: widget.user.isSuperAdmin
                      ? 'Search companies, owners, or messages...'
                      : 'Search employees, mobile, or chats...',
                  hintStyle: const TextStyle(fontSize: 13, color: Color(0xFF64748B)),
                  prefixIcon: const Icon(Icons.search_rounded, size: 20, color: Color(0xFF64748B)),
                  suffixIcon: _searchQuery.isNotEmpty
                      ? IconButton(
                          icon: const Icon(Icons.close_rounded, size: 18, color: Color(0xFF64748B)),
                          onPressed: () {
                            _searchController.clear();
                            setState(() => _searchQuery = '');
                          },
                        )
                      : null,
                  border: InputBorder.none,
                  contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
                ),
              ),
            ),
          ),

          if (widget.user.isSuperAdmin)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 4, 16, 2),
              child: SizedBox(
                width: double.infinity,
                child: OutlinedButton(
                  onPressed: _showBroadcastSupportSheet,
                  style: OutlinedButton.styleFrom(
                    backgroundColor: Colors.white,
                    side: const BorderSide(color: Color(0xFFCFE2D8)),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                  ),
                  child: const Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Icon(Icons.campaign_rounded, size: 18, color: CeladonColors.primary),
                      SizedBox(width: 8),
                      Flexible(
                        child: Text(
                          'REGEN-SUPPORT Broadcast Composer',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontWeight: FontWeight.w700,
                            fontSize: 12.5,
                            color: CeladonColors.primary,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),

          _buildChatFilterChips(),

          Expanded(
            child: (widget.user.isSuperAdmin && _chatFilterIndex == 3)
                ? _buildSupportDirectoryList(filteredSupportCompanies)
                : (filteredConvos.isEmpty && matchingNewContacts.isEmpty)
                    ? _buildEmptyConversationsState()
                    : ListView(
                        padding: const EdgeInsets.fromLTRB(0, 4, 0, 80),
                        children: [
                          ...filteredConvos.map(_buildConversationRow),
                          if (matchingNewContacts.isNotEmpty) ...[
                            const Padding(
                              padding: EdgeInsets.fromLTRB(16, 12, 16, 6),
                              child: Text(
                                'START NEW CONVERSATION',
                                style: TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.w800,
                                  letterSpacing: 0.6,
                                  color: Color(0xFF64748B),
                                ),
                              ),
                            ),
                            ...matchingNewContacts.map(
                              (c) => ListTile(
                                leading: CircleAvatar(
                                  backgroundColor: const Color(0xFFE6F4EE),
                                  child: Text(
                                    c.displayName.substring(0, 1).toUpperCase(),
                                    style: const TextStyle(
                                      color: CeladonColors.primary,
                                      fontWeight: FontWeight.w800,
                                    ),
                                  ),
                                ),
                                title: Text(
                                  c.displayName,
                                  style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14),
                                ),
                                subtitle: Text(
                                  [c.roleLabel, if (c.phone.isNotEmpty) c.phone, if (c.company.isNotEmpty) c.company]
                                      .join(' • '),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(fontSize: 12),
                                ),
                                trailing: const Icon(Icons.chat_bubble_outline_rounded, size: 18, color: CeladonColors.primary),
                                onTap: () async {
                                  final conv = await _messengerService.getOrCreateConversation(
                                    user: widget.user,
                                    recipientId: c.userId,
                                  );
                                  if (conv != null && mounted) {
                                    _openConversation(conv);
                                  }
                                },
                              ),
                            ),
                          ],
                        ],
                      ),
          ),
        ],
      ),
    );
  }

  Widget _buildSupportDirectoryList(List<SupportCompanyDirectoryItem> items) {
    if (_isLoadingSupportDirectory && _supportDirectory.isEmpty) {
      return const Center(
        child: Padding(
          padding: EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              CircularProgressIndicator(color: CeladonColors.primary),
              SizedBox(height: 10),
              Text('Loading registered companies...', style: TextStyle(fontSize: 13, color: Color(0xFF64748B))),
            ],
          ),
        ),
      );
    }
    if (_supportDirectoryError != null && _supportDirectory.isEmpty) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(Icons.cloud_off_rounded, size: 36, color: Color(0xFFD94B4B)),
              const SizedBox(height: 8),
              Text(
                _supportDirectoryError!,
                textAlign: TextAlign.center,
                style: const TextStyle(fontSize: 13, color: Color(0xFF334155)),
              ),
              const SizedBox(height: 12),
              ElevatedButton.icon(
                onPressed: _fetchSupportDirectory,
                icon: const Icon(Icons.refresh_rounded, size: 18),
                label: const Text('Retry'),
                style: ElevatedButton.styleFrom(
                  backgroundColor: CeladonColors.primary,
                  foregroundColor: Colors.white,
                ),
              ),
            ],
          ),
        ),
      );
    }
    if (items.isEmpty) {
      return const Center(
        child: Text(
          'No registered companies found.',
          style: TextStyle(fontSize: 13, color: Color(0xFF64748B)),
        ),
      );
    }
    return ListView.builder(
      padding: const EdgeInsets.fromLTRB(12, 6, 12, 80),
      itemCount: items.length,
      itemBuilder: (_, i) {
        final item = items[i];
        return Card(
          margin: const EdgeInsets.only(bottom: 10),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    CircleAvatar(
                      backgroundColor: const Color(0xFFE6F4EE),
                      child: Text(
                        item.companyName.substring(0, 1).toUpperCase(),
                        style: const TextStyle(color: CeladonColors.primary, fontWeight: FontWeight.w800),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            item.companyName,
                            style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14),
                          ),
                          Text(
                            item.owner != null
                                ? 'Owner: ${item.owner!.displayName} • ${item.employeeCount} team'
                                : '${item.employeeCount} team members',
                            style: const TextStyle(fontSize: 12, color: Color(0xFF64748B)),
                          ),
                        ],
                      ),
                    ),
                    if (item.owner != null)
                      Container(
                        width: 9,
                        height: 9,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          color: item.owner!.online ? const Color(0xFF10B981) : const Color(0xFFCBD5E1),
                        ),
                      ),
                  ],
                ),
                const SizedBox(height: 10),
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: [
                    if (item.owner != null)
                      ActionChip(
                        avatar: const Icon(Icons.person_outline_rounded, size: 15, color: CeladonColors.primary),
                        label: Text(
                          item.ownerUnreadCount > 0 ? 'Owner (${item.ownerUnreadCount})' : 'Owner Chat',
                          style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700),
                        ),
                        onPressed: () async {
                          final conv = await _messengerService.getOrCreateConversation(
                            user: widget.user,
                            recipientId: item.owner!.userId,
                          );
                          if (conv != null && mounted) _openConversation(conv);
                        },
                      ),
                    ActionChip(
                      avatar: const Icon(Icons.apartment_rounded, size: 15, color: CeladonColors.primary),
                      label: Text(
                        item.supportUnreadCount > 0 ? 'Company (${item.supportUnreadCount})' : 'Company Chat',
                        style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700),
                      ),
                      onPressed: () async {
                        final conv = await _messengerService.getOrCreateCompanySupport(
                          user: widget.user,
                          companyId: item.companyId,
                        );
                        if (conv != null && mounted) _openConversation(conv);
                      },
                    ),
                    if (item.owner != null) ...[
                      IconButton(
                        tooltip: 'Voice Call Owner',
                        icon: const Icon(Icons.call_rounded, size: 19, color: CeladonColors.primary),
                        onPressed: () => WebRtcCallManager.instance.startCall(
                          recipientId: item.owner!.userId,
                          recipientName: '${item.owner!.displayName} (${item.companyName})',
                          mediaType: 'voice',
                        ),
                      ),
                      IconButton(
                        tooltip: 'Video Call Owner',
                        icon: const Icon(Icons.videocam_rounded, size: 19, color: CeladonColors.primary),
                        onPressed: () => WebRtcCallManager.instance.startCall(
                          recipientId: item.owner!.userId,
                          recipientName: '${item.owner!.displayName} (${item.companyName})',
                          mediaType: 'video',
                        ),
                      ),
                    ],
                    IconButton(
                      tooltip: 'Group Call Company',
                      icon: const Icon(Icons.groups_rounded, size: 20, color: CeladonColors.primary),
                      onPressed: () async {
                        final conv = await _messengerService.getOrCreateCompanySupport(
                          user: widget.user,
                          companyId: item.companyId,
                        );
                        await WebRtcCallManager.instance.startGroupMeeting(
                          title: '${item.companyName} — REGEN-SUPPORT',
                          mediaType: 'video',
                          companyId: item.companyId,
                          conversationId: conv?.conversationId,
                        );
                      },
                    ),
                  ],
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  Future<void> _showBroadcastSupportSheet() async {
    final textCtrl = TextEditingController();
    final companySearchCtrl = TextEditingController();
    int audienceMode = 0; // 0 = All Companies, 1 = Selected Companies
    bool ownerOnly = false;
    final selectedCompanyIds = <String>{};
    final attachments = <Map<String, dynamic>>[]; // { name, type, size, path?, data?, isVoice?, duration? }
    bool sending = false;
    bool uploading = false;
    bool sheetDirLoading = _supportDirectory.isEmpty;
    String? sheetDirError = _supportDirectoryError;
    bool initTriggered = false;

    Future<void> uploadBytesAndAdd({
      required List<int> bytes,
      required String name,
      required String mime,
      bool isVoice = false,
      int? duration,
      String? transcript,
      required void Function(VoidCallback) setSheetState,
    }) async {
      setSheetState(() => uploading = true);
      final uploaded = await _messengerService.uploadMediaBytes(
        user: widget.user,
        bytes: Uint8List.fromList(bytes),
        fileName: name,
        mimeType: mime,
      );
      if (uploaded != null) {
        setSheetState(() {
          attachments.add({
            'path': uploaded['path'],
            'name': uploaded['name'] ?? name,
            'type': mime,
            'size': uploaded['size'] ?? bytes.length,
            if (isVoice) 'isVoice': true,
            if (duration != null) 'duration': duration,
            if (transcript != null && transcript.isNotEmpty) 'transcript': transcript,
          });
          uploading = false;
        });
      } else {
        final b64 = base64Encode(bytes);
        setSheetState(() {
          attachments.add({
            'name': name,
            'type': mime,
            'size': bytes.length,
            'data': 'data:$mime;base64,$b64',
            if (isVoice) 'isVoice': true,
            if (duration != null) 'duration': duration,
            if (transcript != null && transcript.isNotEmpty) 'transcript': transcript,
          });
          uploading = false;
        });
      }
    }

    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: CeladonColors.cardBackground,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(22)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) {
          Future<void> reloadSheetDirectory() async {
            setSheetState(() {
              sheetDirLoading = true;
              sheetDirError = null;
            });
            try {
              final fresh = await _messengerService.getSupportDirectory(user: widget.user);
              if (mounted) {
                setState(() {
                  _supportDirectory = fresh;
                  _supportDirectoryError = null;
                });
              }
              if (ctx.mounted) {
                setSheetState(() {
                  sheetDirLoading = false;
                  sheetDirError = null;
                });
              }
            } catch (e) {
              final msg = e.toString().replaceFirst('Exception: ', '');
              if (mounted) setState(() => _supportDirectoryError = msg);
              if (ctx.mounted) {
                setSheetState(() {
                  sheetDirLoading = false;
                  sheetDirError = msg;
                });
              }
            }
          }

          if (!initTriggered && (_supportDirectory.isEmpty || _supportDirectoryError != null)) {
            initTriggered = true;
            Future.microtask(reloadSheetDirectory);
          }

          final cq = companySearchCtrl.text.trim().toLowerCase();
          final filteredCompanies = _supportDirectory.where((c) {
            if (cq.isEmpty) return true;
            return c.companyName.toLowerCase().contains(cq) ||
                (c.owner?.displayName.toLowerCase().contains(cq) ?? false);
          }).toList();
          final targetCompanies = audienceMode == 0
              ? _supportDirectory
              : _supportDirectory.where((c) => selectedCompanyIds.contains(c.companyId)).toList();
          final estimatedRecipients = targetCompanies.fold<int>(
            0,
            (sum, c) => sum + (ownerOnly ? (c.owner != null ? 1 : 0) : c.employeeCount),
          );
          final canSend = !sending &&
              !uploading &&
              (textCtrl.text.trim().isNotEmpty || attachments.isNotEmpty) &&
              (audienceMode == 0 || selectedCompanyIds.isNotEmpty);

          return DraggableScrollableSheet(
            expand: false,
            initialChildSize: 0.85,
            minChildSize: 0.55,
            maxChildSize: 0.95,
            builder: (_, sc) => Padding(
              padding: EdgeInsets.only(bottom: MediaQuery.of(ctx).viewInsets.bottom),
              child: Column(
                children: [
                  const SizedBox(height: 10),
                  Container(
                    width: 42,
                    height: 4,
                    decoration: BoxDecoration(
                      color: const Color(0xFFD1DDD7),
                      borderRadius: BorderRadius.circular(2),
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
                    child: Row(
                      children: [
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                          decoration: BoxDecoration(
                            color: CeladonColors.primary,
                            borderRadius: BorderRadius.circular(10),
                          ),
                          child: const Text(
                            'REGEN-SUPPORT',
                            style: TextStyle(
                              color: Colors.white,
                              fontWeight: FontWeight.w800,
                              fontSize: 11.5,
                              letterSpacing: 0.4,
                            ),
                          ),
                        ),
                        const SizedBox(width: 10),
                        const Expanded(
                          child: Text(
                            'Broadcast Composer',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
                          ),
                        ),
                        IconButton(
                          icon: const Icon(Icons.close_rounded),
                          onPressed: () => Navigator.pop(ctx),
                        ),
                      ],
                    ),
                  ),
                  Expanded(
                    child: ListView(
                      controller: sc,
                      padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
                      children: [
                        if (sheetDirLoading)
                          const Padding(
                            padding: EdgeInsets.only(bottom: 10),
                            child: Row(
                              children: [
                                SizedBox(
                                  width: 16,
                                  height: 16,
                                  child: CircularProgressIndicator(strokeWidth: 2, color: CeladonColors.primary),
                                ),
                                SizedBox(width: 8),
                                Text(
                                  'Loading registered companies...',
                                  style: TextStyle(fontSize: 12, color: Color(0xFF64748B)),
                                ),
                              ],
                            ),
                          ),
                        if (sheetDirError != null)
                          Container(
                            margin: const EdgeInsets.only(bottom: 10),
                            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                            decoration: BoxDecoration(
                              color: const Color(0xFFFEF2F2),
                              borderRadius: BorderRadius.circular(12),
                              border: Border.all(color: const Color(0xFFFECACA)),
                            ),
                            child: Row(
                              children: [
                                const Icon(Icons.error_outline_rounded, size: 18, color: Color(0xFFDC2626)),
                                const SizedBox(width: 8),
                                Expanded(
                                  child: Text(
                                    sheetDirError!,
                                    style: const TextStyle(fontSize: 12, color: Color(0xFF991B1B)),
                                  ),
                                ),
                                TextButton(
                                  onPressed: reloadSheetDirectory,
                                  child: const Text('Retry', style: TextStyle(fontWeight: FontWeight.w700)),
                                ),
                              ],
                            ),
                          ),
                        Padding(
                          padding: const EdgeInsets.only(bottom: 6),
                          child: Text(
                            'Available companies: ${_supportDirectory.length} • Selected: ${targetCompanies.length}',
                            style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Color(0xFF475569)),
                          ),
                        ),
                        // Audience selector
                        SingleChildScrollView(
                          scrollDirection: Axis.horizontal,
                          child: Row(
                            children: [
                              ChoiceChip(
                                label: Text('All Companies (${_supportDirectory.length})'),
                                selected: audienceMode == 0,
                                selectedColor: CeladonColors.primary,
                                labelStyle: TextStyle(
                                  color: audienceMode == 0 ? Colors.white : CeladonColors.textPrimary,
                                  fontWeight: FontWeight.w700,
                                  fontSize: 12,
                                ),
                                onSelected: (_) => setSheetState(() => audienceMode = 0),
                              ),
                              const SizedBox(width: 8),
                              ChoiceChip(
                                label: Text('Selected Companies (${selectedCompanyIds.length})'),
                                selected: audienceMode == 1,
                                selectedColor: CeladonColors.primary,
                                labelStyle: TextStyle(
                                  color: audienceMode == 1 ? Colors.white : CeladonColors.textPrimary,
                                  fontWeight: FontWeight.w700,
                                  fontSize: 12,
                                ),
                                onSelected: (_) => setSheetState(() => audienceMode = 1),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(height: 6),
                        SwitchListTile.adaptive(
                          contentPadding: EdgeInsets.zero,
                          dense: true,
                          activeColor: CeladonColors.primary,
                          title: const Text(
                            'Owners Only (Private)',
                            style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
                          ),
                          subtitle: Text(
                            ownerOnly
                                ? 'Only selected company owners receive this message'
                                : 'Reaches owners & all eligible employees ($estimatedRecipients recipients)',
                            style: const TextStyle(fontSize: 11.5),
                          ),
                          value: ownerOnly,
                          onChanged: (v) => setSheetState(() => ownerOnly = v),
                        ),

                        if (audienceMode == 1) ...[
                          TextField(
                            controller: companySearchCtrl,
                            onChanged: (_) => setSheetState(() {}),
                            decoration: InputDecoration(
                              hintText: 'Search companies to select...',
                              prefixIcon: const Icon(Icons.search_rounded, size: 18),
                              isDense: true,
                              filled: true,
                              fillColor: _searchFill,
                              border: OutlineInputBorder(
                                borderRadius: BorderRadius.circular(12),
                                borderSide: BorderSide.none,
                              ),
                            ),
                          ),
                          const SizedBox(height: 6),
                          Container(
                            constraints: const BoxConstraints(maxHeight: 160),
                            decoration: BoxDecoration(
                              color: Colors.white,
                              borderRadius: BorderRadius.circular(12),
                              border: Border.all(color: const Color(0xFFE2ECE7)),
                            ),
                            child: ListView.builder(
                              shrinkWrap: true,
                              itemCount: filteredCompanies.length,
                              itemBuilder: (_, idx) {
                                final comp = filteredCompanies[idx];
                                final checked = selectedCompanyIds.contains(comp.companyId);
                                return CheckboxListTile(
                                  dense: true,
                                  value: checked,
                                  activeColor: CeladonColors.primary,
                                  title: Text(
                                    comp.companyName,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
                                  ),
                                  subtitle: Text(
                                    '${comp.owner?.displayName ?? 'Owner'} • ${comp.employeeCount} team',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(fontSize: 11.5),
                                  ),
                                  onChanged: (v) => setSheetState(() {
                                    if (v == true) {
                                      selectedCompanyIds.add(comp.companyId);
                                    } else {
                                      selectedCompanyIds.remove(comp.companyId);
                                    }
                                  }),
                                );
                              },
                            ),
                          ),
                          const SizedBox(height: 10),
                        ],

                        // Multiline composer
                        TextField(
                          controller: textCtrl,
                          maxLines: 4,
                          minLines: 2,
                          onChanged: (_) => setSheetState(() {}),
                          decoration: InputDecoration(
                            hintText: 'Type message as REGEN-SUPPORT...',
                            filled: true,
                            fillColor: _searchFill,
                            border: OutlineInputBorder(
                              borderRadius: BorderRadius.circular(14),
                              borderSide: BorderSide.none,
                            ),
                          ),
                        ),
                        const SizedBox(height: 10),

                        // WhatsApp-style media & voice toolbar
                        SingleChildScrollView(
                          scrollDirection: Axis.horizontal,
                          child: Row(
                            children: [
                              ActionChip(
                                avatar: const Icon(Icons.photo_library_rounded, size: 16, color: CeladonColors.primary),
                                label: const Text('Photos', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600)),
                                onPressed: uploading
                                    ? null
                                    : () async {
                                        final picked = await ImagePicker().pickMultiImage(imageQuality: 85);
                                        for (final xf in picked) {
                                          final bytes = await xf.readAsBytes();
                                          await uploadBytesAndAdd(
                                            bytes: bytes,
                                            name: xf.name,
                                            mime: 'image/jpeg',
                                            setSheetState: setSheetState,
                                          );
                                        }
                                      },
                              ),
                              const SizedBox(width: 6),
                              ActionChip(
                                avatar: const Icon(Icons.videocam_rounded, size: 16, color: CeladonColors.primary),
                                label: const Text('Video', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600)),
                                onPressed: uploading
                                    ? null
                                    : () async {
                                        final vid = await MessengerMediaPicker.pickVideo(context);
                                        if (vid != null) {
                                          await uploadBytesAndAdd(
                                            bytes: vid.bytes,
                                            name: vid.name,
                                            mime: vid.mimeType,
                                            setSheetState: setSheetState,
                                          );
                                        }
                                      },
                              ),
                              const SizedBox(width: 6),
                              ActionChip(
                                avatar: const Icon(Icons.fiber_manual_record_rounded, size: 16, color: Color(0xFFDC2626)),
                                label: const Text('Rec Video', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600)),
                                onPressed: uploading
                                    ? null
                                    : () async {
                                        final vid = await MessengerMediaPicker.recordVideo(context);
                                        if (vid != null) {
                                          await uploadBytesAndAdd(
                                            bytes: vid.bytes,
                                            name: vid.name,
                                            mime: vid.mimeType,
                                            setSheetState: setSheetState,
                                          );
                                        }
                                      },
                              ),
                              const SizedBox(width: 6),
                              ActionChip(
                                avatar: const Icon(Icons.mic_rounded, size: 16, color: CeladonColors.primary),
                                label: const Text('Voice', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600)),
                                onPressed: uploading
                                    ? null
                                    : () async {
                                        final voice = await VoiceRecorderSheet.show(context);
                                        if (voice != null &&
                                            voice.action == VoiceSendAction.sendVoice &&
                                            voice.base64DataUri != null &&
                                            voice.base64DataUri!.isNotEmpty) {
                                          final uri = voice.base64DataUri!;
                                          final idx = uri.indexOf(';base64,');
                                          final mime = voice.mimeType ?? 'audio/mp4';
                                          final fname = voice.fileName ??
                                              'voice-${DateTime.now().millisecondsSinceEpoch}.${mime.contains('webm') ? 'webm' : 'm4a'}';
                                          if (idx != -1) {
                                            final rawBytes = base64Decode(uri.substring(idx + 8));
                                            await uploadBytesAndAdd(
                                              bytes: rawBytes,
                                              name: fname,
                                              mime: mime,
                                              isVoice: true,
                                              duration: voice.durationSeconds,
                                              transcript: voice.transcript,
                                              setSheetState: setSheetState,
                                            );
                                          }
                                        } else if (voice != null &&
                                            (voice.action == VoiceSendAction.sendText ||
                                                voice.action == VoiceSendAction.editInChat) &&
                                            voice.transcript.isNotEmpty) {
                                          setSheetState(() {
                                            textCtrl.text = textCtrl.text.isEmpty
                                                ? voice.transcript
                                                : '${textCtrl.text} ${voice.transcript}';
                                          });
                                        }
                                      },
                              ),
                              const SizedBox(width: 6),
                              ActionChip(
                                avatar: const Icon(Icons.audiotrack_rounded, size: 16, color: CeladonColors.primary),
                                label: const Text('Audio', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600)),
                                onPressed: uploading
                                    ? null
                                    : () async {
                                        final files = await FilePicker.pickFiles(
                                          type: FileType.audio,
                                        );
                                        final f = files.firstOrNull;
                                        if (f != null) {
                                          final bytes = f.path != null
                                              ? await XFile(f.path!).readAsBytes()
                                              : await f.xFile.readAsBytes();
                                          if (bytes.isNotEmpty) {
                                            await uploadBytesAndAdd(
                                              bytes: bytes,
                                              name: f.name,
                                              mime: 'audio/${f.extension ?? 'mpeg'}',
                                              isVoice: true,
                                              setSheetState: setSheetState,
                                            );
                                          }
                                        }
                                      },
                              ),
                              const SizedBox(width: 6),
                              ActionChip(
                                avatar: const Icon(Icons.description_rounded, size: 16, color: CeladonColors.primary),
                                label: const Text('Document', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600)),
                                onPressed: uploading
                                    ? null
                                    : () async {
                                        final doc = await MessengerMediaPicker.pickDocument(context);
                                        if (doc != null) {
                                          await uploadBytesAndAdd(
                                            bytes: doc.bytes,
                                            name: doc.name,
                                            mime: doc.mimeType,
                                            setSheetState: setSheetState,
                                          );
                                        }
                                      },
                              ),
                            ],
                          ),
                        ),

                        if (uploading) ...[
                          const SizedBox(height: 8),
                          const LinearProgressIndicator(color: CeladonColors.primary),
                        ],

                        if (attachments.isNotEmpty) ...[
                          const SizedBox(height: 10),
                          Wrap(
                            spacing: 6,
                            runSpacing: 6,
                            children: List.generate(attachments.length, (i) {
                              final att = attachments[i];
                              return Chip(
                                label: Text(
                                  (att['name'] ?? 'Attachment').toString(),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(fontSize: 11.5),
                                ),
                                deleteIcon: const Icon(Icons.close_rounded, size: 16),
                                onDeleted: () => setSheetState(() => attachments.removeAt(i)),
                              );
                            }),
                          ),
                        ],
                      ],
                    ),
                  ),

                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
                    child: SizedBox(
                      width: double.infinity,
                      child: ElevatedButton.icon(
                        onPressed: !canSend
                            ? null
                            : () async {
                                final confirmed = await showDialog<bool>(
                                  context: ctx,
                                  builder: (dCtx) => AlertDialog(
                                    title: const Text('Confirm REGEN-SUPPORT Broadcast'),
                                    content: Text(
                                      'Send as REGEN-SUPPORT to ${targetCompanies.length} compan${targetCompanies.length == 1 ? 'y' : 'ies'} ($estimatedRecipients recipients)?',
                                    ),
                                    actions: [
                                      TextButton(
                                        onPressed: () => Navigator.pop(dCtx, false),
                                        child: const Text('Cancel'),
                                      ),
                                      ElevatedButton(
                                        onPressed: () => Navigator.pop(dCtx, true),
                                        style: ElevatedButton.styleFrom(
                                          backgroundColor: CeladonColors.primary,
                                          foregroundColor: Colors.white,
                                        ),
                                        child: const Text('Send'),
                                      ),
                                    ],
                                  ),
                                );
                                if (confirmed != true) return;
                                setSheetState(() => sending = true);
                                final res = await _messengerService.broadcastSupportToAllCompanies(
                                  user: widget.user,
                                  content: textCtrl.text.trim(),
                                  attachments: attachments,
                                  companyIds: audienceMode == 1 ? selectedCompanyIds.toList() : const [],
                                  ownerOnly: ownerOnly,
                                );
                                if (ctx.mounted) Navigator.pop(ctx);
                                if (mounted) {
                                  final count = res?['deliveredCompanies'] ?? 0;
                                  ScaffoldMessenger.of(context).showSnackBar(
                                    SnackBar(
                                      content: Text(
                                        res != null
                                            ? 'REGEN-SUPPORT delivered to $count compan${count == 1 ? 'y' : 'ies'}'
                                            : 'Broadcast failed',
                                      ),
                                    ),
                                  );
                                  if (res != null) _loadMessengerData();
                                }
                              },
                        icon: sending
                            ? const SizedBox(
                                width: 16,
                                height: 16,
                                child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                              )
                            : const Icon(Icons.send_rounded),
                        label: Text(
                          'Send as REGEN-SUPPORT (${targetCompanies.length} companies)',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                        style: ElevatedButton.styleFrom(
                          backgroundColor: CeladonColors.primary,
                          foregroundColor: Colors.white,
                          padding: const EdgeInsets.symmetric(vertical: 13),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                        ),
                      ),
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

  Widget _buildChatFilterChips() {
    final filters = widget.user.isSuperAdmin
        ? ['All', 'Unread', 'Group', 'Companies']
        : ['All', 'Unread', 'Group'];
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 6),
      child: Row(
        children: List.generate(filters.length, (idx) {
          final isSelected = _chatFilterIndex == idx;
          final label = filters[idx];
          return Padding(
            padding: const EdgeInsets.only(right: 8),
            child: InkWell(
              onTap: () => setState(() => _chatFilterIndex = idx),
              borderRadius: BorderRadius.circular(18),
              child: AnimatedContainer(
                duration: const Duration(milliseconds: 200),
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 7),
                decoration: BoxDecoration(
                  color: isSelected ? CeladonColors.primary : Colors.white,
                  borderRadius: BorderRadius.circular(18),
                  border: Border.all(
                    color: isSelected ? CeladonColors.primary : const Color(0xFFD3E6DC),
                    width: 1,
                  ),
                  boxShadow: isSelected
                      ? [
                          BoxShadow(
                            color: CeladonColors.primary.withValues(alpha: 0.22),
                            blurRadius: 6,
                            offset: const Offset(0, 2),
                          ),
                        ]
                      : null,
                ),
                child: Text(
                  label,
                  style: TextStyle(
                    fontSize: 12.5,
                    fontWeight: isSelected ? FontWeight.w700 : FontWeight.w600,
                    color: isSelected ? Colors.white : CeladonColors.textPrimary,
                  ),
                ),
              ),
            ),
          );
        }),
      ),
    );
  }

  Widget _buildEmptyConversationsState() {
    return Center(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 32),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 72,
              height: 72,
              decoration: BoxDecoration(
                color: CeladonColors.softMint,
                shape: BoxShape.circle,
              ),
              child: const Icon(
                Icons.chat_bubble_outline_rounded,
                size: 32,
                color: CeladonColors.primary,
              ),
            ),
            const SizedBox(height: 16),
            Text(
              widget.user.isSuperAdmin
                  ? 'No owner conversations yet'
                  : 'No conversations yet',
              style: const TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.w800,
                color: CeladonColors.textPrimary,
              ),
            ),
            const SizedBox(height: 6),
            Text(
              widget.user.isSuperAdmin
                  ? 'Start a secure chat or call with any registered company owner.'
                  : 'Tap the green chat button above to message a colleague or create a group.',
              textAlign: TextAlign.center,
              style: const TextStyle(
                fontSize: 13,
                height: 1.4,
                color: Color(0xFF64748B),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildConversationRow(DmConversationModel conv) {
    final displayName = _resolveConversationName(conv);
    final isOnline = _resolveConversationOnline(conv);
    final hasUnread = conv.unreadCount > 0;
    final preview = conv.lastMessage.isNotEmpty
        ? conv.lastMessage
        : 'Tap to open conversation';

    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 5),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: const Color(0xFFE2ECE7)),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.02),
            blurRadius: 6,
            offset: const Offset(0, 2),
          ),
        ],
      ),
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          borderRadius: BorderRadius.circular(18),
          onTap: () => _openConversation(conv),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          child: Row(
            children: [
              _buildAvatar(
                name: displayName,
                online: isOnline,
                isGroup: conv.isGroup,
                radius: 24,
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            displayName,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 15,
                              fontWeight: hasUnread ? FontWeight.w800 : FontWeight.w700,
                              color: CeladonColors.textPrimary,
                              letterSpacing: -0.15,
                            ),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Text(
                          _formatTime(conv.lastTimestamp),
                          style: TextStyle(
                            fontSize: 11.5,
                            fontWeight: hasUnread ? FontWeight.w700 : FontWeight.w500,
                            color: hasUnread ? CeladonColors.primary : const Color(0xFF64748B),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 4),
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            preview,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 13,
                              fontWeight: hasUnread ? FontWeight.w600 : FontWeight.w400,
                              color: hasUnread
                                  ? const Color(0xFF1E293B)
                                  : const Color(0xFF64748B),
                            ),
                          ),
                        ),
                        if (hasUnread) ...[
                          const SizedBox(width: 8),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2.5),
                            decoration: BoxDecoration(
                              color: CeladonColors.primary,
                              borderRadius: BorderRadius.circular(99),
                            ),
                            child: Text(
                              '${conv.unreadCount}',
                              style: const TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w800,
                                color: Colors.white,
                              ),
                            ),
                          ),
                        ] else if (conv.isGroup) ...[
                          const SizedBox(width: 8),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                            decoration: BoxDecoration(
                              color: _searchFill,
                              borderRadius: BorderRadius.circular(6),
                            ),
                            child: Text(
                              '${conv.participants.length}',
                              style: const TextStyle(
                                fontSize: 10.5,
                                fontWeight: FontWeight.w700,
                                color: Color(0xFF475569),
                              ),
                            ),
                          ),
                        ],
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    ),
  );
}


  // ═══════════════════════════════════════════════════════════════
  // TEAM CHANNEL VIEW (CLEAN INTEGRATED HEADER + CHAT CANVAS)
  // ═══════════════════════════════════════════════════════════════

  Widget _buildTeamChatView() {
    return Container(
      color: CeladonColors.background,
      child: Column(
        children: [
          // Clean rounded Team Channel Header card (matches user image 2)
          Container(
            margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: const Color(0xFFE2ECE7)),
            ),
            child: Row(
              children: [
                const Icon(Icons.campaign_rounded, color: CeladonColors.primary, size: 22),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    widget.user.company?.isNotEmpty == true
                        ? '${widget.user.company} Team'
                        : 'Company Team Channel',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 14.5,
                      fontWeight: FontWeight.w800,
                      color: CeladonColors.textPrimary,
                    ),
                  ),
                ),
                IconButton(
                  icon: const Icon(Icons.call_rounded, color: CeladonColors.primary, size: 21),
                  tooltip: 'Group Voice Call',
                  onPressed: () => WebRtcCallManager.instance.startGroupMeeting(
                    title: '${widget.user.company ?? 'Company'} Voice Meeting',
                    mediaType: 'voice',
                  ),
                ),
                IconButton(
                  icon: const Icon(Icons.videocam_rounded, color: CeladonColors.primary, size: 22),
                  tooltip: 'Group Video Call',
                  onPressed: () => WebRtcCallManager.instance.startGroupMeeting(
                    title: '${widget.user.company ?? 'Company'} Video Meeting',
                    mediaType: 'video',
                  ),
                ),
              ],
            ),
          ),

          Expanded(
            child: _teamMessages.isEmpty
                ? const Center(
                    child: Padding(
                      padding: EdgeInsets.symmetric(horizontal: 32),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(
                            Icons.forum_outlined,
                            size: 48,
                            color: Color(0xFF64748B),
                          ),
                          SizedBox(height: 12),
                          Text(
                            'No team messages yet',
                            style: TextStyle(
                              fontSize: 16,
                              fontWeight: FontWeight.w800,
                              color: CeladonColors.textPrimary,
                            ),
                          ),
                          SizedBox(height: 6),
                          Text(
                            'Start a conversation, send a voice note, or start a team call.',
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              fontSize: 13,
                              height: 1.4,
                              color: Color(0xFF64748B),
                            ),
                          ),
                        ],
                      ),
                    ),
                  )
                : ListView.builder(
                    controller: _scrollController,
                    padding: const EdgeInsets.fromLTRB(14, 14, 14, 14),
                    itemCount: _teamMessages.length,
                    itemBuilder: (_, i) {
                      final msg = _teamMessages[i];
                      final isMine = msg.senderId == _myUserId;
                      final senderName = _resolveSenderName(msg.senderId, msg.senderName);
                      return GestureDetector(
                        onLongPress: () => _showMessageOptions(
                          isTeam: true,
                          id: msg.id,
                          currentContent: msg.content,
                          isMine: isMine,
                        ),
                        child: _buildMessageBubble(
                          senderName: senderName,
                          showSenderName: !isMine,
                          content: msg.content,
                          timestamp: _formatTime(msg.timestamp),
                          isMine: isMine,
                          isForwarded: msg.isForwarded,
                          edited: msg.editedAt != null,
                          attachments: msg.attachments,
                        ),
                      );
                    },
                  ),
          ),

          _buildComposer(hintText: 'Message team channel...'),
        ],
      ),
    );
  }

  // ═══════════════════════════════════════════════════════════════
  // ACTIVE 1:1 / GROUP CONVERSATION VIEW
  // ═══════════════════════════════════════════════════════════════

  Widget _buildActiveDmView(DmConversationModel conv) {
    final displayName = _resolveConversationName(conv);
    final isOnline = _resolveConversationOnline(conv);
    final subtitle = _resolveConversationRoleSubtitle(conv);

    return Container(
      color: _chatCanvasBg,
      child: Column(
        children: [
          // Sleek Integrated Conversation Header Bar
          Container(
            padding: const EdgeInsets.fromLTRB(6, 8, 12, 8),
            decoration: const BoxDecoration(
              color: Colors.white,
              border: Border(bottom: BorderSide(color: _subtleDivider)),
            ),
            child: Row(
              children: [
                IconButton(
                  visualDensity: VisualDensity.compact,
                  icon: const Icon(
                    Icons.arrow_back_rounded,
                    size: 22,
                    color: CeladonColors.textPrimary,
                  ),
                  onPressed: _closeActiveConversation,
                ),
                _buildAvatar(
                  name: displayName,
                  online: isOnline,
                  isGroup: conv.isGroup,
                  radius: 19,
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: GestureDetector(
                    onTap: conv.isGroup ? () => _showGroupMembersSheet(conv) : null,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Flexible(
                              child: Text(
                                displayName,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  fontSize: 15,
                                  fontWeight: FontWeight.w800,
                                  color: CeladonColors.textPrimary,
                                  letterSpacing: -0.2,
                                ),
                              ),
                            ),
                            if (!conv.isGroup && _e2eActive) ...[
                              const SizedBox(width: 5),
                              const Tooltip(
                                message: 'End-to-End Encrypted',
                                child: Icon(
                                  Icons.lock_rounded,
                                  size: 13,
                                  color: CeladonColors.primary,
                                ),
                              ),
                            ],
                          ],
                        ),
                        const SizedBox(height: 1),
                        Text(
                          subtitle,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 11.5,
                            fontWeight: FontWeight.w600,
                            color: isOnline ? const Color(0xFF16A34A) : const Color(0xFF64748B),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                _buildTonalCallButton(
                  tooltip: conv.isGroup ? 'Group Voice Call' : 'Voice Call',
                  icon: Icons.call_rounded,
                  onTap: () {
                    if (conv.isGroup) {
                      WebRtcCallManager.instance.startGroupMeeting(
                        title: displayName,
                        mediaType: 'voice',
                        conversationId: conv.conversationId,
                      );
                    } else {
                      final targetPeerId = _resolvePeerId(conv);
                      if (targetPeerId.isEmpty || _myUserId.toLowerCase() == targetPeerId.toLowerCase()) {
                        ScaffoldMessenger.of(context).showSnackBar(
                          const SnackBar(content: Text('Cannot initiate a call with yourself.')),
                        );
                        return;
                      }
                      WebRtcCallManager.instance.startCall(
                        recipientId: targetPeerId,
                        recipientName: displayName,
                        mediaType: 'voice',
                      );
                    }
                  },
                ),
                const SizedBox(width: 8),
                _buildTonalCallButton(
                  tooltip: conv.isGroup ? 'Group Video Call' : 'Video Call',
                  icon: Icons.videocam_rounded,
                  onTap: () {
                    if (conv.isGroup) {
                      WebRtcCallManager.instance.startGroupMeeting(
                        title: displayName,
                        mediaType: 'video',
                        conversationId: conv.conversationId,
                      );
                    } else {
                      final targetPeerId = _resolvePeerId(conv);
                      if (targetPeerId.isEmpty || _myUserId.toLowerCase() == targetPeerId.toLowerCase()) {
                        ScaffoldMessenger.of(context).showSnackBar(
                          const SnackBar(content: Text('Cannot initiate a call with yourself.')),
                        );
                        return;
                      }
                      WebRtcCallManager.instance.startCall(
                        recipientId: targetPeerId,
                        recipientName: displayName,
                        mediaType: 'video',
                      );
                    }
                  },
                ),
              ],
            ),
          ),

          // Message Stream
          Expanded(
            child: _isLoadingDm
                ? const Center(
                    child: CircularProgressIndicator(color: CeladonColors.primary),
                  )
                : _directMessages.isEmpty
                    ? Center(
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 32),
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              _buildAvatar(
                                name: displayName,
                                online: isOnline,
                                isGroup: conv.isGroup,
                                radius: 32,
                              ),
                              const SizedBox(height: 12),
                              Text(
                                displayName,
                                style: const TextStyle(
                                  fontSize: 16,
                                  fontWeight: FontWeight.w800,
                                  color: CeladonColors.textPrimary,
                                ),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                _e2eActive
                                    ? 'Messages are end-to-end encrypted. Say hello!'
                                    : 'Say hello to $displayName!',
                                textAlign: TextAlign.center,
                                style: const TextStyle(
                                  fontSize: 13,
                                  color: Color(0xFF64748B),
                                ),
                              ),
                            ],
                          ),
                        ),
                      )
                    : Stack(
                        children: [
                          ListView.builder(
                            controller: _scrollController,
                            padding: const EdgeInsets.fromLTRB(14, 14, 14, 14),
                            itemCount: _directMessages.length,
                            itemBuilder: (_, i) {
                              final msg = _directMessages[i];
                              final isMine = _isFromMe(msg.senderId);
                              final isRead = msg.readBy.any((uid) => uid.trim().isNotEmpty && !_isFromMe(uid));
                              final isDelivered = isRead || isOnline || !msg.id.startsWith('local');
                              final senderName = _resolveSenderName(msg.senderId, msg.senderName);
                              return GestureDetector(
                                onLongPress: () => _showMessageOptions(
                                  isTeam: false,
                                  id: msg.id,
                                  currentContent: msg.displayContent,
                                  isMine: isMine,
                                ),
                                child: _buildMessageBubble(
                                  senderName: senderName,
                                  showSenderName: !isMine && conv.isGroup,
                                  content: msg.displayContentFor(isMine: isMine),
                                  timestamp: _formatTime(msg.timestamp),
                                  isMine: isMine,
                                  edited: msg.editedAt != null,
                                  isForwarded: msg.isForwarded,
                                  isRead: isRead,
                                  isDelivered: isDelivered,
                                  showReadReceipt: isMine,
                                  attachments: msg.attachments,
                                ),
                              );
                            },
                          ),
                          if (!_isAtBottom)
                            Positioned(
                              bottom: 12,
                              right: 14,
                              child: GestureDetector(
                                onTap: () {
                                  _scrollToBottom();
                                  setState(() {
                                    _isAtBottom = true;
                                    _unreadBelowCount = 0;
                                  });
                                  _markCurrentConversationRead();
                                },
                                child: Container(
                                  width: 42,
                                  height: 42,
                                  decoration: BoxDecoration(
                                    color: Colors.white,
                                    shape: BoxShape.circle,
                                    border: Border.all(color: CeladonColors.border),
                                    boxShadow: const [
                                      BoxShadow(
                                        color: Color(0x1A000000),
                                        blurRadius: 8,
                                        offset: Offset(0, 3),
                                      ),
                                    ],
                                  ),
                                  child: Stack(
                                    clipBehavior: Clip.none,
                                    children: [
                                      const Center(
                                        child: Icon(
                                          Icons.keyboard_arrow_down_rounded,
                                          color: CeladonColors.primary,
                                          size: 26,
                                        ),
                                      ),
                                      if (_unreadBelowCount > 0)
                                        Positioned(
                                          top: -2,
                                          right: -2,
                                          child: Container(
                                            padding: const EdgeInsets.all(4),
                                            decoration: const BoxDecoration(
                                              color: CeladonColors.primary,
                                              shape: BoxShape.circle,
                                            ),
                                            constraints: const BoxConstraints(minWidth: 18, minHeight: 18),
                                            child: Center(
                                              child: Text(
                                                '$_unreadBelowCount',
                                                style: const TextStyle(
                                                  color: Colors.white,
                                                  fontSize: 10,
                                                  fontWeight: FontWeight.w800,
                                                ),
                                              ),
                                            ),
                                          ),
                                        ),
                                    ],
                                  ),
                                ),
                              ),
                            ),
                        ],
                      ),
          ),

          _buildComposer(hintText: 'Message $displayName...'),
        ],
      ),
    );
  }

  Widget _buildTonalCallButton({
    required String tooltip,
    required IconData icon,
    required VoidCallback onTap,
  }) {
    return Tooltip(
      message: tooltip,
      child: Material(
        color: CeladonColors.softMint,
        shape: const CircleBorder(),
        child: InkWell(
          customBorder: const CircleBorder(),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(8.5),
            child: Icon(icon, size: 19, color: CeladonColors.primary),
          ),
        ),
      ),
    );
  }

  Widget _buildMessageBubble({
    required String senderName,
    required bool showSenderName,
    required String content,
    required String timestamp,
    required bool isMine,
    bool edited = false,
    bool isForwarded = false,
    bool isRead = false,
    bool isDelivered = false,
    bool showReadReceipt = false,
    List<MessageAttachmentModel> attachments = const [],
  }) {
    final audioAtts = attachments.where((a) => a.isAudio).toList();
    final imageAtts = attachments.where((a) => a.isImage).toList();
    final videoAtts = attachments.where((a) => a.isVideo).toList();
    final docAtts = attachments
        .where((a) => !a.isAudio && !a.isImage && !a.isVideo && a.path.isNotEmpty)
        .toList();

    return Align(
      alignment: isMine ? Alignment.centerRight : Alignment.centerLeft,
      child: Container(
        margin: const EdgeInsets.only(bottom: 8),
        padding: const EdgeInsets.fromLTRB(13, 9, 13, 7),
        constraints: const BoxConstraints(maxWidth: 295),
        decoration: BoxDecoration(
          color: isMine ? CeladonColors.primary : Colors.white,
          borderRadius: BorderRadius.only(
            topLeft: const Radius.circular(18),
            topRight: const Radius.circular(18),
            bottomLeft: Radius.circular(isMine ? 18 : 4),
            bottomRight: Radius.circular(isMine ? 4 : 18),
          ),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withValues(alpha: isMine ? 0.06 : 0.04),
              blurRadius: 6,
              offset: const Offset(0, 2),
            ),
          ],
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (isForwarded) ...[
              Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(
                    Icons.forward_rounded,
                    size: 12,
                    color: isMine ? Colors.white70 : const Color(0xFF64748B),
                  ),
                  const SizedBox(width: 4),
                  Text(
                    'Forwarded',
                    style: TextStyle(
                      fontSize: 10.5,
                      fontStyle: FontStyle.italic,
                      fontWeight: FontWeight.w600,
                      color: isMine ? Colors.white70 : const Color(0xFF64748B),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 3),
            ],
            if (showSenderName) ...[
              Text(
                senderName,
                style: TextStyle(
                  fontSize: 11.5,
                  fontWeight: FontWeight.w800,
                  color: _avatarTintForName(senderName),
                ),
              ),
              const SizedBox(height: 3),
            ],
            if (content.isNotEmpty)
              Text(
                content,
                style: TextStyle(
                  fontSize: 14,
                  color: isMine ? Colors.white : CeladonColors.textPrimary,
                  height: 1.38,
                ),
              ),
            for (final audio in audioAtts)
              VoiceMessagePlayer(
                audioUrl: audio.resolvedUrl,
                isMine: isMine,
                durationSeconds: audio.duration,
              ),
            for (final img in imageAtts)
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Stack(
                  children: [
                    GestureDetector(
                      onTap: () {
                        if (img.resolvedUrl.isEmpty) return;
                        showDialog(
                          context: context,
                          builder: (_) => FullScreenImageViewer(
                            imageUrl: img.resolvedUrl,
                            fileName: img.name,
                          ),
                        );
                      },
                      child: ClipRRect(
                        borderRadius: BorderRadius.circular(12),
                        child: Image.network(
                          img.resolvedUrl,
                          height: 150,
                          fit: BoxFit.cover,
                          errorBuilder: (_, _, _) => const SizedBox.shrink(),
                        ),
                      ),
                    ),
                    Positioned(
                      bottom: 6,
                      right: 6,
                      child: ValueListenableBuilder<Map<String, double>>(
                        valueListenable: MediaDownloadService.instance.progressMap,
                        builder: (_, progressMap, _) {
                          final progress = progressMap[img.resolvedUrl];
                          return Material(
                            color: Colors.black.withValues(alpha: 0.55),
                            shape: const CircleBorder(),
                            child: progress != null
                                ? Padding(
                                    padding: const EdgeInsets.all(5),
                                    child: SizedBox(
                                      width: 16,
                                      height: 16,
                                      child: CircularProgressIndicator(
                                        strokeWidth: 2,
                                        value: progress > 0.05 ? progress : null,
                                        color: Colors.white,
                                      ),
                                    ),
                                  )
                                : InkWell(
                                    customBorder: const CircleBorder(),
                                    onTap: () {
                                      MediaDownloadService.instance.downloadMedia(
                                        context: context,
                                        fileName: img.name.isNotEmpty
                                            ? img.name
                                            : 'IMG_${DateTime.now().millisecondsSinceEpoch}.jpg',
                                        url: img.resolvedUrl,
                                        mimeType: img.type,
                                        dataUri: img.path.startsWith('data:') ? img.path : null,
                                        isImage: true,
                                      );
                                    },
                                    child: const Padding(
                                      padding: EdgeInsets.all(5),
                                      child: Icon(
                                        Icons.download_rounded,
                                        color: Colors.white,
                                        size: 16,
                                      ),
                                    ),
                                  ),
                          );
                        },
                      ),
                    ),
                  ],
                ),
              ),
            for (final vid in videoAtts)
              VideoMessageBubble(attachment: vid, isMine: isMine),
            for (final doc in docAtts)
              DocumentAttachmentCard(attachment: doc, isMine: isMine),
            const SizedBox(height: 4),
            Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (edited)
                  Text(
                    'edited • ',
                    style: TextStyle(
                      fontSize: 10,
                      fontStyle: FontStyle.italic,
                      color: isMine
                          ? Colors.white.withValues(alpha: 0.72)
                          : const Color(0xFF94A3B8),
                    ),
                  ),
                if (timestamp.isNotEmpty)
                  Text(
                    timestamp,
                    style: TextStyle(
                      fontSize: 10.5,
                      color: isMine
                          ? Colors.white.withValues(alpha: 0.78)
                          : const Color(0xFF94A3B8),
                    ),
                  ),
                if (showReadReceipt) ...[
                  const SizedBox(width: 4),
                  Icon(
                    (isRead || isDelivered) ? Icons.done_all_rounded : Icons.done_rounded,
                    size: 14,
                    color: isRead
                        ? const Color(0xFF38BDF8)
                        : Colors.white.withValues(alpha: 0.70),
                  ),
                ],
              ],
            ),
          ],
        ),
      ),
    );
  }

  // ═══════════════════════════════════════════════════════════════
  // PROFESSIONAL COMPOSER BAR
  // Left: Spacious Expanded text box with Media icon inside
  // Right: [ Record Video ] [ Voice Message ] [ Send ]
  // ═══════════════════════════════════════════════════════════════

  Widget _buildComposer({required String hintText}) {
    return Container(
      padding: const EdgeInsets.fromLTRB(8, 6, 8, 8),
      decoration: const BoxDecoration(
        color: Colors.white,
        border: Border(top: BorderSide(color: _subtleDivider)),
      ),
      child: SafeArea(
        top: false,
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.end,
          children: [
            // 1. LEFT SIDE: Spacious, professional message text input box (Expanded) with Media icon inside
            Expanded(
              child: Container(
                constraints: const BoxConstraints(minHeight: 44),
                decoration: BoxDecoration(
                  color: _searchFill,
                  borderRadius: BorderRadius.circular(24),
                  border: Border.all(color: CeladonColors.border.withValues(alpha: 0.6)),
                ),
                padding: const EdgeInsets.only(left: 2, right: 12),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    // Media icon inside the box!
                    IconButton(
                      icon: const Icon(Icons.attach_file_rounded, color: CeladonColors.primary, size: 18),
                      tooltip: 'Attach Photo, Video or Document',
                      onPressed: _isSending ? null : _handleOpenMediaPicker,
                      visualDensity: VisualDensity.compact,
                      padding: const EdgeInsets.all(6),
                      constraints: const BoxConstraints(),
                    ),
                    Expanded(
                      child: TextField(
                        controller: _messageController,
                        textInputAction: TextInputAction.send,
                        minLines: 1,
                        maxLines: 5,
                        onSubmitted: (_) => _handleSendText(),
                        style: const TextStyle(fontSize: 14.5, color: CeladonColors.textPrimary),
                        decoration: InputDecoration(
                          hintText: hintText,
                          hintStyle: const TextStyle(fontSize: 13.5, color: Color(0xFF64748B)),
                          isDense: true,
                          contentPadding: const EdgeInsets.symmetric(vertical: 11, horizontal: 4),
                          border: InputBorder.none,
                        ),
                      ),
                    ),
                    // Voice-to-Text dictation mic icon (matches task creation modal)
                    IconButton(
                      icon: const Icon(Icons.mic_none_rounded, color: Color(0xFF8B5CF6), size: 20),
                      tooltip: 'Voice-to-Text Dictation',
                      onPressed: _isSending ? null : _openVoiceToTextModal,
                      visualDensity: VisualDensity.compact,
                      padding: const EdgeInsets.all(6),
                      constraints: const BoxConstraints(),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(width: 5),

            // 2. RIGHT SIDE ACTION ICONS:
            // (A) Video Record
            Tooltip(
              message: 'Record Video',
              child: Material(
                color: CeladonColors.softMint,
                shape: const CircleBorder(),
                child: InkWell(
                  customBorder: const CircleBorder(),
                  onTap: _isSending ? null : _handleRecordVideo,
                  child: const Padding(
                    padding: EdgeInsets.all(7.5),
                    child: Icon(Icons.videocam_rounded, color: CeladonColors.primary, size: 17.5),
                  ),
                ),
              ),
            ),
            const SizedBox(width: 4),

            // (B) Voice Note Recorder
            Tooltip(
              message: 'Record Voice Message',
              child: Material(
                color: CeladonColors.softMint,
                shape: const CircleBorder(),
                child: InkWell(
                  customBorder: const CircleBorder(),
                  onTap: _isSending ? null : _handleOpenVoiceRecorder,
                  child: const Padding(
                    padding: EdgeInsets.all(7.5),
                    child: Icon(Icons.mic_rounded, color: CeladonColors.primary, size: 17.5),
                  ),
                ),
              ),
            ),
            const SizedBox(width: 4),

            // (C) Primary Send button
            Material(
              color: CeladonColors.primary,
              shape: const CircleBorder(),
              elevation: 1,
              child: InkWell(
                customBorder: const CircleBorder(),
                onTap: _isSending ? null : _handleSendText,
                child: Padding(
                  padding: const EdgeInsets.all(7.5),
                  child: _isSending
                      ? const SizedBox(
                          width: 17.5,
                          height: 17.5,
                          child: CircularProgressIndicator(
                            strokeWidth: 2,
                            color: Colors.white,
                          ),
                        )
                      : const Icon(Icons.send_rounded, color: Colors.white, size: 17.5),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }


  @override
  Widget build(BuildContext context) {
    final scaffold = Scaffold(
      backgroundColor: CeladonColors.background,
      floatingActionButton: (_activeConversation == null && _activeTab == 0)
          ? FloatingActionButton.extended(
              tooltip: 'New Chat',
              backgroundColor: CeladonColors.primary,
              foregroundColor: Colors.white,
              elevation: 3,
              icon: const Icon(Icons.chat_bubble_outline_rounded, size: 20),
              label: const Text('New Chat', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5)),
              onPressed: _showStartDmSheet,
            )
          : null,
      body: SafeArea(
        top: true,
        bottom: false,
        child: _activeConversation != null
            ? _buildBodyContent()
            : Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 10, 16, 6),
                    child: ReGenPageHeader(
                      title: 'Messenger',
                      subtitle: widget.user.isSuperAdmin
                          ? 'REGEN-SUPPORT • Executive & Company Support'
                          : 'Direct and group communications.',
                      onBack: widget.onBack ??
                          () {
                            if (Navigator.of(context).canPop()) {
                              Navigator.of(context).pop();
                            } else if (widget.onOpenDrawer != null) {
                              widget.onOpenDrawer!();
                            }
                          },
                      titleBadge: _socketConnected
                          ? Container(
                              width: 8,
                              height: 8,
                              decoration: const BoxDecoration(
                                color: Color(0xFF22C55E),
                                shape: BoxShape.circle,
                              ),
                            )
                          : null,
                      trailing: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          IconButton(
                            padding: EdgeInsets.zero,
                            constraints: const BoxConstraints(minWidth: 34, minHeight: 34),
                            tooltip: 'New Group',
                            icon: const Icon(Icons.group_add_outlined, color: CeladonColors.primary, size: 21),
                            onPressed: _showCreateGroupSheet,
                          ),
                          const SizedBox(width: 4),
                          IconButton(
                            padding: EdgeInsets.zero,
                            constraints: const BoxConstraints(minWidth: 34, minHeight: 34),
                            tooltip: 'Refresh messages',
                            icon: const Icon(Icons.refresh_rounded, color: CeladonColors.primary, size: 21),
                            onPressed: _loadMessengerData,
                          ),
                        ],
                      ),
                    ),
                  ),
                  Expanded(child: _buildBodyContent()),
                ],
              ),
      ),
    );

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (didPop) return;
        if (_activeConversation != null) {
          _closeActiveConversation();
        } else if (widget.onBack != null) {
          widget.onBack!();
        } else if (Navigator.of(context).canPop()) {
          Navigator.of(context).pop();
        } else if (widget.onOpenDrawer != null) {
          widget.onOpenDrawer!();
        }
      },
      child: scaffold,
    );
  }
}
