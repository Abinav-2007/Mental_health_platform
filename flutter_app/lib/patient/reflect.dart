// Self reflection: a book tracker with coins for pages read, our own e-books, and guided yoga and meditation.
import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

import '../core/motion.dart';
import '../core/remote.dart';
import '../core/session.dart';
import '../core/help.dart';
import '../core/theme.dart';
import '../core/ui.dart';
import 'activities.dart';
import 'widgets.dart';

class SelfReflectionPage extends StatelessWidget {
  const SelfReflectionPage({super.key});
  @override
  Widget build(BuildContext context) => AppPage(title: 'Self reflection', children: [
        const Muted('Quiet ways to learn about yourself and look after your body and mind.'),
        LinkTile(title: 'Books', subtitle: 'Track what you read and earn coins for pages. Read our e-books right here.', icon: Icons.menu_book_outlined, onTap: () => push(context, const BooksPage())),
        LinkTile(title: 'Yoga & meditation', subtitle: 'Guided poses and breathing, chosen for your mood and stress.', icon: Icons.self_improvement, onTap: () => push(context, const YogaPage())),
      ]);
}

// ---------------------------------------------------------------- books

String? coverUrl(Map<String, dynamic> b) => b['isbn'] == null ? null : 'https://covers.openlibrary.org/b/isbn/${b['isbn']}-M.jpg?default=false';

const _coverColors = [Color(0xFF2F6F5E), Color(0xFF1A5C8F), Color(0xFF8A4F7D), Color(0xFFB0602E), Color(0xFF4F5D2F), Color(0xFF6B4E9B)];

class BookCover extends StatelessWidget {
  const BookCover(this.book, {super.key, this.width = 64});
  final Map<String, dynamic> book;
  final double width;
  @override
  Widget build(BuildContext context) {
    final plain = Container(
      color: _coverColors[(book['title'] as String).length % _coverColors.length],
      padding: EdgeInsets.all(width * 0.08),
      alignment: Alignment.center,
      child: Text(book['title'], textAlign: TextAlign.center, maxLines: 4, overflow: TextOverflow.ellipsis, style: TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: width * 0.15)),
    );
    final url = coverUrl(book);
    return ExcludeSemantics(
      child: ClipRRect(
        borderRadius: BorderRadius.circular(6),
        child: SizedBox(
          width: width,
          height: width * 1.5,
          child: url == null ? plain : Image.network(url, fit: BoxFit.cover, errorBuilder: (_, _, _) => plain, loadingBuilder: (_, child, p) => p == null ? child : plain),
        ),
      ),
    );
  }
}

class BooksPage extends StatefulWidget {
  const BooksPage({super.key});
  @override
  State<BooksPage> createState() => _BooksPageState();
}

class _BooksPageState extends State<BooksPage> {
  int _version = 0;
  @override
  Widget build(BuildContext context) => AppPage(title: 'Books', children: [
        Remote('/books', version: _version, cacheKey: 'books', offline: 'Books need a connection the first time.', builder: (context, d, remote) {
          final books = (d['books'] as List).cast<Map<String, dynamic>>();
          final shelf = books.where((b) => b['status'] != null).toList();
          Widget tile(Map<String, dynamic> b) => _BookTile(b, onChanged: () => setState(() => _version++));
          return [
            Muted('Log the pages you read: a coin for every ${d['pages_per_coin']} pages, and ${d['coins_per_ebook_page']} for each page of our e-books.'),
            if (shelf.isNotEmpty) ...[const H2('My shelf'), const SizedBox(height: 8), for (final b in shelf) tile(b)],
            const H2('Our books'),
            const Muted('Short e-books from Mindful Press, with page tracking built in. DEMO: no payment is taken.', small: true),
            for (final b in books.where((b) => b['kind'] == 'ebook' && b['status'] == null)) tile(b),
            const H2('Discover'),
            for (final b in books.where((b) => b['kind'] == 'print' && b['status'] == null)) tile(b),
          ];
        }),
      ]);
}

