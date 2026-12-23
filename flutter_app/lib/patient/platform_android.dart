import 'dart:io';

import 'package:flutter/services.dart';
import 'package:health/health.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';

import 'reminders.dart';

/// Where the person's own data lives, in wording such as "Saved on this phone".
const thisDevice = 'this phone';

Future<void> setUpPlatform() async {}

Reminders makeReminders() => Reminders();

/// Removes exported copies from the app's cache. The other app may still be reading right after a share, so this runs at the next start and at sign-out.
Future<void> clearExports() async {
  try {
    final cache = (await getTemporaryDirectory()).path;
    for (final name in ['exports', 'share_plus']) {
      final d = Directory(p.join(cache, name));
      if (await d.exists()) await d.delete(recursive: true);
    }
  } on Exception {
    // Nothing exported, or still in use: tried again at the next start.
  }
}

/// Hands an export to Android's share sheet, so the person chooses where it goes.
Future<void> saveExport(Uint8List bytes, String name, String mimeType) async {
  final dir = await Directory(p.join((await getTemporaryDirectory()).path, 'exports')).create(recursive: true);
  final file = await File(p.join(dir.path, name)).writeAsBytes(bytes, flush: true);
  await SharePlus.instance.share(ShareParams(files: [XFile(file.path, mimeType: mimeType)]));
}

// --- Health Connect: read-only sleep and heart rate from a watch or a heart rate sensor.
enum HealthAccess { available, needsInstall, unavailable }

final _health = Health();
bool _configured = false;

Future<HealthAccess> healthAccess() async {
  try {
    if (!_configured) await _health.configure();
    _configured = true;
    return switch (await _health.getHealthConnectSdkStatus()) {
      HealthConnectSdkStatus.sdkAvailable => HealthAccess.available,
      HealthConnectSdkStatus.sdkUnavailableProviderUpdateRequired => HealthAccess.needsInstall,
      _ => HealthAccess.unavailable,
    };
  } on Object {
    return HealthAccess.unavailable; // no plugin (tests) or no Health Connect here
  }
}

Future<void> installHealthConnect() => _health.installHealthConnect();

/// Asks Health Connect for read access: sleep and heart rate for a watch, heart rate only for a sensor.
Future<bool> connectHealth({required bool sleep}) async {
  try {
    if (await healthAccess() != HealthAccess.available) return false;
    return await _health.requestAuthorization([if (sleep) HealthDataType.SLEEP_SESSION, HealthDataType.HEART_RATE]);
  } on PlatformException {
    return false;
  }
}

/// Hours asleep in the night ending this morning (6 pm yesterday to noon today), or null when there is no record.
Future<double?> lastNightSleep() async {
  try {
    final now = DateTime.now();
    final noon = DateTime(now.year, now.month, now.day, 12);
    final points = await _health.getHealthDataFromTypes(types: [HealthDataType.SLEEP_SESSION], startTime: noon.subtract(const Duration(hours: 18)), endTime: noon);
    if (points.isEmpty) return null;
    final minutes = points.fold<int>(0, (a, p) => a + p.dateTo.difference(p.dateFrom).inMinutes);
    return (minutes / 60 * 10).round() / 10;
  } on Object {
    return null;
  }
}

/// The most recent heart rate in the last day, in beats per minute.
Future<({int bpm, DateTime at})?> latestHeartRate() async {
  try {
    final now = DateTime.now();
    final points = await _health.getHealthDataFromTypes(types: [HealthDataType.HEART_RATE], startTime: now.subtract(const Duration(days: 1)), endTime: now);
    if (points.isEmpty) return null;
    points.sort((a, b) => a.dateTo.compareTo(b.dateTo));
    final last = points.last;
    return (bpm: (last.value as NumericHealthValue).numericValue.round(), at: last.dateTo);
  } on Object {
    return null;
  }
}
