// The aquarium: coins earned by caring for yourself buy fish, upgrades, plants and decorations.
// Everything is drawn in code, so there are no image assets to ship.
import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

import '../core/motion.dart';
import '../core/remote.dart';
import '../core/session.dart';
import '../core/shared.dart';
import '../core/ui.dart';

abstract final class Sea {
  static const deep = Color(0xFF1B4F9C);
  static const mid = Color(0xFF2B7BD3);
  static const light = Color(0xFF8FD3F4);
  static const sand = Color(0xFFF2C46D);
  static const gold = Color(0xFFFFC83D);
  static const goldInk = Color(0xFF4A3300);
  static const coral = Color(0xFFFF7A59);
  static const card = Color(0xFFEAF6FD);
  static const ink = Color(0xFF0E2A4F);
}

// ---------------------------------------------------------------- drawing

const _fishColors = {
  'goldfish': (Color(0xFFF59E3B), Color(0xFFFFD08A)),
  'betta': (Color(0xFF6E5CF0), Color(0xFFB3A8FF)),
  'clownfish': (Color(0xFFF46A1F), Colors.white),
  'angelfish': (Color(0xFFDCE3EA), Color(0xFF3C4654)),
  'pufferfish': (Color(0xFF8CCB5E), Color(0xFFF4E38A)),
};

/// One fish facing right. [look] 0 Little, 1 Bright, 2 Glowing. [wag] runs 0..1 for the tail.
class FishPainter extends CustomPainter {
  FishPainter(this.species, this.look, {this.wag = 0, this.dim = false});
  final String species;
  final int look;
  final double wag;
  final bool dim;

  @override
  void paint(Canvas canvas, Size size) {
    final (body, accent) = _fishColors[species] ?? _fishColors['goldfish']!;
    final sat = look == 0 ? 0.75 : 1.0;
    Color c(Color x) => dim ? Color.lerp(x, const Color(0xFF9AA7B4), 0.7)! : Color.lerp(const Color(0xFFB0B8C0), x, sat)!;
    final w = size.width, h = size.height;
    final cy = h / 2;
    final tail = math.sin(wag * math.pi * 2) * h * 0.08;
    final p = Paint()..isAntiAlias = true;

    if (look == 2 && !dim) {
      canvas.drawOval(Rect.fromCenter(center: Offset(w * 0.5, cy), width: w * 1.0, height: h * 0.95),
          Paint()..color = c(body).withValues(alpha: 0.35)..maskFilter = const MaskFilter.blur(BlurStyle.normal, 8));
    }
    final round = species == 'pufferfish';
    final bodyRect = round ? Rect.fromCenter(center: Offset(w * 0.56, cy), width: w * 0.66, height: h * 0.8) : Rect.fromCenter(center: Offset(w * 0.56, cy), width: w * 0.7, height: h * (species == 'angelfish' ? 0.62 : 0.52));

    // Tail.
    final tailLen = species == 'betta' ? 0.36 : 0.26;
    final tp = Path()
      ..moveTo(bodyRect.left + w * 0.06, cy)
      ..quadraticBezierTo(w * 0.1, cy - h * 0.1 + tail, w * (0.28 - tailLen), cy - h * (species == 'betta' ? 0.45 : 0.3) + tail)
      ..quadraticBezierTo(w * 0.12, cy + tail, w * (0.28 - tailLen), cy + h * (species == 'betta' ? 0.45 : 0.3) + tail)
      ..quadraticBezierTo(w * 0.1, cy + h * 0.1 + tail, bodyRect.left + w * 0.06, cy)
      ..close();
    canvas.drawPath(tp, p..color = c(species == 'angelfish' ? accent : body).withValues(alpha: species == 'betta' ? 0.85 : 1));

    // Fins: dorsal and ventral.
    final finH = species == 'angelfish' ? 0.5 : species == 'betta' ? 0.36 : 0.22;
    canvas.drawPath(
        Path()
          ..moveTo(w * 0.4, bodyRect.top + h * 0.06)
          ..quadraticBezierTo(w * 0.5, cy - h * finH - h * 0.1, w * 0.68, bodyRect.top + h * 0.04)
          ..close(),
        p..color = c(species == 'angelfish' ? accent : body));
    if (species == 'angelfish' || species == 'betta') {
      canvas.drawPath(
          Path()
            ..moveTo(w * 0.42, bodyRect.bottom - h * 0.06)
            ..quadraticBezierTo(w * 0.5, cy + h * finH + h * 0.1, w * 0.66, bodyRect.bottom - h * 0.04)
            ..close(),
          p..color = c(species == 'angelfish' ? accent : body));
    }

    // Body with a soft belly.
    canvas.drawOval(bodyRect, p..color = c(body));
    if (species == 'goldfish' || species == 'pufferfish' || species == 'betta') {
      canvas.drawOval(Rect.fromLTWH(bodyRect.left + bodyRect.width * 0.25, cy, bodyRect.width * 0.6, bodyRect.height * 0.42), p..color = c(accent).withValues(alpha: 0.8));
    }
    canvas.save();
    canvas.clipPath(Path()..addOval(bodyRect));
    if (species == 'clownfish') {
      for (final x in [0.42, 0.62, 0.82]) {
        final r = Rect.fromCenter(center: Offset(bodyRect.left + bodyRect.width * x, cy), width: w * 0.09, height: h);
        canvas.drawRect(r.inflate(w * 0.015), p..color = c(const Color(0xFF1A1A1A)));
        canvas.drawRect(r, p..color = c(Colors.white));
      }
    } else if (species == 'angelfish') {
      for (final x in [0.35, 0.58]) {
        canvas.drawRect(Rect.fromCenter(center: Offset(bodyRect.left + bodyRect.width * x, cy), width: w * 0.06, height: h), p..color = c(accent));
      }
    } else if (species == 'pufferfish') {
      for (final (dx, dy) in [(0.3, -0.25), (0.5, -0.32), (0.4, -0.05), (0.62, -0.18)]) {
        canvas.drawCircle(Offset(bodyRect.left + bodyRect.width * dx, cy + bodyRect.height * dy), w * 0.025, p..color = c(const Color(0xFF3E6B2A)));
      }
    }
    canvas.restore();

    // Side fin, eye and mouth.
    canvas.drawOval(Rect.fromCenter(center: Offset(w * 0.6, cy + h * 0.08), width: w * 0.14, height: h * 0.12), p..color = c(species == 'angelfish' ? accent : body).withValues(alpha: 0.9));
    final eye = Offset(bodyRect.right - bodyRect.width * 0.2, cy - bodyRect.height * 0.12);
    canvas.drawCircle(eye, w * 0.065, p..color = Colors.white);
    canvas.drawCircle(eye + Offset(w * 0.015, 0), w * 0.035, p..color = const Color(0xFF14181C));
    canvas.drawCircle(eye + Offset(w * 0.025, -w * 0.012), w * 0.012, p..color = Colors.white);
    if (look == 2 && !dim) {
      final s = Paint()..color = Colors.white;
      for (final (dx, dy) in [(0.18, 0.18), (0.85, 0.12), (0.7, 0.9)]) {
        _sparkle(canvas, Offset(w * dx, h * dy), w * 0.05, s);
      }
    }
  }

