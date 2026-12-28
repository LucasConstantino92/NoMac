// O react-native-maps no NoMac. O mapa da Apple do motor não aceita as classes desse pacote, então aqui o mapa vem do
// OpenStreetMap. O app usa o react-native-maps como sempre. Contas em "mundo": x e y de 0 a 1 na projeção de Mercator.
import React from 'react';
import {Animated, Image, Pressable, StyleSheet, Text, View, processColor, requireNativeComponent} from 'react-native';

const Shapes = requireNativeComponent('NMMapShapes');
const TileView = requireNativeComponent('NMMapTile');
const OSM = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const Ctx = React.createContext(null);
const FILL = StyleSheet.absoluteFill;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const wide = (z) => 256 * 2 ** z;
const toWorld = (c) => { const s = Math.sin((clamp(+c.latitude, -85.05, 85.05) * Math.PI) / 180); return {x: (+c.longitude + 180) / 360, y: 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)}; };
const toCoord = (p) => ({latitude: (Math.atan(Math.sinh(Math.PI * (1 - 2 * p.y))) * 180) / Math.PI, longitude: p.x * 360 - 180});
const event = (nativeEvent) => { let stopped = false; return {nativeEvent, persist() {}, preventDefault() {}, stopPropagation() { stopped = true; }, isPropagationStopped: () => stopped}; };
const corners = (b) => (Array.isArray(b?.[0]) ? b.map(([latitude, longitude]) => ({latitude, longitude})) : b);

const Tile = React.memo(({uri, x, y, size, opacity}) => <TileView uri={uri} pointerEvents="none" style={{position: 'absolute', left: x, top: y, width: size, height: size, opacity}} />);

class MapView extends React.Component {
  state = {n: 0};
  size = null; v = null; o = null; shapes = new Map(); marks = new Set(); at = {x: 0, y: 0}; seq = 0; old = null; me = null; picked = null;
  box = React.createRef();

  get w() { return this.size.width; }
  get h() { return this.size.height; }
  zoomLimits() { const p = this.props; return [Math.max(0, p.minZoomLevel || 0), Math.min(20, p.maxZoomLevel || 20)]; }
  fits(z) { const [a, b] = this.zoomLimits(); return clamp(z, Math.max(a, Math.log2(this.h / 256)), b); }
  viewOf(region, pad = {}) {
    const lat = Math.abs(region.latitudeDelta || 0.01) / 2, lng = Math.abs(region.longitudeDelta || 0.01) / 2;
    return this.viewFor([{latitude: region.latitude + lat, longitude: region.longitude - lng}, {latitude: region.latitude - lat, longitude: region.longitude + lng}], pad, toWorld(region));
  }
  viewFor(list, pad = {}, center) {
    const {top = 0, left = 0, right = 0, bottom = 0} = pad, ps = list.map(toWorld), xs = ps.map((p) => p.x), ys = ps.map((p) => p.y);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const z = this.fits(Math.min(Math.log2(Math.max(20, this.w - left - right) / 256 / Math.max(x1 - x0, 1e-7)), Math.log2(Math.max(20, this.h - top - bottom) / 256 / Math.max(y1 - y0, 1e-7)))), W = wide(z);
    return {x: center ? center.x : (x0 + x1) / 2 + (right - left) / 2 / W, y: center ? center.y : (y0 + y1) / 2 + (bottom - top) / 2 / W, z};
  }
  region(v = this.v) {
    const W = wide(v.z), a = toCoord({x: v.x - this.w / 2 / W, y: v.y - this.h / 2 / W}), b = toCoord({x: v.x + this.w / 2 / W, y: v.y + this.h / 2 / W});
    return {...toCoord(v), latitudeDelta: a.latitude - b.latitude, longitudeDelta: b.longitude - a.longitude};
  }
  coordAt(p) { const W = wide(this.v.z); return toCoord({x: this.v.x + (p.x - this.w / 2) / W, y: this.v.y + (p.y - this.h / 2) / W}); }
  pointOf(c) { const W = wide(this.v.z), p = toWorld(c); return {x: this.w / 2 + (p.x - this.v.x) * W, y: this.h / 2 + (p.y - this.v.y) * W}; }
  altitude(v = this.v) { return ((40075016 * Math.cos((toCoord(v).latitude * Math.PI) / 180)) / wide(v.z)) * (this.h / (2 * Math.tan(Math.PI / 12))); }
  viewOfCamera(c) {
    const p = c.center ? toWorld(c.center) : this.v; let z = c.zoom ?? this.v?.z ?? 10;
    if (c.zoom == null && c.altitude) z = Math.log2(((40075016 * Math.cos((toCoord(p).latitude * Math.PI) / 180)) / 256 / c.altitude) * (this.h / (2 * Math.tan(Math.PI / 12))));
    return {x: p.x, y: p.y, z: this.fits(z)};
  }

