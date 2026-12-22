import 'dart:io';

import 'package:material_ui/material_ui.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';

import '../core/account.dart';
import '../core/remote.dart';
import '../core/shared.dart';
import '../core/ui.dart';
import 'lock.dart';
import 'reminders.dart';
import 'widgets.dart';

/// Removes exported copies from the app's cache. The other app may still be reading right after a share, so this runs at the next start and at sign-out.
Future<void> clearExports() async {
  try {
    final cache = (await getTemporaryDirectory()).path;
    for (final name in ['exports', 'share_plus']) {
      final d = Directory(p.join(cache, name));
      if (await d.exists()) await d.delete(recursive: true);
    }
  } on Exception {
    // Nothing exported, or still in use: tried again at the next start.
  }
}

class SettingsPage extends StatelessWidget {
  const SettingsPage({super.key});
  @override
  Widget build(BuildContext context) {
    final user = patientOf(context).user;
    return AppPage(title: 'Settings and your data', children: [
      Muted('Signed in as ${user['display_name']} (${user['email']}).'),
      Align(alignment: Alignment.centerLeft, child: OutlinedButton.icon(onPressed: () => _signOut(context), icon: const Icon(Icons.logout), label: const Text('Sign out'))),
      const SizedBox(height: 14),
      const _Goals(),
      const _Reminder(),
      const PinSettings(),
      const _TrustedPerson(),
      const _Export(),
      const DataRequestsCard(),
      const DeleteAccountCard(),
    ]);
  }

  Future<void> _signOut(BuildContext context) async {
    final s = patientOf(context);
    final n = await s.store!.outboxCount();
    if (!context.mounted) return;
    if (n == 0) return s.signOut();
    final keep = await showAppDialog<bool>(context, "You have changes that haven't synced", (context) => [
          Text('$n change(s) on this phone have not reached the server yet${s.sync!.online ? '' : ' because you are offline'}.'),
          const SizedBox(height: 12),
          FilledButton(onPressed: () => Navigator.pop(context), child: const Text('Stay signed in')),
          const SizedBox(height: 8),
          OutlinedButton(onPressed: () => Navigator.pop(context, true), child: const Text('Sign out and keep them on this phone')),
          const SizedBox(height: 8),
          OutlinedButton(style: dangerStyle, onPressed: () => Navigator.pop(context, false), child: const Text('Sign out and discard them')),
          const Muted('Kept changes are encrypted, and the key is removed at sign-out. They sync when you sign in again. Another account on this phone cannot read them.', small: true),
        ]);
    if (keep != null) await s.signOut(keep: keep);
  }
}

class _Goals extends StatefulWidget {
  const _Goals();
  @override
  State<_Goals> createState() => _GoalsState();
}

class _GoalsState extends State<_Goals> with ServerActions {
  Set<String>? _goals;
  @override
  Widget build(BuildContext context) {
    final s = patientOf(context);
    final chosen = _goals ??= {...(s.user['goals'] as List).cast()};
    return SectionCard(title: 'Goals', children: [
      const Text('What would you like to work on?'),
      const SizedBox(height: 8),
      Wrap(spacing: 8, children: [for (final g in goals) FilterChip(label: Text(g), selected: chosen.contains(g), onSelected: (on) => setState(() => on ? chosen.add(g) : chosen.remove(g)))]),
      ...messages,
      const SizedBox(height: 8),
      Align(
        alignment: Alignment.centerLeft,
        child: FilledButton(
          onPressed: busy
              ? null
              : () => act(() async {
                    await s.api.call('/goals', method: 'PUT', body: {'goals': chosen.toList()});
                    await s.refresh();
                  }, ok: 'Goals saved. They shape your personalised questions and daily exercise.'),
          child: const Text('Save goals'),
        ),
      ),
    ]);
  }
}

class _Reminder extends StatefulWidget {
  const _Reminder();
  @override
  State<_Reminder> createState() => _ReminderState();
}

