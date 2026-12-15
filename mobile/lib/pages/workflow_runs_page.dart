import 'package:material_ui/material_ui.dart';

import '../api/api_client.dart';
import '../api/models.dart';
import '../controllers/workflow_runs_controller.dart';
import '../l10n/app_localizations.dart';

class WorkflowRunsScreen extends StatefulWidget {
  const WorkflowRunsScreen({
    super.key,
    required this.api,
    required this.workflow,
    this.controller,
  });

  final ApiClient api;
  final Workflow workflow;
  final WorkflowRunsController? controller;

  @override
  State<WorkflowRunsScreen> createState() => _WorkflowRunsScreenState();
}

class _WorkflowRunsScreenState extends State<WorkflowRunsScreen> {
  late final WorkflowRunsController _controller;
  late final bool _ownsController;

  @override
  void initState() {
    super.initState();
    _ownsController = widget.controller == null;
    _controller =
        widget.controller ??
        WorkflowRunsController(widget.api, widget.workflow.id);
    _controller.loadRuns();
  }

  @override
  void dispose() {
    if (_ownsController) {
      _controller.dispose();
    }
    super.dispose();
  }

  Future<void> _handleLoadMore() async {
    final t = AppLocalizations.of(context);
    final ok = await _controller.loadMore();
    if (!ok && mounted) {
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(SnackBar(content: Text(t.runsLoadMoreError)));
    }
  }

  void _openRunDetail(WorkflowRun run) {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: true,
      builder: (_) => _RunDetailSheet(
        api: widget.api,
        workflowId: widget.workflow.id,
        run: run,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final t = AppLocalizations.of(context);

    return Scaffold(
      appBar: AppBar(
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              widget.workflow.name,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
            Text(
              t.runHistoryTitle,
              style: Theme.of(context).textTheme.bodySmall?.copyWith(
                color: Theme.of(context).colorScheme.onSurfaceVariant,
              ),
            ),
          ],
        ),
      ),
      body: ListenableBuilder(
        listenable: _controller,
        builder: (context, _) {
          return RefreshIndicator(
            onRefresh: _controller.refresh,
            child: _buildBody(context),
          );
        },
      ),
    );
  }

  Widget _buildBody(BuildContext context) {
    final t = AppLocalizations.of(context);

    if (_controller.isLoading && !_controller.hasRuns) {
      return const Center(child: CircularProgressIndicator());
    }

    if (_controller.error != null && !_controller.hasRuns) {
      return _buildScrollableFeedback(
        context,
        icon: Icons.cloud_off_outlined,
        title: t.runsLoadError,
        action: FilledButton.icon(
          onPressed: _controller.loadRuns,
          icon: const Icon(Icons.refresh),
          label: Text(t.retry),
        ),
      );
    }

    if (!_controller.hasRuns) {
      return _buildScrollableFeedback(
        context,
        icon: Icons.history_outlined,
        title: t.runsEmptyTitle,
        subtitle: t.runsEmptySubtitle,
      );
    }

    final runs = _controller.runs;
    final showFooter = _controller.hasMore;

    return ListView.builder(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.only(top: 8, bottom: 24),
      itemCount: runs.length + (showFooter ? 1 : 0),
      itemBuilder: (context, index) {
        if (index == runs.length) {
          return Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            child: Center(
              child: _controller.isLoadingMore
                  ? const SizedBox(
                      width: 24,
                      height: 24,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : OutlinedButton(
                      onPressed: _handleLoadMore,
                      child: Text(t.runsLoadMore),
                    ),
            ),
          );
        }

        final run = runs[index];
        return _RunListTile(
          run: run,
          onTap: () => _openRunDetail(run),
        );
      },
    );
  }

  Widget _buildScrollableFeedback(
    BuildContext context, {
    required IconData icon,
    required String title,
    String? subtitle,
    Widget? action,
  }) {
    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;

    return LayoutBuilder(
      builder: (context, constraints) {
        return SingleChildScrollView(
          physics: const AlwaysScrollableScrollPhysics(),
          child: ConstrainedBox(
            constraints: BoxConstraints(minHeight: constraints.maxHeight),
            child: Center(
              child: Padding(
                padding: const EdgeInsets.all(32),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(icon, size: 56, color: colorScheme.outline),
                    const SizedBox(height: 16),
                    Text(
                      title,
                      textAlign: TextAlign.center,
                      style: theme.textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    if (subtitle != null) ...[
                      const SizedBox(height: 8),
                      Text(
                        subtitle,
                        textAlign: TextAlign.center,
                        style: theme.textTheme.bodyMedium?.copyWith(
                          color: colorScheme.onSurfaceVariant,
                        ),
                      ),
                    ],
                    if (action != null) ...[const SizedBox(height: 20), action],
                  ],
                ),
              ),
            ),
          ),
        );
      },
    );
  }
}

