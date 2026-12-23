import 'package:flutter_test/flutter_test.dart';
import 'package:mindful/patient/aquarium.dart';
import 'package:mindful/patient/reflect.dart';

void main() {
  test('yoga follows the latest check-in: stress first, then low mood or energy', () {
    Map<String, dynamic> c(int mood, int energy, int stress, int anxiety) => {'mood': mood, 'energy': energy, 'stress': stress, 'anxiety': anxiety};
    expect(recommendYoga(null).session.id, 'balance');
    expect(recommendYoga(c(1, 1, 5, 2)).session.id, 'unwind');
    expect(recommendYoga(c(2, 3, 2, 2)).session.id, 'lift');
    expect(recommendYoga(c(4, 4, 2, 4)).why, contains('anxiety 4'));
    expect(recommendYoga(c(4, 4, 2, 2)).session.id, 'balance');
  });

  test('every pose has every joint inside the frame, and steps reference real poses', () {
    for (final p in poses.values) {
      expect(p.length, 12);
      expect(p.values.every((o) => o.dx >= 0 && o.dx <= 1 && o.dy >= 0 && o.dy <= 1), isTrue);
    }
    for (final s in yogaSessions) {
      for (final step in s.steps) {
        expect(step.breath != null || poses.containsKey(step.pose), isTrue, reason: step.title);
        if (step.to != null) expect(poses.containsKey(step.to), isTrue);
      }
    }
  });

  test('arms sweep out to the sides between mountain and reach, not through the body', () {
    final mid = lerpPose(poses['mountain']!, poses['reach']!, 0.5);
    expect(mid['lElbow']!.dx, lessThan(mid['neck']!.dx - 0.1));
    expect(mid['rElbow']!.dx, greaterThan(mid['neck']!.dx + 0.1));
    expect(lerpPose(poses['cat']!, poses['cow']!, 1)['head']!.dy, closeTo(poses['cow']!['head']!.dy, 1e-9));
  });

  test('fish stay in the water whatever their look', () {
    for (var look = 0; look < 3; look++) {
      for (var t = 0.0; t < 120; t += 0.7) {
        final r = fishRoute(4, look, t);
        expect(r.x, inInclusiveRange(0.08, 0.92));
        expect(r.y, inInclusiveRange(0.1, 0.62));
      }
    }
  });
}
