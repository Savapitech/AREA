import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../l10n/app_localizations.dart';
import 'service_logo.dart';

class WorkflowCarouselCard extends StatelessWidget {
  const WorkflowCarouselCard({
    super.key,
    required this.workflow,
    required this.isFocused,
    required this.onToggle,
    this.onTap,
    this.onEdit,
    this.onDelete,
  });

  final Workflow workflow;
  final bool isFocused;
  final ValueChanged<bool> onToggle;
  final VoidCallback? onTap;
  final VoidCallback? onEdit;
  final VoidCallback? onDelete;

  @override
  Widget build(BuildContext context) {
    final t = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;

    final accent = workflow.enabled ? colorScheme.primary : colorScheme.outline;

    return Card(
      elevation: isFocused ? 6 : 1,
      clipBehavior: Clip.antiAlias,
      shadowColor: colorScheme.primary.withValues(alpha: 0.2),
      margin: const EdgeInsets.symmetric(horizontal: 8, vertical: 12),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(24),
        side: BorderSide(
          width: isFocused ? 1.5 : 1,
          color: workflow.enabled
              ? colorScheme.primary.withValues(alpha: isFocused ? 0.6 : 0.25)
              : colorScheme.outlineVariant,
        ),
      ),
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 4,
                  ),
                  decoration: BoxDecoration(
                    color: accent.withValues(alpha: 0.14),
                    borderRadius: BorderRadius.circular(999),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Container(
                        width: 8,
                        height: 8,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          color: accent,
                        ),
                      ),
                      const SizedBox(width: 6),
                      Text(
                        workflow.enabled
                            ? t.workflowStatusActive
                            : t.workflowStatusInactive,
                        style: theme.textTheme.labelMedium?.copyWith(
                          color: accent,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ],
                  ),
                ),
                const Spacer(),
                if (onEdit != null)
                  IconButton(
                    icon: const Icon(Icons.edit_outlined),
                    tooltip: t.builderEditTooltip,
                    onPressed: onEdit,
                  ),
                if (onDelete != null)
                  IconButton(
                    icon: Icon(Icons.delete_outline, color: colorScheme.error),
                    tooltip: t.delete,
                    onPressed: onDelete,
                  ),
              ],
            ),
            const SizedBox(height: 16),
            Text(
              workflow.name,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: theme.textTheme.headlineSmall?.copyWith(
                fontWeight: FontWeight.bold,
              ),
            ),
            if (workflow.description != null &&
                workflow.description!.isNotEmpty) ...[
              const SizedBox(height: 8),
              Text(
                workflow.description!,
                maxLines: 3,
                overflow: TextOverflow.ellipsis,
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: colorScheme.onSurfaceVariant,
                ),
              ),
            ],
            const SizedBox(height: 16),
            if (workflow.services.isNotEmpty)
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: workflow.services
                    .map(
                      (service) => Chip(
                        label: Text(formatServiceDisplayName(service)),
                        avatar: ServiceLogo(service: service, size: 16),
                        visualDensity: VisualDensity.compact,
                      ),
                    )
                    .toList(),
              )
            else
              Text(
                t.workflowNoServices,
                style: theme.textTheme.bodySmall?.copyWith(
                  color: colorScheme.onSurfaceVariant,
                ),
              ),
            const Spacer(),
            const Divider(),
            const SizedBox(height: 8),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  workflow.enabled
                      ? t.workflowStatusActive
                      : t.workflowStatusInactive,
                  style: theme.textTheme.titleSmall?.copyWith(
                    fontWeight: FontWeight.w600,
                  ),
                ),
                Semantics(
                  label: t.workflowToggleSemantics(workflow.name),
                  child: Switch(value: workflow.enabled, onChanged: onToggle),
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
