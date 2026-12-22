import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:mindful/core/shared.dart';

// Expected values come from the TypeScript in shared/, so a mismatch means the two apps disagree.
final expected = jsonDecode(File('test/fixtures/shared_expected.json').readAsStringSync()) as Map<String, dynamic>;

void main() {
  test('risk check agrees with the server on the whole evaluation set', () {
    final cases = expected['risk'] as List;
    expect(cases.length, greaterThan(140));
    expect(cases.where((c) => c['risk']), isNotEmpty);
    for (final c in cases) {
      expect(normalise(c['text']), c['normalised'], reason: c['text']);
      expect(checkRisk(c['text']), c['risk'], reason: c['text']);
    }
  });

  test('deterministic record ids match', () {
    for (final c in expected['ids'] as List) {
      expect(checkinId(c['user'], c['day']), c['checkin']);
      expect(habitTickId(c['user'], c['habit'], c['day']), c['tick']);
    }
  });

  test('distances and location rounding match', () {
    for (final c in expected['distances'] as List) {
      expect(distanceKm(c['a']['lat'], c['a']['lng'], c['b']['lat'], c['b']['lng']), closeTo(c['km'], 1e-6));
    }
    for (final c in expected['rounding'] as List) {
      expect(roundCoord(c['n']), c['rounded']);
    }
  });

  test('day arithmetic crosses months and years', () {
    expect(addDays('2026-01-01', -1), '2025-12-31');
    expect(addDays('2026-02-27', 2), '2026-03-01');
  });

  test('help content is bundled, not fetched', () {
    expect(helpLines.map((l) => l['number']), containsAll(['14416', '112']));
  });
}
