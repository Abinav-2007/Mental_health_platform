// Widgets matching web/src/ui.tsx.
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import 'help.dart';
import 'motion.dart';
import 'shared.dart';
import 'theme.dart';

enum Kind { neutral, info, good, warn, bad }

const _kindBg = {Kind.neutral: Color(0xFFEDEBE4), Kind.info: Palette.infoBg, Kind.good: Palette.okBg, Kind.warn: Palette.warnBg, Kind.bad: Palette.errBg};
const _kindInk = {Kind.neutral: Palette.ink, Kind.info: Palette.ink, Kind.good: Color(0xFF1E5A35), Kind.warn: Palette.warnInk, Kind.bad: Color(0xFF7D1A23)};
const _kindIcon = {Kind.neutral: Icons.info_outline, Kind.info: Icons.info_outline, Kind.good: Icons.check_circle_outline, Kind.warn: Icons.warning_amber_rounded, Kind.bad: Icons.error_outline};

/// A scrolling page: heading in the app bar, content no wider than is comfortable to read.
class AppPage extends StatelessWidget {
  const AppPage({super.key, required this.title, required this.children, this.help = true, this.controller});
  final String title;
  final List<Widget> children;

  /// Every page has the Help button, except Help itself.
  final bool help;
  final ScrollController? controller;
  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Semantics(header: true, child: Text(title)), actions: [if (help) const HelpButton(), const SizedBox(width: 12)]),
        body: PageBody(controller: controller, children: children),
      );
}

class PageBody extends StatelessWidget {
  const PageBody({super.key, required this.children, this.controller, this.maxWidth = 720});
  final List<Widget> children;
  final ScrollController? controller;
  final double maxWidth;
  @override
  Widget build(BuildContext context) => SingleChildScrollView(
        controller: controller,
        keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
        child: Center(
          child: ConstrainedBox(
            constraints: BoxConstraints(maxWidth: maxWidth),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              for (final (i, c) in children.indexed) Entrance(index: i, child: c),
            ]),
          ),
        ),
      );
}

class SectionCard extends StatelessWidget {
  const SectionCard({super.key, this.title, required this.children, this.color});
  final String? title;
  final List<Widget> children;
  final Color? color;
  @override
  Widget build(BuildContext context) => Container(
        margin: const EdgeInsets.only(bottom: 14),
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(color: color ?? Palette.card, borderRadius: BorderRadius.circular(16), border: Border.all(color: Palette.line)),
        // Ink and list tiles need a Material between them and the coloured box.
        child: Material(
          type: MaterialType.transparency,
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            if (title != null) Padding(padding: const EdgeInsets.only(bottom: 10), child: H2(title!)),
            ...children,
          ]),
        ),
      );
}

class H2 extends StatelessWidget {
  const H2(this.text, {super.key});
  final String text;
  @override
  Widget build(BuildContext context) => Semantics(header: true, child: Text(text, style: Theme.of(context).textTheme.titleMedium));
}

class Muted extends StatelessWidget {
  const Muted(this.text, {super.key, this.small = false});
  final String text;
  final bool small;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: Text(text, style: TextStyle(color: Palette.muted, fontSize: small ? 13 : 15)),
      );
}

/// A message that announces itself to screen readers. Errors interrupt; the rest wait.
class AlertBox extends StatelessWidget {
  const AlertBox(this.text, {super.key, this.kind = Kind.info, this.onClose, this.action});
  final String text;
  final Kind kind;
  final VoidCallback? onClose;
  final Widget? action;
  @override
  Widget build(BuildContext context) => Entrance(
        child: Container(
          margin: const EdgeInsets.only(bottom: 12),
          padding: const EdgeInsets.fromLTRB(12, 8, 4, 8),
          decoration: BoxDecoration(color: _kindBg[kind], borderRadius: BorderRadius.circular(12)),
          child: Row(children: [
            Icon(_kindIcon[kind], color: _kindInk[kind], size: 20),
            const SizedBox(width: 10),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Padding(padding: const EdgeInsets.symmetric(vertical: 4), child: Semantics(liveRegion: true, child: Text(text, style: TextStyle(color: _kindInk[kind])))),
                ?action,
              ]),
            ),
            if (onClose != null) IconButton(onPressed: onClose, icon: Icon(Icons.close, color: _kindInk[kind], size: 20), tooltip: 'Dismiss message'),
          ]),
        ),
      );
}

class Loading extends StatelessWidget {
  const Loading([this.label = 'Loading…']) : super(key: const ValueKey('loading'));
  final String label;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 16),
        child: Row(children: [
          const SizedBox.square(dimension: 18, child: CircularProgressIndicator(strokeWidth: 2.5)),
          const SizedBox(width: 12),
          Flexible(child: Text(label, style: const TextStyle(color: Palette.muted))),
        ]),
      );
}

class StatusBadge extends StatelessWidget {
  const StatusBadge(this.text, {super.key, this.kind = Kind.neutral});
  final String text;
  final Kind kind;
  @override
  Widget build(BuildContext context) => AnimatedContainer(
        duration: motion(context),
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
        decoration: BoxDecoration(color: _kindBg[kind], borderRadius: BorderRadius.circular(99)),
        child: Text(text, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w500, color: _kindInk[kind])),
      );
}

