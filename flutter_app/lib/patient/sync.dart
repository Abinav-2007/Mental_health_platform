// Sync engine (F10): push the outbox (idempotent by change_id), then pull changes since the last cursor.
import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/foundation.dart';

import '../core/api.dart';
import 'local.dart';

class SyncEngine extends ChangeNotifier {
  SyncEngine(this.store, this.api);
  final LocalStore store;
  final Api api;

  // Starts as syncing so the UI never claims "Synced" before the outbox has been counted and pushed.
  bool syncing = true;
  int pending = 0;
  List<Map<String, dynamic>> conflicts = [];
  List<String> errors = [];
  List<String> notices = [];

  /// Bumps whenever local data changes, so views can reload.
  int version = 0;

  bool get online => api.online.value;

  final _inFlight = <String>{};
  Future<void>? _running;
  Timer? _timer;
  bool _stopped = false;
  bool _again = false; // a change arrived while a run was in flight
  int _ticks = 0;

  Future<void> start() async {
    api.online.addListener(_changed);
    // Every 30 s while connected; every 10 s while offline, so a returning connection is noticed quickly.
    _timer = Timer.periodic(const Duration(seconds: 10), (_) {
      if (!online || ++_ticks % 3 == 0) sync();
    });
    pending = await store.outboxCount();
    _changed();
    await sync();
  }

  void _changed() {
    if (!_stopped) notifyListeners();
  }

  /// Stops and waits for a run in progress, so the store can be closed safely.
  Future<void> stop() async {
    if (_stopped) return;
    _stopped = true;
    api.online.removeListener(_changed);
    _timer?.cancel();
    await _running;
  }

  Future<void> write(String kind, String id, Map<String, dynamic> data) => _queue(kind, id, data);
  Future<void> remove(String kind, String id) => _queue(kind, id, null);

  Future<void> _queue(String kind, String id, Map<String, dynamic>? data) async {
    await store.queue(kind, id, data, inFlight: _inFlight);
    pending = await store.outboxCount();
    version++;
    _changed();
    unawaited(sync());
  }

  void dismissErrors() {
    errors = [];
    _changed();
  }

  void dismissNotices() {
    notices = [];
    _changed();
  }

  Future<void> sync() {
    if (_stopped) return Future.value();
    if (_running != null) {
      _again = true;
      return _running!;
    }
    return _running = _run().whenComplete(() {
      _running = null;
      if (_again) {
        _again = false;
        unawaited(sync());
      }
    });
  }

  Future<void> _run() async {
    syncing = online;
    _changed();
    try {
      final out = await store.outbox();
      var refresh = false;
      for (var i = 0; i < out.length; i += 100) {
        final batch = out.sublist(i, math.min(i + 100, out.length));
        _inFlight.addAll(batch.map((o) => o.changeId));
        // A record with unsent edits only advances its local rev through this device's own accepted changes, so the
        // newer of the two is the right base: no false conflict when an edit was queued behind one in flight.
        for (final o in batch) {
          if (!o.deleted) o.baseRev = math.max(o.baseRev, (await store.get(o.id))?.rev ?? 0);
        }
        final res = await api.call('/sync/push', method: 'POST', body: {
          'changes': [for (final o in batch) {'change_id': o.changeId, 'id': o.id, 'kind': o.kind, 'base_rev': o.baseRev, 'deleted': o.deleted, 'data': ?o.data}],
        });
        for (final r in (res['results'] as List).cast<Map<String, dynamic>>()) {
          final o = batch.firstWhere((b) => b.changeId == r['change_id']);
          final saved = r['status'] == 'applied' || r['status'] == 'duplicate';
          await store.settle(o, rev: saved ? r['rev'] : null);
          _inFlight.remove(o.changeId);
          if (!saved) refresh = true;
          if (r['status'] == 'invalid') errors = [...errors, 'A ${o.kind.replaceAll('_', ' ')} change could not be saved: ${r['error']}'];
          final packs = r['affected_packs'] ?? 0;
          if (saved && packs > 0) {
            notices = [...notices, 'The deleted item was part of $packs active share pack(s). The professional keeps that snapshot until it expires unless you revoke it in Sessions.'];
          }
        }
      }
      if (refresh) await store.setMeta('cursor', 0);
      final pulled = await _pull();
      if (pulled || out.isNotEmpty) version++;
    } on ApiError catch (e) {
      // Offline shows in the sync pill; a 401 is handled by the session.
      if (e.status != 0 && e.status != 401) {
        final text = 'Sync failed: ${e.message.replaceFirst(RegExp(r'\.$'), '')}. Your changes are kept on this device and will be retried.';
        if (!errors.contains(text)) errors = [...errors, text];
      }
    } finally {
      _inFlight.clear();
      pending = await store.outboxCount();
      syncing = false;
      _changed();
    }
  }

  Future<bool> _pull() async {
    final since = await store.meta('cursor') ?? 0;
    final res = await api.call('/sync/pull?since=$since');
    final records = (res['records'] as List).cast<Map<String, dynamic>>();
    final deleted = [for (final t in res['tombstones'] as List) t['id'] as String];
    await store.applyPull(records, deleted, full: since == 0);
    await store.setMeta('cursor', res['cursor']);
    conflicts = (res['conflicts'] as List).cast<Map<String, dynamic>>();
    return since == 0 || records.isNotEmpty || deleted.isNotEmpty;
  }

  Future<void> resolve(String conflictId, {required bool keepMine}) async {
    await api.call('/sync/conflicts/$conflictId/resolve', method: 'POST', body: {'choice': keepMine ? 'mine' : 'server'});
    await store.setMeta('cursor', 0);
    await sync();
  }
}
