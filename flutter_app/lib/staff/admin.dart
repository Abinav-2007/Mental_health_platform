import 'package:material_ui/material_ui.dart';

import '../core/api.dart';
import '../core/remote.dart';
import '../core/session.dart';
import '../core/shared.dart';
import '../core/theme.dart';
import '../core/ui.dart';
import 'widgets.dart';

Kind _verification(String s) => switch (s) { 'verified' => Kind.good, 'rejected' => Kind.bad, _ => Kind.warn };
String _plain(String s) => s.replaceAll('_', ' ');

class AdminVerification extends StatefulWidget {
  const AdminVerification({super.key});
  @override
  State<AdminVerification> createState() => _AdminVerificationState();
}

class _AdminVerificationState extends State<AdminVerification> with ServerActions {
  int _version = 0;

  Future<void> _decide(Map<String, dynamic> p) async {
    final api = Session.of(context).api;
    final evidence = TextEditingController(), note = TextEditingController();
    var status = 'verified';
    final ok = await showForm(
      context,
      'Verify ${p['display_name']}',
      saveLabel: 'Save decision',
      fields: (error, changed) => [
        Text('Check the registration number ${p['registration_no']} against the ${p['registry']} register. In this demo the numbers are synthetic, so record that no real check was possible.'),
        Select('Decision', value: status, options: const {'verified': 'Verify', 'rejected': 'Reject'}, onChanged: (v) => changed(status = v)),
        Field('Evidence checked', evidence, lines: 2, maxLength: 600, error: error('evidence_note')),
        Field('Note to the professional (optional)', note, lines: 2, maxLength: 600),
      ],
      save: () => api.call('/admin/pros/${p['id']}/decision', method: 'POST', body: {'status': status, 'evidence_note': evidence.text, 'decision_note': note.text}),
    );
    if (ok && mounted) setState(() => (_version++, done = 'Decision recorded for ${p['display_name']}.'));
  }

  @override
  Widget build(BuildContext context) => PageBody(maxWidth: 1200, children: [
        const Muted("Admins manage content, verification and operations. Admins cannot read journals, check-ins, chats, remarks or share packs. That rule is enforced by the app's access rules, not by encryption."),
        ...messages,
        SectionCard(title: 'Professionals', children: [
          Remote('/admin/pros', version: _version, builder: (context, d, _) => [
            WideTable(empty: 'No professionals yet.', flex: const [1.4, 1, 2, 0.8, 1.3], const ['Name', 'Role', 'Registration', 'Status', ''], [
              for (final p in d['pros'])
                [
                  Cell(p['display_name'], more: p['email']),
                  Text(_plain(p['role_type'])),
                  Cell('${p['registry']} · ${p['registration_no']}', more: p['evidence_note'] == null ? null : 'Evidence: ${p['evidence_note']}${(p['decision_note'] ?? '') == '' ? '' : ' · Note: ${p['decision_note']}'}${p['decided_at'] == null ? '' : ' · ${fmtDate(p['decided_at'])}'}'),
                  StatusBadge(p['verification_status'], kind: _verification(p['verification_status'])),
                  OutlinedButton(onPressed: () => _decide(p), child: Text('Record decision', semanticsLabel: 'Record decision for ${p['display_name']}')),
                ],
            ]),
          ]),
        ]),
      ]);
}

enum _T { text, area, select, flag, tags }

typedef _Def = ({String k, String label, _T t, List<String> options});
_Def _d(String k, String label, _T t, [List<String> options = const []]) => (k: k, label: label, t: t, options: options);

