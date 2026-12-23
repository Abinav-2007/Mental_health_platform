import 'package:intl/intl.dart';
import 'package:material_ui/material_ui.dart';

import '../core/help.dart';
import '../core/motion.dart';
import '../core/remote.dart';
import '../core/shared.dart';
import '../core/theme.dart';
import '../core/ui.dart';
import 'aquarium.dart';
import 'integrations.dart';
import 'journal.dart';
import 'platform.dart';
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
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              const Icon(Icons.wb_sunny_outlined, size: 16, color: Palette.brand),
              const SizedBox(width: 6),
              Text(DateFormat('EEEE, d MMMM').format(DateTime.now()).toUpperCase(), style: const TextStyle(color: Palette.brand, fontWeight: FontWeight.w700, letterSpacing: 1.2, fontSize: 13)),
            ]),
            const SizedBox(height: 4),
            Semantics(header: true, child: Text('Hello, ${patientOf(context).user['display_name']}.', style: Theme.of(context).textTheme.headlineSmall)),
            const Text('A little care goes a long way.', style: TextStyle(color: Palette.muted)),
          ]),
        ),
        const _Extras(),
        FilledButton(
          style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52), alignment: Alignment.centerLeft, padding: const EdgeInsets.symmetric(horizontal: 18)),
          onPressed: () => push(context, const CheckinPage()),
          child: const Row(children: [Icon(Icons.favorite_border, size: 20), SizedBox(width: 10), Expanded(child: Text('Start a check-in')), Icon(Icons.arrow_forward, size: 20)]),
        ),
        const SizedBox(height: 16),
        const _Quests(),
        const SectionCard(title: 'Little habits', children: [Habits()]),
        const SectionCard(title: "Today's exercise", children: [DailyExercise()]),
        LinkTile(title: 'Write in your journal', icon: Icons.edit_note, onTap: () => push(context, const JournalEditor())),
        const _Thought(),
      ]);
}

class CheckinPage extends StatelessWidget {
  const CheckinPage({super.key});
  @override
  Widget build(BuildContext context) => const AppPage(title: 'Daily check-in', children: [CheckinForm()]);
}

/// Hard-day message and the aquarium, which stays out of the way on a hard day: no coins or fish then.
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
        if (d['hard_today'] != true) AquariumCard(version: sync.version),
      ]));
}

class _Thought extends StatelessWidget {
  const _Thought();
  @override
  Widget build(BuildContext context) => SyncBuilder((context, sync) => Remote('/dashboard?today=${todayLocal()}', cacheKey: 'dashboard', version: sync.version, quiet: true, builder: (context, d, remote) => [
        if (d['quote'] != null) Quote(d['quote']),
      ]));
}

/// Three small things a day, each worth coins, and the week so far. Read from this device, so it works offline.
class _Quests extends StatelessWidget {
  const _Quests();
  @override
  Widget build(BuildContext context) {
    final today = todayLocal();
    final now = DateTime.now();
    final monday = DateTime(now.year, now.month, now.day - (now.weekday - 1));
    final week = [for (var i = 0; i < 7; i++) DateFormat('yyyy-MM-dd').format(monday.add(Duration(days: i)))];
    final user = patientOf(context).user['id'];
    return Local((store) async {
      // Check-in ids are fixed per day, so the week is 7 reads instead of decrypting every check-in.
      final checkins = {for (final d in week) if (await store.get(checkinId(user, d)) != null) d};
      final active = (await store.all('activity_log')).any((l) => l.data['day'] == today);
      final ticked = (await store.all('habit_tick')).any((t) => t.data['day'] == today && t.data['done'] == true);
      return (checkins, active, ticked);
    }, (context, v) {
      final (checkins, active, ticked) = v;
      final quests = [
        (Icons.sentiment_satisfied_outlined, 'Check in with yourself', 10, checkins.contains(today)),
        (Icons.air, 'Do one mindful activity', 10, active),
        (Icons.check_box_outlined, 'Tick off a habit', 5, ticked),
      ];
      final done = quests.where((q) => q.$4).length;
      return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        _Heading('Daily quests', trailing: StatusBadge('$done of 3 done', kind: done == 3 ? Kind.good : Kind.neutral)),
        SectionCard(children: [
          for (final (i, (icon, label, coins, isDone)) in quests.indexed) ...[
            if (i > 0) const Divider(height: 16),
            Semantics(
              label: '$label, $coins coins, ${isDone ? 'done' : 'not done yet'}',
              excludeSemantics: true,
              child: Row(children: [
                Container(
                  width: 40,
                  height: 40,
                  decoration: BoxDecoration(color: isDone ? Palette.okBg : Palette.brandSoft, borderRadius: BorderRadius.circular(10)),
                  child: Icon(isDone ? Icons.check : icon, color: Palette.brand, size: 20),
                ),
                const SizedBox(width: 12),
                Expanded(child: Text(label, style: TextStyle(fontWeight: FontWeight.w600, decoration: isDone ? TextDecoration.lineThrough : null))),
                const Icon(Icons.monetization_on_outlined, size: 14, color: Palette.muted),
                Text(' +$coins', style: const TextStyle(color: Palette.muted, fontWeight: FontWeight.w600)),
              ]),
            ),
          ],
        ]),
        const _Heading('Weekly path', trailing: Text('At your pace', style: TextStyle(color: Palette.muted))),
        SectionCard(children: [
          Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
            for (final d in week)
              Semantics(
                label: '${DateFormat('EEEE').format(DateTime.parse(d))}: ${checkins.contains(d) ? 'checked in' : d == today ? 'today' : 'no check-in'}',
                excludeSemantics: true,
                child: Column(children: [
                  Container(
                    width: 32,
                    height: 32,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: checkins.contains(d) ? Palette.brand : Palette.bg,
                      border: Border.all(color: d == today ? Palette.brand : Palette.line, width: d == today ? 2 : 1),
                    ),
                    child: checkins.contains(d) ? const Icon(Icons.check, color: Colors.white, size: 18) : null,
                  ),
                  const SizedBox(height: 4),
                  Text(DateFormat('E').format(DateTime.parse(d)).substring(0, 1), style: const TextStyle(fontSize: 12, color: Palette.muted)),
                ]),
              ),
          ]),
        ]),
      ]);
    });
  }
}

