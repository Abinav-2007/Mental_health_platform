import 'package:material_ui/material_ui.dart';

import '../core/remote.dart';
import '../core/shared.dart';
import '../core/ui.dart';
import 'journal.dart';
import 'widgets.dart';

class ConsentPage extends StatefulWidget {
  const ConsentPage({super.key});
  @override
  State<ConsentPage> createState() => _ConsentPageState();
}

class _ConsentPageState extends State<ConsentPage> with ServerActions {
  int _version = 0;

  Future<void> _set(String purpose, bool on, {bool disclosed = false}) => act(() async {
        final s = patientOf(context);
        if (disclosed) await s.api.call('/consents', method: 'POST', body: {'purpose': 'AI_DISCLOSURE', 'granted': true});
        await s.api.call('/consents', method: 'POST', body: {'purpose': purpose, 'granted': on});
        await s.refresh();
        _version++;
      }, ok: '${purposeTitle(purpose)} ${on ? 'turned on' : 'turned off'}. This applies immediately, including to anything already in progress.');

  Future<void> _toggle(String purpose, bool on, Map current) async {
    if (!on || purpose == 'P4_sharing' || current['AI_DISCLOSURE'] == true) return _set(purpose, on);
    final ai = patientOf(context).ai;
    final ok = await showAppDialog<bool>(context, 'Before you use AI', (context) => [
          Text(aiDisclosure(ai['mode'])),
          const SizedBox(height: 10),
          Text('The app labels AI output as AI. It is not a person, not a therapist, and nobody monitors it.${ai['mode'] == 'off' ? ' AI is currently switched off for this demo, so features will keep using fixed rules until it is configured.' : ''}'),
          Wrapped([
            FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('I understand, turn it on')),
            TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel')),
          ]),
        ]);
    if (ok == true) await _set(purpose, true, disclosed: true);
  }

  @override
  Widget build(BuildContext context) => AppPage(title: 'Consent centre', children: [
        const Muted('Private by default: nothing is sent to AI or shared unless you turn it on here. Changes apply at once, on every device, and are checked again right before anything runs.'),
        ...messages,
        Remote('/consents', version: _version, offline: 'The consent centre needs a connection so changes apply everywhere at once.', builder: (context, d, remote) {
          final ai = d['ai'], available = ai['available'] == true ? '' : ' (unavailable)';
          final enabled = remote.live && !busy;
          return [
            SectionCard(title: 'Purposes', children: [
              for (final p in consentPurposes)
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text(purposeTitle(p), style: const TextStyle(fontWeight: FontWeight.w500)),
                  subtitle: Text(purposeDetail(p)),
                  value: d['current'][p] == true,
                  onChanged: enabled ? (on) => _toggle(p, on, d['current']) : null,
                ),
            ]),
            SectionCard(title: 'AI service', children: [
              Text('Current AI mode: ${switch (ai['mode']) { 'off' => 'off (fixed rules)', 'gemini' => 'Gemini free tier$available', _ => 'local model$available' }}. ${ai['reason'] ?? ''}'),
              Muted(aiDisclosure(ai['mode']), small: true),
              Align(
                alignment: Alignment.centerLeft,
                child: OutlinedButton(
                  onPressed: enabled
                      ? () => act(() async {
                            final s = patientOf(context);
                            await s.api.call('/consents/ai-off', method: 'POST');
                            await s.refresh();
                            _version++;
                          }, ok: 'All AI purposes are off. Every feature keeps working with fixed rules.')
                      : null,
                  child: const Text('Turn all AI off'),
                ),
              ),
            ]),
            const SectionCard(title: 'Never', children: [Text('Your data is never used to train models, never sold, and inferred sensitive interests are never used to pick events.')]),
            SectionCard(title: 'History (append-only)', children: [
              Muted('Ledger version ${d['version']}. Each record you create remembers the version it was made under.', small: true),
              for (final l in d['ledger']) Padding(padding: const EdgeInsets.only(top: 4), child: Text('${fmtDateTime(l['created_at'])}: ${purposeTitle(l['purpose'])} ${l['granted'] == true ? 'on' : 'off'}')),
            ]),
          ];
        }),
      ]);
}

class AboutMePage extends StatefulWidget {
  const AboutMePage({super.key});
  @override
  State<AboutMePage> createState() => _AboutMePageState();
}