  draw() { if (this.gone) return; this.setState((s) => ({n: s.n + 1})); }
  move(v, gesture, settle) {
    this.v = {x: v.x - Math.floor(v.x), y: clamp(v.y, 0, 1), z: v.z}; if (settle) this.anchor(); this.draw();
    this.props.onRegionChange?.(this.region(), {isGesture: !!gesture});
  }
  // Tudo é desenhado a partir de um ponto fixo; arrastar só empurra as camadas prontas.
  anchor() { const tz = this.level(); if (this.o && this.level(this.o.z) !== tz) { this.old = this.o; clearTimeout(this.fade); this.fade = setTimeout(() => { this.old = null; this.draw(); }, 6000); } this.o = this.v; }
  level(z = this.v.z) { return clamp(Math.round(z), 0, 19); }
  start(gesture) { if (!this.moving) { this.moving = true; this.props.onRegionChangeStart?.(this.region(), {isGesture: !!gesture}); } }
  done(gesture) { this.anchor(); this.draw(); this.moving = false; const r = this.region(), d = {isGesture: !!gesture}; this.props.onRegionChangeComplete?.(r, d); }
  stop() { cancelAnimationFrame(this.frame); this.frame = 0; }
  go(to, ms = 500, gesture = false) {
    if (!this.v) { this.later = to; return; }
    this.stop(); this.start(gesture);
    if (!(ms > 0)) { this.move(to, gesture); return this.done(gesture); }
    const from = this.v, t0 = Date.now(), flat = Math.abs(to.z - from.z) < 1e-6, k = 2 ** (from.z - to.z);
    const step = () => {
      const t = clamp((Date.now() - t0) / ms, 0, 1), e = t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2, z = from.z + (to.z - from.z) * e;
      const s = flat ? e : (1 - 2 ** (from.z - z)) / (1 - k);      // o ponto de chegada anda reto na tela enquanto o zoom muda
      this.move({x: from.x + (to.x - from.x) * s, y: from.y + (to.y - from.y) * s, z}, gesture);
      if (t < 1) this.frame = requestAnimationFrame(step); else this.done(gesture);
    };
    this.frame = requestAnimationFrame(step);
  }

  // ---- o que o app chama ----
  ready(make, ms) { if (this.size) this.go(make(), ms); else this.queue = [...(this.queue ?? []), () => this.go(make(), ms)]; }
  animateToRegion(r, ms = 500) { this.ready(() => this.viewOf(r), ms); }
  setRegion(r) { this.ready(() => this.viewOf(r), 0); }
  animateCamera(c, o) { this.ready(() => this.viewOfCamera(c), o?.duration ?? 500); }
  setCamera(c) { this.ready(() => this.viewOfCamera(c), 0); }
  async getCamera() { return {center: toCoord(this.v), heading: 0, pitch: 0, zoom: this.v.z, altitude: this.altitude()}; }
  fitToCoordinates(list = [], {edgePadding, animated = true} = {}) { if (list.length) this.ready(() => this.viewFor(list, edgePadding), animated ? 500 : 0); }
  fitToElements(o = {}) { this.fitToCoordinates([...[...this.marks].map((m) => m.where()), ...[...this.shapes.values()].flatMap((s) => s.props.coordinates ?? (s.props.center ? [s.props.center] : []))], o); }
  fitToSuppliedMarkers(ids, o = {}) { this.fitToCoordinates([...this.marks].filter((m) => ids.includes(m.props.identifier)).map((m) => m.where()), o); }
  async getMapBoundaries() { return this.boundingBoxForRegion(this.region()); }
  boundingBoxForRegion(r) { return {northEast: {latitude: r.latitude + r.latitudeDelta / 2, longitude: r.longitude + r.longitudeDelta / 2}, southWest: {latitude: r.latitude - r.latitudeDelta / 2, longitude: r.longitude - r.longitudeDelta / 2}}; }
  setMapBoundaries() {}
  setIndoorActiveLevelIndex() {}
  setNativeProps(p) { if (p.region) this.setRegion(p.region); }
  async pointForCoordinate(c) { return this.pointOf(c); }
  async coordinateForPoint(p) { return this.coordAt(p); }
  async getMarkersFrames() { return Object.fromEntries([...this.marks].filter((m) => m.props.identifier).map((m) => { const p = this.pointOf(m.where()), s = m.state.box ?? {width: 0, height: 0}; return [m.props.identifier, {point: p, frame: {x: p.x - s.width / 2, y: p.y - s.height / 2, ...s}}]; })); }
  async takeSnapshot() { throw new Error('NoMac: takeSnapshot is not available in the simulated iPhone.'); }
  async addressForCoordinate() { throw new Error('NoMac: addressForCoordinate is not available in the simulated iPhone.'); }

