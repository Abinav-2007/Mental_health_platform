import 'package:material_ui/material_ui.dart';

import '../core/api.dart';
import '../core/help.dart';
import '../core/motion.dart';
import '../core/shared.dart';
import '../core/theme.dart';
import '../core/ui.dart';
import 'widgets.dart';

class ChatPage extends StatefulWidget {
  const ChatPage({super.key});
  @override
  State<ChatPage> createState() => _ChatPageState();
}

class _ChatPageState extends State<ChatPage> {
  final _text = TextEditingController();
  late final Api _api = patientOf(context).api;
  List<Map<String, dynamic>>? _msgs;
  bool _busy = false, _help = false, _started = false;
  ({String text, Kind kind})? _note;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_started) return;
    _started = true;
    _api.online.addListener(_onlineChanged);
    _load();
  }

  @override
  void dispose() {
    _api.online.removeListener(_onlineChanged);
    _text.dispose();
    super.dispose();
  }

  void _onlineChanged() {
    if (_api.online.value && !_busy) _load();
  }

  Future<void> _load() async {
    try {
      final r = await _api.call('/chat');
      if (mounted) setState(() => _msgs = (r['messages'] as List).cast());
    } on ApiError catch (e) {
      if (!mounted) return;
      setState(() {
        _msgs ??= [];
        _note ??= (text: e.offline ? 'Chat needs a connection. Activities and your journal still work.' : e.message, kind: Kind.warn);
      });
    }
  }

  Future<void> _send() async {
    final t = _text.text.trim();
    if (t.isEmpty || _busy) return;
    // The fixed safety check runs on the phone first, so it works offline and without AI.
    final risk = checkRisk(t);
    setState(() {
      _busy = true;
      _note = null;
      _help = _help || risk;
      _msgs = [...?_msgs, {'role': 'user', 'text': t}];
    });
    _text.clear();
    try {
      final r = await _api.call('/chat', method: 'POST', body: {'text': t});
      if (mounted && r['notice'] != null) setState(() => _note = (text: r['notice'], kind: Kind.warn));
    } on ApiError catch (e) {
      if (!mounted) return;
      if (_text.text.isEmpty) _text.text = t;
      setState(() {
        _msgs = [..._msgs!]..removeLast();
        _note = (text: e.offline ? "You're offline, so chat can't reply right now. Activities and your journal still work." : '${e.message} Your message was not answered.', kind: Kind.bad);
      });
    }
    await _load();
    if (mounted) setState(() => _busy = false);
  }

  Future<void> _clear() async {
    final ok = await showAppDialog<bool>(context, 'Clear chat history?', (context) => [
          const Text('This deletes all chat messages from your account.'),
          Wrapped([
            OutlinedButton(style: dangerStyle, onPressed: () => Navigator.pop(context, true), child: const Text('Clear')),
            TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel')),
          ]),
        ]);
    if (ok != true) return;
    try {
      await _api.call('/chat', method: 'DELETE');
      await _load();
    } on ApiError catch (e) {
      if (mounted) setState(() => _note = (text: e.message, kind: Kind.bad));
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = patientOf(context);
    final msgs = _msgs;
    final source = s.ai['mode'] == 'off' || !s.consent('P3_chat_ai')
        ? 'Replies use fixed rules (AI is off for chat).'
        : s.ai['available'] == true ? 'Replies come from ${aiDestination(s.ai['mode'])}.' : 'AI is unavailable: ${s.ai['reason']}';
    return Scaffold(
      appBar: AppBar(title: Semantics(header: true, child: const Text('Chat')), actions: [
        if (msgs?.isNotEmpty ?? false) IconButton(onPressed: _busy ? null : _clear, icon: const Icon(Icons.delete_outline), tooltip: 'Clear history'),
        const HelpButton(),
        const SizedBox(width: 12),
      ]),
      body: SafeArea(
        child: Column(children: [
          Expanded(
            // Reversed, so the newest message stays in view above the keyboard.
            child: ListView(reverse: true, padding: const EdgeInsets.all(16), children: [
              if (_note != null) AlertBox(_note!.text, key: ObjectKey(_note), kind: _note!.kind, onClose: () => setState(() => _note = null)),
              if (_help) const HelpCard(),
              if (msgs == null) const Loading() else if (_busy) const Loading('Writing a reply…'),
              if (msgs != null)
                for (final (i, m) in msgs.indexed.toList().reversed) m['role'] == 'help' ? HelpCard(key: ValueKey(i), text: m['text']) : _Bubble(m, key: ValueKey(i)),
              if (msgs?.isEmpty ?? false) const Muted("Say hello, or tell me what's on your mind."),
              Padding(
                padding: const EdgeInsets.only(bottom: 16),
                child: Text.rich(TextSpan(text: 'AI, not a person. Not monitored. ', style: const TextStyle(fontWeight: FontWeight.w700), children: [
                  TextSpan(text: "$source It can help you reflect, explain the app or suggest an activity. It can't diagnose, advise on medication or respond in a crisis.", style: const TextStyle(fontWeight: FontWeight.w400)),
                ])),
              ),
            ]),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 8, 4),
            child: Row(children: [
              Expanded(child: ConstrainedBox(constraints: const BoxConstraints(maxHeight: 160), child: Field('Message', _text, maxLength: 2000, lines: 1, keyboard: TextInputType.text, onSubmit: _send, onChanged: (_) => setState(() {})))),
              IconButton(onPressed: _busy || _text.text.trim().isEmpty ? null : _send, icon: const Icon(Icons.send), tooltip: 'Send', color: Palette.brand),
            ]),
          ),
        ]),
      ),
    );
  }
}

class _Bubble extends StatelessWidget {
  const _Bubble(this.m, {super.key});
  final Map<String, dynamic> m;
  @override
  Widget build(BuildContext context) {
    final mine = m['role'] == 'user';
    return Entrance(
      child: Align(
        alignment: mine ? Alignment.centerRight : Alignment.centerLeft,
        child: Container(
          margin: const EdgeInsets.only(bottom: 10),
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
          constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * 0.8),
          decoration: BoxDecoration(
            color: mine ? Palette.brand : Palette.card,
            border: mine ? null : Border.all(color: Palette.line),
            borderRadius: BorderRadius.circular(18).copyWith(bottomRight: mine ? const Radius.circular(4) : null, bottomLeft: mine ? null : const Radius.circular(4)),
          ),
          child: MergeSemantics(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(m['text'], semanticsLabel: '${mine ? 'You said' : 'Companion said'}: ${m['text']}', style: TextStyle(color: mine ? Colors.white : Palette.ink)),
              if (!mine) Text(m['mode'] == 'rules' ? 'rules' : 'AI', style: const TextStyle(fontSize: 12, color: Palette.muted)),
            ]),
          ),
        ),
      ),
    );
  }
}
