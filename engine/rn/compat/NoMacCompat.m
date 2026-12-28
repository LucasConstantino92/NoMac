// NoMacCompat: o que os binarios prontos do React Native usam da Apple e o motor ainda nao tem.
#import <Foundation/Foundation.h>
#import <objc/runtime.h>
#import <CoreText/CoreText.h>
#import <objc/message.h>
#include <stdlib.h>
#include <string.h>
#include <stdio.h>
#include <errno.h>
#include <unistd.h>
#include <pthread.h>
#include <signal.h>
#include <dlfcn.h>
struct iovec { void *iov_base; size_t iov_len; };

#import "nomac-prefix.h"
#define CSTR(n, v) __attribute__((visibility("default"))) NSString *const n = v;
#define SYM(n) __asm__(n) __attribute__((visibility("default")))

#pragma mark Foundation
@implementation NSAssertionHandler
+ (NSAssertionHandler *)currentHandler { static NSAssertionHandler *h; static dispatch_once_t t; dispatch_once(&t, ^{ h = [self new]; }); return h; }
static void nm_fail(NSString *onde, NSString *f, NSInteger l, NSString *m) {
  NSLog(@"*** Assertion failure in %@, %@:%ld: %@", onde, f, (long)l, m);
  [[NSException exceptionWithName:@"NSInternalInconsistencyException" reason:m userInfo:nil] raise];
}
- (void)handleFailureInMethod:(SEL)s object:(id)o file:(NSString *)f lineNumber:(NSInteger)l description:(NSString *)d, ... {
  va_list a; va_start(a, d); NSString *m = d ? [[NSString alloc] initWithFormat:d arguments:a] : @""; va_end(a); nm_fail(NSStringFromSelector(s), f, l, m);
}
- (void)handleFailureInFunction:(NSString *)n file:(NSString *)f lineNumber:(NSInteger)l description:(NSString *)d, ... {
  va_list a; va_start(a, d); NSString *m = d ? [[NSString alloc] initWithFormat:d arguments:a] : @""; va_end(a); nm_fail(n, f, l, m);
}
@end
@interface NSURLSessionWebSocketMessage : NSObject
@property (readonly) NSInteger type; @property (readonly, copy) NSData *data; @property (readonly, copy) NSString *string;
@end
@implementation NSURLSessionWebSocketMessage
- (instancetype)initWithData:(NSData *)d { if ((self = [super init])) { _data = [d copy]; _type = 0; } return self; }
- (instancetype)initWithString:(NSString *)s { if ((self = [super init])) { _string = [s copy]; _type = 1; } return self; }
@end
CSTR(UIApplicationDidChangeStatusBarFrameNotification, @"UIApplicationDidChangeStatusBarFrameNotification")
CSTR(UIApplicationWillChangeStatusBarFrameNotification, @"UIApplicationWillChangeStatusBarFrameNotification")
CSTR(UIApplicationStatusBarFrameUserInfoKey, @"UIApplicationStatusBarFrameUserInfoKey")
CSTR(nm_fontsChanged, @"CTFontManagerFontChangedNotification")
extern NSString *const nm_a SYM("_kCTFontManagerRegisteredFontsChangedNotification"); NSString *const nm_a = @"CTFontManagerFontChangedNotification";
extern NSString *const nm_b SYM("_kCTFontVariationAttribute"); NSString *const nm_b = @"NSCTFontVariationAttribute";
extern NSString *const nm_c SYM("_kUTTypeFlatRTFD"); NSString *const nm_c = @"com.apple.flat-rtfd";
CSTR(NSStreamSOCKSProxyHostKey, @"SOCKSProxyHost") CSTR(NSStreamSOCKSProxyPortKey, @"SOCKSProxyPort")
CSTR(NSStreamSOCKSProxyUserKey, @"SOCKSUser") CSTR(NSStreamSOCKSProxyPasswordKey, @"SOCKSPassword")
float nm_drag(void) SYM("_UIAnimationDragCoefficient"); float nm_drag(void) { return 1; }

#pragma mark CoreFoundation
typedef struct { long location, length; } NMRange;
extern const void *nm_null SYM("_kCFNull"); const void *nm_null;
__attribute__((constructor)) static void nm_init(void) { nm_null = (__bridge_retained const void *)[NSNull null]; }
NMRange nm_find(NSString *s, NSString *f, unsigned long o) SYM("_CFStringFind");
NMRange nm_find(NSString *s, NSString *f, unsigned long o) { NSRange r = [s rangeOfString:f options:(NSStringCompareOptions)o]; return r.location == NSNotFound ? (NMRange){-1, 0} : (NMRange){(long)r.location, (long)r.length}; }
unsigned nm_iana(NSString *n) SYM("_CFStringConvertIANACharSetNameToEncoding");
unsigned nm_iana(NSString *n) {
  NSDictionary *m = @{@"utf-8": @0x08000100, @"utf8": @0x08000100, @"iso-8859-1": @0x0201, @"us-ascii": @0x0600, @"windows-1252": @0x0500, @"utf-16": @0x0100};
  NSNumber *v = m[n.lowercaseString]; return v ? v.unsignedIntValue : 0xffffffffU;
}
void nm_app(NSMutableString *s, const unichar *c, long n) SYM("_CFStringAppendCharacters"); void nm_app(NSMutableString *s, const unichar *c, long n) { [s appendString:[NSString stringWithCharacters:c length:n]]; }
void nm_low(NSMutableString *s, const void *l) SYM("_CFStringLowercase"); void nm_low(NSMutableString *s, const void *l) { [s setString:s.lowercaseString]; }
void nm_up(NSMutableString *s, const void *l) SYM("_CFStringUppercase"); void nm_up(NSMutableString *s, const void *l) { [s setString:s.uppercaseString]; }
void nm_norm(NSMutableString *s, long f) SYM("_CFStringNormalize");
void nm_norm(NSMutableString *s, long f) { [s setString:f == 0 ? s.decomposedStringWithCanonicalMapping : f == 1 ? s.decomposedStringWithCompatibilityMapping : f == 2 ? s.precomposedStringWithCanonicalMapping : s.precomposedStringWithCompatibilityMapping]; }
void *nm_cert(void *t, long i) SYM("_SecTrustGetCertificateAtIndex"); void *nm_cert(void *t, long i) { return 0; }