class _ReminderState extends State<_Reminder> {
  String? _time;
  bool _loaded = false;
  ({String text, Kind kind})? _msg;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_loaded) return;
    _loaded = true;
    patientOf(context).store?.meta('reminder').then((t) => mounted ? setState(() => _time = t) : null);
  }

  Future<void> _set(String? time) async {
    final s = patientOf(context);
    await s.store!.setMeta('reminder', time);
    s.remind();
    if (mounted) setState(() => (_time = time, _msg = (text: time == null ? 'Reminder turned off.' : 'Reminder set for ${_show(time)} every day, even when the app is closed.', kind: Kind.good)));
  }

  Future<void> _choose() async {
    final [h, m] = (_time ?? '20:00').split(':').map(int.parse).toList();
    final t = await showTimePicker(context: context, initialTime: TimeOfDay(hour: h, minute: m));
    if (t == null || !mounted) return;
    if (await patientOf(context).reminders?.allow() == false) {
      if (mounted) setState(() => _msg = (text: 'Notifications are not allowed for Mindful, so no reminder is set. You can allow them in Android settings.', kind: Kind.warn));
      return;
    }
    await _set('${'${t.hour}'.padLeft(2, '0')}:${'${t.minute}'.padLeft(2, '0')}');
  }

  String _show(String time) => fmtTime('2026-01-01T$time:00');

  @override
  Widget build(BuildContext context) => SectionCard(title: 'Reminders', children: [
        const Text('Notifications always say only “$reminderText”, never anything personal. Android may show them a few minutes late. They stop if you have not opened the app for two weeks.'),
        const SizedBox(height: 8),
        if (_msg != null) AlertBox(_msg!.text, key: ObjectKey(_msg), kind: _msg!.kind, onClose: () => setState(() => _msg = null)),
        Wrapped([
          if (_time != null) Text('Daily at ${_show(_time!)}', style: const TextStyle(fontWeight: FontWeight.w700)),
          OutlinedButton(onPressed: _choose, child: Text(_time == null ? 'Turn on reminder' : 'Change time')),
          if (_time != null) OutlinedButton(onPressed: () => _set(null), child: const Text('Turn off')),
        ]),
      ]);
}

class _TrustedPerson extends StatefulWidget {
  const _TrustedPerson();
  @override
  State<_TrustedPerson> createState() => _TrustedPersonState();
}

class _TrustedPersonState extends State<_TrustedPerson> {
  final _name = TextEditingController(), _phone = TextEditingController();
  Map<String, dynamic>? _saved;
  bool _loaded = false, _tried = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_loaded) return;
    _loaded = true;
    patientOf(context).store?.meta('trusted_contact').then((c) => mounted ? setState(() => _saved = c) : null);
  }

  @override
  void dispose() {
    _name.dispose();
    _phone.dispose();
    super.dispose();
  }

  bool get _nameOk => _name.text.trim().isNotEmpty;
  bool get _phoneOk => RegExp(r'^\+?[\d\s-]{6,20}$').hasMatch(_phone.text.trim());

  Future<void> _set(Map<String, dynamic>? c) async {
    await patientOf(context).store!.setMeta('trusted_contact', c);
    if (mounted) setState(() => _saved = c);
  }

  Future<void> _save() async {
    setState(() => _tried = true);
    if (!_nameOk || !_phoneOk) return;
    await _set({'name': _name.text.trim(), 'phone': _phone.text.trim()});
    _name.clear();
    _phone.clear();
    _tried = false;
  }

  @override
  Widget build(BuildContext context) => SectionCard(title: 'Trusted person', children: [
        const Muted('One tap from the Help page to call someone you chose. Stored encrypted on this phone only, never sent to the server, and the app never contacts them for you.', small: true),
        if (_saved case final c?)
          Wrapped([Text('${c['name']} (${c['phone']})', style: const TextStyle(fontWeight: FontWeight.w700)), const StatusBadge('On your Help page', kind: Kind.good), OutlinedButton(onPressed: () => _set(null), child: const Text('Remove'))])
        else ...[
          Field('Their name', _name, maxLength: 60, error: _tried && !_nameOk ? 'Enter a name.' : null),
          Field('Their phone number', _phone, keyboard: TextInputType.phone, error: _tried && !_phoneOk ? 'Enter a phone number (digits, spaces, dashes, optional +).' : null),
          Align(alignment: Alignment.centerLeft, child: FilledButton(onPressed: _save, child: const Text('Save trusted person'))),
        ],
      ]);
}

class _Export extends StatefulWidget {
  const _Export();
  @override
  State<_Export> createState() => _ExportState();
}

class _ExportState extends State<_Export> with ServerActions {
  Future<void> _share(String type) => act(() async {
        final bytes = await patientOf(context).api.download('/account/export.$type');
        final dir = await Directory(p.join((await getTemporaryDirectory()).path, 'exports')).create(recursive: true);
        final file = await File(p.join(dir.path, 'mindful-export-${todayLocal()}.$type')).writeAsBytes(bytes, flush: true);
        await SharePlus.instance.share(ShareParams(files: [XFile(file.path, mimeType: type == 'pdf' ? 'application/pdf' : 'application/json')]));
      });

  @override
  Widget build(BuildContext context) => SectionCard(title: 'Export your data', children: [
        const Text('Get everything the app holds about you, then choose where to save or send it. The file is not encrypted, so pick a private place.'),
        ...messages,
        Wrapped([
          OutlinedButton(onPressed: busy ? null : () => _share('json'), child: Text(busy ? 'Preparing…' : 'Export as JSON')),
          OutlinedButton(onPressed: busy ? null : () => _share('pdf'), child: const Text('Export as PDF')),
        ]),
      ]);
}
