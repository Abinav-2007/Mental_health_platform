import 'package:material_ui/material_ui.dart';

import '../core/help.dart';
import '../core/motion.dart';
import '../core/remote.dart';
import '../core/shared.dart';
import '../core/theme.dart';
import '../core/ui.dart';
import 'today.dart';
import 'widgets.dart';

const _dims = ['mood', 'energy', 'stress', 'anxiety', 'motivation'];
const _trend = {'easier': 'Easier than last week', 'harder': 'Harder than last week', 'similar': 'About the same', 'unknown': 'No earlier week to compare'};
String _cap(String s) => s[0].toUpperCase() + s.substring(1);

class DashboardPage extends StatefulWidget {
  const DashboardPage({super.key});
  @override
  State<DashboardPage> createState() => _DashboardPageState();
}

class _DashboardPageState extends State<DashboardPage> {
  String _dim = 'mood';

  @override
  Widget build(BuildContext context) => PageBody(children: [
        SyncBuilder((context, sync) => Remote(
              '/dashboard?today=${todayLocal()}',
              cacheKey: 'dashboard',
              version: sync.version,
              offline: 'The dashboard needs a connection the first time. Your check-ins are saved on this device and will be included once synced.',
              builder: (context, d, _) => _content(context, d),
            )),
      ]);

  List<Widget> _content(BuildContext context, Map<String, dynamic> d) {
    final r = d['report'], helps = d['what_helps'];
    final series = (d['series'] as List).cast<Map<String, dynamic>>();
    return [
      if (d['quote'] != null) Quote(d['quote']),
      SectionCard(title: 'Your week (${fmtDate(r['from'])} to ${fmtDate(r['to'])})', children: [
        for (final t in r['text'] as List) Padding(padding: const EdgeInsets.only(bottom: 8), child: Text(t)),
        if (r['suggestHelp'] == true)
          Align(alignment: Alignment.centerLeft, child: FilledButton(style: FilledButton.styleFrom(backgroundColor: Palette.help), onPressed: () => push(context, const HelpPage()), child: const Text('Who you can talk to'))),
        if (r['daysWithData'] > 0) _weekTable(r['dimensions']),
        Muted('From your five core check-in sliders. ${r['daysWithData']} of 7 days checked in; ${r['missingDays']} missing. Missing days are never filled in.', small: true),
      ]),
      SectionCard(title: 'Last 28 days', children: [
        Wrap(spacing: 8, children: [for (final x in _dims) ChoiceChip(label: Text(_cap(x)), selected: _dim == x, showCheckmark: false, onSelected: (_) => setState(() => _dim = x))]),
        const SizedBox(height: 8),
        if (series.isEmpty) const Muted('No check-ins in the last 28 days.') else TrendChart(key: ValueKey(_dim), series: series, today: d['today'], dim: _dim),
        ExpansionTile(
          title: const Text('Show as a table'),
          tilePadding: EdgeInsets.zero,
          shape: const Border(),
          children: [
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: DataTable(
                columnSpacing: 18,
                horizontalMargin: 0,
                columns: [const DataColumn(label: Text('Day')), for (final x in _dims) DataColumn(label: Text(_cap(x)), numeric: true)],
                rows: [for (final s in series) DataRow(cells: [DataCell(Text(fmtDate(s['day']))), for (final x in _dims) DataCell(Text('${s[x]}'))])],
              ),
            ),
          ],
        ),
      ]),
      SectionCard(title: 'What helps me', children: [
        if ((helps['activities'] as List).isEmpty)
          const Muted('Do a few activities and check in the next day, and patterns will show here.')
        else ...[
          for (final a in helps['activities'])
            _line('${activityTitle(a['activity'])}: next-day mood averaged ${a['mood_next_day']} after ${a['times']} time(s) (your overall average is ${helps['overall_mood']}).'),
          const Muted('These are your own observations over the last 60 days, not proof that an activity caused a change.', small: true),
        ],
        if ((helps['before_after'] as List).isNotEmpty) ...[
          const SizedBox(height: 8),
          const H2('Right after an activity'),
          for (final a in helps['before_after'])
            _line('${activityTitle(a['activity'])}: you rated yourself ${switch (a['avg_change'] as num) { > 0 && final c => '$c higher', < 0 && final c => '${-c} lower', _ => 'the same' }} afterwards on average (${a['times']} time(s)).'),
        ],
      ]),
      SectionCard(title: 'Activity days', children: [
        Text('${d['exercise_rate']['last7']} of the last 7 days and ${d['exercise_rate']['last30']} of the last 30 days had at least one activity.'),
        const Muted('No streaks to break: every day you do something counts on its own.', small: true),
      ]),
      SectionCard(title: 'Habits this week', children: [
        if ((d['habits'] as List).isEmpty) const Muted('No habits yet. Add up to three on Today.'),
        for (final h in d['habits']) _line('${h['name']}: done on ${(h['days_done'] as List).length} of 7 days'),
      ]),
    ];
  }

  Widget _line(String text) => Padding(padding: const EdgeInsets.only(bottom: 6), child: Text('• $text'));

  Widget _weekTable(List dims) {
    Widget cell(String t, [bool bold = false]) => Padding(padding: const EdgeInsets.symmetric(vertical: 6, horizontal: 4), child: Text(t, style: TextStyle(fontSize: 14, fontWeight: bold ? FontWeight.w700 : null)));
    return Table(
      columnWidths: const {0: FlexColumnWidth(1.5), 3: FlexColumnWidth(1.6)},
      border: const TableBorder(horizontalInside: BorderSide(color: Palette.line)),
      children: [
        TableRow(children: [for (final h in ['Area', 'This week', 'Last week', 'Trend']) cell(h, true)]),
        for (final x in dims)
          TableRow(children: [
            cell('${_cap(x['dimension'])}${x['dimension'] == 'stress' || x['dimension'] == 'anxiety' ? ' (lower is easier)' : ''}', true),
            cell('${x['average'] ?? '—'}'),
            cell('${x['previousAverage'] ?? '—'}'),
            cell(_trend[x['trend']]!),
          ]),
      ],
    );
  }
}

