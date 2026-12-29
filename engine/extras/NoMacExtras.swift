// Funções do iPhone que o motor ainda não tem, para bibliotecas (e apps) que as usam. Ver extras.py.
@_exported import CNoMacExtras
@_exported import Foundation
import MobileCoreServices
import CoreGraphics
import ObjectiveC
import UniformTypeIdentifiers
import Security
import SystemConfiguration

public var CLOCK_REALTIME: clockid_t { _CLOCK_REALTIME }
public var CLOCK_MONOTONIC: clockid_t { _CLOCK_MONOTONIC }
public var CLOCK_MONOTONIC_RAW: clockid_t { _CLOCK_MONOTONIC_RAW }
public var CLOCK_UPTIME_RAW: clockid_t { _CLOCK_UPTIME_RAW }
public var noErr: OSStatus { 0 }

// MARK: Filas

extension DispatchQueue {
    /// A mesma fila, como o objeto que o Objective-C guarda.
    public var _nomacObjeto: NSObject { Unmanaged<NSObject>.fromOpaque(UnsafeRawPointer(_nomacFila!)).takeUnretainedValue() }
    /// A fila em C por trás desta.
    public var _nomacFila: OpaquePointer? {
        var m: Mirror? = Mirror(reflecting: self)
        while let x = m { for c in x.children { if let p = c.value as? UnsafeMutableRawPointer { return OpaquePointer(p) } }; m = x.superclassMirror }
        return nil
    }
}
nonisolated(unsafe) private let chaveFila = UnsafeRawPointer(malloc(1)!)
extension OperationQueue {
    @nonobjc public var underlyingQueue: DispatchQueue? {
        get { objc_getAssociatedObject(self, chaveFila) as? DispatchQueue ?? (self === OperationQueue.main ? .main : nil) }
        set { objc_setAssociatedObject(self, chaveFila, newValue, .OBJC_ASSOCIATION_RETAIN); nomac_fila(self, newValue?._nomacFila.map { UnsafeRawPointer($0) }) }
    }
}
@discardableResult public func SCNetworkReachabilitySetDispatchQueue(_ target: SCNetworkReachability, _ queue: DispatchQueue?) -> Bool {
    let p: OpaquePointer? = queue?._nomacFila
    return SystemConfiguration.SCNetworkReachabilitySetDispatchQueue(target, p)
}
public func SecTrustEvaluateWithError(_ trust: SecTrust, _ error: UnsafeMutablePointer<CFError?>?) -> Bool {
    var e: Unmanaged<CFError>?
    let ok = Security.SecTrustEvaluateWithError(trust, &e)
    error?.pointee = e?.takeRetainedValue()
    return ok
}

// MARK: Texto, dados e endereços

extension String.Encoding {
    public static let utf32BigEndian = String.Encoding(rawValue: 0x98000100)
    public static let utf32LittleEndian = String.Encoding(rawValue: 0x9c000100)
}
extension StringProtocol {
    public func appending<T: StringProtocol>(_ other: T) -> String { String(self) + String(other) }
}
extension Data {
    public mutating func append<T>(_ buffer: UnsafeBufferPointer<T>) { append(contentsOf: UnsafeRawBufferPointer(buffer)) }
}
extension URL {
    public init(fileURLWithPath path: String, relativeTo base: URL?) {
        if let base, !path.hasPrefix("/") { self = base.appendingPathComponent(path) } else { self.init(fileURLWithPath: path) }
    }
    public init(fileURLWithPath path: String, isDirectory: Bool, relativeTo base: URL?) {
        if let base, !path.hasPrefix("/") { self = base.appendingPathComponent(path, isDirectory: isDirectory) } else { self.init(fileURLWithPath: path, isDirectory: isDirectory) }
    }
    public func checkPromisedItemIsReachable() throws -> Bool { try checkResourceIsReachable() }
}
extension URLError {
    public enum NetworkUnavailableReason: Int, Sendable { case cellular = 0, expensive = 1, constrained = 2 }
    public var networkUnavailableReason: NetworkUnavailableReason? { nil }
}
extension Bundle {
    public func path(forResource name: String?, ofType ext: String?, inDirectory subpath: String?) -> String? {
        guard let subpath, !subpath.isEmpty else { return path(forResource: name, ofType: ext) }
        return path(forResource: name, ofType: ext, inDirectory: subpath, forLocalization: nil)
            ?? { let p = [bundlePath, subpath, [name, ext].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: ".")].joined(separator: "/"); return FileManager.default.fileExists(atPath: p) ? p : nil }()
    }
}

