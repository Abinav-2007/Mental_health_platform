// Sign-in, registration and data rights: the same on both apps.
import 'package:material_ui/material_ui.dart';

import 'remote.dart';
import 'session.dart';
import 'shared.dart';
import 'theme.dart';
import 'ui.dart';

const roleTypes = {
  'psychiatrist': 'Psychiatrist (medical doctor; NMC or State Medical Council)',
  'clinical_psychologist': 'Clinical psychologist (RCI)',
  'counsellor': 'Counsellor (credentials vary)',
};

class LoginPage extends StatefulWidget {
  const LoginPage({super.key, required this.demoAccounts, required this.registerAs});
  final Map<String, String> demoAccounts;

  /// 'user' or 'professional': who may register from this app.
  final String registerAs;
  @override
  State<LoginPage> createState() => _LoginPageState();
}

class _LoginPageState extends State<LoginPage> with ServerActions {
  final _email = TextEditingController(), _password = TextEditingController();

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final s = Session.of(context);
    await act(() async {
      await s.api.call('/auth/login', method: 'POST', body: {'email': _email.text, 'password': _password.text});
      await s.signedIn();
    });
  }

  @override
  Widget build(BuildContext context) => PageBody(maxWidth: 440, children: [
        const SizedBox(height: 24),
        const Icon(Icons.spa_outlined, size: 56, color: Palette.brand),
        const SizedBox(height: 8),
        Semantics(header: true, child: Text('Sign in', textAlign: TextAlign.center, style: Theme.of(context).textTheme.headlineSmall)),
        const SizedBox(height: 16),
        ...messages,
        SectionCard(children: [
          AutofillGroup(
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Field('Email', _email, error: error?.field('email'), keyboard: TextInputType.emailAddress, autofill: AutofillHints.username),
              Field('Password', _password, error: error?.field('password'), obscure: true, autofill: AutofillHints.password, onSubmit: _submit),
            ]),
          ),
          const SizedBox(height: 8),
          FilledButton(onPressed: busy ? null : _submit, child: Text(busy ? 'Signing in…' : 'Sign in')),
          TextButton(onPressed: () => push(context, RegisterPage(role: widget.registerAs)), child: const Text('New here? Create a demo account')),
        ]),
        SectionCard(children: [
          ExpansionTile(
            title: const Text('Demo accounts (synthetic)'),
            tilePadding: EdgeInsets.zero,
            shape: const Border(),
            expandedCrossAxisAlignment: CrossAxisAlignment.start,
            children: [for (final a in widget.demoAccounts.entries) Text('${a.key}: ${a.value}')],
          ),
        ]),
      ]);
}

class RegisterPage extends StatefulWidget {
  const RegisterPage({super.key, required this.role});
  final String role;
  @override
  State<RegisterPage> createState() => _RegisterPageState();
}

class _RegisterPageState extends State<RegisterPage> with ServerActions {
  final _name = TextEditingController(), _email = TextEditingController(), _password = TextEditingController();
  final _registration = TextEditingController(), _bio = TextEditingController();
  String _roleType = 'counsellor';
  bool _adult = false;

