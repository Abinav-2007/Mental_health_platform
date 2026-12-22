import 'dart:io';

import 'package:http/http.dart' as http;
import 'package:mindful/patient/local.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';

class MemoryVault implements Vault {
  final values = <String, String>{};
  @override
  Future<String?> read(String key) async => values[key];
  @override
  Future<void> write(String key, String? value) async => value == null ? values.remove(key) : values[key] = value;
}

/// A new, empty "phone storage" folder.
String newDevice() {
  sqfliteFfiInit();
  databaseFactoryOrNull = databaseFactoryFfi;
  return Directory.systemTemp.createTempSync('mh-device-').path;
}

const testKey = 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=';

/// A network that can be cut, or lose a response after the server has already acted on the request.
class FlakyClient extends http.BaseClient {
  FlakyClient([http.Client? inner]) : _inner = inner ?? http.Client();
  final http.Client _inner;
  bool offline = false;
  int dropResponses = 0;
  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    if (offline) throw http.ClientException('offline');
    final res = await _inner.send(request);
    if (dropResponses > 0) {
      dropResponses--;
      await res.stream.drain<void>();
      throw http.ClientException('connection lost');
    }
    return res;
  }
}

Future<void> until(Future<bool> Function() ok, String what) async {
  final end = DateTime.now().add(const Duration(seconds: 15));
  while (!await ok()) {
    if (DateTime.now().isAfter(end)) throw StateError('timed out waiting for: $what');
    await Future<void>.delayed(const Duration(milliseconds: 25));
  }
}
