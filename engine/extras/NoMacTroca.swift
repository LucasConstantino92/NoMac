// Funções do motor trocadas na junção do app: o nome é o mesmo da original, então o app inteiro passa a usar esta. Ver extras.py.
import CNoMacExtras
import Foundation

/// JSONSerialization.jsonObject devolve NSDictionary e NSArray no iPhone; no motor devolvia tipos do Swift, e conversões comuns
/// (as? [String: AnyHashable], as? NSMutableDictionary) davam errado.
@_silgen_name("$s10Foundation17JSONSerializationC10jsonObject4with7optionsypAA4DataV_AC14ReadingOptionsVtKFZTj")
public func nomacLeJSON(_ dados: Data, _ opcoes: JSONSerialization.ReadingOptions) throws -> Any {
    var erro: AnyObject?
    guard let r = nomac_le_json(dados as NSData, UInt(opcoes.rawValue), &erro) else { throw erro as? NSError ?? NSError(domain: NSCocoaErrorDomain, code: 3840) }
    return r
}