#pragma mark CFNetwork (mensagens HTTP: usado pelo WebSocket do Metro)
@interface NMHTTPMessage : NSObject { @public NSMutableData *raw; NSMutableArray *names; NSMutableDictionary *headers; NSString *first; BOOL done; NSUInteger bodyAt; }
@end
@implementation NMHTTPMessage
- (instancetype)init { if ((self = [super init])) { raw = [NSMutableData new]; names = [NSMutableArray new]; headers = [NSMutableDictionary new]; } return self; }
- (void)set:(NSString *)v for:(NSString *)k { for (NSString *n in names.copy) if ([n caseInsensitiveCompare:k] == NSOrderedSame) { headers[n] = v; if (!v) [names removeObject:n]; return; } if (v) { [names addObject:k]; headers[k] = v; } }
- (NSString *)get:(NSString *)k { for (NSString *n in names) if ([n caseInsensitiveCompare:k] == NSOrderedSame) return headers[n]; return nil; }
- (void)parse {
  if (done) return; const char *b = raw.bytes; NSUInteger n = raw.length, e = 0;
  for (NSUInteger i = 3; i < n; i++) if (!memcmp(b + i - 3, "\r\n\r\n", 4)) { e = i + 1; break; }
  if (!e) return;
  NSString *t = [[NSString alloc] initWithBytes:b length:e encoding:NSISOLatin1StringEncoding]; NSArray *ls = [t componentsSeparatedByString:@"\r\n"];
  first = ls[0]; done = YES; bodyAt = e;
  for (NSUInteger i = 1; i < ls.count; i++) { NSRange c = [ls[i] rangeOfString:@":"]; if (c.location == NSNotFound) continue;
    [self set:[[ls[i] substringFromIndex:c.location + 1] stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet] for:[ls[i] substringToIndex:c.location]]; }
}
@end
CSTR(nm_unused, @"") extern NSString *const nm_h11 SYM("_kCFHTTPVersion1_1"); NSString *const nm_h11 = @"HTTP/1.1";
void *nm_mk(void *a, unsigned char req) SYM("_CFHTTPMessageCreateEmpty"); void *nm_mk(void *a, unsigned char req) { return (__bridge_retained void *)[NMHTTPMessage new]; }
void *nm_mkr(void *a, NSString *m, NSURL *u, NSString *v) SYM("_CFHTTPMessageCreateRequest");
void *nm_mkr(void *a, NSString *m, NSURL *u, NSString *v) { NMHTTPMessage *x = [NMHTTPMessage new]; NSString *p = u.path.length ? u.path : @"/"; if (u.query) p = [p stringByAppendingFormat:@"?%@", u.query]; x->first = [NSString stringWithFormat:@"%@ %@ %@", m, p, v]; x->done = YES; return (__bridge_retained void *)x; }
unsigned char nm_ab(NMHTTPMessage *m, const void *b, long n) SYM("_CFHTTPMessageAppendBytes"); unsigned char nm_ab(NMHTTPMessage *m, const void *b, long n) { [m->raw appendBytes:b length:n]; [m parse]; return 1; }
unsigned char nm_hc(NMHTTPMessage *m) SYM("_CFHTTPMessageIsHeaderComplete"); unsigned char nm_hc(NMHTTPMessage *m) { return m->done; }
long nm_sc(NMHTTPMessage *m) SYM("_CFHTTPMessageGetResponseStatusCode"); long nm_sc(NMHTTPMessage *m) { NSArray *p = [m->first componentsSeparatedByString:@" "]; return p.count > 1 ? [p[1] integerValue] : 0; }
void *nm_gh(NMHTTPMessage *m, NSString *k) SYM("_CFHTTPMessageCopyHeaderFieldValue"); void *nm_gh(NMHTTPMessage *m, NSString *k) { return (__bridge_retained void *)[m get:k]; }
void *nm_ah(NMHTTPMessage *m) SYM("_CFHTTPMessageCopyAllHeaderFields"); void *nm_ah(NMHTTPMessage *m) { return (__bridge_retained void *)[m->headers copy]; }
void nm_sh(NMHTTPMessage *m, NSString *k, NSString *v) SYM("_CFHTTPMessageSetHeaderFieldValue"); void nm_sh(NMHTTPMessage *m, NSString *k, NSString *v) { [m set:v for:k]; }
void *nm_se(NMHTTPMessage *m) SYM("_CFHTTPMessageCopySerializedMessage");
void *nm_se(NMHTTPMessage *m) { NSMutableString *s = [NSMutableString stringWithFormat:@"%@\r\n", m->first]; for (NSString *n in m->names) [s appendFormat:@"%@: %@\r\n", n, m->headers[n]]; [s appendString:@"\r\n"]; return (__bridge_retained void *)[s dataUsingEncoding:NSUTF8StringEncoding]; }
void *nm_p0(void) SYM("_CFNetworkCopySystemProxySettings"); void *nm_p0(void) { return (__bridge_retained void *)@{}; }
void *nm_p1(void *u, void *d) SYM("_CFNetworkCopyProxiesForURL"); void *nm_p1(void *u, void *d) { return (__bridge_retained void *)@[@{@"kCFProxyTypeKey": @"kCFProxyTypeNone"}]; }
void *nm_p2(void *s, void *u, void *e) SYM("_CFNetworkCopyProxiesForAutoConfigurationScript"); void *nm_p2(void *s, void *u, void *e) { return (__bridge_retained void *)@[]; }
#define K(n) CSTR(n, @#n)
K(kCFProxyAutoConfigurationJavaScriptKey) K(kCFProxyAutoConfigurationURLKey) K(kCFProxyHostNameKey) K(kCFProxyPasswordKey) K(kCFProxyPortNumberKey) K(kCFProxyTypeAutoConfigurationJavaScript)
K(kCFProxyTypeAutoConfigurationURL) K(kCFProxyTypeHTTP) K(kCFProxyTypeHTTPS) K(kCFProxyTypeKey) K(kCFProxyTypeSOCKS) K(kCFProxyUsernameKey)

#pragma mark libdispatch
static char nm_flag;
void *nm_bc(unsigned long f, dispatch_block_t b) SYM("_dispatch_block_create");
void *nm_bc(unsigned long f, dispatch_block_t b) { NSMutableArray *off = [NSMutableArray new]; dispatch_block_t w = [^{ if (!off.count) b(); } copy]; objc_setAssociatedObject(w, &nm_flag, off, OBJC_ASSOCIATION_RETAIN); return (__bridge_retained void *)w; }
void nm_bx(id b) SYM("_dispatch_block_cancel"); void nm_bx(id b) { [(NSMutableArray *)objc_getAssociatedObject(b, &nm_flag) addObject:@1]; }
// A fila atual fica numa variável por linha de execução que o motor não expõe; dispatch_queue_get_label(NULL) a lê logo no início (lea rdi, [rip+x]).
// Sem a resposta certa todo fetch do React Native caía em "must be called on request queue". Se o código do motor mudar, vale a resposta aproximada.
void *nm_cq(void) SYM("_dispatch_get_current_queue"); void *nm_cq(void) {
#if defined(__x86_64__)
  const unsigned char *f = (const unsigned char *)(void *)dispatch_queue_get_label;
  if (f[9] == 0x48 && f[10] == 0x8d && f[11] == 0x3d && f[16] == 0xff && f[17] == 0x17) {
    int d; memcpy(&d, f + 12, 4); void **v = (void **)(f + 16 + d); void *q = *((void **(*)(void *))v[0])(v); if (q) return q;
  }
#endif
  return (__bridge void *)([NSThread isMainThread] ? dispatch_get_main_queue() : dispatch_get_global_queue(0, 0));
}

