// Entra antes do cabeçalho principal de um pacote em Objective-C quando o Swift o importa: o que os cabeçalhos do iPhone
// trazem junto, e o nome das classes que no motor só existem em Swift (os métodos que as usam ficam de fora do Swift).
#pragma once
#ifndef NS_EXTENSION_UNAVAILABLE
#define NS_EXTENSION_UNAVAILABLE(...)
#endif
#ifndef NS_EXTENSION_UNAVAILABLE_IOS
#define NS_EXTENSION_UNAVAILABLE_IOS(...)
#endif
#include "sys/cdefs.h"
#import <UIKit/UIKit.h>
#import <CoreImage/CoreImage.h>
#import <ImageIO/ImageIO.h>
#import <Security/Security.h>
#import <CoreGraphics/CoreGraphics.h>
// As classes de internet do motor são escritas em Swift. swift_bridge diz ao compilador que o nome em Objective-C e o de lá
// são a mesma coisa, e assim os métodos que as usam aparecem para o Swift.
#define NOMAC_LIGA(ns, swift, mae) __attribute__((swift_bridge("Foundation." swift))) __attribute__((swift_name("NoMac_" #ns))) @interface ns : mae @end
NOMAC_LIGA(NSURLRequest, "URLRequest", NSObject)
NOMAC_LIGA(NSMutableURLRequest, "NSMutableURLRequest", NSURLRequest)
NOMAC_LIGA(NSURLResponse, "URLResponse", NSObject)
NOMAC_LIGA(NSHTTPURLResponse, "HTTPURLResponse", NSURLResponse)
NOMAC_LIGA(NSCachedURLResponse, "CachedURLResponse", NSObject)
NOMAC_LIGA(NSURLCache, "URLCache", NSObject)
NOMAC_LIGA(NSURLCredential, "URLCredential", NSObject)
NOMAC_LIGA(NSURLProtectionSpace, "URLProtectionSpace", NSObject)
NOMAC_LIGA(NSURLAuthenticationChallenge, "URLAuthenticationChallenge", NSObject)
NOMAC_LIGA(NSURLSession, "URLSession", NSObject)
NOMAC_LIGA(NSURLSessionConfiguration, "URLSessionConfiguration", NSObject)
NOMAC_LIGA(NSURLSessionTask, "URLSessionTask", NSObject)
NOMAC_LIGA(NSURLSessionDataTask, "URLSessionDataTask", NSURLSessionTask)
NOMAC_LIGA(NSURLSessionUploadTask, "URLSessionUploadTask", NSURLSessionDataTask)
NOMAC_LIGA(NSURLSessionDownloadTask, "URLSessionDownloadTask", NSURLSessionTask)
NOMAC_LIGA(NSURLSessionTaskMetrics, "URLSessionTaskMetrics", NSObject)
NOMAC_LIGA(NSHTTPCookieStorage, "HTTPCookieStorage", NSObject)
NOMAC_LIGA(NSHTTPCookie, "HTTPCookie", NSObject)
typedef NSInteger NSURLSessionAuthChallengeDisposition, NSURLSessionResponseDisposition;
@class NSOperationQueue, NSOperation;
@protocol NSURLSessionDelegate <NSObject>
@end
@protocol NSURLSessionTaskDelegate <NSURLSessionDelegate>
@end
@protocol NSURLSessionDataDelegate <NSURLSessionTaskDelegate>
@end
// Para o Swift do motor uma fila é um ponteiro; em uma propriedade de Objective-C ela precisa ser um objeto.
#define dispatch_queue_t NSObject *
#define dispatch_queue_attr_t NSObject *
