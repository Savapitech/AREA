import 'package:flutter/foundation.dart';

import '../api/api_client.dart';
import '../api/models.dart';

enum BuilderSection { main, trueBranch, falseBranch }

enum BuilderErrorKind {
  stepIncomplete,
  paramRequired,
  paramInvalidType,
  unknownOperation,
  invalidNodeName,
  duplicateNodeName,
  conditionBranches,
  keyPathUnclosed,
  keyPathInvalid,
  keyPathUnknownNode,
  keyPathNotAccessible,
  keyPathUnknownOutput,
  workflowNameRequired,
  raw,
}

class BuilderError {
  const BuilderError(
    this.kind, {
    this.nodeName,
    this.paramName,
    this.expectedType,
    this.sourceNode,
    this.targetNode,
    this.expression,
    this.rawMessage,
  });

  final BuilderErrorKind kind;
  final String? nodeName;
  final String? paramName;
  final String? expectedType;
  final String? sourceNode;
  final String? targetNode;
  final String? expression;
  final String? rawMessage;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is BuilderError &&
          kind == other.kind &&
          nodeName == other.nodeName &&
          paramName == other.paramName &&
          expectedType == other.expectedType &&
          sourceNode == other.sourceNode &&
          targetNode == other.targetNode &&
          expression == other.expression &&
          rawMessage == other.rawMessage;

  @override
  int get hashCode => Object.hash(
    kind,
    nodeName,
    paramName,
    expectedType,
    sourceNode,
    targetNode,
    expression,
    rawMessage,
  );
}

class KeyPathOption {
  const KeyPathOption({
    required this.nodeName,
    required this.key,
    required this.path,
  });

  final String nodeName;
  final String key;
  final String path;
}

class WorkflowBuilderController extends ChangeNotifier {
  WorkflowBuilderController(this._api, {this.workflowId})
    : _action = WorkflowNode(
        id: generateUuidV4(),
        name: 'trigger',
        type: WorkflowNodeType.action,
        service: '',
        operation: '',
      );

  static final RegExp nodeNamePattern = RegExp(r'^[a-z][a-z0-9_]*$');
  static final RegExp _nodeIndexErrorPattern = RegExp(r'graph\.nodes\.(\d+)');

  final ApiClient _api;
  final String? workflowId;

  bool get isEditing => workflowId != null;

  bool _isLoading = true;
  bool _isSaving = false;
  bool _notFound = false;
  Object? _loadError;
  bool _isLocked = false;
  bool _genericSaveError = false;
  List<BuilderError> _saveErrors = const [];
  Set<String> _failingNodeIds = const {};
  bool _hasUnsavedChanges = false;

  List<CatalogueService> _catalogue = const [];
  String _workflowName = '';
  WorkflowNode _action;
  List<WorkflowNode> _beforeCondition = [];
  WorkflowNode? _condition;
  List<WorkflowNode> _trueBranch = [];
  List<WorkflowNode> _falseBranch = [];
  bool _selectedBranchIsTrue = true;

  bool get isLoading => _isLoading;
  bool get isSaving => _isSaving;
  bool get notFound => _notFound;
  Object? get loadError => _loadError;
  bool get isLocked => _isLocked;
  bool get genericSaveError => _genericSaveError;
  List<BuilderError> get saveErrors => List.unmodifiable(_saveErrors);
  Set<String> get failingNodeIds => Set.unmodifiable(_failingNodeIds);
  bool get hasUnsavedChanges => _hasUnsavedChanges;

  List<CatalogueService> get catalogue => List.unmodifiable(_catalogue);
  String get workflowName => _workflowName;
  WorkflowNode get action => _action;
  List<WorkflowNode> get beforeCondition => List.unmodifiable(_beforeCondition);
  WorkflowNode? get condition => _condition;
  List<WorkflowNode> get trueBranch => List.unmodifiable(_trueBranch);
  List<WorkflowNode> get falseBranch => List.unmodifiable(_falseBranch);
  bool get selectedBranchIsTrue => _selectedBranchIsTrue;
  bool get hasCondition => _condition != null;

