import 'package:material_ui/material_ui.dart';

import '../api/api_client.dart';
import '../l10n/app_localizations.dart';
import '../widgets/service_logo.dart';

class GoogleLoginException implements Exception {
  const GoogleLoginException(this.code);

  final String code;

  @override
  String toString() => 'GoogleLoginException($code)';
}

class LoginPage extends StatefulWidget {
  const LoginPage({
    super.key,
    required this.onLogin,
    required this.onGoToRegister,
    this.onGoogleLogin,
  });

  final Future<void> Function(String email, String password) onLogin;
  final Future<void> Function()? onGoogleLogin;
  final VoidCallback onGoToRegister;

  @override
  State<LoginPage> createState() => _LoginPageState();
}

class _LoginPageState extends State<LoginPage> {
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();
  String? _error;
  bool _loading = false;
  bool _googleLoading = false;

  bool get _isBusy => _loading || _googleLoading;

  @override
  void dispose() {
    _emailController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final t = AppLocalizations.of(context);
    final email = _emailController.text.trim();
    final password = _passwordController.text;

    if (email.isEmpty || password.isEmpty) {
      setState(() => _error = t.errorInvalidData);
      return;
    }

    setState(() {
      _error = null;
      _loading = true;
    });

    try {
      await widget.onLogin(email, password);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        if (e.statusCode == 401 || e.statusCode == 400) {
          _error = t.errorInvalidCredentials;
        } else {
          _error = t.errorUnknown;
        }
      });
    } catch (_) {
      if (!mounted) return;
      setState(() => _error = t.errorNetwork);
    } finally {
      if (mounted) {
        setState(() => _loading = false);
      }
    }
  }

  Future<void> _submitGoogle() async {
    final handler = widget.onGoogleLogin;
    if (handler == null || _isBusy) return;

    final t = AppLocalizations.of(context);
    setState(() {
      _error = null;
      _googleLoading = true;
    });

    try {
      await handler();
    } on GoogleLoginException catch (e) {
      if (!mounted) return;
      setState(() {
        _error = switch (e.code) {
          'cancelled' => t.errorGoogleLoginCancelled,
          'conflict' => t.errorGoogleLoginConflict,
          'unavailable' => t.errorGoogleLoginUnavailable,
          _ => t.errorGoogleLoginFailed,
        };
      });
    } on ApiException {
      if (!mounted) return;
      setState(() => _error = t.errorGoogleLoginFailed);
    } catch (_) {
      if (!mounted) return;
      setState(() => _error = t.errorNetwork);
    } finally {
      if (mounted) {
        setState(() => _googleLoading = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = AppLocalizations.of(context);
    final theme = Theme.of(context);

    return Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 400),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                t.loginTitle,
                style: theme.textTheme.headlineMedium?.copyWith(
                  fontWeight: FontWeight.bold,
                ),
              ),
              const SizedBox(height: 24),
              TextField(
                controller: _emailController,
                keyboardType: TextInputType.emailAddress,
                autocorrect: false,
                autofillHints: const [AutofillHints.email],
                textInputAction: TextInputAction.next,
                decoration: InputDecoration(
                  labelText: t.loginEmail,
                  border: const OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 16),
              TextField(
                controller: _passwordController,
                obscureText: true,
                autofillHints: const [AutofillHints.password],
                textInputAction: TextInputAction.done,
                onSubmitted: (_) => _isBusy ? null : _submit(),
                decoration: InputDecoration(
                  labelText: t.loginPassword,
                  border: const OutlineInputBorder(),
                ),
              ),
              if (_error != null) ...[
                const SizedBox(height: 16),
                Semantics(
                  liveRegion: true,
                  child: Text(
                    _error!,
                    style: TextStyle(color: theme.colorScheme.error),
                  ),
                ),
              ],
              const SizedBox(height: 24),
              SizedBox(
                height: 48,
                child: FilledButton(
                  onPressed: _isBusy ? null : _submit,
                  child: Text(_loading ? t.loginSubmitting : t.loginSubmit),
                ),
              ),
              if (widget.onGoogleLogin != null) ...[
                const SizedBox(height: 16),
                Row(
                  children: [
                    const Expanded(child: Divider()),
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 12),
                      child: Text(
                        t.loginOr,
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: theme.colorScheme.onSurfaceVariant,
                        ),
                      ),
                    ),
                    const Expanded(child: Divider()),
                  ],
                ),
                const SizedBox(height: 16),
                SizedBox(
                  height: 48,
                  child: OutlinedButton.icon(
                    onPressed: _isBusy ? null : _submitGoogle,
                    icon: const ServiceLogo(service: 'google', size: 18),
                    label: Text(
                      _googleLoading
                          ? t.loginWithGoogleLoading
                          : t.loginWithGoogle,
                    ),
                  ),
                ),
              ],
              const SizedBox(height: 16),
              Wrap(
                alignment: WrapAlignment.center,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  Text('${t.loginNoAccount} '),
                  TextButton(
                    onPressed: _isBusy ? null : widget.onGoToRegister,
                    child: Text(t.loginRegisterLink),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}