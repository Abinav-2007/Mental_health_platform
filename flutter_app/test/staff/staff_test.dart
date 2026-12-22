import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mindful/core/session.dart';
import 'package:mindful/staff/app.dart';
import 'package:mindful/staff/pro.dart';
import 'package:mindful/staff/session.dart';
import 'package:mindful/staff/widgets.dart';

import '../helpers.dart';

void main() {
  test('countdown', () {
    final now = DateTime.utc(2026, 12, 22, 10);
    expect(countdown('2026-12-24T13:30:00Z', now), '2 day(s) 3 h left');
    expect(countdown('2026-12-22T11:45:00Z', now), '1 h 45 min left');
    expect(countdown('2026-12-22T10:00:00Z', now), 'expired');
  });

  test('typed dates are read as local time; anything unclear is refused', () {
    expect(toUtcIso('2026-12-22 09:15'), DateTime(2026, 12, 22, 9, 15).toUtc().toIso8601String());
    expect(toUtcIso(' 2026-12-22T9:15 '), DateTime(2026, 12, 22, 9, 15).toUtc().toIso8601String());
    for (final bad in ['', '2026-12-22', '22/12/2026 09:15', 'soon']) {
      expect(toUtcIso(bad), null, reason: bad);
    }
    expect(localText(DateTime(2026, 1, 2, 3, 4)), '2026-01-02 03:04');
  });

  late FakeServer server;
  Map<String, dynamic> me(String role) => {...testMe, 'user': {...testMe['user'] as Map, 'role': role}, 'pro': role == 'professional' ? {'verification_status': 'pending'} : null};

  Future<StaffSession> start(WidgetTester tester, {Size size = const Size(1400, 1400)}) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final s = StaffSession(server.api);
    await tester.pumpWidget(StaffApp(s));
    await s.load();
    await tester.pumpAndSettle();
    return s;
  }

  setUp(() => server = FakeServer());

  testWidgets('a patient signing in is turned away and signed out', (tester) async {
    server.routes['GET /auth/me'] = (_) => (401, {'error': 'Please sign in.'});
    server.routes['POST /auth/login'] = (_) => {'ok': true};
    server.routes['POST /auth/logout'] = (_) => {'ok': true};
    final s = await start(tester);
    await tester.enterText(find.widgetWithText(TextField, 'Email'), 'asha@demo.local');
    await tester.enterText(find.widgetWithText(TextField, 'Password'), 'x');
    server.routes['GET /auth/me'] = (_) => me('user');
    await tester.tap(find.widgetWithText(FilledButton, 'Sign in'));
    await tester.pumpAndSettle();
    expect(find.textContaining('open the Mindful Android app'), findsOneWidget);
    expect(server.bodies('POST /auth/logout'), hasLength(1));
    expect(s.status, SessionStatus.signedOut);
  });

  testWidgets('a patient already signed in on this computer keeps their own session', (tester) async {
    server.routes['GET /auth/me'] = (_) => me('user');
    final s = await start(tester);
    expect(s.status, SessionStatus.signedOut);
    expect(server.log.map((l) => l.method), ['GET']);
  });

  testWidgets('sign-out that did not reach the server is reported, not pretended', (tester) async {
    server.routes['GET /auth/me'] = (_) => me('professional');
    server.routes['GET /pro/bookings'] = (_) => {'bookings': []};
    final s = await start(tester);
    expect(find.textContaining('Your profile is pending'), findsOneWidget);
    server.offline = true;
    await tester.tap(find.text('Sign out'));
    await tester.pumpAndSettle();
    expect(s.status, SessionStatus.signedIn);
    expect(find.textContaining("You're offline"), findsOneWidget);
  });

  testWidgets('a pack revoked since the list loaded shows why and leaves the list fresh', (tester) async {
    server.routes['GET /auth/me'] = (_) => me('professional');
    server.routes['GET /pro/bookings'] = (_) => {'bookings': []};
    final pack = {'id': 'k', 'client_name': 'Asha', 'date_from': '2026-12-01', 'date_to': '2026-12-10', 'sections': ['journal'], 'expires_at': '2099-01-01T00:00:00Z', 'revoked_at': null, 'active': true};
    server.routes['GET /pro/share-packs'] = (_) => {'packs': [pack]};
    server.routes['GET /pro/share-packs/k'] = (_) => (403, {'error': 'The client revoked this share pack.'});
    await start(tester);
    await tester.tap(find.text('Share packs'));
    await tester.pumpAndSettle();
    server.routes['GET /pro/share-packs'] = (_) => {'packs': [{...pack, 'active': false, 'revoked_at': '2026-12-20T00:00:00Z'}]};
    await tester.tap(find.text('Open (read-only)'));
    await tester.pumpAndSettle();
    expect(find.text('The client revoked this share pack.'), findsOneWidget);
    expect(find.text('Revoked by client'), findsOneWidget);
  });

  testWidgets('admin sections fit a laptop and a narrow window, and meet the accessibility guidelines', (tester) async {
    server.routes['GET /auth/me'] = (_) => me('admin');
    server.routes['GET /admin/pros'] = (_) => {'pros': [{'id': 'p', 'display_name': 'Dr Long Name ' * 6, 'email': 'a@b.c', 'role_type': 'counsellor', 'registry': 'R', 'registration_no': '1', 'evidence_note': 'Checked ' * 40, 'decision_note': '', 'decided_at': null, 'verification_status': 'pending'}]};
    server.routes['GET /admin/metrics'] = (_) => {'users': 1, 'professionals': 1, 'weekly_active': 1, 'checkins_7d': 1, 'checkin_skip_share': null, 'journal_entries_7d': 1, 'share_packs': {'active': 0}, 'bookings': [{'status': 'no_show', 'n': 2}], 'ai_calls_7d': [], 'note': 'Counts only.'};
    for (final size in [const Size(1400, 1000), const Size(700, 1000)]) {
      await start(tester, size: size);
      await expectAccessible(tester);
      await tester.tap(size.width > 1000 ? find.text('Metrics') : find.byIcon(Icons.insights_outlined));
      await tester.pumpAndSettle();
      expect(find.text('—'), findsOneWidget);
      expect(find.text('no show'), findsOneWidget);
      await expectAccessible(tester);
      await tester.pumpWidget(const SizedBox());
    }
  });
}
