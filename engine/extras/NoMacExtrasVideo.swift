// Vídeo: o que falta ao motor. Vídeo protegido (FairPlay) não toca no simulador, nem no da Apple: aqui ele só responde com erro.
import Foundation
import AVFoundation
import CoreMedia
import CoreVideo
import ObjectiveC
import UIKit

// MARK: Leitura assíncrona

/// Igual a AVAsyncProperty, para as propriedades que o motor não oferece por ela.
public struct NoMacPropriedade<Raiz, Valor>: @unchecked Sendable {
    let le: (Raiz) async throws -> Valor
    public init(_ le: @escaping (Raiz) async throws -> Valor) { self.le = le }
}
extension AVAsynchronousKeyValueLoading {
    @_disfavoredOverload public func load<T>(_ p: NoMacPropriedade<Self, T>) async throws -> T { try await p.le(self) }
    @_disfavoredOverload public func load<A, B>(_ a: NoMacPropriedade<Self, A>, _ b: NoMacPropriedade<Self, B>) async throws -> (A, B) {
        try await (a.le(self), b.le(self))
    }
    @_disfavoredOverload public func load<A, B, C>(_ a: NoMacPropriedade<Self, A>, _ b: NoMacPropriedade<Self, B>, _ c: NoMacPropriedade<Self, C>) async throws -> (A, B, C) {
        try await (a.le(self), b.le(self), c.le(self))
    }
    @_disfavoredOverload public func load<A, B, C, D>(_ a: NoMacPropriedade<Self, A>, _ b: NoMacPropriedade<Self, B>, _ c: NoMacPropriedade<Self, C>, _ d: NoMacPropriedade<Self, D>) async throws -> (A, B, C, D) {
        try await (a.le(self), b.le(self), c.le(self), d.le(self))
    }
    @_disfavoredOverload public func load<A, B, C, D, E>(_ a: NoMacPropriedade<Self, A>, _ b: NoMacPropriedade<Self, B>, _ c: NoMacPropriedade<Self, C>, _ d: NoMacPropriedade<Self, D>, _ e: NoMacPropriedade<Self, E>) async throws -> (A, B, C, D, E) {
        try await (a.le(self), b.le(self), c.le(self), d.le(self), e.le(self))
    }
    @_disfavoredOverload public func load<A, B, C, D, E, F>(_ a: NoMacPropriedade<Self, A>, _ b: NoMacPropriedade<Self, B>, _ c: NoMacPropriedade<Self, C>, _ d: NoMacPropriedade<Self, D>, _ e: NoMacPropriedade<Self, E>, _ f: NoMacPropriedade<Self, F>) async throws -> (A, B, C, D, E, F) {
        try await (a.le(self), b.le(self), c.le(self), d.le(self), e.le(self), f.le(self))
    }
    @_disfavoredOverload public func load<A, B, C, D, E, F, G>(_ a: NoMacPropriedade<Self, A>, _ b: NoMacPropriedade<Self, B>, _ c: NoMacPropriedade<Self, C>, _ d: NoMacPropriedade<Self, D>, _ e: NoMacPropriedade<Self, E>, _ f: NoMacPropriedade<Self, F>, _ g: NoMacPropriedade<Self, G>) async throws -> (A, B, C, D, E, F, G) {
        try await (a.le(self), b.le(self), c.le(self), d.le(self), e.le(self), f.le(self), g.le(self))
    }
    @_disfavoredOverload public func load<A, B, C, D, E, F, G, H>(_ a: NoMacPropriedade<Self, A>, _ b: NoMacPropriedade<Self, B>, _ c: NoMacPropriedade<Self, C>, _ d: NoMacPropriedade<Self, D>, _ e: NoMacPropriedade<Self, E>, _ f: NoMacPropriedade<Self, F>, _ g: NoMacPropriedade<Self, G>, _ h: NoMacPropriedade<Self, H>) async throws -> (A, B, C, D, E, F, G, H) {
        try await (a.le(self), b.le(self), c.le(self), d.le(self), e.le(self), f.le(self), g.le(self), h.le(self))
    }
}
extension NoMacPropriedade where Raiz: AVAsset, Valor == CMTime {
    public static var duration: Self { .init { $0.duration } }
}
extension NoMacPropriedade where Raiz: AVAsset, Valor == [AVAssetTrack] {
    public static var tracks: Self { .init { $0.tracks } }
}
extension NoMacPropriedade where Raiz: AVAsset, Valor == Bool {
    public static var isPlayable: Self { .init { $0.isPlayable } }
    public static var isReadable: Self { .init { $0.isReadable } }
    public static var isExportable: Self { .init { $0.isExportable } }
    public static var hasProtectedContent: Self { .init { $0.hasProtectedContent } }
}
extension NoMacPropriedade where Raiz: AVAsset, Valor == Float {
    public static var preferredRate: Self { .init { $0.preferredRate } }
    public static var preferredVolume: Self { .init { $0.preferredVolume } }
}
extension NoMacPropriedade where Raiz: AVAsset, Valor == CGAffineTransform {
    public static var preferredTransform: Self { .init { $0.preferredTransform } }
}
extension NoMacPropriedade where Raiz: AVAsset, Valor == [AVMetadataItem] {
    public static var metadata: Self { .init { $0.metadata } }
}
extension NoMacPropriedade where Raiz: AVAsset, Valor == [AVMediaCharacteristic] {
    public static var availableMediaCharacteristicsWithMediaSelectionOptions: Self { .init { $0.availableMediaCharacteristicsWithMediaSelectionOptions } }
}
extension NoMacPropriedade where Raiz: AVAssetTrack, Valor == CGSize {
    public static var naturalSize: Self { .init { $0.naturalSize } }
}
extension NoMacPropriedade where Raiz: AVAssetTrack, Valor == Float {
    public static var nominalFrameRate: Self { .init { $0.nominalFrameRate } }
    public static var estimatedDataRate: Self { .init { $0.estimatedDataRate } }
    public static var preferredVolume: Self { .init { $0.preferredVolume } }
}
extension NoMacPropriedade where Raiz: AVAssetTrack, Valor == CMTimeRange {
    public static var timeRange: Self { .init { $0.timeRange } }
}
extension NoMacPropriedade where Raiz: AVAssetTrack, Valor == CMTime {
    public static var minFrameDuration: Self { .init { $0.minFrameDuration } }
}
extension NoMacPropriedade where Raiz: AVAssetTrack, Valor == CGAffineTransform {
    public static var preferredTransform: Self { .init { $0.preferredTransform } }
}
extension NoMacPropriedade where Raiz: AVAssetTrack, Valor == Bool {
    public static var isPlayable: Self { .init { $0.isPlayable } }
    public static var isEnabled: Self { .init { $0.isEnabled } }
    public static var isDecodable: Self { .init { $0.isDecodable } }
}
extension NoMacPropriedade where Raiz: AVAssetTrack, Valor == String? {
    public static var languageCode: Self { .init { $0.languageCode } }
}
extension NoMacPropriedade where Raiz: AVAssetTrack, Valor == [CMFormatDescription] {
    /// O motor não conta o formato de cada faixa.
    public static var formatDescriptions: Self { .init { _ in [] } }
}
extension NoMacPropriedade where Raiz: AVURLAsset, Valor == [AVAssetVariant] {
    public static var variants: Self { .init { _ in [] } }
}
extension AVAsset {
    public func loadMetadata(for formato: AVMetadataFormat) async throws -> [AVMetadataItem] { metadata(forFormat: formato) }
}

