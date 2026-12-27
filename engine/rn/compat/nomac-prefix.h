// Declaracoes da Foundation que o SDK do isim nao tem. A implementacao fica em NoMacCompat.
#pragma once
#include <sys/types.h>
#ifndef NAME_MAX
#define NAME_MAX 255
#endif
#ifndef API_TO_BE_DEPRECATED
#define API_TO_BE_DEPRECATED 100000
#endif
#ifdef __OBJC__
#import <Foundation/Foundation.h>
#import <UIKit/UIKit.h>
#import <MacTypes.h>
#import <Security/Security.h>
NS_ASSUME_NONNULL_BEGIN
@interface NSAssertionHandler : NSObject
@property (class, readonly, strong) NSAssertionHandler *currentHandler;
- (void)handleFailureInMethod:(SEL)selector object:(id)object file:(NSString *)fileName lineNumber:(NSInteger)line description:(nullable NSString *)format, ...;
- (void)handleFailureInFunction:(NSString *)functionName file:(NSString *)fileName lineNumber:(NSInteger)line description:(nullable NSString *)format, ...;
@end
@interface NSObject (NoMac)
- (Class)classForCoder;
@end
@interface NSSet<ObjectType> (NoMac)
+ (instancetype)setWithSet:(NSSet<ObjectType> *)set;
@end
NS_ASSUME_NONNULL_END
@compatibility_alias URLProtocol NSURLProtocol;
@interface UIApplication (NoMac)
@property (nonatomic, readonly) CGRect statusBarFrame;
@end
@interface NSBundle (NoMac)
+ (nullable instancetype)bundleWithURL:(NSURL * _Nonnull)url;
@end
#ifndef cg_nullable
#define cg_nullable __nullable
#endif
#ifndef CF_BRIDGED_TYPE
#define CF_BRIDGED_TYPE(T) __attribute__((objc_bridge(T)))
#endif
#ifndef FOUNDATION_STATIC_INLINE
#define FOUNDATION_STATIC_INLINE static __inline__
#endif
typedef unsigned int uint;
// cores HDR que o motor nao desenha usam o espaco amplo mais proximo; opcoes de gravacao que ele ignora
#define kCGColorSpaceITUR_2020 kCGColorSpaceDisplayP3
#define kCGColorSpaceITUR_2020_PQ kCGColorSpaceDisplayP3
#define kCGColorSpaceITUR_2020_PQ_EOTF kCGColorSpaceDisplayP3
#define kCGColorSpaceITUR_2020_HLG kCGColorSpaceDisplayP3
#define kCGColorSpaceITUR_2100_PQ kCGColorSpaceDisplayP3
#define kCGColorSpaceITUR_2100_HLG kCGColorSpaceDisplayP3
#define kCGColorSpaceDisplayP3_PQ kCGColorSpaceDisplayP3
#define kCGColorSpaceDisplayP3_PQ_EOTF kCGColorSpaceDisplayP3
#define kCGColorSpaceDisplayP3_HLG kCGColorSpaceDisplayP3
#define kCGColorSpaceExtendedLinearDisplayP3 kCGColorSpaceExtendedDisplayP3
#define kCGColorSpaceExtendedLinearITUR_2020 kCGColorSpaceExtendedLinearSRGB
#define kCGImageDestinationImageMaxPixelSize CFSTR("kCGImageDestinationImageMaxPixelSize")
#define kCGImageDestinationEmbedThumbnail CFSTR("kCGImageDestinationEmbedThumbnail")
#define kCGImageDestinationEncodeRequest CFSTR("kCGImageDestinationEncodeRequest")
#define kCGImageDestinationEncodeToSDR CFSTR("kCGImageDestinationEncodeToSDR")
#define kCGImageDestinationEncodeToISOHDR CFSTR("kCGImageDestinationEncodeToISOHDR")
#define kCGImageDestinationEncodeToISOGainmap CFSTR("kCGImageDestinationEncodeToISOGainmap")
#define kCGImageSourceDecodeRequest CFSTR("kCGImageSourceDecodeRequest")
#define kCGImageSourceDecodeToHDR CFSTR("kCGImageSourceDecodeToHDR")
#define kCGImageSourceDecodeToSDR CFSTR("kCGImageSourceDecodeToSDR")
#define kCGImageSourceDecodeRequestOptions CFSTR("kCGImageSourceDecodeRequestOptions")
#define CGColorSpaceCreateWithICCProfile(d) CGColorSpaceCreateWithICCData(d)
#define CGColorSpaceCopyICCProfile(s) CGColorSpaceCopyICCData(s)
#ifndef NS_SWIFT_NONISOLATED
#define NS_SWIFT_NONISOLATED __attribute__((swift_attr("nonisolated")))
#endif
#ifndef NSCParameterAssert
#define NSCParameterAssert(condition) NSCAssert((condition), @"Invalid parameter not satisfying: %s", #condition)
#endif
#ifndef DISPATCH_QUEUE_SERIAL_WITH_AUTORELEASE_POOL
#define DISPATCH_QUEUE_SERIAL_WITH_AUTORELEASE_POOL DISPATCH_QUEUE_SERIAL
#endif
#ifndef DISPATCH_BLOCK_ASSIGN_CURRENT
typedef unsigned long dispatch_block_flags_t;
#define DISPATCH_BLOCK_BARRIER 0x1UL
#define DISPATCH_BLOCK_DETACHED 0x2UL
#define DISPATCH_BLOCK_ASSIGN_CURRENT 0x4UL
#define DISPATCH_BLOCK_NO_QOS_CLASS 0x8UL
#define DISPATCH_BLOCK_INHERIT_QOS_CLASS 0x10UL
#define DISPATCH_BLOCK_ENFORCE_QOS_CLASS 0x20UL
#endif
#ifdef __cplusplus
extern "C" {
#endif
dispatch_block_t _Nonnull dispatch_block_create(unsigned long flags, dispatch_block_t _Nonnull block) __attribute__((ns_returns_retained));
void dispatch_block_cancel(dispatch_block_t _Nonnull block);
dispatch_queue_t _Nonnull dispatch_get_current_queue(void);
bool CGColorSpaceUsesITUR_2100TF(CGColorSpaceRef _Nullable space);
CFStringEncoding CFStringConvertIANACharSetNameToEncoding(CFStringRef _Nullable name);
Boolean UTTypeIsDynamic(CFStringRef _Nullable uti);
#ifdef __cplusplus
}
#endif
@interface NSURLSessionTaskMetrics : NSObject   // o motor nunca chama didFinishCollectingMetrics
@end
@interface NSObject (NoMacMetricas)
- (void)URLSession:(NSURLSession * _Nonnull)session task:(NSURLSessionTask * _Nonnull)task didFinishCollectingMetrics:(NSURLSessionTaskMetrics * _Nonnull)metrics;
@end
@interface NSDictionary<KeyType, ObjectType> (NoMacOrdem)
- (NSArray<KeyType> * _Nonnull)keysSortedByValueWithOptions:(NSSortOptions)opts usingComparator:(NSComparator NS_NOESCAPE _Nonnull)cmptr;
@end
@interface UIGraphicsImageRendererFormat (NoMac)
@property (nonatomic) BOOL prefersExtendedRange;
@end
@interface UITabBarItem (NoMac)
@property (nonatomic, copy, nullable) UITabBarAppearance *standardAppearance;
@property (nonatomic, copy, nullable) UITabBarAppearance *scrollEdgeAppearance;
@end
@interface UIViewController (NoMac)
- (void)setOverrideTraitCollection:(nullable UITraitCollection *)collection forChildViewController:(nonnull UIViewController *)child;
@end
#define kNilOptions 0
#ifndef _C_CHR
#define _C_ID '@'
#define _C_CLASS '#'
#define _C_SEL ':'
#define _C_CHR 'c'
#define _C_UCHR 'C'
#define _C_SHT 's'
#define _C_USHT 'S'
#define _C_INT 'i'
#define _C_UINT 'I'
#define _C_LNG 'l'
#define _C_ULNG 'L'
#define _C_LNG_LNG 'q'
#define _C_ULNG_LNG 'Q'
#define _C_FLT 'f'
#define _C_DBL 'd'
#define _C_BOOL 'B'
#define _C_VOID 'v'
#define _C_UNDEF '?'
#define _C_PTR '^'
#define _C_CHARPTR '*'
#define _C_STRUCT_B '{'
#define _C_STRUCT_E '}'
#endif
#endif