  @override
  bool shouldRepaint(FishPainter old) => old.wag != wag || old.look != look || old.species != species || old.dim != dim;
}

void _sparkle(Canvas canvas, Offset c, double r, Paint p) => canvas.drawPath(
    Path()
      ..moveTo(c.dx, c.dy - r)
      ..quadraticBezierTo(c.dx, c.dy, c.dx + r, c.dy)
      ..quadraticBezierTo(c.dx, c.dy, c.dx, c.dy + r)
      ..quadraticBezierTo(c.dx, c.dy, c.dx - r, c.dy)
      ..quadraticBezierTo(c.dx, c.dy, c.dx, c.dy - r),
    p);

/// Plants and decorations, drawn into a square box with their base on the bottom edge.
class DecorPainter extends CustomPainter {
  DecorPainter(this.id, {this.sway = 0});
  final String id;
  final double sway;

  @override
  void paint(Canvas canvas, Size s) {
    final w = s.width, h = s.height;
    final p = Paint()..isAntiAlias = true;
    void blade(double x, double height, Color col, double bend, {double width = 0.08}) {
      final b = bend + sway * 0.06;
      canvas.drawPath(
          Path()
            ..moveTo(w * (x - width / 2), h)
            ..quadraticBezierTo(w * (x + b), h * (1 - height / 2), w * (x + b * 1.6), h * (1 - height))
            ..quadraticBezierTo(w * (x + b), h * (1 - height / 2) + 4, w * (x + width / 2), h)
            ..close(),
          p..color = col);
    }

    switch (id) {
      case 'seagrass':
        for (final (x, ht, bend) in [(0.3, 0.9, -0.08), (0.42, 1.0, 0.04), (0.55, 0.85, 0.1), (0.66, 0.7, -0.03)]) {
          blade(x, ht, const Color(0xFF4CAF6A), bend, width: 0.07);
        }
      case 'java_fern':
        for (final (x, ht, bend) in [(0.35, 0.75, -0.18), (0.5, 0.95, 0.0), (0.62, 0.8, 0.16), (0.45, 0.6, -0.05)]) {
          blade(x, ht, const Color(0xFF2E8B57), bend, width: 0.16);
        }
      case 'red_ludwigia':
        canvas.drawLine(Offset(w * 0.5, h), Offset(w * (0.5 + sway * 0.04), h * 0.05), p..color = const Color(0xFF9E2A3A)..strokeWidth = w * 0.04);
        for (var i = 0; i < 6; i++) {
          final y = h * (0.15 + i * 0.13);
          final x = w * (0.5 + sway * 0.04 * (1 - i / 6));
          canvas.drawOval(Rect.fromCenter(center: Offset(x - w * 0.12, y), width: w * 0.24, height: h * 0.07), p..color = const Color(0xFFD94A5C));
          canvas.drawOval(Rect.fromCenter(center: Offset(x + w * 0.12, y + h * 0.03), width: w * 0.24, height: h * 0.07), p..color = const Color(0xFFE5687A));
        }
      case 'rock_arch':
        canvas.drawPath(
            Path()
              ..moveTo(w * 0.08, h)
              ..cubicTo(w * 0.05, h * 0.2, w * 0.95, h * 0.2, w * 0.92, h)
              ..lineTo(w * 0.72, h)
              ..cubicTo(w * 0.72, h * 0.5, w * 0.28, h * 0.5, w * 0.28, h)
              ..close(),
            p..color = const Color(0xFF7C8796));
        canvas.drawOval(Rect.fromLTWH(w * 0.2, h * 0.38, w * 0.18, h * 0.08), p..color = const Color(0xFF98A2B0));
      case 'treasure_chest':
        final box = Rect.fromLTWH(w * 0.15, h * 0.5, w * 0.7, h * 0.48);
        canvas.drawRRect(RRect.fromRectAndRadius(box, Radius.circular(w * 0.05)), p..color = const Color(0xFF9A5B2C));
        canvas.drawRRect(RRect.fromRectAndCorners(Rect.fromLTWH(w * 0.15, h * 0.3, w * 0.7, h * 0.24), topLeft: Radius.circular(w * 0.2), topRight: Radius.circular(w * 0.2)), p..color = const Color(0xFFB36D36));
        canvas.drawRect(Rect.fromLTWH(w * 0.15, h * 0.52, w * 0.7, h * 0.06), p..color = Sea.gold);
        canvas.drawRect(Rect.fromLTWH(w * 0.45, h * 0.45, w * 0.1, h * 0.18), p..color = Sea.gold);
        _sparkle(canvas, Offset(w * 0.8, h * 0.28), w * 0.06, Paint()..color = Sea.gold);
      case 'castle':
        const wall = Color(0xFFB79CE0), roof = Color(0xFF8A62CF);
        canvas.drawRect(Rect.fromLTWH(w * 0.2, h * 0.45, w * 0.6, h * 0.55), p..color = wall);
        for (final x in [0.12, 0.62]) {
          canvas.drawRect(Rect.fromLTWH(w * x, h * 0.3, w * 0.26, h * 0.7), p..color = wall);
          canvas.drawPath(Path()..moveTo(w * (x - 0.02), h * 0.3)..lineTo(w * (x + 0.13), h * 0.05)..lineTo(w * (x + 0.28), h * 0.3)..close(), p..color = roof);
        }
        canvas.drawRRect(RRect.fromRectAndCorners(Rect.fromLTWH(w * 0.4, h * 0.68, w * 0.2, h * 0.32), topLeft: Radius.circular(w * 0.1), topRight: Radius.circular(w * 0.1)), p..color = const Color(0xFF5B3F8F));
        for (final x in [0.2, 0.7]) {
          canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTWH(w * x, h * 0.45, w * 0.08, h * 0.1), Radius.circular(w * 0.04)), p..color = const Color(0xFFFFE08A));
        }
      case 'shipwreck':
        canvas.save();
        canvas.translate(w / 2, h);
        canvas.rotate(-0.12);
        canvas.translate(-w / 2, -h);
        canvas.drawPath(
            Path()
              ..moveTo(w * 0.05, h * 0.62)
              ..lineTo(w * 0.95, h * 0.55)
              ..lineTo(w * 0.8, h * 0.98)
              ..lineTo(w * 0.15, h)
              ..close(),
            p..color = const Color(0xFF7A4B2A));
        for (final y in [0.72, 0.84]) {
          canvas.drawLine(Offset(w * 0.12, h * y), Offset(w * 0.86, h * (y - 0.04)), p..color = const Color(0xFF5E3820)..strokeWidth = 2);
        }
        canvas.drawLine(Offset(w * 0.5, h * 0.58), Offset(w * 0.48, h * 0.05), p..color = const Color(0xFF5E3820)..strokeWidth = w * 0.03);
        canvas.drawPath(Path()..moveTo(w * 0.5, h * 0.1)..lineTo(w * 0.82, h * 0.3)..lineTo(w * 0.5, h * 0.48)..close(), p..color = const Color(0xFFEDE3CF));
        canvas.restore();
    }
  }

  @override
  bool shouldRepaint(DecorPainter old) => old.sway != sway || old.id != id;
}

