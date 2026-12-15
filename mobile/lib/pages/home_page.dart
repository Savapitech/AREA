import 'package:material_ui/material_ui.dart';

import '../api/api_client.dart';
import '../api/models.dart';
import '../api/oauth_browser_auth.dart';
import '../l10n/app_localizations.dart';
import 'workflows_page.dart';
import 'services_page.dart';

class HomePage extends StatefulWidget {
  const HomePage({
    super.key,
    required this.user,
    required this.api,
    required this.onLogout,
    this.oauthAuthenticator,
  });

  final User user;
  final ApiClient api;
  final Future<void> Function() onLogout;
  final OAuthBrowserAuthenticator? oauthAuthenticator;

  @override
  State<HomePage> createState() => _HomePageState();
}

class _HomePageState extends State<HomePage> {
  int _selectedIndex = 0;

  @override
  Widget build(BuildContext context) {
    final t = AppLocalizations.of(context);

    return Column(
      children: [
        Expanded(
          child: IndexedStack(
            index: _selectedIndex,
            children: [
              WorkflowsScreen(api: widget.api),
              ServicesScreen(
                api: widget.api,
                oauthAuthenticator: widget.oauthAuthenticator,
              ),
              _AccountView(user: widget.user, onLogout: widget.onLogout),
            ],
          ),
        ),
        NavigationBar(
          selectedIndex: _selectedIndex,
          onDestinationSelected: (index) {
            setState(() => _selectedIndex = index);
          },
          destinations: [
            NavigationDestination(
              icon: const Icon(Icons.account_tree_outlined),
              selectedIcon: const Icon(Icons.account_tree),
              label: t.workflowsTitle,
            ),
            NavigationDestination(
              icon: const Icon(Icons.extension_outlined),
              selectedIcon: const Icon(Icons.extension),
              label: t.servicesTab,
            ),
            NavigationDestination(
              icon: const Icon(Icons.person_outline),
              selectedIcon: const Icon(Icons.person),
              label: t.accountTab,
            ),
          ],
        ),
      ],
    );
  }
}

class _AccountView extends StatelessWidget {
  const _AccountView({required this.user, required this.onLogout});

  final User user;
  final Future<void> Function() onLogout;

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
                t.homeTitle,
                textAlign: TextAlign.center,
                style: theme.textTheme.headlineMedium?.copyWith(
                  fontWeight: FontWeight.bold,
                ),
              ),
              const SizedBox(height: 16),
              Text(
                t.loggedInAs(user.email),
                textAlign: TextAlign.center,
                style: theme.textTheme.bodyLarge,
              ),
              const SizedBox(height: 24),
              SizedBox(
                height: 48,
                child: OutlinedButton(
                  onPressed: onLogout,
                  child: Text(t.logout),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