class _BookTile extends StatelessWidget {
  const _BookTile(this.b, {required this.onChanged});
  final Map<String, dynamic> b;
  final VoidCallback onChanged;
  @override
  Widget build(BuildContext context) {
    final pages = b['pages'] as int, read = b['pages_read'] as int;
    return Card(
      elevation: 0,
      color: Palette.card,
      margin: const EdgeInsets.only(bottom: 10),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14), side: const BorderSide(color: Palette.line)),
      child: InkWell(
        borderRadius: BorderRadius.circular(14),
        onTap: () async {
          await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => BookPage(b)));
          onChanged();
        },
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            BookCover(b),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(b['title'], style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
                Text('${b['author']} · $pages pages', style: const TextStyle(color: Palette.muted, fontSize: 13)),
                const SizedBox(height: 4),
                Text(b['description'], maxLines: 2, overflow: TextOverflow.ellipsis),
                if (b['status'] != null) ...[
                  const SizedBox(height: 6),
                  Semantics(
                    label: 'Read $read of $pages pages',
                    excludeSemantics: true,
                    child: ClipRRect(borderRadius: BorderRadius.circular(4), child: LinearProgressIndicator(value: read / pages, minHeight: 6, backgroundColor: Palette.brandSoft)),
                  ),
                  Text(read >= pages ? 'Finished' : 'Page $read of $pages', style: const TextStyle(fontSize: 12, color: Palette.muted)),
                ] else if (b['kind'] == 'ebook')
                  Padding(padding: const EdgeInsets.only(top: 4), child: StatusBadge(b['price_inr'] == 0 ? 'Free' : '₹${b['price_inr']}', kind: Kind.info)),
              ]),
            ),
          ]),
        ),
      ),
    );
  }
}

class BookPage extends StatefulWidget {
  const BookPage(this.book, {super.key});
  final Map<String, dynamic> book;
  @override
  State<BookPage> createState() => _BookPageState();
}

class _BookPageState extends State<BookPage> with ServerActions {
  late Map<String, dynamic> b = {...widget.book};
  final _page = TextEditingController();
  String? _pageError;

  @override
  void dispose() {
    _page.dispose();
    super.dispose();
  }

  Future<void> _track() => act(() async {
        await Session.of(context).api.call('/books/${b['id']}/track', method: 'POST');
        setState(() => b['status'] = b['kind'] == 'ebook' ? 'ebook' : 'own');
      }, ok: b['kind'] == 'ebook' ? 'Added to your shelf. Happy reading.' : 'On your shelf. Log pages as you read.');

  Future<void> _log() async {
    final n = int.tryParse(_page.text.trim());
    final pages = b['pages'] as int;
    setState(() => _pageError = n == null || n < 0 || n > pages ? 'Enter a page from 0 to $pages.' : n < (b['pages_read'] as int) ? "You're already past page $n. Pages only go forward here." : null);
    if (_pageError != null) return;
    await act(() async {
      final r = await Session.of(context).api.call('/books/${b['id']}/progress', method: 'POST', body: {'pages_read': n});
      setState(() => b['pages_read'] = r['pages_read']);
      _page.clear();
    }, ok: n == pages ? 'Finished! Well done.' : 'Saved. You are on page $n.');
  }

