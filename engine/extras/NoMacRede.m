// Mensagens HTTP do CFNetwork, que o motor não tem: é com elas que os WebSockets antigos fazem o aperto de mão (Firebase Database).
// Vai em um arquivo próprio da biblioteca: no React Native estas funções já vêm de rn/compat, e aí este fica de fora.
#import <Foundation/Foundation.h>
#import <CoreFoundation/CoreFoundation.h>
#define NOME(n) __asm("_" n)
const CFStringRef nm_http10 NOME("kCFHTTPVersion1_0") = CFSTR("HTTP/1.0");
const CFStringRef nm_http11 NOME("kCFHTTPVersion1_1") = CFSTR("HTTP/1.1");

@interface NoMacMensagem : NSObject { @public NSMutableData *bytes; NSMutableArray<NSString *> *nomes; NSMutableDictionary<NSString *, NSString *> *campos; NSString *primeira; BOOL pronta, pedido; }
@end
@implementation NoMacMensagem
- (instancetype)init {
  if ((self = [super init])) { bytes = [NSMutableData new]; nomes = [NSMutableArray new]; campos = [NSMutableDictionary new]; }
  return self;
}
- (NSString *)nome:(NSString *)k {
  for (NSString *n in nomes) if ([n caseInsensitiveCompare:k] == NSOrderedSame) return n;
  return nil;
}
- (void)poe:(NSString *)v em:(NSString *)k {
  NSString *n = [self nome:k];
  if (!v) { if (n) { [campos removeObjectForKey:n]; [nomes removeObject:n]; } return; }
  if (!n) [nomes addObject:n = [k copy]];
  campos[n] = v;
}
- (void)le {
  if (pronta) return;
  const char *b = bytes.bytes;
  NSUInteger n = bytes.length, fim = 0;
  for (NSUInteger i = 3; i < n && !fim; i++) if (!memcmp(b + i - 3, "\r\n\r\n", 4)) fim = i + 1;
  if (!fim) return;
  NSArray<NSString *> *l = [[[NSString alloc] initWithBytes:b length:fim encoding:NSISOLatin1StringEncoding] componentsSeparatedByString:@"\r\n"];
  primeira = l[0]; pronta = YES;
  for (NSUInteger i = 1; i < l.count; i++) {
    NSRange c = [l[i] rangeOfString:@":"];
    if (c.location == NSNotFound) continue;
    NSString *k = [l[i] substringToIndex:c.location], *v = [[l[i] substringFromIndex:c.location + 1] stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet], *n = [self nome:k];
    [self poe:n ? [NSString stringWithFormat:@"%@, %@", campos[n], v] : v em:k];      // o mesmo campo duas vezes vale por uma lista
  }
  [bytes setData:[bytes subdataWithRange:NSMakeRange(fim, n - fim)]];      // sobra só o corpo
}
@end