// MARK: Quadros

extension AVAssetImageGenerator {
    public struct Images: AsyncSequence, AsyncIteratorProtocol, @unchecked Sendable {
        public enum Element: @unchecked Sendable {
            case success(requestedTime: CMTime, image: CGImage, actualTime: CMTime)
            case failure(requestedTime: CMTime, error: any Error)
            public var requestedTime: CMTime {
                switch self { case .success(let t, _, _), .failure(let t, _): return t }
            }
            public var image: CGImage {
                get throws { switch self { case .success(_, let i, _): return i; case .failure(_, let e): throw e } }
            }
            public var actualTime: CMTime {
                get throws { switch self { case .success(_, _, let t): return t; case .failure(_, let e): throw e } }
            }
        }
        let gerador: AVAssetImageGenerator
        var tempos: ArraySlice<CMTime>
        public func makeAsyncIterator() -> Images { self }
        public mutating func next() async -> Element? {
            guard let t = tempos.popFirst() else { return nil }
            do {
                let r = try await gerador.image(at: t)
                return .success(requestedTime: t, image: r.image, actualTime: r.actualTime)
            } catch { return .failure(requestedTime: t, error: error) }
        }
    }
    public func images(for tempos: [CMTime]) -> Images { Images(gerador: self, tempos: tempos[...]) }
}

