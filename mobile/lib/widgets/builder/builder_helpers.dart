import 'package:material_ui/material_ui.dart';

import '../../api/models.dart';
import '../../l10n/app_localizations.dart';
import '../service_logo.dart';

String formatServiceName(String raw) => formatServiceDisplayName(raw);

String formatOperationName(String raw) {
  if (raw.isEmpty) return raw;
  final spaced = raw.replaceAll('_', ' ');
  return spaced[0].toUpperCase() + spaced.substring(1);
}

IconData serviceIcon(String raw) => fallbackServiceIcon(raw);

IconData nodeKindIcon(WorkflowNodeType type) {
  return switch (type) {
    WorkflowNodeType.action => Icons.bolt_outlined,
    WorkflowNodeType.condition => Icons.call_split,
    WorkflowNodeType.reaction => Icons.play_arrow_outlined,
  };
}

String nodeKindLabel(AppLocalizations t, WorkflowNodeType type) {
  return switch (type) {
    WorkflowNodeType.action => t.builderNodeKindAction,
    WorkflowNodeType.condition => t.builderNodeKindCondition,
    WorkflowNodeType.reaction => t.builderNodeKindReaction,
  };
}

String unconfiguredStepPrompt(AppLocalizations t, WorkflowNodeType type) {
  return switch (type) {
    WorkflowNodeType.action => t.builderStepConfigureAction,
    WorkflowNodeType.condition => t.builderStepConfigureCondition,
    WorkflowNodeType.reaction => t.builderStepConfigureReaction,
  };
}
