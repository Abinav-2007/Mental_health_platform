import 'package:material_ui/material_ui.dart';

import '../core/account.dart';
import '../core/api.dart';
import '../core/remote.dart';
import '../core/session.dart';
import '../core/shared.dart';
import '../core/ui.dart';
import 'widgets.dart';

const _status = {'requested': 'Requested', 'confirmed': 'Confirmed', 'declined': 'Declined', 'cancelled_by_user': 'Cancelled by client', 'cancelled_by_pro': 'Cancelled by you', 'no_show': 'No-show', 'completed': 'Completed'};

class ProSessions extends StatefulWidget {
  const ProSessions({super.key});
  @override
  State<ProSessions> createState() => _ProSessionsState();
}

class _ProSessionsState extends State<ProSessions> with ServerActions {
  int _version = 0;

  void _set(String id, String status) => act(() async {
        await Session.of(context).api.call('/pro/bookings/$id/status', method: 'POST', body: {'status': status});
        _version++;
      }, ok: 'Session marked ${_status[status]!.toLowerCase()}.');

  @override
  Widget build(BuildContext context) => PageBody(maxWidth: 1100, children: [
        const Muted('You can see only clients who booked with you, and only what they put in an active share pack. There is no user search. Downloads are disabled.'),
        ...messages,
        Remote('/pro/bookings', version: _version, builder: (context, d, remote) {
          final all = (d['bookings'] as List).cast<Map<String, dynamic>>();
          Widget group(String title, bool Function(String status) test) {
            final rows = all.where((b) => test(b['status'])).toList();
            return SectionCard(title: '$title (${rows.length})', children: [
              WideTable(flex: const [1, 1.2, 1, 3], const ['When', 'Client', 'Status', 'Actions'], [
                for (final b in rows)
                  [
                    Text(fmtDateTime(b['starts_at'])),
                    Cell(b['client_name'], more: b['active_packs'] > 0 ? '${b['active_packs']} active share pack(s)' : null),
                    StatusBadge(_status[b['status']]!, kind: b['status'] == 'confirmed' || b['status'] == 'completed' ? Kind.good : Kind.neutral),
                    Wrapped([
                      if (b['status'] == 'requested') ...[
                        FilledButton(onPressed: busy ? null : () => _set(b['id'], 'confirmed'), child: Text('Confirm', semanticsLabel: 'Confirm ${b['client_name']}')),
                        OutlinedButton(onPressed: busy ? null : () => _set(b['id'], 'declined'), child: Text('Decline', semanticsLabel: 'Decline ${b['client_name']}')),
                      ],
                      if (b['status'] == 'confirmed') ...[
                        OutlinedButton(onPressed: busy ? null : () => _set(b['id'], 'completed'), child: const Text('Mark completed')),
                        OutlinedButton(onPressed: busy ? null : () => _set(b['id'], 'no_show'), child: const Text('Mark no-show')),
                        OutlinedButton(style: dangerStyle, onPressed: busy ? null : () => _set(b['id'], 'cancelled_by_pro'), child: const Text('Cancel session')),
                      ],
                      OutlinedButton(
                        onPressed: () => showAppDialog<void>(context, 'Remarks and notes', (_) => [_Remarks(b)]),
                        child: Text('Remarks and notes', semanticsLabel: 'Remarks and notes for ${b['client_name']}'),
                      ),
                    ]),
                  ],
              ]),
            ]);
          }

          return [
            group('Requests', (s) => s == 'requested'),
            group('Upcoming', (s) => s == 'confirmed'),
            group('Past and closed', (s) => s != 'requested' && s != 'confirmed'),
          ];
        }),
      ]);
}

class _Remarks extends StatefulWidget {
  const _Remarks(this.booking);
  final Map<String, dynamic> booking;
  @override
  State<_Remarks> createState() => _RemarksState();
}

class _RemarksState extends State<_Remarks> with ServerActions {
  final _body = TextEditingController();
  String _visibility = 'pro_shared';
  int _version = 0;

