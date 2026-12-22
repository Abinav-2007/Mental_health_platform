import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

class ApiError implements Exception {
  ApiError(this.status, this.message, [this.fields = const {}]);

  /// HTTP status, or 0 when the server could not be reached.
  final int status;
  final String message;
  final Map<String, dynamic> fields;

  String? field(String name) => (fields[name] as List?)?.join(' ');
  bool get offline => status == 0;

  @override
  String toString() => message;
}

const offlineMessage = "You're offline. This needs a connection; your journal and check-ins still work and will sync later.";

class Api {
  Api(this.base, {http.Client? client, this.cookie, this.onCookie}) : _client = client ?? http.Client();

  /// Server origin, or '' in the browser, where requests are same-origin and the browser owns the cookie.
  final String base;
  final http.Client _client;

  /// Android only: the session cookie value, saved by [onCookie] whenever the server renews or clears it.
  String? cookie;
  final Future<void> Function(String?)? onCookie;

  /// Whether the last request reached the server.
  final online = ValueNotifier(true);
  VoidCallback? onUnauthorized;

  Future<Map<String, dynamic>> call(String path, {String method = 'GET', Object? body}) async {
    final res = await _send(path, method, body);
    Object? data;
    if (res.headers['content-type']?.contains('json') ?? false) {
      try {
        data = jsonDecode(utf8.decode(res.bodyBytes));
      } on FormatException {
        data = null;
      }
    }
    final map = data is Map<String, dynamic> ? data : <String, dynamic>{};
    if (res.statusCode >= 400) {
      if (res.statusCode == 401) onUnauthorized?.call();
      throw ApiError(res.statusCode, map['error'] ?? 'Request failed (${res.statusCode})', map['details'] ?? const {});
    }
    return map;
  }

  Future<Uint8List> download(String path) async {
    final res = await _send(path, 'GET', null);
    if (res.statusCode >= 400) {
      if (res.statusCode == 401) onUnauthorized?.call();
      throw ApiError(res.statusCode, 'Download failed (${res.statusCode})');
    }
    return res.bodyBytes;
  }

  Future<http.Response> _send(String path, String method, Object? body) async {
    final req = http.Request(method, Uri.parse('$base/api$path'))..headers['x-mh-client'] = '1';
    if (body != null) {
      req.headers['content-type'] = 'application/json';
      req.bodyBytes = utf8.encode(jsonEncode(body));
    }
    if (onCookie != null && cookie != null) req.headers['cookie'] = 'mh.sid=$cookie';
    final http.Response res;
    try {
      // Longer than the server's own 10 s AI timeout, so a slow reply falls back to rules instead of looking offline.
      res = await http.Response.fromStream(await _client.send(req)).timeout(const Duration(seconds: 20));
    } on Exception {
      online.value = false;
      throw ApiError(0, offlineMessage);
    }
    if (onCookie != null) {
      final m = RegExp(r'mh\.sid=([^;,]*)').firstMatch(res.headers['set-cookie'] ?? '');
      final next = m?.group(1);
      if (next != null && next != (cookie ?? '')) {
        cookie = next.isEmpty ? null : next;
        await onCookie!(cookie);
      }
    }
    online.value = true;
    return res;
  }
}
