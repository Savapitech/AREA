import 'dart:math';

export 'schema_dtos.dart';

String generateUuidV4([Random? random]) {
  final rng = random ?? Random.secure();
  final bytes = List<int>.generate(16, (_) => rng.nextInt(256));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  final hex = bytes.map((b) => b.toRadixString(16).padLeft(2, '0')).join();
  return '${hex.substring(0, 8)}-'
      '${hex.substring(8, 12)}-'
      '${hex.substring(12, 16)}-'
      '${hex.substring(16, 20)}-'
      '${hex.substring(20, 32)}';
}

class LoginResponse {
  const LoginResponse({
    required this.accessToken,
    required this.tokenType,
    required this.expiresIn,
  });

  factory LoginResponse.fromJson(Map<String, dynamic> json) {
    return LoginResponse(
      accessToken: json['access_token'] as String,
      tokenType: (json['token_type'] as String?) ?? 'Bearer',
      expiresIn: (json['expires_in'] as int?) ?? 3600,
    );
  }

  final String accessToken;
  final String tokenType;
  final int expiresIn;
}

class User {
  const User({required this.id, required this.email});

  factory User.fromJson(Map<String, dynamic> json) {
    return User(id: json['id'].toString(), email: json['email'] as String);
  }

  final String id;
  final String email;
}

class Workflow {
  const Workflow({
    required this.id,
    required this.name,
    required this.enabled,
    this.description,
    this.services = const [],
    this.actionName,
    this.reactionNames = const [],
  });

  factory Workflow.fromJson(Map<String, dynamic> json) {
    final rawEnabled =
        json['enabled'] ??
        json['isEnabled'] ??
        json['active'] ??
        json['isActive'];

    return Workflow(
      id: json['id'].toString(),
      name: (json['name'] ?? json['title'] ?? '').toString(),
      enabled: rawEnabled is bool ? rawEnabled : false,
      description: json['description'] as String?,
      services: _extractServices(json),
      actionName: _extractActionName(json),
      reactionNames: _extractReactionNames(json),
    );
  }

  final String id;
  final String name;
  final bool enabled;
  final String? description;
  final List<String> services;
  final String? actionName;
  final List<String> reactionNames;

  Workflow copyWith({
    String? id,
    String? name,
    bool? enabled,
    String? description,
    List<String>? services,
    String? actionName,
    List<String>? reactionNames,
  }) {
    return Workflow(
      id: id ?? this.id,
      name: name ?? this.name,
      enabled: enabled ?? this.enabled,
      description: description ?? this.description,
      services: services ?? this.services,
      actionName: actionName ?? this.actionName,
      reactionNames: reactionNames ?? this.reactionNames,
    );
  }

  static List<String> _extractServices(Map<String, dynamic> json) {
    final found = <String>{};

    if (json['services'] is List) {
      for (final item in json['services'] as List) {
        if (item is String && item.isNotEmpty) {
          found.add(item);
        } else if (item is Map && item['name'] != null) {
          found.add(item['name'].toString());
        }
      }
    }

    for (final key in ['trigger', 'action']) {
      final node = json[key];
      if (node is Map) {
        final service = node['service'] ?? node['serviceName'];
        if (service is String && service.isNotEmpty) found.add(service);
        if (service is Map && service['name'] != null) {
          found.add(service['name'].toString());
        }
      }
    }

    for (final key in ['reactions', 'actions', 'nodes', 'steps']) {
      final list = json[key];
      if (list is List) {
        for (final item in list) {
          if (item is Map) {
            final service = item['service'] ?? item['serviceName'];
            if (service is String && service.isNotEmpty) found.add(service);
            if (service is Map && service['name'] != null) {
              found.add(service['name'].toString());
            }
          }
        }
      }
    }

    return found.toList(growable: false);
  }

  static String? _extractActionName(Map<String, dynamic> json) {
    final node = json['trigger'] ?? json['action'];
    if (node is Map) {
      return (node['name'] ?? node['type'] ?? node['event'])?.toString();
    }
    return null;
  }

