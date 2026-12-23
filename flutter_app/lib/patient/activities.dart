import 'dart:async';
import 'dart:math';

import 'package:clock/clock.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../core/motion.dart';
import '../core/shared.dart';
import '../core/theme.dart';
import '../core/ui.dart';
import 'reflect.dart';
import 'sounds.dart';
import 'sync.dart';
import 'widgets.dart';

IconData activityIcon(String k) => const {'breathing': Icons.air, 'sounds': Icons.graphic_eq, 'focus_game': Icons.grid_view, 'thought_record': Icons.psychology_outlined, 'yoga': Icons.spa_outlined}[k] ?? Icons.self_improvement;

const _pages = <String, Widget>{'breathing': BreathingPage(), 'sounds': SoundsPage(), 'focus_game': FocusGamePage(), 'thought_record': ThoughtRecordPage(), 'yoga': YogaPage()};

/// The daily exercise has no page of its own; it lives on Today.
void openActivity(BuildContext context, String key, {required VoidCallback onToday}) {
  final page = _pages[key];
  if (page != null) return push(context, page);
  Navigator.of(context).popUntil((r) => r.isFirst);
  onToday();
}

class ActivitiesPage extends StatelessWidget {
  const ActivitiesPage({super.key, required this.onToday});
  final VoidCallback onToday;
  @override
  Widget build(BuildContext context) => PageBody(children: [
        const Muted('Short activities to pause and reset. They are not treatments.'),
        const SizedBox(height: 4),
        for (final k in [..._pages.keys, 'exercise']) LinkTile(title: activityTitle(k), subtitle: activityBlurb(k), icon: activityIcon(k), onTap: () => openActivity(context, k, onToday: onToday)),
      ]);
}

/// Logs an activity with optional before and after mood taps (N09). The "after" tap updates the same log.
mixin ActivityLog<T extends StatefulWidget> on State<T> {
  late SyncEngine _sync;
  int? _before, _after;
  ({String id, Map<String, dynamic> data})? _logged;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _sync = patientOf(context).sync!;
  }

  Future<void> logActivity(String activity, num seconds) async {
    final entry = (id: newId(), data: {'activity': activity, 'day': todayLocal(), 'duration_s': seconds.round(), 'exercise_id': null, 'before': _before, 'after': null});
    await _sync.write('activity_log', entry.id, entry.data);
    if (mounted) {
      setState(() {
        _logged = entry;
        _after = null;
      });
    }
  }

  void resetTaps() => setState(() {
        _logged = null;
        _before = _after = null;
      });

  Widget get moodTaps {
    final logged = _logged;
    return SectionCard(children: [
      if (logged == null)
        ScaleInput('How do you feel right now?', value: _before, low: 'Very low', high: 'Very good', onChanged: (n) => setState(() => _before = n))
      else
        ScaleInput('And how do you feel now?', value: _after, low: 'Very low', high: 'Very good', onChanged: (n) {
          setState(() => _after = n);
          _sync.write('activity_log', logged.id, {...logged.data, 'after': n});
        }),
      const Muted('Your taps feed "What helps me" on the dashboard.', small: true),
    ]);
  }
}

const breathPatterns = {
  '4-6': ('In 4, out 6 (calming)', [4, 0, 6, 0]),
  '4-4-4-4': ('Box: 4-4-4-4', [4, 4, 4, 4]),
  '4-7-8': ('4-7-8', [4, 7, 8, 0]),
};
const _phases = ['Breathe in', 'Hold', 'Breathe out', 'Hold'];

/// Phase and countdown after [elapsed] whole seconds. Derived from the clock, so a paused timer cannot drift.
({int phase, int count}) breathAt(List<int> pattern, int elapsed) {
  var t = elapsed % pattern.fold<int>(0, (a, b) => a + b);
  for (var p = 0; ; p++) {
    if (t < pattern[p]) return (phase: p, count: pattern[p] - t);
    t -= pattern[p];
  }
}

class BreathingPage extends StatefulWidget {
  const BreathingPage({super.key});
  @override
  State<BreathingPage> createState() => _BreathingPageState();
}