#pragma mark libSystem
void *nm_mc(void *d, const void *s, size_t n, size_t m) SYM("___memcpy_chk"); void *nm_mc(void *d, const void *s, size_t n, size_t m) { return memcpy(d, s, n); }
void *nm_mm(void *d, const void *s, size_t n, size_t m) SYM("___memmove_chk"); void *nm_mm(void *d, const void *s, size_t n, size_t m) { return memmove(d, s, n); }
int nm_sw(int c, FILE *f) SYM("___swbuf"); int nm_sw(int c, FILE *f) { return fputc(c, f); }
int nm_fc(int f, int m) SYM("_fchmod"); int nm_fc(int f, int m) { return 0; }
void *nm_po(const char *c, const char *m) SYM("_popen"); void *nm_po(const char *c, const char *m) { errno = ENOSYS; return 0; }
int nm_pc(void *f) SYM("_pclose"); int nm_pc(void *f) { return -1; }
long nm_rv(int f, const struct iovec *v, int n) SYM("_readv"); long nm_rv(int f, const struct iovec *v, int n) { long t = 0; for (int i = 0; i < n; i++) { long r = read(f, v[i].iov_base, v[i].iov_len); if (r < 0) return t ? t : r; t += r; if ((size_t)r < v[i].iov_len) break; } return t; }
long nm_wv(int f, const struct iovec *v, int n) SYM("_writev"); long nm_wv(int f, const struct iovec *v, int n) { long t = 0; for (int i = 0; i < n; i++) { long r = write(f, v[i].iov_base, v[i].iov_len); if (r < 0) return t ? t : r; t += r; if ((size_t)r < v[i].iov_len) break; } return t; }
long nm_rm(int s, void *m, int f) SYM("_recvmsg"); long nm_rm(int s, void *m, int f) { errno = ENOTSUP; return -1; }
long nm_sm(int s, const void *m, int f) SYM("_sendmsg"); long nm_sm(int s, const void *m, int f) { errno = ENOTSUP; return -1; }
extern const int nm_ne SYM("_sys_nerr"); const int nm_ne = 107;
long nm_sy(long n, ...) SYM("_syscall"); long nm_sy(long n, ...) { errno = ENOSYS; return -1; }
void nm_zs(void *z, void *s) SYM("_malloc_zone_statistics"); void nm_zs(void *z, void *s) { memset(s, 0, 32); }
int nm_gn(void *t, char *b, size_t n) SYM("_pthread_getname_np"); int nm_gn(void *t, char *b, size_t n) { if (n) b[0] = 0; return 0; }
int nm_pk(void *t, int s) SYM("_pthread_kill"); int nm_pk(void *t, int s) { return 0; }
void *nm_so(const char *n, int o, ...) SYM("_sem_open"); void *nm_so(const char *n, int o, ...) { return (__bridge_retained void *)dispatch_semaphore_create(0); }
int nm_sp(void *s) SYM("_sem_post"); int nm_sp(void *s) { dispatch_semaphore_signal((__bridge dispatch_semaphore_t)s); return 0; }
int nm_swt(void *s) SYM("_sem_wait"); int nm_swt(void *s) { return dispatch_semaphore_wait((__bridge dispatch_semaphore_t)s, DISPATCH_TIME_FOREVER) ? -1 : 0; }
int nm_scl(void *s) SYM("_sem_close"); int nm_scl(void *s) { return 0; }
int nm_su(const char *n) SYM("_sem_unlink"); int nm_su(const char *n) { return 0; }
__asm__(".text\n.globl __setjmp\n.globl _setjmp\n__setjmp:\n_setjmp:\nmovq (%rsp), %rdx\nleaq 8(%rsp), %rcx\nmovq %rbx, 0(%rdi)\nmovq %rbp, 8(%rdi)\nmovq %r12, 16(%rdi)\nmovq %r13, 24(%rdi)\nmovq %r14, 32(%rdi)\nmovq %r15, 40(%rdi)\nmovq %rcx, 48(%rdi)\nmovq %rdx, 56(%rdi)\nxorl %eax, %eax\nret\n.globl __longjmp\n.globl _longjmp\n__longjmp:\n_longjmp:\nmovl %esi, %eax\ntestl %eax, %eax\njne 1f\nincl %eax\n1:\nmovq 0(%rdi), %rbx\nmovq 8(%rdi), %rbp\nmovq 16(%rdi), %r12\nmovq 24(%rdi), %r13\nmovq 32(%rdi), %r14\nmovq 40(%rdi), %r15\nmovq 48(%rdi), %rsp\njmpq *56(%rdi)\n");

#pragma mark libc++ e Swift
void nm_r1(void *t, const void *s) SYM("__ZNSt3__113random_deviceC1ERKNS_12basic_stringIcNS_11char_traitsIcEENS_9allocatorIcEEEE"); void nm_r1(void *t, const void *s) {}
void nm_r2(void *t) SYM("__ZNSt3__113random_deviceD1Ev"); void nm_r2(void *t) {}
unsigned nm_r3(void *t) SYM("__ZNSt3__113random_deviceclEv"); unsigned nm_r3(void *t) { return arc4random(); }
extern long nm_np[2] SYM("__ZNSt3__18numpunctIwE2idE"); long nm_np[2];
typedef struct { long a, b, c; } NMVer;
NMVer nm_ver(void) SYM("__swift_stdlib_operatingSystemVersion"); NMVer nm_ver(void) { NSOperatingSystemVersion v = NSProcessInfo.processInfo.operatingSystemVersion; return (NMVer){v.majorVersion, v.minorVersion, v.patchVersion}; }