  // ---- o que os filhos chamam ----
  put(id, shape) { this.shapes.set(id, shape); this.soon(); }
  drop(id) { this.shapes.delete(id); this.soon(); }
  soon() { this.list = null; if (!this.wait) this.wait = Promise.resolve().then(() => { this.wait = null; this.draw(); }); }
  pick(m) {
    const was = this.picked; if (was === m) return; this.picked = m;
    if (was) { was.forceUpdate(); was.props.onDeselect?.(was.told('marker-deselect')); this.props.onMarkerDeselect?.(was.told('marker-deselect')); }
    if (m) { m.forceUpdate(); m.props.onSelect?.(m.told('marker-select')); this.props.onMarkerSelect?.(m.told('marker-select')); }
  }

  // ---- toques ----
  local(t) { return {x: t.pageX - this.at.x, y: t.pageY - this.at.y}; }
  place = () => this.box.current?.measureInWindow((x, y) => { if (Number.isFinite(x)) this.at = {x, y}; });
  begin = (e) => { const t = e.nativeEvent.touches; this.from = {x: e.nativeEvent.pageX, y: e.nativeEvent.pageY}; this.fingers = t.length; this.place(); return false; };
  wants = (e) => {
    if (this.dragging) return false;
    const t = e.nativeEvent; if (t.touches.length > 1) return this.props.zoomEnabled !== false;
    return this.props.scrollEnabled !== false && !!this.from && Math.hypot(t.pageX - this.from.x, t.pageY - this.from.y) > 6;
  };
  hold(touches) { const p = touches.map((t) => this.local(t)); this.g = {v: this.v, p, trail: [], moved: this.g?.moved}; }
  grant = (e) => {
    if (!this.v) return; this.g = null; this.stop(); this.hold(e.nativeEvent.touches); clearTimeout(this.press);
    const p = this.local(e.nativeEvent); this.press = setTimeout(() => { if (this.g && !this.g.moved) { this.g.long = true; this.props.onLongPress?.(event({coordinate: this.coordAt(p), position: p, action: 'long-press'})); } }, 500);
  };
  drag = (e) => {
    const g = this.g, ts = e.nativeEvent.touches; if (!g || !ts.length) return;
    if (ts.length !== g.p.length) return this.hold(ts);
    const p = ts.map((t) => this.local(t)), two = p.length > 1, mid = (l) => (two ? {x: (l[0].x + l[1].x) / 2, y: (l[0].y + l[1].y) / 2} : l[0]), a = mid(g.p), b = mid(p);
    if (!g.moved && !two && Math.hypot(b.x - a.x, b.y - a.y) < 4) return;
    if (two ? this.props.zoomEnabled === false : this.props.scrollEnabled === false) return;
    if (!g.moved) { g.moved = true; clearTimeout(this.press); this.start(true); }
    const far = (l) => Math.hypot(l[0].x - l[1].x, l[0].y - l[1].y) || 1, z = two ? this.fits(g.v.z + Math.log2(far(p) / far(g.p))) : g.v.z, W0 = wide(g.v.z), W = wide(z);
    const wx = g.v.x + (a.x - this.w / 2) / W0, wy = g.v.y + (a.y - this.h / 2) / W0;
    this.move({x: wx - (b.x - this.w / 2) / W, y: wy - (b.y - this.h / 2) / W, z}, true);
    g.trail.push({...b, t: Date.now()}); if (g.trail.length > 6) g.trail.shift();
    this.props.onPanDrag?.(event({coordinate: this.coordAt(b), position: b, numberOfTouches: ts.length}));
  };
  release = (e) => {
    clearTimeout(this.press); const g = this.g; this.g = null; if (!g || !this.v) return;
    if (!g.moved) { if (!g.long) this.tap(this.local(e.nativeEvent)); return; }
    const a = g.trail[0], b = g.trail.at(-1), dt = b && a ? b.t - a.t : 0; if (!dt || Date.now() - b.t > 60 || g.p.length > 1) return this.done(true);
    let vx = (b.x - a.x) / dt, vy = (b.y - a.y) / dt, last = Date.now();
    if (Math.hypot(vx, vy) < 0.15) return this.done(true);
    const slide = () => { const now = Date.now(), d = Math.min(48, now - last), W = wide(this.v.z); last = now; this.move({x: this.v.x - (vx * d) / W, y: this.v.y - (vy * d) / W, z: this.v.z}, true); const k = 0.996 ** d; vx *= k; vy *= k; if (Math.hypot(vx, vy) > 0.02) this.frame = requestAnimationFrame(slide); else this.done(true); };
    this.frame = requestAnimationFrame(slide);
  };
  lost = () => { clearTimeout(this.press); const g = this.g; this.g = null; if (g?.moved) this.done(true); };
  tap(p) {
    const c = this.coordAt(p), now = Date.now(), twice = this.last && now - this.last.t < 300 && Math.hypot(p.x - this.last.x, p.y - this.last.y) < 30; this.last = twice ? null : {...p, t: now};
    if (twice) {
      this.props.onDoublePress?.(event({coordinate: c, position: p, action: 'double-press'}));
      if (this.props.zoomEnabled !== false && this.props.zoomTapEnabled !== false) { const z = this.fits(this.v.z + 1), W = wide(z), q = toWorld(c); this.go({x: q.x - (p.x - this.w / 2) / W, y: q.y - (p.y - this.h / 2) / W, z}, 300, true); }
      return;
    }
    const hit = this.sorted().findLast((s) => s.props.onPress && s.props.tappable !== false && touches(this, s, p));
    this.pick(null);
    if (hit) return hit.props.onPress(event({coordinate: c, position: p, action: `${hit.kind}-press`}));
    this.props.onPress?.(event({coordinate: c, position: p, action: 'press'}));
  }

