// O reCAPTCHA do Google só existe pronto, feito para o sistema da Apple, e não abre no motor.
// Este tem os mesmos nomes e responde ao app que aqui não há suporte. Assim o resto do pacote funciona.
import Foundation

@objc public enum RecaptchaErrorCode: Int {
    case errorCodeUnknown = 0, errorNetworkError, errorInvalidSiteKey, erroInvalidKeyType, errorInvalidPackageName, errorInvalidAction, errorInvalidTimeout, errorNoNetwork
    case errorCodeInternalError = 100
}

private func semSuporte() -> NSError {
    NSError(domain: "RecaptchaEnterpriseSDK.RecaptchaError", code: RecaptchaErrorCode.errorCodeInternalError.rawValue,
            userInfo: [NSLocalizedDescriptionKey: "reCAPTCHA Enterprise is not available in the NoMac simulator. Use the App Check debug provider here."])
}

public class RecaptchaConstant: NSObject {
    public static let clientVersion = "0"
    public static let defaultTimeoutExecute = 10.0
    public static let defaultTimeoutInit = 10.0
}

public final class RecaptchaAction: NSObject, Sendable {
    public let action: String
    public init(customAction: String) { action = customAction }
    public static let login = RecaptchaAction(customAction: "login")
    public static let signup = RecaptchaAction(customAction: "signup")
    public static func custom(_ action: String) -> RecaptchaAction { RecaptchaAction(customAction: action) }
}

public final class RecaptchaClient: NSObject, Sendable {
    public func execute(withAction action: RecaptchaAction, withTimeout timeout: Double, completion: @escaping @Sendable (String?, NSError?) -> Void) { completion(nil, semSuporte()) }
    public func execute(withAction action: RecaptchaAction, completion: @escaping @Sendable (String?, NSError?) -> Void) { completion(nil, semSuporte()) }
    public func execute(withAction action: RecaptchaAction, withTimeout timeout: Double = RecaptchaConstant.defaultTimeoutExecute) async throws -> String { throw semSuporte() }
}

public class Recaptcha: NSObject {
    public static func fetchClient(withSiteKey siteKey: String, completion: @escaping @Sendable (RecaptchaClient?, NSError?) -> Void) { completion(nil, semSuporte()) }
    public static func fetchClient(withSiteKey siteKey: String) async throws -> RecaptchaClient { throw semSuporte() }
}