class _WaterPainter extends CustomPainter {
  _WaterPainter(this.t);
  final double t;
  @override
  void paint(Canvas canvas, Size s) {
    final r = Offset.zero & s;
    canvas.drawRect(r, Paint()..shader = const LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [Color(0xFF7FD0F2), Color(0xFF2F86D6), Color(0xFF1D5FB0)]).createShader(r));
    final ray = Paint()..color = Colors.white.withValues(alpha: 0.08);
    for (var i = 0; i < 4; i++) {
      final x = s.width * (0.15 + i * 0.25) + math.sin(t * math.pi * 2 + i) * 6;
      canvas.drawPath(Path()..moveTo(x, 0)..lineTo(x + 30, 0)..lineTo(x - 20, s.height * 0.75)..lineTo(x - 60, s.height * 0.75)..close(), ray);
    }
    canvas.drawRect(Rect.fromLTWH(0, 0, s.width, 6), Paint()..color = Colors.white.withValues(alpha: 0.35));
    // Dark hills, then sand.
    final hills = Path()..moveTo(0, s.height * 0.72);
    for (var x = 0.0; x <= s.width; x += s.width / 6) {
      hills.quadraticBezierTo(x + s.width / 12, s.height * 0.6, x + s.width / 6, s.height * 0.72);
    }
    hills
      ..lineTo(s.width, s.height)
      ..lineTo(0, s.height)
      ..close();
    canvas.drawPath(hills, Paint()..color = const Color(0xFF2560A8));
    final sand = Path()
      ..moveTo(0, s.height * 0.82)
      ..quadraticBezierTo(s.width * 0.3, s.height * 0.78, s.width * 0.55, s.height * 0.82)
      ..quadraticBezierTo(s.width * 0.8, s.height * 0.86, s.width, s.height * 0.8)
      ..lineTo(s.width, s.height)
      ..lineTo(0, s.height)
      ..close();
    canvas.drawPath(sand, Paint()..color = Sea.sand);
    final dot = Paint()..color = const Color(0xFFD9A54E);
    for (final (x, y) in [(0.12, 0.9), (0.33, 0.93), (0.52, 0.88), (0.78, 0.92), (0.9, 0.87)]) {
      canvas.drawOval(Rect.fromCenter(center: Offset(s.width * x, s.height * y), width: 8, height: 3), dot);
    }
    // Bubbles.
    final b = Paint()
      ..color = Colors.white.withValues(alpha: 0.5)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.2;
    for (var i = 0; i < 6; i++) {
      final phase = (t * 0.6 + i / 6) % 1;
      canvas.drawCircle(Offset(s.width * (0.2 + 0.13 * i) + math.sin(phase * 8 + i) * 4, s.height * (0.8 - phase * 0.8)), 2.0 + (i % 3), b);
    }
  }

  @override
  bool shouldRepaint(_WaterPainter old) => old.t != t;
}