class _Heading extends StatelessWidget {
  const _Heading(this.title, {this.trailing});
  final String title;
  final Widget? trailing;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: 8, top: 2),
        child: Row(children: [Expanded(child: H2(title)), ?trailing]),
      );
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
  final _hours = TextEditingController();
  String? _hoursFrom; // 'watch' while the hours are what the watch said
  int _page = 0;
  final _v = <String, int?>{};
  final _answers = <String, int>{};
  final _suppressed = <String>{};
  bool _loaded = false, _existing = false, _tried = false, _risk = false;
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
    _hours.dispose();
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
      if (r.data['sleep_hours'] != null) _hours.text = '${r.data['sleep_hours']}';
      _hoursFrom = r.data['sleep_source'];
      for (final p in r.data['personalised'] ?? []) {
        _answers[p['question_id']] = p['answer'];
      }
    });
  }

  bool get _coreDone => _core.every((c) => _v[c.$1] != null);

  Future<void> _next() async {
    setState(() => _tried = true);
    if (!_coreDone) {
      setState(() => _msg = (text: 'Please answer the five core questions. Everything else is optional.', kind: Kind.bad));
      return;
    }
    setState(() {
      _page = 1;
      _msg = null;
    });
    // Sleep comes from the watch when one is connected and nothing was typed yet.
    if (_hours.text.isEmpty && (await integrations(context))['watch'] == true) {
      final h = await lastNightSleep();
      if (h != null && mounted && _hours.text.isEmpty) {
        setState(() {
          _hours.text = '$h';
          _hoursFrom = 'watch';
        });
      }
    }
  }

  double? get _hoursValue => double.tryParse(_hours.text.trim().replaceAll(',', '.'));
  String? get _hoursError => _hours.text.trim().isEmpty || (_hoursValue != null && _hoursValue! >= 0 && _hoursValue! <= 24) ? null : 'Enter hours between 0 and 24, like 7.5';

  Future<void> _submit() async {
    setState(() => _tried = true);
    if (!_coreDone) {
      setState(() => _msg = (text: 'Please answer the five core questions. Everything else is optional.', kind: Kind.bad));
      return;
    }
    if (_hoursError != null) return;
    final sync = patientOf(context).sync!;
    await sync.write('checkin', _id, {
      'day': _today,
      for (final c in _core) c.$1: _v[c.$1],
      'sleep': _v['sleep'],
      'social': _v['social'],
      'sleep_hours': _hours.text.trim().isEmpty ? null : _hoursValue,
      'sleep_source': _hours.text.trim().isEmpty ? null : _hoursFrom ?? 'manual',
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
        Semantics(
          label: 'Step ${_page + 1} of 2',
          excludeSemantics: true,
          child: Row(children: [
            Flexible(flex: 3, child: Text('Step ${_page + 1} of 2 · ${_page == 0 ? 'How you feel' : 'Sleep and more'}', style: const TextStyle(color: Palette.brand, fontWeight: FontWeight.w700))),
            const SizedBox(width: 12),
            Expanded(flex: 2, child: ClipRRect(borderRadius: BorderRadius.circular(4), child: LinearProgressIndicator(value: (_page + 1) / 2, minHeight: 6, backgroundColor: Palette.brandSoft))),
          ]),
        ),
        const SizedBox(height: 12),
        Swap(
          child: _page == 0
              ? Column(key: const ValueKey(0), crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  for (final (k, l, lo, hi) in _core)
                    ScaleInput(l, value: _v[k], low: lo, high: hi, optional: false, error: _tried && _v[k] == null ? 'Choose a number for ${l.toLowerCase()}' : null, onChanged: (n) => setState(() => _v[k] = n)),
                  const SizedBox(height: 8),
                  FilledButton(onPressed: _next, child: const Text('Next')),
                ])
              : Column(key: const ValueKey(1), crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  const Muted('Everything on this page is optional.'),
                  Field('Hours slept last night', _hours,
                      error: _tried ? _hoursError : null,
                      hint: _hoursFrom == 'watch' ? 'Filled in from your smartwatch. You can change it.' : 'Type it in, or connect a smartwatch in Settings > Integrations to fill it in.',
                      keyboard: const TextInputType.numberWithOptions(decimal: true),
                      onChanged: (_) => setState(() => _hoursFrom = null)),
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
                  const SizedBox(height: 8),
                  FilledButton(onPressed: _submit, child: Text(_existing ? 'Update check-in' : 'Save check-in')),
                  const SizedBox(height: 8),
                  OutlinedButton(onPressed: () => setState(() => _page = 0), child: const Text('Back')),
                ]),
        ),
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