  @override
  void dispose() {
    _body.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final path = '/pro/bookings/${widget.booking['id']}/remarks';
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
      Text('${widget.booking['client_name']}, ${fmtDateTime(widget.booking['starts_at'])}'),
      Remote(path, version: _version, builder: (context, d, _) => [
        if ((d['remarks'] as List).isEmpty) const Muted('No remarks yet.'),
        for (final r in d['remarks'])
          Wrapped([
            r['visibility'] == 'pro_shared' ? const StatusBadge('Shared with client', kind: Kind.good) : const StatusBadge('Private note'),
            Text(r['body']),
            Muted(fmtDate(r['created_at']), small: true),
          ]),
      ]),
      Select('Visibility', value: _visibility, options: const {'pro_shared': 'Shared remark (the client sees it)', 'pro_private': 'Private professional note (only you)'}, onChanged: (v) => setState(() => _visibility = v)),
      Field('Remark', _body, lines: 3, maxLength: 4000, error: error?.field('body')),
      if (error?.field('body') == null) ...messages,
      const Muted('Professional remarks are never sent to AI. Rules for keeping private notes need legal review before real use.', small: true),
      Wrapped([
        FilledButton(
          onPressed: busy
              ? null
              : () => act(() async {
                    await Session.of(context).api.call(path, method: 'POST', body: {'body': _body.text, 'visibility': _visibility});
                    _body.clear();
                    _version++;
                  }),
          child: const Text('Add'),
        ),
        TextButton(onPressed: () => Navigator.pop(context), child: const Text('Close')),
      ]),
    ]);
  }
}

/// How long until access ends.
String countdown(String iso, DateTime now) {
  final left = DateTime.parse(iso).difference(now);
  if (left <= Duration.zero) return 'expired';
  return left.inDays > 0 ? '${left.inDays} day(s) ${left.inHours % 24} h left' : '${left.inHours} h ${left.inMinutes % 60} min left';
}

class ProPacks extends StatefulWidget {
  const ProPacks({super.key});
  @override
  State<ProPacks> createState() => _ProPacksState();
}

class _ProPacksState extends State<ProPacks> with ServerActions {
  int _version = 0;

  Future<void> _open(String id) async {
    Map<String, dynamic>? pack;
    final ok = await act(() async => pack = (await Session.of(context).api.call('/pro/share-packs/$id'))['pack']);
    if (!mounted) return;
    if (!ok) return setState(() => _version++); // revoked or expired since the list was loaded
    await showAppDialog<void>(context, 'Share pack from ${pack!['client_name']}', (context) => _pack(context, pack!), maxWidth: 820);
  }

  String _range(Map p) => '${fmtDate(p['date_from'])} to ${fmtDate(p['date_to'])}';

  @override
  Widget build(BuildContext context) => PageBody(maxWidth: 1100, children: [
        ...messages,
        Remote('/pro/share-packs', version: _version, builder: (context, d, _) {
          final now = DateTime.now();
          final packs = (d['packs'] as List).cast<Map<String, dynamic>>();
          final active = packs.where((p) => p['active'] == true).toList(), closed = packs.where((p) => p['active'] != true).toList();
          return [
            SectionCard(title: 'Active share packs (${active.length})', children: [
              WideTable(empty: 'No active share packs.', flex: const [1, 1.4, 1.4, 1.2, 1.1], const ['Client', 'Period', 'Includes', 'Access', ''], [
                for (final p in active)
                  [
                    Cell(p['client_name']),
                    Text(_range(p)),
                    Text((p['sections'] as List).map((s) => '$s'.replaceAll('_', ' ')).join(', ')),
                    StatusBadge(countdown(p['expires_at'], now), kind: Kind.good),
                    OutlinedButton(onPressed: busy ? null : () => _open(p['id']), child: const Text('Open (read-only)')),
                  ],
              ]),
            ]),
            SectionCard(title: 'Expired or revoked (${closed.length})', children: [
              WideTable(const ['Client', 'Period', 'Why it is closed'], [
                for (final p in closed)
                  [Cell(p['client_name']), Text(_range(p)), Text(p['revoked_at'] != null ? 'Revoked by client' : !DateTime.parse(p['expires_at']).isAfter(now) ? 'Expired' : 'Sharing turned off by client')],
              ]),
            ]),
          ];
        }),
      ]);

