import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mindful/core/help.dart';
import 'package:mindful/core/session.dart';
import 'package:mindful/core/shared.dart';
import 'package:mindful/patient/platform.dart';
import 'package:mindful/patient/privacy.dart';
import 'package:mindful/patient/reminders.dart';
import 'package:mindful/patient/sessions.dart';
import 'package:mindful/patient/settings.dart';

import '../helpers.dart';
import 'harness.dart';

class FakeReminders extends Fake implements Reminders {
  bool allowed = true;
  List<DateTime> scheduled = [];
  @override
  Future<bool> allow() async => allowed;
  @override
  Future<void> replace(List<DateTime> times) async => scheduled = times;
}

void main() {
  test('reminders: 14 days, not in the past, not today after a check-in, same clock time across months', () {
    final now = DateTime(2026, 12, 22, 9, 30);
    expect(reminderTimes(now, '20:00', checkedInToday: false), hasLength(14));
    expect(reminderTimes(now, '20:00', checkedInToday: false).first, DateTime(2026, 12, 22, 20));
    expect(reminderTimes(now, '20:00', checkedInToday: true).first, DateTime(2026, 12, 23, 20));
    expect(reminderTimes(now, '09:30', checkedInToday: false).first, DateTime(2026, 12, 23, 9, 30));
    final all = reminderTimes(now, '08:05', checkedInToday: false);
    expect(all.last, DateTime(2027, 1, 4, 8, 5));
    expect(all.every((t) => t.hour == 8 && t.minute == 5), true);
  });

  late PatientServer server;
  late List<Map<String, dynamic>> packs;
  final soon = DateTime.now().add(const Duration(days: 2)).toUtc().toIso8601String();
  setUp(() {
    server = PatientServer();
    packs = [];
    Map<String, dynamic> booking(String id, String status) =>
        {'id': id, 'pro_id': 'p', 'pro_name': 'Dr Meera', 'role_type': 'counsellor', 'status': status, 'starts_at': soon, 'remarks': [{'id': 'r', 'visibility': 'pro_shared', 'body': 'Good progress', 'created_at': soon}]};
    server.routes['GET /bookings'] = (_) => {'bookings': [booking('b1', 'confirmed'), booking('b2', 'requested')]};
    server.routes['GET /share-packs'] = (_) => {'packs': packs};
    server.routes['GET /pros'] = (_) => {'pros': [{'id': 'p', 'display_name': 'Dr Meera', 'role_type': 'counsellor', 'registry': 'None', 'registration_no': 'X1', 'bio': 'Bio.', 'languages': 'English', 'is_synthetic': true, 'slots': [{'id': 's1', 'starts_at': soon}]}]};
    server.routes['POST /share-packs'] = (b) {
      packs = [{'id': 'k1', 'booking_id': b['booking_id'], 'pro_id': 'p', 'sections': b['sections'], 'date_from': b['date_from'], 'date_to': b['date_to'], 'expires_at': soon, 'revoked_at': null, 'reshared_from': null, 'views': [soon]}];
      return {'ok': true};
    };
    server.routes['POST /share-packs/k1/revoke'] = (_) {
      packs = [{...packs.single, 'revoked_at': soon}];
      return {'ok': true};
    };
    server.routes['POST /share-packs/k1/reshare'] = (_) => {'ok': true};
    server.routes['POST /bookings'] = (_) => {'ok': true};
  });

  testWidgets('sessions: share a chosen entry, see views, re-share, revoke, book again', (tester) async {
    await startApp(tester, server, size: const Size(420, 3600), before: (s) async {
      final now = DateTime.now().toUtc();
      await s.sync!.write('journal', 'e1', {'title': 'Recent', 'body': 'x', 'written_at': now.toIso8601String()});
      await s.sync!.write('journal', 'e2', {'title': 'Old', 'body': 'x', 'written_at': now.subtract(const Duration(days: 60)).toIso8601String()});
      await s.sync!.sync();
    });
    await open(tester, const SessionsPage());
    await expectAccessible(tester);
    await tester.tap(find.text('Create share pack').first);
    await settle(tester);
    await tapText(tester, 'Selected journal entries');
    expect(find.textContaining(': Old'), findsNothing);
    await tester.tap(find.textContaining(': Recent'));
    await settle(tester);
    await tester.tap(find.widgetWithText(FilledButton, 'Create share pack'));
    await settle(tester);
    final sent = server.bodies('POST /share-packs').single;
    expect(sent['journal_ids'], ['e1']);
    expect(sent['sections'], ['checkins', 'journal']);
    expect(sent['date_from'], addDays(todayLocal(), -13));
    expect(find.textContaining('Viewed 1 time(s)'), findsOneWidget);
    await tapText(tester, 'Re-share for a new session');
    await tapText(tester, fmtDateTime(soon));
    expect(server.bodies('POST /share-packs/k1/reshare').single, {'booking_id': 'b2'});
    await tapText(tester, 'Revoke');
    expect(find.text('Revoked'), findsOneWidget);
    await tester.tap(find.text('Book again').first);
    await settle(tester);
    await tapText(tester, fmtDateTime(soon));
    expect(server.bodies('POST /bookings').single, {'slot_id': 's1', 'repeat_of': 'b1'});
  });

  testWidgets('sessions offline: the saved copy is readable, dated and cannot be acted on', (tester) async {
    await startApp(tester, server);
    await open(tester, const SessionsPage());
    tester.state<NavigatorState>(find.byType(Navigator).last).pop();
    await settle(tester);
    server.offline = true;
    await open(tester, const SessionsPage());
    expect(find.textContaining('Showing the copy last updated'), findsOneWidget);
    expect(tester.widget<OutlinedButton>(find.widgetWithText(OutlinedButton, 'Cancel session').first).onPressed, isNull);
    await tapText(tester, 'Remarks (1 from professional, 0 yours)');
    expect(find.textContaining('Good progress', findRichText: true), findsWidgets);
  });

  testWidgets('consent: AI needs the disclosure first, sharing does not', (tester) async {
    final current = <String, bool>{};
    server.routes['GET /consents'] = (_) => {'current': current, 'ledger': [], 'version': 1, 'ai': {'mode': 'gemini', 'available': true, 'reason': ''}};
    server.routes['POST /consents'] = (b) {
      current[b['purpose']] = b['granted'];
      return {'current': current};
    };
    server.routes['POST /consents/ai-off'] = (_) {
      current.updateAll((k, v) => k == 'P4_sharing' && v);
      return {'current': current};
    };
    await startApp(tester, server);
    await open(tester, const ConsentPage());
    await tapText(tester, purposeTitle('P4_sharing'));
    expect(current, {'P4_sharing': true});
    await tapText(tester, purposeTitle('P3_chat_ai'));
    expect(find.text('Before you use AI'), findsOneWidget);
    await tapText(tester, 'Cancel');
    expect(current, {'P4_sharing': true});
    await tapText(tester, purposeTitle('P3_chat_ai'));
    await tapText(tester, 'I understand, turn it on');
    expect(current, {'P4_sharing': true, 'AI_DISCLOSURE': true, 'P3_chat_ai': true});
    await expectAccessible(tester);
    await tapText(tester, 'Turn all AI off');
    expect(current['P3_chat_ai'], false);
  });

  testWidgets('About me: confirm, edit, remove, add', (tester) async {
    server.routes['GET /profile'] = (_) => {'topics': {'sleep': 'Sleep'}, 'items': [{'id': 'i1', 'label': 'Exams are stressful', 'status': 'possible', 'origin': 'inferred', 'sources': [{'id': 'e1', 'title': '', 'written_at': soon}]}]};
    for (final r in ['PATCH /profile/i1', 'DELETE /profile/i1', 'POST /profile']) {
      server.routes[r] = (_) => {'ok': true};
    }
    await startApp(tester, server);
    await open(tester, const AboutMePage());
    await tapText(tester, "That's right");
    await tapText(tester, 'Edit');
    await tester.enterText(field('Edit statement'), 'Exams are hard');
    await tapText(tester, 'Save');
    expect(server.bodies('PATCH /profile/i1'), [{'status': 'confirmed'}, {'label': 'Exams are hard'}]);
    await tapText(tester, 'Remove');
    expect(server.bodies('DELETE /profile/i1'), hasLength(1));
    await tester.enterText(field('Statement'), 'I like mornings');
    await tapText(tester, 'Add');
    expect(server.bodies('POST /profile').single, {'label': 'I like mornings', 'topic': null});
  });

  testWidgets('trusted person is on Help while offline and never sent', (tester) async {
    await startApp(tester, server, size: const Size(420, 4000));
    server.offline = true;
    await open(tester, const SettingsPage());
    await tester.enterText(field('Their name'), 'Amma');
    await tester.enterText(field('Their phone number'), 'x');
    await tapText(tester, 'Save trusted person');
    expect(find.textContaining('Enter a phone number'), findsOneWidget);
    await tester.enterText(field('Their phone number'), '+91 98765 43210');
    await tapText(tester, 'Save trusted person');
    await expectAccessible(tester);
    await open(tester, const HelpPage());
    expect(find.text('Call Amma'), findsOneWidget);
    expect(server.log.map((r) => '${r.body}').join(), isNot(contains('Amma')));
  });

  testWidgets('reminders: set, dropped for today after a check-in, cancelled at sign-out', (tester) async {
    final reminders = FakeReminders()..allowed = false;
    final s = await startApp(tester, server, size: const Size(420, 4000), reminders: reminders);
    await open(tester, const SettingsPage());
    await tapText(tester, 'Turn on reminder');
    await tapText(tester, 'OK');
    expect(find.textContaining('not allowed'), findsOneWidget);
    expect(reminders.scheduled, isEmpty);
    reminders.allowed = true;
    await tester.runAsync(() => s.store!.setMeta('reminder', '23:59'));
    s.remind();
    await settle(tester);
    expect(reminders.scheduled, hasLength(14));
    await tester.runAsync(() => s.sync!.write('checkin', checkinId(s.user['id'], todayLocal()), {'day': todayLocal(), 'mood': 3}));
    await settle(tester);
    expect(reminders.scheduled, hasLength(13));
    server.offline = true;
    await tester.runAsync(() => s.sync!.write('habit', newId(), {'name': 'Walk', 'archived': false}));
    await settle(tester);
    await tapText(tester, 'Sign out');
    expect(find.textContaining('1 change(s) on this phone'), findsOneWidget);
    await tapText(tester, 'Sign out and discard them');
    expect(s.status, SessionStatus.signedOut);
    expect(reminders.scheduled, isEmpty);
  });

  testWidgets('export goes to the share sheet; deleting the account wipes the phone', (tester) async {
    final cache = Directory.systemTemp.createTempSync('mh-cache-');
    addTearDown(() => cache.deleteSync(recursive: true));
    final shared = <String>[];
    final messenger = tester.binding.defaultBinaryMessenger;
    messenger.setMockMethodCallHandler(const MethodChannel('plugins.flutter.io/path_provider'), (_) async => cache.path);
    messenger.setMockMethodCallHandler(const MethodChannel('dev.fluttercommunity.plus/share'), (c) async {
      shared.addAll((c.arguments['paths'] as List).cast());
      return 'ok';
    });
    server.routes['GET /account/export.json'] = (_) => {'user': 'everything'};
    server.routes['DELETE /account'] = (b) => b['password'] == 'right' ? {'ok': true, 'disclosure': 'Backups rotate.'} : (403, {'error': 'Wrong password', 'fields': {'password': ['Wrong password']}});
    final s = await startApp(tester, server, size: const Size(420, 4000), onSignedOut: clearExports);
    final db = Directory(s.dbDir!);
    await open(tester, const SettingsPage());
    await tapText(tester, 'Export as JSON');
    await settle(tester);
    expect(File(shared.single).readAsStringSync(), contains('everything'));
    await tapText(tester, 'Delete my account');
    await tester.enterText(field('Type DELETE to confirm'), 'DELETE');
    await tester.enterText(field('Your password'), 'wrong');
    await tapText(tester, 'Delete permanently');
    expect(find.text('Wrong password'), findsWidgets);
    await tester.enterText(field('Your password'), 'right');
    await tapText(tester, 'Delete permanently');
    await settle(tester);
    expect(find.textContaining('Backups rotate.'), findsOneWidget);
    expect(db.listSync(), isEmpty);
    expect(File(shared.single).existsSync(), false);
  }, variant: TargetPlatformVariant.only(TargetPlatform.android));

  testWidgets('Help is on every page opened from Me', (tester) async {
    await startApp(tester, PatientServer());
    await tapText(tester, 'Me');
    for (final page in ['Self reflection', 'Professional sessions', 'Events near you', 'About me', 'Consent centre', 'Settings and your data']) {
      await tapText(tester, page);
      expect(find.byType(HelpButton), findsOneWidget, reason: page);
      await tester.pageBack();
      await settle(tester);
    }
  });
}
