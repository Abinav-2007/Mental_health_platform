import 'package:material_ui/material_ui.dart';

import '../core/api.dart';
import '../core/remote.dart';
import '../core/shared.dart';
import '../core/theme.dart';
import '../core/ui.dart';
import 'activities.dart';
import 'local.dart';
import 'widgets.dart';

class JournalPage extends StatefulWidget {
  const JournalPage({super.key, required this.onToday});
  final VoidCallback onToday;
  @override
  State<JournalPage> createState() => _JournalPageState();
}

class _JournalPageState extends State<JournalPage> {
  final _q = TextEditingController();

  @override
  void dispose() {
    _q.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => PageBody(children: [
        const Muted("Private by default. Entries are saved on this device first and synced when you're online."),
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 8),
          child: FilledButton.icon(onPressed: () => push(context, JournalEditor(onToday: widget.onToday)), icon: const Icon(Icons.add), label: const Text('New entry')),
        ),
        Local((store) async => (await store.all('journal'))..sort((a, b) => (b.data['written_at'] as String).compareTo(a.data['written_at'])), (context, entries) {
          if (entries.isEmpty) return const Padding(padding: EdgeInsets.all(24), child: Text('No entries yet. Write your first entry whenever you like.', textAlign: TextAlign.center));
          final q = _q.text.toLowerCase();
          final shown = entries.where((e) => '${e.data['title']} ${e.data['body']}'.toLowerCase().contains(q)).toList();
          return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Field('Search your entries', _q, onChanged: (_) => setState(() {}), keyboard: TextInputType.text),
            if (shown.isEmpty) Muted('No entries match “${_q.text}”.'),
            for (final e in shown.take(100))
              LinkTile(
                key: ValueKey(e.id),
                title: (e.data['title'] as String?)?.isNotEmpty == true ? e.data['title'] : 'Untitled',
                subtitle: '${fmtDate(e.data['written_at'])}\n${(e.data['body'] as String).replaceAll('\n', ' ')}',
                trailing: e.pending ? const StatusBadge('Not synced yet', kind: Kind.warn) : null,
                onTap: () => push(context, JournalEditor(id: e.id, onToday: widget.onToday)),
              ),
            if (shown.length > 100) const Muted('Showing the latest 100. Use search to find older entries.'),
          ]);
        }),
      ]);
}

class JournalEditor extends StatefulWidget {
  const JournalEditor({super.key, this.id, this.onToday});
  final String? id;

  /// Shows the Today tab, where the daily exercise is. Not needed when opened from Today itself.
  final VoidCallback? onToday;
  @override
  State<JournalEditor> createState() => _JournalEditorState();
}

