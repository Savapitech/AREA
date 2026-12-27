import 'package:material_ui/material_ui.dart';

import '../../api/models.dart';
import '../../controllers/workflow_builder_controller.dart';
import '../../l10n/app_localizations.dart';
import '../service_logo.dart';
import 'builder_helpers.dart';

class NodeConfigSheet extends StatefulWidget {
  const NodeConfigSheet({
    super.key,
    required this.node,
    required this.services,
    required this.keyPaths,
    required this.isNameTaken,
  });

  final WorkflowNode node;
  final List<CatalogueService> services;
  final List<KeyPathOption> keyPaths;
  final bool Function(String name) isNameTaken;

  @override
  State<NodeConfigSheet> createState() => _NodeConfigSheetState();
}

class _NodeConfigSheetState extends State<NodeConfigSheet> {
  late String _service;
  late String _operation;
  late Map<String, dynamic> _config;
  late final TextEditingController _nameController;
  final Map<String, TextEditingController> _paramControllers = {};
  String? _nameError;

  CatalogueService? get _selectedService {
    for (final s in widget.services) {
      if (s.name == _service) return s;
    }
    return null;
  }

  List<CatalogueOperation> get _availableOperations {
    return _selectedService?.operationsFor(widget.node.type) ?? const [];
  }

  CatalogueOperation? get _selectedOperation {
    for (final op in _availableOperations) {
      if (op.name == _operation) return op;
    }
    return null;
  }

  @override
  void initState() {
    super.initState();
    _service = widget.node.service;
    _operation = widget.node.operation;
    _config = Map<String, dynamic>.from(widget.node.config);
    _nameController = TextEditingController(text: widget.node.name);
    _syncParamControllers();
  }

  @override
  void dispose() {
    _nameController.dispose();
    for (final c in _paramControllers.values) {
      c.dispose();
    }
    super.dispose();
  }

  void _syncParamControllers() {
    final op = _selectedOperation;
    final desiredKeys = op == null
        ? const <String>{}
        : op.params
              .where((p) => p.type != 'boolean')
              .map((p) => p.name)
              .toSet();

    final toRemove = _paramControllers.keys
        .where((k) => !desiredKeys.contains(k))
        .toList();
    for (final key in toRemove) {
      _paramControllers.remove(key)?.dispose();
    }

    if (op == null) return;
    for (final param in op.params) {
      if (param.type == 'boolean') continue;
      final existing = _paramControllers[param.name];
      final rawValue = _config[param.name];
      final text = rawValue == null ? '' : rawValue.toString();
      if (existing == null) {
        _paramControllers[param.name] = TextEditingController(text: text);
      } else if (existing.text != text) {
        existing.text = text;
      }
    }
  }

  void _selectService(String serviceName) {
    if (_service == serviceName) return;
    setState(() {
      _service = serviceName;
      final ops = _availableOperations;
      if (ops.length == 1) {
        _operation = ops.first.name;
      } else {
        _operation = '';
      }
      _config = {};
      _syncParamControllers();
    });
  }

  void _selectOperation(String operationName) {
    if (_operation == operationName) return;
    setState(() {
      _operation = operationName;
      _config = {};
      _syncParamControllers();
    });
  }

  void _updateParamValue(CatalogueParam param, String rawText) {
    if (rawText.isEmpty) {
      _config.remove(param.name);
      return;
    }
    if (param.type == 'number' && !rawText.contains('{{')) {
      final parsed = num.tryParse(rawText.trim());
      if (parsed != null) {
        _config[param.name] = parsed;
        return;
      }
    }
    _config[param.name] = rawText;
  }

  Future<void> _openServicePicker() async {
    final t = AppLocalizations.of(context);
    final selected = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: true,
      builder: (sheetContext) {
        final theme = Theme.of(sheetContext);
        final colors = theme.colorScheme;
        return ConstrainedBox(
          constraints: BoxConstraints(
            maxHeight: MediaQuery.of(sheetContext).size.height * 0.7,
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 4, 20, 12),
                child: Text(
                  t.builderConfigServicePlaceholder,
                  style: theme.textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
              const Divider(height: 1),
              Flexible(
                child: ListView.builder(
                  shrinkWrap: true,
                  itemCount: widget.services.length,
                  itemBuilder: (context, index) {
                    final service = widget.services[index];
                    final opsCount = service
                        .operationsFor(widget.node.type)
                        .length;
                    final isCurrent = service.name == _service;
                    return ListTile(
                      leading: ServiceAvatar(
                        service: service.name,
                        radius: 20,
                      ),
                      title: Text(
                        formatServiceName(service.name),
                        style: theme.textTheme.titleSmall?.copyWith(
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      subtitle: Text('$opsCount'),
                      trailing: isCurrent
                          ? Icon(Icons.check, color: colors.primary)
                          : null,
                      onTap: () => Navigator.of(sheetContext).pop(service.name),
                    );
                  },
                ),
              ),
              const SizedBox(height: 12),
            ],
          ),
        );
      },
    );

    if (selected != null) {
      _selectService(selected);
    }
  }

