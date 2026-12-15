import 'package:material_ui/material_ui.dart';

import '../api/api_client.dart';
import '../api/models.dart';
import '../api/oauth_browser_auth.dart';
import '../controllers/services_controller.dart';
import '../l10n/app_localizations.dart';

class ServicesScreen extends StatefulWidget {
  const ServicesScreen({
    super.key,
    required this.api,
    this.onConnectService,
    this.oauthAuthenticator,
  });

  final ApiClient api;
  final Future<void> Function(String service)? onConnectService;
  final OAuthBrowserAuthenticator? oauthAuthenticator;

  @override
  State<ServicesScreen> createState() => _ServicesScreenState();
}

class _ServicesScreenState extends State<ServicesScreen> {
  late final ServicesController _controller;

  @override
  void initState() {
    super.initState();
    _controller = ServicesController(
      widget.api,
      oauthAuthenticator: widget.oauthAuthenticator,
    )..loadServices();
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  Future<void> _handleConnect(String service) async {
    if (widget.onConnectService != null) {
      await widget.onConnectService!(service);
      if (mounted) {
        await _controller.refresh();
      }
      return;
    }

    final result = await _controller.connectService(service);
    if (!mounted) return;

    final t = AppLocalizations.of(context);
    switch (result) {
      case ServiceConnectResult.connected:
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(t.serviceConnectSuccess(_formatServiceName(service))),
          ),
        );
      case ServiceConnectResult.failed:
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(t.serviceConnectError)));
      case ServiceConnectResult.cancelled:
        break;
    }
  }

  Future<void> _handleDisconnect(ServiceConnection item) async {
    final t = AppLocalizations.of(context);
    final displayName = _formatServiceName(item.service);

    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Text(t.serviceDisconnectTitle),
        content: Text(t.serviceDisconnectConfirm(displayName)),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: Text(t.cancel),
          ),
          FilledButton(
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: Text(t.serviceDisconnect),
          ),
        ],
      ),
    );

    if (confirmed != true || !mounted) return;

    final ok = await _controller.disconnectService(item.service);
    if (!ok && mounted) {
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(t.serviceDisconnectError)));
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = AppLocalizations.of(context);
    final theme = Theme.of(context);

    return ListenableBuilder(
      listenable: _controller,
      builder: (context, _) {
        if (_controller.isLoading && _controller.services.isEmpty) {
          return const Center(child: CircularProgressIndicator());
        }

        if (_controller.error != null && _controller.services.isEmpty) {
          return Center(
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(
                    Icons.cloud_off_outlined,
                    size: 48,
                    color: theme.colorScheme.error,
                  ),
                  const SizedBox(height: 12),
                  Text(
                    t.servicesLoadError,
                    textAlign: TextAlign.center,
                    style: theme.textTheme.titleMedium,
                  ),
                  const SizedBox(height: 16),
                  FilledButton(
                    onPressed: _controller.loadServices,
                    child: Text(t.retry),
                  ),
                ],
              ),
            ),
          );
        }

        final services = _controller.services;
        if (services.isEmpty) {
          return RefreshIndicator(
            onRefresh: _controller.refresh,
            child: ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.all(24),
              children: [
                const SizedBox(height: 80),
                Icon(
                  Icons.extension_outlined,
                  size: 48,
                  color: theme.colorScheme.onSurfaceVariant,
                ),
                const SizedBox(height: 12),
                Text(
                  t.servicesEmptyTitle,
                  textAlign: TextAlign.center,
                  style: theme.textTheme.titleMedium,
                ),
                const SizedBox(height: 8),
                Text(
                  t.servicesEmptySubtitle,
                  textAlign: TextAlign.center,
                  style: theme.textTheme.bodyMedium?.copyWith(
                    color: theme.colorScheme.onSurfaceVariant,
                  ),
                ),
              ],
            ),
          );
        }

        return RefreshIndicator(
          onRefresh: _controller.refresh,
          child: ListView.separated(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.all(16),
            itemCount: services.length,
            separatorBuilder: (_, _) => const SizedBox(height: 12),
            itemBuilder: (context, index) {
              final item = services[index];
              return _ServiceTile(
                item: item,
                isPending: _controller.isPending(item.service),
                onConnect: () => _handleConnect(item.service),
                onDisconnect: () => _handleDisconnect(item),
              );
            },
          ),
        );
      },
    );
  }
}

class _ServiceTile extends StatelessWidget {
  const _ServiceTile({
    required this.item,
    required this.isPending,
    required this.onConnect,
    required this.onDisconnect,
  });

  final ServiceConnection item;
  final bool isPending;
  final VoidCallback onConnect;
  final VoidCallback onDisconnect;

  @override
  Widget build(BuildContext context) {
    final t = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final colors = theme.colorScheme;

    final String statusLabel;
    final Color badgeBg;
    final Color badgeFg;

    if (!item.available) {
      statusLabel = t.serviceStatusUnavailable;
      badgeBg = colors.surfaceContainerHighest;
      badgeFg = colors.onSurfaceVariant;
    } else if (item.reconnectRequired) {
      statusLabel = t.serviceStatusReconnectRequired;
      badgeBg = colors.errorContainer;
      badgeFg = colors.onErrorContainer;
    } else if (item.connected) {
      statusLabel = t.serviceStatusConnected;
      badgeBg = colors.primaryContainer;
      badgeFg = colors.onPrimaryContainer;
    } else {
      statusLabel = t.serviceStatusDisconnected;
      badgeBg = colors.surfaceContainerHighest;
      badgeFg = colors.onSurfaceVariant;
    }

    return Card(
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Row(
          children: [
            CircleAvatar(
              backgroundColor: colors.secondaryContainer,
              foregroundColor: colors.onSecondaryContainer,
              child: Icon(_serviceIcon(item.service)),
            ),
            const SizedBox(width: 16),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    _formatServiceName(item.service),
                    style: theme.textTheme.titleMedium?.copyWith(
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 4,
                    ),
                    decoration: BoxDecoration(
                      color: badgeBg,
                      borderRadius: BorderRadius.circular(999),
                    ),
                    child: Text(
                      statusLabel,
                      style: theme.textTheme.labelSmall?.copyWith(
                        color: badgeFg,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(width: 12),
            if (isPending)
              const SizedBox(
                width: 24,
                height: 24,
                child: CircularProgressIndicator(strokeWidth: 2),
              )
            else if (!item.available)
              OutlinedButton(onPressed: null, child: Text(t.serviceConnect))
            else if (item.reconnectRequired)
              FilledButton(
                onPressed: onConnect,
                child: Text(t.serviceReconnect),
              )
            else if (item.connected)
              OutlinedButton(
                onPressed: onDisconnect,
                child: Text(t.serviceDisconnect),
              )
            else
              FilledButton(onPressed: onConnect, child: Text(t.serviceConnect)),
          ],
        ),
      ),
    );
  }
}

String _formatServiceName(String raw) {
  switch (raw.toLowerCase()) {
    case 'github':
      return 'GitHub';
    case 'discord':
      return 'Discord';
    case 'google':
      return 'Google';
    case 'spotify':
      return 'Spotify';
    default:
      if (raw.isEmpty) return raw;
      return raw[0].toUpperCase() + raw.substring(1);
  }
}

IconData _serviceIcon(String raw) {
  switch (raw.toLowerCase()) {
    case 'github':
      return Icons.code;
    case 'discord':
      return Icons.forum_outlined;
    case 'google':
      return Icons.mail_outline;
    case 'spotify':
      return Icons.music_note_outlined;
    default:
      return Icons.extension_outlined;
  }
}