class _BreathingPageState extends State<BreathingPage> with ActivityLog {
  String _pattern = '4-6';
  int _minutes = 2, _elapsed = 0;
  bool _vibrate = false;
  bool? _circle;
  String? _done;
  DateTime _started = clock.now();
  Timer? _timer;

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  void _start() {
    if (_logged != null) resetTaps(); // a new round; otherwise keep the "before" tap just given
    setState(() {
      _done = null;
      _elapsed = 0;
      _started = clock.now();
      _timer = Timer.periodic(const Duration(seconds: 1), (_) => _tick());
    });
    if (_vibrate) HapticFeedback.vibrate();
  }

  void _tick() {
    final seq = breathPatterns[_pattern]!.$2;
    final was = breathAt(seq, _elapsed).phase;
    final now = clock.now().difference(_started).inSeconds;
    if (now >= _minutes * 60) {
      _finish();
      return;
    }
    setState(() => _elapsed = now);
    if (_vibrate && breathAt(seq, now).phase != was) HapticFeedback.vibrate();
  }

  Future<void> _finish() async {
    _timer?.cancel();
    final secs = min(clock.now().difference(_started).inSeconds, _minutes * 60);
    setState(() => _timer = null);
    if (secs < 20) return;
    await logActivity('breathing', secs);
    if (mounted) setState(() => _done = 'Nice. You breathed for ${(secs / 60 * 10).round() / 10} minutes. Logged to your activities.');
  }

  @override
  Widget build(BuildContext context) {
    final circle = _circle ?? !reduceMotion(context);
    return AppPage(title: 'Paced breathing', children: [
      if (_done != null) AlertBox(_done!, kind: Kind.good, onClose: () => setState(() => _done = null)),
      SectionCard(children: [Swap(child: _timer == null ? _setup(circle) : _session(circle))]),
      if (_timer == null) moodTaps,
    ]);
  }

  Widget _setup(bool circle) => Column(key: const ValueKey('setup'), crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Select('Pattern', value: _pattern, options: {for (final e in breathPatterns.entries) e.key: e.value.$1}, onChanged: (v) => setState(() => _pattern = v)),
        Select('Length', value: _minutes, options: {for (final m in [1, 2, 3, 5]) m: '$m minute${m > 1 ? 's' : ''}'}, onChanged: (v) => setState(() => _minutes = v)),
        Check('Show moving circle', circle, (v) => setState(() => _circle = v)),
        Check('Vibrate on each phase', _vibrate, (v) => setState(() => _vibrate = v)),
        const SizedBox(height: 8),
        FilledButton(onPressed: _start, child: const Text('Start')),
      ]);

  Widget _session(bool circle) {
    final seq = breathPatterns[_pattern]!.$2;
    final (:phase, :count) = breathAt(seq, _elapsed);
    final left = _minutes * 60 - _elapsed;
    return Column(key: const ValueKey('session'), children: [
      if (circle) _BreathCircle(big: phase < 2, seconds: seq[phase]),
      const SizedBox(height: 12),
      // Announced once per phase; the ticking number is visual only.
      Semantics(liveRegion: true, label: '${_phases[phase]} for ${seq[phase]}', excludeSemantics: true, child: Text('${_phases[phase]} · $count', style: Theme.of(context).textTheme.headlineSmall)),
      Muted('${left ~/ 60}:${'${left % 60}'.padLeft(2, '0')} left'),
      const SizedBox(height: 8),
      OutlinedButton(onPressed: _finish, child: const Text('Stop')),
    ]);
  }
}

/// Starts small so the first breath in visibly grows. Moves only when the person has chosen to see it.
class _BreathCircle extends StatefulWidget {
  const _BreathCircle({required this.big, required this.seconds});
  final bool big;
  final int seconds;
  @override
  State<_BreathCircle> createState() => _BreathCircleState();
}

class _BreathCircleState extends State<_BreathCircle> {
  bool _shown = false;
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => mounted ? setState(() => _shown = true) : null);
  }

  @override
  Widget build(BuildContext context) => ExcludeSemantics(
        child: SizedBox.square(
          dimension: 220,
          child: AnimatedScale(
            scale: _shown && widget.big ? 1 : 0.45,
            duration: Duration(seconds: widget.seconds),
            curve: Curves.easeInOutSine,
            child: const DecoratedBox(
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                gradient: RadialGradient(colors: [Color(0xFF7FB8A4), Palette.brand]),
                boxShadow: [BoxShadow(color: Color(0x552F6F5E), blurRadius: 32, spreadRadius: 6)],
              ),
            ),
          ),
        ),
      );
}

