import 'dart:async';
import 'dart:js_interop';
import 'dart:js_interop_unsafe';

import 'package:flutter/foundation.dart';
import 'package:sqflite/sqflite.dart';
import 'package:sqflite_common_ffi_web/sqflite_ffi_web.dart';
import 'package:web/web.dart' as web;

import 'reminders.dart';

/// Where the person's own data lives, in wording such as "Saved on this browser".
const thisDevice = 'this browser';

/// SQLite in WebAssembly (web/sqlite3.wasm, web/sqflite_sw.js) keeps the same encrypted store as on Android, in IndexedDB.
/// The service worker keeps the app, and so the Help page, available offline; debug builds skip it so they never go stale.
Future<void> setUpPlatform() async {
  databaseFactory = databaseFactoryFfiWeb;
  if (kReleaseMode && web.window.navigator.has('serviceWorker')) {
    unawaited(web.window.navigator.serviceWorker.register('mindful_sw.js'.toJS).toDart.then((_) {}, onError: (Object _) {}));
  }
}

Reminders makeReminders() => WebReminders();

/// Nothing to clear: a download goes where the browser puts it.
Future<void> clearExports() async {}

Future<void> saveExport(Uint8List bytes, String name, String mimeType) async {
  final url = web.URL.createObjectURL(web.Blob([bytes.toJS].toJS, web.BlobPropertyBag(type: mimeType)));
  (web.HTMLAnchorElement()
        ..href = url
        ..download = name)
      .click();
  Timer(const Duration(seconds: 30), () => web.URL.revokeObjectURL(url));
}

/// Browsers cannot schedule a notification for later, so reminders fire only while a Mindful tab is open.
class WebReminders implements Reminders {
  final _timers = <Timer>[];
  static bool get _supported => globalContext.has('Notification');

  @override
  Future<bool> allow() async {
    if (!_supported) return false;
    return (await web.Notification.requestPermission().toDart).toDart == 'granted';
  }

  @override
  Future<void> replace(List<DateTime> times) async {
    for (final t in _timers) {
      t.cancel();
    }
    _timers.clear();
    final now = DateTime.now();
    for (final t in times) {
      if (t.isAfter(now)) _timers.add(Timer(t.difference(now), _show));
    }
  }

  void _show() {
    if (_supported && web.Notification.permission == 'granted') web.Notification('Mindful', web.NotificationOptions(body: reminderText, tag: 'checkin'));
  }
}

// --- Health Connect exists only on Android phones.
enum HealthAccess { available, needsInstall, unavailable }

Future<HealthAccess> healthAccess() async => HealthAccess.unavailable;
Future<void> installHealthConnect() async {}
Future<bool> connectHealth({required bool sleep}) async => false;
Future<double?> lastNightSleep() async => null;
Future<({int bpm, DateTime at})?> latestHeartRate() async => null;
