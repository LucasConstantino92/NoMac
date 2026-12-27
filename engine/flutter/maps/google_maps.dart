// A parte iPhone do google_maps_flutter no NoMac. O SDK do Google não compila no motor e só desenha com uma chave
// deles, então aqui o mapa vem do OpenStreetMap. O app usa o google_maps_flutter como sempre.
// Os parâmetros "Object" são de propósito: versões antigas do pacote não têm todos os tipos.
import 'dart:async';
import 'dart:io';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:google_maps_flutter_platform_interface/google_maps_flutter_platform_interface.dart';

class GoogleMapsFlutterIOS extends GoogleMapsFlutterPlatform {
  static void registerWith() => GoogleMapsFlutterPlatform.instance = GoogleMapsFlutterIOS();

  final Map<int, _MapState> _maps = {};
  final Map<int, StreamController<Object>> _events = {};
  StreamController<Object> _of(int id) => _events.putIfAbsent(id, () => StreamController<Object>.broadcast());
  Stream<T> _on<T>(int id) => _of(id).stream.where((e) => e is T).cast<T>();
  void _with(int id, void Function(_MapState m) change) {
    final m = _maps[id];
    if (m != null && m.mounted) m.change(() => change(m));
  }

  @override
  Future<void> init(int mapId) async {}
  @override
  void dispose({required int mapId}) => _events.remove(mapId)?.close();

  @override
  Widget buildViewWithConfiguration(int creationId, PlatformViewCreatedCallback onPlatformViewCreated,
          {required MapWidgetConfiguration widgetConfiguration,
          MapConfiguration mapConfiguration = const MapConfiguration(),
          MapObjects mapObjects = const MapObjects()}) =>
      _MapView(this, creationId, onPlatformViewCreated, widgetConfiguration.initialCameraPosition, mapConfiguration, mapObjects);

  @override
  Future<void> updateMapConfiguration(MapConfiguration configuration, {required int mapId}) async => _with(mapId, (m) => m.configure(configuration));
  @override
  Future<void> updateMarkers(MarkerUpdates u, {required int mapId}) async => _with(mapId, (m) {
        for (final id in u.markerIdsToRemove) {
          m.markers.remove(id);
          if (m.info == id) m.info = null;
        }
        for (final x in {...u.markersToAdd, ...u.markersToChange}) {
          m.markers[x.markerId] = x;
        }
      });
  @override
  Future<void> updatePolygons(PolygonUpdates u, {required int mapId}) async => _with(mapId, (m) {
        u.polygonIdsToRemove.forEach(m.polygons.remove);
        for (final x in {...u.polygonsToAdd, ...u.polygonsToChange}) {
          m.polygons[x.polygonId] = x;
        }
      });
  @override
  Future<void> updatePolylines(PolylineUpdates u, {required int mapId}) async => _with(mapId, (m) {
        u.polylineIdsToRemove.forEach(m.polylines.remove);
        for (final x in {...u.polylinesToAdd, ...u.polylinesToChange}) {
          m.polylines[x.polylineId] = x;
        }
      });
  @override
  Future<void> updateCircles(CircleUpdates u, {required int mapId}) async => _with(mapId, (m) {
        u.circleIdsToRemove.forEach(m.circles.remove);
        for (final x in {...u.circlesToAdd, ...u.circlesToChange}) {
          m.circles[x.circleId] = x;
        }
      });
  @override
  Future<void> updateTileOverlays({required Set<TileOverlay> newTileOverlays, required int mapId}) async => _with(mapId, (m) => m.overlays = newTileOverlays);
  @override
  Future<void> clearTileCache(TileOverlayId tileOverlayId, {required int mapId}) async =>
      _with(mapId, (m) => m.tiles.removeWhere((k, _) => k.startsWith('${tileOverlayId.value}/')));
  Future<void> updateHeatmaps(Object u, {required int mapId}) async {}
  Future<void> updateClusterManagers(Object u, {required int mapId}) async {}
  Future<void> updateGroundOverlays(Object u, {required int mapId}) async {}

  @override
  Future<void> animateCamera(CameraUpdate cameraUpdate, {required int mapId}) async => _maps[mapId]?.move(cameraUpdate, const Duration(milliseconds: 500));
  Future<void> animateCameraWithConfiguration(CameraUpdate cameraUpdate, dynamic configuration, {required int mapId}) async =>
      _maps[mapId]?.move(cameraUpdate, (configuration.duration as Duration?) ?? const Duration(milliseconds: 500));
  @override
  Future<void> moveCamera(CameraUpdate cameraUpdate, {required int mapId}) async => _maps[mapId]?.move(cameraUpdate, Duration.zero);
  @override
  Future<void> setMapStyle(String? mapStyle, {required int mapId}) async {}
  @override
  Future<double> getZoomLevel({required int mapId}) async => _maps[mapId]!.zoom;
  @override
  Future<LatLngBounds> getVisibleRegion({required int mapId}) async => _maps[mapId]!.visible;
  @override
  Future<ScreenCoordinate> getScreenCoordinate(LatLng latLng, {required int mapId}) async {
    final p = _maps[mapId]!.toScreen(latLng);
    return ScreenCoordinate(x: p.dx.round(), y: p.dy.round());
  }