  List<WorkflowNode> get activeBranchNodes =>
      _selectedBranchIsTrue ? trueBranch : falseBranch;

  List<WorkflowNode> get allNodes => [
    _action,
    ..._beforeCondition,
    ?_condition,
    ..._trueBranch,
    ..._falseBranch,
  ];

  Future<void> load() async {
    _isLoading = true;
    _loadError = null;
    _notFound = false;
    notifyListeners();

    try {
      if (workflowId == null) {
        _catalogue = await _api.getCatalogue();
      } else {
        final results = await Future.wait<Object>([
          _api.getCatalogue(),
          _api.getWorkflow(workflowId!),
        ]);
        _catalogue = results[0] as List<CatalogueService>;
        final detail = results[1] as WorkflowDetail;
        _workflowName = detail.workflow.name;
        _applyGraph(detail.graph);
      }
      _hasUnsavedChanges = false;
    } on ApiException catch (e) {
      if (e.statusCode == 404) {
        _notFound = true;
      }
      _loadError = e;
    } catch (e) {
      _loadError = e;
    } finally {
      _isLoading = false;
      notifyListeners();
    }
  }

  void _applyGraph(WorkflowGraph graph) {
    if (graph.nodes.isEmpty) {
      _action = WorkflowNode(
        id: generateUuidV4(),
        name: 'trigger',
        type: WorkflowNodeType.action,
        service: '',
        operation: '',
      );
      _beforeCondition = [];
      _condition = null;
      _trueBranch = [];
      _falseBranch = [];
      return;
    }

    final nodesById = <String, WorkflowNode>{
      for (final node in graph.nodes) node.id: node,
    };
    final outgoing = <String, List<WorkflowEdge>>{};
    for (final edge in graph.edges) {
      outgoing.putIfAbsent(edge.sourceNodeId, () => []).add(edge);
    }

    final actionNode = graph.nodes.firstWhere(
      (n) => n.type == WorkflowNodeType.action,
      orElse: () => graph.nodes.first,
    );

    final visited = <String>{actionNode.id};
    final before = <WorkflowNode>[];
    WorkflowNode? cond;
    final trueList = <WorkflowNode>[];
    final falseList = <WorkflowNode>[];

    void walkBranch(String startId, List<WorkflowNode> target) {
      String? currentId = startId;
      while (currentId != null && !visited.contains(currentId)) {
        final node = nodesById[currentId];
        if (node == null) break;
        visited.add(currentId);
        target.add(node);
        final nextEdges = outgoing[currentId];
        currentId = (nextEdges != null && nextEdges.isNotEmpty)
            ? nextEdges.first.targetNodeId
            : null;
      }
    }

    String? currentId = (outgoing[actionNode.id]?.isNotEmpty ?? false)
        ? outgoing[actionNode.id]!.first.targetNodeId
        : null;

    while (currentId != null && !visited.contains(currentId)) {
      final node = nodesById[currentId];
      if (node == null) break;
      visited.add(currentId);

      if (node.type == WorkflowNodeType.condition) {
        cond = node;
        final condEdges = outgoing[node.id] ?? const [];
        for (final edge in condEdges) {
          if (edge.branch == 'true') {
            walkBranch(edge.targetNodeId, trueList);
          } else if (edge.branch == 'false') {
            walkBranch(edge.targetNodeId, falseList);
          }
        }
        break;
      }

      before.add(node);
      final nextEdges = outgoing[currentId];
      currentId = (nextEdges != null && nextEdges.isNotEmpty)
          ? nextEdges.first.targetNodeId
          : null;
    }

    _action = actionNode;
    _beforeCondition = before;
    _condition = cond;
    _trueBranch = trueList;
    _falseBranch = falseList;
    _selectedBranchIsTrue = true;
  }

