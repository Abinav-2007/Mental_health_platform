import '../core/api.dart';
import '../core/session.dart';

/// Online only. The browser holds the session cookie, and nothing is stored on the computer.
class StaffSession extends Session {
  StaffSession(super.api) {
    api.onUnauthorized = () {
      if (status == SessionStatus.signedIn) _set(SessionStatus.signedOut, null);
    };
  }

  @override
  bool accepts(String role) => role == 'professional' || role == 'admin';
  @override
  String get wrongRole => 'This page is for professionals and admins. To use Mindful for yourself, open the Mindful Android app, or the Mindful web app at the root of this address.';

  void _set(SessionStatus s, Map<String, dynamic>? m) {
    status = s;
    me = m;
    notifyListeners();
  }

  @override
  Future<void> load() async {
    try {
      final m = await api.call('/auth/me');
      // A patient signed in to the web app on this computer keeps that session; it just does not open this page.
      accepts(m['user']['role']) ? _set(SessionStatus.signedIn, m) : _set(SessionStatus.signedOut, null);
    } on ApiError catch (e) {
      if (e.status != 401) notice = e.message;
      _set(SessionStatus.signedOut, null);
    }
  }

  @override
  Future<void> signedIn() async {
    final m = await api.call('/auth/me');
    if (!accepts(m['user']['role'])) {
      await api.call('/auth/logout', method: 'POST');
      throw ApiError(403, wrongRole);
    }
    _set(SessionStatus.signedIn, m);
  }

  @override
  Future<void> refresh() async => _set(SessionStatus.signedIn, await api.call('/auth/me'));

  /// The cookie can only be cleared by the server, so a failed sign-out is reported instead of pretended.
  @override
  Future<void> signOut({bool keep = false}) async {
    try {
      await api.call('/auth/logout', method: 'POST');
    } on ApiError catch (e) {
      if (e.status != 401) rethrow;
    }
    _set(SessionStatus.signedOut, null);
  }
}