  @override
  void dispose() {
    for (final c in [_name, _email, _password, _registration, _bio]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _submit() async {
    final s = Session.of(context);
    final nav = Navigator.of(context);
    final ok = await act(() async {
      await s.api.call('/auth/register', method: 'POST', body: {
        'email': _email.text,
        'password': _password.text,
        'display_name': _name.text,
        'adult': _adult,
        'role': widget.role,
        if (widget.role == 'professional') 'pro': {'role_type': _roleType, 'registration_no': _registration.text, 'bio': _bio.text},
      });
      await s.signedIn();
    });
    if (ok) nav.popUntil((r) => r.isFirst);
  }

  @override
  Widget build(BuildContext context) {
    final pro = widget.role == 'professional';
    return AppPage(title: pro ? 'Create a professional account' : 'Create a demo account', children: [
      const AlertBox("This is a demo with synthetic data. Please don't enter real personal information.", kind: Kind.warn),
      ...messages,
      SectionCard(children: [
        Field('Name to show', _name, error: error?.field('display_name'), maxLength: 60),
        Field('Email', _email, error: error?.field('email'), keyboard: TextInputType.emailAddress, autofill: AutofillHints.email),
        Field('Password', _password, error: error?.field('password'), hint: 'At least 10 characters.', obscure: true, autofill: AutofillHints.newPassword),
        if (pro) ...[
          const Muted('An admin checks your registration before clients can find you.', small: true),
          Select('Professional role', value: _roleType, options: roleTypes, onChanged: (v) => setState(() => _roleType = v)),
          Field('Registration number', _registration, error: error?.field('pro.registration_no') ?? error?.field('registration_no') ?? error?.field('pro'), maxLength: 40),
          Field('Short bio', _bio, lines: 3, maxLength: 600),
        ],
        Check('I am 18 or older', _adult, (v) => setState(() => _adult = v), error: error?.field('adult')),
        const SizedBox(height: 8),
        FilledButton(onPressed: busy ? null : _submit, child: Text(busy ? 'Creating…' : 'Create account')),
      ]),
    ]);
  }
}

class DataRequestsCard extends StatefulWidget {
  const DataRequestsCard({super.key});
  @override
  State<DataRequestsCard> createState() => _DataRequestsCardState();
}

class _DataRequestsCardState extends State<DataRequestsCard> with ServerActions {
  final _note = TextEditingController();
  String _type = 'correction';
  int _version = 0;

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => SectionCard(title: 'Data requests and grievances', children: [
        ...messages,
        Select('Request type', value: _type, options: const {
          'access': 'Access: tell me what you hold',
          'correction': 'Correction of my data',
          'deletion': 'Deletion help',
          'grievance': 'Grievance or complaint',
        }, onChanged: (v) => setState(() => _type = v)),
        Field('Details (the admin team will read this note)', _note, lines: 3, maxLength: 1000, error: error?.field('note')),
        Align(
          alignment: Alignment.centerLeft,
          child: OutlinedButton(
            onPressed: busy
                ? null
                : () => act(() async {
                      await Session.of(context).api.call('/data-requests', method: 'POST', body: {'type': _type, 'note': _note.text});
                      _note.clear();
                      _version++;
                    }, ok: 'Request sent to the admin team.'),
            child: const Text('Send request'),
          ),
        ),
        Remote('/data-requests', version: _version, offline: 'Your earlier requests need a connection.', builder: (context, d, _) => [
          for (final r in d['requests'])
            Wrapped([
              Text('${fmtDate(r['created_at'])} · ${r['type']}'),
              StatusBadge((r['status'] as String).replaceAll('_', ' '), kind: r['status'] == 'resolved' ? Kind.good : Kind.neutral),
              if (r['resolution_note'] != null) Text(r['resolution_note']),
            ]),
        ]),
      ]);
}

class DeleteAccountCard extends StatelessWidget {
  const DeleteAccountCard({super.key});
  @override
  Widget build(BuildContext context) => SectionCard(title: 'Delete account', children: [
        const Text('Deletes your account and everything derived from it: journal, check-ins, reflections, About me, chat, sessions, remarks and share packs.'),
        const SizedBox(height: 10),
        Align(
          alignment: Alignment.centerLeft,
          child: OutlinedButton(style: dangerStyle, onPressed: () => showAppDialog<void>(context, 'Delete your account?', (_) => const [_DeleteForm()]), child: const Text('Delete my account')),
        ),
      ]);
}

class _DeleteForm extends StatefulWidget {
  const _DeleteForm();
  @override
  State<_DeleteForm> createState() => _DeleteFormState();
}

class _DeleteFormState extends State<_DeleteForm> with ServerActions {
  final _password = TextEditingController(), _confirm = TextEditingController();

  @override
  void dispose() {
    _password.dispose();
    _confirm.dispose();
    super.dispose();
  }

  Future<void> _delete() async {
    final s = Session.of(context);
    final nav = Navigator.of(context);
    final messenger = ScaffoldMessenger.of(context);
    await act(() async {
      final r = await s.api.call('/account', method: 'DELETE', body: {'password': _password.text, 'confirm': _confirm.text});
      nav.popUntil((r) => r.isFirst);
      messenger.showSnackBar(SnackBar(content: Text('Account deleted. ${r['disclosure']}'), duration: const Duration(seconds: 8)));
      await s.signOut();
    });
  }

  @override
  Widget build(BuildContext context) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        const Text('This cannot be undone. Export your data first if you want a copy. Share packs a professional already viewed cannot be un-seen.'),
        const Muted('Copies inside database backups made before deletion remain until those backups are rotated out.', small: true),
        ...messages,
        Field('Your password', _password, obscure: true, error: error?.field('password')),
        Field('Type DELETE to confirm', _confirm, error: error?.field('confirm'), keyboard: TextInputType.visiblePassword),
        Wrapped([
          OutlinedButton(style: dangerStyle, onPressed: busy ? null : _delete, child: const Text('Delete permanently')),
          TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel')),
        ]),
      ]);
}
