import 'package:material_ui/material_ui.dart';

import '../core/remote.dart';
import '../core/shared.dart';
import '../core/ui.dart';
import 'widgets.dart';

const _kinds = {'journal': 'Journal entry', 'checkin': 'Check-in', 'habit': 'Habit', 'habit_tick': 'Habit tick', 'activity_log': 'Activity', 'thought_record': 'Guided discovery'};

/// One version of a record in words, for any kind.
String describeVersion(String kind, Map<String, dynamic>? d) {
  if (d == null) return '(deleted)';
  if (d['__delete'] == true) return 'Delete this item';
  return switch (kind) {
    'journal' => '${(d['title'] as String?)?.isNotEmpty == true ? d['title'] : 'Untitled'}\n${d['body']}',
    'checkin' => '${d['day']}: mood ${d['mood']}, energy ${d['energy']}, stress ${d['stress']}, anxiety ${d['anxiety']}, motivation ${d['motivation']}${(d['note'] ?? '') != '' ? ' · "${d['note']}"' : ''}',
    'habit' => '${d['name']}${d['archived'] == true ? ' (archived)' : ''}',
    'habit_tick' => '${d['day']}: ${d['done'] == true ? 'done' : 'not done'}',
    'activity_log' => '${d['day']}: ${activityTitle(d['activity'])}',
    _ => [for (final e in d.entries) if ('${e.value}'.isNotEmpty) '${e.key.replaceAll('_', ' ')}: ${e.value}'].join('\n'),
  };
}

class ConflictsPage extends StatefulWidget {
  const ConflictsPage({super.key});
  @override
  State<ConflictsPage> createState() => _ConflictsPageState();
}

class _ConflictsPageState extends State<ConflictsPage> with ServerActions {
  @override
  Widget build(BuildContext context) => AppPage(title: 'Choose which to keep', children: [
        const Muted('These items were changed on two devices before they could sync. Nothing was thrown away: both versions are kept until you choose.'),
        ...messages,
        SyncBuilder((context, sync) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              if (sync.conflicts.isEmpty) const AlertBox('No conflicts. Everything is in sync.', kind: Kind.good),
              for (final c in sync.conflicts)
                SectionCard(key: ValueKey(c['id']), title: '${_kinds[c['kind']]}: ${c['reason'] == 'deleted_elsewhere' ? 'deleted on another device' : 'edited on two devices'}', children: [
                  _version('Saved on the server', describeVersion(c['kind'], c['server_data'])),
                  _version('From the other device', describeVersion(c['kind'], c['data'])),
                  Wrapped([
                    FilledButton(onPressed: busy ? null : () => act(() => sync.resolve(c['id'], keepMine: false)), child: const Text('Keep server version')),
                    OutlinedButton(
                      onPressed: busy ? null : () => act(() => sync.resolve(c['id'], keepMine: true)),
                      child: Text(c['reason'] == 'deleted_elsewhere' ? "Restore the other device's version" : c['data']?['__delete'] == true ? 'Delete it' : "Keep the other device's version"),
                    ),
                  ]),
                ]),
            ])),
      ]);

  Widget _version(String title, String text) => Padding(
        padding: const EdgeInsets.only(bottom: 10),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(title, style: const TextStyle(fontWeight: FontWeight.w500)), Text(text)]),
      );
}