  @override
  Future<LatLng> getLatLng(ScreenCoordinate c, {required int mapId}) async => _maps[mapId]!.toMap(Offset(c.x.toDouble(), c.y.toDouble()));
  @override
  Future<void> showMarkerInfoWindow(MarkerId markerId, {required int mapId}) async => _with(mapId, (m) => m.info = markerId);
  @override
  Future<void> hideMarkerInfoWindow(MarkerId markerId, {required int mapId}) async => _with(mapId, (m) => m.info = m.info == markerId ? null : m.info);
  @override
  Future<bool> isMarkerInfoWindowShown(MarkerId markerId, {required int mapId}) async => _maps[mapId]?.info == markerId;
  @override
  Future<Uint8List?> takeSnapshot({required int mapId}) async {
    final m = _maps[mapId];
    final box = m?.picture.currentContext?.findRenderObject() as RenderRepaintBoundary?;
    if (m == null || box == null) return null;
    final image = await box.toImage(pixelRatio: MediaQuery.devicePixelRatioOf(m.context));
    return (await image.toByteData(format: ui.ImageByteFormat.png))?.buffer.asUint8List();
  }

  @override
  Stream<CameraMoveStartedEvent> onCameraMoveStarted({required int mapId}) => _on(mapId);
  @override
  Stream<CameraMoveEvent> onCameraMove({required int mapId}) => _on(mapId);
  @override
  Stream<CameraIdleEvent> onCameraIdle({required int mapId}) => _on(mapId);
  @override
  Stream<MarkerTapEvent> onMarkerTap({required int mapId}) => _on(mapId);
  @override
  Stream<InfoWindowTapEvent> onInfoWindowTap({required int mapId}) => _on(mapId);
  @override
  Stream<MarkerDragStartEvent> onMarkerDragStart({required int mapId}) => _on(mapId);
  @override
  Stream<MarkerDragEvent> onMarkerDrag({required int mapId}) => _on(mapId);
  @override
  Stream<MarkerDragEndEvent> onMarkerDragEnd({required int mapId}) => _on(mapId);
  @override
  Stream<PolylineTapEvent> onPolylineTap({required int mapId}) => _on(mapId);
  @override
  Stream<PolygonTapEvent> onPolygonTap({required int mapId}) => _on(mapId);
  @override
  Stream<CircleTapEvent> onCircleTap({required int mapId}) => _on(mapId);
  @override
  Stream<MapTapEvent> onTap({required int mapId}) => _on(mapId);
  @override
  Stream<MapLongPressEvent> onLongPress({required int mapId}) => _on(mapId);
  Stream<Never> onPointOfInterestTap({required int mapId}) => const Stream<Never>.empty();
  Stream<Never> onClusterTap({required int mapId}) => const Stream<Never>.empty();
  Stream<Never> onGroundOverlayTap({required int mapId}) => const Stream<Never>.empty();
}

class _MapView extends StatefulWidget {
  const _MapView(this.platform, this.id, this.created, this.camera, this.configuration, this.objects);
  final GoogleMapsFlutterIOS platform;
  final int id;
  final PlatformViewCreatedCallback created;
  final CameraPosition camera;
  final MapConfiguration configuration;
  final MapObjects objects;
  @override
  State<_MapView> createState() => _MapState();
}

// Coordenadas do mundo no zoom 0: um quadrado de 256 pontos, como no Google.
Offset _project(LatLng p) {
  final s = math.sin(p.latitude.clamp(-85.05112878, 85.05112878) * math.pi / 180);
  return Offset((p.longitude + 180) / 360 * 256, (0.5 - math.log((1 + s) / (1 - s)) / (4 * math.pi)) * 256);
}

LatLng _unproject(Offset p) {
  final n = math.pi * (1 - 2 * p.dy / 256);
  return LatLng(math.atan((math.exp(n) - math.exp(-n)) / 2) * 180 / math.pi, p.dx / 256 * 360 - 180);
}

Offset _turn(Offset p, double degrees) {
  final a = degrees * math.pi / 180, c = math.cos(a), s = math.sin(a);
  return Offset(p.dx * c - p.dy * s, p.dx * s + p.dy * c);
}

