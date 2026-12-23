// Patient session: works from the saved account immediately, then checks it with the server when it can.
import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';

import '../core/api.dart';
import '../core/session.dart';
import '../core/shared.dart';
import 'local.dart';
import 'platform.dart';
import 'reminders.dart';
import 'sync.dart';
import 'widgets.dart';

class PatientSession extends Session {
  PatientSession(super.api, this.vault, {this.dbDir, this.reminders, this.onSignedOut}) {
    api.onUnauthorized = () => unawaited(_expire());
    api.online.addListener(_onlineChanged);
  }

  /// In a browser the cookie belongs to the browser; on Android the app keeps it in the vault.
  static Future<PatientSession> create(String server, Vault vault) async => PatientSession(
      kIsWeb ? Api(server) : Api(server, cookie: await vault.read('cookie'), onCookie: (c) => vault.write('cookie', c)),
      vault,
      reminders: makeReminders(),
      onSignedOut: clearExports);

  final Vault vault;
  final String? dbDir;
  final Reminders? reminders;

  /// Clears what lives outside the store.
  final Future<void> Function()? onSignedOut;
  LocalStore? store;
  SyncEngine? sync;

  /// False until the server has confirmed the saved account in this run of the app.
  bool _confirmed = false;

  /// The previous store being locked or deleted; a new sign-in waits for it before opening the same file.
  Future<void> _closing = Future.value();

  @override
  bool accepts(String role) => role == 'user';
  @override
  String get wrongRole => 'This app is for people using Mindful for themselves. Professionals and admins sign in at /staff/ on the Mindful server.';

  void _onlineChanged() {
    if (api.online.value && status == SessionStatus.signedIn && !_confirmed) unawaited(_confirm());
  }

  @override
  Future<void> load() async {
    // A sign-out made while offline must reach the server before the old session can be reused.
    if (await vault.read('logoutPending') != null) {
      _set(SessionStatus.signedOut);
      return _finishLogout();
    }
    final saved = await vault.read('user');
    if (saved == null) return _set(SessionStatus.signedOut);
    final m = jsonDecode(saved) as Map<String, dynamic>;
    if (!await _attach(m)) return _set(SessionStatus.signedOut);
    await _confirm();
  }

  Future<void> _finishLogout() async {
    try {
      await api.call('/auth/logout', method: 'POST');
      await vault.write('logoutPending', null);
    } on ApiError {
      // Still offline: tried again on the next start.
    }
  }

  Future<void> _confirm() async {
    try {
      final m = await _fetchMe();
      _confirmed = true;
      if (status == SessionStatus.signedIn) await _attach(m);
    } on ApiError {
      // A 401 has already ended the session; anything else means carry on offline.
    }
  }

  Future<Map<String, dynamic>> _fetchMe() async {
    final m = await api.call('/auth/me');
    final user = Map<String, dynamic>.of(m['user']);
    final key = user.remove('local_key');
    if (accepts(user['role'])) await vault.write('user', jsonEncode({...m, 'user': user}));
    return {...m, 'user': user, 'key': key};
  }

  /// Opens the account's store and starts syncing. False when the data is locked.
  Future<bool> _attach(Map<String, dynamic> m) async {
    final key = m.remove('key') as String?;
    final id = m['user']['id'] as String;
    if (store?.userId != id) {
      await sync?.stop();
      await store?.close();
      store = await LocalStore.open(id, vault, rawKey: key, dir: dbDir);
      if (store == null) return false;
      sync = SyncEngine(store!, api);
      sync!.addListener(remind);
      unawaited(sync!.start());
    }
    me = m;
    _set(SessionStatus.signedIn);
    remind();
    return true;
  }

  @override
  Future<void> signedIn() async {
    await _closing;
    final m = await _fetchMe();
    if (!accepts(m['user']['role'])) {
      await api.call('/auth/logout', method: 'POST');
      throw ApiError(403, wrongRole);
    }
    await vault.write('logoutPending', null);
    _confirmed = true;
    await _attach(m);
  }

  @override
  Future<void> refresh() async {
    me = await _fetchMe()..remove('key');
    notifyListeners();
  }

  /// The server ended the session: lock the data, keeping unsynced changes and the PIN for the next sign-in.
  Future<void> _expire() async {
    if (status != SessionStatus.signedIn) return;
    await _close(_detach(), (st) => st.lock(forgetPin: false));
  }

  @override
  Future<void> signOut({bool keep = false}) async {
    final parts = _detach();
    await vault.write('logoutPending', '1');
    await _close(parts, (st) => keep ? st.lock(forgetPin: true) : st.destroy());
    await _finishLogout();
  }

  Future<void> _close((LocalStore?, SyncEngine?) parts, Future<void> Function(LocalStore) finish) => _closing = () async {
        final (st, sy) = parts;
        await vault.write('user', null);
        await st?.dropKey();
        await sy?.stop();
        if (st != null) await finish(st);
      }();

  (LocalStore?, SyncEngine?) _detach() {
    final parts = (store, sync);
    store = null;
    sync = null;
    me = null;
    _confirmed = false;
    _set(SessionStatus.signedOut);
    remind();
    unawaited(onSignedOut?.call());
    return parts;
  }

  Future<void> _reminding = Future.value();
  String? _reminded;

  /// Brings the scheduled reminders in line with the setting and today's check-in. Signed out means none.
  /// Runs one at a time, so a sign-out always has the last word.
  void remind() => _reminding = _reminding.then((_) async {
        final st = store;
        String? time;
        var done = false;
        if (st != null) {
          time = await st.meta('reminder');
          done = await st.get(checkinId(st.userId, todayLocal())) != null;
        }
        final wanted = '$time ${todayLocal()} $done';
        if (wanted == _reminded) return;
        await reminders?.replace(time == null ? [] : reminderTimes(DateTime.now(), time, checkedInToday: done));
        _reminded = wanted;
      }).catchError((Object _) {}); // the store closed underneath: the sign-out that closed it runs this again

  @override
  Widget get helpExtra => const TrustedCall();

  void _set(SessionStatus s) {
    status = s;
    notifyListeners();
  }

  @override
  Future<Map<String, dynamic>?> readView(String key) async => await store?.meta('view:$key');
  @override
  Future<void> saveView(String key, Map<String, dynamic> data) async =>
      await store?.setMeta('view:$key', {'at': DateTime.now().toIso8601String(), 'data': data});
}