// ---------------------------------------------------------------- the tank

/// Where a fish is at time [t] (seconds). Each look swims its own route: Little stays near home, Bright loops a figure of eight, Glowing crosses the tank.
({double x, double y, bool right}) fishRoute(int index, int look, double t) {
  final seed = index * 1.7;
  final homeX = 0.2 + 0.15 * index, homeY = 0.22 + 0.09 * (index % 4);
  double x, y, dx;
  switch (look) {
    case 0:
      x = homeX + 0.08 * math.sin(t * 0.5 + seed);
      y = homeY + 0.04 * math.sin(t * 0.9 + seed);
      dx = math.cos(t * 0.5 + seed);
    case 1:
      x = 0.5 + 0.3 * math.sin(t * 0.35 + seed);
      y = homeY + 0.1 * math.sin(t * 0.7 + seed);
      dx = math.cos(t * 0.35 + seed);
    default:
      x = 0.5 + 0.38 * math.sin(t * 0.28 + seed);
      y = 0.32 + 0.16 * math.sin(t * 0.56 + seed) + 0.03 * math.sin(t * 3 + seed);
      dx = math.cos(t * 0.28 + seed);
  }
  return (x: x.clamp(0.08, 0.92), y: y.clamp(0.1, 0.62), right: dx >= 0);
}

