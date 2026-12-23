// On-device store: offline copy, outbox and saved views. Everything a person wrote is encrypted (AES-GCM) with a
// per-account key kept in the Android Keystore; the key is removed at sign-out, so kept data is unreadable until the
// same account signs in again.
import 'dart:convert';

import 'package:cryptography/cryptography.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:path/path.dart' as p;
import 'package:sqflite/sqflite.dart';

import '../core/shared.dart';

abstract class Vault {
  Future<String?> read(String key);

  /// Writes, or removes when [value] is null.
  Future<void> write(String key, String? value);
}

class KeystoreVault implements Vault {
  static const _s = FlutterSecureStorage();
  @override
  Future<String?> read(String key) => _s.read(key: key);
  @override
  Future<void> write(String key, String? value) => _s.write(key: key, value: value);
}

class LocalRecord {
  LocalRecord(this.id, this.kind, this.rev, this.data, {required this.pending});
  final String id;
  final String kind;
  final int rev;
  final bool pending;
  final Map<String, dynamic> data;
}

class OutboxItem {
  OutboxItem(this.changeId, this.id, this.kind, this.baseRev, this.data, {required this.deleted});
  final String changeId;
  final String id;
  final String kind;
  int baseRev;
  final bool deleted;
  final Map<String, dynamic>? data;
}

class LocalStore {
  LocalStore._(this._db, this._key, this._vault, this.userId);
  final Database _db;
  final SecretKey _key;
  final Vault _vault;
  final String userId;
  static final _aes = AesGcm.with256bits();

  static Future<String> _path(String userId, String? dir) async => p.join(dir ?? await getDatabasesPath(), 'mh-local-$userId.db');
  static String _keyName(String userId) => 'key.$userId';

  /// Opens the account's store. [rawKey] comes from the server at sign-in; later starts use the saved one.
  /// Returns null when there is no key, meaning the data is locked.
  static Future<LocalStore?> open(String userId, Vault vault, {String? rawKey, String? dir}) async {
    if (rawKey != null) await vault.write(_keyName(userId), rawKey);
    final k = rawKey ?? await vault.read(_keyName(userId));
    if (k == null) return null;
    // The web factory shares one SQLite instance across connections, so it refuses a second one; Android keeps them separate.
    final db = await openDatabase(await _path(userId, dir), version: 1, singleInstance: kIsWeb, onCreate: (db, _) async {
      await db.execute('create table records (id text primary key, kind text not null, rev integer not null, pending integer not null, enc blob not null)');
      await db.execute('create index records_kind on records (kind)');
      await db.execute('create table outbox (seq integer primary key autoincrement, change_id text unique not null, id text not null, kind text not null, base_rev integer not null, deleted integer not null, enc blob)');
      await db.execute('create index outbox_id on outbox (id)');
      await db.execute('create table meta (k text primary key, enc blob not null)');
    });
    return LocalStore._(db, SecretKey(base64Decode(k)), vault, userId);
  }

  Future<List<int>> _enc(Object? v) async => (await _aes.encrypt(utf8.encode(jsonEncode(v)), secretKey: _key)).concatenation();
  Future<dynamic> _dec(Object? blob) async =>
      jsonDecode(utf8.decode(await _aes.decrypt(SecretBox.fromConcatenation((blob as List).cast<int>(), nonceLength: 12, macLength: 16), secretKey: _key)));

  Future<LocalRecord> _record(Map<String, Object?> r) async =>
      LocalRecord(r['id'] as String, r['kind'] as String, r['rev'] as int, await _dec(r['enc']), pending: r['pending'] == 1);

  Future<List<LocalRecord>> all(String kind) async => Future.wait((await _db.query('records', where: 'kind = ?', whereArgs: [kind])).map(_record));

  Future<LocalRecord?> get(String id) async {
    final rows = await _db.query('records', where: 'id = ?', whereArgs: [id]);
    return rows.isEmpty ? null : _record(rows.single);
  }

