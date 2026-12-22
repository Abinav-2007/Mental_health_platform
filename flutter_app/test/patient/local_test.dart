import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:mindful/patient/local.dart';

import 'support.dart';

void main() {
  late MemoryVault vault;
  late String dir;
  late LocalStore store;
  setUp(() async {
    vault = MemoryVault();
    dir = newDevice();
    store = (await LocalStore.open('u1', vault, rawKey: testKey, dir: dir))!;
  });
  tearDown(() async {
    await store.close();
    Directory(dir).deleteSync(recursive: true);
  });

  test('a write is readable locally, queued once, and never on disk in plain text', () async {
    await store.queue('journal', 'a', {'body': 'SECRET-ONE'});
    await store.queue('journal', 'a', {'body': 'SECRET-TWO'});
    await store.setMeta('trusted_contact', {'phone': 'SECRET-PHONE'});
    expect((await store.get('a'))!.data['body'], 'SECRET-TWO');
    expect((await store.get('a'))!.pending, isTrue);
    final out = await store.outbox();
    expect(out.single.data!['body'], 'SECRET-TWO');
    expect(out.single.baseRev, 0);
    for (final f in Directory(dir).listSync().whereType<File>()) {
      expect(String.fromCharCodes(f.readAsBytesSync()), isNot(contains('SECRET')));
    }
  });

  test('an edit queued behind one in flight is kept, and moved onto the new revision', () async {
    await store.queue('journal', 'a', {'body': 'one'});
    final first = (await store.outbox()).single;
    await store.queue('journal', 'a', {'body': 'two'}, inFlight: {first.changeId});
    expect(await store.outboxCount(), 2);
    await store.settle(first, rev: 1);
    final left = (await store.outbox()).single;
    expect((left.baseRev, left.data!['body']), (1, 'two'));
    expect((await store.get('a'))!.pending, isTrue);
    await store.settle(left, rev: 2);
    final r = (await store.get('a'))!;
    expect((r.pending, r.rev), (false, 2));
  });

  test('server changes never overwrite an unsent local edit; a full pull drops what the server no longer has', () async {
    await store.applyPull([
      {'id': 'a', 'kind': 'journal', 'rev': 1, 'data': {'body': 'server a'}},
      {'id': 'b', 'kind': 'journal', 'rev': 1, 'data': {'body': 'server b'}},
    ], [], full: true);
    await store.queue('journal', 'a', {'body': 'mine'});
    await store.applyPull([{'id': 'a', 'kind': 'journal', 'rev': 2, 'data': {'body': 'newer'}}], ['a'], full: true);
    expect((await store.get('a'))!.data['body'], 'mine');
    expect(await store.get('b'), isNull);
  });

  test('deleting removes the local copy and queues the delete', () async {
    await store.applyPull([{'id': 'a', 'kind': 'journal', 'rev': 3, 'data': {'body': 'x'}}], [], full: true);
    await store.queue('journal', 'a', null);
    expect(await store.get('a'), isNull);
    final o = (await store.outbox()).single;
    expect((o.deleted, o.baseRev), (true, 3));
  });

  test('locked data cannot be opened without the key, and survives until the account returns', () async {
    await store.queue('journal', 'a', {'body': 'kept'});
    await store.setMeta('pin', 'x');
    await store.setMeta('view:dashboard', {'x': 1});
    await store.lock(forgetPin: true);
    expect(vault.values, isEmpty);
    expect(await LocalStore.open('u1', vault, dir: dir), isNull);
    store = (await LocalStore.open('u1', vault, rawKey: testKey, dir: dir))!;
    expect((await store.outbox()).single.data!['body'], 'kept');
    expect(await store.meta('pin'), isNull);
    expect(await store.meta('view:dashboard'), isNull);
  });
}
