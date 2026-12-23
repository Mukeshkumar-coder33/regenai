import 'dart:convert';
import 'package:path/path.dart' as p;
import 'package:sqflite/sqflite.dart';

/// Structured SQLite local cache for ReGen mobile app.
///
/// MongoDB remains the sole authoritative permanent database. This local cache
/// only stores disposable, user/company-scoped snapshots for faster UI startup
/// and offline read-only viewing, and is cleared on logout or account switch.
///
/// Falls back to an in-memory map if SQLite native plugins are unavailable
/// (e.g. headless unit/widget tests).
class LocalCacheDb {
  LocalCacheDb._();
  static final LocalCacheDb instance = LocalCacheDb._();

  static const String _dbName = 'regen_cache_v1.db';
  static const int _dbVersion = 1;

  Database? _db;
  Future<Database?>? _openFuture;
  bool _useMemoryFallback = false;

  // In-memory fallback stores for headless VM test environments
  final Map<String, Map<String, _MemKvRow>> _memKv = {};
  final Map<String, Map<String, Map<String, dynamic>>> _memConvos = {};
  final Map<String, Map<String, Map<String, dynamic>>> _memDmMsgs = {};
  final Map<String, Map<String, Map<String, dynamic>>> _memTeamMsgs = {};

  Future<Database?> _getDb() async {
    if (_useMemoryFallback) return null;
    if (_db != null && _db!.isOpen) return _db;
    _openFuture ??= _openInternal();
    try {
      _db = await _openFuture;
      return _db;
    } catch (_) {
      _useMemoryFallback = true;
      _openFuture = null;
      return null;
    }
  }

  Future<Database?> _openInternal() async {
    final dbPath = await getDatabasesPath();
    final fullPath = p.join(dbPath, _dbName);
    return openDatabase(
      fullPath,
      version: _dbVersion,
      onCreate: (db, version) async {
        await db.execute('''
          CREATE TABLE IF NOT EXISTS kv_cache (
            scope_key TEXT NOT NULL,
            cache_key TEXT NOT NULL,
            payload_json TEXT NOT NULL,
            updated_at INTEGER NOT NULL,
            expires_at INTEGER,
            PRIMARY KEY (scope_key, cache_key)
          )
        ''');
        await db.execute('''
          CREATE TABLE IF NOT EXISTS dm_conversations (
            scope_key TEXT NOT NULL,
            conversation_id TEXT NOT NULL,
            payload_json TEXT NOT NULL,
            updated_at INTEGER NOT NULL,
            PRIMARY KEY (scope_key, conversation_id)
          )
        ''');
        await db.execute('''
          CREATE TABLE IF NOT EXISTS dm_messages (
            scope_key TEXT NOT NULL,
            conversation_id TEXT NOT NULL,
            message_id TEXT NOT NULL,
            created_at_ms INTEGER NOT NULL,
            payload_json TEXT NOT NULL,
            PRIMARY KEY (scope_key, conversation_id, message_id)
          )
        ''');
        await db.execute('''
          CREATE INDEX IF NOT EXISTS idx_dm_messages_order
          ON dm_messages (scope_key, conversation_id, created_at_ms DESC)
        ''');
        await db.execute('''
          CREATE TABLE IF NOT EXISTS team_messages (
            scope_key TEXT NOT NULL,
            message_id TEXT NOT NULL,
            created_at_ms INTEGER NOT NULL,
            payload_json TEXT NOT NULL,
            PRIMARY KEY (scope_key, message_id)
          )
        ''');
        await db.execute('''
          CREATE INDEX IF NOT EXISTS idx_team_messages_order
          ON team_messages (scope_key, created_at_ms DESC)
        ''');
      },
    );
  }

  // ---------------------------------------------------------------------------
  // Generic JSON KV Cache (Dashboards, Lists, Profiles, Settings)
  // ---------------------------------------------------------------------------

