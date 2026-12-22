import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mindful/core/session.dart';
import 'package:mindful/patient/app.dart';
import 'package:mindful/patient/reminders.dart';
import 'package:mindful/patient/session.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';

import '../helpers.dart';
import 'support.dart';

/// Speaks the sync protocol from memory; other routes are added by each test.
class PatientServer extends FakeServer {
  PatientServer() {
    routes['GET /auth/me'] = (_) => {...testMe, 'user': {...testMe['user'] as Map, 'local_key': testKey}};
    routes['POST /auth/logout'] = (_) => {'ok': true};
    routes['POST /sync/push'] = (body) => {
          'results': [
            for (final c in body['changes'] as List)
              () {
                if (c['deleted'] == true) {
                  records.remove(c['id']);
                } else {
                  records[c['id']] = {'id': c['id'], 'kind': c['kind'], 'rev': (c['base_rev'] as int) + 1, 'data': c['data']};
                }
                return {'change_id': c['change_id'], 'id': c['id'], 'status': 'applied', 'rev': (c['base_rev'] as int) + 1};
              }(),
          ],
        };
    routes['GET /sync/pull'] = (_) => {'records': records.values.toList(), 'tombstones': [], 'conflicts': conflicts, 'cursor': 1};
    routes['GET /dashboard'] = (_) => dashboard;
    routes['GET /exercise/today'] = (_) => {'exercise': {'id': '33333333-3333-4333-8333-333333333333', 'title': 'Name three things', 'text': 'Look around you.'}, 'done_today': false, 'source': 'library'};
    routes['GET /reflections'] = (_) => {'reflections': []};
  }
  final records = <String, Map<String, dynamic>>{};
  List<Map<String, dynamic>> conflicts = [];
  Map<String, dynamic> dashboard = {'sustained_low': false, 'quote': {'text': 'Small steps count.', 'source': 'App library (original)'}};
  Iterable<Map<String, dynamic>> data(String kind) => records.values.where((r) => r['kind'] == kind).map((r) => r['data'] as Map<String, dynamic>);
}

/// Starts the whole patient app, signed in, on a phone-sized screen.
Future<PatientSession> startApp(WidgetTester tester, PatientServer server, {Size size = const Size(400, 2400), Future<void> Function(PatientSession)? before, Reminders? reminders, Future<void> Function()? onSignedOut, bool reduceMotion = true}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  tester.platformDispatcher.accessibilityFeaturesTestValue = FakeAccessibilityFeatures(disableAnimations: reduceMotion);
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearAllTestValues);
  late PatientSession session;
  await tester.runAsync(() async {
    final dir = newDevice();
    databaseFactoryOrNull = databaseFactoryFfiNoIsolate; // lets database work finish inside pump()
    session = PatientSession(server.api, MemoryVault(), dbDir: dir, reminders: reminders, onSignedOut: onSignedOut);
    await session.signedIn();
    await until(() async => !session.sync!.syncing, 'first sync');
    await before?.call(session);
    addTearDown(() => Directory(dir).deleteSync(recursive: true));
  });
  addTearDown(() => tester.runAsync(() async {
        await session.sync?.stop();
        await session.store?.close();
      }));
  await tester.pumpWidget(PatientApp(session));
  await settle(tester);
  expect(session.status, SessionStatus.signedIn);
  return session;
}

/// Lets database, crypto and request futures finish, then animations.
Future<void> settle(WidgetTester tester) async {
  for (var i = 0; i < 6; i++) {
    await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 10)));
    await tester.pump(const Duration(milliseconds: 300));
  }
}

Future<void> tapText(WidgetTester tester, String text) async {
  await tester.ensureVisible(find.text(text).last);
  await tester.pump();
  await tester.tap(find.text(text).last);
  await settle(tester);
}

Finder field(String label) => find.widgetWithText(TextField, label);

/// Opens [page] on top of the running app.
Future<void> open(WidgetTester tester, Widget page) async {
  tester.state<NavigatorState>(find.byType(Navigator).last).push(MaterialPageRoute<void>(builder: (_) => page));
  await settle(tester);
}
