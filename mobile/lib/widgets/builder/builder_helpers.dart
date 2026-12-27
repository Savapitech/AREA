import 'package:material_ui/material_ui.dart';

import '../../api/models.dart';
import '../../l10n/app_localizations.dart';

String formatServiceName(String raw) {
  switch (raw.toLowerCase()) {
    case 'github':
      return 'GitHub';
    case 'discord':
      return 'Discord';
    case 'google':
      return 'Google';
    case 'gmail':
      return 'Gmail';
    case 'calendar':
    case 'google_calendar':
      return 'Google Calendar';
    case 'spotify':
      return 'Spotify';
    case 'notion':
      return 'Notion';
    case 'telegram':
      return 'Telegram';
    case 'todoist':
      return 'Todoist';
    case 'timer':
      return 'Timer';
    case 'logic':
    case 'core':
      return 'Core';
    default:
      if (raw.isEmpty) return raw;
      return raw
          .split('_')
          .where((part) => part.isNotEmpty)
          .map((part) => part[0].toUpperCase() + part.substring(1))
          .join(' ');
  }
}

String formatOperationName(String raw) {
  if (raw.isEmpty) return raw;
  final spaced = raw.replaceAll('_', ' ');
  return spaced[0].toUpperCase() + spaced.substring(1);
}

IconData serviceIcon(String raw) {
  switch (raw.toLowerCase()) {
    case 'github':
      return Icons.code;
    case 'discord':
      return Icons.forum_outlined;
    case 'google':
    case 'gmail':
      return Icons.mail_outline;
    case 'calendar':
    case 'google_calendar':
      return Icons.calendar_today_outlined;
    case 'spotify':
      return Icons.music_note_outlined;
    case 'notion':
      return Icons.description_outlined;
    case 'telegram':
      return Icons.send_outlined;
    case 'todoist':
      return Icons.check_box_outlined;
    case 'timer':
      return Icons.schedule_outlined;
    case 'logic':
    case 'core':
      return Icons.call_split;
    default:
      return Icons.extension_outlined;
  }
}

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
