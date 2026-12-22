import 'package:material_ui/material_ui.dart';

import 'shared.dart';
import 'theme.dart';
import 'ui.dart';

/// Always reachable, including offline and signed out (N01). No AI, no network, no person on duty needed.
class HelpPage extends StatelessWidget {
  const HelpPage({super.key, this.trusted});

  /// The patient's own trusted person, when they have set one.
  final Widget? trusted;
  @override
  Widget build(BuildContext context) => AppPage(title: 'Help', children: [
        SectionCard(title: "If you're in danger or thinking about harming yourself", color: Palette.errBg, children: [
          const Text.rich(TextSpan(text: 'Please contact a person now. ', children: [
            TextSpan(text: 'This app is not monitored', style: TextStyle(fontWeight: FontWeight.w700)),
            TextSpan(text: ' and nobody here can respond in an emergency.'),
          ])),
          const SizedBox(height: 8),
          ?trusted,
          const HelpLineList(),
        ]),
        const SectionCard(title: 'Other things that can help', children: [
          Text("• Tell someone you trust how you're feeling: a friend, family member, teacher or colleague."),
          SizedBox(height: 6),
          Text('• If you can, go to the nearest hospital emergency department.'),
          SizedBox(height: 6),
          Text('• Try slow breathing for a minute: in for four counts, out for six.'),
        ]),
        Muted('Numbers last checked $helpLastVerified. This page works offline.'),
        const Muted(disclaimer, small: true),
      ]);
}

class HelpButton extends StatelessWidget {
  const HelpButton({super.key, this.trusted});
  final Widget? trusted;
  @override
  Widget build(BuildContext context) => FilledButton(
        style: FilledButton.styleFrom(backgroundColor: Palette.help, padding: const EdgeInsets.symmetric(horizontal: 16)),
        onPressed: () => push(context, HelpPage(trusted: trusted)),
        child: Semantics(label: 'Help: who to contact now', excludeSemantics: true, child: const Text('Help')),
      );
}

const disclaimer =
    'Mindful is an academic demo with synthetic data. It is not a medical service and nobody monitors it. In an emergency call 112; for mental-health support call Tele-MANAS 14416.';
