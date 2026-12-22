import 'package:material_ui/material_ui.dart';

import 'api.dart';
import 'motion.dart';
import 'session.dart';
import 'shared.dart';
import 'theme.dart';
import 'ui.dart';

/// Runs server actions from a screen: tracks busy state and shows the outcome as a message.
mixin ServerActions<T extends StatefulWidget> on State<T> {
  bool busy = false;
  ApiError? error;
  String? done;

  Future<bool> act(Future<void> Function() fn, {String? ok}) async {
    if (busy) return false;
    setState(() {
      busy = true;
      error = null;
      done = null;
    });
    try {
      await fn();
      if (mounted) setState(() => done = ok);
      return true;
    } on ApiError catch (e) {
      if (mounted) setState(() => error = e);
      return false;
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  List<Widget> get messages => [
        if (error != null) AlertBox(error!.message, key: ObjectKey(error), kind: Kind.bad, onClose: () => setState(() => error = null)),
        if (done != null) AlertBox(done!, key: ValueKey(done), kind: Kind.good, onClose: () => setState(() => done = null)),
      ];
}

typedef RemoteBuilder = List<Widget> Function(BuildContext context, Map<String, dynamic> data, RemoteState remote);

/// Loads a server view and rebuilds when it changes, when [version] changes, or when the connection returns.
/// With a [cacheKey] the last loaded copy is shown first, and stays readable offline.
class Remote extends StatefulWidget {
  const Remote(this.path, {super.key, this.also = const [], required this.builder, this.cacheKey, this.version = 0, this.offline = 'This needs a connection.', this.quiet = false});
  final String path;

  /// Further paths loaded with it; their fields are merged into one result.
  final List<String> also;
  final RemoteBuilder builder;
  final String? cacheKey;
  final int version;
  final String offline;

  /// For optional extras: show nothing instead of an offline or error message.
  final bool quiet;
  @override
  State<Remote> createState() => RemoteState();
}

class RemoteState extends State<Remote> {
  late Session _session;
  bool _ready = false;
  Map<String, dynamic>? _data;
  String? _savedAt; // set while showing a saved copy
  ApiError? _error;
  int _request = 0;

  /// False while a saved copy is on screen: actions that need the server should be disabled.
  bool get live => _data != null && _savedAt == null;

  /// True when what is on screen was loaded today, live or saved.
  bool get fromToday => live || (_savedAt?.startsWith(todayLocal()) ?? false);

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_ready) return;
    _ready = true;
    _session = Session.of(context);
    _session.api.online.addListener(_onlineChanged);
    _start();
  }

  @override
  void didUpdateWidget(Remote oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.path != widget.path) {
      _data = null;
      _start();
    } else if (oldWidget.version != widget.version) {
      reload();
    }
  }

  @override
  void dispose() {
    _session.api.online.removeListener(_onlineChanged);
    super.dispose();
  }

  void _onlineChanged() {
    if (_session.api.online.value && !live) reload();
  }

  Future<void> _start() async {
    final load = reload();
    if (widget.cacheKey != null) {
      final saved = await _session.readView(widget.cacheKey!);
      if (mounted && _data == null && saved != null) {
        setState(() {
          _data = saved['data'];
          _savedAt = saved['at'];
        });
      }
    }
    await load;
  }

  Future<void> reload() async {
    final request = ++_request;
    try {
      final data = {for (final r in await Future.wait([widget.path, ...widget.also].map(_session.api.call))) ...r};
      if (!mounted || request != _request) return;
      setState(() {
        _data = data;
        _savedAt = null;
        _error = null;
      });
      if (widget.cacheKey != null) await _session.saveView(widget.cacheKey!, data);
    } on ApiError catch (e) {
      if (!mounted || request != _request) return;
      setState(() {
        _error = e;
        if (_data != null) _savedAt ??= DateTime.now().toIso8601String();
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final data = _data;
    final error = _error;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (data != null && _savedAt != null && error != null && !widget.quiet)
        AlertBox('${error.offline ? "You're offline." : error.message} Showing the copy last updated ${fmtDateTime(_savedAt!)}.', kind: Kind.warn),
      Swap(
        child: data != null
            ? Column(key: const ValueKey('data'), crossAxisAlignment: CrossAxisAlignment.stretch, children: widget.builder(context, data, this))
            : widget.quiet
                ? const SizedBox.shrink()
                : error != null
                ? AlertBox(error.offline ? widget.offline : error.message, key: const ValueKey('error'), kind: error.offline ? Kind.warn : Kind.bad, action: TextButton(onPressed: reload, child: const Text('Try again')))
                : const Loading(),
      ),
    ]);
  }
}

/// The strip every screen carries: this is a demo.
class DemoBanner extends StatelessWidget {
  const DemoBanner({super.key});
  @override
  Widget build(BuildContext context) => Container(
        color: const Color(0xFF3B3B3B),
        width: double.infinity,
        child: const SafeArea(
          bottom: false,
          child: Padding(
            padding: EdgeInsets.symmetric(vertical: 5, horizontal: 8),
            child: Text('DEMO · synthetic data · not a real service · not monitored', textAlign: TextAlign.center, style: TextStyle(color: Colors.white, fontSize: 12.5)),
          ),
        ),
      );
}

class Pill extends StatelessWidget {
  const Pill(this.text, {super.key, this.color = Palette.muted, this.background = Palette.card, this.live = false});
  final String text;
  final Color color;
  final Color background;
  final bool live;
  @override
  Widget build(BuildContext context) => Semantics(
        liveRegion: live,
        child: AnimatedContainer(
          duration: motion(context),
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
          decoration: BoxDecoration(color: background, borderRadius: BorderRadius.circular(99), border: Border.all(color: color.withValues(alpha: 0.4))),
          child: Text(text, style: TextStyle(fontSize: 12.5, color: color)),
        ),
      );
}

class AiPill extends StatelessWidget {
  const AiPill({super.key});
  @override
  Widget build(BuildContext context) {
    final ai = Session.of(context).ai;
    final on = ai['available'] == true;
    final text = ai['mode'] == 'off' ? 'AI: off (rules)' : 'AI: ${ai['mode'] == 'gemini' ? 'Gemini (free)' : 'local model'}${on ? '' : ' unavailable'}';
    return Tooltip(message: ai['reason'] ?? aiDisclosure(ai['mode']), child: Pill(text, color: on ? Palette.brand : Palette.muted));
  }
}
