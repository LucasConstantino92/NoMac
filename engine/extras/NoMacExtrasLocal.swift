// Localização e mapas: o que falta ao motor. Ver extras.py.
import Foundation
import CoreLocation
import MapKit
import Contacts

extension CLError {
    public static var geocodeFoundPartialResult: CLError.Code { .geocodeFoundNoResult }
}
extension CLPlacemark {
    public var postalAddress: CNPostalAddress? {
        let a = CNMutablePostalAddress()
        a.street = [subThoroughfare, thoroughfare].compactMap { $0 }.joined(separator: " ")
        a.city = locality ?? ""
        a.state = administrativeArea ?? ""
        a.postalCode = postalCode ?? ""
        a.country = country ?? ""
        a.isoCountryCode = isoCountryCode ?? ""
        return a
    }
}
public func ~= (codigo: MKError.Code, erro: any Error) -> Bool { (erro as? MKError)?.code == codigo }
extension MKAddressRepresentations {
    public var region: Locale.Region? { regionCode.map { Locale.Region($0) } }
}
