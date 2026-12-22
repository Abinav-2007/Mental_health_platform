import 'package:material_ui/material_ui.dart';

import '../core/remote.dart';
import '../core/shared.dart';
import '../core/theme.dart';
import '../core/ui.dart';

/// A dialog that edits something and saves it. Stays open on errors; resolves to true once saved.
Future<bool> showForm(BuildContext context, String title, {required FormFields fields, required Future<void> Function() save, String saveLabel = 'Save'}) async =>
    await showAppDialog<bool>(context, title, (_) => [_FormDialog(fields, save, saveLabel)]) ?? false;

/// Builds the fields; `error('name')` is the server's message for that field.
typedef FormFields = List<Widget> Function(String? Function(String field) error, Changed changed);

/// Redraws the form. Takes the assignment it follows, as in `changed(status = v)`.
typedef Changed = void Function([Object? assigned]);

class _FormDialog extends StatefulWidget {
  const _FormDialog(this.fields, this.save, this.saveLabel);
  final FormFields fields;
  final Future<void> Function() save;
  final String saveLabel;
  @override
  State<_FormDialog> createState() => _FormDialogState();
}

class _FormDialogState extends State<_FormDialog> with ServerActions {
  @override
  Widget build(BuildContext context) {
    var shownByField = false; // so the same message is not repeated at the top
    final fields = widget.fields((f) {
      final m = error?.field(f);
      if (m != null && m == error!.message) shownByField = true;
      return m;
    }, ([_]) => setState(() {}));
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        if (!shownByField) ...messages,
        ...fields,
        const SizedBox(height: 8),
        Wrapped([
          FilledButton(
            onPressed: busy
                ? null
                : () async {
                    final nav = Navigator.of(context);
                    if (await act(widget.save)) nav.pop(true);
                  },
            child: Text(busy ? 'Saving…' : widget.saveLabel),
          ),
          TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel')),
        ]),
      ],
    );
  }
}

/// A table as wide as the page. Text wraps, so rows grow instead of cutting anything off or scrolling sideways.
class WideTable extends StatelessWidget {
  const WideTable(this.columns, this.rows, {super.key, this.empty = 'None.', this.flex = const []});
  final List<String> columns;
  final List<List<Widget>> rows;
  final String empty;

  /// Relative column widths; 1 when not given.
  final List<double> flex;
  @override
  Widget build(BuildContext context) {
    if (rows.isEmpty) return Muted(empty);
    Widget cell(Widget child) => TableCell(
      verticalAlignment: TableCellVerticalAlignment.middle,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 8),
        child: Align(alignment: Alignment.centerLeft, child: child),
      ),
    );
    final table = Table(
      columnWidths: {for (final (i, f) in flex.indexed) i: FlexColumnWidth(f)},
      border: const TableBorder(horizontalInside: BorderSide(color: Palette.line)),
      children: [
        TableRow(
          children: [
            for (final c in columns)
              cell(
                Text(
                  c,
                  style: const TextStyle(fontWeight: FontWeight.w700, color: Palette.muted, fontSize: 13),
                ),
              ),
          ],
        ),
        for (final r in rows) TableRow(children: [for (final c in r) cell(c)]),
      ],
    );
    return LayoutBuilder(
      builder: (context, box) => box.maxWidth >= 560
          ? table
          : SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: SizedBox(width: 560, child: table),
            ),
    );
  }
}

/// Main text of a cell with an optional quieter second line.
class Cell extends StatelessWidget {
  const Cell(this.text, {super.key, this.more});
  final String text;
  final String? more;
  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    mainAxisSize: MainAxisSize.min,
    children: [
      Text(text, style: const TextStyle(fontWeight: FontWeight.w500)),
      if (more?.isNotEmpty ?? false) Text(more!, style: const TextStyle(fontSize: 13, color: Palette.muted)),
    ],
  );
}

const _hint = 'YYYY-MM-DD HH:MM';

/// A date and time that can be typed or picked.
class DateTimeField extends StatelessWidget {
  const DateTimeField(this.label, this.controller, {super.key, this.error});
  final String label;
  final TextEditingController controller;
  final String? error;

  Future<void> _pick(BuildContext context) async {
    final at = DateTime.tryParse(controller.text) ?? DateTime.now().add(const Duration(days: 1));
    final d = await showDatePicker(context: context, initialDate: at, firstDate: DateTime(2020), lastDate: DateTime(2100));
    if (d == null || !context.mounted) return;
    final t = await showTimePicker(context: context, initialTime: TimeOfDay.fromDateTime(at));
    if (t != null) controller.text = localText(DateTime(d.year, d.month, d.day, t.hour, t.minute));
  }

  @override
  Widget build(BuildContext context) => Row(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Expanded(
        child: Field(label, controller, hint: _hint, error: error, keyboard: TextInputType.datetime),
      ),
      Padding(
        padding: const EdgeInsets.only(top: 12, left: 4),
        child: IconButton(onPressed: () => _pick(context), icon: const Icon(Icons.calendar_today), tooltip: 'Pick: $label'),
      ),
    ],
  );
}

String localText(DateTime d) => '${dayOf(d)} ${'${d.hour}'.padLeft(2, '0')}:${'${d.minute}'.padLeft(2, '0')}';

/// Typed local time as the UTC text the server expects, or null when it is not a date and time.
String? toUtcIso(String local) => RegExp(r'^\d{4}-\d\d-\d\d[ T]\d\d?:\d\d$').hasMatch(local.trim()) ? DateTime.tryParse(local.trim().replaceFirst(RegExp(r'[ T](?=\d:)'), ' 0'))?.toUtc().toIso8601String() : null;
