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
#ifndef FOUNDATION_EXTERN_INLINE
#define FOUNDATION_EXTERN_INLINE FOUNDATION_EXPORT inline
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
@property (nullable, readonly, copy) NSString *password;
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
#ifndef NSAssert1
#define NSAssert1(c, d, a) NSAssert(c, d, a)
#define NSAssert2(c, d, a, b) NSAssert(c, d, a, b)
#define NSAssert3(c, d, a, b, e) NSAssert(c, d, a, b, e)
#define NSAssert4(c, d, a, b, e, f) NSAssert(c, d, a, b, e, f)
#endif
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
void nomac_junta(Class _Nonnull de, NSString *_Nonnull para);      // ver categorias(), em extras.py
// A ordem dos bytes (Endian.h). Aqui o processador guarda o menor primeiro.
#ifndef EndianU16_BtoN
#define EndianU16_BtoN(x) __builtin_bswap16(x)
#define EndianU16_NtoB(x) __builtin_bswap16(x)
#define EndianU32_BtoN(x) __builtin_bswap32(x)
#define EndianU32_NtoB(x) __builtin_bswap32(x)
#define EndianU64_BtoN(x) __builtin_bswap64(x)
#define EndianU64_NtoB(x) __builtin_bswap64(x)
#define EndianU16_LtoN(x) (x)
#define EndianU16_NtoL(x) (x)
#define EndianU32_LtoN(x) (x)
#define EndianU32_NtoL(x) (x)
#define EndianU64_LtoN(x) (x)
#define EndianU64_NtoL(x) (x)
#endif
#include <CFNetwork/CFNetwork.h>
// Mensagens HTTP do CFNetwork (NoMacRede.m).
#ifdef __cplusplus
extern "C" {
#endif
typedef struct __CFHTTPMessage *CFHTTPMessageRef;
extern const CFStringRef _Nonnull kCFHTTPVersion1_0, kCFHTTPVersion1_1;
CFHTTPMessageRef _Nonnull CFHTTPMessageCreateEmpty(CFAllocatorRef _Nullable a, Boolean pedido) CF_RETURNS_RETAINED;
CFHTTPMessageRef _Nonnull CFHTTPMessageCreateRequest(CFAllocatorRef _Nullable a, CFStringRef _Nonnull metodo, CFURLRef _Nonnull url, CFStringRef _Nonnull versao) CF_RETURNS_RETAINED;
CFHTTPMessageRef _Nonnull CFHTTPMessageCreateResponse(CFAllocatorRef _Nullable a, CFIndex codigo, CFStringRef _Nullable texto, CFStringRef _Nonnull versao) CF_RETURNS_RETAINED;
Boolean CFHTTPMessageAppendBytes(CFHTTPMessageRef _Nonnull m, const UInt8 *_Nonnull b, CFIndex n);
Boolean CFHTTPMessageIsHeaderComplete(CFHTTPMessageRef _Nonnull m);
Boolean CFHTTPMessageIsRequest(CFHTTPMessageRef _Nonnull m);
CFIndex CFHTTPMessageGetResponseStatusCode(CFHTTPMessageRef _Nonnull m);
CFStringRef _Nullable CFHTTPMessageCopyResponseStatusLine(CFHTTPMessageRef _Nonnull m) CF_RETURNS_RETAINED;
CFStringRef _Nullable CFHTTPMessageCopyRequestMethod(CFHTTPMessageRef _Nonnull m) CF_RETURNS_RETAINED;
CFStringRef _Nullable CFHTTPMessageCopyHeaderFieldValue(CFHTTPMessageRef _Nonnull m, CFStringRef _Nonnull nome) CF_RETURNS_RETAINED;
CFDictionaryRef _Nullable CFHTTPMessageCopyAllHeaderFields(CFHTTPMessageRef _Nonnull m) CF_RETURNS_RETAINED;
void CFHTTPMessageSetHeaderFieldValue(CFHTTPMessageRef _Nonnull m, CFStringRef _Nonnull nome, CFStringRef _Nullable valor);
void CFHTTPMessageSetBody(CFHTTPMessageRef _Nonnull m, CFDataRef _Nonnull corpo);
CFDataRef _Nullable CFHTTPMessageCopyBody(CFHTTPMessageRef _Nonnull m) CF_RETURNS_RETAINED;
CFDataRef _Nullable CFHTTPMessageCopySerializedMessage(CFHTTPMessageRef _Nonnull m) CF_RETURNS_RETAINED;
#ifdef __cplusplus
}
#endif
static inline CFAllocatorRef _Nullable CFAllocatorGetDefault(void) { return kCFAllocatorDefault; }
static inline const uint8_t *_Nullable class_getWeakIvarLayout(Class _Nullable c) { return NULL; }
// Existem no motor, mas só o Swift as enxerga.
@interface DCDevice : NSObject
@end
@interface DCAppAttestService : NSObject
@end
@interface NSURLSessionTaskMetrics : NSObject
@end
@protocol NoMacURLSessionMetrics <NSObject>
@optional
- (void)URLSession:(NSURLSession *_Nonnull)session task:(NSURLSessionTask *_Nonnull)task didFinishCollectingMetrics:(NSURLSessionTaskMetrics *_Nonnull)metrics;
@end
@interface NSOperation (NoMacExtras) <NoMacURLSessionMetrics>
@end
#endif