class _MapState extends State<_MapView> with SingleTickerProviderStateMixin {
  final Map<MarkerId, Marker> markers = {};
  final Map<PolygonId, Polygon> polygons = {};
  final Map<PolylineId, Polyline> polylines = {};
  final Map<CircleId, Circle> circles = {};
  Set<TileOverlay> overlays = {};
  final Map<String, Future<Uint8List?>> tiles = {};
  final GlobalKey picture = GlobalKey();
  static const EventChannel _location = EventChannel('nomac/map_location');
  late final AnimationController _anim = AnimationController(vsync: this);
  StreamSubscription<dynamic>? _here;
  MarkerId? info, _dragging;
  LatLng? here;
  late Offset center;
  late double zoom, bearing, tilt;
  Size size = Size.zero;
  EdgeInsets padding = EdgeInsets.zero;
  double minZoom = 2, maxZoom = 21;
  LatLngBounds? limit;
  bool pan = true, pinch = true, twist = true, showHere = false, hereButton = true, none = false, _moving = false;
  VoidCallback? _step;
  Offset _focus = Offset.zero, _doubleTap = Offset.zero;
  double _zoom0 = 0, _bearing0 = 0;
  double? _goal;      // para onde o zoom está indo: os quadrados do meio do caminho não são baixados