/// Splits 28 days of values into runs of consecutive days. A missing day ends a run: it is never bridged.
List<List<(int, int)>> chartRuns(List<int?> values) {
  final runs = <List<(int, int)>>[];
  for (final (i, v) in values.indexed) {
    if (v == null) continue;
    if (i == 0 || values[i - 1] == null) runs.add([]);
    runs.last.add((i, v));
  }
  return runs;
}

class TrendChart extends StatefulWidget {
  const TrendChart({super.key, required this.series, required this.today, required this.dim});
  final List<Map<String, dynamic>> series;
  final String today;
  final String dim;
  @override
  State<TrendChart> createState() => _TrendChartState();
}

class _TrendChartState extends State<TrendChart> {
  int? _picked;

  @override
  Widget build(BuildContext context) {
    final days = [for (var i = 0; i < 28; i++) addDays(widget.today, i - 27)];
    final by = {for (final s in widget.series) s['day']: s[widget.dim] as int};
    final values = [for (final d in days) by[d]];
    final p = _picked;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      SizedBox(
        height: 24,
        child: Text(p == null ? 'Touch the chart to read a day.' : '${fmtDate(days[p])}: ${values[p] == null ? 'no check-in' : '${widget.dim} ${values[p]} of 5'}', style: TextStyle(color: p == null ? Palette.muted : Palette.ink, fontSize: 14)),
      ),
      LayoutBuilder(builder: (context, box) {
        void pick(Offset at) => setState(() => _picked = ((at.dx - _Trend.left) / (box.maxWidth - _Trend.left - _Trend.right) * 27).round().clamp(0, 27));
        return Semantics(
          image: true,
          label: '${_cap(widget.dim)} over the last 28 days, 1 to 5. Gaps are days without a check-in. A table version follows.',
          excludeSemantics: true,
          child: GestureDetector(
            onTapDown: (d) => pick(d.localPosition),
            onHorizontalDragUpdate: (d) => pick(d.localPosition),
            child: TweenAnimationBuilder(
              tween: Tween<double>(begin: 0, end: 1),
              duration: motion(context, 700),
              curve: Curves.easeInOutCubic,
              builder: (context, t, _) => CustomPaint(size: Size(box.maxWidth, 180), painter: _Trend(values, t, p, fmtDate(days.first), fmtDate(days.last))),
            ),
          ),
        );
      }),
      const Muted('Small dots along the bottom are days without a check-in.', small: true),
    ]);
  }
}

class _Trend extends CustomPainter {
  _Trend(this.values, this.reveal, this.picked, this.from, this.to);
  static const left = 22.0, right = 10.0, top = 10.0, bottom = 38.0;
  final List<int?> values;
  final double reveal;
  final int? picked;
  final String from, to;

  @override
  void paint(Canvas canvas, Size size) {
    double x(int i) => left + i * (size.width - left - right) / 27;
    double y(num v) => size.height - bottom - (v - 1) * (size.height - top - bottom) / 4;
    void label(String s, Offset at, {bool end = false}) {
      final p = TextPainter(text: TextSpan(text: s, style: const TextStyle(fontFamily: 'Roboto', fontSize: 12, color: Palette.muted)), textDirection: TextDirection.ltr)..layout();
      p.paint(canvas, at.translate(end ? -p.width : 0, -p.height / 2));
      p.dispose();
    }

    final grid = Paint()..color = Palette.line;
    for (final v in [1, 3, 5]) {
      canvas.drawLine(Offset(left, y(v)), Offset(size.width - right, y(v)), grid);
      label('$v', Offset(4, y(v)));
    }
    label(from, Offset(left, size.height - 8));
    label(to, Offset(size.width - right, size.height - 8), end: true);
    for (final (i, v) in values.indexed) {
      if (v == null) canvas.drawCircle(Offset(x(i), size.height - bottom + 12), 2, Paint()..color = const Color(0xFF9AA39F));
    }
    if (picked case final i?) canvas.drawLine(Offset(x(i), top), Offset(x(i), size.height - bottom), Paint()..color = const Color(0xFF7A827E));

    canvas.save();
    canvas.clipRect(Rect.fromLTWH(0, 0, left + 6 + (size.width - left) * reveal, size.height));
    final line = Paint()
      ..color = Palette.brand
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2
      ..strokeJoin = StrokeJoin.round
      ..strokeCap = StrokeCap.round;
    for (final run in chartRuns(values)) {
      canvas.drawPath(Path()..addPolygon([for (final (i, v) in run) Offset(x(i), y(v))], false), line);
      for (final (i, v) in run) {
        final at = Offset(x(i), y(v)), r = i == picked ? 6.0 : 4.0;
        canvas.drawCircle(at, r + 2, Paint()..color = Palette.card);
        canvas.drawCircle(at, r, Paint()..color = Palette.brand);
      }
    }
    canvas.restore();
  }

  @override
  bool shouldRepaint(_Trend old) => old.reveal != reveal || old.picked != picked || old.values != values;
}
