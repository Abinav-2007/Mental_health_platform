import 'dart:async';

import 'package:material_ui/material_ui.dart';

import 'patient/app.dart';
import 'patient/local.dart';
import 'patient/session.dart';
import 'patient/settings.dart';

/// The default reaches a server on the USB-connected laptop, after `adb reverse tcp:3000 tcp:3000`.
const _server = String.fromEnvironment('SERVER', defaultValue: 'http://localhost:3000');

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final session = await PatientSession.create(_server, KeystoreVault());
  unawaited(clearExports());
  runApp(PatientApp(session));
  await session.load();
}