// MARK: Geometria e cores

extension CGPoint {
    public func equalTo(_ other: CGPoint) -> Bool { self == other }
}
extension CGSize {
    public func equalTo(_ other: CGSize) -> Bool { self == other }
}
extension CGRect {
    public func equalTo(_ other: CGRect) -> Bool { self == other }
}
extension CGPoint: @retroactive Codable {
    public init(from d: any Decoder) throws { var c = try d.unkeyedContainer(); self.init(x: try c.decode(Double.self), y: try c.decode(Double.self)) }
    public func encode(to e: any Encoder) throws { var c = e.unkeyedContainer(); try c.encode(x); try c.encode(y) }
}
extension CGSize: @retroactive Codable {
    public init(from d: any Decoder) throws { var c = try d.unkeyedContainer(); self.init(width: try c.decode(Double.self), height: try c.decode(Double.self)) }
    public func encode(to e: any Encoder) throws { var c = e.unkeyedContainer(); try c.encode(width); try c.encode(height) }
}
extension CGVector: @retroactive Codable {
    public init(from d: any Decoder) throws { var c = try d.unkeyedContainer(); self.init(dx: try c.decode(Double.self), dy: try c.decode(Double.self)) }
    public func encode(to e: any Encoder) throws { var c = e.unkeyedContainer(); try c.encode(dx); try c.encode(dy) }
}
extension CGRect: @retroactive Codable {
    public init(from d: any Decoder) throws { var c = try d.unkeyedContainer(); self.init(origin: try c.decode(CGPoint.self), size: try c.decode(CGSize.self)) }
    public func encode(to e: any Encoder) throws { var c = e.unkeyedContainer(); try c.encode(origin); try c.encode(size) }
}
extension CGColor: @retroactive Hashable {
    public static func == (a: CGColor, b: CGColor) -> Bool { CFEqual(a, b) }
    public func hash(into h: inout Hasher) { h.combine(CFHash(self)) }
}
extension CGPath: @retroactive Hashable {
    public static func == (a: CGPath, b: CGPath) -> Bool { CFEqual(a, b) }
    public func hash(into h: inout Hasher) { h.combine(CFHash(self)) }
}
extension CGColorSpace: @retroactive Hashable {
    public static func == (a: CGColorSpace, b: CGColorSpace) -> Bool { CFEqual(a, b) }
    public func hash(into h: inout Hasher) { h.combine(CFHash(self)) }
}
extension CGImage: @retroactive Hashable {
    public static func == (a: CGImage, b: CGImage) -> Bool { a === b }
    public func hash(into h: inout Hasher) { h.combine(ObjectIdentifier(self)) }
}
// O simulador desenha sem HDR.
public func CGColorSpaceUsesITUR_2100TF(_ space: CGColorSpace) -> Bool { false }
extension CGImage {
    public var contentHeadroom: Float { 1 }
}
extension CGContext {
    @discardableResult public func setEDRTargetHeadroom(_ headroom: Float) -> Bool { false }
    public func setAllowsFontSubpixelPositioning(_ on: Bool) {}
    public func setAllowsFontSubpixelQuantization(_ on: Bool) {}
    public func setShouldSubpixelPositionFonts(_ on: Bool) {}
    public func setShouldSubpixelQuantizeFonts(_ on: Bool) {}
}

// MARK: Rede, pastas e tipos de arquivo

