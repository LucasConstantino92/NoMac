// Constantes e funções que faltam ao Objective-C do motor. Vale para pacotes Swift (NoMacObjC.h) e para React Native, que já
// tem o seu próprio complemento (rn/compat) e só soma este (rn/build.py).
#pragma once
#ifdef __OBJC__
#import <Foundation/Foundation.h>
#import <QuartzCore/QuartzCore.h>
#import <CoreFoundation/CoreFoundation.h>
#import <CoreImage/CoreImage.h>
#import <CoreText/CoreText.h>
#import <ImageIO/ImageIO.h>
#import <Security/Security.h>
#include <objc/runtime.h>
#include <math.h>
#ifdef __cplusplus
extern "C" {
#endif
#ifndef MAXFLOAT
#define MAXFLOAT 0x1.fffffep+127f
#endif
#ifndef NSShiftJISStringEncoding
#define NSShiftJISStringEncoding ((NSStringEncoding)8)
#define NSISOLatin2StringEncoding ((NSStringEncoding)9)
#define NSWindowsCP1251StringEncoding ((NSStringEncoding)11)
#define NSWindowsCP1253StringEncoding ((NSStringEncoding)13)
#define NSWindowsCP1254StringEncoding ((NSStringEncoding)14)
#define NSWindowsCP1250StringEncoding ((NSStringEncoding)15)
#define NSISO2022JPStringEncoding ((NSStringEncoding)21)
#define NSSymbolStringEncoding ((NSStringEncoding)6)
#endif
#ifndef NS_BigEndian
#define NS_UnknownByteOrder 0
#define NS_LittleEndian 1
#define NS_BigEndian 2
static inline long NSHostByteOrder(void) { return NS_LittleEndian; }
#endif
#ifndef kCAOnOrderIn
#define kCAOnOrderIn @"onOrderIn"
#define kCAOnOrderOut @"onOrderOut"
#endif
// O motor não desenha fontes variáveis: fica o peso mais próximo que a família tem.
static inline CTFontDescriptorRef _Nonnull CTFontDescriptorCreateCopyWithVariation(CTFontDescriptorRef _Nonnull d, CFTypeRef _Nullable eixo, double valor) { return (CTFontDescriptorRef)CFRetain(d); }
static inline CFAttributedStringRef _Nullable CFAttributedStringCreate(CFAllocatorRef _Nullable onde, CFStringRef _Nullable t, CFDictionaryRef _Nullable a) {
  return (CFAttributedStringRef)CFBridgingRetain([[NSAttributedString alloc] initWithString:(__bridge NSString *)t attributes:(__bridge NSDictionary *)a]);
}
static inline CFStringEncoding CFStringGetSystemEncoding(void) { return kCFStringEncodingUTF8; }
#pragma clang arc_cf_code_audited begin
CFStringEncoding CFStringConvertIANACharSetNameToEncoding(CFStringRef _Null_unspecified nome);
#pragma clang arc_cf_code_audited end
#ifdef __cplusplus
}
#endif
@interface NSString (NoMacExtras)
+ (nullable instancetype)stringWithContentsOfFile:(NSString *_Nonnull)caminho usedEncoding:(nullable NSStringEncoding *)qual error:(NSError *_Nullable *_Nullable)erro;
@end
#import <UIKit/UIKit.h>
@interface UIResponder (NoMacExtras)
@property (nullable, nonatomic, readonly, strong) __kindof UIView *inputAccessoryView, *inputView;
@end
// O motor avisa mudanças de rede por fila, não por ciclo de execução.
#import <SystemConfiguration/SystemConfiguration.h>
#include <dispatch/dispatch.h>
#ifndef Block_copy
#ifdef __cplusplus
extern "C" {
#endif
void *_Block_copy(const void *);
void _Block_release(const void *);
#ifdef __cplusplus
}
#endif
#define Block_copy(...) ((__typeof(__VA_ARGS__))_Block_copy((const void *)(__VA_ARGS__)))
#define Block_release(...) _Block_release((const void *)(__VA_ARGS__))
#endif
static inline Boolean SCNetworkReachabilityScheduleWithRunLoop(SCNetworkReachabilityRef _Nonnull r, CFRunLoopRef _Nonnull c, CFStringRef _Nonnull m) { return SCNetworkReachabilitySetDispatchQueue(r, dispatch_get_main_queue()); }
static inline Boolean SCNetworkReachabilityUnscheduleFromRunLoop(SCNetworkReachabilityRef _Nonnull r, CFRunLoopRef _Nonnull c, CFStringRef _Nonnull m) { return SCNetworkReachabilitySetDispatchQueue(r, NULL); }
// O simulador, como o da Apple, não conta o nome da rede Wi-Fi.
@interface NEHotspotNetwork : NSObject
@property (readonly, nonnull) NSString *SSID, *BSSID;
+ (void)fetchCurrentWithCompletionHandler:(void (^_Nonnull)(NEHotspotNetwork *_Nullable))pronto;
@end
@interface NSURLCredential (NoMacExtras)
+ (NSURLCredential *_Nonnull)credentialForTrust:(SecTrustRef _Nonnull)trust;
@end
@interface NSURLProtectionSpace (NoMacExtras)
@property (nullable, readonly) SecTrustRef serverTrust;
@end
@interface UIApplication (NoMacExtras)
@property (nonatomic) UIStatusBarStyle statusBarStyle;
- (void)setStatusBarStyle:(UIStatusBarStyle)estilo animated:(BOOL)animado;
- (void)setStatusBarHidden:(BOOL)some animated:(BOOL)animado;
@end
#import <WebKit/WebKit.h>
@interface WKWebView (NoMacExtras)
- (void)pauseAllMediaPlaybackWithCompletionHandler:(void (^_Nullable)(void))pronto;
- (void)suspendAllMediaPlayback:(void (^_Nullable)(void))pronto;
- (void)resumeAllMediaPlayback:(void (^_Nullable)(void))pronto;
@end
static inline SecCertificateRef _Nullable SecTrustGetCertificateAtIndex(SecTrustRef _Nonnull t, CFIndex i) {
  NSArray *todos = CFBridgingRelease(SecTrustCopyCertificateChain(t));
  return i < (CFIndex)todos.count ? (SecCertificateRef)CFAutorelease(CFRetain((__bridge CFTypeRef)todos[i])) : NULL;
}
#define sel_getUid(nome) sel_registerName(nome)
#import <CoreLocation/CoreLocation.h>
@interface CLLocationSourceInformation : NSObject
@property (nonatomic, readonly) BOOL isSimulatedBySoftware, isProducedByAccessory;
@end
@interface CLLocation (NoMacExtras)
@property (nonatomic, readonly, copy, nullable) CLLocationSourceInformation *sourceInformation;
@end
#endif