CFTypeRef nm_vazia(CFAllocatorRef a, Boolean pedido) NOME("CFHTTPMessageCreateEmpty");
CFTypeRef nm_vazia(CFAllocatorRef a, Boolean pedido) { NoMacMensagem *m = [NoMacMensagem new]; m->pedido = pedido; return CFBridgingRetain(m); }
CFTypeRef nm_pedido(CFAllocatorRef a, NSString *metodo, NSURL *url, NSString *versao) NOME("CFHTTPMessageCreateRequest");
CFTypeRef nm_pedido(CFAllocatorRef a, NSString *metodo, NSURL *url, NSString *versao) {
  NoMacMensagem *m = [NoMacMensagem new];
  NSURLComponents *c = [NSURLComponents componentsWithURL:url resolvingAgainstBaseURL:YES];
  NSString *p = c.percentEncodedPath.length ? c.percentEncodedPath : @"/";
  if (c.percentEncodedQuery) p = [p stringByAppendingFormat:@"?%@", c.percentEncodedQuery];
  m->primeira = [NSString stringWithFormat:@"%@ %@ %@", metodo, p, versao]; m->pronta = m->pedido = YES;
  return CFBridgingRetain(m);
}
CFTypeRef nm_resposta(CFAllocatorRef a, CFIndex codigo, NSString *texto, NSString *versao) NOME("CFHTTPMessageCreateResponse");
CFTypeRef nm_resposta(CFAllocatorRef a, CFIndex codigo, NSString *texto, NSString *versao) {
  NoMacMensagem *m = [NoMacMensagem new];
  m->primeira = [NSString stringWithFormat:@"%@ %ld %@", versao, (long)codigo, texto ?: [NSHTTPURLResponse localizedStringForStatusCode:codigo]]; m->pronta = YES;
  return CFBridgingRetain(m);
}
Boolean nm_soma(NoMacMensagem *m, const UInt8 *b, CFIndex n) NOME("CFHTTPMessageAppendBytes");
Boolean nm_soma(NoMacMensagem *m, const UInt8 *b, CFIndex n) { [m->bytes appendBytes:b length:n]; [m le]; return true; }
Boolean nm_inteira(NoMacMensagem *m) NOME("CFHTTPMessageIsHeaderComplete");
Boolean nm_inteira(NoMacMensagem *m) { return m->pronta; }
Boolean nm_e_pedido(NoMacMensagem *m) NOME("CFHTTPMessageIsRequest");
Boolean nm_e_pedido(NoMacMensagem *m) { return m->pedido; }
CFIndex nm_codigo(NoMacMensagem *m) NOME("CFHTTPMessageGetResponseStatusCode");
CFIndex nm_codigo(NoMacMensagem *m) { NSArray *p = [m->primeira componentsSeparatedByString:@" "]; return !m->pedido && p.count > 1 ? [p[1] integerValue] : 0; }
CFTypeRef nm_linha(NoMacMensagem *m) NOME("CFHTTPMessageCopyResponseStatusLine");
CFTypeRef nm_linha(NoMacMensagem *m) { return m->pedido ? NULL : CFBridgingRetain(m->primeira); }
CFTypeRef nm_metodo(NoMacMensagem *m) NOME("CFHTTPMessageCopyRequestMethod");
CFTypeRef nm_metodo(NoMacMensagem *m) { return m->pedido ? CFBridgingRetain([m->primeira componentsSeparatedByString:@" "].firstObject) : NULL; }
CFTypeRef nm_campo(NoMacMensagem *m, NSString *k) NOME("CFHTTPMessageCopyHeaderFieldValue");
CFTypeRef nm_campo(NoMacMensagem *m, NSString *k) { NSString *n = [m nome:k]; return n ? CFBridgingRetain(m->campos[n]) : NULL; }
CFTypeRef nm_campos(NoMacMensagem *m) NOME("CFHTTPMessageCopyAllHeaderFields");
CFTypeRef nm_campos(NoMacMensagem *m) { return CFBridgingRetain([m->campos copy]); }
void nm_poe(NoMacMensagem *m, NSString *k, NSString *v) NOME("CFHTTPMessageSetHeaderFieldValue");
void nm_poe(NoMacMensagem *m, NSString *k, NSString *v) { [m poe:v em:k]; }
void nm_poe_corpo(NoMacMensagem *m, NSData *d) NOME("CFHTTPMessageSetBody");
void nm_poe_corpo(NoMacMensagem *m, NSData *d) { [m->bytes setData:d]; }
CFTypeRef nm_corpo(NoMacMensagem *m) NOME("CFHTTPMessageCopyBody");
CFTypeRef nm_corpo(NoMacMensagem *m) { return m->pronta && m->bytes.length ? CFBridgingRetain([m->bytes copy]) : NULL; }
CFTypeRef nm_tudo(NoMacMensagem *m) NOME("CFHTTPMessageCopySerializedMessage");
CFTypeRef nm_tudo(NoMacMensagem *m) {
  if (!m->primeira) return NULL;
  NSMutableString *s = [NSMutableString stringWithFormat:@"%@\r\n", m->primeira];
  for (NSString *n in m->nomes) [s appendFormat:@"%@: %@\r\n", n, m->campos[n]];
  [s appendString:@"\r\n"];
  NSMutableData *d = [[s dataUsingEncoding:NSUTF8StringEncoding] mutableCopy];
  [d appendData:m->bytes];
  return CFBridgingRetain(d);
}
