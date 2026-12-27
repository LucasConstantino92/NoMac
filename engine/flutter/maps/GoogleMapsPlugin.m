// Entrega ao mapa do NoMac a posição do iPhone simulado. Como no SDK do Google, não pede permissão: só usa a que o app já tem.
#import "GoogleMapsPlugin.h"
#import <CoreLocation/CoreLocation.h>
@interface GoogleMapsPlugin () <FlutterStreamHandler, CLLocationManagerDelegate>
@property(nonatomic, strong) CLLocationManager *manager;
@property(nonatomic, copy) FlutterEventSink sink;
@end
@implementation GoogleMapsPlugin
+ (void)registerWithRegistrar:(NSObject<FlutterPluginRegistrar> *)r {
  [[FlutterEventChannel eventChannelWithName:@"nomac/map_location" binaryMessenger:[r messenger]] setStreamHandler:[GoogleMapsPlugin new]];
}
- (FlutterError *)onListenWithArguments:(id)a eventSink:(FlutterEventSink)sink {
  self.sink = sink;
  self.manager = [CLLocationManager new];
  self.manager.delegate = self;
  [self start];
  return nil;
}
- (FlutterError *)onCancelWithArguments:(id)a {
  [self.manager stopUpdatingLocation];
  self.manager = nil;
  self.sink = nil;
  return nil;
}
- (void)start {
  CLAuthorizationStatus s = self.manager.authorizationStatus;
  if (s == kCLAuthorizationStatusAuthorizedWhenInUse || s == kCLAuthorizationStatusAuthorizedAlways) [self.manager startUpdatingLocation];
}
- (void)locationManagerDidChangeAuthorization:(CLLocationManager *)m { [self start]; }
- (void)locationManager:(CLLocationManager *)m didUpdateLocations:(NSArray<CLLocation *> *)l {
  CLLocationCoordinate2D c = l.lastObject.coordinate;
  if (self.sink && l.lastObject) self.sink(@[ @((double)c.latitude), @((double)c.longitude) ]);
}
- (void)locationManager:(CLLocationManager *)m didFailWithError:(NSError *)e {}
@end
@implementation FLTGoogleMapsPlugin      // o nome da classe em versões antigas do pacote
@end