  @override
  void initState() {
    super.initState();
    final c = widget.camera, o = widget.objects;
    center = _project(c.target);
    zoom = c.zoom;
    bearing = c.bearing;
    tilt = c.tilt;
    for (final x in o.markers) {
      markers[x.markerId] = x;
    }
    for (final x in o.polygons) {
      polygons[x.polygonId] = x;
    }
    for (final x in o.polylines) {
      polylines[x.polylineId] = x;
    }
    for (final x in o.circles) {
      circles[x.circleId] = x;
    }
    overlays = o.tileOverlays;
    configure(widget.configuration);
    zoom = zoom.clamp(minZoom, maxZoom);
    widget.platform._maps[widget.id] = this;
    _anim.addListener(() => _step?.call());
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      widget.created(widget.id);
      Future<void>.delayed(Duration.zero, () => _send(CameraIdleEvent(widget.id)));
    });
  }

  @override
  void dispose() {
    widget.platform._maps.remove(widget.id);
    _here?.cancel();
    _anim.dispose();
    super.dispose();
  }

  void change(VoidCallback f) => setState(f);
  void _send(Object e) {
    final s = widget.platform._of(widget.id);
    if (mounted && !s.isClosed) s.add(e);
  }

  void configure(MapConfiguration c) {
    pan = c.scrollGesturesEnabled ?? pan;
    pinch = c.zoomGesturesEnabled ?? pinch;
    twist = c.rotateGesturesEnabled ?? twist;
    padding = c.padding ?? padding;
    hereButton = c.myLocationButtonEnabled ?? hereButton;
    none = c.mapType == null ? none : c.mapType == MapType.none;
    if (c.minMaxZoomPreference != null) {
      minZoom = math.max(2, c.minMaxZoomPreference!.minZoom ?? 2);
      maxZoom = math.max(minZoom, math.min(21, c.minMaxZoomPreference!.maxZoom ?? 21));
    }
    if (c.cameraTargetBounds != null) limit = c.cameraTargetBounds!.bounds;
    if (c.myLocationEnabled != null && c.myLocationEnabled != showHere) {
      showHere = c.myLocationEnabled!;
      _here?.cancel();
      _here = !showHere
          ? null
          : _location.receiveBroadcastStream().listen((p) {
              final l = p as List<Object?>;
              if (mounted) setState(() => here = LatLng(l[0]! as double, l[1]! as double));
            }, onError: (Object _) {});
      if (!showHere) here = null;
    }
  }

  double get scale => math.pow(2, zoom).toDouble();
  Offset get middle => Offset((size.width + padding.left - padding.right) / 2, (size.height + padding.top - padding.bottom) / 2);
  Offset _screen(Offset world) => middle + _turn((world - center) * scale, -bearing);
  Offset toScreen(LatLng p) => _screen(_project(p));
  LatLng toMap(Offset p) => _unproject(center + _turn(p - middle, bearing) / scale);
  CameraPosition get camera => CameraPosition(target: _unproject(center), zoom: zoom, bearing: bearing, tilt: tilt);
  LatLngBounds get visible {
    final c = [padding.topLeft, Offset(size.width - padding.right, padding.top), Offset(padding.left, size.height - padding.bottom), Offset(size.width - padding.right, size.height - padding.bottom)].map(toMap).toList();
    final la = c.map((p) => p.latitude), lo = c.map((p) => p.longitude);
    return LatLngBounds(southwest: LatLng(la.reduce(math.min), lo.reduce(math.min)), northeast: LatLng(la.reduce(math.max), lo.reduce(math.max)));
  }

  void _start() {
    if (!_moving) _send(CameraMoveStartedEvent(widget.id));
    _moving = true;
  }

  void _stop() {
    if (_moving) _send(CameraIdleEvent(widget.id));
    _moving = false;
  }

  void _camera(Offset c, double z, double b) {
    if (!mounted) return;
    setState(() {
      if (limit != null) {
        final a = _project(LatLng(limit!.northeast.latitude, limit!.southwest.longitude)), d = _project(LatLng(limit!.southwest.latitude, limit!.northeast.longitude));
        if (a.dx <= d.dx) c = Offset(c.dx.clamp(a.dx, d.dx), c.dy.clamp(a.dy, d.dy));
      }
      center = Offset(c.dx % 256, c.dy.clamp(0, 256));
      zoom = z.clamp(minZoom, maxZoom);
      bearing = b % 360;
    });
    _send(CameraMoveEvent(widget.id, camera));
  }

  Future<void> _glide(Offset c, double z, double b, Duration time, [Curve curve = Curves.easeInOut]) async {
    _anim.stop();
    _goal = z;
    _start();
    if (time > Duration.zero) {
      final c0 = center, z0 = zoom, b0 = bearing, turn = (b - b0 + 540) % 360 - 180;
      final across = (c.dx - c0.dx + 384) % 256 - 128;      // pelo lado mais curto do mundo
      _step = () {
        final t = curve.transform(_anim.value);
        _camera(c0 + Offset(across, c.dy - c0.dy) * t, z0 + (z - z0) * t, b0 + turn * t);
      };
      _anim.duration = time;
      try {
        await _anim.forward(from: 0).orCancel;
      } on TickerCanceled {
        return;
      }
    }
    _step = null;
    _goal = null;
    _camera(c, z, b);
    _stop();
  }

  Future<void> move(CameraUpdate u, Duration time) {
    var c = center, z = zoom, b = bearing;
    Offset around(Offset? focus, double to) {      // o ponto tocado fica parado
      if (focus == null) return center;
      final d = _turn(focus - middle, bearing);
      return center + d / scale - d / math.pow(2, to).toDouble();
    }

    LatLng at(Object? j) => LatLng.fromJson(j)!;
    switch (u.toJson()) {      // em JSON porque versões antigas do pacote não têm uma classe para cada pedido
      case ['newCameraPosition', final Object j]:
        final cameraPosition = CameraPosition.fromMap(j)!;
        (c, z, b) = (_project(cameraPosition.target), cameraPosition.zoom, cameraPosition.bearing);
        tilt = cameraPosition.tilt;
      case ['newLatLng', final Object j]:
        c = _project(at(j));
      case ['newLatLngZoom', final Object j, final num to]:
        (c, z) = (_project(at(j)), to.toDouble());
      case ['newLatLngBounds', [final Object sw, final Object ne], final num edge]:
        final p = _project(at(sw)), q = _project(at(ne)), across = (q.dx - p.dx) % 256;
        final w = math.max(1.0, size.width - padding.horizontal - edge * 2), h = math.max(1.0, size.height - padding.vertical - edge * 2);
        z = math.min(math.log(w / math.max(across, 1e-9)), math.log(h / math.max((p.dy - q.dy).abs(), 1e-9))) / math.ln2;
        z = z.clamp(minZoom, maxZoom);
        (c, b) = (Offset(p.dx + across / 2, (p.dy + q.dy) / 2), 0);
      case ['scrollBy', final num dx, final num dy]:
        c = center + _turn(Offset(dx.toDouble(), dy.toDouble()), bearing) / scale;
      case ['zoomBy', final num amount, ...final rest]:
        z = (zoom + amount).clamp(minZoom, maxZoom);
        c = around(switch (rest) { [[final num x, final num y]] => Offset(x.toDouble(), y.toDouble()), _ => null }, z);
      case ['zoomTo', final num to]:
        z = to.toDouble();
      case ['zoomIn']:
        z = zoom + 1;
      case ['zoomOut']:
        z = zoom - 1;
      default:
    }
    return _glide(c, z.clamp(minZoom, maxZoom), b, time);
  }

  void _scaleStart(ScaleStartDetails d) {
    _anim.stop();
    _goal = null;
    _focus = d.localFocalPoint;
    _zoom0 = zoom;
    _bearing0 = bearing;
  }

  void _scaleUpdate(ScaleUpdateDetails d) {
    _start();
    final z = pinch && d.pointerCount > 1 ? (_zoom0 + math.log(d.scale) / math.ln2).clamp(minZoom, maxZoom) : zoom;
    final b = twist && d.pointerCount > 1 ? _bearing0 - d.rotation * 180 / math.pi : bearing;
    final held = center + _turn(_focus - middle, bearing) / scale;      // o lugar que está embaixo do dedo continua embaixo dele
    final to = pan ? d.localFocalPoint : _focus;
    _camera(held - _turn(to - middle, b) / math.pow(2, z).toDouble(), z, b);
    _focus = d.localFocalPoint;
  }

  void _scaleEnd(ScaleEndDetails d) {
    final v = d.velocity.pixelsPerSecond;
    if (!pan || v.distance < 120 || d.pointerCount > 0) return _stop();
    _glide(center - _turn(v * 0.18, bearing) / scale, zoom, bearing, const Duration(milliseconds: 650), Curves.decelerate);
  }

  double _meters(double m, double latitude) => m / (40075016.686 * math.cos(latitude * math.pi / 180) / (256 * scale));

  void _tap(TapUpDetails d) {
    final p = d.localPosition;
    final hits = <(int, Object)>[
      for (final x in circles.values)
        if (x.visible && x.consumeTapEvents && (toScreen(x.center) - p).distance <= _meters(x.radius, x.center.latitude)) (x.zIndex, CircleTapEvent(widget.id, x.circleId)),
      for (final x in polygons.values)
        if (x.visible && x.consumeTapEvents && _path([x.points, ...x.holes], true).contains(p)) (x.zIndex, PolygonTapEvent(widget.id, x.polygonId)),
      for (final x in polylines.values)
        if (x.visible && x.consumeTapEvents && _near(x, p)) (x.zIndex, PolylineTapEvent(widget.id, x.polylineId)),
    ]..sort((a, b) => a.$1.compareTo(b.$1));
    setState(() => info = null);
    _send(hits.isEmpty ? MapTapEvent(widget.id, toMap(p)) : hits.last.$2);
  }

  bool _near(Polyline l, Offset p) {
    for (var i = 1; i < l.points.length; i++) {
      final a = toScreen(l.points[i - 1]), d = toScreen(l.points[i]) - a;
      final t = d.distanceSquared == 0 ? 0.0 : (((p - a).dx * d.dx + (p - a).dy * d.dy) / d.distanceSquared).clamp(0.0, 1.0);
      if ((a + d * t - p).distance <= math.max(12, l.width / 2)) return true;
    }
    return false;
  }

  Path _path(List<List<LatLng>> rings, bool close) {
    final path = Path()..fillType = PathFillType.evenOdd;
    for (final r in rings) {
      if (r.isNotEmpty) path.addPolygon([for (final p in r) toScreen(p)], close);
    }
    return path;
  }

  void _markerTap(Marker m) {
    _send(MarkerTapEvent(widget.id, m.markerId));
    if (m.consumeTapEvents) return;
    setState(() => info = m.infoWindow.title == null ? null : m.markerId);
    _glide(_project(m.position), zoom, bearing, const Duration(milliseconds: 300));
  }

  void _drag(Marker m, Offset by, Object Function(LatLng p) event) {
    final p = toMap(toScreen(m.position) + by);
    setState(() => markers[m.markerId] = m.copyWith(positionParam: p));
    _send(event(p));
  }

  // Cada quadrado do mapa fica guardado por 7 dias, para não pedir de novo ao OpenStreetMap.
  static final HttpClient _http = HttpClient()
    ..userAgent = 'NoMac (+https://github.com/lucaslessapacheco/NoMac)'
    ..maxConnectionsPerHost = 6;
  Future<Uint8List?> _street(int x, int y, int z) async {
    final f = File('${Directory.systemTemp.path}/nomac-map/$z-$x-$y.png');
    try {
      if (f.existsSync() && DateTime.now().difference(f.lastModifiedSync()).inDays < 7) return f.readAsBytesSync();
      final r = await (await _http.getUrl(Uri.parse('https://tile.openstreetmap.org/$z/$x/$y.png'))).close();
      final b = await consolidateHttpClientResponseBytes(r);
      if (r.statusCode != 200) throw HttpException('${r.statusCode}');
      f.parent.createSync(recursive: true);
      f.writeAsBytesSync(b);
      return b;
    } catch (_) {
      Timer(const Duration(seconds: 5), () => tiles.remove('/$z/$x/$y'));      // sem internet: tenta de novo depois
      return f.existsSync() ? f.readAsBytesSync() : null;
    }
  }

  List<Widget> _layer(String name, double opacity, int deepest, Future<Uint8List?> Function(int x, int y, int z) load) {
    final z = zoom.round().clamp(0, deepest), n = 1 << z, side = 256 * scale / n;
    final reach = Offset(size.width + padding.horizontal, size.height + padding.vertical).distance / 2 + 1, c = center * (n / 256);
    final r = (reach / side).ceil(), at = middle;
    final fetch = _goal == null || _goal!.round() == zoom.round();
    return [
      for (var y = math.max(0, c.dy.floor() - r); y <= math.min(n - 1, c.dy.floor() + r); y++)
        for (var x = c.dx.floor() - r; x <= c.dx.floor() + r; x++)
          if (_shows(Offset(x + 0.5, y + 0.5) - c, side))
            Positioned(
                key: ValueKey('$name/$z/$x/$y'),
                left: at.dx + (x - c.dx) * side,
                top: at.dy + (y - c.dy) * side,
                width: side + 0.5,
                height: side + 0.5,
                child: FutureBuilder(
                    future: fetch ? tiles.putIfAbsent('$name/$z/${x % n}/$y', () => load(x % n, y, z)) : tiles['$name/$z/${x % n}/$y'],
                    builder: (_, s) => s.data == null
                        ? const SizedBox()
                        : Image.memory(s.data!, fit: BoxFit.fill, gaplessPlayback: true, opacity: opacity == 1 ? null : AlwaysStoppedAnimation(opacity), errorBuilder: (_, _, _) => const SizedBox()))),
    ];
  }

  bool _shows(Offset tile, double side) {
    final p = middle + _turn(tile * side, -bearing);
    return (Offset.zero & size).inflate(side * 0.75).contains(p);
  }

  Widget _marker(Marker m) {
    final at = toScreen(m.position);
    Widget w = _icon(m.icon.toJson() as List<Object?>);
    if (m.alpha < 1) w = Opacity(opacity: m.alpha, child: w);
    final turn = m.rotation - (m.flat ? bearing : 0);
    if (turn != 0) w = Transform.rotate(angle: turn * math.pi / 180, alignment: Alignment(m.anchor.dx * 2 - 1, m.anchor.dy * 2 - 1), child: w);
    return Positioned(
        key: ValueKey(m.markerId),
        left: at.dx,
        top: at.dy,
        child: FractionalTranslation(
            translation: -m.anchor,
            child: GestureDetector(
                onTap: () => _markerTap(m),
                onLongPressStart: !m.draggable
                    ? null
                    : (_) {
                        _dragging = m.markerId;
                        _drag(m, const Offset(0, -20), (p) => MarkerDragStartEvent(widget.id, p, m.markerId));
                        _focus = const Offset(0, -20);
                      },
                onLongPressMoveUpdate: (d) {
                  final now = markers[_dragging];
                  if (now == null) return;
                  final by = d.localOffsetFromOrigin;
                  _drag(now, by - _focus + const Offset(0, -20), (p) => MarkerDragEvent(widget.id, p, now.markerId));
                  _focus = by + const Offset(0, -20);
                },
                onLongPressEnd: (_) {
                  final now = markers[_dragging];
                  if (now != null) _send(MarkerDragEndEvent(widget.id, now.position, now.markerId));
                  _dragging = null;
                },
                child: w)));
  }

  Widget _icon(List<Object?> j) {
    double? n(Object? v) => (v as num?)?.toDouble();
    Widget bad(BuildContext _, Object _, StackTrace? _) => const _Pin(color: Color(0xFFEA4335));
    switch (j[0]) {
      case 'fromAsset':
        return Image.asset(j[1]! as String, package: j.length > 2 ? j[2] as String? : null, errorBuilder: bad);
      case 'fromAssetImage':
        return Image(image: ExactAssetImage(j[1]! as String, scale: n(j[2]) ?? 1), errorBuilder: bad);
      case 'fromBytes':
        return Image.memory(j[1]! as Uint8List, scale: MediaQuery.devicePixelRatioOf(context), gaplessPlayback: true, errorBuilder: bad);
      case 'asset' || 'bytes':
        final o = j[1]! as Map<String, Object?>, s = o['bitmapScaling'] == 'none' ? MediaQuery.devicePixelRatioOf(context) : n(o['imagePixelRatio']) ?? 1;
        final image = o['byteData'] is Uint8List ? MemoryImage(o['byteData']! as Uint8List, scale: s) : ExactAssetImage(o['assetName']! as String, scale: s) as ImageProvider;
        final free = o['bitmapScaling'] == 'none';
        return Image(image: image, width: free ? null : n(o['width']), height: free ? null : n(o['height']), gaplessPlayback: true, errorBuilder: bad);
      case 'pinConfig':
        final o = j[1]! as Map<String, Object?>;
        return _Pin(color: Color(o['backgroundColor'] as int? ?? 0xFFEA4335), border: o['borderColor'] == null ? null : Color(o['borderColor']! as int));
      default:
        return _Pin(color: j.length > 1 ? HSVColor.fromAHSV(1, n(j[1])! % 360, 0.77, 0.92).toColor() : const Color(0xFFEA4335));
    }
  }

  Widget _window(Marker m) {
    final at = toScreen(m.position), w = m.infoWindow;
    return Positioned(
        left: at.dx,
        top: at.dy - 43 * m.anchor.dy - 4,
        child: FractionalTranslation(
            translation: const Offset(-0.5, -1),
            child: GestureDetector(
                onTap: () => _send(InfoWindowTapEvent(widget.id, m.markerId)),
                child: Container(
                    constraints: const BoxConstraints(maxWidth: 240),
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                    decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(8), boxShadow: const [BoxShadow(color: Color(0x55000000), blurRadius: 6, offset: Offset(0, 2))]),
                    child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(w.title!, style: const TextStyle(color: Colors.black, fontSize: 14, fontWeight: FontWeight.w600, decoration: TextDecoration.none)),
                      if (w.snippet != null) Text(w.snippet!, style: const TextStyle(color: Color(0xFF5F6368), fontSize: 12, fontWeight: FontWeight.normal, decoration: TextDecoration.none)),
                    ])))));
  }

  @override
  Widget build(BuildContext context) => LayoutBuilder(builder: (context, box) {
        size = box.biggest.isFinite ? box.biggest : MediaQuery.sizeOf(context);
        if (tiles.length > 600) tiles.clear();
        final pins = markers.values.where((m) => m.visible).toList()..sort((a, b) => a.zIndex == b.zIndex ? b.position.latitude.compareTo(a.position.latitude) : a.zIndex.compareTo(b.zIndex));
        final extra = overlays.where((o) => o.visible && o.tileProvider != null).toList()..sort((a, b) => a.zIndex.compareTo(b.zIndex));
        final open = markers[info], safe = MediaQuery.paddingOf(context).bottom;
        return SizedBox.fromSize(
            size: size,
            child: RepaintBoundary(
                key: picture,
                child: ClipRect(
                    child: Stack(children: [
                  Positioned.fill(
                      child: GestureDetector(
                          behavior: HitTestBehavior.opaque,
                          onTapUp: _tap,
                          onLongPressStart: (d) => _send(MapLongPressEvent(widget.id, toMap(d.localPosition))),
                          onDoubleTapDown: !pinch ? null : (d) => _doubleTap = d.localPosition,
                          onDoubleTap: !pinch ? null : () => move(CameraUpdate.zoomBy(1, _doubleTap), const Duration(milliseconds: 250)),
                          onScaleStart: _scaleStart,
                          onScaleUpdate: _scaleUpdate,
                          onScaleEnd: _scaleEnd,
                          child: ColoredBox(
                              color: const Color(0xFFE8EAED),
                              child: Transform(
                                  transform: Matrix4.translationValues(middle.dx, middle.dy, 0)
                                    ..rotateZ(-bearing * math.pi / 180)
                                    ..translateByDouble(-middle.dx, -middle.dy, 0, 1),
                                  child: Stack(clipBehavior: Clip.none, children: [
                                    if (!none) ..._layer('', 1, 19, _street),
                                    for (final o in extra) ..._layer(o.tileOverlayId.value, 1 - o.transparency, 21, (x, y, z) async => (await o.tileProvider!.getTile(x, y, z)).data),
                                  ]))))),
                  Positioned.fill(child: IgnorePointer(child: CustomPaint(painter: _Shapes(this)))),
                  if (here != null)
                    Positioned(
                        left: toScreen(here!).dx - 10,
                        top: toScreen(here!).dy - 10,
                        child: IgnorePointer(
                            child: Container(
                                width: 20,
                                height: 20,
                                decoration: BoxDecoration(color: const Color(0xFF4285F4), shape: BoxShape.circle, border: Border.all(color: Colors.white, width: 3), boxShadow: const [BoxShadow(color: Color(0x55000000), blurRadius: 4)])))),
                  for (final m in pins) _marker(m),
                  if (open != null && open.infoWindow.title != null) _window(open),
                  if (!none)
                    Positioned(
                        left: padding.left + 4,
                        bottom: padding.bottom + safe + 2,
                        child: const IgnorePointer(
                            child: ColoredBox(
                                color: Color(0xB3FFFFFF),
                                child: Text(' © OpenStreetMap contributors ', style: TextStyle(color: Color(0xFF333333), fontSize: 9, fontWeight: FontWeight.normal, decoration: TextDecoration.none))))),
                  if (showHere && hereButton && here != null)
                    Positioned(
                        right: padding.right + 12,
                        bottom: padding.bottom + safe + 16,
                        child: GestureDetector(
                            onTap: () => move(CameraUpdate.newLatLngZoom(here!, math.max(zoom, 15)), const Duration(milliseconds: 500)),
                            child: Container(
                                width: 56,
                                height: 56,
                                decoration: const BoxDecoration(color: Colors.white, shape: BoxShape.circle, boxShadow: [BoxShadow(color: Color(0x44000000), blurRadius: 5, offset: Offset(0, 1))]),
                                child: const Icon(Icons.my_location, color: Color(0xFF5F6368), size: 24)))),
                ]))));
      });
}

