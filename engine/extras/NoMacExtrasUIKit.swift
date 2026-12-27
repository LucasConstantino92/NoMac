@_exported import UIKit
@_exported import CoreImage
@_exported import ImageIO

public let kCGImageSourceDecodeRequest = "kCGImageSourceDecodeRequest" as CFString
public let kCGImageSourceDecodeToHDR = "kCGImageSourceDecodeToHDR" as CFString
public let kCGImageSourceDecodeToSDR = "kCGImageSourceDecodeToSDR" as CFString
public let kCGImageDestinationEncodeToSDR = "kCGImageDestinationEncodeToSDR" as CFString
public let kCGImageDestinationEncodeToISOHDR = "kCGImageDestinationEncodeToISOHDR" as CFString
public let kCGImageDestinationImageMaxPixelSize = "kCGImageDestinationImageMaxPixelSize" as CFString
public let kCGImageDestinationEmbedThumbnail = "kCGImageDestinationEmbedThumbnail" as CFString
public let kCGImageDestinationEncodeRequest = "kCGImageDestinationEncodeRequest" as CFString
public let kCGImageDestinationEncodeToISOGainmap = "kCGImageDestinationEncodeToISOGainmap" as CFString

extension UIWindow.Level {
    public static func + (a: UIWindow.Level, b: CGFloat) -> UIWindow.Level { .init(rawValue: a.rawValue + b) }
    public static func - (a: UIWindow.Level, b: CGFloat) -> UIWindow.Level { .init(rawValue: a.rawValue - b) }
}
extension CALayer {
    public func contentsAreFlipped() -> Bool { false }
}
extension UIButton.Configuration {
    /// O motor não guarda o fundo do botão à parte: a cor vale, a imagem e a borda ainda não aparecem.
    @MainActor public struct Background {
        public var backgroundColor: UIColor?
        public var image: UIImage?
        public var imageContentMode: UIView.ContentMode = .scaleToFill
        public var cornerRadius: CGFloat = 0
        public var strokeColor: UIColor?
        public var strokeWidth: CGFloat = 0
        public var strokeOutset: CGFloat = 0
        public var visualEffect: UIVisualEffect?
        public var customView: UIView?
    }
    @MainActor public var background: Background {
        get { var b = Background(); b.backgroundColor = baseBackgroundColor; return b }
        set { baseBackgroundColor = newValue.backgroundColor }
    }
}
extension UITableViewHeaderFooterView {
    /// O fundo fica atrás do conteúdo e acompanha o tamanho, como no iPhone.
    @objc open var backgroundView: UIView? {
        get { subviews.first { $0.tag == 0x4E4D4247 } }
        set {
            backgroundView?.removeFromSuperview()
            guard let v = newValue else { return }
            v.tag = 0x4E4D4247; v.frame = bounds; v.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            insertSubview(v, at: 0)
        }
    }
}

// Não mudam depois de criados: a Apple também os libera entre filas.
extension UIImage: @retroactive @unchecked Sendable {}
extension UIColor: @retroactive @unchecked Sendable {}
extension UIFont: @retroactive @unchecked Sendable {}

public let kCGImagePropertyJFIFIsProgressive = "IsProgressive" as CFString
extension CGColorSpaceModel {
    public static var rgb: CGColorSpaceModel { CGColorSpaceModel(rawValue: 1)! }
    public static var cmyk: CGColorSpaceModel { CGColorSpaceModel(rawValue: 2)! }
}
extension UIResponder {
    /// O motor só a declara nos campos de texto.
    @nonobjc @_disfavoredOverload public var inputAccessoryView: UIView? {
        responds(to: NSSelectorFromString("inputAccessoryView")) ? value(forKey: "inputAccessoryView") as? UIView : nil
    }
}