#pragma mark Construtores C++ dos ivars (.cxx_construct)
// O motor chama .cxx_destruct mas nunca .cxx_construct; sem isto mutex, std::vector etc. nascem zerados.
#define NM_N 4096
static struct { Class c; int n; IMP f[6]; } nm_cc[NM_N];
static pthread_mutex_t nm_cm = PTHREAD_MUTEX_INITIALIZER;
static SEL nm_ctor;
static id (*nm_orig)(Class, SEL, void *);
static void nm_late(void);
static void nm_build(id o, Class c) {
  unsigned h = (unsigned)(((uintptr_t)c >> 4) * 2654435761u) % NM_N; IMP f[6]; int n;
  pthread_mutex_lock(&nm_cm);
  if (nm_cc[h].c != c) {
    nm_late(); n = 0; for (Class k = c; k && n < 6; k = class_getSuperclass(k)) { Method m = class_getInstanceMethod(k, nm_ctor); if (!m) break;
      Class s = class_getSuperclass(k); if (!s || class_getInstanceMethod(s, nm_ctor) != m) f[n++] = method_getImplementation(m); }
    nm_cc[h].c = c; nm_cc[h].n = n; memcpy(nm_cc[h].f, f, sizeof f);
  } else { n = nm_cc[h].n; if (n) memcpy(f, nm_cc[h].f, sizeof f); }
  pthread_mutex_unlock(&nm_cm);
  while (n--) ((void (*)(__unsafe_unretained id, SEL))f[n])(o, nm_ctor);
}
static void *nm_awz(Class c, SEL s, void *z) { void *(*g)(Class, SEL, void *) = (void *)nm_orig; void *o = g(c, s, z); if (o) nm_build((__bridge id)o, c); return o; }
__attribute__((constructor)) static void nm_hook(void) {
  nm_ctor = sel_registerName(".cxx_construct");
  Method z = class_getClassMethod([NSObject class], sel_registerName("allocWithZone:"));
  nm_orig = (void *)method_getImplementation(z); method_setImplementation(z, (IMP)nm_awz);
}

#pragma mark Barreiras do libdispatch
// O motor trata dispatch_barrier_* como dispatch_async comum. Fila concorrente vira serial: a barreira passa a valer.
// plan.py troca _dispatch_queue_create por _nmspatch_queue_create nos binarios do app (mesmo tamanho).
void *nm_qc(const char *l, void *a) SYM("_nmspatch_queue_create");
void *nm_qc(const char *l, void *a) {
  dispatch_queue_attr_t at = (__bridge dispatch_queue_attr_t)a; if (a && a == (__bridge void *)DISPATCH_QUEUE_CONCURRENT) at = DISPATCH_QUEUE_SERIAL;
  return (__bridge_retained void *)dispatch_queue_create(l, at);
}

#pragma mark NSMapTable com chaves que nao sao objetos (inteiros e ponteiros)
@interface NMBox : NSObject { @public id s; __weak id w; } @end
@implementation NMBox @end
@interface NMIntMap : NSMapTable { NSMutableDictionary<NSNumber *, NMBox *> *m; BOOL weakV; NSPointerFunctionsOptions ko, vo; } @end
#define KEY(k) @((unsigned long)(__bridge void *)(k))
@implementation NMIntMap
- (instancetype)initK:(NSPointerFunctionsOptions)k v:(NSPointerFunctionsOptions)v { if ((self = [super init])) { m = [NSMutableDictionary new]; ko = k; vo = v; weakV = (v & 0xff) == NSPointerFunctionsWeakMemory; } return self; }
- (id)objectForKey:(__unsafe_unretained id)k { NMBox *b = m[KEY(k)]; return b ? (weakV ? b->w : b->s) : nil; }
- (void)setObject:(id)o forKey:(__unsafe_unretained id)k { if (!o) { [m removeObjectForKey:KEY(k)]; return; } NMBox *b = [NMBox new]; if (weakV) b->w = o; else b->s = o; m[KEY(k)] = b; }
- (void)removeObjectForKey:(__unsafe_unretained id)k { [m removeObjectForKey:KEY(k)]; }
- (void)removeAllObjects { [m removeAllObjects]; }
- (void)sweep { if (weakV) for (NSNumber *n in m.allKeys) if (!m[n]->w) [m removeObjectForKey:n]; }
- (NSUInteger)count { [self sweep]; return m.count; }
- (NSEnumerator *)objectEnumerator { NSMutableArray *a = [NSMutableArray new]; for (NMBox *b in m.allValues) { id o = weakV ? b->w : b->s; if (o) [a addObject:o]; } return a.objectEnumerator; }
- (NSDictionary *)dictionaryRepresentation { NSMutableDictionary *d = [NSMutableDictionary new]; for (NSNumber *n in m) { NMBox *b = m[n]; id o = weakV ? b->w : b->s; if (o) d[n] = o; } return d; }
- (NSUInteger)countByEnumeratingWithState:(NSFastEnumerationState *)st objects:(__unsafe_unretained id *)buf count:(NSUInteger)len {
  static unsigned long zero; if (st->state == 0) { [self sweep]; objc_setAssociatedObject(self, &nm_flag, m.allKeys, OBJC_ASSOCIATION_RETAIN); }
  NSArray *a = objc_getAssociatedObject(self, &nm_flag); NSUInteger i = st->state, n = 0; for (; i < a.count && n < len; i++, n++) ((unsigned long *)(void *)buf)[n] = [a[i] unsignedLongValue];
  st->state = i; st->itemsPtr = buf; st->mutationsPtr = &zero; return n; }
- (id)copyWithZone:(NSZone *)z { NMIntMap *c = [[NMIntMap alloc] initK:ko v:vo]; [c->m addEntriesFromDictionary:m]; return c; }
@end
static BOOL nm_opaque(NSUInteger o) { NSUInteger mem = o & 0xff, per = o & 0xff00; return (mem >= 2 && mem <= 4) || per == (5 << 8); }
static id (*nm_mt)(id, SEL, NSUInteger, NSUInteger, NSUInteger);
static void *nm_mti(void *self, SEL s, NSUInteger k, NSUInteger v, NSUInteger c) {
  if (nm_opaque(k)) return (__bridge_retained void *)[[NMIntMap alloc] initK:k v:v];
  return ((void *(*)(void *, SEL, NSUInteger, NSUInteger, NSUInteger))(void *)nm_mt)(self, s, k, v, c);
}
__attribute__((constructor)) static void nm_hook2(void) {
  Method i = class_getInstanceMethod([NSMapTable class], @selector(initWithKeyOptions:valueOptions:capacity:)); nm_mt = (void *)method_getImplementation(i); method_setImplementation(i, (IMP)nm_mti);
}

#pragma mark CADisplayLink fora da thread principal
@interface CADisplayLink (NoMac)

