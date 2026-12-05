import 'dart:async';
import 'package:flutter/material.dart';

/// Leaf widget that ticks once per second to display live elapsed durations
/// without triggering `setState` on the parent screen.
class LiveElapsedTimerText extends StatefulWidget {
  final String Function() textBuilder;
  final TextStyle? style;
  final bool active;

  const LiveElapsedTimerText({
    super.key,
    required this.textBuilder,
    this.style,
    this.active = true,
  });

  @override
  State<LiveElapsedTimerText> createState() => _LiveElapsedTimerTextState();
}

class _LiveElapsedTimerTextState extends State<LiveElapsedTimerText> {
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _syncTimer();
  }

  @override
  void didUpdateWidget(covariant LiveElapsedTimerText oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.active != widget.active) {
      _syncTimer();
    }
  }

  void _syncTimer() {
    _timer?.cancel();
    _timer = null;
    if (widget.active) {
      _timer = Timer.periodic(const Duration(seconds: 1), (_) {
        if (mounted) setState(() {});
      });
    }
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Text(widget.textBuilder(), style: widget.style);
  }
}
