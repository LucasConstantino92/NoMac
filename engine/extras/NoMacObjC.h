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
#ifndef NS_EXTENSION_UNAVAILABLE
#define NS_EXTENSION_UNAVAILABLE(...)
#endif
#ifndef NS_EXTENSION_UNAVAILABLE_IOS
#define NS_EXTENSION_UNAVAILABLE_IOS(...)
#endif
#include "sys/cdefs.h"
#ifndef LC_ENCRYPTION_INFO_64
#define LC_ENCRYPTION_INFO_64 0x2C
struct encryption_info_command_64 { unsigned int cmd, cmdsize, cryptoff, cryptsize, cryptid, pad; };
#endif
#ifndef LC_ENCRYPTION_INFO
#define LC_ENCRYPTION_INFO 0x21
struct encryption_info_command { unsigned int cmd, cmdsize, cryptoff, cryptsize, cryptid; };
#endif
#ifndef LC_UUID
#define LC_UUID 0x1b
struct uuid_command { unsigned int cmd, cmdsize; unsigned char uuid[16]; };
#endif
#ifndef LC_LOAD_DYLIB
#define LC_LOAD_DYLIB 0xc
#endif
#ifndef LC_VERSION_MIN_IPHONEOS
#define LC_VERSION_MIN_MACOSX 0x24
#define LC_VERSION_MIN_IPHONEOS 0x25
#define LC_VERSION_MIN_WATCHOS 0x30
struct version_min_command { unsigned int cmd, cmdsize, version, sdk; };
#endif
#ifndef LC_BUILD_VERSION
#define LC_BUILD_VERSION 0x32
struct build_version_command { unsigned int cmd, cmdsize, platform, minos, sdk, ntools; };
#endif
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
#ifndef DEPRECATED_MSG_ATTRIBUTE
#define DEPRECATED_MSG_ATTRIBUTE(s) __attribute__((deprecated(s)))
#endif
#ifndef NS_VALID_UNTIL_END_OF_SCOPE
#define NS_VALID_UNTIL_END_OF_SCOPE __attribute__((objc_precise_lifetime))
#endif
#ifndef NSOperationQualityOfServiceUtility
#define NSOperationQualityOfService NSQualityOfService
#define NSOperationQualityOfServiceUserInteractive NSQualityOfServiceUserInteractive
#define NSOperationQualityOfServiceUserInitiated NSQualityOfServiceUserInitiated
#define NSOperationQualityOfServiceUtility NSQualityOfServiceUtility
#define NSOperationQualityOfServiceBackground NSQualityOfServiceBackground
#endif
#ifndef cg_nullable
#define cg_nullable __nullable
#endif
#ifndef cg_nonnull
#define cg_nonnull __nonnull
#endif
#ifndef NSCParameterAssert
#define NSCParameterAssert(c) NSCAssert((c), @"Invalid parameter not satisfying: %s", #c)
#endif
#ifndef __PRAGMA_PUSH_NO_EXTRA_ARG_WARNINGS
#define __PRAGMA_PUSH_NO_EXTRA_ARG_WARNINGS
#define __PRAGMA_POP_NO_EXTRA_ARG_WARNINGS
#endif
#ifndef OS_OBJECT_USE_OBJC_RETAIN_RELEASE
#define OS_OBJECT_USE_OBJC_RETAIN_RELEASE 1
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
// O motor tem por dentro e não declara.
@interface NSURL (NoMacDeclara)
@property (nullable, readonly, copy) NSURL *absoluteURL, *URLByDeletingLastPathComponent;
+ (nullable NSURL *)fileURLWithPathComponents:(NSArray<NSString *> *_Nonnull)partes;
- (BOOL)checkResourceIsReachableAndReturnError:(NSError *_Nullable *_Nullable)erro;
@end
@interface NSCharacterSet (NoMacDeclara)
- (BOOL)isSupersetOfSet:(NSCharacterSet *_Nonnull)outro;
@end
@interface NSDictionary<K, V> (NoMacDeclara)
- (nullable instancetype)initWithContentsOfFile:(NSString *_Nonnull)caminho;
- (nullable instancetype)initWithContentsOfURL:(NSURL *_Nonnull)url;
- (BOOL)writeToURL:(NSURL *_Nonnull)url atomically:(BOOL)junto;
+ (nullable NSDictionary<K, V> *)dictionaryWithContentsOfURL:(NSURL *_Nonnull)url;
@end
@interface NSBundle (NoMacDeclara)
@property (nullable, readonly, copy) NSURL *appStoreReceiptURL;
+ (nullable instancetype)bundleWithURL:(NSURL *_Nonnull)url;
@end
// O motor não tem (NoMacObjC.m).
@interface NSCharacterSet (NoMacExtras)
@property (class, readonly, copy, nonnull) NSCharacterSet *nonBaseCharacterSet;
@end
@interface NSMutableCharacterSet (NoMacExtras)
- (void)formIntersectionWithCharacterSet:(NSCharacterSet *_Nonnull)outro;
- (void)addCharactersInRange:(NSRange)faixa;
- (void)removeCharactersInRange:(NSRange)faixa;
- (void)invert;
@end
@interface NSMutableArray<T> (NoMacExtras)
- (void)sortUsingFunction:(NSInteger (*_Nonnull)(T _Nonnull, T _Nonnull, void *_Nullable))compara context:(nullable void *)contexto;
@end
#include <fcntl.h>
static inline int open_dprotected_np(const char *_Nonnull caminho, int modo, int classe, int opcoes, ...) { return open(caminho, modo, 0644); }
@interface NSAssertionHandler : NSObject
@property (class, readonly, strong, nonnull) NSAssertionHandler *currentHandler;
- (void)handleFailureInMethod:(SEL _Nonnull)metodo object:(id _Nonnull)quem file:(NSString *_Nonnull)arquivo lineNumber:(NSInteger)linha description:(nullable NSString *)texto, ...;
- (void)handleFailureInFunction:(NSString *_Nonnull)funcao file:(NSString *_Nonnull)arquivo lineNumber:(NSInteger)linha description:(nullable NSString *)texto, ...;
@end
@interface NSDate (NoMacExtras)
+ (NSTimeInterval)timeIntervalSinceReferenceDate;
@end
@protocol UIActionSheetDelegate <NSObject>
@end
@interface UIButton (NoMacExtras)
@property (nonatomic) UIEdgeInsets imageEdgeInsets, titleEdgeInsets;      // guardados, sem mexer no desenho
@end
@interface NSBundle (NoMacExtras)
- (nullable instancetype)initWithURL:(NSURL *_Nonnull)url;
- (NSArray<NSString *> *_Nonnull)pathsForResourcesOfType:(nullable NSString *)tipo inDirectory:(nullable NSString *)pasta;
+ (NSArray<NSString *> *_Nonnull)preferredLocalizationsFromArray:(NSArray<NSString *> *_Nonnull)tem forPreferences:(nullable NSArray<NSString *> *)quer;
@end
#import <UserNotifications/UserNotifications.h>
@interface UNCalendarNotificationTrigger (NoMacExtras)
+ (instancetype _Nonnull)triggerWithDateMatchingComponents:(NSDateComponents *_Nonnull)data repeats:(BOOL)repete;
@end
typedef enum : uint16_t { tls_protocol_version_TLSv10 = 0x0301, tls_protocol_version_TLSv11 = 0x0302, tls_protocol_version_TLSv12 = 0x0303, tls_protocol_version_TLSv13 = 0x0304 } tls_protocol_version_t;
// Métodos citados pelo nome em qualquer objeto. As classes de internet do motor não aceitam complemento, então ficam aqui.
@interface NSObject (NoMacExtras)
@property (nonatomic) tls_protocol_version_t TLSMinimumSupportedProtocolVersion;
@end
static inline CFAllocatorRef _Nullable CFAllocatorGetDefault(void) { return kCFAllocatorDefault; }
static inline const uint8_t *_Nullable class_getWeakIvarLayout(Class _Nullable c) { return NULL; }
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
