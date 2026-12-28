// A parte nativa do mapa do NoMac para o react-native-maps (nomac.js): linhas e áreas, os quadrados do mapa e a localização.
#import <CoreLocation/CoreLocation.h>
#import <React/RCTComponent.h>
#import <React/RCTConvert.h>
#import <React/RCTViewManager.h>
#import <UIKit/UIKit.h>

@interface NMMapShapes : UIView <CLLocationManagerDelegate>
@property (nonatomic, copy) NSArray *shapes;
@property (nonatomic) BOOL locate;
@property (nonatomic, copy) RCTDirectEventBlock onLocate;
@end
@implementation NMMapShapes { CLLocationManager *_place; NSMutableArray<CAShapeLayer *> *_layers; }
- (instancetype)initWithFrame:(CGRect)f { if ((self = [super initWithFrame:f])) { _layers = [NSMutableArray new]; self.userInteractionEnabled = NO; } return self; }
- (void)setShapes:(NSArray *)shapes {
  _shapes = [shapes copy];
  [CATransaction begin]; [CATransaction setDisableActions:YES];
  while (_layers.count > shapes.count) { [_layers.lastObject removeFromSuperlayer]; [_layers removeLastObject]; }
  while (_layers.count < shapes.count) { CAShapeLayer *l = [CAShapeLayer layer]; [_layers addObject:l]; [self.layer addSublayer:l]; }
  [shapes enumerateObjectsUsingBlock:^(NSDictionary *s, NSUInteger i, BOOL *stop) {
    CAShapeLayer *l = self->_layers[i]; UIBezierPath *p = [UIBezierPath bezierPath]; BOOL closed = [s[@"closed"] boolValue];
    for (NSArray<NSNumber *> *line in s[@"d"]) {
      for (NSUInteger k = 0; k + 1 < line.count; k += 2) { CGPoint q = CGPointMake(line[k].doubleValue, line[k + 1].doubleValue); if (k) [p addLineToPoint:q]; else [p moveToPoint:q]; }
      if (closed && line.count) [p closePath];
    }
    l.path = p.CGPath; l.fillRule = kCAFillRuleEvenOdd; l.fillColor = closed && s[@"fill"] ? [RCTConvert UIColor:s[@"fill"]].CGColor : NULL;
    l.strokeColor = s[@"stroke"] ? [RCTConvert UIColor:s[@"stroke"]].CGColor : NULL; l.lineWidth = [s[@"width"] doubleValue];
    l.lineCap = s[@"cap"] ?: kCALineCapRound; l.lineJoin = s[@"join"] ?: kCALineJoinRound; l.lineDashPattern = s[@"dash"]; l.lineDashPhase = [s[@"phase"] doubleValue];
  }];
  [CATransaction commit];
}
- (void)setLocate:(BOOL)locate {
  if (_locate == locate) return;
  _locate = locate;
  if (!locate) { [_place stopUpdatingLocation]; _place.delegate = nil; _place = nil; return; }
  _place = [CLLocationManager new]; _place.delegate = self; CLLocationManager *l = _place;
  // depois desta volta: com a permissão já dada, a primeira posição chega na hora, antes de onLocate existir
  dispatch_async(dispatch_get_main_queue(), ^{ [l requestWhenInUseAuthorization]; if (l.delegate) [l startUpdatingLocation]; });
}
- (void)locationManager:(CLLocationManager *)m didUpdateLocations:(NSArray<CLLocation *> *)list {
  CLLocation *l = list.lastObject; if (!l || !_onLocate) return;
  _onLocate(@{@"latitude": @(l.coordinate.latitude), @"longitude": @(l.coordinate.longitude), @"altitude": @(l.altitude), @"accuracy": @(l.horizontalAccuracy), @"speed": @(l.speed), @"heading": @(l.course), @"timestamp": @(l.timestamp.timeIntervalSince1970 * 1000)});
}
- (void)locationManager:(CLLocationManager *)m didFailWithError:(NSError *)e { }
- (void)dealloc { _place.delegate = nil; [_place stopUpdatingLocation]; }
@end

