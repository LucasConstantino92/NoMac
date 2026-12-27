import Foundation
import SwiftUI
// Vai junto com o app compilado para depurar. O depurador chama nomac_ver com o app parado para ler um valor:
// p = onde ele está, type = tipo no formato do Swift, path = caminho dentro dele ("itens[0].nome").
private protocol Caixa { var dentro: Any { get } }
extension State: Caixa { fileprivate var dentro: Any { wrappedValue } }
extension Binding: Caixa { fileprivate var dentro: Any { wrappedValue } }
extension StateObject: Caixa { fileprivate var dentro: Any { wrappedValue } }
extension ObservedObject: Caixa { fileprivate var dentro: Any { wrappedValue } }

private func achar(_ v: Any, _ depth: Int) -> Any? {          // @Published guarda o valor alguns níveis abaixo
    for c in Mirror(reflecting: v).children {
        if ["value", "currentValue", "_currentValue", "_value"].contains(c.label ?? "") { return c.value }
        if depth > 0, let r = achar(c.value, depth - 1) { return r }
    }
    return nil
}
private func abrir(_ v: Any) -> Any? {
    if let c = v as? any Caixa { return c.dentro }
    if String(describing: type(of: v)).hasPrefix("Published<") { return achar(v, 4) }
    return nil
}
private func filhos(_ v: Any) -> [(String, Any)] {
    var out: [(String, Any)] = [], m: Mirror? = Mirror(reflecting: v), i = 0
    let lista = [.collection, .set].contains(m!.displayStyle), dic = m!.displayStyle == .dictionary
    var pais: [[(String, Any)]] = []
    while let agora = m {
        var aqui: [(String, Any)] = []
        for c in agora.children.prefix(200) {
            if dic, case let (k, x)? = c.value as? (AnyHashable, Any) { aqui.append(("[\(texto(k.base))]", x)); continue }
            if dic { let par = Array(Mirror(reflecting: c.value).children); if par.count == 2 { aqui.append(("[\(texto(par[0].value))]", par[1].value)); continue } }
            var nome = lista ? "[\(i)]" : c.label ?? "\(i)"; i += 1
            if nome.hasPrefix("_$observationRegistrar") { continue }
            if nome.hasPrefix("_"), let x = abrir(c.value) { nome.removeFirst(); aqui.append((nome, x)) } else { aqui.append((nome, c.value)) }
        }
        pais.insert(aqui, at: 0); m = agora.superclassMirror
    }
    for p in pais { out += p }
    return out
}
private func texto(_ v: Any) -> String {
    let m = Mirror(reflecting: v), t = String(describing: type(of: v))
    let s: String
    switch m.displayStyle {
    case .optional: s = m.children.first.map { texto($0.value) } ?? "nil"
    case .collection, .set: s = "\(m.children.count) \(m.children.count == 1 ? "item" : "itens")"
    case .dictionary: s = "\(m.children.count) \(m.children.count == 1 ? "chave" : "chaves")"
    case .struct where !(v is any CustomStringConvertible), .class where !(v is any CustomStringConvertible) && !(v is NSObject):
        s = "\(t)(" + filhos(v).prefix(4).map { "\($0.0): \(curto($0.1))" }.joined(separator: ", ") + ")"
    default: s = v is String || v is Character || v is Substring ? String(reflecting: v) : String(describing: v)
    }
    return s.count > 400 ? String(s.prefix(400)) + "…" : s
}
private func curto(_ v: Any) -> String { let s = Mirror(reflecting: v).displayStyle == .struct && !(v is any CustomStringConvertible) || Mirror(reflecting: v).displayStyle == .class ? String(describing: type(of: v)) : texto(v); return s.count > 60 ? String(s.prefix(60)) + "…" : s }
private func no(_ nome: String, _ v: Any) -> [String: Any] { ["n": nome, "t": String(describing: type(of: v)), "v": texto(v), "m": !(v is String) && !(v is any Numeric) && !(v is Bool) && !filhos(v).isEmpty] }

@_cdecl("nomac_ver") public func nomacVer(_ p: UnsafeRawPointer, _ type: UnsafePointer<CChar>, _ path: UnsafePointer<CChar>) -> UnsafePointer<CChar>? {
    func ler<T>(_: T.Type) -> Any { p.assumingMemoryBound(to: T.self).pointee }
    var out: [String: Any] = ["erro": "tipo"]
    if let t = _typeByName(String(cString: type)) {
        var v: Any? = _openExistential(t, do: ler)
        if let x = v, let y = abrir(x) { v = y }
        // "a.b[0]" -> a, b, [0]
        var passos: [String] = [], atual = "", dentro = false
        for c in String(cString: path) {
            if c == "[" && !dentro { if !atual.isEmpty { passos.append(atual) }; atual = "["; dentro = true }
            else if c == "]" && dentro { passos.append(atual + "]"); atual = ""; dentro = false }
            else if c == "." && !dentro { if !atual.isEmpty { passos.append(atual) }; atual = "" } else { atual.append(c) }
        }
        if !atual.isEmpty { passos.append(atual) }
        for passo in passos {
            guard let x = v else { break }
            var alvo = x
            if Mirror(reflecting: x).displayStyle == .optional, passo != "some" { alvo = Mirror(reflecting: x).children.first?.value ?? x }
            v = filhos(alvo).first { $0.0 == passo }?.1
        }
        if let x = v {
            out = no("", x); var alvo = x
            if Mirror(reflecting: x).displayStyle == .optional, let y = Mirror(reflecting: x).children.first?.value { alvo = y }
            out["c"] = filhos(alvo).prefix(200).map { no($0.0, $0.1) }
        } else { out = ["erro": "campo"] }
    }
    guard let d = try? JSONSerialization.data(withJSONObject: out), let s = String(data: d, encoding: .utf8) else { return nil }
    return UnsafePointer(strdup(s))
}