class Tank extends StatefulWidget {
  const Tank({super.key, required this.data, this.height = 220, this.onPlace});
  final Map<String, dynamic> data;
  final double height;

  /// Set when decorations can be dragged; called with the new position as fractions of the tank.
  final void Function(String id, double x, double y)? onPlace;
  @override
  State<Tank> createState() => _TankState();
}

class _TankState extends State<Tank> with SingleTickerProviderStateMixin {
  late final _ticker = createTicker((d) => setState(() => _t = d.inMicroseconds / 1e6));
  double _t = 0;
  final _drag = <String, Offset>{};
  final _greet = <String, double>{}; // fish id -> time of the tap

  @override
  void dispose() {
    _ticker.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final still = reduceMotion(context);
    // Swims only when the person allows motion.
    if (still == _ticker.isActive) still ? _ticker.stop() : _ticker.start();
    final t = still ? 0.0 : _t;
    final fish = (widget.data['fish'] as List).where((f) => f['owned'] == true).toList();
    final items = (widget.data['items'] as List).where((i) => i['owned'] == true).toList();
    return LayoutBuilder(builder: (context, box) {
      final w = box.maxWidth, h = widget.height;
      final decoSize = h * 0.36;
      return SizedBox(
        height: h,
        child: Semantics(
          label: 'Your tank: ${fish.length} fish (${fish.map((f) => f['name']).join(', ')})${items.isEmpty ? '' : ', with ${items.map((i) => i['name']).join(', ')}'}.',
          child: ClipRect(
            child: Stack(children: [
              Positioned.fill(child: CustomPaint(painter: _WaterPainter(t * 0.1))),
              for (final i in items)
                () {
                  final pos = _drag[i['id']] ?? Offset((i['x'] as num).toDouble(), (i['y'] as num).toDouble());
                  final size = decoSize * (i['id'] == 'shipwreck' || i['id'] == 'castle' ? 1.15 : 0.85);
                  final art = CustomPaint(size: Size.square(size), painter: DecorPainter(i['id'], sway: still ? 0 : math.sin(t * 1.2 + pos.dx * 5)));
                  return Positioned(
                    left: pos.dx * w - size / 2,
                    top: pos.dy * h - size,
                    child: widget.onPlace == null
                        ? art
                        : GestureDetector(
                            onPanUpdate: (d) => setState(() {
                              final p = _drag[i['id']] ?? pos;
                              _drag[i['id']] = Offset((p.dx + d.delta.dx / w).clamp(0.05, 0.95), (p.dy + d.delta.dy / h).clamp(0.55, 0.95));
                            }),
                            onPanEnd: (_) {
                              final p = _drag[i['id']]!;
                              widget.onPlace!(i['id'], p.dx, p.dy);
                            },
                            child: Semantics(label: '${i['name']}, drag to move', child: art),
                          ),
                  );
                }(),
              for (final (n, f) in fish.indexed)
                () {
                  final look = f['look'] as int;
                  final r = fishRoute(n, look, t);
                  final size = h * (0.2 + 0.05 * look) * (f['id'] == 'pufferfish' ? 0.9 : 1);
                  final since = _t - (_greet[f['id']] ?? -10);
                  final trick = look == 2 && since < 1.4 ? since / 1.4 : 0.0;
                  return Positioned(
                    left: r.x * w - size / 2,
                    top: r.y * h - size / 2 - math.sin(trick * math.pi) * h * 0.08,
                    child: GestureDetector(
                      onTap: () => setState(() => _greet[f['id']] = _t),
                      child: Stack(clipBehavior: Clip.none, children: [
                        Transform.rotate(
                          angle: trick * math.pi * 2,
                          child: Transform.flip(flipX: !r.right, child: CustomPaint(size: Size(size, size * 0.8), painter: FishPainter(f['id'], look, wag: still ? 0 : (t * 1.6 + n * 0.3) % 1))),
                        ),
                        if (since < 1.6)
                          Positioned(
                            top: -size * 0.45,
                            left: size * 0.3,
                            child: Container(
                              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                              decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(10)),
                              child: Text(look == 2 ? 'Watch this!' : 'Hi!', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Sea.ink)),
                            ),
                          ),
                      ]),
                    ),
                  );
                }(),
            ]),
          ),
        ),
      );
    });
  }
}

