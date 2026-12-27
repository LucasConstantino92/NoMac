// O Flutter desenha a tela inteira por conta própria, então o iPhone não vê os elementos: quem responde é o app, pelo serviço de desenvolvimento.
// Devolve as mesmas linhas do motor (core/layout.js). O texto abaixo é Dart e roda dentro do app; só lê a tela.
const DART = String.raw`(() {
  final out = <String>[];
  String clean(String s) => String.fromCharCodes(s.runes.where((c) => c > 31 && !(c >= 0xE000 && c <= 0xF8FF) && c < 0xF0000 && c != 0xFFFC)).trim();
  String words(RenderObject o) {
    final r = <String>[];
    void go(RenderObject x) { if (r.length > 3) return; if (x is RenderParagraph) { final t = clean(x.text.toPlainText()); if (t.isNotEmpty) r.add(t); } x.visitChildrenForSemantics(go); }
    go(o); return r.join(' ');
  }
  void row(int d, String type, double x, double y, double w, double h, String name) => out.add([d, type, x, y, w, h, '', name].join('\t'));
  void walk(RenderObject o, int d, Rect last) {
    var next = d; var rect = last;
    if (o is RenderBox && o.hasSize) {
      final a = o.localToGlobal(Offset.zero), b = o.localToGlobal(o.size.bottomRight(Offset.zero)); rect = Rect.fromPoints(a, b);
      var type = 'other', name = '';
      if (o is RenderParagraph) { name = clean(o.text.toPlainText()); if (name.isNotEmpty) type = 'staticText'; }
      else if (o is RenderEditable) { type = 'textField'; name = clean(o.text?.toPlainText() ?? ''); }
      else if (o is RenderSemanticsGestureHandler && o.onTap != null) { type = 'button'; name = words(o); if (name.isEmpty) name = 'icon'; }
      else if (o is RenderAbstractViewport) { type = 'scrollView'; }
      else if (o is RenderFlex && o.toStringShort().contains('OVERFLOWING')) { type = 'overflow'; name = words(o); if (name.isEmpty) name = o.direction == Axis.horizontal ? 'Row' : 'Column'; }
      if (type != 'other' || rect != last) { row(d, type, rect.left, rect.top, rect.width, rect.height, name); next = d + 1; }
    }
    o.visitChildrenForSemantics((c) => walk(c, next, rect));
  }
  final view = WidgetsBinding.instance.renderViews.first; final size = view.size;
  row(0, 'application', 0, 0, size.width, size.height, '');
  view.visitChildren((c) => walk(c, 1, Rect.zero));
  return out.join('\n');
})()`;

export async function readDart(url, { Socket = WebSocket, ms = 6000 } = {}) {
  const ws = new Socket(`${url.replace(/^http/, 'ws').replace(/\/?$/, '/')}ws`), wanting = new Map(); let id = 0, stop;
  const late = new Promise((_, no) => { stop = setTimeout(() => no(new Error('O app não respondeu.')), ms); ws.onerror = ws.onclose = () => no(new Error('O app não respondeu.')); });
  const ask = (method, params = {}) => new Promise((ok, no) => { const n = String(id += 1); wanting.set(n, (m) => (m.error ? no(new Error(m.error.data?.details ?? m.error.message)) : ok(m.result))); ws.send(JSON.stringify({ jsonrpc: '2.0', id: n, method, params })); });
  ws.onmessage = ({ data }) => { const m = JSON.parse(data), f = wanting.get(String(m.id)); wanting.delete(String(m.id)); f?.(m); };
  const work = async () => {
    await new Promise((r) => { ws.onopen = r; });
    const { isolates } = await ask('getVM'), isolateId = (isolates.find((i) => i.name === 'main') ?? isolates[0]).id, { libraries } = await ask('getIsolate', { isolateId });
    const lib = libraries.find((l) => l.uri === 'package:flutter/src/widgets/binding.dart'), r = await ask('evaluate', { isolateId, targetId: lib.id, expression: DART });
    if (r.kind !== 'String') throw new Error(r.message ?? 'O app não respondeu.');
    return r.valueAsStringIsTruncated ? (await ask('getObject', { isolateId, objectId: r.id, count: r.length })).valueAsString : r.valueAsString;
  };
  try { return await Promise.race([work(), late]); } finally { clearTimeout(stop); ws.close(); }
}
