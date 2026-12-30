// A parte iOS do sentry_flutter, escrita para o NoMac. A oficial depende de uma biblioteca que só existe pronta, feita para o sistema da Apple.
// Os erros e as medidas do Dart saem daqui para o servidor do Sentry de verdade. Falhas do lado nativo e a gravação da tela não são registradas.
import Flutter
import UIKit

@MainActor public class SentryFlutterPlugin: NSObject, FlutterPlugin {
    private var envio: URLRequest?
    private var limite = 100
    private var migalhas: [[String: Any]] = []
    private var tags: [String: String] = [:], extra: [String: Any] = [:], contextos: [String: Any] = [:]
    private var usuario: [String: Any]?
    private var ambiente: String?, dist: String?
    private let inicio = Date()

    public static func register(with registrar: FlutterPluginRegistrar) {
        let canal = FlutterMethodChannel(name: "sentry_flutter", binaryMessenger: registrar.messenger())
        registrar.addMethodCallDelegate(SentryFlutterPlugin(), channel: canal)
    }

    public func handle(_ call: FlutterMethodCall, result: @escaping FlutterResult) {
        let a = call.arguments as? [String: Any] ?? [:]
        let chave = a["key"] as? String ?? ""
        switch call.method {
        case "initNativeSdk":
            envio = (a["dsn"] as? String).flatMap(Self.destino)
            limite = a["maxBreadcrumbs"] as? Int ?? 100
            ambiente = a["environment"] as? String
            dist = a["dist"] as? String
            if envio == nil { print("Sentry: the DSN is empty or not valid, nothing will be sent.") }
        case "closeNativeSdk": envio = nil
        case "captureEnvelope":
            guard let dados = (call.arguments as? FlutterStandardTypedData)?.data else {
                return result(FlutterError(code: "2", message: "Envelope is null or empty", details: nil))
            }
            envia(dados)
        case "loadContexts": return result(tudo())
        case "loadImageList": return result([Any]())
        case "displayRefreshRate": return result(UIScreen.main.maximumFramesPerSecond)
        case "setUser": usuario = a["user"] as? [String: Any]
        case "addBreadcrumb":
            if let m = a["breadcrumb"] as? [String: Any] { migalhas = Array((migalhas + [m]).suffix(limite)) }
        case "clearBreadcrumbs": migalhas = []
        case "setContexts":
            if let v = a["value"], !(v is NSNull) { contextos[chave] = v as? [String: Any] ?? ["value": v] }
        case "removeContexts": contextos[chave] = nil
        case "setExtra": extra[chave] = a["value"]
        case "removeExtra": extra[chave] = nil
        case "setTag": tags[chave] = a["value"] as? String
        case "removeTag": tags[chave] = nil
        case "nativeCrash": fatalError("Sentry nativeCrash")
        case "fetchNativeAppStart", "captureReplay", "startReplay", "startReplayBuffering", "pauseReplay", "resumeReplay", "pauseReplayTouchTracking",
             "resumeReplayTouchTracking", "stopReplay", "flushReplay", "setTrace", "registerTraceId", "pauseAppHangTracking", "resumeAppHangTracking",
             "updateSessionForDroppedEventNonTerminating": return result(nil)
        default: return result(FlutterMethodNotImplemented)
        }
        result("")
    }

    /// https://CHAVE@servidor/caminho/PROJETO vira https://servidor/caminho/api/PROJETO/envelope/
    static func destino(_ dsn: String) -> URLRequest? {
        guard let u = URLComponents(string: dsn), let esquema = u.scheme, let servidor = u.host, let chave = u.user else { return nil }
        var partes = u.path.split(separator: "/").map(String.init)
        guard let projeto = partes.popLast() else { return nil }
        let pasta = partes.isEmpty ? "" : "/" + partes.joined(separator: "/")
        guard let url = URL(string: "\(esquema)://\(servidor)\(u.port.map { ":\($0)" } ?? "")\(pasta)/api/\(projeto)/envelope/") else { return nil }
        var r = URLRequest(url: url)
        r.httpMethod = "POST"
        r.setValue("application/x-sentry-envelope", forHTTPHeaderField: "Content-Type")
        r.setValue("Sentry sentry_version=7, sentry_client=sentry.cocoa.flutter/9.38.0, sentry_key=\(chave)", forHTTPHeaderField: "X-Sentry-Auth")
        return r
    }

    private func envia(_ dados: Data) {
        guard var r = envio else { return }
        r.httpBody = dados
        URLSession.shared.dataTask(with: r) { _, resposta, erro in
            let codigo = (resposta as? HTTPURLResponse)?.statusCode ?? 0
            if let erro { print("Sentry: not sent. \(erro.localizedDescription)") } else if codigo >= 300 { print("Sentry: the server answered \(codigo).") }
        }.resume()
    }

    private func tudo() -> [String: Any] {
        let d = UIDevice.current, tela = UIScreen.main, b = Bundle.main.infoDictionary ?? [:]
        let data = ISO8601DateFormatter().string(from: inicio)
        var c: [String: Any] = [
            "device": ["family": d.model, "model": ProcessInfo.processInfo.environment["SIMULATOR_MODEL_IDENTIFIER"] ?? d.model, "simulator": true, "arch": "x86_64",
                       "memory_size": Int(ProcessInfo.processInfo.physicalMemory), "processor_count": ProcessInfo.processInfo.processorCount, "locale": Locale.current.identifier,
                       "screen_width_pixels": Int(tela.bounds.width * tela.scale), "screen_height_pixels": Int(tela.bounds.height * tela.scale)] as [String: Any],
            "os": ["name": d.systemName, "version": d.systemVersion],
            "app": ["app_identifier": Bundle.main.bundleIdentifier ?? "", "app_name": b["CFBundleName"] as? String ?? "", "app_version": b["CFBundleShortVersionString"] as? String ?? "",
                    "app_build": b["CFBundleVersion"] as? String ?? "", "app_start_time": data, "build_type": "simulator"],
        ]
        c.merge(contextos) { $1 }
        var r: [String: Any] = ["contexts": c, "user": usuario ?? ["id": instalacao()], "package": ["version": "9.38.0", "sdk_name": "spm:sentry-cocoa"]]
        if !tags.isEmpty { r["tags"] = tags }
        if !extra.isEmpty { r["extra"] = extra }
        if !migalhas.isEmpty { r["breadcrumbs"] = migalhas }
        if let ambiente { r["environment"] = ambiente }
        if let dist { r["dist"] = dist }
        return r
    }

    private func instalacao() -> String {
        let onde = "io.sentry.nomac.installation"
        if let id = UserDefaults.standard.string(forKey: onde) { return id }
        let id = UUID().uuidString
        UserDefaults.standard.set(id, forKey: onde)
        return id
    }
}