const _faces = [('sun', Icons.sunny), ('moon', Icons.dark_mode), ('flower', Icons.local_florist), ('tree', Icons.park), ('star', Icons.star), ('snowflake', Icons.ac_unit)];

/// Memory-game rules, without any UI.
class PairsGame {
  PairsGame([Random? random]) : cards = [for (var i = 0; i < 12; i++) i ~/ 2]..shuffle(random);

  /// Face number of each card.
  final List<int> cards;
  final matched = <int>{};
  final open = <int>[];
  int moves = 0;
  bool get won => matched.length == cards.length;
  bool faceUp(int i) => open.contains(i) || matched.contains(i);

  /// Turns a card. Returns true for a match, false for a mismatch (call [cover] after a pause), null otherwise.
  bool? flip(int i) {
    if (open.length == 2 || faceUp(i)) return null;
    open.add(i);
    if (open.length < 2) return null;
    moves++;
    if (cards[open[0]] != cards[open[1]]) return false;
    matched.addAll(open);
    open.clear();
    return true;
  }

  void cover() => open.clear();
}

class FocusGamePage extends StatefulWidget {
  const FocusGamePage({super.key});
  @override
  State<FocusGamePage> createState() => _FocusGamePageState();
}

class _FocusGamePageState extends State<FocusGamePage> with ActivityLog {
  var _game = PairsGame();
  DateTime _started = clock.now();
  String _msg = '';
  Timer? _cover;

  @override
  void dispose() {
    _cover?.cancel();
    super.dispose();
  }

  void _flip(int i) {
    final game = _game;
    setState(() {
      final match = game.flip(i);
      if (match == null) return;
      _msg = game.won ? 'All pairs found in ${game.moves} moves. Logged to your activities.' : match ? 'Match!' : 'Not a match.';
      if (!match) _cover = Timer(const Duration(milliseconds: 900), () => setState(game.cover));
    });
    if (game.won) logActivity('focus_game', clock.now().difference(_started).inSeconds);
  }

  void _again() {
    _cover?.cancel();
    resetTaps();
    setState(() {
      _game = PairsGame();
      _started = clock.now();
      _msg = '';
    });
  }

  @override
  Widget build(BuildContext context) => AppPage(title: 'Focus break', children: [
        const Muted('Find the matching pairs. A short pause for your mind; not a treatment.'),
        SizedBox(height: 32, child: Center(child: Semantics(liveRegion: true, child: Text(_msg, style: const TextStyle(fontWeight: FontWeight.w500))))),
        GridView.count(
          crossAxisCount: 4,
          mainAxisSpacing: 10,
          crossAxisSpacing: 10,
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          children: [for (var i = 0; i < _game.cards.length; i++) _Card(number: i + 1, face: _faces[_game.cards[i]], up: _game.faceUp(i), matched: _game.matched.contains(i), onTap: () => _flip(i))],
        ),
        const SizedBox(height: 14),
        Align(alignment: Alignment.centerLeft, child: OutlinedButton(onPressed: _again, child: const Text('New game'))),
        const SizedBox(height: 14),
        moodTaps,
      ]);
}

class _Card extends StatelessWidget {
  const _Card({required this.number, required this.face, required this.up, required this.matched, required this.onTap});
  final int number;
  final (String, IconData) face;
  final bool up, matched;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => Semantics(
        button: true,
        label: up ? 'Card $number: ${face.$1}${matched ? ', matched' : ''}' : 'Card $number, face down',
        excludeSemantics: true,
        onTap: up ? null : onTap,
        child: TweenAnimationBuilder(
          tween: Tween<double>(end: up ? 1 : 0),
          duration: motion(context, 320),
          curve: Curves.easeInOut,
          builder: (context, t, _) => Transform(
            alignment: Alignment.center,
            // Past half way the back is mirrored, so the turn runs on from the other side.
            transform: Matrix4.identity()
              ..setEntry(3, 2, 0.0015)
              ..rotateY(t < 0.5 ? t * pi : (t - 1) * pi),
            child: Material(
              color: t < 0.5 ? Palette.brand : matched ? Palette.brandSoft : Palette.card,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14), side: BorderSide(color: t < 0.5 ? Palette.brand : Palette.line)),
              child: InkWell(
                borderRadius: BorderRadius.circular(14),
                onTap: up ? null : onTap,
                child: Icon(t < 0.5 ? Icons.question_mark : face.$2, size: 32, color: t < 0.5 ? Colors.white : Palette.brand),
              ),
            ),
          ),
        ),
      );
}