extension URLSession {
    public func data(from url: URL) async throws -> (Data, URLResponse) { try await data(from: url, delegate: nil) }
    public func data(for request: URLRequest) async throws -> (Data, URLResponse) { try await data(for: request, delegate: nil) }
}
extension FileManager.SearchPathDirectory {
    public static var itemReplacementDirectory: FileManager.SearchPathDirectory { .init(rawValue: 99)! }
}
extension FileManager {
    public func url(for directory: SearchPathDirectory, in domain: SearchPathDomainMask, appropriateFor url: URL?, create: Bool) throws -> URL {
        if directory == .itemReplacementDirectory {
            let t = URL(fileURLWithPath: NSTemporaryDirectory()).appendingPathComponent("(A Document Being Saved By NoMac \(UUID().uuidString))")
            try createDirectory(at: t, withIntermediateDirectories: true)
            return t
        }
        guard let u = urls(for: directory, in: domain).first else { throw CocoaError(.fileNoSuchFile) }
        if create { try createDirectory(at: u, withIntermediateDirectories: true) }
        return u
    }
}
/// Um arquivo em memória. O sistema do motor não aceita um FILE com funções próprias: o conteúdo é copiado para um
/// arquivo temporário. Vale para leitura; para escrita devolve nil, e quem chamou trata como falha.
public func funopen(_ cookie: UnsafeRawPointer?, _ read: (@convention(c) (UnsafeMutableRawPointer?, UnsafeMutablePointer<CChar>?, Int32) -> Int32)?, _ write: (@convention(c) (UnsafeMutableRawPointer?, UnsafePointer<CChar>?, Int32) -> Int32)?, _ seek: (@convention(c) (UnsafeMutableRawPointer?, fpos_t, Int32) -> fpos_t)?, _ close: (@convention(c) (UnsafeMutableRawPointer?) -> Int32)?) -> UnsafeMutablePointer<FILE>? {
    guard let read, write == nil, let f = tmpfile() else { return nil }
    let c = UnsafeMutableRawPointer(mutating: cookie)
    var b = [CChar](repeating: 0, count: 65536)
    while true { let n = read(c, &b, Int32(b.count)); if n <= 0 { break }; fwrite(b, 1, Int(n), f) }
    rewind(f)
    _ = close?(c)
    return f
}
public func lchmod(_ path: UnsafePointer<CChar>?, _ mode: mode_t) -> Int32 { 0 }
public func lutimes(_ path: UnsafePointer<CChar>?, _ times: UnsafePointer<timeval>?) -> Int32 { 0 }

/// Para o código que as bibliotecas rodam na tela principal sem dizer isso ao compilador (no iPhone é só um aviso).
public func nomacPrincipal<T>(_ f: @MainActor () -> T) -> T { withoutActuallyEscaping(f) { unsafeBitCast($0, to: (() -> T).self)() } }

public let kUTTagClassFilenameExtension = "public.filename-extension" as CFString
public let kUTTagClassMIMEType = "public.mime-type" as CFString
public let kUTTypeItem = "public.item" as CFString, kUTTypeContent = "public.content" as CFString, kUTTypeData = "public.data" as CFString
public let kUTTypeText = "public.text" as CFString, kUTTypePlainText = "public.plain-text" as CFString, kUTTypeUTF8PlainText = "public.utf8-plain-text" as CFString
public let kUTTypeRTF = "public.rtf" as CFString, kUTTypeHTML = "public.html" as CFString, kUTTypeXML = "public.xml" as CFString, kUTTypeJSON = "public.json" as CFString
public let kUTTypeURL = "public.url" as CFString, kUTTypeFileURL = "public.file-url" as CFString, kUTTypeFolder = "public.folder" as CFString
public let kUTTypeImage = "public.image" as CFString, kUTTypePNG = "public.png" as CFString, kUTTypeJPEG = "public.jpeg" as CFString, kUTTypeGIF = "com.compuserve.gif" as CFString
public let kUTTypeLivePhoto = "com.apple.live-photo" as CFString, kUTTypePDF = "com.adobe.pdf" as CFString, kUTTypeZipArchive = "public.zip-archive" as CFString
public let kUTTypeMovie = "public.movie" as CFString, kUTTypeVideo = "public.video" as CFString, kUTTypeAudio = "public.audio" as CFString
public let kUTTypeQuickTimeMovie = "com.apple.quicktime-movie" as CFString, kUTTypeMPEG4 = "public.mpeg-4" as CFString, kUTTypeMP3 = "public.mp3" as CFString
private func classe(_ c: CFString) -> UTTagClass { (c as String).contains("mime") ? .mimeType : .filenameExtension }
public func UTTypeCreatePreferredIdentifierForTag(_ tagClass: CFString, _ tag: CFString, _ conformingTo: CFString?) -> Unmanaged<CFString>? {
    let t = tag as String, base = conformingTo.flatMap { UTType($0 as String) } ?? .data
    return (classe(tagClass) == .mimeType ? UTType(mimeType: t, conformingTo: base) : UTType(filenameExtension: t, conformingTo: base)).map { Unmanaged.passRetained($0.identifier as CFString) }
}
public func UTTypeCopyPreferredTagWithClass(_ type: CFString, _ tagClass: CFString) -> Unmanaged<CFString>? {
    guard let t = UTType(type as String) else { return nil }
    return (classe(tagClass) == .mimeType ? t.preferredMIMEType : t.preferredFilenameExtension).map { Unmanaged.passRetained($0 as CFString) }
}
public func UTTypeConformsTo(_ type: CFString, _ other: CFString) -> Bool {
    guard let a = UTType(type as String), let b = UTType(other as String) else { return false }
    return a.conforms(to: b)
}
public func UTTypeEqual(_ a: CFString, _ b: CFString) -> Bool { (a as String).lowercased() == (b as String).lowercased() }
public func SCError() -> Int32 { 0 }
public let kSecUseNoAuthenticationUI = "u_NoAuthUI" as CFString

