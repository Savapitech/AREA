import 'package:material_ui/material_ui.dart';

import '../api/api_client.dart';
import '../api/models.dart';
import '../controllers/workflows_controller.dart';
import '../l10n/app_localizations.dart';
import '../widgets/workflow_carousel_card.dart';
import '../widgets/workflow_list_item.dart';
import 'workflow_builder_page.dart';
import 'workflow_runs_page.dart';

class WorkflowsScreen extends StatefulWidget {
  const WorkflowsScreen({
    super.key,
    required this.api,
    this.controller,
    this.enableDelete = true,
  });

  final ApiClient api;
  final WorkflowsController? controller;
  final bool enableDelete;

  @override
  State<WorkflowsScreen> createState() => _WorkflowsScreenState();
}

class _WorkflowsScreenState extends State<WorkflowsScreen> {
  late final WorkflowsController _controller;
  late final bool _ownsController;
  final TextEditingController _searchController = TextEditingController();
  late final PageController _pageController;
  int _currentPage = 0;

  @override
  void initState() {
    super.initState();
    _ownsController = widget.controller == null;
    _controller = widget.controller ?? WorkflowsController(widget.api);
    _pageController = PageController(viewportFraction: 0.85);
    _controller.loadWorkflows();
  }

  @override
  void dispose() {
    _searchController.dispose();
    _pageController.dispose();
    if (_ownsController) {
      _controller.dispose();
    }
    super.dispose();
  }