  @override
  Widget build(BuildContext context) {
    final pages = b['pages'] as int, read = b['pages_read'] as int;
    final ebook = b['kind'] == 'ebook';
    return AppPage(title: b['title'], children: [
      Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        BookCover(b, width: 110),
        const SizedBox(width: 16),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(b['title'], style: Theme.of(context).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w700)),
            Text(b['author'], style: const TextStyle(color: Palette.muted)),
            const SizedBox(height: 6),
            Text('$pages pages${ebook ? ' · e-book' : ''}'),
            if (b['status'] != null) Text(read >= pages ? 'Finished' : 'Read $read of $pages', style: const TextStyle(fontWeight: FontWeight.w600)),
          ]),
        ),
      ]),
      const SizedBox(height: 12),
      Text(b['description']),
      const SizedBox(height: 16),
      ...messages,
      if (b['status'] == null) ...[
        const H2('How would you like to read it?'),
        const SizedBox(height: 8),
        if (!ebook) ...[
          _Choice(icon: Icons.bookmark_added_outlined, title: 'I own the book already', detail: 'Add it to your shelf and log pages as you read.', onTap: busy ? null : _track),
          _Choice(icon: Icons.shopping_bag_outlined, title: 'Get a physical copy', detail: 'Opens a bookshop. Mindful may earn a small commission (DEMO link).', onTap: () => openUrl(context, b['buy_url'])),
        ] else
          _Choice(
            icon: Icons.tablet_android_outlined,
            title: b['price_inr'] == 0 ? 'Get this free e-book' : 'Buy e-book · ₹${b['price_inr']}',
            detail: 'Read it here. Pages are tracked as you turn them. DEMO: no payment is taken.',
            onTap: busy ? null : _track,
          ),
      ] else if (ebook)
        FilledButton.icon(
          onPressed: () async {
            final api = Session.of(context).api;
            await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => ReaderPage(b)));
            final r = await api.call('/books');
            if (!mounted) return;
            setState(() => b = (r['books'] as List).cast<Map<String, dynamic>>().firstWhere((x) => x['id'] == b['id']));
          },
          icon: const Icon(Icons.chrome_reader_mode_outlined),
          label: Text(read == 0 ? 'Start reading' : read >= pages ? 'Read again' : 'Continue reading'),
        )
      else if (read < pages) ...[
        const H2('Log your reading'),
        Field('Page you are on now', _page, error: _pageError, keyboard: TextInputType.number, onSubmit: _log),
        FilledButton(onPressed: busy ? null : _log, child: const Text('Save page')),
      ],
    ]);
  }
}

class _Choice extends StatelessWidget {
  const _Choice({required this.icon, required this.title, required this.detail, required this.onTap});
  final IconData icon;
  final String title, detail;
  final VoidCallback? onTap;
  @override
  Widget build(BuildContext context) => LinkTile(title: title, subtitle: detail, icon: icon, onTap: onTap ?? () {});
}

class ReaderPage extends StatefulWidget {
  const ReaderPage(this.book, {super.key});
  final Map<String, dynamic> book;
  @override
  State<ReaderPage> createState() => _ReaderPageState();
}

class _ReaderPageState extends State<ReaderPage> {
  late final _controller = PageController(initialPage: math.max(0, (widget.book['pages_read'] as int) - 1));
  List<String>? _pages;
  String? _error;
  late int _best = widget.book['pages_read'];

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_pages == null && _error == null) {
      Session.of(context).api.call('/books/${widget.book['id']}/content').then((r) {
        if (!mounted) return;
        setState(() => _pages = (r['pages'] as List).cast<String>());
        _seen(_controller.initialPage);
      }, onError: (Object e) => mounted ? setState(() => _error = '$e') : null);
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  /// Reaching a page counts it as read; the server only ever moves the count forward.
  void _seen(int index) {
    if (index + 1 <= _best) return;
    _best = index + 1;
    Session.of(context).api.call('/books/${widget.book['id']}/progress', method: 'POST', body: {'pages_read': _best}).then((_) {}, onError: (Object _) {});
  }

  @override
  Widget build(BuildContext context) {
    final pages = _pages;
    return Scaffold(
      appBar: AppBar(title: Semantics(header: true, child: Text(widget.book['title'])), actions: const [HelpButton(), SizedBox(width: 12)]),
      body: _error != null
          ? Padding(padding: const EdgeInsets.all(16), child: AlertBox(_error!, kind: Kind.bad))
          : pages == null
              ? const Loading()
              : Column(children: [
                  Expanded(
                    child: PageView.builder(
                      controller: _controller,
                      itemCount: pages.length,
                      onPageChanged: (i) => setState(() => _seen(i)),
                      itemBuilder: (context, i) => SingleChildScrollView(
                        padding: const EdgeInsets.fromLTRB(24, 24, 24, 24),
                        child: Center(
                          child: ConstrainedBox(
                            constraints: const BoxConstraints(maxWidth: 560),
                            child: Text(pages[i], style: const TextStyle(fontSize: 20, height: 1.6, fontFamily: 'Roboto')),
                          ),
                        ),
                      ),
                    ),
                  ),
                  SafeArea(
                    top: false,
                    child: Padding(
                      padding: const EdgeInsets.all(12),
                      child: AnimatedBuilder(
                        animation: _controller,
                        builder: (context, _) {
                          final i = _controller.hasClients ? (_controller.page ?? 0).round() : _controller.initialPage;
                          return Row(children: [
                            IconButton(onPressed: i == 0 ? null : () => _controller.previousPage(duration: motion(context, 300), curve: motionCurve), icon: const Icon(Icons.chevron_left), tooltip: 'Previous page'),
                            Expanded(child: Text('Page ${i + 1} of ${pages.length}', textAlign: TextAlign.center)),
                            IconButton(onPressed: i == pages.length - 1 ? null : () => _controller.nextPage(duration: motion(context, 300), curve: motionCurve), icon: const Icon(Icons.chevron_right), tooltip: 'Next page'),
                          ]);
                        },
                      ),
                    ),
                  ),
                ]),
    );
  }
}