class CoinPill extends StatelessWidget {
  const CoinPill(this.coins, {super.key});
  final int coins;
  @override
  Widget build(BuildContext context) => Semantics(
        label: '$coins coins',
        excludeSemantics: true,
        child: Container(
          padding: const EdgeInsets.fromLTRB(8, 5, 12, 5),
          decoration: BoxDecoration(color: Sea.gold, borderRadius: BorderRadius.circular(20), border: Border.all(color: const Color(0xFFE0A800), width: 1.5)),
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            const Icon(Icons.monetization_on_outlined, size: 18, color: Sea.goldInk),
            const SizedBox(width: 4),
            Text('$coins', style: const TextStyle(fontWeight: FontWeight.w800, color: Sea.goldInk, fontSize: 15)),
          ]),
        ),
      );
}

/// The tank on Today. Hidden on hard days by the caller.
class AquariumCard extends StatelessWidget {
  const AquariumCard({super.key, this.version = 0});
  final int version;
  @override
  Widget build(BuildContext context) => Remote('/aquarium?today=${todayLocal()}', cacheKey: 'aquarium', version: version, quiet: true, builder: (context, d, remote) => [
        Container(
          margin: const EdgeInsets.only(bottom: 12),
          decoration: BoxDecoration(color: Sea.deep, borderRadius: BorderRadius.circular(18), border: Border.all(color: Sea.mid, width: 3)),
          clipBehavior: Clip.antiAlias,
          child: Material(
            color: Colors.transparent,
            child: InkWell(
              onTap: () => push(context, const AquariumPage()),
              child: Column(children: [
                Tank(data: d, height: 170),
                Padding(
                  padding: const EdgeInsets.fromLTRB(12, 8, 12, 10),
                  child: Row(children: [
                    CoinPill(d['coins']),
                    const Spacer(),
                    const Text('Visit aquarium', style: TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: 15)),
                    const SizedBox(width: 6),
                    const Icon(Icons.arrow_forward, color: Colors.white, size: 18),
                  ]),
                ),
              ]),
            ),
          ),
        ),
      ]);
}

// ---------------------------------------------------------------- the aquarium page

class AquariumPage extends StatefulWidget {
  const AquariumPage({super.key});
  @override
  State<AquariumPage> createState() => _AquariumPageState();
}

class _AquariumPageState extends State<AquariumPage> with ServerActions {
  int _tab = 0;
  Map<String, dynamic>? _data;

  Future<void> _post(String path, Map<String, dynamic> body, {String? ok}) => act(() async {
        final d = await Session.of(context).api.call(path, method: 'POST', body: {'today': todayLocal(), ...body});
        if (mounted) setState(() => _data = d);
      }, ok: ok);

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Theme(
      data: theme.copyWith(
        scaffoldBackgroundColor: Sea.deep,
        appBarTheme: theme.appBarTheme.copyWith(backgroundColor: Sea.deep, foregroundColor: Colors.white),
      ),
      child: AppPage(title: 'My Aquarium', children: [
        Remote('/aquarium?today=${todayLocal()}', cacheKey: 'aquarium', builder: (context, fresh, remote) {
          final d = _data ?? fresh;
          return [
            Row(children: [
              const Expanded(child: Text('Care for yourself, and the tank grows.', style: TextStyle(color: Colors.white70))),
              CoinPill(d['coins']),
            ]),
            const SizedBox(height: 10),
            Container(
              decoration: BoxDecoration(borderRadius: BorderRadius.circular(18), border: Border.all(color: Sea.gold, width: 4)),
              clipBehavior: Clip.antiAlias,
              child: Tank(data: d, height: 250, onPlace: remote.live ? (id, x, y) => _post('/aquarium/place', {'item': id, 'x': x, 'y': y}) : null),
            ),
            const SizedBox(height: 10),
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(color: Sea.ink.withValues(alpha: 0.6), borderRadius: BorderRadius.circular(12)),
              child: const Text('Tap a fish to say hello. Drag decorations to move them.', textAlign: TextAlign.center, style: TextStyle(color: Colors.white)),
            ),
            const SizedBox(height: 10),
            ...messages,
            FilledButton(
              style: FilledButton.styleFrom(backgroundColor: Sea.coral, foregroundColor: Colors.white, disabledBackgroundColor: Sea.coral.withValues(alpha: 0.5), disabledForegroundColor: Colors.white),
              onPressed: d['fed_today'] == true || busy || !remote.live ? null : () => _post('/aquarium/feed', {}, ok: 'Fed. Your fish are happy for today.'),
              child: Text(d['fed_today'] == true ? 'Fed today' : 'Feed the fish · free'),
            ),
            const SizedBox(height: 12),
            Row(children: [
              for (final (i, t) in ['Fish', 'Shop', 'Badges'].indexed) ...[
                if (i > 0) const SizedBox(width: 8),
                Expanded(
                  child: Semantics(
                    selected: _tab == i,
                    child: FilledButton(
                      style: FilledButton.styleFrom(backgroundColor: _tab == i ? Sea.gold : Sea.mid, foregroundColor: _tab == i ? Sea.goldInk : Colors.white),
                      onPressed: () => setState(() => _tab = i),
                      child: Text(t),
                    ),
                  ),
                ),
              ],
            ]),
            const SizedBox(height: 12),
            Swap(
              child: Column(key: ValueKey(_tab), crossAxisAlignment: CrossAxisAlignment.stretch, children: switch (_tab) {
                0 => [for (final f in d['fish']) _FishCard(f, coins: d['coins'], enabled: remote.live && !busy, post: _post)],
                1 => [_Shop(d, enabled: remote.live && !busy, post: _post)],
                _ => [for (final b in d['badges']) _Badge(b)],
              }),
            ),
          ];
        }),
      ]),
    );
  }
}