  WorkflowGraph toGraph() {
    final orderedNodes = allNodes;
    final positionedNodes = <WorkflowNode>[
      for (var i = 0; i < orderedNodes.length; i++)
        orderedNodes[i].copyWith(position: i),
    ];

    final edges = <WorkflowEdge>[];
    var previousId = _action.id;

    for (final node in _beforeCondition) {
      edges.add(WorkflowEdge(sourceNodeId: previousId, targetNodeId: node.id));
      previousId = node.id;
    }

    final cond = _condition;
    if (cond != null) {
      edges.add(WorkflowEdge(sourceNodeId: previousId, targetNodeId: cond.id));

      if (_trueBranch.isNotEmpty) {
        edges.add(
          WorkflowEdge(
            sourceNodeId: cond.id,
            targetNodeId: _trueBranch.first.id,
            branch: 'true',
          ),
        );
        for (var i = 0; i < _trueBranch.length - 1; i++) {
          edges.add(
            WorkflowEdge(
              sourceNodeId: _trueBranch[i].id,
              targetNodeId: _trueBranch[i + 1].id,
            ),
          );
        }
      }

      if (_falseBranch.isNotEmpty) {
        edges.add(
          WorkflowEdge(
            sourceNodeId: cond.id,
            targetNodeId: _falseBranch.first.id,
            branch: 'false',
          ),
        );
        for (var i = 0; i < _falseBranch.length - 1; i++) {
          edges.add(
            WorkflowEdge(
              sourceNodeId: _falseBranch[i].id,
              targetNodeId: _falseBranch[i + 1].id,
            ),
          );
        }
      }
    }

    return WorkflowGraph(nodes: positionedNodes, edges: edges);
  }

  void setWorkflowName(String value) {
    if (_workflowName == value) return;
    _workflowName = value;
    _hasUnsavedChanges = true;
    notifyListeners();
  }

  void selectBranch(bool isTrue) {
    if (_selectedBranchIsTrue == isTrue) return;
    _selectedBranchIsTrue = isTrue;
    notifyListeners();
  }

  String nextNodeName(WorkflowNodeType type) {
    final existing = allNodes.map((n) => n.name).toSet();
    final prefix = switch (type) {
      WorkflowNodeType.action => 'trigger',
      WorkflowNodeType.condition => 'condition',
      WorkflowNodeType.reaction => 'reaction',
    };
    if (type != WorkflowNodeType.reaction && !existing.contains(prefix)) {
      return prefix;
    }
    var index = 1;
    while (existing.contains('${prefix}_$index')) {
      index++;
    }
    return '${prefix}_$index';
  }

  bool isNodeNameTaken(String name, {String? excludingNodeId}) {
    return allNodes.any(
      (node) => node.name == name && node.id != excludingNodeId,
    );
  }

  WorkflowNode addReaction({required BuilderSection section, int? insertAt}) {
    final node = WorkflowNode(
      id: generateUuidV4(),
      name: nextNodeName(WorkflowNodeType.reaction),
      type: WorkflowNodeType.reaction,
      service: '',
      operation: '',
    );

    final list = _listForSection(section);
    final index = (insertAt ?? list.length).clamp(0, list.length);
    list.insert(index, node);
    _clearTransientFeedback();
    _hasUnsavedChanges = true;
    notifyListeners();
    return node;
  }

  WorkflowNode? addCondition({int? insertAt}) {
    if (_condition != null) return null;
    final node = WorkflowNode(
      id: generateUuidV4(),
      name: nextNodeName(WorkflowNodeType.condition),
      type: WorkflowNodeType.condition,
      service: '',
      operation: '',
    );

    final splitIndex = (insertAt ?? _beforeCondition.length).clamp(
      0,
      _beforeCondition.length,
    );
    final movedToTrue = _beforeCondition.sublist(splitIndex);
    _beforeCondition = _beforeCondition.sublist(0, splitIndex);
    _condition = node;
    _trueBranch = List<WorkflowNode>.of(movedToTrue);
    _falseBranch = [];
    _selectedBranchIsTrue = true;
    _clearTransientFeedback();
    _hasUnsavedChanges = true;
    notifyListeners();
    return node;
  }