class _JournalEditorState extends State<JournalEditor> with ServerActions {
  late final _id = widget.id ?? newId();
  final _title = TextEditingController(), _body = TextEditingController();
  LocalRecord? _rec;
  bool _dirty = false, _risk = false, _ready = false;
  String? _bodyError;
  VoidCallback? _stop;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_stop != null) return;
    final sync = patientOf(context).sync!..addListener(_load);
    _stop = () => sync.removeListener(_load);
    _load();
  }

  @override
  void dispose() {
    _stop?.call();
    _title.dispose();
    _body.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    final r = await patientOf(context).store?.get(_id);
    if (!mounted) return;
    setState(() {
      _ready = true;
      _rec = r;
      if (r != null && !_dirty && _body.text != r.data['body']) _body.text = r.data['body'];
      if (r != null && !_dirty && _title.text != r.data['title']) _title.text = r.data['title'] ?? '';
    });
  }

  Future<void> _save() async {
    final body = _body.text.trim(), title = _title.text.trim();
    setState(() => _bodyError = body.isEmpty ? 'Write something first.' : null);
    if (body.isEmpty) return;
    FocusScope.of(context).unfocus();
    final sync = patientOf(context).sync!;
    _dirty = false;
    await sync.write('journal', _id, {'title': title, 'body': body, 'written_at': _rec?.data['written_at'] ?? DateTime.now().toUtc().toIso8601String()});
    if (!mounted) return;
    setState(() {
      _risk = checkRisk('$title $body');
      done = savedText(sync);
    });
  }

  Future<void> _askDelete() async {
    final s = patientOf(context);
    var packs = const [];
    if (s.sync!.online && (_rec?.rev ?? 0) > 0) {
      try {
        packs = (await s.api.call('/records/$_id/shares'))['packs'];
      } on ApiError {
        // Deleting still works; the server reports affected packs after the sync.
      }
    }
    if (!mounted) return;
    final revoke = await showAppDialog<bool>(context, 'Delete this entry?', (context) => [
          const Text('Deleting removes the entry and everything built from it: its reflection and any About me items that came only from it.'),
          if (packs.isNotEmpty)
            AlertBox(
              'This entry is in ${packs.length} active share pack(s) with ${packs.map((p) => p['pro_name']).join(', ')}.'
              '${packs.any((p) => p['viewed'] == true) ? ' It has already been viewed and cannot be un-seen.' : ''} You can also revoke the pack so it is hidden from now on.',
              kind: Kind.warn,
            ),
          const Muted('Copies inside database backups remain until those backups are rotated out.', small: true),
          Wrapped([
            if (packs.isNotEmpty) OutlinedButton(style: dangerStyle, onPressed: () => Navigator.pop(context, true), child: const Text('Delete and revoke pack')),
            OutlinedButton(style: dangerStyle, onPressed: () => Navigator.pop(context, false), child: Text(packs.isEmpty ? 'Delete' : 'Delete only')),
            TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel')),
          ]),
        ]);
    if (revoke == null || !mounted) return;
    final ok = await act(() async {
      if (revoke) {
        for (final p in packs) {
          await s.api.call('/share-packs/${p['id']}/revoke', method: 'POST');
        }
      }
      await s.sync!.remove('journal', _id);
    });
    if (ok && mounted) Navigator.pop(context);
  }

  Future<void> _leave() async {
    final leave = await showAppDialog<bool>(context, 'Leave without saving?', (context) => [
          const Text('Your latest changes to this entry have not been saved.'),
          Wrapped([
            FilledButton(onPressed: () => Navigator.pop(context, false), child: const Text('Keep writing')),
            OutlinedButton(style: dangerStyle, onPressed: () => Navigator.pop(context, true), child: const Text('Discard changes')),
          ]),
        ]);
    if (leave == true && mounted) {
      setState(() => _dirty = false);
      Navigator.pop(context);
    }
  }

  @override
  Widget build(BuildContext context) => PopScope(
        canPop: !_dirty,
        onPopInvokedWithResult: (didPop, _) => didPop ? null : _leave(),
        child: AppPage(title: _rec == null ? 'New journal entry' : 'Journal entry', children: [
          if (_risk) const HelpCard(),
          ...messages,
          SectionCard(children: [
            Field('Title (optional)', _title, maxLength: 200, onChanged: (_) => setState(() => _dirty = true)),
            Field("What's on your mind?", _body, lines: 8, maxLength: 20000, error: _bodyError, onChanged: (_) => setState(() => _dirty = true)),
            Wrapped([
              FilledButton(onPressed: _ready && !busy ? _save : null, child: const Text('Save')),
              if (_rec != null) OutlinedButton(style: dangerStyle, onPressed: busy ? null : _askDelete, child: const Text('Delete')),
              if (_rec?.pending ?? false) const StatusBadge('Not synced yet', kind: Kind.warn),
            ]),
          ]),
          if (_rec != null) SectionCard(title: 'Reflect on this', children: [ReflectPanel(entryId: _id, onToday: widget.onToday, synced: !_rec!.pending && _rec!.rev > 0)]),
        ]),
      );
}

class ReflectPanel extends StatefulWidget {
  const ReflectPanel({super.key, required this.entryId, required this.synced, this.onToday});
  final String entryId;
  final VoidCallback? onToday;
  final bool synced;
  @override
  State<ReflectPanel> createState() => _ReflectPanelState();
}

class _ReflectPanelState extends State<ReflectPanel> with ServerActions {
  final _correction = TextEditingController();
  int _version = 0;
  bool _correcting = false;
  String? _help, _notice;

  @override
  void dispose() {
    _correction.dispose();
    super.dispose();
  }

