import 'package:flutter/widgets.dart';

import 'api.dart';

enum SessionStatus { loading, signedOut, signedIn }

/// The signed-in account. PatientSession adds the on-device store; StaffSession is online only.
abstract class Session extends ChangeNotifier {
  Session(this.api);

  final Api api;
  SessionStatus status = SessionStatus.loading;
  Map<String, dynamic>? me;

  /// Shown once on the sign-in screen, for example after deleting the account.
  String? notice;

  Map<String, dynamic> get user => me!['user'];
  Map<String, dynamic> get ai => me!['ai'];
  Map<String, dynamic>? get pro => me?['pro'];
  bool consent(String purpose) => me?['consents']?[purpose] == true;

  /// Roles this app is for; [wrongRole] explains where everyone else should go.
  bool accepts(String role);
  String get wrongRole;

  Future<void> load();
  Future<void> refresh();
  Future<void> signOut({bool keep = false});

  /// Called after /auth/login or /auth/register succeeded.
  Future<void> signedIn();

  /// Last loaded copy of a server view, for offline reading. Not kept on the web.
  Future<Map<String, dynamic>?> readView(String key) async => null;
  Future<void> saveView(String key, Map<String, dynamic> data) async {}

  /// Shown first on the Help page: the patient's own trusted person.
  Widget? get helpExtra => null;

  static T of<T extends Session>(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<SessionScope>()!.notifier! as T;
}

class SessionScope extends InheritedNotifier<Session> {
  const SessionScope({super.key, required Session session, required super.child}) : super(notifier: session);
}