  /// Queues a local change and updates the local copy in one step. A change to the same record that has not been sent
  /// yet is replaced, unless it is in flight. [data] null means delete.
  Future<void> queue(String kind, String id, Map<String, dynamic>? data, {Set<String> inFlight = const {}}) async {
    final enc = data == null ? null : await _enc(data);
    await _db.transaction((t) async {
      final known = (await t.query('records', columns: ['rev'], where: 'id = ?', whereArgs: [id])).firstOrNull?['rev'] as int?;
      final prior = (await t.query('outbox', where: 'id = ?', whereArgs: [id])).where((o) => !inFlight.contains(o['change_id'])).firstOrNull;
      if (prior != null) await t.delete('outbox', where: 'seq = ?', whereArgs: [prior['seq']]);
      await t.insert('outbox', {'change_id': newId(), 'id': id, 'kind': kind, 'base_rev': prior?['base_rev'] ?? known ?? 0, 'deleted': data == null ? 1 : 0, 'enc': enc});
      if (data == null) {
        await t.delete('records', where: 'id = ?', whereArgs: [id]);
      } else {
        await t.insert('records', {'id': id, 'kind': kind, 'rev': known ?? 0, 'pending': 1, 'enc': enc}, conflictAlgorithm: ConflictAlgorithm.replace);
      }
    });
  }

  Future<List<OutboxItem>> outbox() async => Future.wait((await _db.query('outbox', orderBy: 'seq')).map((o) async => OutboxItem(
      o['change_id'] as String, o['id'] as String, o['kind'] as String, o['base_rev'] as int, o['enc'] == null ? null : await _dec(o['enc']),
      deleted: o['deleted'] == 1)));

  Future<int> outboxCount() async => Sqflite.firstIntValue(await _db.rawQuery('select count(*) from outbox'))!;

  /// Records the server's answer to a sent change. With [rev], later edits of the same record are moved onto it.
  Future<void> settle(OutboxItem o, {int? rev}) => _db.transaction((t) async {
        await t.delete('outbox', where: 'change_id = ?', whereArgs: [o.changeId]);
        if (rev == null) return;
        await t.update('outbox', {'base_rev': rev}, where: 'id = ? and base_rev = ?', whereArgs: [o.id, o.baseRev]);
        final more = (await t.query('outbox', columns: ['seq'], where: 'id = ?', whereArgs: [o.id])).isNotEmpty;
        await t.update('records', {'rev': rev, 'pending': more ? 1 : 0}, where: 'id = ?', whereArgs: [o.id]);
      });

  /// Applies server state. Records with unsent local edits are left alone: the local edit wins until it is pushed.
  /// With [full], local copies the server no longer has are dropped too.
  Future<void> applyPull(List<Map<String, dynamic>> records, List<String> deletedIds, {required bool full}) async {
    final encs = await Future.wait(records.map((r) => _enc(r['data'])));
    await _db.transaction((t) async {
      final pending = {for (final o in await t.query('outbox', columns: ['id'])) o['id'] as String};
      if (full) {
        final keep = {...pending, for (final r in records) r['id'] as String};
        for (final r in await t.query('records', columns: ['id'])) {
          if (!keep.contains(r['id'])) await t.delete('records', where: 'id = ?', whereArgs: [r['id']]);
        }
      }
      for (final (i, r) in records.indexed) {
        if (pending.contains(r['id'])) continue;
        await t.insert('records', {'id': r['id'], 'kind': r['kind'], 'rev': r['rev'], 'pending': 0, 'enc': encs[i]}, conflictAlgorithm: ConflictAlgorithm.replace);
      }
      for (final id in deletedIds) {
        if (!pending.contains(id)) await t.delete('records', where: 'id = ?', whereArgs: [id]);
      }
    });
  }

  /// Small encrypted values: sync cursor, PIN hash, trusted contact, saved views.
  Future<dynamic> meta(String k) async {
    final rows = await _db.query('meta', where: 'k = ?', whereArgs: [k]);
    return rows.isEmpty ? null : _dec(rows.single['enc']);
  }

  Future<void> setMeta(String k, Object? v) async {
    if (v == null) {
      await _db.delete('meta', where: 'k = ?', whereArgs: [k]);
    } else {
      await _db.insert('meta', {'k': k, 'enc': await _enc(v)}, conflictAlgorithm: ConflictAlgorithm.replace);
    }
  }

  /// Makes the saved data unreadable at once; nothing slow may run before this at sign-out.
  Future<void> dropKey() => _vault.write(_keyName(userId), null);

  /// Removes the key and closes. The rows stay, unreadable, until the same account signs in again.
  /// [forgetPin] also resets the app lock and saved views, as an explicit sign-out does.
  Future<void> lock({required bool forgetPin}) async {
    if (forgetPin) await _db.delete('meta', where: "k = 'pin' or k like 'view:%'");
    await dropKey();
    await _db.close();
  }

  Future<void> destroy() async {
    await dropKey();
    final path = _db.path;
    await _db.close();
    await deleteDatabase(path);
  }

  Future<void> close() => _db.close();
}