  Future<void> _openOperationPicker() async {
    final t = AppLocalizations.of(context);
    final ops = _availableOperations;
    if (ops.isEmpty) return;

    final selected = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: true,
      builder: (sheetContext) {
        final theme = Theme.of(sheetContext);
        final colors = theme.colorScheme;
        return ConstrainedBox(
          constraints: BoxConstraints(
            maxHeight: MediaQuery.of(sheetContext).size.height * 0.75,
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 4, 20, 12),
                child: Text(
                  t.builderConfigOperationPlaceholder,
                  style: theme.textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
              const Divider(height: 1),
              Flexible(
                child: ListView.separated(
                  shrinkWrap: true,
                  itemCount: ops.length,
                  separatorBuilder: (_, _) => const Divider(height: 1),
                  itemBuilder: (context, index) {
                    final op = ops[index];
                    final isCurrent = op.name == _operation;
                    return ListTile(
                      contentPadding: const EdgeInsets.symmetric(
                        horizontal: 20,
                        vertical: 6,
                      ),
                      title: Text(
                        formatOperationName(op.name),
                        style: theme.textTheme.titleSmall?.copyWith(
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      subtitle: op.description.isNotEmpty
                          ? Padding(
                              padding: const EdgeInsets.only(top: 4),
                              child: Text(op.description),
                            )
                          : null,
                      trailing: isCurrent
                          ? Icon(Icons.check, color: colors.primary)
                          : null,
                      onTap: () => Navigator.of(sheetContext).pop(op.name),
                    );
                  },
                ),
              ),
              const SizedBox(height: 12),
            ],
          ),
        );
      },
    );

    if (selected != null) {
      _selectOperation(selected);
    }
  }