// ---------------------------------------------------------------- yoga and meditation

/// A stick figure's joints, in a 1 x 1 box with the floor at y = 0.95.
typedef Pose = Map<String, Offset>;

const _joints = ['head', 'neck', 'mid', 'hip', 'lElbow', 'lHand', 'rElbow', 'rHand', 'lKnee', 'lFoot', 'rKnee', 'rFoot'];

Pose _pose(List<double> xy) => {for (var i = 0; i < _joints.length; i++) _joints[i]: Offset(xy[i * 2], xy[i * 2 + 1])};

final poses = <String, Pose>{
  'mountain': _pose([.5, .15, .5, .26, .5, .4, .5, .55, .44, .4, .42, .54, .56, .4, .58, .54, .47, .75, .46, .95, .53, .75, .54, .95]),
  'reach': _pose([.5, .17, .5, .28, .5, .41, .5, .55, .37, .2, .42, .04, .63, .2, .58, .04, .47, .75, .46, .95, .53, .75, .54, .95]),
  'fold': _pose([.6, .86, .6, .76, .56, .66, .5, .55, .6, .86, .56, .95, .6, .86, .58, .95, .5, .75, .5, .95, .51, .75, .51, .95]),
  'cat': _pose([.72, .64, .63, .56, .46, .44, .3, .56, .63, .74, .63, .92, .64, .74, .64, .92, .3, .92, .13, .93, .31, .92, .14, .93]),
  'cow': _pose([.74, .47, .63, .55, .46, .64, .3, .56, .63, .74, .63, .92, .64, .74, .64, .92, .3, .92, .13, .93, .31, .92, .14, .93]),
  'child': _pose([.68, .87, .6, .83, .48, .79, .34, .76, .78, .9, .9, .93, .79, .89, .91, .92, .5, .93, .24, .93, .51, .93, .25, .93]),
  'tree': _pose([.5, .17, .5, .28, .5, .41, .5, .55, .38, .2, .48, .03, .62, .2, .52, .03, .47, .75, .46, .95, .63, .68, .51, .7]),
  'seated': _pose([.5, .37, .5, .47, .5, .62, .5, .79, .38, .64, .33, .79, .62, .64, .67, .79, .3, .88, .56, .93, .7, .88, .44, .93]),
  'lying': _pose([.17, .88, .27, .9, .39, .9, .52, .9, .36, .93, .46, .94, .36, .87, .46, .86, .67, .9, .82, .91, .67, .9, .82, .89]),
};

