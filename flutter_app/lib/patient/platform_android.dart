import 'dart:io';

import 'package:flutter/foundation.dart';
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
