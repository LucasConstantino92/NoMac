// Entra antes do cabeçalho principal de um pacote em Objective-C quando o Swift o importa: o que os cabeçalhos do iPhone
// trazem junto, e o nome das classes que no motor só existem em Swift (os métodos que as usam ficam de fora do Swift).
#pragma once
#import <UIKit/UIKit.h>
#import <CoreImage/CoreImage.h>
#import <ImageIO/ImageIO.h>
#import <Security/Security.h>
#import <CoreGraphics/CoreGraphics.h>
@class NSURLRequest, NSMutableURLRequest, NSURLResponse, NSHTTPURLResponse, NSCachedURLResponse, NSURLCache, NSURLCredential, NSURLProtectionSpace, NSURLAuthenticationChallenge;
@class NSURLSession, NSURLSessionConfiguration, NSURLSessionTask, NSURLSessionDataTask, NSURLSessionDownloadTask, NSURLSessionUploadTask, NSURLSessionTaskMetrics;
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