  // ---- vida ----
  laid = (e) => {
    this.props.onLayout?.(e); const {width, height} = e.nativeEvent.layout; if (!width || !height) return;
    const first = !this.size; this.size = {width, height}; this.place();
    if (first) {
      const p = this.props, cam = p.camera ?? p.initialCamera, r = p.region ?? p.initialRegion;
      this.v = {x: 0.5, y: 0.5, z: this.fits(1)}; this.v = cam ? this.viewOfCamera(cam) : r ? this.viewOf(r) : this.v;
    } else this.v = {...this.v, z: this.fits(this.v.z)};
    this.anchor(); this.draw(); if (!first) return;
    setTimeout(() => { if (this.gone) return; this.props.onMapReady?.(event(null)); this.props.onRegionChangeComplete?.(this.region(), {isGesture: false}); const q = this.queue; this.queue = null; q?.forEach((f) => f()); }, 0);
    setTimeout(() => { if (!this.gone) this.props.onMapLoaded?.(event(null)); }, 600);
  };
  componentDidUpdate(old) {
    if (!this.size) return; const {region: r, camera: c} = this.props;
    if (r && JSON.stringify(plain(r)) !== this.asked) { this.asked = JSON.stringify(plain(r)); const now = this.region(), far = Math.abs(now.latitude - r.latitude) + Math.abs(now.longitude - r.longitude) > now.longitudeDelta / 500 || (r.longitudeDelta && Math.abs(this.viewOf(r).z - this.v.z) > 0.01); if (far && !this.g && !this.frame) { this.v = this.viewOf(r); this.anchor(); this.draw(); } }
    if (c && c !== old.camera && JSON.stringify(c) !== JSON.stringify(old.camera)) this.go(this.viewOfCamera(c), 0);
  }
  componentWillUnmount() { this.gone = true; this.stop(); clearTimeout(this.fade); clearTimeout(this.press); }
  located = ({nativeEvent: n}) => {
    this.me = {...n}; this.props.onUserLocationChange?.(event({coordinate: {...n}}));
    if (this.props.followsUserLocation && this.v && !this.g) { const p = toWorld(n); this.go({...this.v, ...p}, 300); } else this.draw();
  };