  // Text here is drawn on a canvas and is not selectable, so it cannot be copied; index.html blanks the page for printing.
  List<Widget> _pack(BuildContext context, Map<String, dynamic> p) {
    final Map s = p['snapshot'];
    Widget? part(String key, String title, List<Widget> Function(List items) build) => s[key] == null ? null : SectionCard(title: title, children: build(s[key] as List));
    Widget gap(Widget w) => Padding(padding: const EdgeInsets.only(bottom: 10), child: w);
    return [
      Muted('Frozen snapshot made ${fmtDateTime(p['created_at'])}. Access ends ${fmtDateTime(p['expires_at'])}. This view is logged and the client can see when you opened it.', small: true),
      if (s['weekly_report'] != null) SectionCard(title: 'Weekly report', children: [for (final t in s['weekly_report']['text']) gap(Text(t))]),
      ?part('checkins', 'Check-ins', (l) => [
        WideTable(const ['Day', 'Mood', 'Energy', 'Stress', 'Anxiety', 'Motivation'], [
          for (final c in l) [Text(fmtDate(c['day'])), for (final k in ['mood', 'energy', 'stress', 'anxiety', 'motivation']) Text('${c[k]}')],
        ]),
      ]),
      ?part('journal', 'Journal entries', (l) => [
        for (final j in l) ...[H2('${fmtDate(j['written_at'])} · ${(j['title'] ?? '') == '' ? 'Untitled' : j['title']}'), gap(Text(j['body']))],
      ]),
      ?part('thought_records', 'Guided discovery', (l) => [for (final t in l) gap(Text('${fmtDate(t['day'])}: ${t['situation']} → ${t['thought']} → ${t['alternative']}'))]),
      ?part('remarks', "Client's remarks", (l) => [for (final r in l) gap(Text(r['body']))]),
      Align(alignment: Alignment.centerLeft, child: OutlinedButton(onPressed: () => Navigator.pop(context), child: const Text('Close'))),
    ];
  }
}

class ProAvailability extends StatefulWidget {
  const ProAvailability({super.key});
  @override
  State<ProAvailability> createState() => _ProAvailabilityState();
}

class _ProAvailabilityState extends State<ProAvailability> with ServerActions {
  final _start = TextEditingController();
  int _minutes = 50, _version = 0;

  @override
  void dispose() {
    _start.dispose();
    super.dispose();
  }

  Future<void> _add() => act(() async {
        final at = toUtcIso(_start.text);
        if (at == null) throw ApiError(400, 'Choose a date and time.', {'starts_at': ['Choose a date and time.']});
        await Session.of(context).api.call('/pro/slots', method: 'POST', body: {'starts_at': at, 'duration_min': _minutes});
        _start.clear();
        _version++;
      }, ok: 'Slot added.');

  @override
  Widget build(BuildContext context) => PageBody(maxWidth: 1100, children: [
        if (error?.field('starts_at') == null) ...messages,
        SectionCard(title: 'Add a slot', children: [
          DateTimeField('Starts', _start, error: error?.field('starts_at')),
          Select('Length', value: _minutes, options: {for (final m in [30, 50, 60, 90]) m: '$m minutes'}, onChanged: (m) => setState(() => _minutes = m)),
          const SizedBox(height: 8),
          Align(alignment: Alignment.centerLeft, child: FilledButton(onPressed: busy ? null : _add, child: const Text('Add slot'))),
        ]),
        SectionCard(title: 'Your slots', children: [
          Remote('/pro/slots', version: _version, builder: (context, d, _) => [
            WideTable(empty: 'No slots.', const ['Starts', 'Ends', 'Status', ''], [
              for (final s in d['slots'])
                [
                  Text(fmtDateTime(s['starts_at'])),
                  Text(fmtTime(s['ends_at'])),
                  StatusBadge(s['status'], kind: s['status'] == 'open' ? Kind.neutral : Kind.good),
                  if (s['status'] == 'open')
                    OutlinedButton(
                      onPressed: busy
                          ? null
                          : () => act(() async {
                                await Session.of(context).api.call('/pro/slots/${s['id']}', method: 'DELETE');
                                _version++;
                              }, ok: 'Slot removed.'),
                      child: Text('Remove', semanticsLabel: 'Remove ${fmtDateTime(s['starts_at'])}'),
                    )
                  else
                    const SizedBox(),
                ],
            ]),
          ]),
        ]),
      ]);
}