/// Mirrors contentSchemas in server/routes/admin.ts, which validates every save.
final _content = <String, ({String title, String Function(Map b) summary, Map<String, dynamic> empty, List<_Def> fields})>{
  'quote': (
    title: 'Quotes',
    summary: (b) => '${b['text']} (${b['tone']})',
    empty: {'text': '', 'tone': 'cheerful', 'source': 'App library'},
    fields: [_d('text', 'Quote', _T.area), _d('tone', 'Tone (gentle quotes are used on hard days)', _T.select, ['cheerful', 'gentle']), _d('source', 'Source / attribution', _T.text)],
  ),
  'exercise': (
    title: 'Daily exercises',
    summary: (b) => '${b['title']}: ${b['text']}',
    empty: {'title': '', 'text': '', 'kind': 'prompt', 'goals': <String>[], 'time': 'any', 'intensity': 'normal'},
    fields: [
      _d('title', 'Title', _T.text), _d('text', 'Instructions', _T.area), _d('kind', 'Kind', _T.select, ['prompt', 'task']), _d('goals', 'Goals', _T.tags, goals),
      _d('time', 'Time of day', _T.select, ['any', 'morning', 'afternoon', 'evening']), _d('intensity', 'Intensity', _T.select, ['gentle', 'normal']),
    ],
  ),
  'question': (
    title: 'Question bank',
    summary: (b) => '${b['text']} [${b['topic']}${b['sensitive'] == true ? ', sensitive' : ''}]',
    empty: {'text': '', 'topic': 'sleep', 'sensitive': false},
    fields: [_d('text', 'Question (answered 1–5)', _T.text), _d('topic', 'Topic', _T.select), _d('sensitive', 'Sensitive (asked at most weekly)', _T.flag)],
  ),
  'sound': (
    title: 'Sounds and licences',
    summary: (b) => '${b['title']} · ${b['licence']}',
    empty: {'title': '', 'generator': 'white', 'licence': 'CC0 1.0 (generated)', 'licence_note': ''},
    fields: [_d('title', 'Title', _T.text), _d('generator', 'Generator', _T.select, ['white', 'pink', 'brown', 'waves', 'hum']), _d('licence', 'Licence', _T.text), _d('licence_note', 'Licence record', _T.area)],
  ),
};

class AdminContent extends StatefulWidget {
  const AdminContent({super.key});
  @override
  State<AdminContent> createState() => _AdminContentState();
}

class _AdminContentState extends State<AdminContent> with ServerActions {
  String _type = 'quote';
  int _version = 0;

  Future<void> _edit(List<String> topics, [Map<String, dynamic>? item]) async {
    final api = Session.of(context).api;
    final cfg = _content[_type]!, type = _type;
    final body = {...cfg.empty, ...?item?['body'] as Map<String, dynamic>?};
    final text = {for (final f in cfg.fields) if (f.t == _T.text || f.t == _T.area) f.k: TextEditingController(text: body[f.k])};
    var active = item?['active'] ?? true;
    Widget input(_Def f, String? error, Changed changed) => switch (f.t) {
          _T.text || _T.area => Field(f.label, text[f.k]!, lines: f.t == _T.area ? 3 : 1, error: error),
          _T.select => Select<String>(f.label, value: body[f.k], options: {for (final o in f.options.isEmpty ? topics : f.options) o: o}, error: error, onChanged: (v) => changed(body[f.k] = v)),
          _T.flag => Check(f.label, body[f.k] == true, (v) => changed(body[f.k] = v)),
          _T.tags => Wrap(spacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
              Text('${f.label}:'),
              for (final o in f.options)
                FilterChip(label: Text(o), selected: (body[f.k] as List).contains(o), onSelected: (on) => changed(body[f.k] = [...(body[f.k] as List).where((x) => x != o), if (on) o])),
            ]),
        };
    final ok = await showForm(
      context,
      item == null ? 'Add item' : 'Edit item',
      fields: (error, changed) => [
        for (final f in cfg.fields) input(f, error(f.k), changed),
        if (item != null) Check('Active', active, (v) => changed(active = v)),
      ],
      save: () {
        final out = {...body, for (final e in text.entries) e.key: e.value.text};
        return item == null ? api.call('/admin/content', method: 'POST', body: {'type': type, 'body': out}) : api.call('/admin/content/${item['id']}', method: 'PUT', body: {'body': out, 'active': active});
      },
    );
    if (ok && mounted) setState(() => (_version++, done = 'Saved.'));
  }

  @override
  Widget build(BuildContext context) => PageBody(maxWidth: 1200, children: [
        ...messages,
        Select('Library', value: _type, options: {for (final e in _content.entries) e.key: e.value.title}, onChanged: (t) => setState(() => _type = t)),
        Remote('/admin/content?type=$_type', version: _version, builder: (context, d, _) {
          final topics = (d['topics'] as List).cast<String>();
          return [
            Align(alignment: Alignment.centerLeft, child: FilledButton.icon(onPressed: () => _edit(topics), icon: const Icon(Icons.add), label: const Text('Add item'))),
            const SizedBox(height: 14),
            SectionCard(title: _content[_type]!.title, children: [
              // Items of the previous library must not be drawn with this one's rules while it loads.
              WideTable(empty: 'Empty library.', flex: const [6, 1, 1], const ['Item', 'State', ''], [
                for (final it in (d['items'] as List).where((i) => i['type'] == _type))
                  [
                    Text(_content[_type]!.summary(it['body'])),
                    StatusBadge(it['active'] == true ? 'active' : 'inactive', kind: it['active'] == true ? Kind.good : Kind.warn),
                    OutlinedButton(onPressed: () => _edit(topics, it), child: Text('Edit', semanticsLabel: 'Edit ${_content[_type]!.summary(it['body'])}')),
                  ],
              ]),
            ]),
          ];
        }),
      ]);
}