  void updateNode(WorkflowNode updated) {
    if (_action.id == updated.id) {
      _action = updated;
    } else if (_condition?.id == updated.id) {
      _condition = updated;
    } else if (!_replaceInList(_beforeCondition, updated) &&
        !_replaceInList(_trueBranch, updated) &&
        !_replaceInList(_falseBranch, updated)) {
      return;
    }

    if (_failingNodeIds.contains(updated.id)) {
      _failingNodeIds = Set<String>.of(_failingNodeIds)..remove(updated.id);
    }
    _hasUnsavedChanges = true;
    notifyListeners();
  }

  void removeNode(String nodeId) {
    if (_action.id == nodeId) return;
    if (_condition?.id == nodeId) {
      removeCondition();
      return;
    }
    final removed =
        _removeFromList(_beforeCondition, nodeId) ||
        _removeFromList(_trueBranch, nodeId) ||
        _removeFromList(_falseBranch, nodeId);
    if (!removed) return;

    _failingNodeIds = Set<String>.of(_failingNodeIds)..remove(nodeId);
    _hasUnsavedChanges = true;
    notifyListeners();
  }

  void removeCondition({bool keepTrueBranch = false}) {
    if (_condition == null) return;
    if (keepTrueBranch) {
      _beforeCondition = [..._beforeCondition, ..._trueBranch];
    }
    _condition = null;
    _trueBranch = [];
    _falseBranch = [];
    _selectedBranchIsTrue = true;
    _clearTransientFeedback();
    _hasUnsavedChanges = true;
    notifyListeners();
  }

  bool canMoveReaction(String nodeId, int delta) {
    for (final list in [_beforeCondition, _trueBranch, _falseBranch]) {
      final index = list.indexWhere((n) => n.id == nodeId);
      if (index != -1) {
        final target = index + delta;
        return target >= 0 && target < list.length;
      }
    }
    return false;
  }

  void moveReaction(String nodeId, int delta) {
    for (final list in [_beforeCondition, _trueBranch, _falseBranch]) {
      final index = list.indexWhere((n) => n.id == nodeId);
      if (index != -1) {
        final target = index + delta;
        if (target < 0 || target >= list.length) return;
        final item = list.removeAt(index);
        list.insert(target, item);
        _hasUnsavedChanges = true;
        notifyListeners();
        return;
      }
    }
  }

  List<CatalogueService> servicesFor(WorkflowNodeType type) {
    return _catalogue
        .where((service) => service.operationsFor(type).isNotEmpty)
        .toList(growable: false);
  }

  CatalogueOperation? findOperation(WorkflowNode node) {
    if (!node.isConfigured) return null;
    for (final service in _catalogue) {
      if (service.name == node.service) {
        for (final op in service.operationsFor(node.type)) {
          if (op.name == node.operation) {
            return op;
          }
        }
      }
    }
    return null;
  }

  List<KeyPathOption> availableKeyPathsFor(String nodeId) {
    final ancestors = _ancestorsOf(nodeId);
    final options = <KeyPathOption>[];
    for (final ancestor in ancestors) {
      final op = findOperation(ancestor);
      if (op == null) continue;
      for (final key in op.outputKeys) {
        options.add(
          KeyPathOption(
            nodeName: ancestor.name,
            key: key,
            path: '{{ ${ancestor.name}.$key }}',
          ),
        );
      }
    }
    return options;
  }

  List<WorkflowNode> _ancestorsOf(String nodeId) {
    if (nodeId == _action.id) return const [];

    final beforeIdx = _beforeCondition.indexWhere((n) => n.id == nodeId);
    if (beforeIdx != -1) {
      return [_action, ..._beforeCondition.sublist(0, beforeIdx)];
    }

    if (_condition != null && _condition!.id == nodeId) {
      return [_action, ..._beforeCondition];
    }

    final trueIdx = _trueBranch.indexWhere((n) => n.id == nodeId);
    if (trueIdx != -1) {
      return [
        _action,
        ..._beforeCondition,
        ?_condition,
        ..._trueBranch.sublist(0, trueIdx),
      ];
    }

    final falseIdx = _falseBranch.indexWhere((n) => n.id == nodeId);
    if (falseIdx != -1) {
      return [
        _action,
        ..._beforeCondition,
        ?_condition,
        ..._falseBranch.sublist(0, falseIdx),
      ];
    }

    return const [];
  }