- (void)_isim_fire:(double)now;
@end
extern double CACurrentMediaTime(void);
@interface NMLinkTimer : NSObject { @public __weak CADisplayLink *l; __weak NSTimer *t; } @end
@implementation NMLinkTimer
- (void)tick:(NSTimer *)x { CADisplayLink *k = l; if (!k) [x invalidate]; else if (!k.paused) [k _isim_fire:CACurrentMediaTime()]; }
@end
static char nm_lt;
static void (*nm_add)(id, SEL, id, id), (*nm_inv)(id, SEL);
static void nm_addl(CADisplayLink *self, SEL s, NSRunLoop *rl, NSString *mode) {
  if (rl == NSRunLoop.mainRunLoop) { nm_add(self, s, rl, mode); return; }
  if (objc_getAssociatedObject(self, &nm_lt)) return;
  NMLinkTimer *h = [NMLinkTimer new]; h->l = self; NSTimer *t = [NSTimer timerWithTimeInterval:1.0 / 60 target:h selector:@selector(tick:) userInfo:nil repeats:YES]; h->t = t;
  objc_setAssociatedObject(self, &nm_lt, t, OBJC_ASSOCIATION_RETAIN); [rl addTimer:t forMode:mode];
}
static void nm_invl(CADisplayLink *self, SEL s) { NSTimer *t = objc_getAssociatedObject(self, &nm_lt); if (t) { [t invalidate]; objc_setAssociatedObject(self, &nm_lt, nil, OBJC_ASSOCIATION_RETAIN); } nm_inv(self, s); }
__attribute__((constructor)) static void nm_hook3(void) {
  Class c = NSClassFromString(@"CADisplayLink"); Method a = class_getInstanceMethod(c, sel_registerName("addToRunLoop:forMode:")), i = class_getInstanceMethod(c, sel_registerName("invalidate"));
  nm_add = (void *)method_getImplementation(a); method_setImplementation(a, (IMP)nm_addl); nm_inv = (void *)method_getImplementation(i); method_setImplementation(i, (IMP)nm_invl);
}

#pragma mark NSObject
@implementation NSObject (NoMac)
- (Class)classForCoder { return [self class]; }
@end
@implementation NSDictionary (NoMac)
- (Class)classForCoder { return [self isKindOfClass:[NSMutableDictionary class]] ? [NSMutableDictionary class] : [NSDictionary class]; }
@end
@implementation NSArray (NoMac)
- (Class)classForCoder { return [self isKindOfClass:[NSMutableArray class]] ? [NSMutableArray class] : [NSArray class]; }
@end
@implementation NSString (NoMac)
- (Class)classForCoder { return [self isKindOfClass:[NSMutableString class]] ? [NSMutableString class] : [NSString class]; }
@end

#pragma mark Classes do proprio React Native
// _RCTTypedModuleConstants embrulha um NSDictionary; o motor le os campos internos do embrulho, que estao vazios.
static void *nm_same(Class c, SEL s, NSDictionary *d) { return (__bridge_retained void *)d; }
static void nm_late(void) {
  static BOOL ok; if (ok) return; Class c = objc_getClass("_RCTTypedModuleConstants"); if (!c) return; ok = YES;
  Method m = class_getClassMethod(c, sel_registerName("newWithUnsafeDictionary:")); if (m) method_setImplementation(m, (IMP)nm_same);
}

@implementation NSSet (NoMac)
+ (instancetype)setWithSet:(NSSet *)s { return [[self alloc] initWithArray:s.allObjects]; }
@end

#pragma mark UIKit e NSBundle

@implementation NSBundle (NoMac)
+ (instancetype)bundleWithURL:(NSURL *)u { return u.path ? [self bundleWithPath:u.path] : nil; }
@end
typedef struct { double x, y, w, h; } NMRect;
static NMRect nm_sbf(id app, SEL s) { return (NMRect){0, 0, 402, 62}; }
__attribute__((constructor)) static void nm_hook4(void) { Class c = objc_getClass("UIApplication"); if (c) class_addMethod(c, sel_registerName("statusBarFrame"), (IMP)nm_sbf, "{CGRect={CGPoint=dd}{CGSize=dd}}@:"); }

#pragma mark classes criadas em tempo de execucao a partir de classes Swift
// Como o alloc_class_for_subclass da Apple: a subclasse leva uma copia dos metadados Swift da superclasse
// (vtable, tamanhos, descritor). O motor so faz isso com subclasses que ja vem no binario.
struct nm_cls { struct nm_cls *isa, *sup; void *cache; void **rt; uintptr_t data; };
#define NM_F(c, o) (*(uint32_t *)((char *)(c) + (o)))
Class nmjc_allocateClassPair(Class sup, const char *name, size_t extra) {
    struct nm_cls *c = (__bridge void *)((Class (*)(Class, const char *, size_t))dlsym((void *)-2, "objc_allocateClassPair"))(sup, name, extra), *s = (__bridge void *)sup;
    if (!c || !s || !(s->data & 3)) return (__bridge Class)(void *)c;
    uint32_t size = NM_F(s, 56), ap = NM_F(s, 60);
    if (size < 80 || ap >= size || ap > 64) return (__bridge Class)(void *)c;
    char *b = malloc(size + extra); memcpy(b, (char *)s - ap, size); memset(b + size, 0, extra);
    struct nm_cls *n = (void *)(b + ap);
    n->isa = c->isa; n->sup = s; n->cache = c->cache; n->rt = c->rt; n->data = c->data | (s->data & 3);
    if (n->rt) { n->rt[1] = n; n->rt[2] = n; }          // rt_class: cls, nonmeta
    if (n->isa->rt) n->isa->rt[2] = n;
    return (__bridge Class)(void *)n;
}

#pragma mark caminhos do NSBundle que o motor nao tem
static id nm_bsub(NSBundle *b, NSString *d, BOOL url) { NSString *p = [b.bundlePath stringByAppendingPathComponent:d]; return url ? (id)[NSURL fileURLWithPath:p isDirectory:YES] : p; }
__attribute__((constructor)) static void nm_hook5(void) {
    NSDictionary *m = @{@"privateFrameworks": @"Frameworks", @"sharedFrameworks": @"SharedFrameworks", @"builtInPlugIns": @"PlugIns", @"sharedSupport": @"SharedSupport"};
    for (NSString *k in m) for (int u = 0; u < 2; u++) {
        SEL s = NSSelectorFromString([k stringByAppendingString:u ? @"URL" : @"Path"]); NSString *d = m[k]; BOOL url = u;
        if (![NSBundle instancesRespondToSelector:s]) class_addMethod(NSBundle.class, s, imp_implementationWithBlock(^id(NSBundle *b) { return nm_bsub(b, d, url); }), "@@:");
    }
}

#pragma mark pacote de desenvolvimento do Metro
// O motor nao transforma a resposta em fluxo (NSURLSessionResponseBecomeStream). Sem pedir multipart/mixed, o Metro
// manda o pacote inteiro numa resposta comum e o RCTMultipartDataTask usa o caminho simples (perde so o progresso).
__attribute__((constructor)) static void nm_hook6(void) {
    SEL s = @selector(addValue:forHTTPHeaderField:); Method m = class_getInstanceMethod(NSMutableURLRequest.class, s); if (!m) return;
    void (*o)(id, SEL, id, id) = (void *)method_getImplementation(m);
    method_setImplementation(m, imp_implementationWithBlock(^(id r, NSString *v, NSString *k) { if (![v isEqual:@"multipart/mixed"]) o(r, s, v, k); }));
}