const _categories = ['cultural', 'religious', 'anti_narcotics', 'mental_health', 'community', 'wellness'];

class AdminEvents extends StatefulWidget {
  const AdminEvents({super.key});
  @override
  State<AdminEvents> createState() => _AdminEventsState();
}

class _AdminEventsState extends State<AdminEvents> with ServerActions {
  int _version = 0;

  Future<void> _edit([Map<String, dynamic>? ev]) async {
    final api = Session.of(context).api;
    final soon = DateTime.now().add(const Duration(days: 7));
    String local(String k, int hours) => localText(ev == null ? soon.add(Duration(hours: hours)) : DateTime.parse(ev[k]).toLocal());
    final f = {
      for (final k in ['title', 'description', 'venue']) k: TextEditingController(text: ev?[k] ?? ''),
      'lat': TextEditingController(text: '${ev?['lat'] ?? cities.first['lat']}'),
      'lng': TextEditingController(text: '${ev?['lng'] ?? cities.first['lng']}'),
      'starts_at': TextEditingController(text: local('starts_at', 0)),
      'ends_at': TextEditingController(text: local('ends_at', 2)),
      'expires_at': TextEditingController(text: local('expires_at', 3)),
      'last_verified': TextEditingController(text: ev == null ? todayLocal() : (ev['last_verified'] as String).substring(0, 10)),
      'source_url': TextEditingController(text: ev?['source_url'] ?? 'https://'),
    };
    String category = ev?['category'] ?? 'community', city = ev?['city'] ?? cities.first['name'];
    bool sensitive = ev?['sensitive'] ?? false;
    final ok = await showForm(
      context,
      ev == null ? 'Add event' : 'Edit event',
      fields: (error, changed) => [
        Field('Title', f['title']!, maxLength: 120, error: error('title')),
        Field('Description', f['description']!, lines: 2, maxLength: 1000, error: error('description')),
        Select('Category', value: category, options: {for (final c in _categories) c: _plain(c)}, onChanged: (v) => changed(category = v)),
        Select('City', value: city, options: {for (final c in cities) c['name'] as String: c['name'] as String, city: city}, onChanged: (v) {
          city = v;
          final c = cities.where((c) => c['name'] == v).firstOrNull;
          if (c != null) (f['lat']!.text = '${c['lat']}', f['lng']!.text = '${c['lng']}');
          changed();
        }),
        Field('Latitude', f['lat']!, error: error('lat'), keyboard: TextInputType.number),
        Field('Longitude', f['lng']!, error: error('lng'), keyboard: TextInputType.number),
        Field('Venue', f['venue']!, maxLength: 160, error: error('venue')),
        DateTimeField('Starts', f['starts_at']!, error: error('starts_at')),
        DateTimeField('Ends', f['ends_at']!, error: error('ends_at')),
        DateTimeField('Listing expires', f['expires_at']!, error: error('expires_at')),
        Field('Last verified', f['last_verified']!, hint: 'YYYY-MM-DD', error: error('last_verified'), keyboard: TextInputType.datetime),
        Field('Source link', f['source_url']!, maxLength: 300, error: error('source_url'), keyboard: TextInputType.url),
        Check('Sensitive category (no attendance recorded)', sensitive, (v) => changed(sensitive = v)),
      ],
      save: () async {
        final times = {for (final k in ['starts_at', 'ends_at', 'expires_at']) k: toUtcIso(f[k]!.text)};
        final bad = [for (final t in times.entries) if (t.value == null) t.key];
        if (bad.isNotEmpty) throw ApiError(400, 'Check the dates.', {for (final k in bad) k: ['Use the form YYYY-MM-DD HH:MM.']});
        final body = {
          for (final k in ['title', 'description', 'venue', 'source_url', 'last_verified']) k: f[k]!.text.trim(),
          for (final k in ['lat', 'lng']) k: double.tryParse(f[k]!.text.trim()),
          ...times,
          'category': category, 'city': city, 'sensitive': sensitive,
        };
        await (ev == null ? api.call('/admin/events', method: 'POST', body: body) : api.call('/admin/events/${ev['id']}', method: 'PUT', body: body));
      },
    );
    if (ok && mounted) setState(() => (_version++, done = 'Event saved.'));
  }