  Future<bool> save() async {
    if (_isSaving) return false;

    _saveErrors = const [];
    _failingNodeIds = const {};
    _isLocked = false;
    _genericSaveError = false;

    if (!_validateLocally()) {
      notifyListeners();
      return false;
    }

    _isSaving = true;
    notifyListeners();

    final graph = toGraph();
    try {
      if (workflowId != null) {
        await _api.updateWorkflow(
          workflowId!,
          name: _workflowName.trim(),
          graph: graph,
        );
      } else {
        await _api.createWorkflow(name: _workflowName.trim(), graph: graph);
      }
      _hasUnsavedChanges = false;
      return true;
    } on SaveWorkflowException catch (e) {
      if (e.locked) {
        _isLocked = true;
      } else {
        _applyServerErrors(e.messages, graph.nodes);
      }
      return false;
    } catch (_) {
      _genericSaveError = true;
      return false;
    } finally {
      _isSaving = false;
      notifyListeners();
    }
  }

  Future<bool> saveAsCopy(String copyName) async {
    if (_isSaving) return false;

    _saveErrors = const [];
    _failingNodeIds = const {};
    _genericSaveError = false;

    if (!_validateLocally()) {
      notifyListeners();
      return false;
    }

    _isSaving = true;
    notifyListeners();

    final graph = toGraph().withNewIds();
    try {
      await _api.createWorkflow(name: copyName.trim(), graph: graph);
      _isLocked = false;
      _hasUnsavedChanges = false;
      return true;
    } on SaveWorkflowException catch (e) {
      _applyServerErrors(e.messages, graph.nodes);
      return false;
    } catch (_) {
      _genericSaveError = true;
      return false;
    } finally {
      _isSaving = false;
      notifyListeners();
    }
  }

  bool _validateLocally() {
    final errors = <BuilderError>[];
    final failing = <String>{};

    void addError(BuilderError error, [String? nodeId]) {
      if (!errors.contains(error)) {
        errors.add(error);
      }
      if (nodeId != null) {
        failing.add(nodeId);
      }
    }

    final seenNames = <String>{};
    for (final node in allNodes) {
      if (!nodeNamePattern.hasMatch(node.name)) {
        addError(
          BuilderError(BuilderErrorKind.invalidNodeName, nodeName: node.name),
          node.id,
        );
      } else if (!seenNames.add(node.name)) {
        addError(
          BuilderError(BuilderErrorKind.duplicateNodeName, nodeName: node.name),
          node.id,
        );
      }

      if (!node.isConfigured) {
        addError(
          BuilderError(BuilderErrorKind.stepIncomplete, nodeName: node.name),
          node.id,
        );
        continue;
      }

      final op = findOperation(node);
      if (op == null) continue;

      for (final param in op.params) {
        final value = node.config[param.name];
        final isEmpty =
            value == null || (value is String && value.trim().isEmpty);
        if (isEmpty) {
          if (param.required) {
            addError(
              BuilderError(
                BuilderErrorKind.paramRequired,
                nodeName: node.name,
                paramName: param.name,
              ),
              node.id,
            );
          }
          continue;
        }
        if (value is String && value.contains('{{')) {
          continue;
        }
        if (param.type == 'number' &&
            value is! num &&
            num.tryParse(value.toString().trim()) == null) {
          addError(
            BuilderError(
              BuilderErrorKind.paramInvalidType,
              nodeName: node.name,
              paramName: param.name,
              expectedType: 'number',
            ),
            node.id,
          );
        }
      }
    }

    if (_condition != null && (_trueBranch.isEmpty || _falseBranch.isEmpty)) {
      addError(
        const BuilderError(BuilderErrorKind.conditionBranches),
        _condition!.id,
      );
    }

    if (errors.isEmpty) return true;
    _saveErrors = errors;
    _failingNodeIds = failing;
    return false;
  }