  Future<void> _reflect() => act(() async {
        final r = await patientOf(context).api.call('/journal/${widget.entryId}/reflect', method: 'POST');
        _help = r['risk'] == true ? r['help'] : null;
        _notice = r['notice'];
        _version++;
      });

  Future<void> _mark(String id, String status, [String? corrected]) => act(() async {
        await patientOf(context).api.call('/reflections/$id', method: 'PATCH', body: {'emotion_status': status, 'corrected_emotion': ?corrected});
        _correcting = false;
        _version++;
      });

  @override
  Widget build(BuildContext context) {
    if (!widget.synced) return const Muted('Available once this entry has synced. Your entry is safe on this device.');
    final s = patientOf(context);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Muted(
        s.ai['mode'] != 'off' && s.consent('P1_journal_ai')
            ? 'When you press the button, this one entry is sent to ${aiDestination(s.ai['mode'])}.'
            : 'Reflection uses fixed rules on our server; nothing is sent to an AI service. Turn on "Journal reflection with AI" in Consent to use AI.',
        small: true,
      ),
      if (_help != null) HelpCard(text: _help),
      ...messages,
      if (_notice != null) AlertBox(_notice!, kind: Kind.warn),
      Remote('/reflections', version: _version, offline: 'Reflection needs a connection. Your entry is safe on this device.', builder: (context, d, _) {
        final r = (d['reflections'] as List).where((x) => x['record_id'] == widget.entryId).firstOrNull;
        return [
          if (r != null) ..._reflection(context, r),
          const SizedBox(height: 8),
          Align(alignment: Alignment.centerLeft, child: OutlinedButton(onPressed: busy ? null : _reflect, child: Text(busy ? 'Reflecting…' : r == null ? 'Reflect on this' : 'Reflect again'))),
        ];
      }),
    ]);
  }

  List<Widget> _reflection(BuildContext context, Map<String, dynamic> r) {
    final status = r['emotion_status'] as String;
    return [
      const H2('Gathering your thoughts'),
      Text(r['summary']),
      const SizedBox(height: 12),
      const H2('Possible underlying emotion'),
      if (r['possible_emotion'] == null && r['corrected_emotion'] == null)
        const Muted('No clear emotion stood out.')
      else
        Wrapped([
          Text(status == 'corrected' ? 'You said: ${r['corrected_emotion']}' : 'Possibly ${r['possible_emotion']}', style: const TextStyle(fontWeight: FontWeight.w700)),
          StatusBadge(status, kind: status == 'possible' ? Kind.neutral : status == 'dismissed' ? Kind.warn : Kind.good),
        ]),
      if (status == 'possible' && r['possible_emotion'] != null && !_correcting)
        Wrapped([
          OutlinedButton(onPressed: busy ? null : () => _mark(r['id'], 'confirmed'), child: const Text("That's right")),
          OutlinedButton(onPressed: () => setState(() => _correcting = true), child: const Text('Correct it')),
          TextButton(onPressed: busy ? null : () => _mark(r['id'], 'dismissed'), child: const Text('Dismiss')),
        ]),
      if (_correcting) ...[
        Field('How did you actually feel?', _correction, maxLength: 40, onChanged: (_) => setState(() {})),
        Wrapped([
          FilledButton(onPressed: busy || _correction.text.trim().isEmpty ? null : () => _mark(r['id'], 'corrected', _correction.text.trim()), child: const Text('Save correction')),
          TextButton(onPressed: () => setState(() => _correcting = false), child: const Text('Cancel')),
        ]),
      ],
      const SizedBox(height: 12),
      const H2('Possible ways to help'),
      const SizedBox(height: 8),
      for (final k in r['suggestions'] as List) LinkTile(title: activityTitle(k), subtitle: activityBlurb(k), icon: activityIcon(k), onTap: () => openActivity(context, k, onToday: widget.onToday ?? () {})),
      Text(
        'Made ${fmtDateTime(r['created_at'])} by ${r['mode'] == 'rules' ? 'fixed rules' : r['mode'] == 'local' ? 'AI (local model)' : 'AI (Gemini)'}. These are possibilities, not facts. Corrections update About me.',
        style: const TextStyle(fontSize: 13, color: Palette.muted),
      ),
    ];
  }
}