  Future<void> putJson(
    String scopeKey,
    String cacheKey,
    dynamic data, {
    Duration ttl = const Duration(hours: 24),
  }) async {
    if (scopeKey.isEmpty || cacheKey.isEmpty) return;
    final now = DateTime.now().millisecondsSinceEpoch;
    final expiresAt = now + ttl.inMilliseconds;
    final encoded = jsonEncode(data);

    final db = await _getDb();
    if (db == null) {
      _memKv.putIfAbsent(scopeKey, () => {})[cacheKey] =
          _MemKvRow(encoded, now, expiresAt);
      return;
    }

    await db.insert(
      'kv_cache',
      {
        'scope_key': scopeKey,
        'cache_key': cacheKey,
        'payload_json': encoded,
        'updated_at': now,
        'expires_at': expiresAt,
      },
      conflictAlgorithm: ConflictAlgorithm.replace,
    );
  }

  Future<CachedSnapshot?> getJson(
    String scopeKey,
    String cacheKey, {
    bool allowExpired = true,
  }) async {
    if (scopeKey.isEmpty || cacheKey.isEmpty) return null;
    final now = DateTime.now().millisecondsSinceEpoch;

    final db = await _getDb();
    if (db == null) {
      final row = _memKv[scopeKey]?[cacheKey];
      if (row == null) return null;
      final isExpired = row.expiresAt != null && now > row.expiresAt!;
      if (!allowExpired && isExpired) return null;
      return CachedSnapshot(
        data: jsonDecode(row.payloadJson),
        updatedAtMs: row.updatedAt,
        isExpired: isExpired,
      );
    }

    final rows = await db.query(
      'kv_cache',
      where: 'scope_key = ? AND cache_key = ?',
      whereArgs: [scopeKey, cacheKey],
      limit: 1,
    );
    if (rows.isEmpty) return null;
    final r = rows.first;
    final updatedAt = (r['updated_at'] as int?) ?? 0;
    final expiresAt = r['expires_at'] as int?;
    final isExpired = expiresAt != null && now > expiresAt;
    if (!allowExpired && isExpired) return null;
    try {
      return CachedSnapshot(
        data: jsonDecode(r['payload_json'] as String),
        updatedAtMs: updatedAt,
        isExpired: isExpired,
      );
    } catch (_) {
      return null;
    }
  }

  // ---------------------------------------------------------------------------
  // Messenger Conversations Cache
  // ---------------------------------------------------------------------------

  Future<void> replaceConversations(
    String scopeKey,
    List<Map<String, dynamic>> conversations,
  ) async {
    if (scopeKey.isEmpty) return;
    final now = DateTime.now().millisecondsSinceEpoch;
    final db = await _getDb();
    if (db == null) {
      final bucket = <String, Map<String, dynamic>>{};
      for (final c in conversations) {
        final id = (c['_id'] ?? c['id'] ?? '').toString();
        if (id.isNotEmpty) bucket[id] = Map<String, dynamic>.from(c);
      }
      _memConvos[scopeKey] = bucket;
      return;
    }

    await db.transaction((txn) async {
      await txn.delete(
        'dm_conversations',
        where: 'scope_key = ?',
        whereArgs: [scopeKey],
      );
      final batch = txn.batch();
      for (final c in conversations) {
        final id = (c['_id'] ?? c['id'] ?? '').toString();
        if (id.isEmpty) continue;
        batch.insert(
          'dm_conversations',
          {
            'scope_key': scopeKey,
            'conversation_id': id,
            'payload_json': jsonEncode(c),
            'updated_at': now,
          },
          conflictAlgorithm: ConflictAlgorithm.replace,
        );
      }
      await batch.commit(noResult: true);
    });
  }

  Future<List<Map<String, dynamic>>> getConversations(String scopeKey) async {
    if (scopeKey.isEmpty) return const [];
    final db = await _getDb();
    if (db == null) {
      final bucket = _memConvos[scopeKey];
      if (bucket == null) return const [];
      return bucket.values.map((e) => Map<String, dynamic>.from(e)).toList();
    }

    final rows = await db.query(
      'dm_conversations',
      where: 'scope_key = ?',
      whereArgs: [scopeKey],
    );
    final result = <Map<String, dynamic>>[];
    for (final r in rows) {
      try {
        final map = jsonDecode(r['payload_json'] as String);
        if (map is Map<String, dynamic>) result.add(map);
      } catch (_) {}
    }
    return result;
  }