  sorted() { return (this.list ??= [...this.shapes.values()].map((s, i) => [s, i]).sort(([a, i], [b, j]) => (a.props.zIndex ?? 0) - (b.props.zIndex ?? 0) || i - j).map(([s]) => s)); }
  tiles(o, tz, make, key, opacity) {
    const W = wide(o.z), n = 2 ** tz, size = W / n, k = wide(this.v.z) / W, hw = this.w / 2 / k, hh = this.h / 2 / k, cx = (this.v.x - o.x) * W, cy = (this.v.y - o.y) * W, out = [];
    const x0 = Math.floor((o.x * W + cx - hw) / size), x1 = Math.floor((o.x * W + cx + hw) / size), y0 = Math.max(0, Math.floor((o.y * W + cy - hh) / size)), y1 = Math.min(n - 1, Math.floor((o.y * W + cy + hh) / size));
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > 120) return out;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const uri = make(((x % n) + n) % n, y, tz); if (uri) out.push(<Tile key={`${key}/${tz}/${x}/${y}`} uri={uri} size={size + 0.4} x={x * size - o.x * W + this.w / 2} y={y * size - o.y * W + this.h / 2} opacity={opacity} />); }
    return out;
  }
  layer(o, tz, all) {
    const s = wide(this.v.z) / wide(o.z), W = wide(this.v.z), base = this.props.mapType !== 'none' && !this.sorted().some((t) => t.kind === 'tiles' && t.props.shouldReplaceMapContent);
    let dx = o.x - this.v.x; if (Math.abs(dx) > 0.5) dx -= Math.sign(dx);
    return (
      <View key={`c${tz}`} pointerEvents="none" style={[FILL, {transform: [{translateX: dx * W}, {translateY: (o.y - this.v.y) * W}, {scale: s}]}]}>
        {base && this.tiles(o, tz, (x, y, z) => OSM.replace('{z}', z).replace('{x}', x).replace('{y}', y), 'm', 1)}
        {all && this.sorted().filter((t) => t.kind === 'tiles').map((t, i) => this.tiles(o, clamp(tz, t.props.minimumZ ?? 0, t.props.maximumNativeZ ?? t.props.maximumZ ?? 19), t.make, `t${i}`, t.props.opacity ?? 1))}
        {all && this.sorted().filter((t) => t.kind === 'overlay').map((t, i) => { const [a, b] = corners(t.props.bounds).map(toWorld), L = wide(o.z); return <Image key={`i${i}`} source={fix(t.props.image)} resizeMode="stretch" style={{position: 'absolute', left: (Math.min(a.x, b.x) - o.x) * L + this.w / 2, top: (Math.min(a.y, b.y) - o.y) * L + this.h / 2, width: Math.abs(a.x - b.x) * L, height: Math.abs(a.y - b.y) * L, opacity: t.props.opacity ?? 1, transform: [{rotate: `${t.props.bearing ?? 0}deg`}]}} />; })}
        {all && this.lines(o)}
      </View>
    );
  }
  lines(o) {
    const list = this.sorted();
    if (this.drawn?.list !== list || this.drawn.o !== o || this.drawn.w !== this.w || this.drawn.h !== this.h) this.drawn = {list, o, w: this.w, h: this.h, shapes: list.flatMap((s) => outline(s, o, this.w, this.h))};
    return <Shapes style={FILL} shapes={this.drawn.shapes} locate={!!this.props.showsUserLocation} onLocate={this.located} />;
  }
  render() {
    const p = this.props;
    let inside = null;
    if (this.v) {
      const W = wide(this.v.z), o = this.o; let dx = o.x - this.v.x; if (Math.abs(dx) > 0.5) dx -= Math.sign(dx);
      if (this.ctx?.o !== o || this.ctx.z !== this.v.z || this.ctx.w !== this.w || this.ctx.h !== this.h) this.ctx = {map: this, o, z: this.v.z, w: this.w, h: this.h};
      inside = (
        <>
          {this.old && this.layer(this.old, this.level(this.old.z), false)}
          {this.layer(o, this.level(o.z), true)}
          <View pointerEvents="box-none" style={[FILL, {transform: [{translateX: dx * W}, {translateY: (o.y - this.v.y) * W}]}]}>
            <Ctx.Provider value={this.ctx}>
              {p.showsUserLocation && this.me && <Dot at={this.me} color={p.tintColor} />}
              {p.children}
            </Ctx.Provider>
          </View>
          <Text pointerEvents="none" style={styles.credit}>© OpenStreetMap contributors</Text>
        </>
      );
    }
    return (
      <View ref={this.box} testID={p.testID} accessibilityLabel={p.accessibilityLabel} style={[styles.map, p.loadingBackgroundColor && {backgroundColor: p.loadingBackgroundColor}, p.style]} onLayout={this.laid} pointerEvents={p.pointerEvents}
        onStartShouldSetResponderCapture={this.begin} onStartShouldSetResponder={() => true} onMoveShouldSetResponderCapture={this.wants}
        onResponderGrant={this.grant} onResponderMove={this.drag} onResponderRelease={this.release} onResponderTerminate={this.lost} onResponderTerminationRequest={() => !this.g?.moved}>
        {inside}
      </View>
    );
  }
}
const plain = (r) => [r.latitude, r.longitude, r.latitudeDelta, r.longitudeDelta];
const fix = (s) => (typeof s === 'string' ? {uri: s} : s);

