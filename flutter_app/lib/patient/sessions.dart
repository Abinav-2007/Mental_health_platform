import 'package:material_ui/material_ui.dart';

import '../core/remote.dart';
import '../core/shared.dart';
import '../core/ui.dart';
import 'privacy.dart';
import 'widgets.dart';

const _role = {'psychiatrist': 'Psychiatrist (medical doctor, can prescribe)', 'clinical_psychologist': 'Clinical psychologist', 'counsellor': 'Counsellor'};
const _status = {
  'requested': ('Requested', Kind.neutral), 'confirmed': ('Confirmed', Kind.good), 'declined': ('Declined', Kind.bad), 'cancelled_by_user': ('Cancelled by you', Kind.warn),
  'cancelled_by_pro': ('Cancelled by professional', Kind.warn), 'no_show': ('No-show', Kind.bad), 'completed': ('Completed', Kind.good),
};
const _sections = {'checkins': 'Check-in scores', 'weekly_report': 'Weekly report', 'journal': 'Selected journal entries', 'thought_records': 'Guided discovery worksheets', 'remarks': 'My remarks for this session'};
bool _upcoming(Map b) => b['status'] == 'requested' || b['status'] == 'confirmed';

class SessionsPage extends StatefulWidget {
  const SessionsPage({super.key});
  @override
  State<SessionsPage> createState() => _SessionsPageState();
}

class _SessionsPageState extends State<SessionsPage> with ServerActions {
  int _version = 0;

  Future<bool> _post(String path, String ok, [Map<String, dynamic>? body]) => act(() async {
        await patientOf(context).api.call(path, method: 'POST', body: body);
        _version++;
      }, ok: ok);

  Future<void> _book(String slot, [String? repeatOf]) => _post('/bookings', 'Session requested. The professional will confirm or decline it.', {'slot_id': slot, 'repeat_of': ?repeatOf});

  Future<void> _repeat(Map b, List pros) async {
    final slots = pros.where((p) => p['id'] == b['pro_id']).firstOrNull?['slots'] as List? ?? const [];
    final slot = await _choose('Book again', slots.isEmpty ? 'No open slots with this professional right now.' : 'Pick a slot. Earlier share packs are not carried over unless you re-share them.', slots);
    if (slot != null) await _book(slot, b['id']);
  }

  /// Offers up to ten times to pick from; returns the chosen id.
  Future<String?> _choose(String title, String text, List times) => showAppDialog<String>(context, title, (context) => [
        Text(text),
        const SizedBox(height: 8),
        for (final t in times.take(10)) Padding(padding: const EdgeInsets.only(bottom: 8), child: OutlinedButton(onPressed: () => Navigator.pop(context, t['id']), child: Text(fmtDateTime(t['starts_at'])))),
        Align(alignment: Alignment.centerLeft, child: TextButton(onPressed: () => Navigator.pop(context), child: const Text('Close'))),
      ]);

  @override
  Widget build(BuildContext context) => AppPage(title: 'Professional sessions', children: [
        const AlertBox('Booking is optional. All professionals here are synthetic DEMO profiles. There are no payments and no messaging between sessions: nobody is monitoring messages.'),
        ...messages,
        Remote('/bookings', also: const ['/share-packs', '/pros'], cacheKey: 'sessions', version: _version, offline: 'Sessions need a connection the first time. After that, the last copy stays readable offline.', builder: (context, d, remote) {
          final bookings = d['bookings'] as List, packs = d['packs'] as List, pros = d['pros'] as List;
          final enabled = remote.live && !busy;
          return [
            SectionCard(title: 'My sessions', children: [
              if (bookings.isEmpty) const Muted('No sessions yet. You can request one below.'),
              for (final b in bookings) ..._booking(context, b, bookings, packs.where((p) => p['booking_id'] == b['id']).toList(), pros, enabled),
            ]),
            SectionCard(title: 'Available professionals', children: [
              if (pros.isEmpty) const Muted('No verified professionals yet.'),
              for (final p in pros) ..._pro(p, enabled),
            ]),
          ];
        }),
      ]);

