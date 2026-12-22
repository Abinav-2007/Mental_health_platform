import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mindful/core/api.dart';
import 'package:mindful/core/session.dart';
import 'package:mindful/core/theme.dart';

const testMe = {
  'user': {'id': '11111111-1111-4111-8111-111111111111', 'email': 't@test.local', 'role': 'user', 'display_name': 'Tess', 'goals': <String>[], 'is_synthetic': true},
  'consents': {'P1_journal_ai': false, 'P2_personalisation': false, 'P3_chat_ai': false, 'P4_sharing': true},
  'ai': {'mode': 'off', 'available': false},
  'pro': null,
};

/// A fake server: answers by "METHOD /path" (query ignored), records every request, and can go offline.
class FakeServer {
  final routes = <String, Object? Function(Map<String, dynamic> body)>{};
  final log = <({String method, Uri url, Map<String, dynamic> body})>[];
  bool offline = false;

  late final Api api = Api('http://test', client: MockClient((r) async {
    if (offline) throw http.ClientException('offline');
    final body = r.body.isEmpty ? <String, dynamic>{} : jsonDecode(utf8.decode(r.bodyBytes)) as Map<String, dynamic>;
    log.add((method: r.method, url: r.url, body: body));
    final path = r.url.path.replaceFirst('/api', '');
    final out = routes['${r.method} $path']?.call(body);
    final (status, data) = switch (out) { null => (404, {'error': 'No fake route for ${r.method} $path'}), (final int s, final Object d) => (s, d), final d => (200, d) };
    return http.Response(jsonEncode(data), status, headers: {'content-type': 'application/json; charset=utf-8'});
  }));

  Iterable<Map<String, dynamic>> bodies(String route) => log.where((l) => '${l.method} ${l.url.path.replaceFirst('/api', '')}' == route).map((l) => l.body);
}

class FakeSession extends Session {
  FakeSession(super.api, {Map<String, dynamic>? as}) {
    me = as ?? testMe;
    status = SessionStatus.signedIn;
  }
  final views = <String, Map<String, dynamic>>{};
  int signOuts = 0;
  @override
  bool accepts(String role) => true;
  @override
  String get wrongRole => '';
  @override
  Future<void> load() async {}
  @override
  Future<void> refresh() async {}
  @override
  Future<void> signedIn() async {}
  @override
  Future<void> signOut({bool keep = false}) async => signOuts++;
  @override
  Future<Map<String, dynamic>?> readView(String key) async => views[key];
  @override
  Future<void> saveView(String key, Map<String, dynamic> data) async => views[key] = {'at': '2026-12-20T10:00:00', 'data': data};
}

Widget host(Session session, Widget home, {bool reduceMotion = false}) => SessionScope(
      session: session,
      child: MaterialApp(
        theme: buildTheme(),
        builder: (context, child) => MediaQuery(data: MediaQuery.of(context).copyWith(disableAnimations: reduceMotion), child: child!),
        home: home,
      ),
    );

/// Contrast, tap target size and labels, checked on whatever is on screen.
Future<void> expectAccessible(WidgetTester tester) async {
  final handle = tester.ensureSemantics();
  await expectLater(tester, meetsGuideline(textContrastGuideline));
  await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
  await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
  handle.dispose();
}