  // ---------------------------------------------------------------------------
  // Messenger Direct Messages Cache (Deduplicated + Chronological)
  // ---------------------------------------------------------------------------

  static int _extractCreatedAtMs(Map<String, dynamic> msg) {
    final raw = msg['createdAt'] ?? msg['timestamp'];
    if (raw is int) return raw;
    if (raw is String && raw.isNotEmpty) {
      final parsed = DateTime.tryParse(raw);
      if (parsed != null) return parsed.millisecondsSinceEpoch;
    }
    return DateTime.now().millisecondsSinceEpoch;
  }

  static String _extractMessageId(Map<String, dynamic> msg) {
    return (msg['_id'] ?? msg['id'] ?? msg['messageId'] ?? msg['clientMessageId'] ?? '')
        .toString();
  }

  Future<void> upsertDmMessages(
    String scopeKey,
    String conversationId,
    List<Map<String, dynamic>> messages,
  ) async {
    if (scopeKey.isEmpty || conversationId.isEmpty || messages.isEmpty) return;
    final db = await _getDb();
    if (db == null) {
      final key = '$scopeKey::$conversationId';
      final bucket = _memDmMsgs.putIfAbsent(key, () => {});
      for (final m in messages) {
        final id = _extractMessageId(m);
        if (id.isNotEmpty) bucket[id] = Map<String, dynamic>.from(m);
      }
      return;
    }

    await db.transaction((txn) async {
      final batch = txn.batch();
      for (final m in messages) {
        final id = _extractMessageId(m);
        if (id.isEmpty) continue;
        batch.insert(
          'dm_messages',
          {
            'scope_key': scopeKey,
            'conversation_id': conversationId,
            'message_id': id,
            'created_at_ms': _extractCreatedAtMs(m),
            'payload_json': jsonEncode(m),
          },
          conflictAlgorithm: ConflictAlgorithm.replace,
        );
      }
      await batch.commit(noResult: true);
    });
  }

  Future<List<Map<String, dynamic>>> getDmMessages(
    String scopeKey,
    String conversationId, {
    int limit = 50,
    int? beforeMs,
  }) async {
    if (scopeKey.isEmpty || conversationId.isEmpty) return const [];
    final db = await _getDb();
    if (db == null) {
      final bucket = _memDmMsgs['$scopeKey::$conversationId'];
      if (bucket == null) return const [];
      var list = bucket.values
          .where((m) => beforeMs == null || _extractCreatedAtMs(m) < beforeMs)
          .toList()
        ..sort((a, b) => _extractCreatedAtMs(a).compareTo(_extractCreatedAtMs(b)));
      if (list.length > limit) {
        list = list.sublist(list.length - limit);
      }
      return list.map((e) => Map<String, dynamic>.from(e)).toList();
    }

    final where = beforeMs != null
        ? 'scope_key = ? AND conversation_id = ? AND created_at_ms < ?'
        : 'scope_key = ? AND conversation_id = ?';
    final args = beforeMs != null
        ? [scopeKey, conversationId, beforeMs]
        : [scopeKey, conversationId];

    final rows = await db.query(
      'dm_messages',
      where: where,
      whereArgs: args,
      orderBy: 'created_at_ms DESC',
      limit: limit,
    );
    final result = <Map<String, dynamic>>[];
    for (final r in rows.reversed) {
      try {
        final map = jsonDecode(r['payload_json'] as String);
        if (map is Map<String, dynamic>) result.add(map);
      } catch (_) {}
    }
    return result;
  }

  // ---------------------------------------------------------------------------
  // Team Channel Messages Cache
  // ---------------------------------------------------------------------------

