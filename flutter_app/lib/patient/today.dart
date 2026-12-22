import 'package:material_ui/material_ui.dart';

import '../core/help.dart';
import '../core/motion.dart';
import '../core/remote.dart';
import '../core/shared.dart';
import '../core/theme.dart';
import '../core/ui.dart';
import 'journal.dart';
import 'widgets.dart';

const _core = [
  ('mood', 'Mood', 'Very low', 'Very good'),
  ('energy', 'Energy', 'Drained', 'Energetic'),
  ('stress', 'Stress', 'None', 'Very high'),
  ('anxiety', 'Anxiety', 'None', 'Very high'),
  ('motivation', 'Motivation', 'None', 'Very high'),
];

class TodayPage extends StatelessWidget {
  const TodayPage({super.key});
  @override
  Widget build(BuildContext context) => PageBody(children: [
        Padding(
          padding: const EdgeInsets.only(bottom: 12, top: 4),
          child: Semantics(header: true, child: Text('Hello, ${patientOf(context).user['display_name']}.', style: Theme.of(context).textTheme.headlineSmall)),
        ),
        const _Extras(),
        const SectionCard(title: 'Daily check-in', children: [CheckinForm()]),
        const SectionCard(title: "Today's exercise", children: [DailyExercise()]),
        const SectionCard(title: 'Habits', children: [Habits()]),
        LinkTile(title: 'Write in your journal', icon: Icons.edit_note, onTap: () => push(context, const JournalEditor())),
      ]);
}

class _Extras extends StatelessWidget {
  const _Extras();
  @override
  Widget build(BuildContext context) => SyncBuilder((context, sync) => Remote('/dashboard?today=${todayLocal()}', cacheKey: 'dashboard', version: sync.version, quiet: true, builder: (context, d, remote) => [
        if (d['sustained_low'] == true && remote.fromToday)
          SectionCard(title: 'The last few days have looked hard', color: const Color(0xFFFFFBEA), children: [
            const Text("You've checked in with the lowest mood for several days in a row. That sounds heavy. Talking to someone can help. Nobody has been alerted; this message is only for you."),
            const SizedBox(height: 10),
            FilledButton(style: FilledButton.styleFrom(backgroundColor: Palette.help), onPressed: () => push(context, const HelpPage()), child: const Text('See who you can contact')),
          ]),
        if (d['quote'] != null) Quote(d['quote']),
      ]));
}

class Quote extends StatelessWidget {
  const Quote(this.quote, {super.key});
  final Map<String, dynamic> quote;
  @override
  Widget build(BuildContext context) => Container(
        margin: const EdgeInsets.only(bottom: 14),
        padding: const EdgeInsets.fromLTRB(16, 10, 16, 10),
        decoration: const BoxDecoration(color: Palette.brandSoft, borderRadius: BorderRadius.all(Radius.circular(16))),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('“${quote['text']}”', style: const TextStyle(fontSize: 16, fontStyle: FontStyle.italic)),
          if (quote['source'] != null) Text(quote['source'], style: const TextStyle(fontSize: 13, color: Palette.muted)),
        ]),
      );
}

class CheckinForm extends StatefulWidget {
  const CheckinForm({super.key});
  @override
  State<CheckinForm> createState() => _CheckinFormState();
}

class _CheckinFormState extends State<CheckinForm> {
  final _today = todayLocal();
  final _note = TextEditingController();
  final _v = <String, int?>{};
  final _answers = <String, int>{};
  final _suppressed = <String>{};
  bool _loaded = false, _existing = false, _more = false, _tried = false, _risk = false;
  ({String text, Kind kind})? _msg;