// MARK: Coleções e textos da Apple

extension String {
    public init(_ text: CFString) { self = text as String }
}
extension NSArray: @retroactive Sequence {
    public func makeIterator() -> NSFastEnumerationIterator { NSFastEnumerationIterator(self) }
}

// MARK: Tipos de senha do Keychain

public let kSecAttrProtocolFTPAccount = "ftpa" as CFString
public let kSecAttrProtocolIRC = "irc " as CFString
public let kSecAttrProtocolNNTP = "nntp" as CFString
public let kSecAttrProtocolPOP3 = "pop3" as CFString
public let kSecAttrProtocolSOCKS = "sox " as CFString
public let kSecAttrProtocolLDAP = "ldap" as CFString
public let kSecAttrProtocolAppleTalk = "atlk" as CFString
public let kSecAttrProtocolAFP = "afp " as CFString
public let kSecAttrProtocolTelnet = "teln" as CFString
public let kSecAttrProtocolFTPS = "ftps" as CFString
public let kSecAttrProtocolHTTPProxy = "htpx" as CFString
public let kSecAttrProtocolHTTPSProxy = "htsx" as CFString
public let kSecAttrProtocolFTPProxy = "ftpx" as CFString
public let kSecAttrProtocolSMB = "smb " as CFString
public let kSecAttrProtocolRTSP = "rtsp" as CFString
public let kSecAttrProtocolRTSPProxy = "rtsx" as CFString
public let kSecAttrProtocolDAAP = "daap" as CFString
public let kSecAttrProtocolEPPC = "eppc" as CFString
public let kSecAttrProtocolIPP = "ipp " as CFString
public let kSecAttrProtocolNNTPS = "ntps" as CFString
public let kSecAttrProtocolLDAPS = "ldps" as CFString
public let kSecAttrProtocolTelnetS = "tels" as CFString
public let kSecAttrProtocolIMAPS = "imps" as CFString
public let kSecAttrProtocolIRCS = "ircs" as CFString
public let kSecAttrProtocolPOP3S = "pops" as CFString
public let kSecAttrAuthenticationTypeNTLM = "ntlm" as CFString
public let kSecAttrAuthenticationTypeMSN = "msna" as CFString
public let kSecAttrAuthenticationTypeDPA = "dpaa" as CFString
public let kSecAttrAuthenticationTypeRPA = "rpaa" as CFString

public let NSFoundationVersionNumber_iOS_7_0 = 1047.20, NSFoundationVersionNumber_iOS_7_1 = 1047.25
public let NSFoundationVersionNumber_iOS_8_0 = 1140.11, NSFoundationVersionNumber_iOS_8_1 = 1141.1, NSFoundationVersionNumber_iOS_8_2 = 1142.14, NSFoundationVersionNumber_iOS_8_3 = 1144.17

