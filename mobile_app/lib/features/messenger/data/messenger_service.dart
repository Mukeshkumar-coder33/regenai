import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';
import 'package:http/http.dart' as http;
import '../../../app/app_config.dart';
import '../../../core/network/connectivity_service.dart';
import '../../../core/network/shared_http_client.dart';
import '../../../core/storage/local_cache_db.dart';
import '../../../core/storage/session_storage.dart';
import '../../auth/data/user_model.dart';
import 'messenger_model.dart';

/// Live Messenger API Service reusing ReGen's existing `/api/messages`, `/api/dm`,
/// and `/api/notifications` endpoints with strict role-based scoping.
class MessengerService {
  final http.Client _client;
  final bool _hasCustomClient;
  static final Map<String, Map<String, String>> _convoKeysCache = {};

  /// Purges in-memory keys cache across user logout and role switching
  static void clearKeysCache() {
    _convoKeysCache.clear();
  }

  Map<String, String>? getCachedKeys(String conversationId) =>
      _convoKeysCache[conversationId];

  void cacheKeys(String conversationId, Map<String, String> keys, {UserModel? user}) {
    if (conversationId.isEmpty || keys.isEmpty) return;
    final existing = _convoKeysCache.putIfAbsent(conversationId, () => {});
    existing.addAll(keys);
    final mergedSnapshot = Map<String, String>.from(existing);
    unawaited(() async {
      final scopeKey = user != null
          ? SessionStorage.buildScopeKey(user)
          : await SessionStorage.getCurrentScopeKey();
      if (scopeKey.isNotEmpty) {
        await LocalCacheDb.instance.putJson(
          scopeKey,
          'dm_keys_$conversationId',
          mergedSnapshot,
        );
      }
    }());
  }

  Future<Map<String, String>> getPersistedKeys({
    required UserModel user,
    required String conversationId,
  }) async {
    final mem = _convoKeysCache[conversationId];
    if (mem != null && mem.isNotEmpty) return Map<String, String>.from(mem);
    final scopeKey = SessionStorage.buildScopeKey(user);
    if (scopeKey.isEmpty || conversationId.isEmpty) return const {};
    final snap = await LocalCacheDb.instance.getJson(scopeKey, 'dm_keys_$conversationId');
    if (snap?.data is Map) {
      final restored = <String, String>{};
      (snap!.data as Map).forEach((k, v) {
        if (v != null) restored[k.toString()] = v.toString();
      });
      if (restored.isNotEmpty) {
        _convoKeysCache.putIfAbsent(conversationId, () => {}).addAll(restored);
      }
      return restored;
    }
    return const {};
  }

  MessengerService({http.Client? client})
      : _client = client ?? http.Client(),
        _hasCustomClient = client != null;

  Future<Map<String, String>> _getHeaders({required UserModel user}) async {
    final storedToken = await SessionStorage.getToken();
    final token = user.token.isNotEmpty ? user.token : (storedToken ?? '');
    return {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      if (token.isNotEmpty) 'Authorization': 'Bearer $token',
      'x-portal-view': user.isSuperAdmin ? 'superadmin' : 'ems',
    };
  }

  /// Fetch authorized Messenger contacts using ReGen's existing `/api/users` endpoint
  /// (zero 404s across all server versions) with strict role & company scoping:
  /// - Super Admin: active company owners/admins across the platform
  /// - Company Admin/Owner: own-company employees + platform Super Admin
  /// - Employee: own-company employees + own company owner/admin
  Future<List<MessengerContactModel>> getCachedAuthorizedContacts({
    required UserModel user,
    String query = '',
  }) async {
    final scopeKey = SessionStorage.buildScopeKey(user);
    if (scopeKey.isEmpty) return [];
    final cacheKey = 'dm_contacts_${query.trim().toLowerCase()}';
    final snap = await LocalCacheDb.instance.getJson(scopeKey, cacheKey);
    if (snap?.data is List) {
      return (snap!.data as List)
          .whereType<Map<String, dynamic>>()
          .map(MessengerContactModel.fromJson)
          .toList();
    }
    return [];
  }

