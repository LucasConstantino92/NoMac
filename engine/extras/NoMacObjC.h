// O mesmo complemento, para as bibliotecas em C e Objective-C. Entra antes de cada arquivo (ver compile_app.py).
#pragma once
#include "CNoMacExtras.h"
#include <limits.h>
#ifndef NAME_MAX
#define NAME_MAX 255
#endif
#ifndef API_TO_BE_DEPRECATED
#define API_TO_BE_DEPRECATED 100000
#endif
typedef unsigned int uint;
#ifdef __OBJC__
#ifndef FOUNDATION_STATIC_INLINE
#define FOUNDATION_STATIC_INLINE static __inline__
#endif
#import <Foundation/Foundation.h>
#import <UIKit/UIKit.h>
#import <CoreGraphics/CoreGraphics.h>
#import <CoreImage/CoreImage.h>
#import <ImageIO/ImageIO.h>
#import <Security/Security.h>
#import "NoMacShared.h"
#import <MobileCoreServices/MobileCoreServices.h>
#include <dispatch/dispatch.h>
#ifndef cg_nullable
#define cg_nullable __nullable
#endif
#ifndef cg_nonnull
#define cg_nonnull __nonnull
#endif
#ifndef NSCParameterAssert
#define NSCParameterAssert(c) NSCAssert((c), @"Invalid parameter not satisfying: %s", #c)
#endif
#ifndef DISPATCH_QUEUE_SERIAL_WITH_AUTORELEASE_POOL
#define DISPATCH_QUEUE_SERIAL_WITH_AUTORELEASE_POOL DISPATCH_QUEUE_SERIAL
#endif
#ifdef __cplusplus
extern "C" {
#endif
dispatch_queue_t _Nonnull dispatch_get_current_queue(void);
// Pedidos de imagem que o motor ignora: ele abre e grava sem HDR e sem miniatura.
#define kCGImageSourceDecodeRequest CFSTR("kCGImageSourceDecodeRequest")
#define kCGImageSourceDecodeToHDR CFSTR("kCGImageSourceDecodeToHDR")
#define kCGImageSourceDecodeToSDR CFSTR("kCGImageSourceDecodeToSDR")
#define kCGImageDestinationEncodeRequest CFSTR("kCGImageDestinationEncodeRequest")
#define kCGImageDestinationEncodeToSDR CFSTR("kCGImageDestinationEncodeToSDR")
#define kCGImageDestinationEncodeToISOHDR CFSTR("kCGImageDestinationEncodeToISOHDR")
#define kCGImageDestinationEncodeToISOGainmap CFSTR("kCGImageDestinationEncodeToISOGainmap")
#define kCGImageDestinationImageMaxPixelSize CFSTR("kCGImageDestinationImageMaxPixelSize")
#define kCGImageDestinationEmbedThumbnail CFSTR("kCGImageDestinationEmbedThumbnail")
static inline bool CGColorSpaceUsesITUR_2100TF(CGColorSpaceRef _Nonnull s) { return false; }
static inline Boolean UTTypeIsDynamic(CFStringRef _Nonnull t) { return [(__bridge NSString *)t hasPrefix:@"dyn."]; }
#ifdef __cplusplus
}
#endif
@interface NSDictionary<K, V> (NoMacExtras)
- (NSArray<K> *_Nonnull)keysSortedByValueWithOptions:(NSSortOptions)opts usingComparator:(NSComparator NS_NOESCAPE _Nonnull)cmptr;
@end
@interface UIGraphicsImageRendererFormat (NoMacExtras)
@property (nonatomic) BOOL prefersExtendedRange;
@end
// Existem no motor, mas só o Swift as enxerga.
@interface NSURLSessionTaskMetrics : NSObject
@end
@protocol NoMacURLSessionMetrics <NSObject>
@optional
- (void)URLSession:(NSURLSession *_Nonnull)session task:(NSURLSessionTask *_Nonnull)task didFinishCollectingMetrics:(NSURLSessionTaskMetrics *_Nonnull)metrics;
@end
@interface NSOperation (NoMacExtras) <NoMacURLSessionMetrics>
@end
#endif