  List<Widget> _booking(BuildContext context, Map<String, dynamic> b, List bookings, List packs, List pros, bool enabled) {
    final (text, kind) = _status[b['status']]!;
    final sharing = patientOf(context).consent('P4_sharing');
    return [
      Text(fmtDateTime(b['starts_at']), style: const TextStyle(fontWeight: FontWeight.w700)),
      Text('With ${b['pro_name']} (${_role[b['role_type']]})'),
      Wrapped([
        StatusBadge(text, kind: kind),
        if (_upcoming(b)) OutlinedButton(onPressed: enabled ? () => _post('/bookings/${b['id']}/cancel', 'Session cancelled.') : null, child: const Text('Cancel session')),
        if (_upcoming(b) || b['status'] == 'completed')
          OutlinedButton(
            onPressed: enabled && sharing
                ? () async {
                    final ok = await Navigator.of(context).push(MaterialPageRoute<bool>(builder: (_) => ShareForm(b)));
                    if (ok == true && mounted) setState(() => (_version++, done = 'Share pack created. The professional sees a frozen snapshot until it expires.'));
                  }
                : null,
            child: const Text('Create share pack'),
          ),
        OutlinedButton(onPressed: enabled ? () => _repeat(b, pros) : null, child: const Text('Book again')),
      ]),
      if (!sharing)
        Align(
          alignment: Alignment.centerLeft,
          child: TextButton(onPressed: () => push(context, const ConsentPage()), child: const Text('To share, turn on sharing in the consent centre')),
        ),
      _Remarks(b, enabled: enabled, onSave: (body) => _post('/bookings/${b['id']}/remarks', 'Remark saved.', {'body': body})),
      if (packs.isNotEmpty) const H2('Share packs'),
      for (final p in packs) ..._pack(p, bookings, enabled),
      const Divider(),
    ];
  }

  List<Widget> _pack(Map<String, dynamic> p, List bookings, bool enabled) {
    final revoked = p['revoked_at'] != null, active = !revoked && DateTime.parse(p['expires_at']).isAfter(DateTime.now());
    final next = bookings.where((b) => b['pro_id'] == p['pro_id'] && _upcoming(b) && b['id'] != p['booking_id']).toList();
    final views = p['views'] as List;
    return [
      const SizedBox(height: 8),
      Text('${fmtDate(p['date_from'])} to ${fmtDate(p['date_to'])}: ${(p['sections'] as List).map((s) => _sections[s] ?? s).join(', ')}'),
      Muted('Viewed ${views.length} time(s)${views.isEmpty ? '' : ': ${views.take(5).map((v) => fmtDateTime(v)).join(', ')}'}.', small: true),
      Wrapped([
        StatusBadge(revoked ? 'Revoked' : active ? 'Expires ${fmtDate(p['expires_at'])}' : 'Expired', kind: active ? Kind.good : Kind.neutral),
        if (p['reshared_from'] != null) const StatusBadge('Re-shared'),
        if (active) OutlinedButton(style: dangerStyle, onPressed: enabled ? () => _post('/share-packs/${p['id']}/revoke', 'Revoked. The professional can no longer open it.') : null, child: const Text('Revoke')),
        if (next.isNotEmpty)
          OutlinedButton(
            onPressed: enabled
                ? () async {
                    final id = await _choose('Re-share this snapshot', 'Choose the upcoming session. The same frozen snapshot is shared again with a new expiry.', next);
                    if (id != null) await _post('/share-packs/${p['id']}/reshare', 'Re-shared.', {'booking_id': id});
                  }
                : null,
            child: const Text('Re-share for a new session'),
          ),
      ]),
    ];
  }

  List<Widget> _pro(Map<String, dynamic> p, bool enabled) {
    final demo = p['is_synthetic'] == true, slots = p['slots'] as List;
    return [
      Wrapped([Text(p['display_name'], style: const TextStyle(fontWeight: FontWeight.w700)), const StatusBadge('Verified by admin', kind: Kind.good), if (demo) const StatusBadge('DEMO', kind: Kind.warn)]),
      Text('${_role[p['role_type']]} · Registry: ${p['registry']} · Reg. no. ${p['registration_no']}${demo ? ' (DEMO)' : ''}'),
      Muted('${p['bio']} Languages: ${p['languages']}.'),
      if (slots.isEmpty)
        const Muted('No open slots.')
      else
        ExpansionTile(
          title: Text('${slots.length} open slot${slots.length == 1 ? '' : 's'}'),
          tilePadding: EdgeInsets.zero,
          shape: const Border(),
          expandedCrossAxisAlignment: CrossAxisAlignment.start,
          children: [Wrapped([for (final s in slots.take(10)) OutlinedButton(onPressed: enabled ? () => _book(s['id']) : null, child: Text('Request ${fmtDateTime(s['starts_at'])}'))])],
        ),
      const Divider(),
    ];
  }
}

class _Remarks extends StatefulWidget {
  const _Remarks(this.booking, {required this.enabled, required this.onSave});
  final Map<String, dynamic> booking;
  final bool enabled;
  final Future<bool> Function(String body) onSave;
  @override
  State<_Remarks> createState() => _RemarksState();
}

class _RemarksState extends State<_Remarks> {
  final _body = TextEditingController();