class _Shapes extends CustomPainter {
  _Shapes(this.map);
  final _MapState map;
  @override
  bool shouldRepaint(_Shapes old) => true;
  @override
  void paint(Canvas canvas, Size size) {
    final all = <(int, VoidCallback)>[
      for (final x in map.polygons.values)
        if (x.visible && x.points.isNotEmpty) (x.zIndex, () => _area(canvas, map._path([x.points, ...x.holes], true), x.fillColor, x.strokeColor, x.strokeWidth)),
      for (final x in map.circles.values)
        if (x.visible) (x.zIndex, () => _area(canvas, Path()..addOval(Rect.fromCircle(center: map.toScreen(x.center), radius: map._meters(x.radius, x.center.latitude))), x.fillColor, x.strokeColor, x.strokeWidth)),
      for (final x in map.polylines.values)
        if (x.visible && x.points.length > 1) (x.zIndex, () => _line(canvas, x)),
    ];
    for (final z in all.map((e) => e.$1).toSet().toList()..sort()) {
      for (final e in all) {
        if (e.$1 == z) e.$2();
      }
    }
  }

  void _area(Canvas canvas, Path path, Color fill, Color stroke, int width) {
    canvas.drawPath(path, Paint()..color = fill);
    if (width > 0) canvas.drawPath(path, _stroke(stroke, width));
  }

