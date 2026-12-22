// App lock (N06): a PIN for this device, hashed with PBKDF2 inside the encrypted store. Forgotten PIN = sign in again.
import 'dart:convert';
import 'dart:math';

import 'package:clock/clock.dart';
import 'package:cryptography/cryptography.dart';
import 'package:material_ui/material_ui.dart';

import '../core/remote.dart';
import '../core/theme.dart';
import '../core/ui.dart';
import 'session.dart';
import 'widgets.dart';

Future<String> _derive(String pin, List<int> salt) async {
  final key = await Pbkdf2(macAlgorithm: Hmac.sha256(), iterations: 200000, bits: 256).deriveKeyFromPassword(password: pin, nonce: salt);
  return base64Encode(await key.extractBytes());
}

Future<Map<String, dynamic>> hashPin(String pin) async {
  final r = Random.secure();
  final salt = List.generate(16, (_) => r.nextInt(256));
  return {'salt': base64Encode(salt), 'hash': await _derive(pin, salt)};
}

Future<bool> verifyPin(String pin, Map<String, dynamic> stored) async => await _derive(pin, base64Decode(stored['salt'])) == stored['hash'];

/// Covers the whole app until the PIN is entered: at start, and after 5 minutes in the background.
class LockGate extends StatefulWidget {
  const LockGate({super.key, required this.child});
  final Widget child;
  @override
  State<LockGate> createState() => _LockGateState();
}

class _LockGateState extends State<LockGate> {
  late final AppLifecycleListener _life;
  bool? _locked; // null while checking
  DateTime? _hiddenAt;
  bool _checked = false;

  @override
  void initState() {
    super.initState();
    _life = AppLifecycleListener(
      onHide: () => _hiddenAt = clock.now(),
      onShow: () {
        final away = _hiddenAt == null ? Duration.zero : clock.now().difference(_hiddenAt!);
        if (away > const Duration(minutes: 5)) _check();
        patientOf(context)
          ..sync?.sync()
          ..remind();
      },
    );
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_checked) return;
    _checked = true;
    _check();
  }

  Future<void> _check() async {
    final pin = await patientOf(context).store?.meta('pin');
    if (mounted) setState(() => _locked = pin != null);
  }

  @override
  void dispose() {
    _life.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (_locked == null) return const ColoredBox(color: Palette.bg);
    return Stack(children: [
      // Kept underneath so an unsaved entry is still there after unlocking, but unreachable and unseen.
      Offstage(offstage: _locked!, child: TickerMode(enabled: !_locked!, child: widget.child)),
      if (_locked!)
        HeroControllerScope.none(
          child: Navigator(onGenerateRoute: (_) => MaterialPageRoute<void>(builder: (_) => LockScreen(onUnlock: () => setState(() => _locked = false)))),
        ),
    ]);
  }
}

class LockScreen extends StatefulWidget {
  const LockScreen({super.key, required this.onUnlock});
  final VoidCallback onUnlock;
  @override
  State<LockScreen> createState() => _LockScreenState();
}

class _LockScreenState extends State<LockScreen> {
  final _pin = TextEditingController();
  String? _error;
  bool _busy = false;

  @override
  void dispose() {
    _pin.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_busy || _pin.text.length < 4) return;
    setState(() => _busy = true);
    final stored = await patientOf(context).store!.meta('pin');
    final ok = stored != null && await verifyPin(_pin.text, stored);
    if (!mounted) return;
    if (ok) return widget.onUnlock();
    _pin.clear();
    setState(() {
      _busy = false;
      _error = 'That PIN is not right. Try again.';
    });
  }

  @override
  Widget build(BuildContext context) {
    final session = patientOf(context);
    return Scaffold(
      body: PageBody(maxWidth: 440, children: [
        const SizedBox(height: 24),
        const Icon(Icons.lock_outline, size: 48, color: Palette.brand),
        const SizedBox(height: 8),
        Semantics(header: true, child: Text('Mindful is locked', textAlign: TextAlign.center, style: Theme.of(context).textTheme.headlineSmall)),
        const SizedBox(height: 16),
        SectionCard(children: [
          Field('Enter your PIN', _pin, obscure: true, keyboard: TextInputType.number, error: _error, autofocus: true, onChanged: (_) => setState(() {}), onSubmit: _submit),
          FilledButton(onPressed: _busy || _pin.text.length < 4 ? null : _submit, child: Text(_busy ? 'Checking…' : 'Unlock')),
          TextButton(onPressed: () => _forgot(session), child: const Text('Forgot PIN?')),
        ]),
        const SectionCard(title: 'Need help now?', children: [HelpLineList()]),
      ]),
    );
  }

  void _forgot(PatientSession session) => showAppDialog<void>(context, 'Forgot your PIN?', (context) => [
        const Text('Sign in again to reset the lock. Any changes not yet synced stay on this device, encrypted, for your next sign-in.'),
        Wrapped([
          FilledButton(onPressed: () => session.signOut(keep: true), child: const Text('Sign out and keep unsynced changes')),
          TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel')),
        ]),
      ]);
}

class PinSettings extends StatefulWidget {
  const PinSettings({super.key});
  @override
  State<PinSettings> createState() => _PinSettingsState();
}

class _PinSettingsState extends State<PinSettings> with ServerActions {
  final _pin = TextEditingController(), _again = TextEditingController();
  bool? _on;
  String? _problem;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_on == null) patientOf(context).store?.meta('pin').then((p) => mounted ? setState(() => _on = p != null) : null);
  }

  @override
  void dispose() {
    _pin.dispose();
    _again.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    setState(() => _problem = !RegExp(r'^\d{4,8}$').hasMatch(_pin.text) ? 'Use 4 to 8 digits.' : _pin.text != _again.text ? 'The two PINs do not match.' : null);
    if (_problem != null) return;
    final store = patientOf(context).store!;
    await act(() async {
      await store.setMeta('pin', await hashPin(_pin.text));
      _pin.clear();
      _again.clear();
      _on = true;
    }, ok: 'App lock is on. You will be asked for the PIN when you open the app.');
  }

  @override
  Widget build(BuildContext context) => SectionCard(title: 'App lock', children: [
        const Muted('A PIN for this device, useful on shared phones. If you forget it, sign in again.', small: true),
        ...messages,
        if (_on == true)
          Wrapped([
            const Text('App lock is on for this device.'),
            OutlinedButton(
              onPressed: () => act(() async {
                await patientOf(context).store!.setMeta('pin', null);
                _on = false;
              }, ok: 'App lock turned off.'),
              child: const Text('Turn off'),
            ),
          ])
        else if (_on == false) ...[
          Field('New PIN (4–8 digits)', _pin, obscure: true, keyboard: TextInputType.number, error: _problem),
          Field('Repeat PIN', _again, obscure: true, keyboard: TextInputType.number),
          Align(alignment: Alignment.centerLeft, child: FilledButton(onPressed: busy ? null : _save, child: Text(busy ? 'Turning on…' : 'Turn on app lock'))),
        ],
      ]);
}
