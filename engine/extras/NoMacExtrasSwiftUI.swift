@_exported import SwiftUI
import NoMacExtras
extension Animation {
    // Sem argumentos, as duas versões do motor empatam; no iPhone vale esta.
    public static func spring() -> Animation { .spring(response: 0.5, dampingFraction: 0.825, blendDuration: 0) }
}
extension ProgressView where Label == EmptyView, CurrentValueLabel == EmptyView {
    @MainActor public init(_ progress: Progress) { self.init(value: progress.fractionCompleted, total: 1) }
}
public struct _ProposedSize {
    public var width: CGFloat?, height: CGFloat?
}
extension Image: @retroactive Equatable {
    nonisolated public static func == (a: Image, b: Image) -> Bool { String(reflecting: a) == String(reflecting: b) }
}
/// Gesto feito de outros gestos (var body): o motor só conhece os prontos, então este passa tudo para o body.
public protocol NoMacGesture: Gesture where Value == Body.Value {
    associatedtype Body: Gesture
    @MainActor var body: Body { get }
}
extension NoMacGesture {
    public var _isimGesture: _GestureSpec { nomacPrincipal { body._isimGesture } }
    public func _install(on view: UIView, _ events: _GestureEvents<Value>) -> [UIGestureRecognizer] { nomacPrincipal { body._install(on: view, events) } }
}
extension UIColor {
    public convenience init(_ color: Color) {
        self.init { traits in
            var e = EnvironmentValues()
            e.colorScheme = traits.userInterfaceStyle == .dark ? .dark : .light
            let c = color.resolve(in: e)
            return UIColor(red: CGFloat(c.red), green: CGFloat(c.green), blue: CGFloat(c.blue), alpha: CGFloat(c.opacity))
        }
    }
}
