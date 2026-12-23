import 'dart:async';
import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import '../../app/app_config.dart';

/// Tracks device network connectivity AND actual ReGen backend availability.
///
/// Safe in headless VM tests (defaults to online if platform channels are absent).
class ConnectivityService {
  ConnectivityService._();
  static final ConnectivityService instance = ConnectivityService._();

  final ValueNotifier<bool> isOnline = ValueNotifier<bool>(true);
  final StreamController<bool> _controller = StreamController<bool>.broadcast();
  final List<VoidCallback> _reconnectCallbacks = [];

  StreamSubscription<List<ConnectivityResult>>? _sub;
  DateTime? lastOnlineAt;
  bool _initialized = false;
  bool _checking = false;

  bool get online => isOnline.value;
  Stream<bool> get onStatusChange => _controller.stream;

  void addReconnectListener(VoidCallback cb) {
    if (!_reconnectCallbacks.contains(cb)) _reconnectCallbacks.add(cb);
  }

  void removeReconnectListener(VoidCallback cb) {
    _reconnectCallbacks.remove(cb);
  }

  Future<void> initialize() async {
    if (_initialized) return;
    _initialized = true;
    try {
      final results = await Connectivity().checkConnectivity();
      await _handleResults(results);
      _sub = Connectivity().onConnectivityChanged.listen(_handleResults);
    } catch (_) {
      // MissingPluginException in VM/widget tests — keep default online=true
    }
  }

  Future<void> _handleResults(List<ConnectivityResult> results) async {
    final hasInterface = results.any((r) => r != ConnectivityResult.none);
    if (!hasInterface) {
      _setOnline(false);
      return;
    }
    await checkBackendReachability();
  }

  /// Verifies actual ReGen backend reachability via `/api/health`.
  Future<bool> checkBackendReachability({http.Client? client}) async {
    if (_checking) return isOnline.value;
    _checking = true;
    try {
      final c = client ?? http.Client();
      final shouldClose = client == null;
      try {
        final uri = Uri.parse('${AppConfig.activeBaseUrl}/api/health');
        final res = await c.get(uri).timeout(const Duration(seconds: 4));
        final reachable = res.statusCode >= 200 && res.statusCode < 500;
        _setOnline(reachable);
        return reachable;
      } finally {
        if (shouldClose) c.close();
      }
    } catch (_) {
      _setOnline(false);
      return false;
    } finally {
      _checking = false;
    }
  }

  void _setOnline(bool next) {
    final prev = isOnline.value;
    if (next) {
      lastOnlineAt = DateTime.now();
    }
    if (prev != next) {
      isOnline.value = next;
      _controller.add(next);
      if (!prev && next) {
        for (final cb in List<VoidCallback>.from(_reconnectCallbacks)) {
          try {
            cb();
          } catch (_) {}
        }
      }
    }
  }

  /// Called by network callers when a request fails with SocketException/Timeout
  /// or succeeds cleanly, keeping the indicator accurate even between OS events.
  void reportNetworkResult(bool succeeded) {
    if (succeeded) {
      _setOnline(true);
    } else if (isOnline.value) {
      unawaited(checkBackendReachability());
    }
  }

  @visibleForTesting
  void setTestOnlineState(bool value) {
    _setOnline(value);
  }

  void dispose() {
    _sub?.cancel();
    _sub = null;
    _initialized = false;
  }
}

/// Helper for guarding server-dependent write/mutation actions while offline.
class OfflineGuard {
  static bool ensureOnline(BuildContext? context, {String? actionLabel}) {
    if (ConnectivityService.instance.online) return true;
    if (context != null && context.mounted) {
      final msg = actionLabel != null && actionLabel.isNotEmpty
          ? 'You are offline. Reconnect to $actionLabel.'
          : 'You are offline. Reconnect to perform this action.';
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          SnackBar(
            content: Text(msg),
            behavior: SnackBarBehavior.floating,
          ),
        );
    }
    return false;
  }
}

/// Consistent read-only offline banner shown across authenticated mobile screens.
class OfflineStatusBanner extends StatelessWidget {
  const OfflineStatusBanner({super.key});

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<bool>(
      valueListenable: ConnectivityService.instance.isOnline,
      builder: (context, online, _) {
        if (online) return const SizedBox.shrink();
        return Material(
          color: const Color(0xFF1E293B),
          child: SafeArea(
            bottom: false,
            top: true,
            child: Container(
              width: double.infinity,
              decoration: const BoxDecoration(
                border: Border(
                  bottom: BorderSide(color: Color(0xFFF59E0B), width: 1.5),
                ),
              ),
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
              child: Row(
                children: [
                  Container(
                    padding: const EdgeInsets.all(4),
                    decoration: BoxDecoration(
                      color: const Color(0xFFF59E0B).withValues(alpha: 0.18),
                      borderRadius: BorderRadius.circular(6),
                    ),
                    child: const Icon(
                      Icons.cloud_off_rounded,
                      color: Color(0xFFFBBF24),
                      size: 14,
                    ),
                  ),
                  const SizedBox(width: 9),
                  const Expanded(
                    child: Text(
                      'Offline mode • Cached data only',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        color: Color(0xFFF8FAFC),
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                        letterSpacing: 0.1,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  InkWell(
                    onTap: () =>
                        ConnectivityService.instance.checkBackendReachability(),
                    borderRadius: BorderRadius.circular(999),
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 4,
                      ),
                      decoration: BoxDecoration(
                        color: const Color(0xFFF59E0B).withValues(alpha: 0.2),
                        borderRadius: BorderRadius.circular(999),
                        border: Border.all(
                          color: const Color(0xFFFBBF24).withValues(alpha: 0.5),
                        ),
                      ),
                      child: const Text(
                        'Retry',
                        style: TextStyle(
                          color: Color(0xFFFDE68A),
                          fontSize: 11.5,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }
}