  @override
  Widget build(BuildContext context) => PageBody(maxWidth: 1200, children: [
        ...messages,
        Align(alignment: Alignment.centerLeft, child: FilledButton.icon(onPressed: _edit, icon: const Icon(Icons.add), label: const Text('Add event'))),
        const SizedBox(height: 14),
        SectionCard(title: 'Events', children: [
          Remote('/admin/events', version: _version, builder: (context, d, _) => [
            WideTable(empty: 'No events yet.', flex: const [1.6, 1, 1.2, 0.8, 2], const ['Event', 'When', 'Listing', 'Checked', 'Actions'], [
              for (final e in d['events'])
                [
                  Cell(e['title'], more: '${e['city']}${e['sensitive'] == true ? ' · sensitive' : ''}'),
                  Text(fmtDateTime(e['starts_at'])),
                  Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    e['expired'] == true ? const StatusBadge('expired (hidden)', kind: Kind.warn) : const StatusBadge('listed', kind: Kind.good),
                    Muted('until ${fmtDateTime(e['expires_at'])}', small: true),
                  ]),
                  Text(fmtDate(e['last_verified'])),
                  Wrapped([
                    OutlinedButton(onPressed: () => _edit(e), child: Text('Edit', semanticsLabel: 'Edit ${e['title']}')),
                    if (e['expired'] != true)
                      OutlinedButton(
                        onPressed: busy
                            ? null
                            : () => act(() async {
                                  await Session.of(context).api.call('/admin/events/${e['id']}/expire', method: 'POST');
                                  _version++;
                                }, ok: 'Event expired and hidden from users.'),
                        child: Text('Expire now', semanticsLabel: 'Expire ${e['title']} now'),
                      ),
                    TextButton(onPressed: () => openUrl(context, e['source_url']), child: Text('Source', semanticsLabel: 'Source for ${e['title']}')),
                  ]),
                ],
            ]),
          ]),
        ]),
      ]);
}