class PosePainter extends CustomPainter {
  PosePainter(this.pose, {this.color = Palette.brand});
  final Pose pose;
  final Color color;
  @override
  void paint(Canvas canvas, Size s) {
    Offset at(String j) => Offset(pose[j]!.dx * s.width, pose[j]!.dy * s.height);
    canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTWH(s.width * 0.05, s.height * 0.95, s.width * 0.9, s.height * 0.03), const Radius.circular(4)), Paint()..color = Palette.brandSoft);
    final limb = Paint()
      ..color = color
      ..strokeWidth = s.width * 0.045
      ..strokeCap = StrokeCap.round
      ..style = PaintingStyle.stroke;
    final spine = Path()
      ..moveTo(at('neck').dx, at('neck').dy)
      ..quadraticBezierTo(at('mid').dx, at('mid').dy, at('hip').dx, at('hip').dy);
    canvas.drawPath(spine, limb..strokeWidth = s.width * 0.06);
    limb.strokeWidth = s.width * 0.045;
    for (final (a, b, c) in [('neck', 'lElbow', 'lHand'), ('neck', 'rElbow', 'rHand'), ('hip', 'lKnee', 'lFoot'), ('hip', 'rKnee', 'rFoot')]) {
      canvas.drawPath(Path()..moveTo(at(a).dx, at(a).dy)..lineTo(at(b).dx, at(b).dy)..lineTo(at(c).dx, at(c).dy), limb);
    }
    canvas.drawCircle(at('head'), s.width * 0.065, Paint()..color = color);
  }

  @override
  bool shouldRepaint(PosePainter old) => old.pose != pose;
}

const _parent = {'head': 'neck', 'lElbow': 'neck', 'lHand': 'lElbow', 'rElbow': 'neck', 'rHand': 'rElbow', 'lKnee': 'hip', 'lFoot': 'lKnee', 'rKnee': 'hip', 'rFoot': 'rKnee'};

/// Moves between two poses. Limbs turn around their joint (an arm sweeps out and up), the body moves in a line.
Pose lerpPose(Pose a, Pose b, double t) {
  final out = <String, Offset>{for (final j in ['neck', 'mid', 'hip']) j: Offset.lerp(a[j], b[j], t)!};
  for (final j in _joints.where(_parent.containsKey)) {
    final p = _parent[j]!;
    final va = a[j]! - a[p]!, vb = b[j]! - b[p]!;
    var turn = vb.direction - va.direction;
    if (turn > math.pi) turn -= 2 * math.pi;
    if (turn < -math.pi) turn += 2 * math.pi;
    out[j] = out[p]! + Offset.fromDirection(va.direction + turn * t, va.distance + (vb.distance - va.distance) * t);
  }
  return out;
}

/// A step is either a pose (moving from [pose] to [to] and back with the breath) or a breathing pattern.
class YogaStep {
  const YogaStep(this.title, this.cue, this.seconds, {this.pose, this.to, this.breath});
  final String title, cue;
  final int seconds;
  final String? pose, to;
  final List<int>? breath; // in, hold, out, hold
}

class YogaSession {
  const YogaSession(this.id, this.title, this.blurb, this.steps);
  final String id, title, blurb;
  final List<YogaStep> steps;
  int get seconds => steps.fold(0, (a, s) => a + s.seconds);
}

