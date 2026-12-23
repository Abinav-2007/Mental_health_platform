import 'package:material_ui/material_ui.dart';

import '../core/account.dart';
import '../core/help.dart';
import '../core/motion.dart';
import '../core/remote.dart';
import '../core/session.dart';
import '../core/theme.dart';
import '../core/ui.dart';
import 'activities.dart';
import 'chat.dart';
import 'conflicts.dart';
import 'dashboard.dart';
import 'events.dart';
import 'journal.dart';
import 'lock.dart';
import 'platform.dart';
import 'privacy.dart';
import 'reflect.dart';
import 'session.dart';
import 'sessions.dart';
import 'settings.dart';
import 'today.dart';
import 'widgets.dart';

class PatientApp extends StatelessWidget {
  const PatientApp(this.session, {super.key});
  final PatientSession session;
  @override
  Widget build(BuildContext context) => SessionScope(
        session: session,
        child: Builder(builder: (context) {
          final s = patientOf(context);
          final signedIn = s.status == SessionStatus.signedIn;
          return MaterialApp(
            // A new key per account rebuilds the whole app, so no screen of a previous account can survive.
            key: ValueKey(signedIn ? s.user['id'] : 'signed-out'),
            title: 'Mindful (DEMO)',
            debugShowCheckedModeBanner: false,
            theme: buildTheme(),
            builder: (context, child) => Column(children: [
              const Material(child: DemoBanner()),
              Expanded(child: MediaQuery.removePadding(context: context, removeTop: true, child: signedIn ? LockGate(child: child!) : child!)),
            ]),
            home: switch (s.status) {
              SessionStatus.loading => const Scaffold(body: Center(child: Loading('Starting…'))),
              SessionStatus.signedOut => Scaffold(
                  appBar: AppBar(title: const Text('Mindful'), actions: const [HelpButton(), SizedBox(width: 12)]),
                  body: const LoginPage(registerAs: 'user', demoAccounts: {'Demo user': 'asha@demo.local / DemoUser#2026'}),
                ),
              SessionStatus.signedIn => const Shell(),
            },
          );
        }),
      );
}

class Shell extends StatefulWidget {
  const Shell({super.key});
  @override
  State<Shell> createState() => _ShellState();
}

class MorePage extends StatelessWidget {
  const MorePage({super.key});
  @override
  Widget build(BuildContext context) => PageBody(children: [
        LinkTile(title: 'Self reflection', subtitle: 'Books to track and read, and yoga and meditation for how you feel.', icon: Icons.auto_stories_outlined, onTap: () => push(context, const SelfReflectionPage())),
        LinkTile(title: 'Dashboard', subtitle: 'Your week, trends and what seems to help.', icon: Icons.insights_outlined, onTap: () => push(context, Scaffold(appBar: AppBar(title: Semantics(header: true, child: const Text('Dashboard')), actions: const [HelpButton(), SizedBox(width: 12)]), body: const DashboardPage()))),
        LinkTile(title: 'Professional sessions', subtitle: 'Book a session, manage share packs and see remarks.', icon: Icons.groups_outlined, onTap: () => push(context, const SessionsPage())),
        LinkTile(title: 'Events near you', subtitle: 'Checked local listings. Your location stays on $thisDevice.', icon: Icons.event_outlined, onTap: () => push(context, const EventsPage())),
        LinkTile(title: 'About me', subtitle: 'What the app thinks it knows about you. Edit or remove anything.', icon: Icons.badge_outlined, onTap: () => push(context, const AboutMePage())),
        LinkTile(title: 'Consent centre', subtitle: 'Choose what may be sent to AI or shared with a professional.', icon: Icons.privacy_tip_outlined, onTap: () => push(context, const ConsentPage())),
        LinkTile(title: 'Settings and your data', subtitle: 'Goals, app lock, reminders, export, deletion and signing out.', icon: Icons.settings_outlined, onTap: () => push(context, const SettingsPage())),
        const Align(child: AiPill()),
      ]);
}