  Future<List<MessengerContactModel>> getAuthorizedContacts({
    required UserModel user,
    String query = '',
  }) async {
    final scopeKey = SessionStorage.buildScopeKey(user);
    final trimmed = query.trim();
    final cacheKey = 'dm_contacts_${trimmed.toLowerCase()}';
    if (!ConnectivityService.instance.online && scopeKey.isNotEmpty) {
      return getCachedAuthorizedContacts(user: user, query: trimmed);
    }

    final headers = await _getHeaders(user: user);
    final qs = trimmed.isNotEmpty ? '?q=${Uri.encodeQueryComponent(trimmed)}' : '';
    final dmContactsUrl = Uri.parse('${AppConfig.activeBaseUrl}/api/dm/contacts$qs');

    try {
      final res = await _client.get(dmContactsUrl, headers: headers).timeout(const Duration(seconds: 10));
      if (res.statusCode == 200) {
        final raw = jsonDecode(res.body);
        if (raw is List) {
          final maps = raw.whereType<Map<String, dynamic>>().toList();
          if (scopeKey.isNotEmpty) {
            unawaited(LocalCacheDb.instance.putJson(scopeKey, cacheKey, maps));
          }
          return maps.map(MessengerContactModel.fromJson).toList();
        }
      }
      return [];
    } catch (_) {
      if (scopeKey.isNotEmpty) {
        return getCachedAuthorizedContacts(user: user, query: trimmed);
      }
      return [];
    }
  }

  /// Read cached Team Chat messages from SQLite immediately.
  Future<List<TeamMessageModel>> getCachedTeamMessages({
    required UserModel user,
    int limit = 50,
    int? beforeMs,
  }) async {
    final scopeKey = SessionStorage.buildScopeKey(user);
    if (scopeKey.isEmpty) return [];
    final rows = await LocalCacheDb.instance.getTeamMessages(
      scopeKey,
      limit: limit,
      beforeMs: beforeMs,
    );
    return rows.map(TeamMessageModel.fromJson).toList();
  }

  /// Fetch Team Chat messages (`GET /api/messages`) preserving original signature.
  Future<List<TeamMessageModel>> getTeamMessages({required UserModel user}) =>
      getTeamMessagesPaginated(user: user, limit: 50);

  /// Fetch Team Chat messages (`GET /api/messages`) with optional pagination.
  Future<List<TeamMessageModel>> getTeamMessagesPaginated({
    required UserModel user,
    int limit = 50,
    String? before,
  }) async {
    final scopeKey = SessionStorage.buildScopeKey(user);
    if (!ConnectivityService.instance.online && scopeKey.isNotEmpty) {
      return getCachedTeamMessages(user: user, limit: limit);
    }

    final headers = await _getHeaders(user: user);
    final query = <String, String>{'limit': '$limit'};
    if (before != null && before.isNotEmpty) query['before'] = before;
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/messages')
        .replace(queryParameters: query);
    try {
      final res = await _client.get(url, headers: headers).timeout(const Duration(seconds: 10));
      if (res.statusCode == 200) {
        final list = jsonDecode(res.body) as List<dynamic>;
        final maps = list.whereType<Map<String, dynamic>>().toList();
        if (scopeKey.isNotEmpty && maps.isNotEmpty) {
          unawaited(LocalCacheDb.instance.upsertTeamMessages(scopeKey, maps));
        }
        return maps.map(TeamMessageModel.fromJson).toList();
      }
      return [];
    } catch (_) {
      if (scopeKey.isNotEmpty) {
        return getCachedTeamMessages(user: user, limit: limit);
      }
      return [];
    }
  }

  static int _teamMsgSeq = 0;

