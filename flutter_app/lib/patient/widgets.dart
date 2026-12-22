import 'package:material_ui/material_ui.dart';

import '../core/motion.dart';
import '../core/session.dart';
import '../core/ui.dart';
import 'local.dart';
import 'session.dart';
import 'sync.dart';

PatientSession patientOf(BuildContext context) => Session.of<PatientSession>(context);

/// Rebuilds with the sync state: online, pending changes, conflicts, data version.
class SyncBuilder extends StatelessWidget {
  const SyncBuilder(this.builder, {super.key});
  final Widget Function(BuildContext context, SyncEngine sync) builder;
  @override
  Widget build(BuildContext context) {
    final sync = patientOf(context).sync!;
    return ListenableBuilder(listenable: sync, builder: (context, _) => builder(context, sync));
  }
}

/// Shows a value read from the on-device store, and reads it again whenever local data changes.
class Local<T> extends StatefulWidget {
  const Local(this.read, this.builder, {super.key});
  final Future<T> Function(LocalStore store) read;
  final Widget Function(BuildContext context, T value) builder;
  @override
  State<Local<T>> createState() => _LocalState<T>();
}

class _LocalState<T> extends State<Local<T>> {
  SyncEngine? _sync;
  int _version = -1;
  (T,)? _value;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final sync = patientOf(context).sync!;
    if (identical(sync, _sync)) return;
    _sync?.removeListener(_check);
    _sync = sync..addListener(_check);
    _check();
  }

  @override
  void dispose() {
    _sync?.removeListener(_check);
    super.dispose();
  }

  Future<void> _check() async {
    final version = _sync!.version;
    if (version == _version) return;
    _version = version;
    final v = await widget.read(_sync!.store);
    if (mounted && version == _version) setState(() => _value = (v,));
  }

  @override
  Widget build(BuildContext context) => Swap(child: _value == null ? const Loading() : KeyedSubtree(key: const ValueKey('value'), child: widget.builder(context, _value!.$1)));
}

String savedText(SyncEngine sync, [String what = 'Saved']) => sync.online ? '$what.' : '$what on this device. It will sync when you are back online.';

/// One tap to call a person the user chose (N10). Kept on this phone only; the app never contacts them.
class TrustedCall extends StatelessWidget {
  const TrustedCall({super.key});
  @override
  Widget build(BuildContext context) {
    final s = patientOf(context);
    if (s.sync == null) return const SizedBox.shrink();
    return Local((store) => store.meta('trusted_contact'), (context, c) => c == null
        ? const SizedBox.shrink()
        : CallRow(label: 'Call ${c['name']}', tel: 'tel:${(c['phone'] as String).replaceAll(RegExp(r'[^\d+]'), '')}', note: 'Your trusted person. The app never contacts them for you.'));
  }
}
