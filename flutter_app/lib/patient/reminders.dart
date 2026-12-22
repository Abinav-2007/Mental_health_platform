import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:timezone/timezone.dart' as tz;

const reminderText = 'Time for your check-in'; // the only text ever shown: nothing personal on a lock screen
const _days = 14;

/// The next 14 days at [time] ("20:00"), leaving out times already past and today once there is a check-in.
/// They are renewed each time the app opens, so reminders stop by themselves two weeks after the last visit.
List<DateTime> reminderTimes(DateTime now, String time, {required bool checkedInToday}) {
  final [h, m] = time.split(':').map(int.parse).toList();
  return [
    for (var i = 0; i < _days; i++)
      if (DateTime(now.year, now.month, now.day + i, h, m) case final t when t.isAfter(now) && !(i == 0 && checkedInToday)) t,
  ];
}

/// Notifications held by Android, so they appear with the app closed and after a restart.
class Reminders {
  final _plugin = FlutterLocalNotificationsPlugin();
  late final _ready = _plugin.initialize(settings: const InitializationSettings(android: AndroidInitializationSettings('ic_notification')));

  /// Asks for permission. False when the person says no.
  Future<bool> allow() async {
    await _ready;
    return await _plugin.resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>()?.requestNotificationsPermission() ?? false;
  }

  Future<void> replace(List<DateTime> times) async {
    await _ready;
    await _plugin.cancelAll();
    for (final (i, t) in times.indexed) {
      await _plugin.zonedSchedule(
        id: i,
        title: reminderText,
        scheduledDate: tz.TZDateTime.from(t, tz.UTC),
        notificationDetails: const NotificationDetails(android: AndroidNotificationDetails('checkin', 'Check-in reminders', importance: Importance.defaultImportance)),
        androidScheduleMode: AndroidScheduleMode.inexactAllowWhileIdle,
      );
    }
  }
}
