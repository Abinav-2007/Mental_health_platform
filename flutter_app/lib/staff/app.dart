import 'package:material_ui/material_ui.dart';

import '../core/account.dart';
import '../core/help.dart';
import '../core/motion.dart';
import '../core/remote.dart';
import '../core/session.dart';
import '../core/theme.dart';
import '../core/ui.dart';
import 'admin.dart';
import 'pro.dart';
import 'session.dart';

class StaffApp extends StatelessWidget {
  const StaffApp(this.session, {super.key});
  final StaffSession session;
  @override
  Widget build(BuildContext context) => SessionScope(
        session: session,
        child: Builder(builder: (context) {
          final s = Session.of<StaffSession>(context);
          final signedIn = s.status == SessionStatus.signedIn;
          return MaterialApp(
            key: ValueKey(signedIn ? s.user['id'] : 'signed-out'),
            title: 'Mindful for professionals (DEMO)',
            debugShowCheckedModeBanner: false,
            theme: buildTheme(),
            builder: (context, child) => Column(children: [const Material(child: DemoBanner()), Expanded(child: child!)]),
            home: switch (s.status) {
              SessionStatus.loading => const Scaffold(body: Center(child: SizedBox(width: 160, child: Loading('Starting…')))),
              SessionStatus.signedOut => Scaffold(
                  appBar: AppBar(title: const Text('Mindful for professionals and admins'), actions: const [HelpButton(), SizedBox(width: 12)]),
                  body: const LoginPage(registerAs: 'professional', demoAccounts: {'Professional': 'dr.meera@demo.local / DemoPro#2026', 'Admin': 'admin@demo.local / DemoAdmin#2026'}),
                ),
              SessionStatus.signedIn => StaffShell(admin: s.user['role'] == 'admin'),
            },
          );
        }),
      );
}

typedef _Section = (String, IconData, Widget);
const List<_Section> _proSections = [
  ('Sessions', Icons.event_available_outlined, ProSessions()),
  ('Share packs', Icons.folder_shared_outlined, ProPacks()),
  ('Availability', Icons.schedule, ProAvailability()),
  ('Profile', Icons.badge_outlined, ProProfile()),
  ('Your data', Icons.shield_outlined, ProAccount()),
];
const List<_Section> _adminSections = [
  ('Verification', Icons.verified_user_outlined, AdminVerification()),
  ('Content', Icons.library_books_outlined, AdminContent()),
  ('Events', Icons.event_outlined, AdminEvents()),
  ('Metrics', Icons.insights_outlined, AdminMetrics()),
  ('Data requests', Icons.inbox_outlined, AdminRequests()),
  ('Audit log', Icons.receipt_long_outlined, AdminAudit()),
];

class StaffShell extends StatefulWidget {
  const StaffShell({super.key, required this.admin});
  final bool admin;
  @override
  State<StaffShell> createState() => _StaffShellState();
}

class _StaffShellState extends State<StaffShell> with ServerActions {
  int _at = 0;

  @override
  Widget build(BuildContext context) {
    final s = Session.of<StaffSession>(context);
    final sections = widget.admin ? _adminSections : _proSections;
    final wide = MediaQuery.sizeOf(context).width >= 1000;
    final verification = s.pro?['verification_status'];
    return Scaffold(
      body: Row(children: [
        Container(
          width: wide ? 240 : 76,
          color: Palette.card,
          child: ListView(padding: const EdgeInsets.all(12), children: [
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 8),
              child: Row(children: [const Icon(Icons.spa_outlined, color: Palette.brand), if (wide) ...[const SizedBox(width: 10), const Text('Mindful', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 18))]]),
            ),
            for (final (i, (name, icon, _)) in sections.indexed) _NavItem(name, icon, wide: wide, selected: i == _at, onTap: () => setState(() => _at = i)),
          ]),
        ),
        const VerticalDivider(width: 1),
        Expanded(
          child: Column(children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
              child: Row(children: [
                Expanded(child: Semantics(header: true, child: Text(sections[_at].$1, style: Theme.of(context).textTheme.headlineSmall))),
                if (wide) ConstrainedBox(constraints: const BoxConstraints(maxWidth: 300), child: Text('${s.user['display_name']}', overflow: TextOverflow.ellipsis, style: const TextStyle(color: Palette.muted))),
                const SizedBox(width: 12),
                OutlinedButton(onPressed: busy ? null : () => act(s.signOut), child: const Text('Sign out')),
                const SizedBox(width: 8),
                const HelpButton(),
              ]),
            ),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: Column(children: [
                ...messages,
                if (!widget.admin && verification != 'verified')
                  AlertBox("Your profile is $verification. Clients can't find you and you can't confirm sessions until an admin verifies your registration.", kind: Kind.warn, action: TextButton(onPressed: () => act(s.refresh), child: const Text('Check again'))),
              ]),
            ),
            Expanded(
              child: AnimatedSwitcher(duration: motion(context, 220), switchInCurve: motionCurve, layoutBuilder: (now, before) => Stack(fit: StackFit.expand, children: [...before, ?now]), child: KeyedSubtree(key: ValueKey(_at), child: sections[_at].$3)),
            ),
          ]),
        ),
      ]),
    );
  }
}

class _NavItem extends StatelessWidget {
  const _NavItem(this.name, this.icon, {required this.wide, required this.selected, required this.onTap});
  final String name;
  final IconData icon;
  final bool wide, selected;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    final color = selected ? Palette.brand : Palette.ink;
    final item = Padding(
      padding: const EdgeInsets.only(bottom: 4),
      // Merged with the InkWell's own semantics, which carry keyboard focus and the tap.
      child: MergeSemantics(child: Semantics(
        button: true,
        selected: selected,
        label: wide ? null : name,
        child: AnimatedContainer(
          duration: motion(context, 200),
          decoration: BoxDecoration(color: selected ? Palette.brandSoft : Palette.card, borderRadius: BorderRadius.circular(12)),
          child: Material(
            type: MaterialType.transparency,
            child: InkWell(
              borderRadius: BorderRadius.circular(12),
              onTap: onTap,
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Row(children: [
                  Icon(icon, color: color, size: 22),
                  if (wide) ...[const SizedBox(width: 12), Expanded(child: Text(name, style: TextStyle(color: color, fontWeight: selected ? FontWeight.w700 : FontWeight.w400)))],
                ]),
              ),
            ),
          ),
        ),
      )),
    );
    return wide ? item : Tooltip(message: name, excludeFromSemantics: true, child: item);
  }
}
