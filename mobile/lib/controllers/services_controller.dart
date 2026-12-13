import 'package:flutter/foundation.dart';

import '../api/api_client.dart';
import '../api/models.dart';

class ServicesController extends ChangeNotifier {
  ServicesController(this._api);

  final ApiClient _api;

  List<ServiceConnection> _services = [];
  bool _isLoading = false;
  Object? _error;
  final Set<String> _pendingServices = {};

  List<ServiceConnection> get services => List.unmodifiable(_services);
  bool get isLoading => _isLoading;
  Object? get error => _error;

  bool isPending(String service) => _pendingServices.contains(service);

  Future<void> loadServices({bool showLoader = true}) async {
    if (showLoader) {
      _isLoading = true;
      _error = null;
      notifyListeners();
    }

    try {
      _services = await _api.getServiceConnections();
      _error = null;
    } catch (e) {
      _error = e;
    } finally {
      _isLoading = false;
      notifyListeners();
    }
  }

  Future<void> refresh() => loadServices(showLoader: false);

  Future<bool> disconnectService(String service) async {
    if (_pendingServices.contains(service)) return false;

    final index = _services.indexWhere((s) => s.service == service);
    if (index == -1) return false;

    final previous = _services[index];
    _pendingServices.add(service);
    _services = List<ServiceConnection>.of(_services)
      ..[index] = previous.copyWith(
        connected: false,
        reconnectRequired: false,
      );
    notifyListeners();

    try {
      await _api.disconnectService(service);
      return true;
    } catch (_) {
      final currentIndex = _services.indexWhere((s) => s.service == service);
      if (currentIndex != -1) {
        _services = List<ServiceConnection>.of(_services)
          ..[currentIndex] = previous;
      }
      return false;
    } finally {
      _pendingServices.remove(service);
      notifyListeners();
    }
  }
}