// ---- linhas, áreas e círculos ----
function rings(s) {
  const p = s.props;
  if (s.kind === 'circle') return [ring(p.center, p.radius)];
  if (s.kind === 'polygon') return [p.coordinates ?? [], ...(p.holes ?? [])];
  return [p.coordinates ?? []];
}
const ring = (c, r) => Array.from({length: 72}, (_, i) => { const a = (i * Math.PI) / 36, d = r / 111320; return {latitude: +c.latitude + d * Math.sin(a), longitude: +c.longitude + (d * Math.cos(a)) / Math.cos((c.latitude * Math.PI) / 180)}; });
function outline(s, o, w, h) {
  const p = s.props, W = wide(o.z), flat = (l) => l.flatMap((c) => { const q = toWorld(c); return [(q.x - o.x) * W + w / 2, (q.y - o.y) * W + h / 2]; });
  if (s.kind === 'heat') return (p.points ?? []).flatMap((c) => [1, 0.7, 0.4].map((k) => { const q = flat([c]), r = (p.radius ?? 20) * k; return {closed: true, width: 0, fill: processColor(['rgba(255,80,0,0.22)', 'rgba(255,170,0,0.22)', 'rgba(120,200,0,0.18)'][k === 0.4 ? 0 : k === 0.7 ? 1 : 2]), d: [Array.from({length: 24}, (_, i) => [q[0] + r * Math.cos((i * Math.PI) / 12), q[1] + r * Math.sin((i * Math.PI) / 12)]).flat()]}; }));
  if (!['polyline', 'polygon', 'circle'].includes(s.kind)) return [];
  const d = rings(s).filter((l) => l.length > 1).map(flat), base = {width: p.strokeWidth ?? 1, cap: p.lineCap, join: p.lineJoin === 'miter' || p.lineJoin === 'bevel' ? p.lineJoin : undefined, dash: p.lineDashPattern?.length ? p.lineDashPattern : undefined, phase: p.lineDashPhase};
  if (s.kind === 'polyline' && p.strokeColors?.length && d[0]) return Array.from({length: d[0].length / 2 - 1}, (_, i) => ({...base, d: [d[0].slice(i * 2, i * 2 + 4)], stroke: processColor(p.strokeColors[Math.min(i, p.strokeColors.length - 1)])}));
  return d.length ? [{...base, d, closed: s.kind !== 'polyline', fill: p.fillColor ? processColor(p.fillColor) : undefined, stroke: processColor(p.strokeColor ?? '#000')}] : [];
}
function touches(map, s, p) {
  if (s.kind === 'overlay') { const [a, b] = corners(s.props.bounds).map((c) => map.pointOf(c)); return p.x >= Math.min(a.x, b.x) && p.x <= Math.max(a.x, b.x) && p.y >= Math.min(a.y, b.y) && p.y <= Math.max(a.y, b.y); }
  if (!['polyline', 'polygon', 'circle'].includes(s.kind)) return false;
  const all = rings(s).map((l) => l.map((c) => map.pointOf(c)));
  if (s.kind === 'polyline') { const l = all[0], reach = Math.max(12, (s.props.strokeWidth ?? 1) / 2 + 6); return l.some((b, i) => { if (!i) return false; const a = l[i - 1], dx = b.x - a.x, dy = b.y - a.y, t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1); return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy) < reach; }); }
  let inside = false; for (const l of all) for (let i = 0, j = l.length - 1; i < l.length; j = i++) if (l[i].y > p.y !== l[j].y > p.y && p.x < ((l[j].x - l[i].x) * (p.y - l[i].y)) / (l[j].y - l[i].y) + l[i].x) inside = !inside;
  return inside;
}
let ids = 0;
function shape(kind, make) {
  class Shape extends React.Component {
    static contextType = Ctx;
    id = ++ids;
    tell() { this.context?.map.put(this.id, {kind, props: this.props, make: make?.(this.props)}); }
    componentDidMount() { this.tell(); }
    componentDidUpdate(old) { const a = this.props, k = Object.keys({...a, ...old}); if (k.some((n) => a[n] !== old[n] && (typeof a[n] !== 'object' || JSON.stringify(a[n]) !== JSON.stringify(old[n])))) this.tell(); }
    componentWillUnmount() { this.context?.map.drop(this.id); }
    setNativeProps() {}
    render() { return null; }
  }
  Shape.displayName = `Map-${kind}`; Shape.Animated = Animated.createAnimatedComponent(Shape); return Shape;
}
const flip = (p, y, z) => (p.flipY ? 2 ** z - 1 - y : y);
const Polyline = shape('polyline'), Polygon = shape('polygon'), Circle = shape('circle'), Heatmap = shape('heat'), Overlay = shape('overlay');
const UrlTile = shape('tiles', (p) => (x, y, z) => (z < (p.minimumZ ?? 0) || z > (p.maximumZ ?? 30) ? null : p.urlTemplate?.replace('{z}', z).replace('{x}', x).replace('{y}', flip(p, y, z))));
const LocalTile = shape('tiles', (p) => (x, y, z) => p.pathTemplate?.replace('{z}', z).replace('{x}', x).replace('{y}', y));
const WMSTile = shape('tiles', (p) => (x, y, z) => { const n = 40075016.68557849 / 2 ** z, o = -20037508.342789244, a = {minX: o + x * n, maxX: o + (x + 1) * n, minY: -o - (y + 1) * n, maxY: -o - y * n, width: p.tileSize ?? 256, height: p.tileSize ?? 256}; return p.urlTemplate?.replace(/\{(\w+)\}/g, (m, k) => a[k] ?? m); });

