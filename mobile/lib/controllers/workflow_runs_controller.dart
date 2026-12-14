import 'package:flutter/foundation.dart';

import '../api/api_client.dart';
import '../api/models.dart';

class WorkflowRunsController extends ChangeNotifier {
  WorkflowRunsController(
    this._api,
    this.workflowId, {
    this.pageSize = 20,
  });

  final ApiClient _api;
  final String workflowId;
  final int pageSize;

  List<WorkflowRun> _runs = [];
  bool _isLoading = false;
  bool _isLoadingMore = false;
  bool _hasMore = false;
  Object? _error;

  List<WorkflowRun> get runs => List.unmodifiable(_runs);
  bool get isLoading => _isLoading;
  bool get isLoadingMore => _isLoadingMore;
  bool get hasMore => _hasMore;
  bool get hasRuns => _runs.isNotEmpty;
  Object? get error => _error;

  Future<void> loadRuns() async {
    if (_isLoading) return;
    _isLoading = true;
    _error = null;
    notifyListeners();

    try {
      final page = await _api.getWorkflowRuns(workflowId, limit: pageSize);
      _runs = List<WorkflowRun>.from(page);
      _hasMore = page.length >= pageSize;
    } catch (e) {
      _error = e;
    } finally {
      _isLoading = false;
      notifyListeners();
    }
  }

  Future<void> refresh() async {
    _error = null;
    try {
      final page = await _api.getWorkflowRuns(workflowId, limit: pageSize);
      _runs = List<WorkflowRun>.from(page);
      _hasMore = page.length >= pageSize;
    } catch (e) {
      _error = e;
    } finally {
      notifyListeners();
    }
  }

  Future<bool> loadMore() async {
    if (_isLoading || _isLoadingMore || !_hasMore || _runs.isEmpty) {
      return false;
    }

    _isLoadingMore = true;
    notifyListeners();

    try {
      final page = await _api.getWorkflowRuns(
        workflowId,
        limit: pageSize,
        before: _runs.last.id,
      );
      _runs = [..._runs, ...page];
      _hasMore = page.length >= pageSize;
      return true;
    } catch (_) {
      return false;
    } finally {
      _isLoadingMore = false;
      notifyListeners();
    }
  }
}