class _Card extends StatelessWidget {
  const _Card({required this.child});
  final Widget child;
  @override
  Widget build(BuildContext context) => Container(
        margin: const EdgeInsets.only(bottom: 12),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(color: Sea.card, borderRadius: BorderRadius.circular(16), border: Border.all(color: const Color(0xFFBFE3F7), width: 2)),
        child: DefaultTextStyle.merge(style: const TextStyle(color: Sea.ink), child: child),
      );
}

typedef _Post = Future<void> Function(String path, Map<String, dynamic> body, {String? ok});

class _FishCard extends StatelessWidget {
  const _FishCard(this.f, {required this.coins, required this.enabled, required this.post});
  final Map<String, dynamic> f;
  final int coins;
  final bool enabled;
  final _Post post;

  @override
  Widget build(BuildContext context) {
    final owned = f['owned'] == true;
    final look = f['look'] as int;
    final happy = f['happiness'] as int;
    final up = f['upgrade_price'] as int?, adopt = f['adopt_price'] as int?;
    final barColor = happy >= 70 ? const Color(0xFF4CAF6A) : happy >= 45 ? const Color(0xFFF59E0B) : const Color(0xFF94A3B8);
    return _Card(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Container(
            width: 76,
            height: 64,
            decoration: BoxDecoration(color: Sea.light, borderRadius: BorderRadius.circular(12)),
            child: Center(child: CustomPaint(size: const Size(60, 48), painter: FishPainter(f['id'], owned ? look : 0, dim: !owned))),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(f['name'], style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 17)),
              Text(f['blurb'], style: const TextStyle(fontSize: 13)),
              if (owned) ...[
                const SizedBox(height: 4),
                Row(children: [
                  Text(f['mood'], style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13)),
                  const Spacer(),
                  Text('$happy/100', style: const TextStyle(fontSize: 12)),
                ]),
                const SizedBox(height: 3),
                Semantics(
                  label: '${f['name']} happiness $happy of 100',
                  excludeSemantics: true,
                  child: ClipRRect(borderRadius: BorderRadius.circular(4), child: LinearProgressIndicator(value: happy / 100, minHeight: 7, color: barColor, backgroundColor: Colors.white)),
                ),
              ],
            ]),
          ),
        ]),
        const SizedBox(height: 10),
        Row(children: [
          for (final (i, name) in (f['looks'] as List).indexed) ...[
            if (i > 0) const SizedBox(width: 6),
            Expanded(
              child: Semantics(
                label: '$name look${owned && i <= look ? '' : ', locked'}',
                excludeSemantics: true,
                child: Container(
                  padding: const EdgeInsets.symmetric(vertical: 6),
                  decoration: BoxDecoration(
                    color: owned && i <= look ? Sea.light : const Color(0xFFD5DEE6),
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: owned && i == look ? Sea.mid : Colors.transparent, width: 2),
                  ),
                  child: Column(children: [
                    CustomPaint(size: const Size(34, 26), painter: FishPainter(f['id'], i, dim: !(owned && i <= look))),
                    Text(name, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600)),
                  ]),
                ),
              ),
            ),
          ],
        ]),
        const SizedBox(height: 10),
        if (!owned)
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: Sea.gold, foregroundColor: Sea.goldInk),
            onPressed: enabled && coins >= adopt! ? () => post('/aquarium/adopt', {'fish': f['id']}, ok: '${f['name']} joined your tank.') : null,
            child: Text(coins >= adopt! ? 'Adopt · $adopt coins' : 'Adopt · $adopt coins (${adopt - coins} more)'),
          )
        else
          Row(children: [
            Expanded(
              child: FilledButton(
                style: FilledButton.styleFrom(backgroundColor: Sea.mid, foregroundColor: Colors.white),
                onPressed: enabled && f['cheered_today'] != true ? () => post('/aquarium/cheer', {'fish': f['id']}, ok: '${f['name']} wiggles happily.') : null,
                child: Text(f['cheered_today'] == true ? 'Cheered today' : 'Cheer up'),
              ),
            ),
            if (up != null) ...[
              const SizedBox(width: 8),
              Expanded(
                child: FilledButton(
                  style: FilledButton.styleFrom(backgroundColor: Sea.gold, foregroundColor: Sea.goldInk),
                  onPressed: enabled && coins >= up ? () => post('/aquarium/upgrade', {'fish': f['id']}, ok: '${f['name']} is now ${(f['looks'] as List)[look + 1]}.') : null,
                  child: Text('Upgrade · $up'),
                ),
              ),
            ],
          ]),
        if (owned && look == 2) const Padding(padding: EdgeInsets.only(top: 6), child: Text('Fully grown: tap it in the tank to see its trick.', style: TextStyle(fontSize: 12))),
      ]),
    );
  }
}