// ---- pinos ----
const Pin = ({color}) => (
  <View style={styles.pin}><View style={[styles.head, {backgroundColor: color}]}><View style={styles.eye} /></View><View style={[styles.tip, {borderTopColor: color}]} /></View>
);
const Dot = ({at, color}) => { const c = React.useContext(Ctx), p = toWorld(at), W = wide(c.z); return <View pointerEvents="none" style={[styles.dot, {left: (p.x - c.o.x) * W + c.w / 2 - 11, top: (p.y - c.o.y) * W + c.h / 2 - 11}]}><View style={[styles.core, color && {backgroundColor: color}]} /></View>; };

class Callout extends React.Component { render() { return this.props.children ?? null; } }
const CalloutSubview = ({onPress, children, ...p}) => <Pressable {...p} onPress={(e) => onPress?.(e)}>{children}</Pressable>;

class Marker extends React.Component {
  static contextType = Ctx;
  state = {at: null, box: null, note: null};
  componentDidMount() { this.context?.map.marks.add(this); if (this.props.isPreselected) this.showCallout(); }
  componentWillUnmount() { cancelAnimationFrame(this.frame); clearTimeout(this.press); const m = this.context?.map; if (!m) return; m.marks.delete(this); if (m.picked === this) m.picked = null; if (m.dragging === this) m.dragging = null; }
  componentDidUpdate(old) { const a = this.props.coordinate, b = old.coordinate; if (this.state.at && !this.frame && (a.latitude !== b.latitude || a.longitude !== b.longitude)) this.setState({at: null}); }
  where() { return this.state.at ?? this.props.coordinate; }
  told(action, more) { const c = this.where(); return event({id: this.props.identifier, coordinate: {latitude: +c.latitude, longitude: +c.longitude}, position: this.context.map.pointOf(c), action, ...more}); }
  showCallout() { this.context?.map.pick(this); }
  hideCallout() { const m = this.context?.map; if (m?.picked === this) m.pick(null); }
  redrawCallout() {}
  redraw() {}
  setNativeProps(p) { if (p.coordinate) this.setState({at: p.coordinate}); }
  setCoordinates(at) { this.setState({at}); }
  animateMarkerToCoordinate(to, ms = 500) {
    cancelAnimationFrame(this.frame); const a = this.where(), t0 = Date.now();
    const step = () => { const t = clamp((Date.now() - t0) / ms, 0, 1); this.setState({at: {latitude: a.latitude + (to.latitude - a.latitude) * t, longitude: a.longitude + (to.longitude - a.longitude) * t}}); this.frame = t < 1 ? requestAnimationFrame(step) : 0; };
    step();
  }
  pressed() {
    const {map} = this.context, e = this.told('marker-press'); map.pick(this); this.props.onPress?.(e); map.props.onMarkerPress?.(e);
    if (!this.props.stopPropagation && !e.isPropagationStopped()) map.props.onPress?.(e);
  }
  grant = (e) => {
    const {map} = this.context, n = e.nativeEvent; this.start = {x: n.pageX, y: n.pageY, p: map.pointOf(this.where())}; this.moved = false; if (!this.props.draggable) return;
    this.press = setTimeout(() => { map.dragging = this; this.moved = true; this.props.onDragStart?.(this.told('marker-drag-start')); map.props.onMarkerDragStart?.(this.told('marker-drag-start')); }, 350);
  };
  drag = (e) => {
    const {map} = this.context, n = e.nativeEvent, s = this.start; if (map.dragging !== this) return;
    this.setState({at: map.coordAt({x: s.p.x + n.pageX - s.x, y: s.p.y + n.pageY - s.y})}, () => { this.props.onDrag?.(this.told('marker-drag')); map.props.onMarkerDrag?.(this.told('marker-drag')); });
  };
  release = () => { clearTimeout(this.press); const {map} = this.context; if (map.dragging === this) { map.dragging = null; this.props.onDragEnd?.(this.told('marker-drag-end')); map.props.onMarkerDragEnd?.(this.told('marker-drag-end')); } else if (this.props.tappable !== false) this.pressed(); };
  lost = () => { clearTimeout(this.press); if (this.context.map.dragging === this) this.context.map.dragging = null; };
  note() {
    const p = this.props, {map} = this.context, own = React.Children.toArray(p.children).find((c) => c.type === Callout); if (map.picked !== this || (!own && !p.title && !p.description)) return null;
    const b = this.state.box, n = this.state.note, off = this.offset();
    const told = () => { const e = this.told('callout-press'); own?.props.onPress?.(e); p.onCalloutPress?.(e); map.props.onCalloutPress?.(e); };
    const text = <>{!!p.title && <Text style={styles.title}>{p.title}</Text>}{!!p.description && <Text style={styles.about}>{p.description}</Text>}</>;
    return (
      <View style={[styles.free, {left: b.width / 2 - 150, top: -(n?.height ?? 0) - 4, width: 300, opacity: n && off ? 1 : 0}]} pointerEvents="box-none" onLayout={(e) => { const {width, height} = e.nativeEvent.layout; if (n?.height !== height) this.setState({note: {width, height}}); }}>
        <Pressable onPress={told} style={own?.props.tooltip ? [{alignSelf: 'center'}, own.props.style] : [styles.bubble, own?.props.style]}>{own ? own.props.children : text}</Pressable>
        {!own?.props.tooltip && <View style={styles.beak} />}
      </View>
    );
  }
  offset() {
    const b = this.state.box; if (!b) return null; const p = this.props, a = p.anchor ?? {x: 0.5, y: this.pin ? 1 : 0.5}, c = p.centerOffset ?? {x: 0, y: 0};
    return {x: -b.width * a.x + c.x, y: -b.height * a.y + c.y};
  }
  render() {
    const c = this.context, p = this.props; if (!c || !p.coordinate) return null;
    const q = toWorld(this.where()), W = wide(c.z), kids = React.Children.toArray(p.children).filter((k) => k.type !== Callout), img = p.image ?? p.icon; this.pin = !kids.length && !img;
    const off = this.offset(), up = c.map.picked === this;
    return (
      <View testID={p.testID} accessibilityLabel={p.accessibilityLabel ?? p.title} pointerEvents="box-none" style={[styles.free, {left: (q.x - c.o.x) * W + c.w / 2 + (off?.x ?? 0), top: (q.y - c.o.y) * W + c.h / 2 + (off?.y ?? 0), zIndex: up ? 9999 : p.zIndex ?? 0, opacity: off ? p.opacity ?? 1 : 0}]}>
        <View style={[p.style, styles.still, p.rotation ? {transform: [{rotate: `${p.rotation}deg`}]} : null]} onLayout={(e) => { const {width, height} = e.nativeEvent.layout, b = this.state.box; if (b?.width !== width || b.height !== height) this.setState({box: {width, height}}); }}
          onStartShouldSetResponder={() => true} onResponderTerminationRequest={() => c.map.dragging !== this} onResponderGrant={this.grant} onResponderMove={this.drag} onResponderRelease={this.release} onResponderTerminate={this.lost}>
          {kids.length ? kids : img ? <Image source={fix(img)} /> : <Pin color={p.pinColor ?? '#ff3b30'} />}
        </View>
        {this.state.box && this.note()}
      </View>
    );
  }
}
Marker.Animated = Animated.createAnimatedComponent(Marker);
MapView.Animated = Animated.createAnimatedComponent(MapView);

