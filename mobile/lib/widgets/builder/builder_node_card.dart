import 'package:material_ui/material_ui.dart';

import '../../api/models.dart';
import '../../l10n/app_localizations.dart';
import '../service_logo.dart';
import 'builder_helpers.dart';

class BuilderNodeCard extends StatelessWidget {
  const BuilderNodeCard({
    super.key,
    required this.node,
    required this.onTap,
    this.operation,
    this.hasError = false,
    this.onMoveUp,
    this.onMoveDown,
    this.onDelete,
  });

  final WorkflowNode node;
  final CatalogueOperation? operation;
  final VoidCallback onTap;
  final bool hasError;
  final VoidCallback? onMoveUp;
  final VoidCallback? onMoveDown;
  final VoidCallback? onDelete;

  @override
  Widget build(BuildContext context) {
    final t = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final colors = theme.colorScheme;

    final badgeColors = _badgeColors(colors, node.type);
    final configured = node.isConfigured;
    final configSummary = _buildConfigSummary(node.config);

    final borderColor = hasError
        ? colors.error
        : (configured ? colors.outlineVariant : colors.outline);
    final borderWidth = hasError ? 2.0 : 1.0;

    return Card(
      elevation: 0,
      clipBehavior: Clip.antiAlias,
      margin: EdgeInsets.zero,
      color: hasError ? colors.errorContainer : colors.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(color: borderColor, width: borderWidth),
      ),
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(14, 12, 8, 12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 8,
                      vertical: 4,
                    ),
                    decoration: BoxDecoration(
                      color: badgeColors.$1,
                      borderRadius: BorderRadius.circular(999),
                      border: node.type == WorkflowNodeType.reaction
                          ? Border.all(color: colors.outlineVariant)
                          : null,
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(
                          nodeKindIcon(node.type),
                          size: 13,
                          color: badgeColors.$2,
                        ),
                        const SizedBox(width: 4),
                        Text(
                          nodeKindLabel(t, node.type),
                          style: theme.textTheme.labelSmall?.copyWith(
                            color: badgeColors.$2,
                            fontWeight: FontWeight.w700,
                            letterSpacing: 0.4,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      node.name,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.labelMedium?.copyWith(
                        color: colors.onSurfaceVariant,
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                  ),
                  if (onMoveUp != null)
                    IconButton(
                      icon: const Icon(Icons.arrow_upward, size: 20),
                      tooltip: t.builderMoveUpTooltip,
                      onPressed: onMoveUp,
                    ),
                  if (onMoveDown != null)
                    IconButton(
                      icon: const Icon(Icons.arrow_downward, size: 20),
                      tooltip: t.builderMoveDownTooltip,
                      onPressed: onMoveDown,
                    ),
                  if (onDelete != null)
                    IconButton(
                      icon: Icon(
                        Icons.delete_outline,
                        size: 20,
                        color: colors.error,
                      ),
                      tooltip: t.builderRemoveStepTooltip,
                      onPressed: onDelete,
                    ),
                ],
              ),
              const SizedBox(height: 10),
              Padding(
                padding: const EdgeInsets.only(right: 6),
                child: Row(
                  children: [
                    if (configured)
                      ServiceAvatar(service: node.service, radius: 20)
                    else
                      CircleAvatar(
                        radius: 20,
                        backgroundColor: colors.surfaceContainerHighest,
                        foregroundColor: colors.onSurface,
                        child: Icon(nodeKindIcon(node.type), size: 20),
                      ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            configured
                                ? formatOperationName(node.operation)
                                : unconfiguredStepPrompt(t, node.type),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: theme.textTheme.titleMedium?.copyWith(
                              fontWeight: FontWeight.w600,
                              color: colors.onSurface,
                            ),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            configured
                                ? formatServiceName(node.service)
                                : t.builderStepTapToConfigure,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: theme.textTheme.bodySmall?.copyWith(
                              color: colors.onSurfaceVariant,
                            ),
                          ),
                        ],
                      ),
                    ),
                    if (!configured)
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 4,
                        ),
                        decoration: BoxDecoration(
                          color: colors.surfaceContainerHighest,
                          borderRadius: BorderRadius.circular(999),
                        ),
                        child: Text(
                          t.builderStepNotConfigured,
                          style: theme.textTheme.labelSmall?.copyWith(
                            color: colors.onSurface,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      )
                    else
                      Icon(Icons.chevron_right, color: colors.onSurfaceVariant),
                  ],
                ),
              ),
              if (configured && configSummary.isNotEmpty) ...[
                const SizedBox(height: 10),
                Padding(
                  padding: const EdgeInsets.only(right: 6),
                  child: Container(
                    width: double.infinity,
                    padding: const EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 8,
                    ),
                    decoration: BoxDecoration(
                      color: colors.surfaceContainerHighest,
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: Text(
                      configSummary,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: colors.onSurfaceVariant,
                      ),
                    ),
                  ),
                ),
              ] else if (configured &&
                  operation != null &&
                  operation!.description.isNotEmpty) ...[
                const SizedBox(height: 8),
                Padding(
                  padding: const EdgeInsets.only(right: 6),
                  child: Text(
                    operation!.description,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: colors.onSurfaceVariant,
                    ),
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  (Color, Color) _badgeColors(ColorScheme colors, WorkflowNodeType type) {
    return switch (type) {
      WorkflowNodeType.action => (colors.primary, colors.onPrimary),
      WorkflowNodeType.condition => (colors.secondary, colors.onSecondary),
      WorkflowNodeType.reaction => (
        colors.surfaceContainerHighest,
        colors.onSurface,
      ),
    };
  }

  String _buildConfigSummary(Map<String, dynamic> config) {
    if (config.isEmpty) return '';
    final entries = <String>[];
    for (final entry in config.entries) {
      final value = entry.value;
      if (value == null) continue;
      final str = value.toString().trim();
      if (str.isEmpty) continue;
      entries.add('${entry.key}: $str');
    }
    return entries.join(' • ');
  }
}