/// Buttons and badges that wrap on narrow screens.
class Wrapped extends StatelessWidget {
  const Wrapped(this.children, {super.key});
  final List<Widget> children;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 6),
        child: Wrap(spacing: 8, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: children),
      );
}

class Field extends StatelessWidget {
  const Field(this.label, this.controller, {super.key, this.error, this.hint, this.maxLength, this.lines = 1, this.obscure = false, this.keyboard, this.autofill, this.onSubmit, this.onChanged, this.autofocus = false});
  final String label;
  final TextEditingController controller;
  final String? error;
  final String? hint;
  final int? maxLength;
  final int lines;
  final bool obscure;
  final TextInputType? keyboard;
  final String? autofill;
  final VoidCallback? onSubmit;
  final ValueChanged<String>? onChanged;
  final bool autofocus;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 8),
        child: TextField(
          controller: controller,
          minLines: lines,
          maxLines: obscure ? 1 : (lines == 1 ? 1 : lines + 8),
          maxLength: maxLength,
          obscureText: obscure,
          autocorrect: !obscure,
          enableSuggestions: !obscure,
          autofocus: autofocus,
          keyboardType: keyboard ?? (lines > 1 ? TextInputType.multiline : null),
          textCapitalization: keyboard == null && !obscure ? TextCapitalization.sentences : TextCapitalization.none,
          autofillHints: autofill == null ? null : [autofill!],
          onChanged: onChanged,
          onSubmitted: onSubmit == null ? null : (_) => onSubmit!(),
          decoration: InputDecoration(
            labelText: label,
            alignLabelWithHint: lines > 1,
            helperText: hint,
            errorText: error,
            // The limit is enforced quietly; the counter shows once it is getting close.
            counterText: maxLength != null && controller.text.length > maxLength! * 0.8 ? null : '',
          ),
        ),
      );
}

class Select<T> extends StatelessWidget {
  const Select(this.label, {super.key, required this.value, required this.options, required this.onChanged, this.error});
  final String label;
  final T value;
  final Map<T, String> options;
  final ValueChanged<T> onChanged;
  final String? error;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 8),
        child: DropdownButtonFormField<T>(
          key: ValueKey(value),
          initialValue: value,
          isExpanded: true,
          decoration: InputDecoration(labelText: label, errorText: error),
          items: [for (final e in options.entries) DropdownMenuItem(value: e.key, child: Text(e.value, overflow: TextOverflow.ellipsis))],
          onChanged: (v) => onChanged(v as T),
        ),
      );
}

class Check extends StatelessWidget {
  const Check(this.label, this.value, this.onChanged, {super.key, this.error});
  final String label;
  final bool value;
  final ValueChanged<bool> onChanged;
  final String? error;
  @override
  Widget build(BuildContext context) => CheckboxListTile(
        value: value,
        onChanged: (v) => onChanged(v!),
        title: Text(label),
        subtitle: error == null ? null : Text(error!, style: const TextStyle(color: Palette.danger)),
        controlAffinity: ListTileControlAffinity.leading,
        contentPadding: EdgeInsets.zero,
      );
}

/// A 1–5 single-tap scale.
class ScaleInput extends StatelessWidget {
  const ScaleInput(this.label, {super.key, required this.value, required this.onChanged, required this.low, required this.high, this.optional = true, this.error});
  final String label;
  final int? value;
  final ValueChanged<int> onChanged;
  final String low;
  final String high;
  final bool optional;
  final String? error;
  @override
  Widget build(BuildContext context) => Semantics(
        container: true,
        explicitChildNodes: true,
        label: optional ? '$label (optional)' : label,
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 8),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            ExcludeSemantics(
              child: Text.rich(TextSpan(text: label, style: const TextStyle(fontWeight: FontWeight.w500), children: [
                if (optional) const TextSpan(text: ' (optional)', style: TextStyle(color: Palette.muted, fontWeight: FontWeight.w400)),
              ])),
            ),
            const SizedBox(height: 6),
            Row(children: [
              for (var n = 1; n <= 5; n++)
                Expanded(
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 4),
                    child: _ScaleOption(n: n, selected: value == n, name: '$label: $n of 5${n == 1 ? ' ($low)' : n == 5 ? ' ($high)' : ''}', onTap: () => onChanged(n)),
                  ),
                ),
            ]),
            const SizedBox(height: 4),
            ExcludeSemantics(
              child: Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
                Text(low, style: const TextStyle(fontSize: 12, color: Palette.muted)),
                Text(high, style: const TextStyle(fontSize: 12, color: Palette.muted)),
              ]),
            ),
            if (error != null) Text(error!, style: const TextStyle(color: Palette.danger, fontSize: 13)),
          ]),
        ),
      );
}