// MARK: Qualidades de um vídeo da internet

public struct AVVideoRange: RawRepresentable, Hashable, Sendable {
    public var rawValue: String
    public init(rawValue: String) { self.rawValue = rawValue }
    public static let sdr = AVVideoRange(rawValue: "SDR"), hlg = AVVideoRange(rawValue: "HLG"), pq = AVVideoRange(rawValue: "PQ")
}
open class AVAssetVariant: NSObject, @unchecked Sendable {
    public struct VideoAttributes: Sendable {
        public var videoRange = AVVideoRange.sdr
        public var codecTypes: [CMVideoCodecType] = []
        public var presentationSize = CGSize.zero
        public var nominalFrameRate: Double?
    }
    open var peakBitRate: Double? { nil }
    open var averageBitRate: Double? { nil }
    open var videoAttributes: VideoAttributes? { nil }
    open var url: URL { URL(fileURLWithPath: "/") }
}
public let kCVImageBufferTransferFunction_ITU_R_2100_HLG: CFString = "ITU_R_2100_HLG" as NSString as CFString
public let kCVImageBufferTransferFunction_SMPTE_ST_2084_PQ: CFString = "SMPTE_ST_2084_PQ" as NSString as CFString

// MARK: Reprodução

public typealias AVPlayerAudiovisualBackgroundPlaybackPolicy = Int
extension Int {
    public static var automatic: Int { 1 }
    public static var pauses: Int { 2 }
    public static var continuesIfPossible: Int { 3 }
}
extension String {      // o motor guarda o nome do ajuste de tom de um AVPlayerItem como texto
    public static var spectral: String { "Spectral" }
    public static var varispeed: String { "Varispeed" }
    public static var timeDomain: String { "TimeDomain" }
}
extension UInt32 {
    public static var video: UInt32 { kCMMediaType_Video }
    public static var audio: UInt32 { kCMMediaType_Audio }
}
open class AVPlayerMediaSelectionCriteria: NSObject, @unchecked Sendable {
    public let preferredLanguages: [String]?, preferredMediaCharacteristics: [AVMediaCharacteristic]?
    public init(preferredLanguages: [String]?, preferredMediaCharacteristics: [AVMediaCharacteristic]?) {
        self.preferredLanguages = preferredLanguages
        self.preferredMediaCharacteristics = preferredMediaCharacteristics
    }
}
extension AVPlayer {
    /// O motor só escolhe a legenda que o app mandar.
    public func setMediaSelectionCriteria(_ c: AVPlayerMediaSelectionCriteria?, forMediaCharacteristic m: AVMediaCharacteristic) {}
}
nonisolated(unsafe) private let chaveAtraso = UnsafeRawPointer(malloc(1)!)
nonisolated(unsafe) private let chaveTamanho = UnsafeRawPointer(malloc(1)!)
extension AVPlayerItem {
    public var configuredTimeOffsetFromLive: CMTime {
        get { objc_getAssociatedObject(self, chaveAtraso) as? CMTime ?? .invalid }
        set { objc_setAssociatedObject(self, chaveAtraso, newValue, .OBJC_ASSOCIATION_RETAIN) }
    }
    public var preferredMaximumResolution: CGSize {
        get { (objc_getAssociatedObject(self, chaveTamanho) as? NSValue)?.cgSizeValue ?? .zero }
        set { objc_setAssociatedObject(self, chaveTamanho, NSValue(cgSize: newValue), .OBJC_ASSOCIATION_RETAIN) }
    }
}

