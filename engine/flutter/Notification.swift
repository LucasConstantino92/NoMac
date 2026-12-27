// O Notification que o Flutter espera: no simulador ele é só um apelido de NSNotification.
// Caixa tem o mesmo formato; as pontes em NoMacFlutter.m dão a ela os nomes da Foundation.
import Foundation

public struct Caixa { public var n: NSNotification }
@_silgen_name("nf_caixa_tipo") public func tipo() -> Any.Type { Caixa.self }
@_silgen_name("nf_caixa_info") public func info(_ n: NSNotification) -> [AnyHashable: Any]? { n.userInfo }