class _ScaleOption extends StatelessWidget {
  const _ScaleOption({required this.n, required this.selected, required this.name, required this.onTap});
  final int n;
  final bool selected;
  final String name;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => Semantics(
        label: name,
        inMutuallyExclusiveGroup: true,
        checked: selected,
        excludeSemantics: true,
        onTap: onTap,
        child: AnimatedScale(
          scale: selected ? 1.05 : 1,
          duration: motion(context, 180),
          curve: Curves.easeOutBack,
          child: Material(
            color: selected ? Palette.brand : Palette.bg,
            animationDuration: motion(context, 180),
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12), side: BorderSide(color: selected ? Palette.brand : Palette.line)),
            child: InkWell(
              borderRadius: BorderRadius.circular(12),
              onTap: onTap,
              child: SizedBox(
                height: 48,
                child: Center(child: Text('$n', style: TextStyle(fontWeight: FontWeight.w700, color: selected ? Colors.white : Palette.ink))),
              ),
            ),
          ),
        ),
      );
}

/// A large tappable row that leads somewhere. Dips slightly while pressed.
class LinkTile extends StatefulWidget {
  const LinkTile({super.key, required this.title, this.subtitle, this.icon, required this.onTap, this.trailing});
  final String title;
  final String? subtitle;
  final IconData? icon;
  final VoidCallback onTap;
  final Widget? trailing;
  @override
  State<LinkTile> createState() => _LinkTileState();
}

class _LinkTileState extends State<LinkTile> {
  bool _down = false;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: 10),
        child: AnimatedScale(
          scale: _down ? 0.98 : 1,
          duration: motion(context, 120),
          child: Material(
            color: Palette.card,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: const BorderSide(color: Palette.line)),
            clipBehavior: Clip.antiAlias,
            child: InkWell(
              onTap: widget.onTap,
              onHighlightChanged: (d) => setState(() => _down = d),
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Row(children: [
                  if (widget.icon != null) ...[
                    Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(color: Palette.brandSoft, borderRadius: BorderRadius.circular(12)),
                      child: Icon(widget.icon, color: Palette.brand),
                    ),
                    const SizedBox(width: 14),
                  ],
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(widget.title, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
                      if (widget.subtitle != null) Text(widget.subtitle!, style: const TextStyle(color: Palette.muted), maxLines: 3, overflow: TextOverflow.ellipsis),
                    ]),
                  ),
                  widget.trailing ?? const Icon(Icons.chevron_right, color: Palette.muted),
                ]),
              ),
            ),
          ),
        ),
      );
}

Future<void> openUrl(BuildContext context, String url) async {
  final messenger = ScaffoldMessenger.maybeOf(context);
  final ok = await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication).catchError((_) => false);
  if (!ok) messenger?.showSnackBar(SnackBar(content: Text('Could not open ${url.replaceFirst('tel:', '')} from here.')));
}

class CallRow extends StatelessWidget {
  const CallRow({super.key, required this.label, required this.tel, required this.note});
  final String label;
  final String tel;
  final String note;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 6),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          FilledButton.icon(
            style: FilledButton.styleFrom(backgroundColor: Palette.help),
            onPressed: () => openUrl(context, tel),
            icon: const Icon(Icons.call),
            label: Text(label),
          ),
          const SizedBox(height: 4),
          Text(note),
        ]),
      );
}

class HelpLineList extends StatelessWidget {
  const HelpLineList({super.key});
  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        for (final l in helpLines) CallRow(label: 'Call ${l['number']}', tel: l['tel'], note: '${l['name']}. ${l['note']}.'),
      ]);
}

class HelpCard extends StatelessWidget {
  const HelpCard({super.key, this.text});
  final String? text;
  @override
  Widget build(BuildContext context) => Entrance(
        child: Container(
          margin: const EdgeInsets.only(bottom: 14),
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(color: Palette.errBg, borderRadius: BorderRadius.circular(16), border: Border.all(color: Palette.help, width: 2)),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            const H2('You deserve support right now'),
            const SizedBox(height: 6),
            Semantics(
              liveRegion: true,
              child: Text(text ?? "If you're in distress or thinking about harming yourself, please contact a person now. This app is not monitored and cannot respond in an emergency."),
            ),
            const SizedBox(height: 6),
            const HelpLineList(),
          ]),
        ),
      );
}

/// Scrollable dialog. [builder] gets a context whose Navigator.pop closes it.
Future<T?> showAppDialog<T>(BuildContext context, String title, List<Widget> Function(BuildContext) builder, {double maxWidth = 560}) => showDialog<T>(
      context: context,
      animationStyle: reduceMotion(context) ? AnimationStyle.noAnimation : null,
      builder: (context) => AlertDialog(
        title: Text(title),
        scrollable: true,
        insetPadding: const EdgeInsets.all(20),
        content: SizedBox(
          width: maxWidth,
          child: Builder(builder: (context) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: builder(context))),
        ),
      ),
    );

ButtonStyle get dangerStyle => OutlinedButton.styleFrom(foregroundColor: Palette.danger, side: const BorderSide(color: Palette.danger));

void push(BuildContext context, Widget page) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => page));
