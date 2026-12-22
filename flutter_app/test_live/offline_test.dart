// The real sync engine against the real server and database. Run with `npm run test:flutter-live`.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:mindful/core/api.dart';
import 'package:mindful/core/session.dart';
import 'package:mindful/core/shared.dart';
import 'package:mindful/patient/session.dart';

import '../test/patient/support.dart';

final server = Platform.environment['MH_SERVER']!;

class Phone {
  final net = FlakyClient();
  final vault = MemoryVault();
  final dir = newDevice();
  late PatientSession session;

  /// Starts (or restarts) the app: only the vault and the files survive.
  Future<void> start() async {
    session = PatientSession(Api(server, client: net, cookie: vault.values['cookie'], onCookie: (c) => vault.write('cookie', c)), vault, dbDir: dir);
    await session.load();
  }

  Future<void> kill() async {
    await session.sync?.stop();
    await session.store?.close();
  }

  Future<void> signIn(String email, [String password = 'password-123456']) async {
    await session.api.call('/auth/login', method: 'POST', body: {'email': email, 'password': password});
    await session.signedIn();
  }

  Future<String> register() async {
    final email = 'f${newId()}@test.local';
    await session.api.call('/auth/register', method: 'POST', body: {'email': email, 'password': 'password-123456', 'display_name': 'Phone', 'adult': true, 'role': 'user'});
    await session.signedIn();
    return email;
  }

  Future<void> journal(String id, String body) => session.sync!.write('journal', id, {'title': '', 'body': body, 'written_at': DateTime.now().toUtc().toIso8601String()});
  Future<String?> body(String id) async => (await session.store?.get(id))?.data['body'];
  Future<void> settled() => until(() async => session.sync!.pending == 0 && !session.sync!.syncing, 'sync to settle');
  Future<List> onServer() async => ((await session.api.call('/sync/pull?since=0'))['records'] as List).where((r) => r['kind'] == 'journal').toList();
}

Future<Phone> phone() async {
  final p = Phone();
  await p.start();
  addTearDown(() async {
    await p.kill();
    Directory(p.dir).deleteSync(recursive: true);
  });
  return p;
}