class _ShellState extends State<Shell> {
  late final _tabs = [
    ('Today', Icons.wb_sunny_outlined, Icons.wb_sunny, const TodayPage()),
    ('Journal', Icons.book_outlined, Icons.book, JournalPage(onToday: showToday)),
    ('Activities', Icons.self_improvement_outlined, Icons.self_improvement, ActivitiesPage(onToday: showToday)),
    ('Chat', Icons.chat_bubble_outline, Icons.chat_bubble, const ChatPage()),
    ('Me', Icons.person_outline, Icons.person, const MorePage()),
  ];
  int _tab = 0;
  final _visited = {0};
  void showToday() => setState(() => _tab = 0);

  @override
  Widget build(BuildContext context) => PopScope(
        // Back goes to Today first, then leaves the app.
        canPop: _tab == 0,
        onPopInvokedWithResult: (didPop, _) => didPop ? null : setState(() => _tab = 0),
        child: Scaffold(
          // Chat brings its own app bar, with its clear-history button.
          appBar: _tabs[_tab].$1 == 'Chat'
              ? null
              : AppBar(
                  title: Semantics(
                    header: true,
                    child: Row(mainAxisSize: MainAxisSize.min, children: [
                      if (_tab == 0) ...[
                        Container(
                          width: 34,
                          height: 34,
                          decoration: BoxDecoration(color: Palette.brand, borderRadius: BorderRadius.circular(9)),
                          child: const Icon(Icons.spa_outlined, color: Colors.white, size: 20),
                        ),
                        const SizedBox(width: 10),
                      ],
                      Flexible(child: Text(_tab == 0 ? 'Mindful' : _tabs[_tab].$1, overflow: TextOverflow.ellipsis)),
                    ]),
                  ),
                  actions: const [SyncPill(), SizedBox(width: 8), HelpButton(), SizedBox(width: 12)],
                ),
          body: Column(children: [
            const _SyncMessages(),
            Expanded(
              child: IndexedStack(index: _tab, children: [
                for (final (i, t) in _tabs.indexed)
                  TickerMode(
                    enabled: i == _tab,
                    child: AnimatedOpacity(opacity: i == _tab ? 1 : 0, duration: motion(context, 200), child: _visited.contains(i) ? t.$4 : const SizedBox()),
                  ),
              ]),
            ),
          ]),
          bottomNavigationBar: NavigationBar(
            selectedIndex: _tab,
            onDestinationSelected: (i) => setState(() {
              _tab = i;
              _visited.add(i);
            }),
            destinations: [for (final t in _tabs) NavigationDestination(icon: Icon(t.$2), selectedIcon: Icon(t.$3), label: t.$1)],
          ),
        ),
      );
}

class SyncPill extends StatelessWidget {
  const SyncPill({super.key});
  @override
  Widget build(BuildContext context) => SyncBuilder((context, s) {
        final waiting = '${s.pending} to sync';
        final text = !s.online ? 'Offline${s.pending > 0 ? ' · $waiting' : ''}' : s.syncing ? 'Syncing…' : s.pending > 0 ? waiting : 'Synced';
        return Pill(text, live: true, color: s.online ? Palette.muted : Palette.warnInk, background: s.online ? Palette.card : Palette.warnBg);
      });
}

class _SyncMessages extends StatelessWidget {
  const _SyncMessages();
  @override
  Widget build(BuildContext context) => SyncBuilder((context, s) => EaseSize(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          child: Column(children: [
            if (s.conflicts.isNotEmpty)
              AlertBox('${s.conflicts.length} item(s) were changed on two devices. Both versions are kept.', kind: Kind.warn, action: TextButton(onPressed: () => push(context, const ConflictsPage()), child: const Text('Choose which to keep'))),
            if (s.errors.isNotEmpty) AlertBox(s.errors.join('\n'), kind: Kind.bad, onClose: s.dismissErrors),
            if (s.notices.isNotEmpty) AlertBox(s.notices.join('\n'), kind: Kind.warn, onClose: s.dismissNotices),
          ]),
        ),
      ));
}