class ProProfile extends StatefulWidget {
  const ProProfile({super.key});
  @override
  State<ProProfile> createState() => _ProProfileState();
}

class _ProProfileState extends State<ProProfile> with ServerActions {
  final _reg = TextEditingController(), _languages = TextEditingController(), _bio = TextEditingController();
  Map<String, dynamic>? _p;
  bool _started = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_started) return;
    _started = true;
    WidgetsBinding.instance.addPostFrameCallback((_) => act(_load));
  }

  @override
  void dispose() {
    _reg.dispose();
    _languages.dispose();
    _bio.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    final p = (await Session.of(context).api.call('/pro/profile'))['profile'] as Map<String, dynamic>;
    _p = p;
    _reg.text = p['registration_no'];
    _languages.text = p['languages'];
    _bio.text = p['bio'];
  }

  Future<void> _save() async {
    final s = Session.of(context);
    var reverify = false;
    final ok = await act(() async {
      final r = await s.api.call('/pro/profile', method: 'PUT', body: {'bio': _bio.text, 'languages': _languages.text, 'role_type': _p!['role_type'], 'registration_no': _reg.text});
      reverify = r['reverify'] == true;
      await s.refresh();
      await _load();
    });
    if (ok && mounted) setState(() => done = reverify ? 'Saved. Because your credentials changed, your profile is pending verification again.' : 'Profile saved.');
  }

  @override
  Widget build(BuildContext context) {
    final p = _p;
    return PageBody(maxWidth: 1100, children: [
      ...messages,
      if (p == null && error == null) const Loading(),
      if (p != null)
        SectionCard(title: 'Profile', children: [
          Wrapped([
            const Text('Verification:'),
            StatusBadge(p['verification_status'], kind: switch (p['verification_status']) { 'verified' => Kind.good, 'rejected' => Kind.bad, _ => Kind.warn }),
            if ((p['decision_note'] ?? '') != '') Muted('Admin note: ${p['decision_note']}'),
          ]),
          Select<String>('Role', value: p['role_type'], options: roleTypes, onChanged: (v) => setState(() => p['role_type'] = v)),
          Field('Registration number', _reg, maxLength: 40, error: error?.field('registration_no')),
          Field('Languages', _languages, maxLength: 120, error: error?.field('languages')),
          Field('Bio', _bio, lines: 3, maxLength: 600, error: error?.field('bio')),
          const SizedBox(height: 8),
          Align(alignment: Alignment.centerLeft, child: FilledButton(onPressed: busy ? null : _save, child: const Text('Save profile'))),
        ]),
    ]);
  }
}

class ProAccount extends StatelessWidget {
  const ProAccount({super.key});
  @override
  Widget build(BuildContext context) => PageBody(maxWidth: 1100, children: [
        SectionCard(title: 'Export your data', children: [
          const Text('Download everything the app holds about you.'),
          Wrapped([
            for (final t in ['json', 'pdf']) OutlinedButton(onPressed: () => openUrl(context, '${Session.of(context).api.base}/api/account/export.$t'), child: Text('Download ${t.toUpperCase()}')),
          ]),
        ]),
        const DataRequestsCard(),
        const DeleteAccountCard(),
      ]);
}