// MARK: Vídeo protegido

public struct AVContentKeySystem: RawRepresentable, Hashable, Sendable {
    public var rawValue: String
    public init(rawValue: String) { self.rawValue = rawValue }
    public static let fairPlayStreaming = AVContentKeySystem(rawValue: "FairPlayStreaming"), clearKey = AVContentKeySystem(rawValue: "ClearKey")
}
public protocol AVContentKeyRecipient: AnyObject {}
extension AVURLAsset: AVContentKeyRecipient {}
public let AVContentKeyRequestProtocolVersionsKey = "ProtocolVersionsKey"
open class AVContentKeyResponse: NSObject, @unchecked Sendable {
    public init(fairPlayStreamingKeyResponseData: Data) {}
}
open class AVContentKeyRequest: NSObject, @unchecked Sendable {
    public struct RetryReason: RawRepresentable, Hashable, Sendable {
        public var rawValue: String
        public init(rawValue: String) { self.rawValue = rawValue }
        public static let timedOut = RetryReason(rawValue: "timedOut"), receivedResponseWithExpiredLease = RetryReason(rawValue: "expired"), receivedObsoleteContentKey = RetryReason(rawValue: "obsolete")
    }
    open var identifier: Any? { nil }
    open func makeStreamingContentKeyRequestData(forApp: Data, contentIdentifier: Data?, options: [String: Any]? = nil, completionHandler: @escaping (Data?, (any Error)?) -> Void) {
        completionHandler(nil, NSError(domain: "AVFoundationErrorDomain", code: -11835, userInfo: [NSLocalizedDescriptionKey: "Vídeo protegido (FairPlay) só toca no iPhone de verdade."]))
    }
    open func processContentKeyResponse(_ r: AVContentKeyResponse) {}
    open func processContentKeyResponseError(_ e: any Error) {}
}
public protocol AVContentKeySessionDelegate: AnyObject {
    func contentKeySession(_ session: AVContentKeySession, didProvide keyRequest: AVContentKeyRequest)
    func contentKeySession(_ session: AVContentKeySession, didProvideRenewingContentKeyRequest keyRequest: AVContentKeyRequest)
    func contentKeySession(_ session: AVContentKeySession, shouldRetry keyRequest: AVContentKeyRequest, reason retryReason: AVContentKeyRequest.RetryReason) -> Bool
    func contentKeySession(_ session: AVContentKeySession, contentKeyRequest keyRequest: AVContentKeyRequest, didFailWithError err: any Error)
}
extension AVContentKeySessionDelegate {
    public func contentKeySession(_ session: AVContentKeySession, didProvideRenewingContentKeyRequest keyRequest: AVContentKeyRequest) {}
    public func contentKeySession(_ session: AVContentKeySession, shouldRetry keyRequest: AVContentKeyRequest, reason retryReason: AVContentKeyRequest.RetryReason) -> Bool { false }
    public func contentKeySession(_ session: AVContentKeySession, contentKeyRequest keyRequest: AVContentKeyRequest, didFailWithError err: any Error) {}
}
open class AVContentKeySession: NSObject, @unchecked Sendable {
    public let keySystem: AVContentKeySystem
    open private(set) weak var delegate: (any AVContentKeySessionDelegate)?
    public init(keySystem: AVContentKeySystem) { self.keySystem = keySystem }
    open func setDelegate(_ d: (any AVContentKeySessionDelegate)?, queue: DispatchQueue?) { delegate = d }
    open func addContentKeyRecipient(_ r: any AVContentKeyRecipient) {}
    open func removeContentKeyRecipient(_ r: any AVContentKeyRecipient) {}
    open func expire() {}
}