class _Shop extends StatelessWidget {
  const _Shop(this.d, {required this.enabled, required this.post});
  final Map<String, dynamic> d;
  final bool enabled;
  final _Post post;
  @override
  Widget build(BuildContext context) => LayoutBuilder(builder: (context, box) {
        final cols = box.maxWidth > 500 ? 3 : 2;
        final w = (box.maxWidth - 10 * (cols - 1)) / cols;
        return Wrap(spacing: 10, children: [
          for (final i in d['items'])
            SizedBox(
              width: w,
              child: _Card(
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  Container(
                    height: 80,
                    decoration: BoxDecoration(gradient: const LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [Sea.light, Sea.mid]), borderRadius: BorderRadius.circular(10)),
                    child: Center(child: CustomPaint(size: const Size.square(64), painter: DecorPainter(i['id']))),
                  ),
                  const SizedBox(height: 6),
                  Text(i['name'], style: const TextStyle(fontWeight: FontWeight.w800)),
                  Text(i['kind'] == 'plant' ? 'Live plant. Fish stay cheerful longer.' : 'Decoration', style: const TextStyle(fontSize: 12)),
                  const SizedBox(height: 6),
                  if (i['owned'] == true)
                    const Row(children: [Icon(Icons.check, size: 16), SizedBox(width: 4), Text('In your tank', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 13))])
                  else
                    FilledButton(
                      style: FilledButton.styleFrom(backgroundColor: Sea.gold, foregroundColor: Sea.goldInk, padding: EdgeInsets.zero),
                      onPressed: enabled && d['coins'] >= i['price'] ? () => post('/aquarium/buy', {'item': i['id']}, ok: '${i['name']} added. Drag it where you like.') : null,
                      child: Text('Buy · ${i['price']}'),
                    ),
                ]),
              ),
            ),
        ]);
      });
}

class _Badge extends StatelessWidget {
  const _Badge(this.b);
  final Map<String, dynamic> b;
  @override
  Widget build(BuildContext context) {
    final earned = b['earned'] == true;
    return _Card(
      child: Row(children: [
        CircleAvatar(radius: 22, backgroundColor: earned ? Sea.gold : const Color(0xFFD5DEE6), child: Icon(earned ? Icons.emoji_events_outlined : Icons.lock_outline, color: earned ? Sea.goldInk : Sea.ink)),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(b['name'], style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
            Text(earned ? (b['goal'] == 1 ? b['text'] : 'Done: ${b['goal']} ${b['text']}') : b['goal'] == 1 ? b['text'] : '${b['progress']} of ${b['goal']} ${b['text']}', style: const TextStyle(fontSize: 13)),
          ]),
        ),
      ]),
    );
  }
}
