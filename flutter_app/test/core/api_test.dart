import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mindful/core/api.dart';

http.Response json(Object body, [int status = 200, Map<String, String> headers = const {}]) =>
    http.Response(jsonEncode(body), status, headers: {'content-type': 'application/json; charset=utf-8', ...headers});

void main() {
  test('sends the client header, a JSON body and the saved cookie; saves renewals and clears', () async {
    final seen = <http.Request>[];
    final saved = <String?>[];
    var setCookie = 'mh.sid=s%3Anew.sig; Path=/; Expires=Wed, 01 Jan 2031 00:00:00 GMT; HttpOnly; SameSite=Strict';
    final api = Api('http://x', cookie: 's%3Aold.sig', onCookie: (c) async => saved.add(c), client: MockClient((r) async {
      seen.add(r);
      return json({'ok': true}, 200, {'set-cookie': setCookie});
    }));
    await api.call('/goals', method: 'PUT', body: {'goals': ['sleep ☾']});
    expect(seen.single.url.toString(), 'http://x/api/goals');
    expect(seen.single.headers['x-mh-client'], '1');
    expect(seen.single.headers['cookie'], 'mh.sid=s%3Aold.sig');
    expect(jsonDecode(utf8.decode(seen.single.bodyBytes)), {'goals': ['sleep ☾']});
    setCookie = 'mh.sid=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT';
    await api.call('/auth/logout', method: 'POST');
    expect(seen.last.headers['cookie'], 'mh.sid=s%3Anew.sig');
    expect(saved, ['s%3Anew.sig', null]);
  });

  test('field errors, unauthorized, and unreachable server', () async {
    late Future<http.Response> Function() reply;
    var unauthorized = 0;
    final api = Api('http://x', client: MockClient((_) => reply()))..onUnauthorized = () => unauthorized++;

    reply = () async => json({'error': 'Please check the highlighted fields.', 'details': {'email': ['Enter a valid email address']}}, 400);
    await expectLater(api.call('/x'), throwsA(isA<ApiError>().having((e) => e.status, 'status', 400).having((e) => e.field('email'), 'field', 'Enter a valid email address')));

    reply = () async => json({'error': 'no'}, 401);
    await expectLater(api.call('/x'), throwsA(isA<ApiError>()));
    expect(unauthorized, 1);
    expect(api.online.value, isTrue);

    reply = () async => throw http.ClientException('refused');
    await expectLater(api.call('/x'), throwsA(isA<ApiError>().having((e) => e.offline, 'offline', isTrue)));
    expect(api.online.value, isFalse);

    reply = () async => http.Response('<html>', 502, headers: {'content-type': 'text/html'});
    await expectLater(api.call('/x'), throwsA(isA<ApiError>().having((e) => e.status, 'status', 502)));
    expect(api.online.value, isTrue);
  });
}