  /// Send a Team Chat text or voice message (`POST /api/messages`)
  Future<TeamMessageModel?> sendTeamMessage({
    required UserModel user,
    required String content,
    List<Map<String, dynamic>>? attachments,
    String? clientMessageId,
  }) async {
    SharedHttpClient.ensureOnlineForMutation(hasCustomClient: _hasCustomClient);
    final headers = await _getHeaders(user: user);
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/messages');
    _teamMsgSeq = (_teamMsgSeq + 1) & 0xFFFF;
    final senderId = user.userId.isNotEmpty ? user.userId : user.id;
    final msgId = (clientMessageId != null && clientMessageId.isNotEmpty)
        ? clientMessageId
        : 'msg-${DateTime.now().microsecondsSinceEpoch}-${senderId.hashCode & 0xFFFF}-$_teamMsgSeq';
    final senderName = user.name.isNotEmpty ? user.name : user.username;
    final body = jsonEncode({
      'messageId': msgId,
      'id': msgId,
      'senderId': senderId,
      'senderName': senderName,
      'content': content.trim(),
      'timestamp': DateTime.now().toIso8601String(),
      if (attachments != null && attachments.isNotEmpty) 'attachments': attachments,
      if (user.companyId != null && user.companyId!.isNotEmpty) 'companyId': user.companyId,
    });
    try {
      final hasAttachments = attachments != null && attachments.isNotEmpty;
      final res = await _client
          .post(url, headers: headers, body: body)
          .timeout(Duration(seconds: hasAttachments ? 120 : 20));
      if (res.statusCode == 200 || res.statusCode == 201) {
        final data = jsonDecode(res.body) as Map<String, dynamic>;
        return TeamMessageModel.fromJson(data);
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  /// Edit a Team Chat message (`PUT /api/messages/:id`)
  Future<TeamMessageModel?> editTeamMessage({
    required UserModel user,
    required String messageId,
    required String content,
  }) async {
    final headers = await _getHeaders(user: user);
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/messages/$messageId');
    try {
      final res = await _client
          .put(url, headers: headers, body: jsonEncode({'content': content.trim()}))
          .timeout(const Duration(seconds: 10));
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body) as Map<String, dynamic>;
        return TeamMessageModel.fromJson(data);
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  /// Delete a Team Chat message (`DELETE /api/messages/:id?mode=...`)
  Future<bool> deleteTeamMessage({
    required UserModel user,
    required String messageId,
    String mode = 'for_everyone',
  }) async {
    final headers = await _getHeaders(user: user);
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/messages/$messageId?mode=$mode');
    try {
      final res = await _client.delete(url, headers: headers).timeout(const Duration(seconds: 8));
      return res.statusCode == 200;
    } catch (_) {
      return false;
    }
  }

  /// Read cached 1:1 and Group conversations from SQLite immediately.
  Future<List<DmConversationModel>> getCachedConversations({
    required UserModel user,
  }) async {
    final scopeKey = SessionStorage.buildScopeKey(user);
    if (scopeKey.isEmpty) return [];
    final rows = await LocalCacheDb.instance.getConversations(scopeKey);
    final myId = user.userId.isNotEmpty ? user.userId : user.id;
    final myIdentities = [user.userId, user.id, user.username];
    final sortedRows = List<Map<String, dynamic>>.from(rows)
      ..sort((a, b) {
        final ta = DateTime.tryParse((a['updatedAt'] ?? '').toString()) ??
            DateTime.fromMillisecondsSinceEpoch(0);
        final tb = DateTime.tryParse((b['updatedAt'] ?? '').toString()) ??
            DateTime.fromMillisecondsSinceEpoch(0);
        return tb.compareTo(ta);
      });
    final convos = sortedRows
        .map((item) => DmConversationModel.fromJson(
              item,
              currentUserId: myId,
              currentIdentities: myIdentities,
            ))
        .toList();
    return convos;
  }

  /// Fetch my 1:1 and Group conversations (`GET /api/dm/conversations`)
  Future<List<DmConversationModel>> getConversations({required UserModel user}) async {
    final scopeKey = SessionStorage.buildScopeKey(user);
    if (!ConnectivityService.instance.online && scopeKey.isNotEmpty) {
      return getCachedConversations(user: user);
    }

    final headers = await _getHeaders(user: user);
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/dm/conversations');
    final myId = user.userId.isNotEmpty ? user.userId : user.id;
    try {
      final res = await _client.get(url, headers: headers).timeout(const Duration(seconds: 10));
      if (res.statusCode == 200) {
        final raw = jsonDecode(res.body);
        final list = raw is List
            ? raw
            : (raw is Map && raw['conversations'] is List ? raw['conversations'] as List : []);
        final maps = list.whereType<Map<String, dynamic>>().toList();
        for (final item in maps) {
          final cId = (item['_id'] ?? item['id'] ?? item['conversationId'] ?? '').toString();
          if (cId.isNotEmpty && item['publicKeys'] is Map) {
            final kMap = <String, String>{};
            (item['publicKeys'] as Map).forEach((k, v) {
              if (v != null) kMap[k.toString()] = v.toString();
            });
            cacheKeys(cId, kMap, user: user);
          }
        }
        if (scopeKey.isNotEmpty) {
          unawaited(LocalCacheDb.instance.replaceConversations(scopeKey, maps));
        }
        final myIdentities = [user.userId, user.id, user.username];
        return maps
            .map((item) => DmConversationModel.fromJson(
                  item,
                  currentUserId: myId,
                  currentIdentities: myIdentities,
                ))
            .toList();
      }
      return [];
    } catch (_) {
      if (scopeKey.isNotEmpty) {
        return getCachedConversations(user: user);
      }
      return [];
    }
  }

  /// Start or get an existing 1:1 DM conversation (`POST /api/dm/conversations`)
  Future<DmConversationModel?> getOrCreateConversation({
    required UserModel user,
    required String recipientId,
  }) async {
    final headers = await _getHeaders(user: user);
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/dm/conversations');
    final myId = user.userId.isNotEmpty ? user.userId : user.id;
    try {
      final res = await _client
          .post(
            url,
            headers: headers,
            body: jsonEncode({'recipientId': recipientId}),
          )
          .timeout(const Duration(seconds: 10));
      if (res.statusCode == 200 || res.statusCode == 201) {
        final data = jsonDecode(res.body) as Map<String, dynamic>;
        final convObj = data['conversation'] is Map<String, dynamic>
            ? data['conversation'] as Map<String, dynamic>
            : data;
        return DmConversationModel.fromJson(
          convObj,
          currentUserId: myId,
          currentIdentities: [user.userId, user.id, user.username],
        );
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  /// Create a new multi-user Group conversation (`POST /api/dm/groups`)
  Future<DmConversationModel?> createGroupConversation({
    required UserModel user,
    required String name,
    required List<String> participantIds,
  }) async {
    final headers = await _getHeaders(user: user);
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/dm/groups');
    final myId = user.userId.isNotEmpty ? user.userId : user.id;
    try {
      final res = await _client
          .post(
            url,
            headers: headers,
            body: jsonEncode({
              'name': name.trim(),
              'participantIds': participantIds,
            }),
          )
          .timeout(const Duration(seconds: 10));
      if (res.statusCode == 200 || res.statusCode == 201) {
        final data = jsonDecode(res.body) as Map<String, dynamic>;
        return DmConversationModel.fromJson(
          data,
          currentUserId: myId,
          currentIdentities: [user.userId, user.id, user.username],
        );
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  /// Read cached DM messages from SQLite immediately.
  Future<List<DirectMessageModel>> getCachedDirectMessages({
    required UserModel user,
    required String conversationId,
    int limit = 40,
    int? beforeMs,
  }) async {
    final scopeKey = SessionStorage.buildScopeKey(user);
    if (scopeKey.isEmpty || conversationId.isEmpty) return [];
    final rows = await LocalCacheDb.instance.getDmMessages(
      scopeKey,
      conversationId,
      limit: limit,
      beforeMs: beforeMs,
    );
    return rows.map(DirectMessageModel.fromJson).toList();
  }

  /// Fetch DM messages (`GET /api/dm/conversations/:id/messages`) preserving original signature.
  Future<List<DirectMessageModel>> getDirectMessages({
    required UserModel user,
    required String conversationId,
  }) =>
      getDirectMessagesPaginated(
        user: user,
        conversationId: conversationId,
        limit: 40,
      );

  /// Fetch paginated messages in a 1:1 or Group conversation (`GET /api/dm/conversations/:id/messages`)
  Future<List<DirectMessageModel>> getDirectMessagesPaginated({
    required UserModel user,
    required String conversationId,
    int limit = 40,
    String? before,
  }) async {
    final scopeKey = SessionStorage.buildScopeKey(user);
    if (!ConnectivityService.instance.online && scopeKey.isNotEmpty) {
      final beforeMs = before != null ? DateTime.tryParse(before)?.millisecondsSinceEpoch : null;
      return getCachedDirectMessages(
        user: user,
        conversationId: conversationId,
        limit: limit,
        beforeMs: beforeMs,
      );
    }

    final headers = await _getHeaders(user: user);
    headers['x-skip-auto-read'] = '1';
    final query = <String, String>{'limit': '$limit'};
    if (before != null && before.isNotEmpty) query['before'] = before;
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/dm/conversations/$conversationId/messages')
        .replace(queryParameters: query);
    try {
      final res = await _client.get(url, headers: headers).timeout(const Duration(seconds: 10));
      if (res.statusCode == 200) {
        if (res.headers['x-conversation-keys'] != null) {
          try {
            final decoded = jsonDecode(res.headers['x-conversation-keys']!) as Map<String, dynamic>;
            final keys = <String, String>{};
            decoded.forEach((k, v) {
              if (v != null) keys[k.toString()] = v.toString();
            });
            cacheKeys(conversationId, keys, user: user);
          } catch (_) {}
        }
        final raw = jsonDecode(res.body);
        final list = raw is List
            ? raw
            : (raw is Map && raw['messages'] is List ? raw['messages'] as List : []);
        final maps = list.whereType<Map<String, dynamic>>().toList();
        if (scopeKey.isNotEmpty && maps.isNotEmpty) {
          unawaited(LocalCacheDb.instance.upsertDmMessages(scopeKey, conversationId, maps));
        }
        return maps.map(DirectMessageModel.fromJson).toList();
      }
      return [];
    } catch (_) {
      if (scopeKey.isNotEmpty) {
        final beforeMs = before != null ? DateTime.tryParse(before)?.millisecondsSinceEpoch : null;
        return getCachedDirectMessages(
          user: user,
          conversationId: conversationId,
          limit: limit,
          beforeMs: beforeMs,
        );
      }
      return [];
    }
  }

  /// Multipart upload for videos, voice notes, photos, and large files (`POST /api/dm/upload`).
  /// Returns attachment metadata (`path`, `name`, `type`, `size`) or `null` if fallback is needed.
  Future<Map<String, dynamic>?> uploadMediaBytes({
    required UserModel user,
    required Uint8List bytes,
    required String fileName,
    required String mimeType,
  }) async {
    SharedHttpClient.ensureOnlineForMutation(hasCustomClient: _hasCustomClient);
    final storedToken = await SessionStorage.getToken();
    final token = user.token.isNotEmpty ? user.token : (storedToken ?? '');
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/dm/upload');
    try {
      final req = http.MultipartRequest('POST', url);
      if (token.isNotEmpty) {
        req.headers['Authorization'] = 'Bearer $token';
      }
      req.headers['x-portal-view'] = user.isSuperAdmin ? 'superadmin' : 'ems';
      req.files.add(
        http.MultipartFile.fromBytes(
          'file',
          bytes,
          filename: fileName,
        ),
      );
      final streamed = await _client.send(req).timeout(const Duration(seconds: 120));
      final res = await http.Response.fromStream(streamed);
      if (res.statusCode == 200 || res.statusCode == 201) {
        final map = jsonDecode(res.body) as Map<String, dynamic>;
        final path = (map['path'] ?? '').toString();
        if (path.isNotEmpty) {
          return {
            'path': path,
            'name': (map['name'] ?? fileName).toString(),
            'type': (map['type'] ?? mimeType).toString(),
            'size': map['size'] ?? bytes.length,
          };
        }
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  /// Send a Direct or Group message (text, E2E ciphertext, or voice attachment)
  /// (`POST /api/dm/conversations/:id/messages`)
  Future<DirectMessageModel?> sendDirectMessage({
    required UserModel user,
    required String conversationId,
    required String content,
    bool isVoice = false,
    bool encrypted = false,
    String iv = '',
    List<Map<String, dynamic>>? attachments,
  }) async {
    SharedHttpClient.ensureOnlineForMutation(hasCustomClient: _hasCustomClient);
    final headers = await _getHeaders(user: user);
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/dm/conversations/$conversationId/messages');
    final msgId = 'dm-${DateTime.now().millisecondsSinceEpoch}';
    final senderId = user.userId.isNotEmpty ? user.userId : user.id;
    final senderName = user.name.isNotEmpty ? user.name : user.username;
    try {
      final hasAttachments = attachments != null && attachments.isNotEmpty;
      final res = await _client
          .post(
            url,
            headers: headers,
            body: jsonEncode({
              'messageId': msgId,
              'id': msgId,
              'senderId': senderId,
              'senderName': senderName,
              'content': encrypted ? content : content.trim(),
              'encrypted': encrypted,
              if (iv.isNotEmpty) 'iv': iv,
              'isVoice': isVoice,
              if (hasAttachments) 'attachments': attachments,
              'timestamp': DateTime.now().toIso8601String(),
            }),
          )
          .timeout(Duration(seconds: hasAttachments ? 120 : 20));
      if (res.statusCode == 200 || res.statusCode == 201) {
        final raw = jsonDecode(res.body) as Map<String, dynamic>;
        final msgObj = raw['message'] is Map<String, dynamic>
            ? raw['message'] as Map<String, dynamic>
            : raw;
        return DirectMessageModel.fromJson(msgObj);
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  /// Mark all messages in a conversation as read (`PUT /api/dm/conversations/:id/read`)
  Future<bool> markConversationRead({
    required UserModel user,
    required String conversationId,
  }) async {
    final headers = await _getHeaders(user: user);
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/dm/conversations/$conversationId/read');
    try {
      final res = await _client.put(url, headers: headers).timeout(const Duration(seconds: 8));
      return res.statusCode == 200;
    } catch (_) {
      return false;
    }
  }

  /// Alias for `markConversationRead`
  Future<bool> markDirectMessagesAsRead({
    required UserModel user,
    required String conversationId,
  }) => markConversationRead(user: user, conversationId: conversationId);

  /// Fetch E2E public keys for a conversation (`GET /api/dm/conversations/:id/keys`)
  Future<Map<String, String>> getConversationKeys({
    required UserModel user,
    required String conversationId,
  }) async {
    final headers = await _getHeaders(user: user);
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/dm/conversations/$conversationId/keys');
    try {
      final res = await _client.get(url, headers: headers).timeout(const Duration(seconds: 8));
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        final keys = <String, String>{};
        if (data is Map && data['publicKeys'] is Map) {
          (data['publicKeys'] as Map).forEach((k, v) {
            if (v != null) keys[k.toString()] = v.toString();
          });
        }
        if (keys.isNotEmpty) {
          cacheKeys(conversationId, keys);
        }
        return keys;
      }
      return {};
    } catch (_) {
      return {};
    }
  }

  /// Store ECDH P-256 public key for E2E encryption (`POST /api/dm/conversations/:id/keys`)
  Future<bool> storePublicKey({
    required UserModel user,
    required String conversationId,
    required String publicKeyJwkJson,
  }) async {
    final headers = await _getHeaders(user: user);
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/dm/conversations/$conversationId/keys');
    try {
      final res = await _client
          .post(
            url,
            headers: headers,
            body: jsonEncode({'publicKey': publicKeyJwkJson}),
          )
          .timeout(const Duration(seconds: 8));
      if (res.statusCode == 200) {
        final myId = user.userId.isNotEmpty ? user.userId : user.id;
        cacheKeys(conversationId, {myId: publicKeyJwkJson});
        return true;
      }
      return false;
    } catch (_) {
      return false;
    }
  }

  /// Get user's own persistent keypair from server (`GET /api/dm/conversations/:id/my-key`)
  Future<({bool ok, String? privateKey, String? publicKey})> getUserConversationKey({
    required UserModel user,
    required String conversationId,
  }) async {
    final headers = await _getHeaders(user: user);
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/dm/conversations/$conversationId/my-key');
    try {
      final res = await _client.get(url, headers: headers).timeout(const Duration(seconds: 8));
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body) as Map<String, dynamic>;
        final priv = data['privateKey']?.toString();
        final pub = data['publicKey']?.toString();
        return (ok: true, privateKey: priv, publicKey: pub);
      }
      return (ok: false, privateKey: null, publicKey: null);
    } catch (_) {
      return (ok: false, privateKey: null, publicKey: null);
    }
  }

  /// Store user's persistent keypair on server (`POST /api/dm/conversations/:id/my-key`)
  Future<bool> storeUserConversationKey({
    required UserModel user,
    required String conversationId,
    required String privateKeyJwkJson,
    required String publicKeyJwkJson,
  }) async {
    final headers = await _getHeaders(user: user);
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/dm/conversations/$conversationId/my-key');
    try {
      final res = await _client
          .post(
            url,
            headers: headers,
            body: jsonEncode({
              'privateKey': privateKeyJwkJson,
              'publicKey': publicKeyJwkJson,
            }),
          )
          .timeout(const Duration(seconds: 8));
      if (res.statusCode == 200) {
        final myId = user.userId.isNotEmpty ? user.userId : user.id;
        cacheKeys(conversationId, {myId: publicKeyJwkJson});
        return true;
      }
      return false;
    } catch (_) {
      return false;
    }
  }

  /// Edit a direct/group message (`PUT /api/dm/messages/:messageId`)
  Future<DirectMessageModel?> editDirectMessage({
    required UserModel user,
    required String messageId,
    required String content,
    bool encrypted = false,
    String iv = '',
  }) async {
    final headers = await _getHeaders(user: user);
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/dm/messages/$messageId');
    try {
      final res = await _client
          .put(
            url,
            headers: headers,
            body: jsonEncode({
              'content': encrypted ? content : content.trim(),
              'encrypted': encrypted,
              if (iv.isNotEmpty) 'iv': iv,
            }),
          )
          .timeout(const Duration(seconds: 10));
      if (res.statusCode == 200) {
        return DirectMessageModel.fromJson(jsonDecode(res.body) as Map<String, dynamic>);
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  /// Delete a direct/group message (`DELETE /api/dm/messages/:messageId?mode=...`)
  Future<bool> deleteDirectMessage({
    required UserModel user,
    required String messageId,
    String mode = 'for_everyone',
  }) async {
    final headers = await _getHeaders(user: user);
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/dm/messages/$messageId?mode=$mode');
    try {
      final res = await _client.delete(url, headers: headers).timeout(const Duration(seconds: 8));
      return res.statusCode == 200;
    } catch (_) {
      return false;
    }
  }

  /// Reject an incoming call over authenticated HTTP REST (for headless background Decline actions).
  Future<bool> rejectCallRest({
    required UserModel user,
    required String callId,
    String reason = 'declined',
    String? baseUrlOverride,
  }) async {
    if (callId.isEmpty) return false;
    final headers = await _getHeaders(user: user);
    final effectiveBase = (baseUrlOverride != null && baseUrlOverride.trim().isNotEmpty)
        ? AppConfig.normalizeServerUrl(baseUrlOverride)
        : AppConfig.activeBaseUrl;
    final url = Uri.parse('$effectiveBase/api/notifications/calls/$callId/reject');
    try {
      final res = await _client
          .post(
            url,
            headers: headers,
            body: jsonEncode({'reason': reason}),
          )
          .timeout(const Duration(seconds: 10));
      return res.statusCode == 200;
    } catch (_) {
      return false;
    }
  }

  /// Register mobile push token (`POST /api/notifications/device-token`)
  Future<bool> registerDeviceToken({
    required UserModel user,
    required String token,
    String platform = 'android',
  }) async {
    final headers = await _getHeaders(user: user);
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/notifications/device-token');
    try {
      final res = await _client
          .post(
            url,
            headers: headers,
            body: jsonEncode({'token': token, 'platform': platform}),
          )
          .timeout(const Duration(seconds: 8));
      return res.statusCode == 200;
    } catch (_) {
      return false;
    }
  }

  /// Unregister mobile push token on logout (`DELETE /api/notifications/device-token`)
  Future<bool> unregisterDeviceToken({
    required UserModel user,
    required String token,
  }) async {
    final headers = await _getHeaders(user: user);
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/notifications/device-token');
    try {
      final res = await _client
          .delete(
            url,
            headers: headers,
            body: jsonEncode({'token': token}),
          )
          .timeout(const Duration(seconds: 8));
      return res.statusCode == 200;
    } catch (_) {
      return false;
    }
  }

  /// Forward a DM or Team message to 1 or multiple targets (`POST /api/dm/forward`)
  Future<bool> forwardMessages({
    required UserModel user,
    required String sourceType,
    required String messageId,
    List<String> targetUserIds = const [],
    List<String> targetConversationIds = const [],
    bool includeTeamChannel = false,
    String? contentOverride,
  }) async {
    final headers = await _getHeaders(user: user);
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/dm/forward');
    try {
      final res = await _client
          .post(
            url,
            headers: headers,
            body: jsonEncode({
              'sourceType': sourceType,
              'messageId': messageId,
              'targetUserIds': targetUserIds,
              'targetConversationIds': targetConversationIds,
              'includeTeamChannel': includeTeamChannel,
              if (contentOverride != null) 'contentOverride': contentOverride,
              'clientForwardId': 'fwd-${DateTime.now().millisecondsSinceEpoch}',
            }),
          )
          .timeout(const Duration(seconds: 15));
      return res.statusCode == 200 || res.statusCode == 201;
    } catch (_) {
      return false;
    }
  }

  /// Super Admin: Fetch all registered companies & owners directory (`GET /api/dm/support/directory`)
  Future<List<SupportCompanyDirectoryItem>> getSupportDirectory({
    required UserModel user,
    String query = '',
  }) async {
    final headers = await _getHeaders(user: user);
    final trimmed = query.trim();
    final qs = trimmed.isNotEmpty ? '?q=${Uri.encodeQueryComponent(trimmed)}' : '';
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/dm/support/directory$qs');
    final res = await _client.get(url, headers: headers).timeout(const Duration(seconds: 12));
    if (res.statusCode == 200) {
      final data = jsonDecode(res.body) as Map<String, dynamic>;
      final list = data['companies'] as List<dynamic>? ?? const [];
      return list
          .whereType<Map<String, dynamic>>()
          .map(SupportCompanyDirectoryItem.fromJson)
          .toList();
    }
    String msg = 'Failed to load companies (${res.statusCode})';
    try {
      final errData = jsonDecode(res.body);
      if (errData is Map && errData['message'] != null) {
        msg = errData['message'].toString();
      }
    } catch (_) {
      if (res.statusCode == 404) {
        msg = 'Support directory API not found (404). Ensure the backend server is updated and running.';
      }
    }
    throw Exception(msg);
  }

  /// Get or create a Company-Wide ReGen Support thread (`POST /api/dm/support/company-wide`)
  Future<DmConversationModel?> getOrCreateCompanySupport({
    required UserModel user,
    String? companyId,
  }) async {
    final headers = await _getHeaders(user: user);
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/dm/support/company-wide');
    final myId = user.userId.isNotEmpty ? user.userId : user.id;
    try {
      final res = await _client
          .post(
            url,
            headers: headers,
            body: jsonEncode({
              if (companyId != null && companyId.isNotEmpty) 'companyId': companyId,
            }),
          )
          .timeout(const Duration(seconds: 12));
      if (res.statusCode == 200 || res.statusCode == 201) {
        final data = jsonDecode(res.body) as Map<String, dynamic>;
        return DmConversationModel.fromJson(
          data,
          currentUserId: myId,
          currentIdentities: [user.userId, user.id, user.username],
        );
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  /// Super Admin: Broadcast REGEN-SUPPORT message to all, selected, or owner-only companies
  Future<Map<String, dynamic>?> broadcastSupportToAllCompanies({
    required UserModel user,
    required String content,
    List<Map<String, dynamic>> attachments = const [],
    List<String> companyIds = const [],
    bool ownerOnly = false,
  }) async {
    final headers = await _getHeaders(user: user);
    final url = Uri.parse('${AppConfig.activeBaseUrl}/api/dm/support/broadcast');
    try {
      final res = await _client
          .post(
            url,
            headers: headers,
            body: jsonEncode({
              'content': content,
              'attachments': attachments,
              if (companyIds.isNotEmpty) 'companyIds': companyIds,
              'ownerOnly': ownerOnly,
              'targetScope': ownerOnly ? 'owner_only' : 'company_wide',
              'clientBroadcastId': 'sa-bcast-${DateTime.now().millisecondsSinceEpoch}',
            }),
          )
          .timeout(const Duration(seconds: 45));
      if (res.statusCode == 200 || res.statusCode == 201) {
        return jsonDecode(res.body) as Map<String, dynamic>;
      }
      return null;
    } catch (_) {
      return null;
    }
  }
}
