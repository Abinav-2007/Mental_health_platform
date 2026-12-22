import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mindful/core/account.dart';
import 'package:mindful/core/remote.dart';
import 'package:mindful/core/ui.dart';

import '../helpers.dart';

void main() {
  final server = FakeServer();
  final session = FakeSession(server.api);

  Widget gallery() => AppPage(title: 'Gallery', children: [
        for (final k in Kind.values) AlertBox('Message $k', kind: k, onClose: () {}),
        SectionCard(title: 'Card', children: [
          Wrapped([for (final k in Kind.values) StatusBadge(k.name, kind: k)]),
          ScaleInput('Mood', value: 3, onChanged: (_) {}, low: 'Very low', high: 'Very good'),
          Field('Name', TextEditingController(), error: 'Enter a name'),
          Check('Agree', true, (_) {}),
          Wrapped([FilledButton(onPressed: () {}, child: const Text('Save')), OutlinedButton(style: dangerStyle, onPressed: () {}, child: const Text('Delete')), TextButton(onPressed: () {}, child: const Text('More'))]),
        ]),
        LinkTile(title: 'Tile', subtitle: 'Goes somewhere', icon: Icons.book, onTap: () {}),
        const HelpCard(),
      ]);

  testWidgets('widgets meet contrast, tap-size and label guidelines', (tester) async {
    tester.view.physicalSize = const Size(1200, 6000);
    addTearDown(tester.view.reset);
    await tester.pumpWidget(host(session, gallery()));
    await tester.pumpAndSettle();
    await expectAccessible(tester);
  });

  testWidgets('nothing animates when the system asks for reduced motion', (tester) async {
    await tester.pumpWidget(host(session, gallery(), reduceMotion: true));
    await tester.pump();
    expect(tester.hasRunningAnimations, isFalse);
  });

  testWidgets('scale reports the choice and exposes it to screen readers', (tester) async {
    final handle = tester.ensureSemantics();
    int? v;
    await tester.pumpWidget(host(session, Scaffold(body: StatefulBuilder(builder: (_, set) => ScaleInput('Mood', value: v, onChanged: (n) => set(() => v = n), low: 'Very low', high: 'Very good')))));
    await tester.tap(find.bySemanticsLabel('Mood: 5 of 5 (Very good)'));
    await tester.pumpAndSettle();
    expect(v, 5);
    expect(tester.getSemantics(find.bySemanticsLabel('Mood: 5 of 5 (Very good)')), isSemantics(isChecked: true, isInMutuallyExclusiveGroup: true, hasTapAction: true));
    handle.dispose();
  });

  testWidgets('a remote view shows its saved copy offline, then refreshes when the connection returns', (tester) async {
    server.routes['GET /thing'] = (_) => {'value': 'fresh'};
    session.views['thing'] = {'at': '2026-12-20T10:00:00', 'data': {'value': 'saved'}};
    server.offline = true;
    await tester.pumpWidget(host(session, Scaffold(body: Remote('/thing', cacheKey: 'thing', builder: (_, d, r) => [Text('${d['value']} ${r.live}')]))));
    await tester.pumpAndSettle();
    expect(find.text('saved false'), findsOneWidget);
    expect(find.textContaining('last updated 20 Dec'), findsOneWidget);
    server.offline = false;
    server.api.call('/thing').ignore(); // any request that gets through marks the app online
    await tester.pumpAndSettle();
    expect(find.text('fresh true'), findsOneWidget);
    expect(find.textContaining('last updated'), findsNothing);
  });

  testWidgets('registration shows the server\'s field errors', (tester) async {
    tester.view.physicalSize = const Size(1200, 3000);
    addTearDown(tester.view.reset);
    server.routes['POST /auth/register'] = (_) => (400, {'error': 'Please check the highlighted fields.', 'details': {'adult': ['This demo is for adults aged 18 and over'], 'password': ['Use at least 10 characters']}});
    await tester.pumpWidget(host(session, const RegisterPage(role: 'user')));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Create account'));
    await tester.pumpAndSettle();
    expect(find.text('This demo is for adults aged 18 and over'), findsOneWidget);
    expect(find.text('Use at least 10 characters'), findsOneWidget);
    expect(server.bodies('POST /auth/register').single['adult'], false);
  });
}
