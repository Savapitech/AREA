import 'package:material_ui/material_ui.dart';

import '../l10n/app_localizations.dart';

class CheckEmailPage extends StatelessWidget {
  const CheckEmailPage({
    super.key,
    required this.email,
    required this.onBackToLogin,
  });

  final String? email;
  final VoidCallback onBackToLogin;

  @override
  Widget build(BuildContext context) {
    final t = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final hasEmail = email != null && email!.isNotEmpty;

    return Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 400),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Icon(
                Icons.mark_email_read_outlined,
                size: 56,
                color: theme.colorScheme.primary,
              ),
              const SizedBox(height: 16),
              Text(
                t.checkEmailTitle,
                textAlign: TextAlign.center,
                style: theme.textTheme.headlineMedium?.copyWith(
                  fontWeight: FontWeight.bold,
                ),
              ),
              const SizedBox(height: 16),
              Text(
                hasEmail
                    ? t.checkEmailMessageWithEmail(email!)
                    : t.checkEmailMessage,
                textAlign: TextAlign.center,
                style: theme.textTheme.bodyLarge,
              ),
              const SizedBox(height: 24),
              SizedBox(
                height: 48,
                child: OutlinedButton(
                  onPressed: onBackToLogin,
                  child: Text(t.checkEmailBackToLogin),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