#pragma mark dispatch_data_t como NSData
// No iOS todo dispatch_data_t e um NSData. Aqui o que ele nao entende vai para um NSData com os mesmos bytes, guardado nele.
static NSData *nm_ddata(id d) {
    static char k; NSData *n = objc_getAssociatedObject(d, &k);
    // Um dispatch_data novo pode nascer no endereco de um que ja morreu e herdar a copia dele: so vale se os bytes forem os mesmos.
    __block BOOL ok = n && n.length == dispatch_data_get_size((dispatch_data_t)d);
    if (ok) dispatch_data_apply((dispatch_data_t)d, ^bool(dispatch_data_t r, size_t o, const void *b, size_t z) { ok = !memcmp((const char *)n.bytes + o, b, z); return ok; });
    if (ok) return n;
    NSMutableData *m = [NSMutableData new];
    dispatch_data_apply((dispatch_data_t)d, ^bool(dispatch_data_t r, size_t o, const void *b, size_t z) { [m appendBytes:b length:z]; return true; });
    n = [m copy]; objc_setAssociatedObject(d, &k, n, OBJC_ASSOCIATION_RETAIN); return n;
}
__attribute__((constructor)) static void nm_hook7(void) {
    Class c = objc_getClass("OS_dispatch_data"); if (!c || [c isSubclassOfClass:NSData.class]) return;
    class_replaceMethod(c, @selector(forwardingTargetForSelector:), imp_implementationWithBlock(^id(id s, SEL q) { return [NSData instancesRespondToSelector:q] ? nm_ddata(s) : nil; }), "@@::");
    class_replaceMethod(c, @selector(respondsToSelector:), imp_implementationWithBlock(^BOOL(id s, SEL q) { return class_respondsToSelector(object_getClass(s), q) || [NSData instancesRespondToSelector:q]; }), "c@::");
    class_replaceMethod(c, @selector(isKindOfClass:), imp_implementationWithBlock(^BOOL(id s, Class k) { return k == NSData.class || [object_getClass(s) isSubclassOfClass:k]; }), "c@:#");
}