void main() {
  test('offline writes survive an app restart and sync exactly once', () async {
    final p = await phone();
    await p.register();
    await p.settled();
    p.net.offline = true;
    final ids = [for (var i = 0; i < 5; i++) newId()];
    for (final (i, id) in ids.indexed) {
      await p.journal(id, 'offline $i');
    }
    await p.kill();
    await p.start();
    expect(p.session.status, SessionStatus.signedIn);
    expect(p.session.sync!.online, isFalse);
    expect(await p.body(ids[3]), 'offline 3');
    p.net.offline = false;
    await p.session.sync!.sync();
    await p.settled();
    final rows = await p.onServer();
    expect(rows.map((r) => r['id']).toSet(), ids.toSet());
    expect(rows.every((r) => r['rev'] == 1), isTrue);
    expect((await p.session.store!.get(ids[0]))!.pending, isFalse);
  });

  test('a lost response is retried without creating a duplicate or a conflict', () async {
    final p = await phone();
    await p.register();
    await p.settled();
    final id = newId();
    p.net.dropResponses = 1;
    await p.journal(id, 'once');
    await until(() async => p.net.dropResponses == 0 && !p.session.sync!.syncing, 'the response to be lost');
    expect(p.session.sync!.pending, 1);
    await p.session.sync!.sync();
    await p.settled();
    expect((await p.onServer()).single['rev'], 1);
    expect(p.session.sync!.conflicts, isEmpty);
  });

  test('rapid edits to one entry end as the last edit, with no conflict', () async {
    final p = await phone();
    await p.register();
    final id = newId();
    for (var i = 0; i < 12; i++) {
      await p.journal(id, 'edit $i');
      await Future<void>.delayed(Duration(milliseconds: i * 3));
    }
    await p.settled();
    expect((await p.onServer()).single['data']['body'], 'edit 11');
    expect(p.session.sync!.conflicts, isEmpty);
    expect(await p.body(id), 'edit 11');
  });

  for (final keepMine in [true, false]) {
    test('two phones edit the same entry offline: both kept, ${keepMine ? 'mine' : 'server'} chosen', () async {
      final a = await phone(), b = await phone();
      final email = await a.register();
      final id = newId();
      await a.journal(id, 'original');
      await a.settled();
      await b.signIn(email);
      await until(() async => await b.body(id) == 'original', 'the entry on phone B');
      a.net.offline = b.net.offline = true;
      await a.journal(id, 'from A');
      await b.journal(id, 'from B');
      a.net.offline = false;
      await a.session.sync!.sync();
      await a.settled();
      b.net.offline = false;
      await b.session.sync!.sync();
      await b.settled();
      final c = b.session.sync!.conflicts.single;
      expect((c['data']['body'], c['server_data']['body']), ('from B', 'from A'));
      await b.session.sync!.resolve(c['id'], keepMine: keepMine);
      expect(b.session.sync!.conflicts, isEmpty);
      final want = keepMine ? 'from B' : 'from A';
      expect(await b.body(id), want);
      await a.session.sync!.sync();
      expect(await a.body(id), want);
    });
  }

  test('sign-out offline with unsynced changes: locked, finished later, and returned to the same account only', () async {
    final p = await phone();
    final email = await p.register();
    await p.settled();
    final oldCookie = p.vault.values['cookie'];
    p.net.offline = true;
    final id = newId();
    await p.journal(id, 'unsynced');
    await p.session.signOut(keep: true);
    expect(p.vault.values.keys, isNot(contains(startsWith('key.'))));
    // Reconnecting completes the sign-out instead of silently signing back in.
    await p.start();
    expect(p.session.status, SessionStatus.signedOut);
    p.net.offline = false;
    await p.start();
    expect(p.session.status, SessionStatus.signedOut);
    expect(p.vault.values['logoutPending'], isNull);
    final stale = Api(server, cookie: oldCookie, onCookie: (_) async {});
    await expectLater(stale.call('/auth/me'), throwsA(isA<ApiError>().having((e) => e.status, 'status', 401)));
    // Someone else on this phone sees nothing of it.
    await p.register();
    await p.settled();
    expect(await p.session.store!.all('journal'), isEmpty);
    await p.session.signOut();
    // The owner gets it back, and it syncs.
    await p.signIn(email);
    expect(await p.body(id), 'unsynced');
    await p.settled();
    expect((await p.onServer()).single['data']['body'], 'unsynced');
  });

  test('a session ended by the server locks the phone but keeps unsynced changes and the PIN', () async {
    final p = await phone();
    final email = await p.register();
    await p.settled();
    await p.session.store!.setMeta('pin', 'hash');
    p.net.offline = true;
    final id = newId();
    await p.journal(id, 'kept');
    await until(() async => !p.session.sync!.syncing, 'the failed attempt');
    p.session.api.cookie = 'invalid';
    p.net.offline = false;
    await p.session.sync!.sync();
    await until(() async => p.session.status == SessionStatus.signedOut, 'sign-out');
    await p.signIn(email);
    expect(await p.body(id), 'kept');
    expect(await p.session.store!.meta('pin'), 'hash');
  });

  test('staff accounts are turned away and signed out again', () async {
    final p = await phone();
    await expectLater(p.signIn('dr.meera@demo.local', 'DemoPro#2026'), throwsA(isA<ApiError>().having((e) => e.message, 'message', contains('/staff/'))));
    expect(p.session.status, SessionStatus.signedOut);
    expect(p.vault.values['cookie'], isNull);
  });

  test('a therapist sees a shared entry until it is revoked, and deleting the account wipes the phone', () async {
    final p = await phone();
    await p.register();
    final id = newId();
    await p.journal(id, 'shared words');
    await p.journal(newId(), 'private words');
    await p.settled();
    final api = p.session.api;
    final pro = Api(server, onCookie: (_) async {});
    await pro.call('/auth/login', method: 'POST', body: {'email': 'dr.meera@demo.local', 'password': 'DemoPro#2026'});
    final meera = ((await api.call('/pros'))['pros'] as List).firstWhere((x) => x['display_name'].contains('Meera'));
    await api.call('/bookings', method: 'POST', body: {'slot_id': meera['slots'][0]['id']});
    final booking = ((await api.call('/bookings'))['bookings'] as List).single;
    await api.call('/consents', method: 'POST', body: {'purpose': 'P4_sharing', 'granted': true});
    await api.call('/share-packs', method: 'POST', body: {'booking_id': booking['id'], 'date_from': addDays(todayLocal(), -13), 'date_to': addDays(todayLocal(), 1), 'sections': ['journal'], 'journal_ids': [id], 'expires_days_after_session': 7});
    final pack = ((await api.call('/share-packs'))['packs'] as List).single['id'];
    final seen = '${await pro.call('/pro/share-packs/$pack')}';
    expect(seen, contains('shared words'));
    expect(seen, isNot(contains('private words')));
    await api.call('/share-packs/$pack/revoke', method: 'POST');
    await expectLater(pro.call('/pro/share-packs/$pack'), throwsA(isA<ApiError>()));
    await api.call('/account', method: 'DELETE', body: {'password': 'password-123456', 'confirm': 'DELETE'});
    await p.session.signOut();
    expect(Directory(p.dir).listSync(), isEmpty);
    expect(p.vault.values.keys, isNot(anyElement(startsWith('key.'))));
  });
}