  Future<void> _openVariablePicker(CatalogueParam param) async {
    final t = AppLocalizations.of(context);
    final grouped = <String, List<KeyPathOption>>{};
    for (final option in widget.keyPaths) {
      grouped.putIfAbsent(option.nodeName, () => []).add(option);
    }

    final chosenPath = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: true,
      builder: (sheetContext) {
        final theme = Theme.of(sheetContext);
        final colors = theme.colorScheme;
        return ConstrainedBox(
          constraints: BoxConstraints(
            maxHeight: MediaQuery.of(sheetContext).size.height * 0.7,
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 4, 20, 12),
                child: Text(
                  t.builderVariablePickerTitle,
                  style: theme.textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
              const Divider(height: 1),
              Flexible(
                child: ListView(
                  shrinkWrap: true,
                  padding: const EdgeInsets.fromLTRB(20, 12, 20, 24),
                  children: [
                    for (final entry in grouped.entries) ...[
                      Text(
                        entry.key,
                        style: theme.textTheme.labelLarge?.copyWith(
                          fontWeight: FontWeight.w700,
                          color: colors.onSurfaceVariant,
                        ),
                      ),
                      const SizedBox(height: 8),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: entry.value
                            .map(
                              (opt) => ActionChip(
                                avatar: const Icon(Icons.data_object, size: 16),
                                label: Text(opt.key),
                                onPressed: () =>
                                    Navigator.of(sheetContext).pop(opt.path),
                              ),
                            )
                            .toList(growable: false),
                      ),
                      const SizedBox(height: 16),
                    ],
                  ],
                ),
              ),
            ],
          ),
        );
      },
    );

    if (chosenPath == null || !mounted) return;
    final controller = _paramControllers[param.name];
    if (controller == null) return;

    final current = controller.text;
    final String nextText;
    if (param.type == 'number' || current.isEmpty) {
      nextText = chosenPath;
    } else {
      final selection = controller.selection;
      if (selection.isValid &&
          selection.start >= 0 &&
          selection.end <= current.length) {
        nextText = current.replaceRange(
          selection.start,
          selection.end,
          chosenPath,
        );
      } else {
        nextText = '$current $chosenPath';
      }
    }

    setState(() {
      controller.value = TextEditingValue(
        text: nextText,
        selection: TextSelection.collapsed(offset: nextText.length),
      );
      _updateParamValue(param, nextText);
    });
  }

  void _apply() {
    final t = AppLocalizations.of(context);
    final trimmedName = _nameController.text.trim();
    if (!WorkflowBuilderController.nodeNamePattern.hasMatch(trimmedName)) {
      setState(() => _nameError = t.builderConfigNodeNameInvalid);
      return;
    }
    if (widget.isNameTaken(trimmedName)) {
      setState(() => _nameError = t.builderConfigNodeNameDuplicate);
      return;
    }

    final updated = widget.node.copyWith(
      name: trimmedName,
      service: _service,
      operation: _operation,
      config: Map<String, dynamic>.from(_config),
    );
    Navigator.of(context).pop(updated);
  }

  @override
  Widget build(BuildContext context) {
    final t = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final op = _selectedOperation;

    return DraggableScrollableSheet(
      expand: false,
      initialChildSize: 0.85,
      minChildSize: 0.5,
      maxChildSize: 0.95,
      builder: (context, scrollController) {
        return Padding(
          padding: EdgeInsets.only(
            bottom: MediaQuery.of(context).viewInsets.bottom,
          ),
          child: Column(
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 0, 12, 12),
                child: Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 8,
                        vertical: 4,
                      ),
                      decoration: BoxDecoration(
                        color: colors.primary,
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Text(
                        nodeKindLabel(t, widget.node.type),
                        style: theme.textTheme.labelSmall?.copyWith(
                          color: colors.onPrimary,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Text(
                        t.builderConfigTitle,
                        style: theme.textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                    IconButton(
                      icon: const Icon(Icons.close),
                      tooltip: t.builderConfigCloseTooltip,
                      onPressed: () => Navigator.of(context).pop(),
                    ),
                  ],
                ),
              ),
              const Divider(height: 1),
              Expanded(
                child: ListView(
                  controller: scrollController,
                  padding: const EdgeInsets.fromLTRB(20, 16, 20, 24),
                  children: [
                    if (widget.services.isEmpty)
                      Container(
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(
                          color: colors.surfaceContainerHighest,
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Text(
                          t.builderConfigNoServices,
                          style: theme.textTheme.bodyMedium?.copyWith(
                            color: colors.onSurfaceVariant,
                          ),
                        ),
                      )
                    else ...[
                      _SelectorTile(
                        label: t.builderConfigServiceLabel,
                        value: _service.isNotEmpty
                            ? formatServiceName(_service)
                            : null,
                        placeholder: t.builderConfigServicePlaceholder,
                        leading: _service.isNotEmpty
                            ? ServiceLogo(service: _service, size: 22)
                            : Icon(
                                Icons.extension_outlined,
                                color: colors.onSurface,
                              ),
                        onTap: _openServicePicker,
                      ),
                      const SizedBox(height: 12),
                      _SelectorTile(
                        label: t.builderConfigOperationLabel,
                        value: _operation.isNotEmpty
                            ? formatOperationName(_operation)
                            : null,
                        placeholder: t.builderConfigOperationPlaceholder,
                        subtitle: op?.description,
                        leading: Icon(
                          nodeKindIcon(widget.node.type),
                          color: colors.onSurface,
                        ),
                        enabled: _service.isNotEmpty,
                        onTap: _openOperationPicker,
                      ),
                    ],
                    if (op != null) ...[
                      const SizedBox(height: 20),
                      Text(
                        t.builderConfigParamsTitle,
                        style: theme.textTheme.titleSmall?.copyWith(
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      const SizedBox(height: 10),
                      if (op.params.isEmpty)
                        Text(
                          t.builderConfigNoParams,
                          style: theme.textTheme.bodyMedium?.copyWith(
                            color: colors.onSurfaceVariant,
                          ),
                        )
                      else
                        for (final param in op.params) ...[
                          _buildParamField(context, param),
                          const SizedBox(height: 14),
                        ],
                      if (op.outputKeys.isNotEmpty) ...[
                        const SizedBox(height: 8),
                        Text(
                          t.builderConfigOutputsTitle,
                          style: theme.textTheme.titleSmall?.copyWith(
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        const SizedBox(height: 8),
                        Wrap(
                          spacing: 6,
                          runSpacing: 6,
                          children: op.outputKeys
                              .map(
                                (key) => Container(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 10,
                                    vertical: 5,
                                  ),
                                  decoration: BoxDecoration(
                                    color: colors.surfaceContainerHighest,
                                    borderRadius: BorderRadius.circular(999),
                                  ),
                                  child: Text(
                                    key,
                                    style: theme.textTheme.labelMedium
                                        ?.copyWith(color: colors.onSurface),
                                  ),
                                ),
                              )
                              .toList(growable: false),
                        ),
                      ],
                    ],
                    const SizedBox(height: 20),
                    const Divider(),
                    const SizedBox(height: 16),
                    TextField(
                      controller: _nameController,
                      onChanged: (_) {
                        if (_nameError != null) {
                          setState(() => _nameError = null);
                        }
                      },
                      decoration: InputDecoration(
                        labelText: t.builderConfigNodeNameLabel,
                        helperText: t.builderConfigNodeNameHelper,
                        helperMaxLines: 2,
                        errorText: _nameError,
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              const Divider(height: 1),
              SafeArea(
                top: false,
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(20, 12, 20, 12),
                  child: SizedBox(
                    width: double.infinity,
                    height: 48,
                    child: FilledButton(
                      onPressed: _apply,
                      child: Text(t.builderConfigApply),
                    ),
                  ),
                ),
              ),
            ],
          ),
        );
      },
    );
  }

  Widget _buildParamField(BuildContext context, CatalogueParam param) {
    final t = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final colors = theme.colorScheme;

    if (param.type == 'boolean') {
      return Container(
        decoration: BoxDecoration(
          border: Border.all(color: colors.outlineVariant),
          borderRadius: BorderRadius.circular(12),
        ),
        child: SwitchListTile(
          value: _config[param.name] == true,
          onChanged: (value) {
            setState(() => _config[param.name] = value);
          },
          title: Text(
            formatOperationName(param.name),
            style: theme.textTheme.titleSmall?.copyWith(
              fontWeight: FontWeight.w600,
            ),
          ),
          subtitle: param.description.isNotEmpty
              ? Text(param.description)
              : null,
        ),
      );
    }

    final controller = _paramControllers[param.name]!;
    final isNumber = param.type == 'number';
    final label = param.required
        ? '${formatOperationName(param.name)} *'
        : formatOperationName(param.name);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        TextField(
          controller: controller,
          keyboardType: isNumber
              ? const TextInputType.numberWithOptions(
                  decimal: true,
                  signed: true,
                )
              : TextInputType.multiline,
          maxLines: isNumber ? 1 : null,
          onChanged: (value) => _updateParamValue(param, value),
          decoration: InputDecoration(
            labelText: label,
            helperText: param.description.isNotEmpty ? param.description : null,
            helperMaxLines: 3,
            border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
          ),
        ),
        if (widget.keyPaths.isNotEmpty) ...[
          const SizedBox(height: 6),
          Align(
            alignment: Alignment.centerLeft,
            child: Tooltip(
              message: t.builderInsertVariableTooltip,
              child: OutlinedButton.icon(
                onPressed: () => _openVariablePicker(param),
                icon: const Icon(Icons.data_object, size: 18),
                label: Text(t.builderInsertVariable),
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size(48, 48),
                ),
              ),
            ),
          ),
        ],
      ],
    );
  }
}

class _SelectorTile extends StatelessWidget {
  const _SelectorTile({
    required this.label,
    required this.value,
    required this.placeholder,
    required this.leading,
    required this.onTap,
    this.subtitle,
    this.enabled = true,
  });

  final String label;
  final String? value;
  final String placeholder;
  final String? subtitle;
  final Widget leading;
  final VoidCallback onTap;
  final bool enabled;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;

    return Opacity(
      opacity: enabled ? 1.0 : 0.5,
      child: Material(
        color: colors.surface,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
          side: BorderSide(color: colors.outlineVariant),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: enabled ? onTap : null,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 56),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
              child: Row(
                children: [
                  leading,
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          label,
                          style: theme.textTheme.labelSmall?.copyWith(
                            color: colors.onSurfaceVariant,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          value ?? placeholder,
                          style: theme.textTheme.titleSmall?.copyWith(
                            fontWeight: value != null
                                ? FontWeight.w600
                                : FontWeight.w400,
                            color: value != null
                                ? colors.onSurface
                                : colors.onSurfaceVariant,
                          ),
                        ),
                        if (subtitle != null && subtitle!.isNotEmpty) ...[
                          const SizedBox(height: 2),
                          Text(
                            subtitle!,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: theme.textTheme.bodySmall?.copyWith(
                              color: colors.onSurfaceVariant,
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                  const SizedBox(width: 8),
                  Icon(Icons.expand_more, color: colors.onSurfaceVariant),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
