import 'package:flutter_test/flutter_test.dart';

import 'daily_test.dart' show checkIn;
import 'harness.dart';

void main() {
  testWidgets('daily quests and the weekly path count today from this device', (tester) async {
    final server = PatientServer();
    await startApp(tester, server);
    expect(find.text('0 of 3 done'), findsOneWidget);
    await tapText(tester, 'Start a check-in');
    await checkIn(tester);
    await tapText(tester, 'Next');
    await tapText(tester, 'Save check-in');
    await tester.pageBack();
    await settle(tester);
    expect(find.text('1 of 3 done'), findsOneWidget);
    expect(find.bySemanticsLabel(RegExp(r'Check in with yourself, 10 coins, done')), findsOneWidget);
  });
}
