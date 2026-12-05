import 'dart:convert';
import 'dart:typed_data';

/// Bounded LRU cache for base64-decoded avatar/thumbnail bytes so `build()`
/// and `ListView.builder` item builders never call `base64Decode` repeatedly.
class AvatarDecodeCache {
  AvatarDecodeCache._();

  static const int _maxEntries = 120;
  static final Map<String, Uint8List> _cache = <String, Uint8List>{};

  static Uint8List? decode(String? rawBase64) {
    if (rawBase64 == null || rawBase64.isEmpty) return null;
    final existing = _cache.remove(rawBase64);
    if (existing != null) {
      // Re-insert at tail for LRU ordering
      _cache[rawBase64] = existing;
      return existing;
    }
    try {
      final clean = rawBase64.contains(',')
          ? rawBase64.split(',').last.trim()
          : rawBase64.trim();
      final bytes = base64Decode(clean);
      _cache[rawBase64] = bytes;
      if (_cache.length > _maxEntries) {
        _cache.remove(_cache.keys.first);
      }
      return bytes;
    } catch (_) {
      return null;
    }
  }

  static void clear() => _cache.clear();
}