#pragma mark declaracoes de nomac-prefix.h
@implementation NSURLSessionTaskMetrics
@end
Boolean UTTypeIsDynamic(CFStringRef u) { return [(__bridge NSString *)u hasPrefix:@"dyn."]; }
bool CGColorSpaceUsesITUR_2100TF(CGColorSpaceRef s) { return false; }
@implementation NSDictionary (NoMacOrdem)
- (NSArray *)keysSortedByValueWithOptions:(NSSortOptions)o usingComparator:(NSComparator NS_NOESCAPE)c {
    return [self.allKeys sortedArrayWithOptions:o usingComparator:^NSComparisonResult(id a, id b) { return c(self[a], self[b]); }];
}
@end
@implementation UIGraphicsImageRendererFormat (NoMac)
- (BOOL)prefersExtendedRange { return self.preferredRange == UIGraphicsImageRendererFormatRangeExtended; }
- (void)setPrefersExtendedRange:(BOOL)v { self.preferredRange = v ? UIGraphicsImageRendererFormatRangeExtended : UIGraphicsImageRendererFormatRangeStandard; }
@end
static char nm_tabStd, nm_tabEdge;
@implementation UITabBarItem (NoMac)   // guardadas; o motor usa a aparencia da barra inteira
- (UITabBarAppearance *)standardAppearance { return objc_getAssociatedObject(self, &nm_tabStd); }
- (void)setStandardAppearance:(UITabBarAppearance *)a { objc_setAssociatedObject(self, &nm_tabStd, a, OBJC_ASSOCIATION_COPY); }
- (UITabBarAppearance *)scrollEdgeAppearance { return objc_getAssociatedObject(self, &nm_tabEdge); }
- (void)setScrollEdgeAppearance:(UITabBarAppearance *)a { objc_setAssociatedObject(self, &nm_tabEdge, a, OBJC_ASSOCIATION_COPY); }
@end
@implementation UIViewController (NoMac)   // antes do iOS 17; hoje os apps usam traitOverrides
- (void)setOverrideTraitCollection:(UITraitCollection *)c forChildViewController:(UIViewController *)f { if (c) f.overrideUserInterfaceStyle = c.userInterfaceStyle; }
@end
// No iPhone, dispensar uma tela que ninguém apresentou não faz nada; o motor tirava a vista dela no ciclo seguinte (as abas ficavam vazias)
static void (*nm_dismiss)(id, SEL, BOOL, void (^)(void));
static void nm_dispensa(UIViewController *vc, SEL s, BOOL animado, void (^fim)(void)) {
  BOOL ha = vc.presentedViewController != nil;
  for (UIViewController *c = vc; c && !ha; c = c.parentViewController) ha = c.presentingViewController != nil;
  if (ha) nm_dismiss(vc, s, animado, fim);
  else if (fim) dispatch_async(dispatch_get_main_queue(), fim);
}
__attribute__((constructor)) static void nm_corrigeDispensa(void) {
  Method m = class_getInstanceMethod(UIViewController.class, @selector(dismissViewControllerAnimated:completion:));
  nm_dismiss = (void *)method_setImplementation(m, (IMP)nm_dispensa);
}
// No iPhone todo ciclo avisa "vou dormir", e é nesse aviso que o React Native entrega toques e eventos. O motor sai do ciclo antes de avisar
// quando o quadro atrasa; com uma tela pesada o app parava de responder. Aqui, se uma volta passou sem o aviso, ele é emitido na seguinte.
static BOOL nm_avisou = YES, nm_dentro;
static void nm_volta(CFRunLoopObserverRef o, CFRunLoopActivity a, void *i) {
  if (nm_dentro) return;
  if (a == kCFRunLoopBeforeWaiting) { nm_avisou = YES; return; }
  static void (*avisa)(CFRunLoopRef, CFStringRef, CFRunLoopActivity); static BOOL viu;
  if (!viu) {   // a rotina que avisa é interna do motor: é ela quem está nos chamando agora
    Dl_info d; viu = YES;
    if (dladdr(__builtin_return_address(0), &d) && d.dli_sname && strstr(d.dli_sname, "notify_observers")) avisa = (void *)d.dli_saddr;
    else NSLog(@"NoMac: a rotina de avisos do motor mudou; telas pesadas podem ignorar toques");
  }
  if (!nm_avisou && avisa) {
    nm_dentro = YES; CFStringRef m = CFRunLoopCopyCurrentMode(CFRunLoopGetMain());
    if (m) { avisa(CFRunLoopGetMain(), m, kCFRunLoopBeforeWaiting); avisa(CFRunLoopGetMain(), m, kCFRunLoopAfterWaiting); CFRelease(m); }
    nm_dentro = NO;
  }
  nm_avisou = NO;
}
__attribute__((constructor)) static void nm_vigiaCiclo(void) {
  CFRunLoopAddObserver(CFRunLoopGetMain(), CFRunLoopObserverCreate(NULL, kCFRunLoopBeforeTimers | kCFRunLoopBeforeWaiting, true, 0, nm_volta, NULL), kCFRunLoopCommonModes);
}
// O motor só desenha a fonte baixada pelo app na linha de execução que a criou a partir do arquivo; sem isso o texto saía com a letra reserva
static void nm_leFontes(void) {
  NSMutableDictionary *linha = NSThread.currentThread.threadDictionary; NSMutableSet *lidas = linha[@"nm_fontes"]; if (!lidas) linha[@"nm_fontes"] = lidas = [NSMutableSet new];
  NSString *pasta = NSSearchPathForDirectoriesInDomains(NSCachesDirectory, NSUserDomainMask, YES).firstObject;
  for (NSString *a in [NSFileManager.defaultManager contentsOfDirectoryAtPath:pasta error:nil]) {
    if (![@[@"ttf", @"otf"] containsObject:a.pathExtension.lowercaseString] || [lidas containsObject:a]) continue;
    [lidas addObject:a];
    NSArray *d = CFBridgingRelease(CTFontManagerCreateFontDescriptorsFromURL((__bridge CFURLRef)[NSURL fileURLWithPath:[pasta stringByAppendingPathComponent:a]]));
    for (id x in d) { CTFontRef r = CTFontCreateWithFontDescriptor((__bridge CTFontDescriptorRef)x, 0, NULL); if (!r) continue; CFArrayRef e = CTFontCopyVariationAxes(r); if (e) CFRelease(e); CFRelease(r); }
  }
}
static UIFont *(*nm_fonte)(id, SEL, NSString *, CGFloat);
static UIFont *nm_fonteNova(id c, SEL s, NSString *nome, CGFloat tam) {
  UIFont *f = nm_fonte(c, s, nome, tam); if (!f || !nome) return f;
  NSMutableDictionary *linha = NSThread.currentThread.threadDictionary; NSMutableSet *vistas = linha[@"nm_nomes"]; if (!vistas) linha[@"nm_nomes"] = vistas = [NSMutableSet new];
  if ([vistas containsObject:nome]) return f;
  [vistas addObject:nome]; nm_leFontes();
  if (!NSThread.isMainThread) dispatch_async(dispatch_get_main_queue(), ^{ nm_leFontes(); });
  return f;
}
__attribute__((constructor)) static void nm_corrigeFonte(void) {
  nm_fonte = (void *)method_setImplementation(class_getClassMethod(UIFont.class, @selector(fontWithName:size:)), (IMP)nm_fonteNova);
}
// Símbolos que o motor não tem (saíam como quadrado tracejado): traço próprio, numa grade de 24
static UIImage *nm_simbolo(NSString *nome, UIImage *base) {
  static NSSet *tem; static dispatch_once_t u; dispatch_once(&u, ^{ tem = [NSSet setWithObjects:@"checkmark.message", @"person.text.rectangle", @"signature", nil]; });
  if (!base || ![tem containsObject:nome]) return base;
  CGSize t = base.size; CGFloat e = MIN(t.width, t.height) / 24; if (e <= 0) return base;
  UIGraphicsImageRendererFormat *f = [UIGraphicsImageRendererFormat preferredFormat]; f.opaque = NO; f.scale = 3 * MAX(1, 24 / MAX(t.height, 1));
  UIImage *i = [[[UIGraphicsImageRenderer alloc] initWithSize:t format:f] imageWithActions:^(UIGraphicsImageRendererContext *x) {
    CGContextRef c = x.CGContext; CGContextTranslateCTM(c, (t.width - 24 * e) / 2, (t.height - 24 * e) / 2); CGContextScaleCTM(c, e, e); [UIColor.blackColor set];
    UIBezierPath *p = [UIBezierPath bezierPath]; p.lineWidth = 1.7; p.lineCapStyle = kCGLineCapRound; p.lineJoinStyle = kCGLineJoinRound;
    #define M(a, b) [p moveToPoint:CGPointMake(a, b)]
    #define V(a, b) [p addLineToPoint:CGPointMake(a, b)]
    #define C(a, b, d, g, h, k) [p addCurveToPoint:CGPointMake(h, k) controlPoint1:CGPointMake(a, b) controlPoint2:CGPointMake(d, g)]
    if ([nome isEqualToString:@"checkmark.message"]) {
      M(12, 3.5); C(17.5, 3.5, 21.5, 7, 21.5, 11.3); C(21.5, 15.7, 17.5, 19, 12, 19); C(11, 19, 10, 18.9, 9.1, 18.7); C(7.9, 19.8, 6.2, 20.6, 4.6, 20.6); C(5.4, 19.6, 5.8, 18.4, 5.7, 17.2); C(3.7, 15.8, 2.5, 13.7, 2.5, 11.3); C(2.5, 7, 6.5, 3.5, 12, 3.5); [p closePath];
      M(8.6, 11.6); V(11, 14); V(15.4, 8.4);
    } else if ([nome isEqualToString:@"person.text.rectangle"]) {
      [p appendPath:[UIBezierPath bezierPathWithRoundedRect:CGRectMake(1.8, 4.5, 20.4, 15) cornerRadius:2.8]];
      M(14, 9.5); V(18.8, 9.5); M(14, 12.3); V(18.8, 12.3); M(14, 15.1); V(17, 15.1);
      [[UIBezierPath bezierPathWithOvalInRect:CGRectMake(6.1, 7.8, 4, 4)] fill];
      UIBezierPath *o = [UIBezierPath bezierPath]; [o moveToPoint:CGPointMake(4.6, 16.2)]; [o addCurveToPoint:CGPointMake(11.6, 16.2) controlPoint1:CGPointMake(4.9, 11.9) controlPoint2:CGPointMake(11.3, 11.9)]; [o closePath]; [o fill];
    } else {
      M(2.5, 16.5); C(6.5, 14.5, 10.8, 8.5, 9.6, 5.2); C(8.7, 3, 6.3, 6, 6.4, 10.5); C(6.5, 15.8, 8.6, 17.4, 10.6, 14.2); C(11.6, 12.6, 12.6, 11, 13, 12.6); C(13.4, 14.4, 13.6, 15.6, 15, 14); C(16.2, 12.6, 16.8, 12.4, 17.2, 13.8); C(17.6, 15.2, 19, 15.4, 21.5, 14.2);
      M(3, 20.3); V(21, 20.3);
    }
    #undef M
    #undef V
    #undef C
    [p stroke];
  }];
  return [i imageWithRenderingMode:UIImageRenderingModeAlwaysTemplate];
}
static UIImage *(*nm_sn)(id, SEL, NSString *); static UIImage *(*nm_snc)(id, SEL, NSString *, id);
static UIImage *nm_snNova(id c, SEL s, NSString *n) { return nm_simbolo(n, nm_sn(c, s, n)); }
static UIImage *nm_sncNova(id c, SEL s, NSString *n, id g) { return nm_simbolo(n, nm_snc(c, s, n, g)); }
__attribute__((constructor)) static void nm_corrigeSimbolo(void) {
  nm_sn = (void *)method_setImplementation(class_getClassMethod(UIImage.class, @selector(systemImageNamed:)), (IMP)nm_snNova);
  nm_snc = (void *)method_setImplementation(class_getClassMethod(UIImage.class, @selector(systemImageNamed:withConfiguration:)), (IMP)nm_sncNova);
}
// UIButtonConfiguration.background não existe no motor; o aviso "Disconnected from Metro" do React Native usa e derrubava o app
__attribute__((constructor)) static void nm_fundoBotao(void) {
  Class b = NSClassFromString(@"UIButtonConfiguration"); static char k;
  if (!b || [b instancesRespondToSelector:@selector(background)]) return;
  class_addMethod(b, @selector(background), imp_implementationWithBlock(^id(id s) {
    id f = objc_getAssociatedObject(s, &k);
    if (!f) { f = [UIBackgroundConfiguration clearConfiguration]; objc_setAssociatedObject(s, &k, f, OBJC_ASSOCIATION_RETAIN_NONATOMIC); }
    return f;
  }), "@@:");
  class_addMethod(b, @selector(setBackground:), imp_implementationWithBlock(^(id s, id f) { objc_setAssociatedObject(s, &k, f, OBJC_ASSOCIATION_COPY_NONATOMIC); }), "v@:@");
}
// UIView.recursiveDescription não existe no motor; o menu do React Native, que abre ao agitar, usa e derrubava o app
static NSString *nm_descreve(UIView *v, NSUInteger nivel) {
  NSMutableString *t = [NSMutableString stringWithFormat:@"%@%@", [@"" stringByPaddingToLength:nivel * 5 withString:@"   | " startingAtIndex:0], v];
  for (UIView *f in v.subviews) [t appendFormat:@"\n%@", nm_descreve(f, nivel + 1)];
  return t;
}
__attribute__((constructor)) static void nm_descricao(void) {
  if (![UIView instancesRespondToSelector:NSSelectorFromString(@"recursiveDescription")])
    class_addMethod(UIView.class, NSSelectorFromString(@"recursiveDescription"), imp_implementationWithBlock(^id(UIView *v) { return nm_descreve(v, 0); }), "@@:");
}
// o mesmo menu põe título e texto formatados no aviso por estes dois nomes; aqui fica só o texto
__attribute__((constructor)) static void nm_avisoFormatado(void) {
  Class a = UIAlertController.class;
  if (![a instancesRespondToSelector:NSSelectorFromString(@"set_attributedTitle:")]) class_addMethod(a, NSSelectorFromString(@"set_attributedTitle:"), imp_implementationWithBlock(^(UIAlertController *c, NSAttributedString *t) { c.title = t.string; }), "v@:@");
  if (![a instancesRespondToSelector:NSSelectorFromString(@"set_attributedMessage:")]) class_addMethod(a, NSSelectorFromString(@"set_attributedMessage:"), imp_implementationWithBlock(^(UIAlertController *c, NSAttributedString *t) { c.message = t.string; }), "v@:@");
}
// outros nomes internos do UIKit que o React Native usa: a cor de um botão do aviso (ActionSheetIOS), o assunto ao compartilhar e quem está com o teclado
static void nm_guarda(Class c, NSString *nome) {
  if (!c || [c instancesRespondToSelector:NSSelectorFromString(nome)]) return;
  const void *k = NSSelectorFromString(nome); NSString *poe = [NSString stringWithFormat:@"set%@%@:", [nome substringToIndex:1].uppercaseString, [nome substringFromIndex:1]];
  class_addMethod(c, NSSelectorFromString(nome), imp_implementationWithBlock(^id(id s) { return objc_getAssociatedObject(s, k); }), "@@:");
  class_addMethod(c, NSSelectorFromString(poe), imp_implementationWithBlock(^(id s, id v) { objc_setAssociatedObject(s, k, v, OBJC_ASSOCIATION_RETAIN_NONATOMIC); }), "v@:@");
}
static UIView *nm_comTeclado(UIView *v) {
  if (v.isFirstResponder) return v;
  for (UIView *f in v.subviews) { UIView *r = nm_comTeclado(f); if (r) return r; }
  return nil;
}
__attribute__((constructor)) static void nm_nomesInternos(void) {
  nm_guarda(UIAlertAction.class, @"titleTextColor"); nm_guarda(NSClassFromString(@"UIActivityViewController"), @"subject");
  if (![UIWindow instancesRespondToSelector:NSSelectorFromString(@"firstResponder")])
    class_addMethod(UIWindow.class, NSSelectorFromString(@"firstResponder"), imp_implementationWithBlock(^id(UIWindow *w) { return nm_comTeclado(w); }), "@@:");
}