extension URLSessionTaskDelegate {
    public func urlSession(_ session: URLSession, task: URLSessionTask, willBeginDelayedRequest request: URLRequest, completionHandler: @escaping @Sendable (URLSession.DelayedRequestDisposition, URLRequest?) -> Void) { completionHandler(.continueLoading, nil) }
}

// Nomes que na Apple são tipos próprios (NSExceptionName e outros) e aqui são textos simples.
extension NSString {
    @nonobjc public var rawValue: String { self as String }
}

extension String {
    public init?(cString: UnsafePointer<CChar>, encoding: String.Encoding) {
        guard let texto = NSString(bytes: cString, length: strlen(cString), encoding: encoding.rawValue) else { return nil }
        self = texto as String
    }
}
extension URL {
    public mutating func appendPathComponent(_ parte: String, isDirectory: Bool) { self = appendingPathComponent(parte, isDirectory: isDirectory) }
}
extension Notification {
    public var nomacUserInfo: [AnyHashable: Any]? {
        get { userInfo }
        set { perform(NSSelectorFromString("nomacMudaUserInfo:"), with: newValue.map { NSDictionary(dictionary: $0) }) }
    }
}
extension CGFloat { @_disfavoredOverload public init(_ n: NSNumber) { self = CGFloat(n.doubleValue) } }
extension Float { @_disfavoredOverload public init(_ n: NSNumber) { self = n.floatValue } }

// MARK: Observar campos

extension NSObjectProtocol where Self: NSObject {
    /// Como observe(_:), para quem não usa o valor da mudança. Se o motor não sabe avisar daquele campo, olha de tempos em tempos.
    public func nomacObserve<V>(_ campo: KeyPath<Self, V>, options: NSKeyValueObservingOptions = [], changeHandler: @escaping (Self, Any?) -> Void) -> NSKeyValueObservation {
        if campo._kvcKeyPathString != nil { return observe(campo, options: options) { quem, _ in changeHandler(quem, nil) } }
        let vale = (self as NSObject).observe(\.hash) { _, _ in }
        if options.contains(.initial) { changeHandler(self, nil) }
        var antes = String(describing: self[keyPath: campo])
        let relogio = Timer(timeInterval: 0.1, repeats: true) { [weak self, weak vale] r in
            guard let self, vale != nil else { r.invalidate(); return }
            let agora = String(describing: self[keyPath: campo])
            if agora != antes { antes = agora; changeHandler(self, nil) }
        }
        RunLoop.main.add(relogio, forMode: .common)
        return vale
    }
}

// MARK: Foundation que o Firebase usa

extension DateFormatter: @retroactive DateFormatterLike, @retroactive @unchecked Sendable {}
extension JSONEncoder: @retroactive @unchecked Sendable {}
extension JSONDecoder: @retroactive @unchecked Sendable {}
extension NSDictionary: @retroactive Sequence {
    public func makeIterator() -> AnyIterator<(key: Any, value: Any)> {
        let chaves = allKeys; var i = 0
        return AnyIterator { while i < chaves.count { let k = chaves[i]; i += 1; if let v = self.object(forKey: k) { return (key: k, value: v) } }; return nil }
    }
}
extension NSMutableDictionary {
    @_disfavoredOverload @nonobjc public subscript(chave: String) -> Any? {
        get { object(forKey: chave as NSString) }
        set { if let newValue { setObject(newValue, forKey: chave as NSString) } else { removeObject(forKey: chave as NSString) } }
    }
}
extension UserDefaults {
    private func dominio(_ nome: String) -> UserDefaults? { nome == Bundle.main.bundleIdentifier ? .standard : UserDefaults(suiteName: nome) }
    @nonobjc public func persistentDomain(forName nome: String) -> [String: Any]? { dominio(nome)?.dictionaryRepresentation() }
    @nonobjc public func setPersistentDomain(_ valores: [String: Any], forName nome: String) {
        guard let d = dominio(nome) else { return }
        for k in d.dictionaryRepresentation().keys where valores[k] == nil { d.removeObject(forKey: k) }
        for (k, v) in valores { d.set(v, forKey: k) }
    }
    @nonobjc public func removePersistentDomain(forName nome: String) { setPersistentDomain([:], forName: nome) }
    @nonobjc public func data(forKey nome: String) -> Data? { object(forKey: nome) as? Data }
}