  Paint _stroke(Color c, int width) => Paint()
    ..color = c
    ..style = PaintingStyle.stroke
    ..strokeWidth = width.toDouble()
    ..strokeJoin = StrokeJoin.round;

  void _line(Canvas canvas, Polyline l) {
    final path = map._path([l.points], false), paint = _stroke(l.color, l.width);
    if (l.startCap == Cap.roundCap || l.endCap == Cap.roundCap) paint.strokeCap = StrokeCap.round;
    final w = l.width.toDouble();
    final steps = [
      for (final p in l.patterns)
        switch (p.toJson()) {
          ['dash', final num n] => (true, n.toDouble()),
          ['gap', final num n] => (false, n.toDouble()),
          _ => (null, w),
        }
    ];
    if (steps.fold(0.0, (a, s) => a + s.$2) < 1) return canvas.drawPath(path, paint);
    for (final m in path.computeMetrics()) {
      var at = 0.0, i = 0;
      if (m.length > 20000) return canvas.drawPath(path, paint);      // rota enorme muito de perto: tracejar custaria caro demais
      while (at < m.length) {
        final (on, n) = steps[i++ % steps.length];
        if (on == null) canvas.drawCircle(m.getTangentForOffset(at + w / 2)?.position ?? Offset.zero, w / 2, Paint()..color = l.color);
        if (on ?? false) canvas.drawPath(m.extractPath(at, at + n), paint);
        at += n;
      }
    }
  }
}

class _Pin extends StatelessWidget {
  const _Pin({required this.color, this.border});
  final Color color;
  final Color? border;
  @override
  Widget build(BuildContext context) => CustomPaint(size: const Size(27, 43), painter: _PinPainter(color, border ?? Color.lerp(color, Colors.black, 0.35)!));
}

class _PinPainter extends CustomPainter {
  _PinPainter(this.color, this.border);
  final Color color, border;
  @override
  bool shouldRepaint(_PinPainter old) => old.color != color || old.border != border;
  @override
  void paint(Canvas canvas, Size s) {
    final r = s.width / 2;
    final path = Path()
      ..moveTo(r, s.height)
      ..cubicTo(r, s.height * 0.72, 0.5, r * 1.9, 0.5, r)
      ..arcToPoint(Offset(s.width - 0.5, r), radius: Radius.circular(r - 0.5))
      ..cubicTo(s.width - 0.5, r * 1.9, r, s.height * 0.72, r, s.height)
      ..close();
    canvas.drawPath(path, Paint()..color = color);
    canvas.drawPath(
        path,
        Paint()
          ..color = border
          ..style = PaintingStyle.stroke);
    canvas.drawCircle(Offset(r, r), r * 0.36, Paint()..color = border);
  }
}