  static List<String> _extractReactionNames(Map<String, dynamic> json) {
    final list = json['reactions'] ?? json['actions'];
    if (list is! List) return const [];
    return list
        .whereType<Map>()
        .map((e) => (e['name'] ?? e['type'] ?? '').toString())
        .where((e) => e.isNotEmpty)
        .toList(growable: false);
  }
}

class ServiceConnection {
  const ServiceConnection({
    required this.service,
    required this.connected,
    required this.reconnectRequired,
    required this.available,
  });

  factory ServiceConnection.fromJson(Map<String, dynamic> json) {
    return ServiceConnection(
      service: (json['service'] ?? '').toString(),
      connected: json['connected'] == true,
      reconnectRequired: json['reconnectRequired'] == true,
      available: json['available'] == true,
    );
  }

  final String service;
  final bool connected;
  final bool reconnectRequired;
  final bool available;

  ServiceConnection copyWith({
    String? service,
    bool? connected,
    bool? reconnectRequired,
    bool? available,
  }) {
    return ServiceConnection(
      service: service ?? this.service,
      connected: connected ?? this.connected,
      reconnectRequired: reconnectRequired ?? this.reconnectRequired,
      available: available ?? this.available,
    );
  }
}

class WorkflowRun {
  const WorkflowRun({
    required this.id,
    required this.status,
    required this.createdAt,
    this.startedAt,
    this.finishedAt,
  });

  factory WorkflowRun.fromJson(Map<String, dynamic> json) {
    return WorkflowRun(
      id: json['id'].toString(),
      status: (json['status'] ?? 'queued').toString(),
      createdAt: DateTime.parse(json['createdAt'].toString()),
      startedAt: _parseNullableDate(json['startedAt']),
      finishedAt: _parseNullableDate(json['finishedAt']),
    );
  }

  final String id;
  final String status;
  final DateTime createdAt;
  final DateTime? startedAt;
  final DateTime? finishedAt;

  Duration? get duration {
    if (startedAt == null || finishedAt == null) return null;
    final diff = finishedAt!.difference(startedAt!);
    return diff.isNegative ? Duration.zero : diff;
  }

  static DateTime? _parseNullableDate(Object? value) {
    if (value == null) return null;
    return DateTime.tryParse(value.toString());
  }
}

class NodeResult {
  const NodeResult({
    required this.nodeId,
    required this.name,
    required this.type,
    required this.service,
    required this.operation,
    required this.status,
    required this.startedAt,
    this.finishedAt,
    this.error,
    this.input,
    this.output,
  });

  factory NodeResult.fromJson(Map<String, dynamic> json) {
    return NodeResult(
      nodeId: json['nodeId'].toString(),
      name: (json['name'] ?? '').toString(),
      type: (json['type'] ?? '').toString(),
      service: (json['service'] ?? '').toString(),
      operation: (json['operation'] ?? '').toString(),
      status: (json['status'] ?? 'running').toString(),
      startedAt: DateTime.parse(json['startedAt'].toString()),
      finishedAt: WorkflowRun._parseNullableDate(json['finishedAt']),
      error: json['error'] as String?,
      input: json['input'] is Map<String, dynamic>
          ? json['input'] as Map<String, dynamic>
          : null,
      output: json['output'] is Map<String, dynamic>
          ? json['output'] as Map<String, dynamic>
          : null,
    );
  }

  final String nodeId;
  final String name;
  final String type;
  final String service;
  final String operation;
  final String status;
  final DateTime startedAt;
  final DateTime? finishedAt;
  final String? error;
  final Map<String, dynamic>? input;
  final Map<String, dynamic>? output;

  Duration? get duration {
    if (finishedAt == null) return null;
    final diff = finishedAt!.difference(startedAt);
    return diff.isNegative ? Duration.zero : diff;
  }
}

class WorkflowRunDetail {
  const WorkflowRunDetail({
    required this.run,
    required this.event,
    required this.nodes,
  });