class AdminMetrics extends StatelessWidget {
  const AdminMetrics({super.key});
  @override
  Widget build(BuildContext context) => PageBody(maxWidth: 1200, children: [
        Remote('/admin/metrics', builder: (context, m, _) {
          final tiles = {
            'Users': m['users'], 'Professionals': m['professionals'], 'Weekly active users': m['weekly_active'], 'Check-ins (7 days)': m['checkins_7d'],
            'Check-ins skipped': m['checkin_skip_share'] == null ? '—' : '${m['checkin_skip_share']}%', 'Journal entries (7 days)': m['journal_entries_7d'], 'Active share packs': m['share_packs']['active'],
          };
          return [
            Wrap(spacing: 14, runSpacing: 14, children: [
              for (final t in tiles.entries)
                MergeSemantics(
                  child: Container(
                    width: 210,
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(color: Palette.card, borderRadius: BorderRadius.circular(16), border: Border.all(color: Palette.line)),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(t.key, style: const TextStyle(color: Palette.muted, fontSize: 14)),
                      Text('${t.value}', style: const TextStyle(fontSize: 32, fontWeight: FontWeight.w700)),
                    ]),
                  ),
                ),
            ]),
            const SizedBox(height: 14),
            for (final (title, key, name, empty) in [('Bookings by status', 'bookings', 'status', 'None.'), ('AI gateway calls (7 days)', 'ai_calls_7d', 'outcome', 'No AI gateway activity.')])
              SectionCard(title: title, children: [
                WideTable(empty: empty, [name == 'status' ? 'Status' : 'Outcome', 'Count'], [for (final r in m[key]) [Text(_plain(r[name])), Text('${r['n']}')]]),
              ]),
            Muted('${m['note']} No content is ever shown here.', small: true),
          ];
        }),
      ]);
}

class AdminRequests extends StatefulWidget {
  const AdminRequests({super.key});
  @override
  State<AdminRequests> createState() => _AdminRequestsState();
}

class _AdminRequestsState extends State<AdminRequests> with ServerActions {
  int _version = 0;

  Future<void> _update(Map<String, dynamic> r) async {
    final api = Session.of(context).api;
    final note = TextEditingController(text: r['resolution_note'] ?? '');
    String status = r['status'] == 'open' ? 'in_progress' : r['status'];
    final ok = await showForm(
      context,
      'Update request',
      fields: (error, changed) => [
        Select('Status', value: status, options: const {'open': 'open', 'in_progress': 'in progress', 'resolved': 'resolved'}, onChanged: (v) => changed(status = v)),
        Field('Resolution note', note, lines: 3, maxLength: 1000, error: error('resolution_note')),
      ],
      save: () => api.call('/admin/data-requests/${r['id']}', method: 'POST', body: {'status': status, 'resolution_note': note.text}),
    );
    if (ok && mounted) setState(() => (_version++, done = 'Request updated.'));
  }

  @override
  Widget build(BuildContext context) => PageBody(maxWidth: 1200, children: [
        ...messages,
        SectionCard(title: 'Data-rights requests and grievances', children: [
          Remote('/admin/data-requests', version: _version, builder: (context, d, _) => [
            WideTable(empty: 'No requests.', flex: const [3, 1.6, 0.9, 0.8], const ['Request', 'From', 'Status', ''], [
              for (final r in d['requests'])
                [
                  Cell('${r['type']} · ${fmtDate(r['created_at'])}', more: [if ((r['note'] ?? '') != '') 'Note from requester: ${r['note']}', if ((r['resolution_note'] ?? '') != '') 'Resolution: ${r['resolution_note']}'].join('\n')),
                  Cell(r['email'], more: r['role']),
                  StatusBadge(_plain(r['status']), kind: r['status'] == 'resolved' ? Kind.good : Kind.warn),
                  OutlinedButton(onPressed: () => _update(r), child: Text('Update', semanticsLabel: 'Update ${r['type']} from ${r['email']}')),
                ],
            ]),
          ]),
          const Muted('Self-service export and deletion are always available to users in Settings; this workflow handles anything else.', small: true),
        ]),
      ]);
}

class AdminAudit extends StatelessWidget {
  const AdminAudit({super.key});
  @override
  Widget build(BuildContext context) => PageBody(maxWidth: 1200, children: [
        SectionCard(title: 'Audit log (latest 200, content-free)', children: [
          Remote('/admin/audit?limit=200', builder: (context, d, _) => [
            WideTable(empty: 'No entries.', const ['When', 'Actor role', 'Action', 'Target'], [
              for (final a in d['entries']) [Text(fmtDateTime(a['created_at'])), Text(a['actor_role'] ?? 'system'), Text(a['action']), Text('${a['target_type'] ?? ''} ${a['target_id'] == null ? '' : '${a['target_id']}'.substring(0, 8)}')],
            ]),
          ]),
        ]),
      ]);
}