const styles = StyleSheet.create({
  map: {overflow: 'hidden', backgroundColor: '#eeeae2'},
  credit: {position: 'absolute', right: 0, bottom: 0, paddingHorizontal: 5, paddingVertical: 1, fontSize: 9, color: '#333', backgroundColor: 'rgba(255,255,255,0.75)'},
  free: {position: 'absolute'}, still: {position: 'relative'},
  pin: {width: 30, height: 38, alignItems: 'center'},
  head: {width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center'}, eye: {width: 10, height: 10, borderRadius: 5, backgroundColor: '#fff'},
  tip: {width: 0, height: 0, marginTop: -3, borderLeftWidth: 7, borderRightWidth: 7, borderTopWidth: 11, borderLeftColor: 'transparent', borderRightColor: 'transparent'},
  bubble: {alignSelf: 'center', maxWidth: 260, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 11, backgroundColor: '#fff', shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 6, shadowOffset: {width: 0, height: 2}},
  beak: {alignSelf: 'center', width: 0, height: 0, borderLeftWidth: 8, borderRightWidth: 8, borderTopWidth: 9, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderTopColor: '#fff'},
  title: {fontSize: 15, fontWeight: '600', color: '#111', textAlign: 'center'}, about: {fontSize: 12, color: '#555', textAlign: 'center', marginTop: 1},
  dot: {position: 'absolute', width: 22, height: 22, borderRadius: 11, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 3, shadowOffset: {width: 0, height: 1}}, core: {width: 15, height: 15, borderRadius: 8, backgroundColor: '#007aff'},
});

const MAP_TYPES = {STANDARD: 'standard', SATELLITE: 'satellite', HYBRID: 'hybrid', TERRAIN: 'terrain', NONE: 'none', MUTEDSTANDARD: 'mutedStandard', SATELLITE_FLYOVER: 'satelliteFlyover', HYBRID_FLYOVER: 'hybridFlyover'};
export {MapView, Marker, Callout, CalloutSubview, Polyline, Polygon, Circle, Heatmap, Overlay, UrlTile, LocalTile, WMSTile, MAP_TYPES};
