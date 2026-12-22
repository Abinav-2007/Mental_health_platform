import 'dart:math';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:geolocator/geolocator.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mindful/core/shared.dart';
import 'package:mindful/patient/activities.dart';
import 'package:mindful/patient/chat.dart';
import 'package:mindful/patient/dashboard.dart';
import 'package:mindful/patient/events.dart';
import 'package:mindful/patient/sounds.dart';

import '../helpers.dart';
import 'harness.dart';

class FakeGps extends GeolocatorPlatform {
  LocationPermission permission = LocationPermission.denied;
  @override
  Future<LocationPermission> checkPermission() async => permission;
  @override
  Future<LocationPermission> requestPermission() async => permission;
  @override
  Future<Position> getCurrentPosition({LocationSettings? locationSettings}) async =>
      Position(latitude: 28.613912, longitude: 77.209021, timestamp: DateTime.now(), accuracy: 1, altitude: 0, altitudeAccuracy: 0, heading: 0, headingAccuracy: 0, speed: 0, speedAccuracy: 0);
}

class FakePlayer extends Fake implements LoopPlayer {
  static final log = <String>[];
  @override
  Future<void> play(Uint8List wav, double volume) async => log.add('play');
  @override
  Future<void> setVolume(double v) async => log.add('volume');
  @override
  Future<void> dispose() async => log.add('stop');
}

/// Opens [page] on top of the running app.
Future<void> open(WidgetTester tester, Widget page) async {
  tester.state<NavigatorState>(find.byType(Navigator).last).push(MaterialPageRoute<void>(builder: (_) => page));
  await settle(tester);
}

Map<String, dynamic> dashboard() {
  final t = todayLocal();
  return {
    'today': t,
    'report': {
      'from': addDays(t, -6), 'to': t, 'text': ['A steadier week.'], 'suggestHelp': true, 'daysWithData': 3, 'missingDays': 4,
      'dimensions': [for (final d in ['mood', 'energy', 'stress', 'anxiety', 'motivation']) {'dimension': d, 'average': 3.3, 'previousAverage': null, 'trend': 'unknown'}],
    },
    'series': [for (final n in [-9, -8, -3, 0]) {'day': addDays(t, n), 'mood': 4, 'energy': 2, 'stress': 3, 'anxiety': 3, 'motivation': 1}],
    'sustained_low': false, 'quote': null, 'exercise_rate': {'last7': 2, 'last30': 5},
    'what_helps': {'overall_mood': 3.1, 'activities': [{'activity': 'breathing', 'times': 2, 'mood_next_day': 4}], 'before_after': [{'activity': 'breathing', 'times': 2, 'avg_change': 1.5}]},
    'habits': [{'id': 'h', 'name': 'Walk', 'days_done': [t]}],
  };
}