class _RunListTile extends StatelessWidget {
  const _RunListTile({required this.run, required this.onTap});

  final WorkflowRun run;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;
    final style = _RunStatusStyle.of(context, run.status);
    final duration = run.duration;

    return Card(
      elevation: 0,
      clipBehavior: Clip.antiAlias,
      margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: BorderSide(color: colorScheme.outlineVariant),
      ),
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          child: Row(
            children: [
              CircleAvatar(
                radius: 18,
                backgroundColor: style.color.withValues(alpha: 0.14),
                child: Icon(style.icon, size: 20, color: style.color),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 8,
                            vertical: 2,
                          ),
                          decoration: BoxDecoration(
                            color: style.color.withValues(alpha: 0.12),
                            borderRadius: BorderRadius.circular(999),
                          ),
                          child: Text(
                            style.label,
                            style: theme.textTheme.labelSmall?.copyWith(
                              color: style.color,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ),
                        if (duration != null) ...[
                          const SizedBox(width: 8),
                          Text(
                            _formatDuration(duration),
                            style: theme.textTheme.labelSmall?.copyWith(
                              color: colorScheme.onSurfaceVariant,
                            ),
                          ),
                        ],
                      ],
                    ),
                    const SizedBox(height: 6),
                    Text(
                      _formatDateTime(run.createdAt),
                      style: theme.textTheme.bodyMedium?.copyWith(
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                  ],
                ),
              ),
              Icon(Icons.chevron_right, color: colorScheme.outline),
            ],
          ),
        ),
      ),
    );
  }
}

class _RunDetailSheet extends StatefulWidget {
  const _RunDetailSheet({
    required this.api,
    required this.workflowId,
    required this.run,
  });

  final ApiClient api;
  final String workflowId;
  final WorkflowRun run;

  @override
  State<_RunDetailSheet> createState() => _RunDetailSheetState();
}

class _RunDetailSheetState extends State<_RunDetailSheet> {
  late Future<WorkflowRunDetail> _detailFuture;

  @override
  void initState() {
    super.initState();
    _detailFuture = _fetch();
  }

  Future<WorkflowRunDetail> _fetch() {
    return widget.api.getWorkflowRunDetail(widget.workflowId, widget.run.id);
  }

  void _retry() {
    setState(() {
      _detailFuture = _fetch();
    });
  }

