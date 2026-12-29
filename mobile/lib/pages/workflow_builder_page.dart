import 'package:material_ui/material_ui.dart';

import '../api/api_client.dart';
import '../api/models.dart';
import '../controllers/workflow_builder_controller.dart';
import '../l10n/app_localizations.dart';
import '../widgets/builder/builder_helpers.dart';
import '../widgets/builder/builder_node_card.dart';
import '../widgets/builder/node_config_sheet.dart';

class WorkflowBuilderPage extends StatefulWidget {
  const WorkflowBuilderPage({
    super.key,
    required this.api,
    this.workflowId,
    this.controller,
  });

  final ApiClient api;
  final String? workflowId;
  final WorkflowBuilderController? controller;

  @override
  State<WorkflowBuilderPage> createState() => _WorkflowBuilderPageState();
}

class _WorkflowBuilderPageState extends State<WorkflowBuilderPage> {
  late final WorkflowBuilderController _controller;
  late final bool _ownsController;
  final TextEditingController _nameController = TextEditingController();
  bool _nameError = false;
  bool _allowPop = false;

  @override
  void initState() {
    super.initState();
    _ownsController = widget.controller == null;
    _controller =
        widget.controller ??
        WorkflowBuilderController(widget.api, workflowId: widget.workflowId);
    _controller.addListener(_syncNameFromController);
    _controller.load();
  }

  @override
  void dispose() {
    _controller.removeListener(_syncNameFromController);
    _nameController.dispose();
    if (_ownsController) {
      _controller.dispose();
    }
    super.dispose();
  }

  void _syncNameFromController() {
    if (_nameController.text != _controller.workflowName) {
      _nameController.value = TextEditingValue(
        text: _controller.workflowName,
        selection: TextSelection.collapsed(
          offset: _controller.workflowName.length,
        ),
      );
    }
  }

  Future<void> _openNodeConfig(WorkflowNode node) async {
    final updated = await showModalBottomSheet<WorkflowNode>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: true,
      builder: (_) => NodeConfigSheet(
        node: node,
        services: _controller.servicesFor(node.type),
        keyPaths: _controller.availableKeyPathsFor(node.id),
        isNameTaken: (name) =>
            _controller.isNodeNameTaken(name, excludingNodeId: node.id),
      ),
    );

