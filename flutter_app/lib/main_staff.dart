import 'package:flutter/semantics.dart';
import 'package:material_ui/material_ui.dart';

import 'core/api.dart';
import 'staff/app.dart';
import 'staff/session.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  SemanticsBinding.instance.ensureSemantics(); // screen readers work without an opt-in step
  final session = StaffSession(Api(Uri.base.origin));
  runApp(StaffApp(session));
  await session.load();
}