  @override
  void dispose() {
    _body.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final all = widget.booking['remarks'] as List;
    final theirs = all.where((r) => r['visibility'] == 'pro_shared'), mine = all.where((r) => r['visibility'] == 'user_private');
    return ExpansionTile(
      title: Text('Remarks (${theirs.length} from professional, ${mine.length} yours)'),
      tilePadding: EdgeInsets.zero,
      shape: const Border(),
      expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final r in [...theirs, ...mine])
          Padding(
            padding: const EdgeInsets.only(bottom: 6),
            child: Text.rich(TextSpan(text: r['visibility'] == 'pro_shared' ? 'Professional: ' : 'You (private): ', style: const TextStyle(fontWeight: FontWeight.w700), children: [TextSpan(text: '${r['body']} (${fmtDate(r['created_at'])})', style: const TextStyle(fontWeight: FontWeight.w400))])),
          ),
        Field('Add a private remark', _body, lines: 2, maxLength: 2000, hint: 'Only you see it, unless you add it to a share pack.', onChanged: (_) => setState(() {})),
        Align(
          alignment: Alignment.centerLeft,
          child: OutlinedButton(
            onPressed: widget.enabled && _body.text.trim().isNotEmpty
                ? () async {
                    if (await widget.onSave(_body.text) && mounted) _body.clear();
                  }
                : null,
            child: const Text('Save remark'),
          ),
        ),
      ],
    );
  }
}

class ShareForm extends StatefulWidget {
  const ShareForm(this.booking, {super.key});
  final Map<String, dynamic> booking;
  @override
  State<ShareForm> createState() => _ShareFormState();
}

class _ShareFormState extends State<ShareForm> with ServerActions {
  final _today = todayLocal();
  late String _from = addDays(_today, -13), _to = _today;
  final _chosen = {'checkins'}, _entries = <String>{};
  int _days = 7;

  Future<void> _pick(bool from) async {
    final d = await showDatePicker(context: context, initialDate: DateTime.parse(from ? _from : _to), firstDate: DateTime(2020), lastDate: DateTime.parse(from ? _to : _today));
    if (d != null && mounted) setState(() => from ? _from = dayOf(d) : _to = dayOf(d));
  }

  Future<void> _create(List<String> inRange) async {
    final nav = Navigator.of(context);
    final ok = await act(() => patientOf(context).api.call('/share-packs', method: 'POST', body: {
          'booking_id': widget.booking['id'],
          'date_from': _from,
          'date_to': _to,
          'sections': _chosen.toList(),
          // Only what is still visible: an entry ticked before the dates changed must not be shared unseen.
          'journal_ids': _chosen.contains('journal') ? inRange.where(_entries.contains).toList() : const <String>[],
          'expires_days_after_session': _days,
        }));
    if (ok) nav.pop(true);
  }

  @override
  Widget build(BuildContext context) => AppPage(title: 'Create a share pack', children: [
        Text('For ${widget.booking['pro_name']}, session on ${fmtDateTime(widget.booking['starts_at'])}.'),
        const SizedBox(height: 10),
        ...messages,
        SectionCard(children: [
          Wrapped([
            OutlinedButton.icon(onPressed: () => _pick(true), icon: const Icon(Icons.calendar_today, size: 18), label: Text('From ${fmtDate(_from)}')),
            OutlinedButton.icon(onPressed: () => _pick(false), icon: const Icon(Icons.calendar_today, size: 18), label: Text('To ${fmtDate(_to)}')),
          ]),
          const H2('What to include'),
          for (final s in _sections.entries) Check(s.value, _chosen.contains(s.key), (on) => setState(() => on ? _chosen.add(s.key) : _chosen.remove(s.key))),
          if (error?.field('sections') case final e?) AlertBox(e, kind: Kind.bad),
          Local((store) async => [for (final e in await store.all('journal')) if (!e.pending) e]..sort((a, b) => (b.data['written_at'] as String).compareTo(a.data['written_at'])), (context, all) {
            final shown = [
              for (final e in all)
                if ((e.data['written_at'] as String).substring(0, 10) case final d when d.compareTo(_from) >= 0 && d.compareTo(_to) <= 0) e,
            ].take(30).toList();
            return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              if (_chosen.contains('journal')) ...[
                H2('Journal entries in this range (${shown.length})'),
                if (shown.isEmpty) const Muted('No synced entries in this date range.'),
                for (final e in shown)
                  Check('${fmtDate(e.data['written_at'])}: ${(e.data['title'] ?? '') == '' ? 'Untitled' : e.data['title']}', _entries.contains(e.id), (on) => setState(() => on ? _entries.add(e.id) : _entries.remove(e.id))),
                if (error?.field('journal_ids') case final e?) AlertBox(e, kind: Kind.bad),
              ],
              Select('Access ends this long after the session', value: _days, options: {for (final d in [1, 3, 7, 14, 30]) d: '$d day${d == 1 ? '' : 's'}'}, onChanged: (d) => setState(() => _days = d)),
              const AlertBox("The professional sees a frozen copy, read-only, with downloads disabled. A screenshot can't be prevented. Once viewed, it can't be un-seen, but you can revoke access at any time.", kind: Kind.warn),
              FilledButton(onPressed: busy ? null : () => _create([for (final e in shown) e.id]), child: Text(busy ? 'Creating…' : 'Create share pack')),
            ]);
          }),
        ]),
      ]);
}
