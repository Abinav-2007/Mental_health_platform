import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mindful/core/session.dart';
import 'package:mindful/core/shared.dart';
import 'package:mindful/core/ui.dart';
import 'package:mindful/patient/lock.dart';

import '../helpers.dart';
import 'harness.dart';

Future<void> checkIn(WidgetTester tester, {int score = 3}) async {
  for (final l in ['Mood', 'Energy', 'Stress', 'Anxiety', 'Motivation']) {
    await tester.tap(find.bySemanticsLabel(RegExp('^$l: $score of 5')));
    await tester.pump();
  }
}

void main() {
  late PatientServer server;
  setUp(() => server = PatientServer());

  testWidgets('check-in asks for all five answers, then saves and updates one record per day', (tester) async {
    final s = await startApp(tester, server);
    expect(find.text('Hello, Tess.'), findsOneWidget);
    expect(find.textContaining('Small steps count.'), findsOneWidget);
    await tapText(tester, 'Start a check-in');
    await tapText(tester, 'Next');
    expect(find.text('Choose a number for mood'), findsOneWidget);
    expect(server.data('checkin'), isEmpty);
    await checkIn(tester);
    await tapText(tester, 'Next');
    await tester.enterText(field('Hours slept last night'), '7.5');
    await tapText(tester, 'Save check-in');
    expect(find.text('Check-in saved.'), findsOneWidget);
    expect(server.data('checkin').single['mood'], 3);
    expect(server.data('checkin').single['sleep_hours'], 7.5);
    expect(server.data('checkin').single['sleep_source'], 'manual');
    await tapText(tester, 'Back');
    await tester.tap(find.bySemanticsLabel(RegExp('^Mood: 5 of 5')));
    await tapText(tester, 'Next');
    await tapText(tester, 'Update check-in');
    expect(server.records.keys.where((k) => k == checkinId(s.user['id'], todayLocal())).length, 1);
    expect(server.data('checkin').single['mood'], 5);
  });

  testWidgets('offline: check-in, habit and exercise work and are counted, then sync', (tester) async {
    final s = await startApp(tester, server);
    server.offline = true;
    await tapText(tester, 'Start a check-in');
    await checkIn(tester);
    await tapText(tester, 'Next');
    await tapText(tester, 'Save check-in');
    await tester.pageBack();
    await settle(tester);
    await tester.enterText(field('New habit'), 'Walk');
    await tapText(tester, 'Add habit');
    await tester.tap(find.widgetWithText(CheckboxListTile, 'Walk'));
    await settle(tester);
    await tapText(tester, 'Mark as done');
    expect(find.text('Done today'), findsOneWidget);
    expect(find.textContaining('Offline · 4 to sync'), findsOneWidget);
    expect(server.records, isEmpty);
    server.offline = false;
    s.sync!.sync();
    await settle(tester);
    expect(find.text('Synced'), findsOneWidget);
    expect(server.data('habit_tick').single['done'], true);
    expect(server.data('activity_log').single['activity'], 'exercise');
  });

  testWidgets('a worrying check-in note shows the help card', (tester) async {
    await startApp(tester, server);
    server.routes['GET /checkin/questions'] = (_) => {'questions': [{'id': '44444444-4444-4444-8444-444444444444', 'topic': 'sleep', 'text': 'How rested do you feel?'}]};
    await tapText(tester, 'Start a check-in');
    await checkIn(tester);
    await tapText(tester, 'Next');
    await tester.tap(find.bySemanticsLabel(RegExp('^How rested do you feel.: 2 of 5')));
    await tester.enterText(field('One line about today (optional)'), 'i want to end it all');
    await tapText(tester, 'Save check-in');
    expect(find.text('You deserve support right now'), findsOneWidget);
    expect(server.data('checkin').single['personalised'], [{'question_id': '44444444-4444-4444-8444-444444444444', 'answer': 2}]);
  });

  testWidgets('journal: write, search, reopen, warn before losing edits, delete with share-pack warning', (tester) async {
    await startApp(tester, server);
    await tester.tap(find.descendant(of: find.byType(NavigationBar), matching: find.text('Journal')));
    await settle(tester);
    await tapText(tester, 'New entry');
    await tapText(tester, 'Save');
    expect(find.text('Write something first.'), findsOneWidget);
    await tester.enterText(field('Title (optional)'), 'Monday');
    await tester.enterText(field("What's on your mind?"), 'A calm morning');
    await tapText(tester, 'Save');
    expect(find.text('Saved.'), findsOneWidget);
    expect(server.data('journal').single['body'], 'A calm morning');

    await tester.enterText(field("What's on your mind?"), 'unsaved words');
    await tester.pump();
    await tester.tap(find.byType(BackButton));
    await settle(tester);
    expect(find.text('Leave without saving?'), findsOneWidget);
    await tapText(tester, 'Discard changes');
    expect(find.text('Monday'), findsOneWidget);
    await tester.enterText(field('Search your entries'), 'nothing like this');
    await settle(tester);
    expect(find.text('Monday'), findsNothing);
    await tester.enterText(field('Search your entries'), 'calm');
    await settle(tester);

    server.routes['GET /records/${server.records.keys.single}/shares'] = (_) => {'packs': [{'id': 'p1', 'pro_name': 'Dr Meera', 'viewed': true}]};
    server.routes['POST /share-packs/p1/revoke'] = (_) => {'ok': true};
    await tapText(tester, 'Monday');
    expect(tester.widget<TextField>(field("What's on your mind?")).controller!.text, 'A calm morning');
    await tapText(tester, 'Delete');
    expect(find.textContaining('with Dr Meera. It has already been viewed'), findsOneWidget);
    await tapText(tester, 'Delete and revoke pack');
    expect(server.bodies('POST /share-packs/p1/revoke'), hasLength(1));
    expect(server.data('journal'), isEmpty);
    expect(find.textContaining('No entries yet'), findsOneWidget);
  });

  testWidgets('reflection can be corrected, and crisis text shows help instead', (tester) async {
    Map<String, dynamic>? refl;
    await startApp(tester, server, before: (s) => s.sync!.write('journal', 'e1', {'title': 'T', 'body': 'Exams', 'written_at': '2026-12-20T10:00:00.000Z'}).then((_) => s.sync!.sync()));
    server.routes['GET /reflections'] = (_) => {'reflections': [?refl]};
    server.routes['POST /journal/e1/reflect'] = (_) => {'reflection': refl = {'id': 'r1', 'record_id': 'e1', 'summary': 'You wrote about exams.', 'possible_emotion': 'stressed', 'corrected_emotion': null, 'emotion_status': 'possible', 'suggestions': ['breathing'], 'mode': 'rules', 'created_at': '2026-12-20T10:00:00.000Z'}};
    server.routes['PATCH /reflections/r1'] = (b) => refl = {...refl!, ...b};
    await tester.tap(find.descendant(of: find.byType(NavigationBar), matching: find.text('Journal')));
    await settle(tester);
    await tapText(tester, 'T');
    await tapText(tester, 'Reflect on this');
    expect(find.text('Possibly stressed'), findsOneWidget);
    await tapText(tester, 'Correct it');
    await tester.enterText(field('How did you actually feel?'), 'excited');
    await settle(tester);
    await tapText(tester, 'Save correction');
    expect(find.text('You said: excited'), findsOneWidget);
    server.routes['POST /journal/e1/reflect'] = (_) => {'risk': true, 'help': 'Please talk to a person.'};
    await tapText(tester, 'Reflect again');
    expect(find.text('Please talk to a person.'), findsOneWidget);
  });

  testWidgets('conflicts are announced and both versions can be compared', (tester) async {
    server.conflicts = [{'id': 'c1', 'record_id': 'e1', 'kind': 'journal', 'reason': 'edited_elsewhere', 'data': {'title': 'A', 'body': 'from phone'}, 'server_data': {'title': 'A', 'body': 'from laptop'}, 'created_at': '2026-12-20T10:00:00Z'}];
    server.routes['POST /sync/conflicts/c1/resolve'] = (b) {
      server.conflicts = [];
      return {'ok': true};
    };
    await startApp(tester, server);
    await tapText(tester, 'Choose which to keep');
    expect(find.textContaining('from phone'), findsOneWidget);
    expect(find.textContaining('from laptop'), findsOneWidget);
    await tapText(tester, "Keep the other device's version");
    expect(server.bodies('POST /sync/conflicts/c1/resolve').single, {'choice': 'mine'});
    expect(find.text('No conflicts. Everything is in sync.'), findsOneWidget);
  });

  testWidgets('app lock: hides the app, rejects a wrong PIN, keeps Help reachable, relocks after 5 minutes away', (tester) async {
    late Map<String, dynamic> stored;
    await tester.runAsync(() async => stored = await hashPin('2468'));
    await startApp(tester, server, before: (s) => s.store!.setMeta('pin', stored));
    Future<void> enter(String pin) async {
      await tester.enterText(field('Enter your PIN'), pin);
      await tester.pump();
      await tester.tap(find.text('Unlock'));
      await settle(tester);
      await tester.runAsync(() => Future<void>.delayed(const Duration(seconds: 2)));
      await settle(tester);
    }

    expect(find.text('Mindful is locked'), findsOneWidget);
    expect(find.text('Hello, Tess.'), findsNothing);
    expect(find.text('Call 14416'), findsOneWidget);
    await enter('1111');
    expect(find.text('That PIN is not right. Try again.'), findsOneWidget);
    await enter('2468');
    expect(find.text('Hello, Tess.'), findsOneWidget);

    Future<void> away(Duration d) async {
      for (final l in [AppLifecycleState.inactive, AppLifecycleState.hidden]) {
        tester.binding.handleAppLifecycleStateChanged(l);
      }
      await tester.pump(d);
      for (final l in [AppLifecycleState.inactive, AppLifecycleState.resumed]) {
        tester.binding.handleAppLifecycleStateChanged(l);
      }
      await settle(tester);
    }

    await away(const Duration(minutes: 2));
    expect(find.text('Mindful is locked'), findsNothing);
    await away(const Duration(minutes: 6));
    expect(find.text('Mindful is locked'), findsOneWidget);
    expect(find.text('Hello, Tess.'), findsNothing);
  });

  testWidgets('Help works offline, and the session ending returns to sign-in with nothing left on screen', (tester) async {
    final s = await startApp(tester, server);
    server.offline = true;
    await tester.tap(find.text('Help'));
    await settle(tester);
    expect(find.text('Call 112'), findsOneWidget);
    server.offline = false;
    server.routes['GET /sync/pull'] = (_) => (401, {'error': 'Please sign in.'});
    s.sync!.sync();
    await settle(tester);
    expect(s.status, SessionStatus.signedOut);
    expect(find.text('Sign in'), findsWidgets);
    expect(find.text('Call 112'), findsNothing);
  });

  testWidgets('Today and Journal meet the accessibility guidelines', (tester) async {
    await startApp(tester, server, size: const Size(400, 3200), before: (s) => s.sync!.write('habit', newId(), {'name': 'Walk', 'archived': false}));
    await expectAccessible(tester);
    await tester.tap(find.descendant(of: find.byType(NavigationBar), matching: find.text('Journal')));
    await settle(tester);
    await expectAccessible(tester);
    expect(find.byType(SectionCard, skipOffstage: false), findsWidgets);
  });
}
