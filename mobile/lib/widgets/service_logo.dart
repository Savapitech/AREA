import 'package:flutter_svg/flutter_svg.dart';
import 'package:material_ui/material_ui.dart';

String? serviceAssetPath(String raw) {
  return switch (raw.toLowerCase()) {
    'github' => 'assets/services/github.svg',
    'discord' => 'assets/services/discord.svg',
    'gmail' => 'assets/services/gmail.svg',
    'calendar' || 'google_calendar' || 'google-calendar' =>
      'assets/services/google_calendar.svg',
    'google' => 'assets/services/google.svg',
    'notion' => 'assets/services/notion.svg',
    'spotify' => 'assets/services/spotify.svg',
    'telegram' => 'assets/services/telegram.svg',
    'todoist' => 'assets/services/todoist.svg',
    _ => null,
  };
}

String formatServiceDisplayName(String raw) {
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
    case 'google-calendar':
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
    case 'debug':
      return 'Debug';
    case 'logic':
    case 'core':
      return 'Core';
    default:
      if (raw.isEmpty) return raw;
      return raw
          .split(RegExp(r'[_-]'))
          .where((part) => part.isNotEmpty)
          .map((part) => part[0].toUpperCase() + part.substring(1))
          .join(' ');
  }
}

IconData fallbackServiceIcon(String raw) {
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
    case 'google-calendar':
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
    case 'debug':
      return Icons.bug_report_outlined;
    case 'logic':
    case 'core':
      return Icons.call_split;
    default:
      return Icons.extension_outlined;
  }
}

class ServiceLogo extends StatelessWidget {
  const ServiceLogo({
    super.key,
    required this.service,
    this.size = 22,
    this.fallbackColor,
  });

  final String service;
  final double size;
  final Color? fallbackColor;

  @override
  Widget build(BuildContext context) {
    final asset = serviceAssetPath(service);
    if (asset != null) {
      return SvgPicture.asset(
        asset,
        width: size,
        height: size,
        fit: BoxFit.contain,
        excludeFromSemantics: true,
      );
    }

    return Icon(
      fallbackServiceIcon(service),
      size: size,
      color: fallbackColor ?? Theme.of(context).colorScheme.onSurface,
    );
  }
}

class ServiceAvatar extends StatelessWidget {
  const ServiceAvatar({
    super.key,
    required this.service,
    this.radius = 20,
    this.iconSize,
    this.fallbackIcon,
  });

  final String service;
  final double radius;
  final double? iconSize;
  final IconData? fallbackIcon;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final asset = serviceAssetPath(service);
    final effectiveSize = iconSize ?? (radius * 1.05);

    return Container(
      width: radius * 2,
      height: radius * 2,
      decoration: BoxDecoration(
        color: colors.surface,
        shape: BoxShape.circle,
        border: Border.all(color: colors.outlineVariant),
      ),
      alignment: Alignment.center,
      child: asset != null
          ? SvgPicture.asset(
              asset,
              width: effectiveSize,
              height: effectiveSize,
              fit: BoxFit.contain,
              excludeFromSemantics: true,
            )
          : Icon(
              fallbackIcon ?? fallbackServiceIcon(service),
              size: effectiveSize,
              color: colors.onSurface,
            ),
    );
  }
}