  @override
  Widget build(BuildContext context) {
    final t = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;
    final runStyle = _RunStatusStyle.of(context, widget.run.status);

    return DraggableScrollableSheet(
      expand: false,
      initialChildSize: 0.65,
      minChildSize: 0.4,
      maxChildSize: 0.92,
      builder: (context, scrollController) {
        return ListView(
          controller: scrollController,
          padding: const EdgeInsets.fromLTRB(20, 4, 20, 24),
          children: [
            Row(
              children: [
                Icon(runStyle.icon, color: runStyle.color),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    t.runDetailTitle,
                    style: theme.textTheme.titleLarge?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 4,
                  ),
                  decoration: BoxDecoration(
                    color: runStyle.color.withValues(alpha: 0.14),
                    borderRadius: BorderRadius.circular(999),
                  ),
                  child: Text(
                    runStyle.label,
                    style: theme.textTheme.labelMedium?.copyWith(
                      color: runStyle.color,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Text(
              _formatDateTime(widget.run.createdAt),
              style: theme.textTheme.bodySmall?.copyWith(
                color: colorScheme.onSurfaceVariant,
              ),
            ),
            if (widget.run.duration != null) ...[
              const SizedBox(height: 2),
              Text(
                '${t.runDurationLabel}: ${_formatDuration(widget.run.duration!)}',
                style: theme.textTheme.bodySmall?.copyWith(
                  color: colorScheme.onSurfaceVariant,
                ),
              ),
            ],
            const SizedBox(height: 16),
            const Divider(),
            const SizedBox(height: 12),
            Text(
              t.runNodesTitle,
              style: theme.textTheme.titleSmall?.copyWith(
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 10),
            FutureBuilder<WorkflowRunDetail>(
              future: _detailFuture,
              builder: (context, snapshot) {
                if (snapshot.connectionState == ConnectionState.waiting) {
                  return const Padding(
                    padding: EdgeInsets.symmetric(vertical: 32),
                    child: Center(child: CircularProgressIndicator()),
                  );
                }

                if (snapshot.hasError) {
                  return Padding(
                    padding: const EdgeInsets.symmetric(vertical: 24),
                    child: Column(
                      children: [
                        Icon(
                          Icons.cloud_off_outlined,
                          size: 40,
                          color: colorScheme.outline,
                        ),
                        const SizedBox(height: 12),
                        Text(
                          t.runDetailLoadError,
                          textAlign: TextAlign.center,
                        ),
                        const SizedBox(height: 12),
                        FilledButton.icon(
                          onPressed: _retry,
                          icon: const Icon(Icons.refresh),
                          label: Text(t.retry),
                        ),
                      ],
                    ),
                  );
                }

                final detail = snapshot.data!;
                if (detail.nodes.isEmpty) {
                  return Padding(
                    padding: const EdgeInsets.symmetric(vertical: 16),
                    child: Text(
                      t.runNodesEmpty,
                      style: theme.textTheme.bodyMedium?.copyWith(
                        color: colorScheme.onSurfaceVariant,
                      ),
                    ),
                  );
                }

                return Column(
                  children: detail.nodes
                      .map((node) => _NodeResultCard(node: node))
                      .toList(growable: false),
                );
              },
            ),
          ],
        );
      },
    );
  }
}

class _NodeResultCard extends StatelessWidget {
  const _NodeResultCard({required this.node});

  final NodeResult node;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;
    final style = _RunStatusStyle.of(context, node.status);
    final duration = node.duration;

    return Card(
      elevation: 0,
      margin: const EdgeInsets.only(bottom: 10),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: BorderSide(color: colorScheme.outlineVariant),
      ),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(style.icon, size: 18, color: style.color),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    node.name.isNotEmpty ? node.name : node.operation,
                    style: theme.textTheme.titleSmall?.copyWith(
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
                if (duration != null)
                  Text(
                    _formatDuration(duration),
                    style: theme.textTheme.labelSmall?.copyWith(
                      color: colorScheme.onSurfaceVariant,
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 4),
            Text(
              '${node.type} • ${node.service}.${node.operation}',
              style: theme.textTheme.bodySmall?.copyWith(
                color: colorScheme.onSurfaceVariant,
              ),
            ),
            if (node.error != null && node.error!.isNotEmpty) ...[
              const SizedBox(height: 8),
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: colorScheme.errorContainer,
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Text(
                  node.error!,
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: colorScheme.onErrorContainer,
                  ),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _RunStatusStyle {
  const _RunStatusStyle({
    required this.label,
    required this.color,
    required this.icon,
  });

  final String label;
  final Color color;
  final IconData icon;

  static _RunStatusStyle of(BuildContext context, String status) {
    final t = AppLocalizations.of(context);
    final colorScheme = Theme.of(context).colorScheme;

    return switch (status) {
      'succeeded' => _RunStatusStyle(
        label: t.runStatusSucceeded,
        color: Colors.green.shade700,
        icon: Icons.check_circle_outline,
      ),
      'failed' => _RunStatusStyle(
        label: t.runStatusFailed,
        color: colorScheme.error,
        icon: Icons.error_outline,
      ),
      'running' => _RunStatusStyle(
        label: t.runStatusRunning,
        color: colorScheme.primary,
        icon: Icons.sync,
      ),
      _ => _RunStatusStyle(
        label: t.runStatusQueued,
        color: colorScheme.outline,
        icon: Icons.schedule,
      ),
    };
  }
}

String _formatDateTime(DateTime dateTime) {
  final local = dateTime.toLocal();
  String two(int n) => n.toString().padLeft(2, '0');
  return '${local.year}-${two(local.month)}-${two(local.day)} '
      '${two(local.hour)}:${two(local.minute)}:${two(local.second)}';
}

String _formatDuration(Duration duration) {
  if (duration.inMilliseconds < 1000) {
    return '${duration.inMilliseconds} ms';
  }
  if (duration.inSeconds < 60) {
    final seconds = duration.inMilliseconds / 1000;
    return '${seconds.toStringAsFixed(1)} s';
  }
  final minutes = duration.inMinutes;
  final seconds = duration.inSeconds % 60;
  return '${minutes}m ${seconds}s';
}