  factory WorkflowRunDetail.fromJson(Map<String, dynamic> json) {
    final rawNodes = json['nodes'];
    final nodes = rawNodes is List
        ? rawNodes
              .whereType<Map<String, dynamic>>()
              .map(NodeResult.fromJson)
              .toList(growable: false)
        : const <NodeResult>[];

    return WorkflowRunDetail(
      run: WorkflowRun.fromJson(json),
      event: json['event'] is Map<String, dynamic>
          ? json['event'] as Map<String, dynamic>
          : const {},
      nodes: nodes,
    );
  }

  final WorkflowRun run;
  final Map<String, dynamic> event;
  final List<NodeResult> nodes;
}

enum WorkflowNodeType {
  action('action'),
  condition('condition'),
  reaction('reaction');

  const WorkflowNodeType(this.wireName);

  final String wireName;

  static WorkflowNodeType fromWire(String raw) {
    return switch (raw) {
      'action' => WorkflowNodeType.action,
      'condition' => WorkflowNodeType.condition,
      'reaction' => WorkflowNodeType.reaction,
      _ => WorkflowNodeType.reaction,
    };
  }
}

class CatalogueParam {
  const CatalogueParam({
    required this.name,
    required this.type,
    required this.required,
    required this.description,
  });

  factory CatalogueParam.fromJson(Map<String, dynamic> json) {
    return CatalogueParam(
      name: (json['name'] ?? '').toString(),
      type: (json['type'] ?? 'string').toString(),
      required: json['required'] == true,
      description: (json['description'] ?? '').toString(),
    );
  }

  final String name;
  final String type;
  final bool required;
  final String description;
}

class CatalogueOperation {
  const CatalogueOperation({
    required this.name,
    required this.description,
    this.params = const [],
    this.outputKeys = const [],
  });

  factory CatalogueOperation.fromJson(Map<String, dynamic> json) {
    final rawParams = json['params'];
    final params = rawParams is List
        ? rawParams
              .whereType<Map<String, dynamic>>()
              .map(CatalogueParam.fromJson)
              .toList(growable: false)
        : const <CatalogueParam>[];

    final rawOutputs = json['outputKeys'];
    final outputKeys = rawOutputs is List
        ? rawOutputs.map((e) => e.toString()).toList(growable: false)
        : const <String>[];

    return CatalogueOperation(
      name: (json['name'] ?? '').toString(),
      description: (json['description'] ?? '').toString(),
      params: params,
      outputKeys: outputKeys,
    );
  }

  final String name;
  final String description;
  final List<CatalogueParam> params;
  final List<String> outputKeys;
}

class CatalogueService {
  const CatalogueService({
    required this.name,
    this.actions = const [],
    this.reactions = const [],
    this.conditions = const [],
  });

  factory CatalogueService.fromJson(Map<String, dynamic> json) {
    List<CatalogueOperation> parseOps(Object? raw) {
      if (raw is! List) return const [];
      return raw
          .whereType<Map<String, dynamic>>()
          .map(CatalogueOperation.fromJson)
          .toList(growable: false);
    }

    return CatalogueService(
      name: (json['name'] ?? '').toString(),
      actions: parseOps(json['actions']),
      reactions: parseOps(json['reactions']),
      conditions: parseOps(json['conditions']),
    );
  }

  final String name;
  final List<CatalogueOperation> actions;
  final List<CatalogueOperation> reactions;
  final List<CatalogueOperation> conditions;

  List<CatalogueOperation> operationsFor(WorkflowNodeType type) {
    return switch (type) {
      WorkflowNodeType.action => actions,
      WorkflowNodeType.condition => conditions,
      WorkflowNodeType.reaction => reactions,
    };
  }
}

class WorkflowNode {
  const WorkflowNode({
    required this.id,
    required this.name,
    required this.type,
    required this.service,
    required this.operation,
    this.config = const {},
    this.position = 0,
  });