const yogaSessions = [
  YogaSession('unwind', 'Unwind', 'Slow breathing and resting poses for when stress or worry is high.', [
    YogaStep('4-7-8 breathing', 'In through the nose for 4, hold for 7, out slowly through the mouth for 8.', 57, breath: [4, 7, 8, 0]),
    YogaStep("Child's pose", 'Knees wide, sit back on your heels, arms long in front. Let your forehead rest.', 45, pose: 'child'),
    YogaStep('Cat and cow', 'On hands and knees. Round your back as you breathe out, let it dip as you breathe in.', 48, pose: 'cat', to: 'cow'),
    YogaStep('Seated body scan', 'Sit comfortably. Move your attention slowly from your head down to your feet.', 60, pose: 'seated'),
    YogaStep('Rest', 'Lie on your back, arms by your sides. Let the floor hold you.', 60, pose: 'lying'),
  ]),
  YogaSession('lift', 'Gentle lift', 'Easy movement to wake the body when mood or energy is low.', [
    YogaStep('Even breathing', 'Breathe in for 5 and out for 5. Steady, like a slow wave.', 40, breath: [5, 0, 5, 0]),
    YogaStep('Mountain to reach', 'Stand tall. Sweep your arms up as you breathe in, down as you breathe out.', 40, pose: 'mountain', to: 'reach'),
    YogaStep('Forward fold', 'Bend your knees as much as you like and let your head hang heavy.', 30, pose: 'fold'),
    YogaStep('Cat and cow', 'Move your spine with your breath, slowly.', 40, pose: 'cat', to: 'cow'),
    YogaStep('Tree', 'Stand on one foot, the other against your calf or thigh. Use a wall if you like.', 40, pose: 'tree'),
    YogaStep('Box breathing', 'In for 4, hold for 4, out for 4, hold for 4.', 48, breath: [4, 4, 4, 4]),
  ]),
  YogaSession('balance', 'Steady balance', 'A short, even practice for an ordinary day.', [
    YogaStep('Box breathing', 'In for 4, hold for 4, out for 4, hold for 4.', 48, breath: [4, 4, 4, 4]),
    YogaStep('Mountain to reach', 'Arms up as you breathe in, down as you breathe out.', 40, pose: 'mountain', to: 'reach'),
    YogaStep('Tree', 'Find a point to look at and balance gently.', 40, pose: 'tree'),
    YogaStep('Seated stillness', 'Sit, close your eyes if you like, and notice your breath.', 60, pose: 'seated'),
  ]),
  YogaSession('box', 'Box breathing', 'Two minutes of 4-4-4-4 to settle a busy mind.', [YogaStep('Box breathing', 'In for 4, hold for 4, out for 4, hold for 4.', 112, breath: [4, 4, 4, 4])]),
  YogaSession('478', '4-7-8 wind down', 'Longer out-breaths that help the body slow down before sleep.', [YogaStep('4-7-8 breathing', 'In for 4, hold for 7, out for 8.', 114, breath: [4, 7, 8, 0])]),
  YogaSession('coherent', 'Even breathing', 'Breathing in and out for 5 seconds each, for two minutes.', [YogaStep('Even breathing', 'In for 5, out for 5.', 120, breath: [5, 0, 5, 0])]),
];

/// Picks a session from the latest check-in: high stress or anxiety -> unwind; low mood or energy -> lift.
({YogaSession session, String why}) recommendYoga(Map<String, dynamic>? checkin) {
  YogaSession byId(String id) => yogaSessions.firstWhere((s) => s.id == id);
  if (checkin == null) return (session: byId('balance'), why: 'Check in to get a session matched to how you feel. Here is a gentle one to start.');
  final stress = checkin['stress'] as int, anxiety = checkin['anxiety'] as int, mood = checkin['mood'] as int, energy = checkin['energy'] as int;
  if (stress >= 4 || anxiety >= 4) return (session: byId('unwind'), why: 'Your last check-in showed ${stress >= anxiety ? 'stress $stress' : 'anxiety $anxiety'} of 5, so this one is about slowing down.');
  if (mood <= 2 || energy <= 2) return (session: byId('lift'), why: 'Your last check-in showed ${mood <= energy ? 'mood $mood' : 'energy $energy'} of 5, so this one gently gets you moving.');
  return (session: byId('balance'), why: 'Your last check-in looked fairly steady, so here is a balanced practice.');
}

