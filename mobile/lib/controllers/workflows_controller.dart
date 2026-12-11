import 'package:flutter/foundation.dart';

import '../../api/api_client.dart';
import '../../api/models.dart';

enum WorkflowsViewMode { list, carousel }

class WorkflowsController extends ChangeNotifier {
  WorkflowsController({required ApiClient api}) : _api = api;

  final ApiClient _api;

  List<Workflow> _workflows = [];
  String _searchQuery = '';
  WorkflowsViewMode _viewMode = WorkflowsViewMode.list;
  bool _isLoading = false;
  Object? _error;
  final Set<String> _pendingIds = {};

  bool get isLoading => _isLoading;
  Object? get error => _error;
  String get searchQuery => _searchQuery;
  WorkflowsViewMode get viewMode => _viewMode;
  bool get hasAnyWorkflows => _workflows.isNotEmpty;

  List<Workflow> get filteredWorkflows {
    final query = _searchQuery.trim().toLowerCase();
    if (query.isEmpty) return List.unmodifiable(_workflows);
    return _workflows
        .where((w) => w.name.toLowerCase().contains(query))
        .toList(growable: false);
  }

  bool isPending(String id) => _pendingIds.contains(id);

  Future<void> loadWorkflows({bool showLoader = true}) async {
    if (showLoader) {
      _isLoading = true;
      _error = null;
      notifyListeners();
    }

    try {
      _workflows = await _api.getWorkflows();
      _error = null;
    } catch (e) {
      _error = e;
    } finally {
      _isLoading = false;
      notifyListeners();
    }
  }

  Future<void> refresh() => loadWorkflows(showLoader: false);

  void setSearchQuery(String value) {
    if (_searchQuery == value) return;
    _searchQuery = value;
    notifyListeners();
  }

  void clearSearch() {
    if (_searchQuery.isEmpty) return;
    _searchQuery = '';
    notifyListeners();
  }

  void toggleViewMode() {
    _viewMode = _viewMode == WorkflowsViewMode.list
        ? WorkflowsViewMode.carousel
        : WorkflowsViewMode.list;
    notifyListeners();
  }

  void setViewMode(WorkflowsViewMode mode) {
    if (_viewMode == mode) return;
    _viewMode = mode;
    notifyListeners();
  }

  Future<bool> toggleWorkflow(String id, bool enable) async {
    if (_pendingIds.contains(id)) return true;

    final index = _workflows.indexWhere((w) => w.id == id);
    if (index == -1) return false;

    final previous = _workflows[index];
    if (previous.enabled == enable) return true;

    _pendingIds.add(id);
    _workflows = List<Workflow>.of(_workflows)
      ..[index] = previous.copyWith(enabled: enable);
    notifyListeners();

    try {
      if (enable) {
        await _api.enableWorkflow(id);
      } else {
        await _api.disableWorkflow(id);
      }
      return true;
    } catch (_) {
      final currentIndex = _workflows.indexWhere((w) => w.id == id);
      if (currentIndex != -1) {
        _workflows = List<Workflow>.of(_workflows)
          ..[currentIndex] = _workflows[currentIndex].copyWith(
            enabled: previous.enabled,
          );
      }
      return false;
    } finally {
      _pendingIds.remove(id);
      notifyListeners();
    }
  }

  Future<bool> deleteWorkflow(String id) async {
    if (_pendingIds.contains(id)) return false;

    final index = _workflows.indexWhere((w) => w.id == id);
    if (index == -1) return false;

    final removed = _workflows[index];
    _pendingIds.add(id);
    _workflows = List<Workflow>.of(_workflows)..removeAt(index);
    notifyListeners();

    try {
      await _api.deleteWorkflow(id);
      return true;
    } catch (_) {
      final insertAt = index.clamp(0, _workflows.length);
      _workflows = List<Workflow>.of(_workflows)..insert(insertAt, removed);
      return false;
    } finally {
      _pendingIds.remove(id);
      notifyListeners();
    }
  }
}