  static final RegExp _nodeFieldErrorPattern = RegExp(
    r'^graph\.nodes\.(\d+)\.(\w+)\s+(.+)$',
  );
  static final RegExp _nodeConfigErrorPattern = RegExp(
    r'^Node\s+([^:]+):\s*(.+)$',
  );
  static final RegExp _paramRequiredPattern = RegExp(
    r'^([A-Za-z0-9_]+)\s+is required$',
  );
  static final RegExp _paramTypePattern = RegExp(
    r'^([A-Za-z0-9_]+)\s+must be a (string|number|boolean)$',
  );
  static final RegExp _unknownOpPattern = RegExp(
    r'^unknown (action|condition|reaction)\s+',
  );
  static final RegExp _notAccessiblePattern = RegExp(
    r'^Node "([^"]+)" is not accessible from node "([^"]+)"$',
  );
  static final RegExp _unknownOutputPattern = RegExp(
    r'^Unknown output key "([^"]+)" on node "([^"]+)"$',
  );

  void _applyServerErrors(List<String> rawMessages, List<WorkflowNode> nodes) {
    if (rawMessages.isEmpty) {
      _genericSaveError = true;
      return;
    }

    final failing = <String>{};
    final parsed = <BuilderError>[];
    final currentNodes = allNodes;

    void addParsed(BuilderError error) {
      if (!parsed.contains(error)) {
        parsed.add(error);
      }
    }

    for (final raw in rawMessages) {
      final trimmed = raw.trim();
      if (trimmed.isEmpty) continue;

      final fieldMatch = _nodeFieldErrorPattern.firstMatch(trimmed);
      if (fieldMatch != null) {
        final idx = int.tryParse(fieldMatch.group(1)!);
        final field = fieldMatch.group(2)!;
        final node = (idx != null && idx >= 0 && idx < nodes.length)
            ? nodes[idx]
            : null;
        if (node != null) {
          failing.add(
            idx! < currentNodes.length ? currentNodes[idx].id : node.id,
          );
          if (field == 'service' || field == 'operation') {
            addParsed(
              BuilderError(
                BuilderErrorKind.stepIncomplete,
                nodeName: node.name,
              ),
            );
            continue;
          }
          if (field == 'name') {
            addParsed(
              BuilderError(
                BuilderErrorKind.invalidNodeName,
                nodeName: node.name,
              ),
            );
            continue;
          }
        }
      }

      if (trimmed.startsWith('name must be longer than or equal to 1') ||
          trimmed == 'name should not be empty') {
        addParsed(const BuilderError(BuilderErrorKind.workflowNameRequired));
        continue;
      }

      if (trimmed == 'Condition must have exactly two branches' ||
          trimmed == 'Condition must have on true and one false branch') {
        if (_condition != null) failing.add(_condition!.id);
        addParsed(const BuilderError(BuilderErrorKind.conditionBranches));
        continue;
      }

      if (trimmed == 'Unclosed key path') {
        addParsed(const BuilderError(BuilderErrorKind.keyPathUnclosed));
        continue;
      }

      if (trimmed.startsWith('Invalid key path:')) {
        final expr = trimmed.substring('Invalid key path:'.length).trim();
        addParsed(
          BuilderError(BuilderErrorKind.keyPathInvalid, expression: expr),
        );
        continue;
      }

      if (trimmed.startsWith('Key path references an unknown node:')) {
        final name = trimmed
            .substring('Key path references an unknown node:'.length)
            .trim();
        addParsed(
          BuilderError(BuilderErrorKind.keyPathUnknownNode, nodeName: name),
        );
        continue;
      }

      final notAccessible = _notAccessiblePattern.firstMatch(trimmed);
      if (notAccessible != null) {
        addParsed(
          BuilderError(
            BuilderErrorKind.keyPathNotAccessible,
            sourceNode: notAccessible.group(1),
            targetNode: notAccessible.group(2),
          ),
        );
        continue;
      }

      final unknownOutput = _unknownOutputPattern.firstMatch(trimmed);
      if (unknownOutput != null) {
        addParsed(
          BuilderError(
            BuilderErrorKind.keyPathUnknownOutput,
            paramName: unknownOutput.group(1),
            nodeName: unknownOutput.group(2),
          ),
        );
        continue;
      }

      if (trimmed.startsWith('Invalid node name:')) {
        final name = trimmed.substring('Invalid node name:'.length).trim();
        addParsed(
          BuilderError(BuilderErrorKind.invalidNodeName, nodeName: name),
        );
        continue;
      }

      if (trimmed.startsWith('Duplicate node name:')) {
        final name = trimmed.substring('Duplicate node name:'.length).trim();
        addParsed(
          BuilderError(BuilderErrorKind.duplicateNodeName, nodeName: name),
        );
        continue;
      }

      final nodeConfigMatch = _nodeConfigErrorPattern.firstMatch(trimmed);
      if (nodeConfigMatch != null) {
        final rawId = nodeConfigMatch.group(1)!.trim();
        final detail = nodeConfigMatch.group(2)!.trim();
        String nodeName = rawId;
        for (var i = 0; i < nodes.length; i++) {
          if (nodes[i].id == rawId) {
            nodeName = nodes[i].name;
            failing.add(
              i < currentNodes.length ? currentNodes[i].id : nodes[i].id,
            );
            break;
          }
        }

        final reqMatch = _paramRequiredPattern.firstMatch(detail);
        if (reqMatch != null) {
          addParsed(
            BuilderError(
              BuilderErrorKind.paramRequired,
              nodeName: nodeName,
              paramName: reqMatch.group(1),
            ),
          );
          continue;
        }

        final typeMatch = _paramTypePattern.firstMatch(detail);
        if (typeMatch != null) {
          addParsed(
            BuilderError(
              BuilderErrorKind.paramInvalidType,
              nodeName: nodeName,
              paramName: typeMatch.group(1),
              expectedType: typeMatch.group(2),
            ),
          );
          continue;
        }

        if (_unknownOpPattern.hasMatch(detail)) {
          addParsed(
            BuilderError(
              BuilderErrorKind.unknownOperation,
              nodeName: nodeName,
            ),
          );
          continue;
        }

        addParsed(
          BuilderError(
            BuilderErrorKind.raw,
            rawMessage: '$nodeName: $detail',
          ),
        );
        continue;
      }

      var text = trimmed;
      final indexMatch = _nodeIndexErrorPattern.firstMatch(text);
      if (indexMatch != null) {
        final idx = int.tryParse(indexMatch.group(1)!);
        if (idx != null && idx >= 0 && idx < nodes.length) {
          final node = nodes[idx];
          failing.add(
            idx < currentNodes.length ? currentNodes[idx].id : node.id,
          );
          text = text.replaceFirst(indexMatch.group(0)!, node.name);
        }
      }

      for (var i = 0; i < nodes.length; i++) {
        final node = nodes[i];
        if (text.contains(node.id)) {
          failing.add(i < currentNodes.length ? currentNodes[i].id : node.id);
          text = text.replaceAll(node.id, node.name);
        }
      }

      addParsed(BuilderError(BuilderErrorKind.raw, rawMessage: text));
    }

    _saveErrors = parsed;
    _failingNodeIds = failing;
  }

  void _clearTransientFeedback() {
    _saveErrors = const [];
    _genericSaveError = false;
    _isLocked = false;
  }

  List<WorkflowNode> _listForSection(BuilderSection section) {
    return switch (section) {
      BuilderSection.main => _beforeCondition,
      BuilderSection.trueBranch => _trueBranch,
      BuilderSection.falseBranch => _falseBranch,
    };
  }

  bool _replaceInList(List<WorkflowNode> list, WorkflowNode updated) {
    final index = list.indexWhere((n) => n.id == updated.id);
    if (index == -1) return false;
    list[index] = updated;
    return true;
  }

  bool _removeFromList(List<WorkflowNode> list, String nodeId) {
    final index = list.indexWhere((n) => n.id == nodeId);
    if (index == -1) return false;
    list.removeAt(index);
    return true;
  }
}