  Future<void> upsertTeamMessages(
    String scopeKey,
    List<Map<String, dynamic>> messages,
  ) async {
    if (scopeKey.isEmpty || messages.isEmpty) return;
    final db = await _getDb();
    if (db == null) {
      final bucket = _memTeamMsgs.putIfAbsent(scopeKey, () => {});
      for (final m in messages) {
        final id = _extractMessageId(m);
        if (id.isNotEmpty) bucket[id] = Map<String, dynamic>.from(m);
      }
      return;
    }

    await db.transaction((txn) async {
      final batch = txn.batch();
      for (final m in messages) {
        final id = _extractMessageId(m);
        if (id.isEmpty) continue;
        batch.insert(
          'team_messages',
          {
            'scope_key': scopeKey,
            'message_id': id,
            'created_at_ms': _extractCreatedAtMs(m),
            'payload_json': jsonEncode(m),
          },
          conflictAlgorithm: ConflictAlgorithm.replace,
        );
      }
      await batch.commit(noResult: true);
    });
  }

  Future<List<Map<String, dynamic>>> getTeamMessages(
    String scopeKey, {
    int limit = 50,
    int? beforeMs,
  }) async {
    if (scopeKey.isEmpty) return const [];
    final db = await _getDb();
    if (db == null) {
      final bucket = _memTeamMsgs[scopeKey];
      if (bucket == null) return const [];
      var list = bucket.values
          .where((m) => beforeMs == null || _extractCreatedAtMs(m) < beforeMs)
          .toList()
        ..sort((a, b) => _extractCreatedAtMs(a).compareTo(_extractCreatedAtMs(b)));
      if (list.length > limit) {
        list = list.sublist(list.length - limit);
      }
      return list.map((e) => Map<String, dynamic>.from(e)).toList();
    }

    final where = beforeMs != null
        ? 'scope_key = ? AND created_at_ms < ?'
        : 'scope_key = ?';
    final args = beforeMs != null ? [scopeKey, beforeMs] : [scopeKey];

    final rows = await db.query(
      'team_messages',
      where: where,
      whereArgs: args,
      orderBy: 'created_at_ms DESC',
      limit: limit,
    );
    final result = <Map<String, dynamic>>[];
    for (final r in rows.reversed) {
      try {
        final map = jsonDecode(r['payload_json'] as String);
        if (map is Map<String, dynamic>) result.add(map);
      } catch (_) {}
    }
    return result;
  }

  // ---------------------------------------------------------------------------
  // Isolation & Cleanup (Logout / Account Switching)
  // ---------------------------------------------------------------------------

  Future<void> clearScope(String scopeKey) async {
    if (scopeKey.isEmpty) return;
    _memKv.remove(scopeKey);
    _memConvos.remove(scopeKey);
    _memDmMsgs.removeWhere((k, _) => k.startsWith('$scopeKey::'));
    _memTeamMsgs.remove(scopeKey);

    final db = await _getDb();
    if (db == null) return;
    await db.transaction((txn) async {
      await txn.delete('kv_cache', where: 'scope_key = ?', whereArgs: [scopeKey]);
      await txn.delete('dm_conversations', where: 'scope_key = ?', whereArgs: [scopeKey]);
      await txn.delete('dm_messages', where: 'scope_key = ?', whereArgs: [scopeKey]);
      await txn.delete('team_messages', where: 'scope_key = ?', whereArgs: [scopeKey]);
    });
  }

  Future<void> clearAll() async {
    _memKv.clear();
    _memConvos.clear();
    _memDmMsgs.clear();
    _memTeamMsgs.clear();

    final db = await _getDb();
    if (db == null) return;
    await db.transaction((txn) async {
      await txn.delete('kv_cache');
      await txn.delete('dm_conversations');
      await txn.delete('dm_messages');
      await txn.delete('team_messages');
    });
  }
}

class CachedSnapshot {
  final dynamic data;
  final int updatedAtMs;
  final bool isExpired;

  const CachedSnapshot({
    required this.data,
    required this.updatedAtMs,
    required this.isExpired,
  });
}

class _MemKvRow {
  final String payloadJson;
  final int updatedAt;
  final int? expiresAt;
  const _MemKvRow(this.payloadJson, this.updatedAt, this.expiresAt);
}
