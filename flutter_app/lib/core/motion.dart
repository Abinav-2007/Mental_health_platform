// The app's small motion vocabulary. Every duration goes through [motion], which is zero when the system asks for no animation.
import 'package:material_ui/material_ui.dart';

const motionCurve = Curves.easeOutCubic;
bool reduceMotion(BuildContext context) => MediaQuery.disableAnimationsOf(context);
Duration motion(BuildContext context, [int ms = 250]) => reduceMotion(context) ? Duration.zero : Duration(milliseconds: ms);

/// Fades and lifts a widget into place the first time it appears; [index] staggers siblings.
class Entrance extends StatefulWidget {
  const Entrance({super.key, required this.child, this.index = 0});
  final Widget child;
  final int index;
  @override
  State<Entrance> createState() => _EntranceState();
}

class _EntranceState extends State<Entrance> with SingleTickerProviderStateMixin {
  late final _delay = 45 * widget.index.clamp(0, 6);
  late final _c = AnimationController(vsync: this, duration: Duration(milliseconds: 280 + _delay));
  late final _a = CurvedAnimation(parent: _c, curve: Interval(_delay / (280 + _delay), 1, curve: motionCurve));
  bool _started = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_started) return;
    _started = true;
    reduceMotion(context) ? _c.value = 1 : _c.forward();
  }

  @override
  void dispose() {
    _a.dispose();
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => FadeTransition(
        opacity: _a,
        child: SlideTransition(position: Tween(begin: const Offset(0, 0.04), end: Offset.zero).animate(_a), child: widget.child),
      );
}

/// Eases height changes. Left out entirely for reduced motion, because AnimatedSize cannot run with a zero duration.
class EaseSize extends StatelessWidget {
  const EaseSize({super.key, required this.child});
  final Widget child;
  @override
  Widget build(BuildContext context) =>
      reduceMotion(context) ? child : AnimatedSize(duration: motion(context), curve: motionCurve, alignment: Alignment.topCenter, child: child);
}

/// Cross-fades between states (loading, error, content) and eases the height change. Give each state its own key.
class Swap extends StatelessWidget {
  const Swap({super.key, required this.child});
  final Widget child;
  @override
  Widget build(BuildContext context) => EaseSize(
        child: AnimatedSwitcher(
          duration: motion(context),
          switchInCurve: motionCurve,
          layoutBuilder: (current, previous) => Stack(
            alignment: Alignment.topLeft,
            children: [
              // Outgoing content fades without holding the old height or staying readable to screen readers.
              for (final p in previous) Positioned.fill(child: ExcludeSemantics(child: IgnorePointer(child: ClipRect(child: OverflowBox(alignment: Alignment.topLeft, maxHeight: double.infinity, child: p))))),
              ?current,
            ],
          ),
          child: child,
        ),
      );
}