// Deitado, o iPhone afasta as teclas do recorte da câmera. O motor usa a largura toda, e o recorte cobria as primeiras letras.
// Um app pode trazer este ajuste por dois caminhos (Swift e React Native): só o primeiro vale.
__attribute__((constructor)) static void nm_tecladoDeitado(void) {
  Class teclas = objc_getClass("__IsimKeyboardKeys"); SEL qual = @selector(setFrame:), feito = sel_registerName("nomac_tecladoDeitado");
  if (!teclas || class_getInstanceMethod(teclas, feito)) return;
  Method m = class_getInstanceMethod(teclas, qual); void (*real)(id, SEL, CGRect) = (void (*)(id, SEL, CGRect))method_getImplementation(m);
  class_addMethod(teclas, feito, imp_implementationWithBlock(^(id v) {}), "v@:");
  class_replaceMethod(teclas, qual, imp_implementationWithBlock(^(UIView *v, CGRect f) {
    CGRect tela = UIScreen.mainScreen.bounds; CGFloat lado = 0;
    if (tela.size.width > tela.size.height && f.origin.x == 0 && f.size.width >= tela.size.width && UIDevice.currentDevice.userInterfaceIdiom == UIUserInterfaceIdiomPhone)
      for (UIWindow *w in UIApplication.sharedApplication.windows) lado = MAX(lado, MAX(w.safeAreaInsets.left, w.safeAreaInsets.right));
    real(v, qual, CGRectInset(f, lado, 0));
  }), method_getTypeEncoding(m));
}