const _worksheet = [
  ('situation', '1. Situation: what happened?', 'Describe the situation.'),
  ('thought', '2. Thought: what went through your mind?', 'Write the thought.'),
  ('evidence_for', '3. Evidence for the thought', null),
  ('evidence_against', '4. Evidence against the thought', null),
  ('alternative', '5. An alternative, balanced view', null),
];

class ThoughtRecordPage extends StatefulWidget {
  const ThoughtRecordPage({super.key});
  @override
  State<ThoughtRecordPage> createState() => _ThoughtRecordPageState();
}

class _ThoughtRecordPageState extends State<ThoughtRecordPage> with ActivityLog {
  final _f = {for (final w in _worksheet) w.$1: TextEditingController()};
  bool _tried = false;
  String? _msg;

  @override
  void dispose() {
    for (final c in _f.values) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _save() async {
    setState(() => _tried = true);
    if (_worksheet.any((w) => w.$3 != null && _f[w.$1]!.text.trim().isEmpty)) return;
    await _sync.write('thought_record', newId(), {'day': todayLocal(), for (final e in _f.entries) e.key: e.value.text.trim()});
    await logActivity('thought_record', 0);
    if (!mounted) return;
    setState(() {
      for (final c in _f.values) {
        c.clear();
      }
      _tried = false;
      _msg = savedText(_sync, 'Saved privately');
    });
  }

  @override
  Widget build(BuildContext context) => AppPage(title: 'Guided discovery', children: [
        const AlertBox('A structured worksheet to look at a thought from different angles. It is not therapy, and its wording has not yet been reviewed by a qualified professional.'),
        SectionCard(children: [
          for (final (key, label, required) in _worksheet)
            Field(label, _f[key]!, lines: 2, maxLength: 2000, error: _tried && required != null && _f[key]!.text.trim().isEmpty ? required : null, onChanged: (_) => setState(() {})),
          const SizedBox(height: 8),
          FilledButton(onPressed: _save, child: const Text('Save worksheet')),
        ]),
        if (_msg != null) AlertBox(_msg!, kind: Kind.good, onClose: () => setState(() => _msg = null)),
        moodTaps,
        SectionCard(title: 'Earlier worksheets', children: [
          Local((store) async => (await store.all('thought_record'))..sort((a, b) => (b.data['day'] as String).compareTo(a.data['day'])), (context, records) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                if (records.isEmpty) const Muted('None yet.'),
                for (final r in records)
                  ExpansionTile(
                    key: ValueKey(r.id),
                    tilePadding: EdgeInsets.zero,
                    shape: const Border(),
                    title: Text('${fmtDate(r.data['day'])}: ${r.data['situation']}', maxLines: 2, overflow: TextOverflow.ellipsis),
                    expandedCrossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      for (final (label, key) in [('Thought', 'thought'), ('For', 'evidence_for'), ('Against', 'evidence_against'), ('Alternative', 'alternative')])
                        Padding(
                          padding: const EdgeInsets.only(bottom: 6),
                          child: Text.rich(TextSpan(text: '$label: ', style: const TextStyle(fontWeight: FontWeight.w700), children: [TextSpan(text: (r.data[key] ?? '') == '' ? '—' : r.data[key], style: const TextStyle(fontWeight: FontWeight.w400))])),
                        ),
                      OutlinedButton(style: dangerStyle, onPressed: () => _sync.remove('thought_record', r.id), child: const Text('Delete')),
                    ],
                  ),
              ])),
        ]),
      ]);
}