  String get _id => checkinId(patientOf(context).user['id'], _today);

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_loaded) return;
    _loaded = true;
    final sync = patientOf(context).sync!;
    sync.addListener(_load);
    _dispose = () => sync.removeListener(_load);
    _load();
  }

  VoidCallback? _dispose;
  @override
  void dispose() {
    _dispose?.call();
    _note.dispose();
    super.dispose();
  }

  /// Fills the form from today's saved check-in, unless the person has started answering.
  Future<void> _load() async {
    final store = patientOf(context).store;
    if (_existing || _v.isNotEmpty || store == null) return;
    final r = await store.get(_id);
    if (r == null || !mounted || _existing || _v.isNotEmpty) return;
    setState(() {
      _existing = true;
      for (final k in ['mood', 'energy', 'stress', 'anxiety', 'motivation', 'sleep', 'social']) {
        _v[k] = r.data[k];
      }
      _note.text = r.data['note'] ?? '';
      for (final p in r.data['personalised'] ?? []) {
        _answers[p['question_id']] = p['answer'];
      }
    });
  }

  Future<void> _submit() async {
    setState(() => _tried = true);
    if (_core.any((c) => _v[c.$1] == null)) {
      setState(() => _msg = (text: 'Please answer the five core questions. Everything else is optional.', kind: Kind.bad));
      return;
    }
    final sync = patientOf(context).sync!;
    await sync.write('checkin', _id, {
      'day': _today,
      for (final c in _core) c.$1: _v[c.$1],
      'sleep': _v['sleep'],
      'social': _v['social'],
      'note': _note.text.trim(),
      'personalised': [for (final a in _answers.entries.take(5)) {'question_id': a.key, 'answer': a.value}],
    });
    if (!mounted) return;
    setState(() {
      _existing = true;
      _risk = checkRisk(_note.text);
      _msg = (text: savedText(sync, 'Check-in saved'), kind: Kind.good);
    });
  }

  Future<void> _suppress(String id) async {
    setState(() {
      _suppressed.add(id);
      _answers.remove(id);
    });
    await patientOf(context).api.call('/checkin/questions/$id/suppress', method: 'POST').then((_) {}, onError: (Object e) {
      if (mounted) {
        setState(() {
          _suppressed.remove(id);
          _msg = (text: '$e', kind: Kind.bad);
        });
      }
    });
  }

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (_existing) const Muted('You already checked in today. You can update it.'),
        for (final (k, l, lo, hi) in _core)
          ScaleInput(l, value: _v[k], low: lo, high: hi, optional: false, error: _tried && _v[k] == null ? 'Choose a number for ${l.toLowerCase()}' : null, onChanged: (n) => setState(() => _v[k] = n)),
        Align(
          alignment: Alignment.centerLeft,
          child: TextButton.icon(
            onPressed: () => setState(() => _more = !_more),
            icon: AnimatedRotation(turns: _more ? 0.5 : 0, duration: motion(context), child: const Icon(Icons.expand_more)),
            label: Text(_more ? 'Hide optional questions' : 'Add more (optional)'),
          ),
        ),
        EaseSize(
          child: !_more
              ? const SizedBox(width: double.infinity)
              : Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  ScaleInput('Sleep quality', value: _v['sleep'], low: 'Poor', high: 'Great', onChanged: (n) => setState(() => _v['sleep'] = n)),
                  ScaleInput('Social contact', value: _v['social'], low: 'None', high: 'Plenty', onChanged: (n) => setState(() => _v['social'] = n)),
                  Field('One line about today (optional)', _note, maxLength: 280),
                  const H2('Questions for you'),
                  Remote('/checkin/questions?today=$_today&hour=${DateTime.now().hour}', offline: 'Personalised questions need a connection. The core check-in works offline.', builder: (context, d, _) {
                    final qs = (d['questions'] as List).where((q) => !_suppressed.contains(q['id']));
                    return [
                      if (d['notice'] != null) AlertBox(d['notice'], kind: Kind.warn),
                      if (qs.isEmpty) const Muted('No personalised questions today. Set goals in Settings to get some.'),
                      for (final q in qs) ...[
                        ScaleInput(q['text'], value: _answers[q['id']], low: 'Not at all', high: 'Very', onChanged: (n) => setState(() => _answers[q['id']] = n)),
                        Align(alignment: Alignment.centerRight, child: TextButton(onPressed: () => _suppress(q['id']), child: const Text("Don't ask me this again"))),
                      ],
                    ];
                  }),
                ]),
        ),
        const SizedBox(height: 8),
        FilledButton(onPressed: _submit, child: Text(_existing ? 'Update check-in' : 'Save check-in')),
        const SizedBox(height: 8),
        if (_msg != null) AlertBox(_msg!.text, key: ObjectKey(_msg), kind: _msg!.kind, onClose: () => setState(() => _msg = null)),
        if (_risk) const HelpCard(),
        const Muted('Skipping a day is fine. Missing days stay missing; nothing is filled in for you.', small: true),
      ]);
}

