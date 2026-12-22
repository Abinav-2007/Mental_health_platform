// Dart side of shared/*.ts. Constants are generated (shared_data.g.dart); the logic here is checked against the
// TypeScript results in test/fixtures/shared_expected.json.
import 'dart:math' as math;

import 'package:intl/intl.dart';
import 'package:uuid/uuid.dart';

import 'shared_data.g.dart';

List<Map<String, dynamic>> _maps(String key) => (sharedData[key] as List).cast<Map<String, dynamic>>();

final helpLines = _maps('helpLines');
final cities = _maps('cities');
final String helpLastVerified = sharedData['helpLastVerified'];
final String helpCardText = sharedData['helpCardText'];
final int radiusKm = sharedData['radiusKm'];
final goals = (sharedData['goals'] as List).cast<String>();
final consentPurposes = (sharedData['consentPurposes'] as List).cast<String>();
String purposeTitle(String p) => sharedData['purposeLabels'][p]?['title'] ?? 'AI disclosure';
String purposeDetail(String p) => sharedData['purposeLabels'][p]['detail'];
String activityTitle(String k) => sharedData['activities'][k]?['title'] ?? k;
String activityBlurb(String k) => sharedData['activities'][k]?['blurb'] ?? '';

// --- Safety: deterministic risk check, run on the device before anything else.
final _riskPatterns = [for (final p in sharedData['riskPatterns'] as List) RegExp(p as String)];

String normalise(String text) => text
    .toLowerCase()
    .replaceAll(RegExp('[’‘`]'), "'")
    .replaceAll(RegExp(r"[^a-z0-9'\s]"), ' ')
    .replaceAll(RegExp(r'\s+'), ' ')
    .trim();

bool checkRisk(String text) {
  final t = normalise(text);
  return _riskPatterns.any((p) => p.hasMatch(t));
}

// --- Record ids. The deterministic ones make two devices editing the same day collide as a sync conflict.
const _uuid = Uuid();
const _ns = '6f1c1b7e-3f0a-4d8a-9a51-0b6c7d2e9f10';
String newId() => _uuid.v4();
String checkinId(String userId, String day) => _uuid.v5(_ns, 'checkin:$userId:$day');
String habitTickId(String userId, String habitId, String day) => _uuid.v5(_ns, 'tick:$userId:$habitId:$day');

// --- Geography, used on the device only.
double distanceKm(num lat1, num lng1, num lat2, num lng2) {
  double r(num d) => d * math.pi / 180;
  final h = math.pow(math.sin(r(lat2 - lat1) / 2), 2) +
      math.cos(r(lat1)) * math.cos(r(lat2)) * math.pow(math.sin(r(lng2 - lng1) / 2), 2);
  return 2 * 6371 * math.asin(math.sqrt(h));
}

// Only a rounded position is ever kept (F05, R02). floor(x + 0.5) matches JavaScript's Math.round.
double roundCoord(num n) => (n * 100 + 0.5).floorToDouble() / 100;

// --- Dates.
final _day = DateFormat('yyyy-MM-dd');
String dayOf(DateTime d) => _day.format(d);
String todayLocal() => dayOf(DateTime.now());
String addDays(String day, int n) {
  final d = DateTime.parse(day);
  return dayOf(DateTime(d.year, d.month, d.day + n));
}

String fmtDate(String iso) => DateFormat('d MMM y').format(DateTime.parse(iso).toLocal());
String fmtDateTime(String iso) => DateFormat('d MMM, h:mm a').format(DateTime.parse(iso).toLocal());
String fmtTime(String iso) => DateFormat('h:mm a').format(DateTime.parse(iso).toLocal());

// --- AI wording.
const _geminiDisclosure =
    "AI replies are sent to Google's free Gemini service, which may use them to improve its products, including human review. Don't enter real personal information.";
const _localDisclosure =
    'AI replies are written by a small model running on the server laptop (Ollama). Nothing is sent to the internet. Small models make mistakes; the fixed safety rules still run first.';
String aiDisclosure(String? mode) => mode == 'local' ? _localDisclosure : _geminiDisclosure;
String aiDestination(String? mode) => mode == 'local' ? 'a model running on the server laptop' : "Google's free Gemini service";