// Um quadrado do mapa. Fica guardado por 7 dias, para não pedir de novo a quem oferece o mapa.
@interface NMMapTile : UIImageView
@property (nonatomic, copy) NSString *uri;
@end
@implementation NMMapTile { NSURLSessionDataTask *_task; }
+ (NSURLSession *)session {
  static NSURLSession *s; static dispatch_once_t once;
  dispatch_once(&once, ^{ NSURLSessionConfiguration *c = [NSURLSessionConfiguration ephemeralSessionConfiguration]; c.HTTPMaximumConnectionsPerHost = 4; s = [NSURLSession sessionWithConfiguration:c]; });
  return s;
}
+ (NSString *)fileFor:(NSString *)uri {
  static NSString *dir; static dispatch_once_t once;
  dispatch_once(&once, ^{ dir = [NSSearchPathForDirectoriesInDomains(NSCachesDirectory, NSUserDomainMask, YES).firstObject stringByAppendingPathComponent:@"nomac-map"]; [NSFileManager.defaultManager createDirectoryAtPath:dir withIntermediateDirectories:YES attributes:nil error:nil]; });
  uint64_t a = 1469598103934665603ULL; NSData *d = [uri dataUsingEncoding:NSUTF8StringEncoding]; const uint8_t *b = d.bytes; for (NSUInteger i = 0; i < d.length; i++) a = (a ^ b[i]) * 1099511628211ULL;
  return [dir stringByAppendingPathComponent:[NSString stringWithFormat:@"%016llx", (unsigned long long)a]];
}
- (void)setUri:(NSString *)uri {
  if ([_uri isEqualToString:uri]) return;
  _uri = [uri copy]; [_task cancel]; _task = nil; self.image = nil; if (!uri.length) return;
  if (![uri hasPrefix:@"http"]) { self.image = [UIImage imageWithContentsOfFile:[uri hasPrefix:@"file://"] ? [NSURL URLWithString:uri].path : uri]; return; }
  NSString *file = [NMMapTile fileFor:uri]; NSDate *made = [NSFileManager.defaultManager attributesOfItemAtPath:file error:nil][NSFileModificationDate];
  UIImage *kept = made ? [UIImage imageWithContentsOfFile:file] : nil; if (kept) self.image = kept;
  if (kept && -made.timeIntervalSinceNow < 7 * 86400) return;
  NSMutableURLRequest *r = [NSMutableURLRequest requestWithURL:[NSURL URLWithString:uri]]; if (!r.URL) return;
  [r setValue:@"NoMac (+https://github.com/lucaslessapacheco/NoMac)" forHTTPHeaderField:@"User-Agent"];
  __weak NMMapTile *me = self;
  _task = [NMMapTile.session dataTaskWithRequest:r completionHandler:^(NSData *data, NSURLResponse *res, NSError *e) {
    if (e || !data.length || ([res isKindOfClass:NSHTTPURLResponse.class] && ((NSHTTPURLResponse *)res).statusCode != 200)) return;
    UIImage *i = [UIImage imageWithData:data]; if (!i) return; [data writeToFile:file atomically:YES];
    dispatch_async(dispatch_get_main_queue(), ^{ NMMapTile *t = me; if (t && [t.uri isEqualToString:uri]) t.image = i; });
  }];
  [_task resume];
}
- (void)dealloc { [_task cancel]; }
@end

@interface NMMapShapesManager : RCTViewManager
@end
@implementation NMMapShapesManager
RCT_EXPORT_MODULE(NMMapShapes)
RCT_EXPORT_VIEW_PROPERTY(shapes, NSArray)
RCT_EXPORT_VIEW_PROPERTY(locate, BOOL)
RCT_EXPORT_VIEW_PROPERTY(onLocate, RCTDirectEventBlock)
- (UIView *)view { return [NMMapShapes new]; }
@end
@interface NMMapTileManager : RCTViewManager
@end
@implementation NMMapTileManager
RCT_EXPORT_MODULE(NMMapTile)
RCT_EXPORT_VIEW_PROPERTY(uri, NSString)
- (UIView *)view { return [NMMapTile new]; }
@end