class YogaPage extends StatelessWidget {
  const YogaPage({super.key});
  @override
  Widget build(BuildContext context) => AppPage(title: 'Yoga & meditation', children: [
        Local((store) async {
          final all = (await store.all('checkin')).map((r) => r.data).toList()..sort((a, b) => (a['day'] as String).compareTo(b['day']));
          return all.isEmpty ? null : all.last;
        }, (context, checkin) {
          final r = recommendYoga(checkin);
          return SectionCard(title: 'Suggested for you', color: Palette.brandSoft, children: [
            Text(r.why),
            const SizedBox(height: 10),
            _SessionTile(r.session, highlight: true),
          ]);
        }),
        const H2('Yoga sessions'),
        const SizedBox(height: 8),
        for (final s in yogaSessions.take(3)) _SessionTile(s),
        const H2('Breathing exercises'),
        const SizedBox(height: 8),
        for (final s in yogaSessions.skip(3)) _SessionTile(s),
        const Muted('Move gently and skip anything that hurts. This is not a treatment or medical advice.', small: true),
      ]);
}

class _SessionTile extends StatelessWidget {
  const _SessionTile(this.s, {this.highlight = false});
  final YogaSession s;
  final bool highlight;
  @override
  Widget build(BuildContext context) => LinkTile(
        title: '${s.title} · ${(s.seconds / 60).round()} min',
        subtitle: s.blurb,
        icon: s.steps.every((x) => x.breath != null) ? Icons.air : Icons.self_improvement,
        onTap: () => push(context, YogaSessionPage(s)),
      );
}

class YogaSessionPage extends StatefulWidget {
  const YogaSessionPage(this.session, {super.key});
  final YogaSession session;
  @override
  State<YogaSessionPage> createState() => _YogaSessionPageState();
}

class _YogaSessionPageState extends State<YogaSessionPage> with SingleTickerProviderStateMixin, ActivityLog {
  late final _ticker = createTicker(_tick);
  Duration _last = Duration.zero;
  double _elapsed = 0; // seconds into the current step
  int _step = 0;
  bool _running = false, _done = false;
  int _total = 0;

  YogaStep get step => widget.session.steps[_step];

  void _tick(Duration d) {
    final dt = (d - _last).inMicroseconds / 1e6;
    _last = d;
    setState(() {
      _elapsed += dt;
      if (_elapsed >= step.seconds) _next();
    });
  }

  void _next() {
    _total += math.min(_elapsed, step.seconds.toDouble()).round();
    if (_step == widget.session.steps.length - 1) {
      _finish();
      return;
    }
    _step++;
    _elapsed = 0;
  }

  Future<void> _finish() async {
    _ticker.stop();
    _running = false;
    _done = true;
    await logActivity('yoga', _total);
  }

  void _toggle() => setState(() {
        _running = !_running;
        if (_running) {
          _last = Duration.zero;
          _ticker.start();
        } else {
          _ticker.stop();
        }
      });

  @override
  void dispose() {
    _ticker.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final s = widget.session;
    final still = reduceMotion(context);
    final left = step.seconds - _elapsed.floor();
    return AppPage(title: s.title, children: [
      Semantics(
        label: 'Step ${_step + 1} of ${s.steps.length}',
        excludeSemantics: true,
        child: Row(children: [
          for (var i = 0; i < s.steps.length; i++)
            Expanded(
              child: Container(
                height: 6,
                margin: const EdgeInsets.symmetric(horizontal: 2),
                decoration: BoxDecoration(borderRadius: BorderRadius.circular(3), color: i < _step || _done ? Palette.brand : i == _step ? Palette.brand.withValues(alpha: 0.5) : Palette.brandSoft),
              ),
            ),
        ]),
      ),
      const SizedBox(height: 16),
      if (_done) ...[
        const SectionCard(color: Palette.okBg, children: [
          Text('Session complete', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 18)),
          SizedBox(height: 4),
          Text('Well done for taking this time. It counts as your mindful activity for today.'),
        ]),
        moodTaps,
        FilledButton(onPressed: () => Navigator.pop(context), child: const Text('Done')),
      ] else ...[
        H2(step.title),
        const SizedBox(height: 4),
        Text(step.cue),
        const SizedBox(height: 12),
        SizedBox(height: 280, child: step.breath != null ? _BreathOrb(step.breath!, _elapsed, still: still) : _Figure(step, _elapsed, still: still)),
        const SizedBox(height: 8),
        Semantics(liveRegion: true, child: Text(_running ? '$left seconds left' : _elapsed == 0 ? '${step.seconds} seconds' : 'Paused · $left seconds left', textAlign: TextAlign.center, style: const TextStyle(color: Palette.muted))),
        const SizedBox(height: 12),
        if (_step == 0 && _elapsed == 0) moodTaps,
        Row(children: [
          Expanded(child: FilledButton.icon(onPressed: _toggle, icon: Icon(_running ? Icons.pause : Icons.play_arrow), label: Text(_running ? 'Pause' : _elapsed == 0 && _step == 0 ? 'Begin' : 'Resume'))),
          const SizedBox(width: 8),
          Expanded(child: OutlinedButton.icon(onPressed: () => setState(_next), icon: const Icon(Icons.skip_next), label: Text(_step == s.steps.length - 1 ? 'Finish' : 'Next step'))),
        ]),
      ],
    ]);
  }
}