class _AboutMePageState extends State<AboutMePage> with ServerActions {
  final _label = TextEditingController(), _edit = TextEditingController();
  String? _editing, _topic;
  int _version = 0;

  @override
  void dispose() {
    _label.dispose();
    _edit.dispose();
    super.dispose();
  }

  Future<void> _change(String path, String method, String ok, [Map<String, dynamic>? body]) => act(() async {
        await patientOf(context).api.call(path, method: method, body: body);
        _editing = null;
        _version++;
      }, ok: ok);

  @override
  Widget build(BuildContext context) => AppPage(title: 'About me', children: [
        const Muted('Everything here comes from you or from reflections you asked for. Each item shows its source. Your edits always win over what the app inferred, and removed topics are never inferred again.'),
        ...messages,
        SyncBuilder((context, sync) => Remote('/profile', version: Object.hash(_version, sync.version), offline: 'About me needs a connection.', builder: (context, d, remote) => [
              SectionCard(title: 'Items', children: [
                if ((d['items'] as List).isEmpty) const Muted('Nothing yet. Use "Reflect on this" on a journal entry, or add something yourself below.'),
                for (final it in d['items']) ..._item(context, it, remote.live && !busy),
              ]),
              SectionCard(title: 'Add something about yourself', children: [
                Field('Statement', _label, maxLength: 120, hint: 'For example: "Mornings are my best time".', error: _editing == null ? error?.field('label') : null),
                Select<String?>('Related topic (optional)', value: _topic, options: {null: 'None', ...(d['topics'] as Map).cast<String, String>()}, onChanged: (t) => setState(() => _topic = t)),
                const Muted('The topic is used to pick check-in questions.', small: true),
                Align(
                  alignment: Alignment.centerLeft,
                  child: FilledButton(
                    onPressed: remote.live && !busy
                        ? () async {
                            await _change('/profile', 'POST', 'Added.', {'label': _label.text, 'topic': _topic});
                            if (error == null) _label.clear();
                          }
                        : null,
                    child: const Text('Add'),
                  ),
                ),
              ]),
            ])),
      ]);

  List<Widget> _item(BuildContext context, Map<String, dynamic> it, bool enabled) {
    final path = '/profile/${it['id']}', sources = it['sources'] as List;
    if (_editing == it['id']) {
      return [
        Field('Edit statement', _edit, maxLength: 120, autofocus: true, error: error?.field('label')),
        Wrapped([
          FilledButton(onPressed: enabled ? () => _change(path, 'PATCH', 'Updated. Your wording now takes priority.', {'label': _edit.text}) : null, child: const Text('Save')),
          TextButton(onPressed: () => setState(() => _editing = null), child: const Text('Cancel')),
        ]),
        const Divider(),
      ];
    }
    return [
      Wrapped([
        Text(it['label'], style: const TextStyle(fontWeight: FontWeight.w700)),
        StatusBadge(it['status'] == 'possible' ? 'possible' : 'confirmed', kind: it['status'] == 'confirmed' ? Kind.good : Kind.neutral),
      ]),
      Muted(it['origin'] == 'user' ? 'Added by you.' : 'From ${sources.length} journal ${sources.length == 1 ? 'entry' : 'entries'}:', small: true),
      for (final s in sources.take(5))
        Align(alignment: Alignment.centerLeft, child: TextButton(onPressed: () => push(context, JournalEditor(id: s['id'])), child: Text('${(s['title'] ?? '') == '' ? 'Untitled' : s['title']} (${fmtDate(s['written_at'])})'))),
      Wrapped([
        if (it['status'] == 'possible') OutlinedButton(onPressed: enabled ? () => _change(path, 'PATCH', 'Confirmed.', {'status': 'confirmed'}) : null, child: const Text("That's right")),
        OutlinedButton(
          onPressed: enabled
              ? () => setState(() {
                    _editing = it['id'];
                    _edit.text = it['label'];
                  })
              : null,
          child: const Text('Edit'),
        ),
        OutlinedButton(style: dangerStyle, onPressed: enabled ? () => _change(path, 'DELETE', 'Removed. It will not be inferred again.') : null, child: Text('Remove', semanticsLabel: 'Remove ${it['label']}')),
      ]),
      const Divider(),
    ];
  }
}
