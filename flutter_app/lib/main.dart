import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/semantics.dart';
import 'package:material_ui/material_ui.dart';

import 'patient/app.dart';
import 'patient/local.dart';
import 'patient/platform.dart';
import 'patient/session.dart';

/// Android: the default reaches a server on the USB-connected laptop, after `adb reverse tcp:3000 tcp:3000`.
/// In a browser the app always talks to the server that served it.
const _server = String.fromEnvironment('SERVER', defaultValue: 'http://localhost:3000');

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  if (kIsWeb) SemanticsBinding.instance.ensureSemantics(); // screen readers work without an opt-in step, as in the staff app
  await setUpPlatform();
  final session = await PatientSession.create(kIsWeb ? Uri.base.origin : _server, KeystoreVault());
  unawaited(clearExports());
  runApp(PatientApp(session));
  await session.load();
}