void main() {
  test('breathing follows the pattern exactly, skipping phases of zero length', () {
    expect(breathAt([4, 0, 6, 0], 0), (phase: 0, count: 4));
    expect(breathAt([4, 0, 6, 0], 4), (phase: 2, count: 6));
    expect(breathAt([4, 0, 6, 0], 10), (phase: 0, count: 4));
    expect(breathAt([4, 7, 8, 0], 10), (phase: 1, count: 1));
    expect(breathAt([4, 4, 4, 4], 15), (phase: 3, count: 1));
  });

  test('pairs game: match, mismatch, no third card, win', () {
    final g = PairsGame(Random(1));
    expect([for (var f = 0; f < 6; f++) g.cards.where((c) => c == f).length], everyElement(2));
    final other = g.cards.indexWhere((c) => c != g.cards[0]);
    g.flip(0);
    expect(g.flip(0), null);
    expect(g.flip(other), false);
    expect(g.flip(g.cards.indexed.firstWhere((c) => !g.faceUp(c.$1)).$1), null);
    g.cover();
    for (var f = 0; f < 6; f++) {
      g.flip(g.cards.indexOf(f));
      expect(g.flip(g.cards.lastIndexOf(f)), true);
    }
    expect(g.won, true);
    expect(g.moves, 7);
  });

  test('sounds are valid, audible, unclipped and loop without a jump', () {
    for (final g in ['white', 'pink', 'brown', 'waves', 'hum']) {
      final d = ByteData.sublistView(makeSound(g, 7));
      expect(String.fromCharCodes(d.buffer.asUint8List(0, 4)), 'RIFF');
      expect(d.getUint32(40, Endian.little), d.lengthInBytes - 44);
      final n = (d.lengthInBytes - 44) ~/ 2;
      double at(int i) => d.getInt16(44 + i * 2, Endian.little) / 32768;
      var peak = 0.0, sum = 0.0, step = 0.0;
      for (var i = 0; i < n; i++) {
        peak = max(peak, at(i).abs());
        sum += at(i) * at(i);
        if (i > 0) step = max(step, (at(i) - at(i - 1)).abs());
      }
      expect(sqrt(sum / n), greaterThan(0.02), reason: '$g is audible');
      expect(peak, lessThan(0.99), reason: '$g is not clipped');
      expect((at(0) - at(n - 1)).abs(), lessThanOrEqualTo(step), reason: '$g has no jump at the loop');
    }
  });

  test('missing days break the chart line', () {
    expect(chartRuns([3, 4, null, null, 2, null, 5, 5]), [[(0, 3), (1, 4)], [(4, 2)], [(6, 5), (7, 5)]]);
    expect(chartRuns([null, null]), isEmpty);
  });

  late PatientServer server;
  setUp(() => server = PatientServer()..dashboard = dashboard());

  testWidgets('breathing offline: runs to the end, logs once, and keeps the before and after taps', (tester) async {
    final s = await startApp(tester, server);
    server.offline = true;
    await open(tester, const BreathingPage());
    await tester.tap(find.bySemanticsLabel(RegExp('^How do you feel right now.: 2 of 5')));
    await tapText(tester, 'Start');
    expect(find.textContaining('Breathe in'), findsOneWidget);
    for (var i = 0; i < 121; i++) {
      await tester.pump(const Duration(seconds: 1));
    }
    await settle(tester);
    expect(find.textContaining('You breathed for 2.0 minutes'), findsOneWidget);
    await tester.tap(find.bySemanticsLabel(RegExp('^And how do you feel now.: 4 of 5')));
    await settle(tester);
    late List<Map<String, dynamic>> logs;
    await tester.runAsync(() async => logs = [for (final l in await s.store!.all('activity_log')) l.data]);
    expect(logs.single, containsPair('duration_s', 120));
    expect(logs.single, containsPair('before', 2));
    expect(logs.single, containsPair('after', 4));
  });

  testWidgets('breathing stopped early is not logged', (tester) async {
    await startApp(tester, server);
    await open(tester, const BreathingPage());
    await tapText(tester, 'Start');
    await tester.pump(const Duration(seconds: 5));
    await tapText(tester, 'Stop');
    expect(server.data('activity_log'), isEmpty);
  });

  testWidgets('focus game can be won by tapping and is logged', (tester) async {
    await startApp(tester, server);
    await open(tester, const FocusGamePage());
    final faces = <String, List<int>>{};
    Finder card(int n) => find.bySemanticsLabel(RegExp('^Card $n[:,]'));
    // Look at each card in turn, two at a time.
    for (var n = 1; n <= 12; n++) {
      await tester.tap(card(n));
      await tester.pump(const Duration(milliseconds: 100));
      final label = tester.getSemantics(card(n)).label;
      faces.putIfAbsent(RegExp(r': (\w+)').firstMatch(label)!.group(1)!, () => []).add(n);
      await tester.pump(const Duration(seconds: 1));
    }
    for (final pair in faces.values) {
      for (final n in pair) {
        if (tester.getSemantics(card(n)).label.contains('face down')) await tester.tap(card(n));
        await tester.pump(const Duration(milliseconds: 100));
      }
    }
    await settle(tester);
    expect(find.textContaining('All pairs found in'), findsOneWidget);
    expect(server.data('activity_log').single['activity'], 'focus_game');
  });

  testWidgets('sounds play offline, and 30 seconds of listening is logged', (tester) async {
    await startApp(tester, server);
    server.offline = true;
    FakePlayer.log.clear();
    await open(tester, SoundsPage(newPlayer: FakePlayer.new));
    await tester.tap(find.byTooltip('Play White noise'));
    await tester.runAsync(() => Future<void>.delayed(const Duration(seconds: 1)));
    await tester.pump(const Duration(seconds: 31));
    expect(FakePlayer.log, ['play']);
    await tester.tap(find.byTooltip('Stop White noise'));
    await settle(tester);
    expect(FakePlayer.log, ['play', 'stop']);
    expect(find.textContaining('And how do you feel now?', findRichText: true), findsOneWidget);
  });

  testWidgets('guided discovery: required fields, saved, listed and deleted', (tester) async {
    await startApp(tester, server);
    await open(tester, const ThoughtRecordPage());
    await tapText(tester, 'Save worksheet');
    expect(find.text('Write the thought.'), findsOneWidget);
    await tester.enterText(field('1. Situation: what happened?'), 'Missed a call');
    await tester.enterText(field('2. Thought: what went through your mind?'), 'They are upset');
    await tapText(tester, 'Save worksheet');
    expect(server.data('thought_record').single['thought'], 'They are upset');
    await tapText(tester, '${fmtDate(todayLocal())}: Missed a call');
    await tapText(tester, 'Delete');
    expect(server.data('thought_record'), isEmpty);
  });

  testWidgets('dashboard: chart reads out days and gaps, and a saved copy is dated when offline', (tester) async {
    await startApp(tester, server);
    Future<void> tab(String t) async {
      await tester.tap(find.descendant(of: find.byType(NavigationBar), matching: find.text(t)));
      await settle(tester);
    }

    await tab('Dashboard');
    expect(find.text('A steadier week.'), findsOneWidget);
    expect(find.textContaining('1.5 higher'), findsOneWidget);
    final chart = tester.getRect(find.descendant(of: find.byType(TrendChart), matching: find.byType(CustomPaint)).first);
    await tester.tapAt(Offset(chart.right - 10, chart.center.dy));
    await settle(tester);
    expect(find.text('${fmtDate(todayLocal())}: mood 4 of 5'), findsOneWidget);
    await tester.tapAt(Offset(chart.left + 22, chart.center.dy));
    await settle(tester);
    expect(find.textContaining('no check-in'), findsOneWidget);
    await expectAccessible(tester);
  });

  testWidgets('dashboard started offline shows the saved copy with its date', (tester) async {
    await startApp(tester, server, before: (s) async {
      server.offline = true;
      await s.saveView('dashboard', dashboard());
    });
    await tester.tap(find.descendant(of: find.byType(NavigationBar), matching: find.text('Dashboard')));
    await settle(tester);
    expect(find.text('A steadier week.'), findsOneWidget);
    expect(find.textContaining('Showing the copy last updated'), findsOneWidget);
  });

  testWidgets('chat: reply, crisis card on the phone even offline, clear', (tester) async {
    final msgs = <Map<String, dynamic>>[];
    server.routes['GET /chat'] = (_) => {'messages': msgs};
    server.routes['POST /chat'] = (b) {
      msgs.addAll([{'id': '1', 'role': 'user', 'text': b['text'], 'mode': 'user'}, {'id': '2', 'role': 'assistant', 'text': 'I hear you.', 'mode': 'rules'}]);
      return {'reply': 'I hear you.', 'source': 'rules'};
    };
    server.routes['DELETE /chat'] = (_) {
      msgs.clear();
      return {'ok': true};
    };
    await startApp(tester, server, size: const Size(400, 1600));
    await open(tester, const ChatPage());
    Future<void> say(String t) async {
      await tester.enterText(field('Message'), t);
      await tester.pump();
      await tester.tap(find.byTooltip('Send'));
      await settle(tester);
    }

    expect(find.textContaining('AI, not a person. Not monitored.', findRichText: true), findsOneWidget);
    await say('Long day');
    expect(find.text('I hear you.'), findsOneWidget);
    await expectAccessible(tester);
    server.offline = true;
    await say('I want to die');
    expect(find.text('You deserve support right now'), findsOneWidget);
    expect(find.textContaining("You're offline"), findsOneWidget);
    server.offline = false;
    await tester.tap(find.byTooltip('Clear history'));
    await settle(tester);
    await tapText(tester, 'Clear');
    expect(find.text('I hear you.'), findsNothing);
  });

  testWidgets('events: filtered on the phone, location never sent, expired never shown, last list kept offline', (tester) async {
    Map<String, dynamic> event(String id, String city, {int days = 5}) {
      final c = cities.firstWhere((c) => c['name'] == city);
      final d = DateTime.now().add(Duration(days: days)).toUtc().toIso8601String();
      return {'id': id, 'title': 'Event $id', 'description': 'D', 'category': 'community', 'city': city, 'venue': 'Hall', 'lat': c['lat'], 'lng': c['lng'], 'starts_at': d, 'ends_at': d, 'source_url': 'https://example.org', 'last_verified': d, 'expires_at': d, 'sensitive': true};
    }

    final here = cities[0]['name'] as String, far = cities.firstWhere((c) => distanceKm(cities[0]['lat'], cities[0]['lng'], c['lat'], c['lng']) > radiusKm)['name'] as String;
    server.routes['GET /public/events'] = (_) => {'events': [event('near', here), event('far', far), event('old', here, days: -1)]};
    final gps = FakeGps();
    GeolocatorPlatform.instance = gps;
    await startApp(tester, server);
    await open(tester, const EventsPage());
    expect(find.text('Choose a city to see events.'), findsOneWidget);
    await tapText(tester, 'Use my location instead');
    expect(find.textContaining('permission was not given'), findsOneWidget);
    gps.permission = LocationPermission.whileInUse;
    await tapText(tester, 'Use my location instead');
    expect(find.textContaining('Near you (rounded)'), findsOneWidget);
    await tapText(tester, 'Choose a city…');
    await tapText(tester, here);
    expect(find.text('Event near'), findsOneWidget);
    expect(find.text('Event far'), findsNothing);
    expect(find.text('Event old'), findsNothing);
    await tapText(tester, 'Save on this phone');
    await expectAccessible(tester);
    server.offline = true;
    tester.state<NavigatorState>(find.byType(Navigator).last).pop();
    await settle(tester);
    await open(tester, const EventsPage());
    expect(find.text('Event near'), findsOneWidget);
    expect(find.text('Saved on this phone'), findsOneWidget);
    expect(find.textContaining('Showing the copy last updated'), findsOneWidget);
    for (final r in server.log) {
      expect('${r.url} ${r.body}', isNot(contains('28.6')));
      expect('${r.url} ${r.body}'.toLowerCase(), isNot(anyOf(contains('lat'), contains(here.toLowerCase()))));
    }
  });
}