  void _syncCarouselBounds(int itemCount) {
    if (itemCount == 0) {
      _currentPage = 0;
      return;
    }
    if (_currentPage >= itemCount) {
      final target = itemCount - 1;
      _currentPage = target;
      if (_pageController.hasClients) {
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (mounted && _pageController.hasClients) {
            _pageController.jumpToPage(target);
          }
        });
      }
    }
  }

  void _openRuns(Workflow workflow) {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => WorkflowRunsScreen(
          api: widget.api,
          workflow: workflow,
        ),
      ),
    );
  }

  Future<void> _openBuilder({String? workflowId}) async {
    final saved = await Navigator.of(context).push<bool>(
      MaterialPageRoute<bool>(
        builder: (_) => WorkflowBuilderPage(
          api: widget.api,
          workflowId: workflowId,
        ),
      ),
    );
    if (saved == true && mounted) {
      await _controller.refresh();
    }
  }

  Future<void> _handleToggle(Workflow workflow, bool enable) async {
    final t = AppLocalizations.of(context);
    final success = await _controller.toggleWorkflow(workflow.id, enable);
    if (!success && mounted) {
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(SnackBar(content: Text(t.workflowToggleError)));
    }
  }

  Future<void> _handleDelete(Workflow workflow) async {
    final t = AppLocalizations.of(context);
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) {
        return AlertDialog(
          title: Text(t.workflowDeleteTitle),
          content: Text(t.workflowDeleteConfirm(workflow.name)),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(dialogContext).pop(false),
              child: Text(t.cancel),
            ),
            FilledButton(
              onPressed: () => Navigator.of(dialogContext).pop(true),
              style: FilledButton.styleFrom(
                backgroundColor: Theme.of(dialogContext).colorScheme.error,
              ),
              child: Text(t.delete),
            ),
          ],
        );
      },
    );

    if (confirmed != true || !mounted) return;

    final success = await _controller.deleteWorkflow(workflow.id);
    if (!success && mounted) {
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(SnackBar(content: Text(t.workflowDeleteError)));
    }
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: _controller,
      builder: (context, _) {
        final workflows = _controller.filteredWorkflows;
        _syncCarouselBounds(workflows.length);

        return Column(
          children: [
            _buildToolbar(context),
            Expanded(
              child: RefreshIndicator(
                onRefresh: _controller.refresh,
                child: _buildContent(context, workflows),
              ),
            ),
          ],
        );
      },
    );
  }

  Widget _buildToolbar(BuildContext context) {
    final t = AppLocalizations.of(context);
    final isList = _controller.viewMode == WorkflowsViewMode.list;

    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
      child: Row(
        children: [
          Expanded(
            child: TextField(
              controller: _searchController,
              onChanged: _controller.setSearchQuery,
              textInputAction: TextInputAction.search,
              decoration: InputDecoration(
                hintText: t.searchWorkflowsHint,
                prefixIcon: const Icon(Icons.search),
                suffixIcon: _controller.searchQuery.isNotEmpty
                    ? IconButton(
                        icon: const Icon(Icons.clear),
                        tooltip: t.clearSearch,
                        onPressed: () {
                          _searchController.clear();
                          _controller.clearSearch();
                        },
                      )
                    : null,
                isDense: true,
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(12),
                ),
              ),
            ),
          ),
          const SizedBox(width: 8),
          IconButton.filledTonal(
            onPressed: _controller.toggleViewMode,
            tooltip: isList ? t.carouselViewTooltip : t.listViewTooltip,
            icon: Icon(
              isList ? Icons.view_carousel_outlined : Icons.view_list_outlined,
            ),
          ),
          const SizedBox(width: 6),
          IconButton.filled(
            onPressed: () => _openBuilder(),
            tooltip: t.builderCreateTooltip,
            icon: const Icon(Icons.add),
          ),
        ],
      ),
    );
  }

  Widget _buildContent(BuildContext context, List<Workflow> workflows) {
    if (_controller.isLoading && !_controller.hasAnyWorkflows) {
      return const Center(child: CircularProgressIndicator());
    }

    if (_controller.error != null && !_controller.hasAnyWorkflows) {
      return _buildScrollableFeedback(
        context,
        icon: Icons.cloud_off_outlined,
        title: AppLocalizations.of(context).workflowsLoadError,
        action: FilledButton.icon(
          onPressed: _controller.loadWorkflows,
          icon: const Icon(Icons.refresh),
          label: Text(AppLocalizations.of(context).retry),
        ),
      );
    }

    if (!_controller.hasAnyWorkflows) {
      final t = AppLocalizations.of(context);
      return _buildScrollableFeedback(
        context,
        icon: Icons.account_tree_outlined,
        title: t.workflowsEmptyTitle,
        subtitle: t.workflowsEmptySubtitle,
        action: FilledButton.icon(
          onPressed: () => _openBuilder(),
          icon: const Icon(Icons.add),
          label: Text(t.builderCreateFirstAction),
        ),
      );
    }

    if (workflows.isEmpty) {
      final t = AppLocalizations.of(context);
      return _buildScrollableFeedback(
        context,
        icon: Icons.search_off_outlined,
        title: t.workflowsSearchEmptyTitle,
        subtitle: t.workflowsSearchEmptySubtitle(_controller.searchQuery),
        action: OutlinedButton(
          onPressed: () {
            _searchController.clear();
            _controller.clearSearch();
          },
          child: Text(t.clearSearch),
        ),
      );
    }

    return switch (_controller.viewMode) {
      WorkflowsViewMode.list => _buildListView(workflows),
      WorkflowsViewMode.carousel => _buildCarouselView(context, workflows),
    };
  }

  Widget _buildListView(List<Workflow> workflows) {
    return ListView.builder(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.only(top: 4, bottom: 24),
      itemCount: workflows.length,
      itemBuilder: (context, index) {
        final workflow = workflows[index];
        return WorkflowListItem(
          workflow: workflow,
          onTap: () => _openRuns(workflow),
          onToggle: (value) => _handleToggle(workflow, value),
          onEdit: () => _openBuilder(workflowId: workflow.id),
          onDelete: widget.enableDelete ? () => _handleDelete(workflow) : null,
        );
      },
    );
  }

  Widget _buildCarouselView(BuildContext context, List<Workflow> workflows) {
    final colorScheme = Theme.of(context).colorScheme;

    return LayoutBuilder(
      builder: (context, constraints) {
        final cardHeight = (constraints.maxHeight - 72).clamp(280.0, 420.0);

        return SingleChildScrollView(
          physics: const AlwaysScrollableScrollPhysics(),
          child: ConstrainedBox(
            constraints: BoxConstraints(minHeight: constraints.maxHeight),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                SizedBox(
                  height: cardHeight,
                  child: PageView.builder(
                    controller: _pageController,
                    itemCount: workflows.length,
                    onPageChanged: (index) {
                      setState(() => _currentPage = index);
                    },
                    itemBuilder: (context, index) {
                      final workflow = workflows[index];
                      return AnimatedBuilder(
                        animation: _pageController,
                        builder: (context, child) {
                          final page =
                              _pageController.hasClients &&
                                  _pageController.position.haveDimensions
                              ? (_pageController.page ??
                                    _currentPage.toDouble())
                              : _currentPage.toDouble();
                          final distance = (page - index).abs().clamp(0.0, 1.0);
                          final scale = 1.0 - (distance * 0.08);
                          final opacity = 1.0 - (distance * 0.25);

                          return Transform.scale(
                            scale: scale,
                            child: Opacity(opacity: opacity, child: child),
                          );
                        },
                        child: WorkflowCarouselCard(
                          workflow: workflow,
                          isFocused: index == _currentPage,
                          onTap: () => _openRuns(workflow),
                          onToggle: (value) => _handleToggle(workflow, value),
                          onEdit: () => _openBuilder(workflowId: workflow.id),
                          onDelete: widget.enableDelete
                              ? () => _handleDelete(workflow)
                              : null,
                        ),
                      );
                    },
                  ),
                ),
                const SizedBox(height: 12),
                _buildPageIndicator(colorScheme, workflows.length),
                const SizedBox(height: 16),
              ],
            ),
          ),
        );
      },
    );
  }

  Widget _buildPageIndicator(ColorScheme colorScheme, int count) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: List.generate(count, (index) {
        final active = index == _currentPage;
        return AnimatedContainer(
          duration: const Duration(milliseconds: 200),
          margin: const EdgeInsets.symmetric(horizontal: 4),
          height: 8,
          width: active ? 24 : 8,
          decoration: BoxDecoration(
            color: active ? colorScheme.primary : colorScheme.outlineVariant,
            borderRadius: BorderRadius.circular(999),
          ),
        );
      }),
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
