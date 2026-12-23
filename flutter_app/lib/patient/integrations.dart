import 'package:material_ui/material_ui.dart';

import '../core/shared.dart';
import '../core/theme.dart';
import '../core/ui.dart';
import 'platform.dart';
import 'widgets.dart';

/// Which devices the person connected, kept encrypted on this device only.
Future<Map<String, dynamic>> integrations(BuildContext context) async =>
    Map<String, dynamic>.from(await patientOf(context).store?.meta('integrations') ?? const {});

class IntegrationsPage extends StatefulWidget {
  const IntegrationsPage({super.key});
  @override
  State<IntegrationsPage> createState() => _IntegrationsPageState();
}

class _IntegrationsPageState extends State<IntegrationsPage> {
  Map<String, dynamic> _on = {};
  HealthAccess? _access;
  ({int bpm, DateTime at})? _hr;
  double? _sleep;
  String? _msg;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_access == null) _load();
  }

  Future<void> _load() async {
    final on = await integrations(context);
    final access = await healthAccess();
    final any = on['watch'] == true || on['heart_sensor'] == true;
    final hr = any ? await latestHeartRate() : null;
    final sleep = on['watch'] == true ? await lastNightSleep() : null;
    if (mounted) {
      setState(() {
        _on = on;
        _access = access;
        _hr = hr;
        _sleep = sleep;
      });
    }
  }

  Future<void> _toggle(String key, bool value) async {
    final store = patientOf(context).store;
    if (value && !await connectHealth(sleep: key == 'watch')) {
      setState(() => _msg = 'Health Connect did not give access. You can allow it in Health Connect, then try again.');
      return;
    }
    final next = {..._on, key: value};
    await store?.setMeta('integrations', next);
    setState(() {
      _on = next;
      _msg = null;
    });
    await _load();
  }

  @override
  Widget build(BuildContext context) => AppPage(title: 'Integrations', children: [
        const Muted('Connect a device so the app can read its data. Readings stay on this phone: only the sleep hours you save in a check-in are synced. Nothing is written back to your device.'),
        if (_access == null) const Loading(),
        if (_access == HealthAccess.unavailable)
          const AlertBox('Integrations use Health Connect, which is not available here. They work in the Android app on Android 9 or later.', kind: Kind.warn),
        if (_access == HealthAccess.needsInstall)
          AlertBox('Install or update Health Connect from Google Play to connect a device.', kind: Kind.warn, action: TextButton(onPressed: () async {
            await installHealthConnect();
            await _load();
          }, child: const Text('Get Health Connect'))),
        if (_msg != null) AlertBox(_msg!, kind: Kind.bad, onClose: () => setState(() => _msg = null)),
        _Device(
          icon: Icons.watch_outlined,
          title: 'Smartwatch',
          detail: 'Sleep and heart rate. Your hours of sleep fill in the daily check-in automatically; you can still change them.',
          on: _on['watch'] == true,
          enabled: _access == HealthAccess.available,
          onChanged: (v) => _toggle('watch', v),
          reading: _on['watch'] == true ? (_sleep == null ? 'No sleep recorded for last night yet.' : 'Last night: $_sleep hours asleep.') : null,
        ),
        _Device(
          icon: Icons.monitor_heart_outlined,
          title: 'Heart rate sensor',
          detail: 'Heart rate only, from a chest strap or arm band that saves to Health Connect.',
          on: _on['heart_sensor'] == true,
          enabled: _access == HealthAccess.available,
          onChanged: (v) => _toggle('heart_sensor', v),
          reading: _on['heart_sensor'] == true ? (_hr == null ? 'No heart rate in the last day.' : 'Latest: ${_hr!.bpm} bpm at ${fmtDateTime(_hr!.at.toIso8601String())}.') : null,
        ),
        const Muted('Turning an integration off stops the app reading it. To remove access completely, open Health Connect and remove Mindful.', small: true),
      ]);
}

class _Device extends StatelessWidget {
  const _Device({required this.icon, required this.title, required this.detail, required this.on, required this.enabled, required this.onChanged, this.reading});
  final IconData icon;
  final String title, detail;
  final bool on, enabled;
  final ValueChanged<bool> onChanged;
  final String? reading;
  @override
  Widget build(BuildContext context) => SectionCard(children: [
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          secondary: CircleAvatar(backgroundColor: Palette.brandSoft, child: Icon(icon, color: Palette.brand)),
          title: Text(title, style: const TextStyle(fontWeight: FontWeight.w700)),
          subtitle: Text(detail),
          value: on,
          onChanged: enabled || on ? onChanged : null,
        ),
        if (reading != null) Padding(padding: const EdgeInsets.only(top: 6), child: StatusBadge(reading!, kind: Kind.info)),
      ]);
}
