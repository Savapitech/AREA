import 'package:material_ui/material_ui.dart';

import '../l10n/app_localizations.dart';

class TopBarActions extends StatelessWidget {
  const TopBarActions({
    super.key,
    required this.serverUrl,
    required this.onServerUrlChanged,
    required this.onToggleLanguage,
  });

  final String serverUrl;
  final ValueChanged<String> onServerUrlChanged;
  final VoidCallback onToggleLanguage;

  Future<void> _openServerDialog(BuildContext context) async {
    final t = AppLocalizations.of(context);
    final controller = TextEditingController(text: serverUrl);

    final result = await showDialog<String>(
      context: context,
      builder: (dialogContext) {
        return AlertDialog(
          title: Text(t.serverSettingsTitle),
          content: TextField(
            controller: controller,
            keyboardType: TextInputType.url,
            autocorrect: false,
            decoration: InputDecoration(
              labelText: t.serverUrlLabel,
              hintText: 'http://10.0.2.2:4242',
              border: const OutlineInputBorder(),
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(dialogContext).pop(),
              child: Text(t.cancel),
            ),
            FilledButton(
              onPressed: () =>
                  Navigator.of(dialogContext).pop(controller.text.trim()),
              child: Text(t.save),
            ),
          ],
        );
      },
    );

    if (result != null && result.isNotEmpty) {
      onServerUrlChanged(result);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = AppLocalizations.of(context);
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        IconButton(
          icon: const Icon(Icons.dns_outlined),
          tooltip: t.serverSettingsTitle,
          onPressed: () => _openServerDialog(context),
        ),
        TextButton(
          onPressed: onToggleLanguage,
          child: Text(t.switchLanguageLabel),
        ),
        const SizedBox(width: 8),
      ],
    );
  }
}