    if (updated != null) {
      _controller.updateNode(updated);
    }
  }

  Future<void> _openInsertStepSheet({
    required BuilderSection section,
    required int insertAt,
    required bool allowCondition,
  }) async {
    final t = AppLocalizations.of(context);
    final choice = await showModalBottomSheet<WorkflowNodeType>(
      context: context,
      useSafeArea: true,
      showDragHandle: true,
      builder: (sheetContext) {
        final theme = Theme.of(sheetContext);
        final colors = theme.colorScheme;
        final canAddCondition = allowCondition && !_controller.hasCondition;

        return SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(4, 0, 4, 12),
                  child: Text(
                    t.builderAddStepSheetTitle,
                    style: theme.textTheme.titleMedium?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                Card(
                  elevation: 0,
                  margin: EdgeInsets.zero,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(14),
                    side: BorderSide(color: colors.outlineVariant),
                  ),
                  child: ListTile(
                    leading: CircleAvatar(
                      backgroundColor: colors.surfaceContainerHighest,
                      foregroundColor: colors.onSurface,
                      child: const Icon(Icons.play_arrow_outlined),
                    ),
                    title: Text(
                      t.builderAddReaction,
                      style: theme.textTheme.titleSmall?.copyWith(
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    subtitle: Text(t.builderAddReactionSubtitle),
                    onTap: () => Navigator.of(
                      sheetContext,
                    ).pop(WorkflowNodeType.reaction),
                  ),
                ),
                if (allowCondition) ...[
                  const SizedBox(height: 10),
                  Opacity(
                    opacity: canAddCondition ? 1.0 : 0.55,
                    child: Card(
                      elevation: 0,
                      margin: EdgeInsets.zero,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14),
                        side: BorderSide(color: colors.outlineVariant),
                      ),
                      child: ListTile(
                        enabled: canAddCondition,
                        leading: CircleAvatar(
                          backgroundColor: colors.secondary,
                          foregroundColor: colors.onSecondary,
                          child: const Icon(Icons.call_split),
                        ),
                        title: Text(
                          t.builderAddCondition,
                          style: theme.textTheme.titleSmall?.copyWith(
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        subtitle: Text(
                          canAddCondition
                              ? t.builderAddConditionSubtitle
                              : t.builderAddConditionLimit,
                        ),
                        onTap: canAddCondition
                            ? () => Navigator.of(
                                sheetContext,
                              ).pop(WorkflowNodeType.condition)
                            : null,
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ),
        );
      },
    );

    if (choice == null || !mounted) return;
    if (choice == WorkflowNodeType.reaction) {
      final created = _controller.addReaction(
        section: section,
        insertAt: insertAt,
      );
      await _openNodeConfig(created);
    } else if (choice == WorkflowNodeType.condition) {
      final created = _controller.addCondition(insertAt: insertAt);
      if (created != null) {
        await _openNodeConfig(created);
      }
    }
  }

  Future<void> _addReactionDirect(BuilderSection section) async {
    final created = _controller.addReaction(section: section);
    await _openNodeConfig(created);
  }

  Future<void> _addConditionDirect() async {
    final created = _controller.addCondition();
    if (created != null) {
      await _openNodeConfig(created);
    }
  }

  Future<void> _confirmRemoveCondition() async {
    final hasBranchSteps =
        _controller.trueBranch.isNotEmpty || _controller.falseBranch.isNotEmpty;
    if (!hasBranchSteps) {
      _controller.removeCondition();
      return;
    }

    final t = AppLocalizations.of(context);
    final action = await showDialog<String>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Text(t.builderRemoveConditionTitle),
        content: Text(t.builderRemoveConditionMessage),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(),
            child: Text(t.cancel),
          ),
          if (_controller.trueBranch.isNotEmpty)
            OutlinedButton(
              onPressed: () => Navigator.of(dialogContext).pop('keep_true'),
              child: Text(t.builderRemoveConditionKeepTrue),
            ),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: Theme.of(dialogContext).colorScheme.error,
            ),
            onPressed: () => Navigator.of(dialogContext).pop('remove_all'),
            child: Text(t.builderRemoveConditionAll),
          ),
        ],
      ),
    );

    if (action == 'keep_true') {
      _controller.removeCondition(keepTrueBranch: true);
    } else if (action == 'remove_all') {
      _controller.removeCondition(keepTrueBranch: false);
    }
  }

  Future<void> _handleSave() async {
    final trimmed = _controller.workflowName.trim();
    if (trimmed.isEmpty) {
      setState(() => _nameError = true);
      return;
    }

    setState(() => _nameError = false);
    final ok = await _controller.save();
    if (!mounted) return;
    if (ok) {
      final t = AppLocalizations.of(context);
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(SnackBar(content: Text(t.builderSavedMessage)));
      setState(() => _allowPop = true);
      Navigator.of(context).pop(true);
    }
  }

  Future<void> _handleSaveCopy() async {
    final t = AppLocalizations.of(context);
    final baseName = _controller.workflowName.trim();
    if (baseName.isEmpty) {
      setState(() => _nameError = true);
      return;
    }

    final ok = await _controller.saveAsCopy(t.builderCopyName(baseName));
    if (!mounted) return;
    if (ok) {
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(SnackBar(content: Text(t.builderSavedMessage)));
      setState(() => _allowPop = true);
      Navigator.of(context).pop(true);
    }
  }

  Future<void> _handlePopInvoked(bool didPop) async {
    if (didPop) return;
    if (!_controller.hasUnsavedChanges) {
      if (mounted) Navigator.of(context).pop();
      return;
    }

    final t = AppLocalizations.of(context);
    final discard = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Text(t.builderDiscardTitle),
        content: Text(t.builderDiscardMessage),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: Text(t.cancel),
          ),
          FilledButton(
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: Text(t.builderDiscardConfirm),
          ),
        ],
      ),
    );

    if (discard == true && mounted) {
      setState(() => _allowPop = true);
      Navigator.of(context).pop();
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = AppLocalizations.of(context);

    return ListenableBuilder(
      listenable: _controller,
      builder: (context, _) {
        return PopScope(
          canPop: _allowPop || !_controller.hasUnsavedChanges,
          onPopInvokedWithResult: (didPop, _) => _handlePopInvoked(didPop),
          child: Scaffold(
            appBar: AppBar(
              title: Text(
                _controller.isEditing ? t.builderEditTitle : t.builderNewTitle,
              ),
              actions: [
                if (!_controller.isLoading && _controller.loadError == null)
                  Padding(
                    padding: const EdgeInsets.only(right: 8),
                    child: FilledButton(
                      onPressed: _controller.isSaving ? null : _handleSave,
                      style: FilledButton.styleFrom(
                        minimumSize: const Size(48, 48),
                        padding: const EdgeInsets.symmetric(horizontal: 16),
                      ),
                      child: _controller.isSaving
                          ? const SizedBox(
                              width: 18,
                              height: 18,
                              child: CircularProgressIndicator(
                                strokeWidth: 2,
                                color: Colors.white,
                              ),
                            )
                          : Text(t.builderSave),
                    ),
                  ),
              ],
            ),
            body: _buildBody(context),
          ),
        );
      },
    );
  }

  Widget _buildBody(BuildContext context) {
    final t = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final colors = theme.colorScheme;

    if (_controller.isLoading) {
      return const Center(child: CircularProgressIndicator());
    }

    if (_controller.loadError != null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(
                _controller.notFound
                    ? Icons.search_off_outlined
                    : Icons.cloud_off_outlined,
                size: 52,
                color: colors.outline,
              ),
              const SizedBox(height: 14),
              Text(
                _controller.notFound
                    ? t.builderNotFoundError
                    : t.builderLoadError,
                textAlign: TextAlign.center,
                style: theme.textTheme.titleMedium?.copyWith(
                  fontWeight: FontWeight.w600,
                ),
              ),
              if (!_controller.notFound) ...[
                const SizedBox(height: 16),
                FilledButton.icon(
                  onPressed: _controller.load,
                  icon: const Icon(Icons.refresh),
                  label: Text(t.retry),
                ),
              ],
            ],
          ),
        ),
      );
    }

    final before = _controller.beforeCondition;
    final condition = _controller.condition;

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 48),
      children: [
        TextField(
          controller: _nameController,
          maxLength: 255,
          textInputAction: TextInputAction.done,
          onChanged: (value) {
            _controller.setWorkflowName(value);
            if (_nameError && value.trim().isNotEmpty) {
              setState(() => _nameError = false);
            }
          },
          decoration: InputDecoration(
            labelText: t.builderWorkflowNameLabel,
            hintText: t.builderWorkflowNameHint,
            errorText: _nameError ? t.builderWorkflowNameRequired : null,
            counterText: '',
            border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
          ),
        ),
        if (_controller.isLocked) ...[
          const SizedBox(height: 12),
          _buildLockedBanner(context),
        ],
        if (_controller.saveErrors.isNotEmpty ||
            _controller.genericSaveError) ...[
          const SizedBox(height: 12),
          _buildErrorsBanner(context),
        ],
        const SizedBox(height: 20),
        BuilderNodeCard(
          node: _controller.action,
          operation: _controller.findOperation(_controller.action),
          hasError: _controller.failingNodeIds.contains(_controller.action.id),
          onTap: () => _openNodeConfig(_controller.action),
        ),
        for (var i = 0; i < before.length; i++) ...[
          _FlowConnector(
            tooltip: t.builderAddStepTooltip,
            onInsert: () => _openInsertStepSheet(
              section: BuilderSection.main,
              insertAt: i,
              allowCondition: true,
            ),
          ),
          BuilderNodeCard(
            node: before[i],
            operation: _controller.findOperation(before[i]),
            hasError: _controller.failingNodeIds.contains(before[i].id),
            onTap: () => _openNodeConfig(before[i]),
            onMoveUp: _controller.canMoveReaction(before[i].id, -1)
                ? () => _controller.moveReaction(before[i].id, -1)
                : null,
            onMoveDown: _controller.canMoveReaction(before[i].id, 1)
                ? () => _controller.moveReaction(before[i].id, 1)
                : null,
            onDelete: () => _controller.removeNode(before[i].id),
          ),
        ],
        if (condition == null) ...[
          const _FlowLine(),
          _buildEndActions(context),
        ] else ...[
          _FlowConnector(
            tooltip: t.builderAddStepTooltip,
            onInsert: () => _openInsertStepSheet(
              section: BuilderSection.main,
              insertAt: before.length,
              allowCondition: false,
            ),
          ),
          BuilderNodeCard(
            node: condition,
            operation: _controller.findOperation(condition),
            hasError: _controller.failingNodeIds.contains(condition.id),
            onTap: () => _openNodeConfig(condition),
            onDelete: _confirmRemoveCondition,
          ),
          const _FlowLine(),
          _buildConditionBranches(context),
        ],
      ],
    );
  }

  Widget _buildLockedBanner(BuildContext context) {
    final t = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final colors = theme.colorScheme;

    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: colors.surfaceContainerHighest,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: colors.outline),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(Icons.lock_outline, color: colors.onSurface, size: 20),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  t.builderLockedMessage,
                  style: theme.textTheme.bodyMedium?.copyWith(
                    color: colors.onSurface,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          SizedBox(
            width: double.infinity,
            height: 48,
            child: FilledButton.icon(
              onPressed: _controller.isSaving ? null : _handleSaveCopy,
              icon: const Icon(Icons.copy_outlined),
              label: Text(t.builderSaveCopy),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildErrorsBanner(BuildContext context) {
    final t = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final messages = _controller.saveErrors.isNotEmpty
        ? _controller.saveErrors
              .map((error) => _formatBuilderError(t, error))
              .toList(growable: false)
        : [t.builderSaveGenericError];

    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: colors.errorContainer,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: colors.error),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(Icons.error_outline, color: colors.onErrorContainer),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  t.builderSaveErrorTitle,
                  style: theme.textTheme.titleSmall?.copyWith(
                    color: colors.onErrorContainer,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          for (final msg in messages)
            Padding(
              padding: const EdgeInsets.only(bottom: 4),
              child: Text(
                '• $msg',
                style: theme.textTheme.bodySmall?.copyWith(
                  color: colors.onErrorContainer,
                ),
              ),
            ),
        ],
      ),
    );
  }

  String _formatBuilderError(AppLocalizations t, BuilderError error) {
    String localizeType(String? rawType) {
      return switch (rawType) {
        'number' => t.builderTypeNumber,
        'boolean' => t.builderTypeBoolean,
        _ => t.builderTypeString,
      };
    }

    return switch (error.kind) {
      BuilderErrorKind.stepIncomplete => t.builderErrorStepIncomplete(
        error.nodeName ?? '',
      ),
      BuilderErrorKind.paramRequired => t.builderErrorParamRequired(
        error.nodeName ?? '',
        formatOperationName(error.paramName ?? ''),
      ),
      BuilderErrorKind.paramInvalidType => t.builderErrorParamInvalidType(
        error.nodeName ?? '',
        formatOperationName(error.paramName ?? ''),
        localizeType(error.expectedType),
      ),
      BuilderErrorKind.unknownOperation => t.builderErrorUnknownOperation(
        error.nodeName ?? '',
      ),
      BuilderErrorKind.invalidNodeName => t.builderErrorInvalidNodeName(
        error.nodeName ?? '',
      ),
      BuilderErrorKind.duplicateNodeName => t.builderErrorDuplicateNodeName(
        error.nodeName ?? '',
      ),
      BuilderErrorKind.conditionBranches => t.builderErrorConditionBranches,
      BuilderErrorKind.keyPathUnclosed => t.builderErrorKeyPathUnclosed,
      BuilderErrorKind.keyPathInvalid => t.builderErrorKeyPathInvalid(
        error.expression ?? '',
      ),
      BuilderErrorKind.keyPathUnknownNode => t.builderErrorKeyPathUnknownNode(
        error.nodeName ?? '',
      ),
      BuilderErrorKind.keyPathNotAccessible =>
        t.builderErrorKeyPathNotAccessible(
          error.sourceNode ?? '',
          error.targetNode ?? '',
        ),
      BuilderErrorKind.keyPathUnknownOutput =>
        t.builderErrorKeyPathUnknownOutput(
          error.paramName ?? '',
          error.nodeName ?? '',
        ),
      BuilderErrorKind.workflowNameRequired => t.builderWorkflowNameRequired,
      BuilderErrorKind.raw => error.rawMessage ?? t.builderSaveGenericError,
    };
  }

  Widget _buildEndActions(BuildContext context) {
    final t = AppLocalizations.of(context);

    return Row(
      children: [
        Expanded(
          child: FilledButton.icon(
            onPressed: () => _addReactionDirect(BuilderSection.main),
            icon: const Icon(Icons.add),
            label: Text(t.builderAddReaction),
            style: FilledButton.styleFrom(minimumSize: const Size(48, 48)),
          ),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: OutlinedButton.icon(
            onPressed: _addConditionDirect,
            icon: const Icon(Icons.call_split),
            label: Text(t.builderAddCondition),
            style: OutlinedButton.styleFrom(minimumSize: const Size(48, 48)),
          ),
        ),
      ],
    );
  }

  Widget _buildConditionBranches(BuildContext context) {
    final t = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final isTrueSelected = _controller.selectedBranchIsTrue;
    final activeNodes = _controller.activeBranchNodes;
    final activeSection = isTrueSelected
        ? BuilderSection.trueBranch
        : BuilderSection.falseBranch;
    final otherBranchEmpty = isTrueSelected
        ? _controller.falseBranch.isEmpty
        : _controller.trueBranch.isEmpty;
    final otherBranchName = isTrueSelected
        ? t.builderBranchFalseName
        : t.builderBranchTrueName;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SegmentedButton<bool>(
          segments: [
            ButtonSegment<bool>(
              value: true,
              icon: const Icon(Icons.check_circle_outline),
              label: Text(t.builderBranchTrue(_controller.trueBranch.length)),
            ),
            ButtonSegment<bool>(
              value: false,
              icon: const Icon(Icons.cancel_outlined),
              label: Text(t.builderBranchFalse(_controller.falseBranch.length)),
            ),
          ],
          selected: {isTrueSelected},
          onSelectionChanged: (selection) {
            if (selection.isNotEmpty) {
              _controller.selectBranch(selection.first);
            }
          },
        ),
        const SizedBox(height: 12),
        Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: colors.surfaceContainerHighest.withValues(alpha: 0.45),
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: colors.outlineVariant),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (activeNodes.isEmpty) ...[
                Padding(
                  padding: const EdgeInsets.symmetric(
                    vertical: 16,
                    horizontal: 8,
                  ),
                  child: Column(
                    children: [
                      Icon(
                        Icons.add_circle_outline,
                        size: 36,
                        color: colors.onSurfaceVariant,
                      ),
                      const SizedBox(height: 8),
                      Text(
                        t.builderBranchEmptyTitle,
                        style: theme.textTheme.titleSmall?.copyWith(
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        t.builderBranchEmptySubtitle,
                        textAlign: TextAlign.center,
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: colors.onSurfaceVariant,
                        ),
                      ),
                    ],
                  ),
                ),
              ] else ...[
                for (var i = 0; i < activeNodes.length; i++) ...[
                  if (i > 0)
                    _FlowConnector(
                      tooltip: t.builderAddStepTooltip,
                      onInsert: () => _openInsertStepSheet(
                        section: activeSection,
                        insertAt: i,
                        allowCondition: false,
                      ),
                    ),
                  BuilderNodeCard(
                    node: activeNodes[i],
                    operation: _controller.findOperation(activeNodes[i]),
                    hasError: _controller.failingNodeIds.contains(
                      activeNodes[i].id,
                    ),
                    onTap: () => _openNodeConfig(activeNodes[i]),
                    onMoveUp: _controller.canMoveReaction(activeNodes[i].id, -1)
                        ? () => _controller.moveReaction(activeNodes[i].id, -1)
                        : null,
                    onMoveDown:
                        _controller.canMoveReaction(activeNodes[i].id, 1)
                        ? () => _controller.moveReaction(activeNodes[i].id, 1)
                        : null,
                    onDelete: () => _controller.removeNode(activeNodes[i].id),
                  ),
                ],
                const _FlowLine(),
              ],
              FilledButton.icon(
                onPressed: () => _addReactionDirect(activeSection),
                icon: const Icon(Icons.add),
                label: Text(t.builderAddReaction),
                style: FilledButton.styleFrom(minimumSize: const Size(48, 48)),
              ),
            ],
          ),
        ),
        if (otherBranchEmpty) ...[
          const SizedBox(height: 10),
          InkWell(
            borderRadius: BorderRadius.circular(12),
            onTap: () => _controller.selectBranch(!isTrueSelected),
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 48),
              child: Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 12,
                  vertical: 12,
                ),
                decoration: BoxDecoration(
                  color: colors.surfaceContainerHighest,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: colors.outlineVariant),
                ),
                child: Row(
                  children: [
                    Icon(Icons.info_outline, size: 18, color: colors.onSurface),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        t.builderOtherBranchEmptyHint(otherBranchName),
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: colors.onSurface,
                        ),
                      ),
                    ),
                    Icon(Icons.chevron_right, color: colors.onSurfaceVariant),
                  ],
                ),
              ),
            ),
          ),
        ],
      ],
    );
  }
}

class _FlowLine extends StatelessWidget {
  const _FlowLine();

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Container(
        width: 2,
        height: 22,
        color: Theme.of(context).colorScheme.outlineVariant,
      ),
    );
  }
}

class _FlowConnector extends StatelessWidget {
  const _FlowConnector({required this.tooltip, required this.onInsert});

  final String tooltip;
  final VoidCallback onInsert;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(width: 2, height: 10, color: colors.outlineVariant),
        IconButton.outlined(
          onPressed: onInsert,
          tooltip: tooltip,
          icon: const Icon(Icons.add, size: 18),
          style: IconButton.styleFrom(
            side: BorderSide(color: colors.outlineVariant),
            backgroundColor: colors.surface,
          ),
        ),
        Container(width: 2, height: 10, color: colors.outlineVariant),
      ],
    );
  }
}
