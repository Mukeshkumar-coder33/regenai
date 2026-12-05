import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:regen_mobile/core/network/shared_http_client.dart';
import 'package:regen_mobile/core/utils/avatar_decode_cache.dart';
import 'package:regen_mobile/core/widgets/live_elapsed_timer_text.dart';

void main() {
  group('Performance Optimization Unit & Regression Tests', () {
    test('SharedHttpClient deduplicates concurrent GETs and caches 200 within TTL', () async {
      SharedHttpClient.clearCache();
      int networkCalls = 0;
      final mockClient = MockClient((req) async {
        networkCalls++;
        await Future<void>.delayed(const Duration(milliseconds: 20));
        return http.Response('{"ok":true}', 200);
      });

      final uri = Uri.parse('https://example.com/api/test-dedup');
      final results = await Future.wait([
        SharedHttpClient.deduplicatedGet(
          uri,
          headers: const {},
          ttl: const Duration(seconds: 5),
          client: mockClient,
        ),
        SharedHttpClient.deduplicatedGet(
          uri,
          headers: const {},
          ttl: const Duration(seconds: 5),
          client: mockClient,
        ),
      ]);

      expect(networkCalls, 1);
      expect(results[0].statusCode, 200);
      expect(results[1].statusCode, 200);

      // Subsequent call within TTL reuses cached response
      final cachedRes = await SharedHttpClient.deduplicatedGet(
        uri,
        headers: const {},
        ttl: const Duration(seconds: 5),
        client: mockClient,
      );
      expect(networkCalls, 1);
      expect(cachedRes.body, '{"ok":true}');
      SharedHttpClient.clearCache();
    });

    test('AvatarDecodeCache caches decoded bytes and handles invalid base64 safely', () {
      AvatarDecodeCache.clear();
      final sample = base64Encode([1, 2, 3, 4, 5]);
      final first = AvatarDecodeCache.decode('data:image/png;base64,$sample');
      final second = AvatarDecodeCache.decode('data:image/png;base64,$sample');

      expect(first, isNotNull);
      expect(identical(first, second), isTrue);
      expect(AvatarDecodeCache.decode(''), isNull);
      expect(AvatarDecodeCache.decode('not-valid-base64!!!'), isNull);
    });

    testWidgets('LiveElapsedTimerText renders and disposes cleanly', (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: LiveElapsedTimerText(
              active: true,
              textBuilder: () => '00:05',
            ),
          ),
        ),
      );
      expect(find.text('00:05'), findsOneWidget);
      await tester.pump(const Duration(seconds: 1));
      await tester.pumpWidget(const SizedBox.shrink());
    });
  });
}