class Habits extends StatefulWidget {
  const Habits({super.key});
  @override
  State<Habits> createState() => _HabitsState();
}

class _HabitsState extends State<Habits> {
  final _name = TextEditingController();
  String? _error;

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final today = todayLocal();
    final s = patientOf(context);
    return Local((store) async => (
          (await store.all('habit')).where((h) => h.data['archived'] != true).toList(),
          {for (final t in await store.all('habit_tick')) if (t.data['day'] == today && t.data['done'] == true) t.data['habit_id']},
        ), (context, v) {
      final (habits, ticked) = v;
      return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (habits.isEmpty) const Muted("No habits yet. Add up to three small things you'd like to do most days."),
        for (final h in habits)
          Row(children: [
            Expanded(
              child: Check(h.data['name'], ticked.contains(h.id), (on) => s.sync!.write('habit_tick', habitTickId(s.user['id'], h.id, today), {'habit_id': h.id, 'day': today, 'done': on})),
            ),
            IconButton(onPressed: () => s.sync!.write('habit', h.id, {...h.data, 'archived': true}), icon: const Icon(Icons.archive_outlined), tooltip: 'Archive habit ${h.data['name']}'),
          ]),
        if (habits.length < 3) ...[
          Field('New habit', _name, error: _error, maxLength: 60, onSubmit: _add),
          Align(alignment: Alignment.centerLeft, child: OutlinedButton(onPressed: _add, child: const Text('Add habit'))),
        ],
      ]);
    });
  }

  Future<void> _add() async {
    final name = _name.text.trim();
    setState(() => _error = name.isEmpty ? 'Name the habit.' : null);
    if (name.isEmpty) return;
    _name.clear();
    await patientOf(context).sync!.write('habit', newId(), {'name': name, 'archived': false});
  }
}

class DailyExercise extends StatefulWidget {
  const DailyExercise({super.key});
  @override
  State<DailyExercise> createState() => _DailyExerciseState();
}

class _DailyExerciseState extends State<DailyExercise> {
  String? _habit;

  @override
  Widget build(BuildContext context) {
    final today = todayLocal();
    return Remote('/exercise/today?today=$today&hour=${DateTime.now().hour}', cacheKey: 'exercise', offline: "Today's exercise loads when you're online. Activities and your journal work offline.", builder: (context, d, remote) {
      final ex = d['exercise'];
      if (ex == null) return const [Muted('No exercises in the library yet.')];
      return [
        if (d['notice'] != null) AlertBox(d['notice'], kind: Kind.warn),
        Text(ex['title'], style: const TextStyle(fontWeight: FontWeight.w700)),
        const SizedBox(height: 4),
        Text(ex['text']),
        if (d['source'] == 'ai') const Muted('Wording tailored by AI.', small: true),
        const SizedBox(height: 8),
        Local((store) async => (
              (await store.all('activity_log')).any((l) => l.data['day'] == today && l.data['activity'] == 'exercise'),
              {for (final h in await store.all('habit')) if (h.data['archived'] != true) h.id: h.data['name'] as String},
            ), (context, v) {
          final (logged, habits) = v;
          final done = logged || (d['done_today'] == true && remote.fromToday);
          return Swap(
            child: done
                ? const Align(key: ValueKey('done'), alignment: Alignment.centerLeft, child: StatusBadge('Done today', kind: Kind.good))
                : Column(key: const ValueKey('todo'), crossAxisAlignment: CrossAxisAlignment.start, children: [
                    if (habits.isNotEmpty) Select<String?>('Also tick a habit (optional)', value: habits.containsKey(_habit) ? _habit : null, options: {null: 'No habit', ...habits}, onChanged: (h) => setState(() => _habit = h)),
                    OutlinedButton(onPressed: () => _complete(ex['id'], today), child: const Text('Mark as done')),
                  ]),
          );
        }),
      ];
    });
  }

  Future<void> _complete(String id, String today) async {
    final s = patientOf(context);
    final habit = _habit;
    await s.sync!.write('activity_log', newId(), {'activity': 'exercise', 'day': today, 'duration_s': 0, 'exercise_id': id});
    if (habit != null) await s.sync?.write('habit_tick', habitTickId(s.user['id'], habit, today), {'habit_id': habit, 'day': today, 'done': true});
  }
}
