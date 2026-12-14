import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

import '../api/api_client.dart';
import '../api/models.dart';
import '../api/oauth_browser_auth.dart';

enum ServiceConnectResult { connected, cancelled, failed }

class ServicesController extends ChangeNotifier {
  ServicesController(this._api, {OAuthBrowserAuthenticator? oauthAuthenticator})
    : _oauthAuthenticator =
          oauthAuthenticator ?? defaultOAuthBrowserAuthenticator;

  final ApiClient _api;
  final OAuthBrowserAuthenticator _oauthAuthenticator;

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

  Future<ServiceConnectResult> connectService(String service) async {
    if (_pendingServices.contains(service)) {
      return ServiceConnectResult.cancelled;
    }

    _pendingServices.add(service);
    notifyListeners();

    try {
      final authUrl = await _api.getOAuthAuthorizationUrl(service);
      final callbackUrl = await _oauthAuthenticator(
        url: authUrl,
        callbackUrlScheme: areaOAuthCallbackScheme,
      );

      final callbackUri = Uri.tryParse(callbackUrl);
      if (callbackUri == null || callbackUri.queryParameters['error'] != null) {
        return ServiceConnectResult.failed;
      }

      final connectedService = callbackUri.queryParameters['connected'];
      if (connectedService == null || connectedService.isEmpty) {
        return ServiceConnectResult.failed;
      }

      await loadServices(showLoader: false);
      return ServiceConnectResult.connected;
    } on PlatformException catch (e) {
      if (e.code == 'CANCELED') {
        return ServiceConnectResult.cancelled;
      }
      return ServiceConnectResult.failed;
    } catch (_) {
      return ServiceConnectResult.failed;
    } finally {
      _pendingServices.remove(service);
      notifyListeners();
    }
  }

  Future<bool> disconnectService(String service) async {
    if (_pendingServices.contains(service)) return false;

    final index = _services.indexWhere((s) => s.service == service);
    if (index == -1) return false;

    final previous = _services[index];
    _pendingServices.add(service);
    _services = List<ServiceConnection>.of(_services)
      ..[index] = previous.copyWith(connected: false, reconnectRequired: false);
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