  factory WorkflowNode.fromJson(Map<String, dynamic> json) {
    final rawConfig = json['config'];
    return WorkflowNode(
      id: (json['id'] ?? '').toString(),
      name: (json['name'] ?? '').toString(),
      type: WorkflowNodeType.fromWire((json['type'] ?? 'reaction').toString()),
      service: (json['service'] ?? '').toString(),
      operation: (json['operation'] ?? '').toString(),
      config: rawConfig is Map<String, dynamic>
          ? Map<String, dynamic>.from(rawConfig)
          : const {},
      position: json['position'] is int ? json['position'] as int : 0,
    );
  }

  final String id;
  final String name;
  final WorkflowNodeType type;
  final String service;
  final String operation;
  final Map<String, dynamic> config;
  final int position;

  bool get isConfigured => service.isNotEmpty && operation.isNotEmpty;

  WorkflowNode copyWith({
    String? id,
    String? name,
    WorkflowNodeType? type,
    String? service,
    String? operation,
    Map<String, dynamic>? config,
    int? position,
  }) {
    return WorkflowNode(
      id: id ?? this.id,
      name: name ?? this.name,
      type: type ?? this.type,
      service: service ?? this.service,
      operation: operation ?? this.operation,
      config: config ?? this.config,
      position: position ?? this.position,
    );
  }

  Map<String, dynamic> toJson() => {
    'id': id,
    'name': name,
    'type': type.wireName,
    'service': service,
    'operation': operation,
    'config': config,
    'position': position,
  };
}

class WorkflowEdge {
  const WorkflowEdge({
    required this.sourceNodeId,
    required this.targetNodeId,
    this.branch,
  });

  factory WorkflowEdge.fromJson(Map<String, dynamic> json) {
    final rawBranch = json['branch'];
    return WorkflowEdge(
      sourceNodeId: (json['sourceNodeId'] ?? '').toString(),
      targetNodeId: (json['targetNodeId'] ?? '').toString(),
      branch: rawBranch == 'true' || rawBranch == 'false'
          ? rawBranch as String
          : null,
    );
  }

  final String sourceNodeId;
  final String targetNodeId;
  final String? branch;

  Map<String, dynamic> toJson() => {
    'sourceNodeId': sourceNodeId,
    'targetNodeId': targetNodeId,
    'branch': branch,
  };
}

class WorkflowGraph {
  const WorkflowGraph({required this.nodes, required this.edges});

  factory WorkflowGraph.fromJson(Map<String, dynamic> json) {
    final rawNodes = json['nodes'];
    final rawEdges = json['edges'];
    return WorkflowGraph(
      nodes: rawNodes is List
          ? rawNodes
                .whereType<Map<String, dynamic>>()
                .map(WorkflowNode.fromJson)
                .toList(growable: false)
          : const [],
      edges: rawEdges is List
          ? rawEdges
                .whereType<Map<String, dynamic>>()
                .map(WorkflowEdge.fromJson)
                .toList(growable: false)
          : const [],
    );
  }

  final List<WorkflowNode> nodes;
  final List<WorkflowEdge> edges;

  WorkflowGraph withNewIds([Random? random]) {
    final idMap = <String, String>{
      for (final node in nodes) node.id: generateUuidV4(random),
    };
    return WorkflowGraph(
      nodes: nodes
          .map((node) => node.copyWith(id: idMap[node.id]!))
          .toList(growable: false),
      edges: edges
          .map(
            (edge) => WorkflowEdge(
              sourceNodeId: idMap[edge.sourceNodeId] ?? edge.sourceNodeId,
              targetNodeId: idMap[edge.targetNodeId] ?? edge.targetNodeId,
              branch: edge.branch,
            ),
          )
          .toList(growable: false),
    );
  }

  Map<String, dynamic> toJson() => {
    'nodes': nodes.map((n) => n.toJson()).toList(growable: false),
    'edges': edges.map((e) => e.toJson()).toList(growable: false),
  };
}

class WorkflowDetail {
  const WorkflowDetail({required this.workflow, required this.graph});

  factory WorkflowDetail.fromJson(Map<String, dynamic> json) {
    return WorkflowDetail(
      workflow: Workflow.fromJson(json),
      graph: WorkflowGraph.fromJson(json),
    );
  }

  final Workflow workflow;
  final WorkflowGraph graph;
}