class _Figure extends StatelessWidget {
  const _Figure(this.step, this.t, {required this.still});
  final YogaStep step;
  final double t;
  final bool still;
  @override
  Widget build(BuildContext context) {
    final a = poses[step.pose]!;
    // One movement per 8-second breath: out to the second pose on the in-breath, back on the out-breath.
    final phase = still ? 0.0 : (1 - math.cos(t / 8 * math.pi * 2)) / 2;
    final pose = step.to == null ? a : lerpPose(a, poses[step.to]!, phase);
    final breathe = step.to == null && !still ? 1 + 0.015 * math.sin(t / 6 * math.pi * 2) : 1.0;
    return Semantics(
      label: '${step.title} pose illustration',
      child: Center(
        child: AspectRatio(
          aspectRatio: 1,
          child: Container(
            decoration: BoxDecoration(color: Palette.card, borderRadius: BorderRadius.circular(20), border: Border.all(color: Palette.line)),
            padding: const EdgeInsets.all(20),
            child: Transform.scale(scale: breathe, child: CustomPaint(painter: PosePainter(pose))),
          ),
        ),
      ),
    );
  }
}

const _breathWords = ['Breathe in', 'Hold', 'Breathe out', 'Hold'];

class _BreathOrb extends StatelessWidget {
  const _BreathOrb(this.pattern, this.t, {required this.still});
  final List<int> pattern;
  final double t;
  final bool still;
  @override
  Widget build(BuildContext context) {
    final (:phase, :count) = breathAt(pattern, t.floor());
    // Size follows the breath: grows while breathing in, stays full on hold, shrinks while breathing out.
    final into = pattern[phase] == 0 ? 1.0 : (pattern[phase] - count + (t - t.floor())) / pattern[phase];
    final size = switch (phase) { 0 => 0.45 + 0.55 * into, 1 => 1.0, 2 => 1 - 0.55 * into, _ => 0.45 };
    return Semantics(
      liveRegion: true,
      label: '${_breathWords[phase]}, $count',
      excludeSemantics: true,
      child: Center(
        child: SizedBox.square(
          dimension: 260,
          child: Stack(alignment: Alignment.center, children: [
            Container(decoration: const BoxDecoration(shape: BoxShape.circle, color: Palette.brandSoft)),
            FractionallySizedBox(
              widthFactor: still ? 0.8 : size.clamp(0.45, 1.0),
              heightFactor: still ? 0.8 : size.clamp(0.45, 1.0),
              child: Container(
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  gradient: RadialGradient(colors: [Palette.brand.withValues(alpha: 0.55), Palette.brand]),
                  boxShadow: [BoxShadow(color: Palette.brand.withValues(alpha: 0.3), blurRadius: 30, spreadRadius: 4)],
                ),
              ),
            ),
            Column(mainAxisSize: MainAxisSize.min, children: [
              Text(_breathWords[phase], style: const TextStyle(color: Colors.white, fontSize: 20, fontWeight: FontWeight.w700)),
              Text('$count', style: const TextStyle(color: Colors.white, fontSize: 36, fontWeight: FontWeight.w300)),
            ]),
          ]),
        ),
      ),
    );
  }
}
