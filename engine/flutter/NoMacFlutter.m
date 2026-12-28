// NoMacFlutter: o que o motor pronto do Flutter usa da Apple e o simulador ainda não tem.
#import <Foundation/Foundation.h>
#import <CoreGraphics/CoreGraphics.h>
#import <objc/runtime.h>
#import <objc/message.h>
#include <dispatch/dispatch.h>
#include <stdlib.h>
#include <string.h>
#include <stdio.h>
#include <errno.h>
#include <unistd.h>
#include <fcntl.h>
#include <sys/stat.h>
#include "draw.h"
#define F(ret, nome, ...) ret nf_##nome(__VA_ARGS__) __asm__("_" #nome) __attribute__((visibility("default"))); ret nf_##nome(__VA_ARGS__)
#define TEXTO(nome, v) extern NSString *const nf_##nome __asm__("_" #nome) __attribute__((visibility("default"))); NSString *const nf_##nome = v;

#pragma mark letras em UTF-8 (o motor só pede a língua "C.UTF-8")
static size_t le(int *w, const char *s, size_t n) {
  const unsigned char *p = (const unsigned char *)s; if (!n) return (size_t)-2;
  unsigned c = p[0]; int k = c < 0x80 ? 1 : c >= 0xf0 ? 4 : c >= 0xe0 ? 3 : c >= 0xc2 ? 2 : 0;
  if (!k) { errno = EILSEQ; return (size_t)-1; }
  if (n < (size_t)k) return (size_t)-2;
  unsigned v = k == 1 ? c : c & (0xff >> (k + 1)); for (int i = 1; i < k; i++) { if ((p[i] & 0xc0) != 0x80) { errno = EILSEQ; return (size_t)-1; } v = v << 6 | (p[i] & 0x3f); }
  if (w) *w = (int)v; return v ? (size_t)k : 0;
}
static size_t escreve(char *s, unsigned c) {
  if (c < 0x80) { s[0] = (char)c; return 1; }
  if (c < 0x800) { s[0] = (char)(0xc0 | c >> 6); s[1] = (char)(0x80 | (c & 63)); return 2; }
  if (c < 0x10000) { s[0] = (char)(0xe0 | c >> 12); s[1] = (char)(0x80 | (c >> 6 & 63)); s[2] = (char)(0x80 | (c & 63)); return 3; }
  s[0] = (char)(0xf0 | c >> 18); s[1] = (char)(0x80 | (c >> 12 & 63)); s[2] = (char)(0x80 | (c >> 6 & 63)); s[3] = (char)(0x80 | (c & 63)); return 4;
}
F(size_t, mbrtowc_l, int *w, const char *s, size_t n, void *st, void *l) { return s ? le(w, s, n) : 0; }
F(size_t, mbrlen_l, const char *s, size_t n, void *st, void *l) { return s ? le(0, s, n) : 0; }
F(int, mbtowc_l, int *w, const char *s, size_t n, void *l) { if (!s) return 0; size_t r = le(w, s, n); return r > 4 ? -1 : (int)r; }
F(size_t, wcrtomb_l, char *s, int c, void *st, void *l) { return s ? escreve(s, (unsigned)c) : 1; }
F(size_t, mbsnrtowcs_l, int *d, const char **s, size_t nms, size_t len, void *st, void *l) {
  size_t q = 0; const char *p = *s, *e = p + nms;
  while (p < e && (!d || q < len)) { int w; size_t r = le(&w, p, (size_t)(e - p)); if (r == (size_t)-1) { if (d) *s = p; return r; } if (r == (size_t)-2) break; if (d) d[q] = w; if (!r) { if (d) *s = 0; return q; } p += r; q++; }
  if (d) *s = p; return q;
}
F(size_t, mbsrtowcs_l, int *d, const char **s, size_t len, void *st, void *l) { return nf_mbsnrtowcs_l(d, s, strlen(*s) + 1, len, st, l); }
F(size_t, wcsnrtombs_l, char *d, const int **s, size_t nwc, size_t len, void *st, void *l) {
  size_t q = 0; const int *p = *s; char b[4];
  while (nwc--) { size_t k = escreve(b, (unsigned)*p); if (d) { if (q + k > len) break; memcpy(d + q, b, k); } if (!*p) { if (d) *s = 0; return q; } q += k; p++; }
  if (d) *s = p; return q;
}
extern int nf_mr(int, unsigned long) __asm__("___maskrune");
F(int, __maskrune_l, int c, unsigned long f, void *l) { return nf_mr(c, f); }

#pragma mark arquivos
static const char *junto(int fd, const char *p, char *b, size_t n) {   // caminho completo a partir de uma pasta aberta
  if (p[0] == '/' || fd == -2) return p;
  char k[64], base[1024]; snprintf(k, sizeof k, "/proc/self/fd/%d", fd); long r = readlink(k, base, sizeof base - 1);
  if (r <= 0) { if (fcntl(fd, 50, base) != 0) return p; } else base[r] = 0;
  snprintf(b, n, "%s/%s", base, p); return b;
}
F(int, faccessat, int fd, const char *p, int m, int f) { char b[2048]; return access(junto(fd, p, b, sizeof b), m); }
F(int, mkdirat, int fd, const char *p, unsigned short m) { char b[2048]; return mkdir(junto(fd, p, b, sizeof b), m); }
char *nf_rp(const char *p, char *o) __asm__("_realpath$DARWIN_EXTSN") __attribute__((visibility("default"))); char *nf_rp(const char *p, char *o) { extern char *nf_rp0(const char *, char *) __asm__("_realpath"); return nf_rp0(p, o); }
F(int, copyfile, const char *a, const char *b, void *st, unsigned fl) {
  NSString *d = @(b); [NSFileManager.defaultManager removeItemAtPath:d error:nil]; if ([NSFileManager.defaultManager copyItemAtPath:@(a) toPath:d error:nil]) return 0; errno = EIO; return -1;
}
F(int, pthread_setschedparam, void *t, int p, const void *s) { return 0; }

#pragma mark CoreFoundation
F(void, CFArrayApplyFunction, NSArray *a, NSRange r, void (*f)(const void *, void *), void *c) { for (id o in [a subarrayWithRange:r]) f((__bridge const void *)o, c); }
F(void, CFDictionaryApplyFunction, NSDictionary *d, void (*f)(const void *, const void *, void *), void *c) { for (id k in d) f((__bridge const void *)k, (__bridge const void *)d[k], c); }
F(void *, CFDataCreateWithBytesNoCopy, void *al, const void *b, long n, void *de) { return (__bridge_retained void *)[NSData dataWithBytes:b length:(NSUInteger)n]; }
F(void *, CFAllocatorCreate, void *a, void *c) { return 0; }
F(void *, CFCharacterSetCreateBitmapRepresentation, void *a, NSCharacterSet *s) {
  NSMutableData *d = [NSMutableData dataWithLength:8192]; unsigned char *b = d.mutableBytes;
  for (unsigned c = 0; c < 0x10000; c++) if ([s characterIsMember:(unichar)c]) b[c >> 3] |= (unsigned char)(1 << (c & 7));
  return (__bridge_retained void *)d;
}
F(unsigned, CFStringGetSystemEncoding, void) { return 0x08000100; }
static NSStringEncoding enc(unsigned e) {
  switch (e) { case 0x0600: return NSASCIIStringEncoding; case 0x0201: return NSISOLatin1StringEncoding; case 0x0100: return NSUTF16StringEncoding; case 0x10000100: return NSUTF16BigEndianStringEncoding;
    case 0x14000100: return NSUTF16LittleEndianStringEncoding; case 0x0c000100: return NSUTF32StringEncoding; case 0x1c000100: return NSUTF32LittleEndianStringEncoding; default: return NSUTF8StringEncoding; }
}
F(void *, CFStringCreateFromExternalRepresentation, void *a, NSData *d, unsigned e) { return (__bridge_retained void *)[[NSString alloc] initWithData:d encoding:enc(e)]; }
F(void *, CFStringCreateWithCStringNoCopy, void *a, const char *c, unsigned e, void *de) { return (__bridge_retained void *)[[NSString alloc] initWithBytes:c length:strlen(c) encoding:enc(e)]; }
F(long, CFStringGetBytes, NSString *s, NSRange r, unsigned e, unsigned char loss, unsigned char ext, unsigned char *b, long max, long *usado) {
  long q = 0, n = 0; NSStringEncoding k = enc(e); if (k == NSUTF16StringEncoding && !ext) k = NSUTF16LittleEndianStringEncoding;
  while ((NSUInteger)n < r.length) {
    NSRange c = [s rangeOfComposedCharacterSequenceAtIndex:r.location + (NSUInteger)n]; if (NSMaxRange(c) > NSMaxRange(r)) c.length = NSMaxRange(r) - c.location;
    NSData *d = [[s substringWithRange:c] dataUsingEncoding:k]; if (!d) { if (!loss) break; d = [NSData dataWithBytes:&loss length:1]; }
    if (b && q + (long)d.length > max) break; if (b) memcpy(b + q, d.bytes, d.length); q += (long)d.length; n += (long)c.length;
  }
  if (usado) *usado = q; return n;
}
F(void *, CFPropertyListCreateWithData, void *a, NSData *d, unsigned long o, long *f, void **e) { if (e) *e = 0; return (__bridge_retained void *)[NSPropertyListSerialization propertyListWithData:d options:o format:nil error:nil]; }

#pragma mark CoreGraphics e CoreText
F(void, CGContextSetShouldSmoothFonts, void *c, bool v) {}
F(void, CGContextSetShouldSubpixelPositionFonts, void *c, bool v) {}
F(void, CGContextSetAllowsFontSubpixelPositioning, void *c, bool v) {}
F(void, CGContextSetShouldSubpixelQuantizeFonts, void *c, bool v) {}
F(void, CGContextSetAllowsFontSubpixelQuantization, void *c, bool v) {}
F(CGColorSpaceRef, CGColorSpaceCreateICCBased, size_t n, const CGFloat *r, void *p, CGColorSpaceRef alt) { return CGColorSpaceCreateDeviceRGB(); }
TEXTO(kCTFontVariationAxesAttribute, @"NSCTFontVariationAxesAttribute") TEXTO(kCTFontFormatAttribute, @"NSCTFontFormatAttribute")

#pragma mark o que só existe com placa de vídeo ou rede da Apple: responde "não tem"
TEXTO(kIOSurfaceColorSpace, @"IOSurfaceColorSpace") TEXTO(kIOSurfaceBytesPerElement, @"IOSurfaceBytesPerElement") TEXTO(kIOSurfacePixelFormat, @"IOSurfacePixelFormat") TEXTO(kIOSurfaceHeight, @"IOSurfaceHeight")
TEXTO(kIOSurfaceWidth, @"IOSurfaceWidth") TEXTO(kIOSurfaceAllocSize, @"IOSurfaceAllocSize") TEXTO(kIOSurfaceBytesPerRow, @"IOSurfaceBytesPerRow") TEXTO(MTLCommandBufferEncoderInfoErrorKey, @"MTLCommandBufferEncoderInfoErrorKey")
F(void *, IOSurfaceCreate, void *d) { return 0; }
F(void, IOSurfaceSetValue, void *s, void *k, void *v) {}
F(size_t, IOSurfaceAlignProperty, void *k, size_t v) { return (v + 63) & ~(size_t)63; }
extern const unsigned nf_mp __asm__("_kIOMasterPortDefault") __attribute__((visibility("default"))); const unsigned nf_mp = 0;
F(int, IOObjectRelease, unsigned o) { return 0; }
F(unsigned, IOIteratorNext, unsigned i) { return 0; }
F(int, IORegistryEntryCreateCFProperties, unsigned e, void **p, void *a, unsigned o) { if (p) *p = 0; return -1; }
F(int, IOServiceGetMatchingServices, unsigned p, void *m, unsigned *i) { if (i) *i = 0; return -1; }
F(void *, IOServiceNameMatching, const char *n) { return 0; }
F(int, DNSServiceRegister, void **r, ...) { if (r) *r = 0; return -65537; }
F(int, DNSServiceSetDispatchQueue, void *r, void *q) { return -65537; }
F(void, DNSServiceRefDeallocate, void *r) {}
F(int, CVMetalTextureCacheCreate, void *a, void *b, void *c, void *d, void **o) { if (o) *o = (__bridge_retained void *)[NSObject new]; return 0; }
F(int, CVMetalTextureCacheCreateTextureFromImage, void *a, ...) { return -6660; }
F(void, CVMetalTextureCacheFlush, void *a, unsigned long long o) {}
F(void *, CVMetalTextureGetTexture, void *t) { return 0; }
@interface NSNetService : NSObject @end @implementation NSNetService
- (instancetype)initWithDomain:(NSString *)d type:(NSString *)t name:(NSString *)n port:(int)p { return [super init]; }
- (void)publish {} - (void)stop {} - (void)setDelegate:(id)d {} - (BOOL)setTXTRecordData:(NSData *)d { return NO; } + (NSData *)dataFromTXTRecordDictionary:(NSDictionary *)d { return NSData.data; }
@end
@interface MTLCaptureManager : NSObject @end @implementation MTLCaptureManager
+ (instancetype)sharedCaptureManager { static id m; static dispatch_once_t t; dispatch_once(&t, ^{ m = [self new]; }); return m; }
- (id)newCaptureScopeWithDevice:(id)d { return nil; } - (id)newCaptureScopeWithCommandQueue:(id)d { return nil; } - (BOOL)supportsDestination:(long)d { return NO; } - (BOOL)isCapturing { return NO; } - (void)setDefaultCaptureScope:(id)s {} - (id)defaultCaptureScope { return nil; } - (BOOL)startCaptureWithDescriptor:(id)d error:(NSError **)e { return NO; } - (void)stopCapture {}
@end

#pragma mark linhas de execução e memória (máquina virtual do Dart)
F(int, pthread_condattr_init, void *a) { return 0; }
F(int, pthread_condattr_destroy, void *a) { return 0; }
F(int, thread_suspend, unsigned t) { return 5; }        // só o medidor de desempenho usa
F(int, thread_resume, unsigned t) { return 5; }
F(int, thread_get_state, unsigned t, int f, void *s, unsigned *n) { return 5; }
extern void *mmap(void *, size_t, int, int, int, long long); extern int munmap(void *, size_t);
F(int, vm_map, unsigned t, unsigned long *a, size_t n, unsigned long mascara, int fl, unsigned obj, unsigned long off, int copia, int prot, int max, unsigned h) {
  if (obj) return 5;
  if (!(fl & 1)) { void *p = mmap((void *)*a, n, prot, 0x1012, -1, 0); return p == (void *)-1 ? 3 : 0; }
  char *p = mmap(0, n + mascara, prot, 0x1002, -1, 0); if (p == (void *)-1) return 3;
  unsigned long q = ((unsigned long)p + mascara) & ~mascara; if (q > (unsigned long)p) munmap(p, q - (unsigned long)p);
  unsigned long sobra = (unsigned long)p + n + mascara - (q + n); if (sobra) munmap((void *)(q + n), sobra); *a = q; return 0;
}

// plan.py troca o nome desta função no motor do Flutter: o Dart pergunta o processador, e o simulador não responde.
extern int sysctlbyname(const char *, void *, size_t *, void *, size_t);
F(int, nfsctlbyname, const char *n, void *o, size_t *z, void *a, size_t k) {
  const char *v = !strcmp(n, "machdep.cpu.features") ? "FPU SSE SSE2 SSE3 SSSE3 SSE4.1 SSE4.2 POPCNT" : !strcmp(n, "machdep.cpu.vendor") ? "GenuineIntel" : !strcmp(n, "machdep.cpu.brand_string") ? "NoMac"
    : !strcmp(n, "machdep.cpu.extfeatures") || !strcmp(n, "machdep.cpu.leaf7_features") ? "" : 0;
  if (!v) return sysctlbyname(n, o, z, a, k);
  size_t t = strlen(v) + 1; if (o) { if (z && *z < t) { errno = ENOMEM; return -1; } memcpy(o, v, t); } if (z) *z = t; return 0;
}

#include <stdarg.h>
extern bool SecTrustEvaluateWithError(void *, void **); extern int SecTrustGetTrustResult(void *, unsigned *);
F(int, nfsTrustGetTrustResult, void *t, unsigned *r) { SecTrustEvaluateWithError(t, NULL); return SecTrustGetTrustResult(t, r); }      // no iOS perguntar o resultado já avalia o certificado; sem isso todo https é recusado
extern unsigned long CFGetTypeID(const void *), CFBooleanGetTypeID(void);
F(unsigned long, nfGetTypeID, const void *v) { return v == (__bridge void *)@YES || v == (__bridge void *)@NO ? CFBooleanGetTypeID() : CFGetTypeID(v); }      // o motor diz que sim/não é número, e os plugins entregavam 1 em vez de true
F(void, nfslog, int p, const char *f, ...) { va_list a; va_start(a, f); char b[2048]; vsnprintf(b, sizeof b, f, a); va_end(a); NSLog(@"%s", b); }   // recados do motor do Flutter no registro

#pragma mark nomes internos que a biblioteca objective_c do Dart consulta
__attribute__((visibility("default"))) uintptr_t objc_debug_isa_class_mask = 0x00007ffffffffff8, objc_debug_isa_magic_mask, objc_debug_isa_magic_value, objc_debug_taggedpointer_mask;
__attribute__((visibility("default"))) void *nf_blocos[3][32] __asm__("__NSConcreteAutoBlock");
__asm__(".globl __NSConcreteFinalizingBlock\n.set __NSConcreteFinalizingBlock, __NSConcreteAutoBlock+256\n.globl __NSConcreteWeakBlockVariable\n.set __NSConcreteWeakBlockVariable, __NSConcreteAutoBlock+512\n");

#pragma mark funções em Swift (o objeto vem em r13)
#include <dispatch/dispatch.h>
__attribute__((used)) void *nf_principal(void) __asm__("_nf_principal"); void *nf_principal(void) { return (__bridge_retained void *)dispatch_get_main_queue(); }
__attribute__((used)) void nf_async(void *q, void *b) __asm__("_nf_async"); void nf_async(void *q, void *b) { dispatch_async((__bridge dispatch_queue_t)q, (__bridge dispatch_block_t)b); }
// Foundation.Notification: ver Notification.swift. Devolvido por endereço (rax); o próprio objeto chega por endereço (r13).
__attribute__((used)) void *nf_guarda(void *n) __asm__("_nf_guarda"); void *nf_guarda(void *n) { return (__bridge_retained void *)(__bridge id)n; }
__attribute__((used)) void *nf_nome(NSNotification *n) __asm__("_nf_nome"); void *nf_nome(NSNotification *n) { return (__bridge_retained void *)n.name; }
__asm__(".text\n"
  ".globl \"_$s10Foundation12NotificationVMa\"\n\"_$s10Foundation12NotificationVMa\":\n push %rbp\n call _nf_caixa_tipo\n pop %rbp\n xor %edx, %edx\n ret\n"
  ".globl \"_$s10Foundation12NotificationV36_unconditionallyBridgeFromObjectiveCyACSo14NSNotificationCSgFZ\"\n"
  "\"_$s10Foundation12NotificationV36_unconditionallyBridgeFromObjectiveCyACSo14NSNotificationCSgFZ\":\n push %rax\n call _nf_guarda\n pop %rcx\n mov %rax, (%rcx)\n ret\n"
  ".globl \"_$s10Foundation12NotificationV4nameSo18NSNotificationNameavg\"\n\"_$s10Foundation12NotificationV4nameSo18NSNotificationNameavg\":\n mov (%r13), %rdi\n jmp _nf_nome\n"
  ".globl \"_$s10Foundation12NotificationV8userInfoSDys11AnyHashableVypGSgvg\"\n\"_$s10Foundation12NotificationV8userInfoSDys11AnyHashableVypGSgvg\":\n mov (%r13), %rdi\n jmp _nf_caixa_info\n"
  ".globl \"_$sSo17OS_dispatch_queueC8DispatchE4mainABvgZ\"\n\"_$sSo17OS_dispatch_queueC8DispatchE4mainABvgZ\":\n jmp _nf_principal\n"
  ".globl \"_$sSo17OS_dispatch_queueC8DispatchE5async5group3qos5flags7executeySo0a1_b1_F0CSg_AC0D3QoSVAC0D13WorkItemFlagsVyyXBtF\"\n"
  "\"_$sSo17OS_dispatch_queueC8DispatchE5async5group3qos5flags7executeySo0a1_b1_F0CSg_AC0D3QoSVAC0D13WorkItemFlagsVyyXBtF\":\n mov %r13, %rdi\n mov %rcx, %rsi\n jmp _nf_async\n"
  ".globl \"_$sSo16CAFrameRateRangeV10QuartzCoreE7minimum7maximum9preferredABSf_S2fSgtcfC\"\n\"_$sSo16CAFrameRateRangeV10QuartzCoreE7minimum7maximum9preferredABSf_S2fSgtcfC\":\n movd %edi, %xmm2\n ret\n");

#pragma mark desenho: o Flutter usa o Metal do simulador, que roda no processador, com os shaders convertidos por shaders.sh
static BOOL nf_sim(id s, SEL c, unsigned long f) { return YES; }
static BOOL nf_nao(id s, SEL c) { return NO; }
static id (*nf_lib)(id, SEL, id, NSError **);
static id nf_dados(id dev, SEL c, id dados, NSError **e) {
  const void *b = 0; size_t n = 0; dispatch_data_t m = dispatch_data_create_map(dados, &b, &n);
  if (n < 4 || memcmp(b, "MTLB", 4)) return nf_lib(dev, c, dados, e);
  (void)m; NSURL *u = [NSURL fileURLWithPath:[NSBundle.mainBundle.bundlePath stringByAppendingString:@"/Frameworks/NoMacFlutter.framework/impeller.metallib"]];
  NSError *x = nil; id l = ((id (*)(id, SEL, id, NSError **))objc_msgSend)(dev, sel_registerName("newLibraryWithURL:error:"), u, &x);
  if (!l) NSLog(@"NoMac: shaders do Flutter: %@", x); if (e) *e = x; return l;
}
// Como no iOS, o endereço de uma pasta que existe termina em barra (o Flutter procura o app a partir dele).
static id (*nf_url)(Class, SEL, NSString *);
static id nf_pasta(Class c, SEL s, NSString *p) {
  BOOL d = NO; NSURL *u = nf_url(c, s, p);
  if (u && ![p hasSuffix:@"/"] && [NSFileManager.defaultManager fileExistsAtPath:p isDirectory:&d] && d) u = [NSURL URLWithString:[u.absoluteString stringByAppendingString:@"/"]];
  return u;
}
static NSRange (*nf_rc)(id, SEL, NSUInteger);
static NSRange nf_letra(NSString *t, SEL s, NSUInteger i) { NSUInteger n = t.length; return i >= n ? NSMakeRange(n, 0) : nf_rc(t, s, i); }      // no iOS, perguntar pelo fim do texto não é erro
static NSString *(*nf_nt)(id, SEL);
static NSString *nf_thread(id t, SEL s) { return nf_nt(t, s) ?: @""; }      // no iOS, linha sem nome responde texto vazio
// ---- desenho em conjunto (draw.c) ----
static Class nf_enc; static ptrdiff_t nf_o_pipe, nf_o_depth, nf_o_sten, nf_o_fim; static Ivar nf_i_frag, nf_i_pass;
int nf_modo(const alvo_desenho *d) {      // o caminho de cada shader do Flutter
  static struct { const void *f; int m; } visto[64]; static int n; const __isim_mtl_render *f = d->p->fs; if (!f) return GERAL;
  int m = 0; for (int i = 0; i < n; i++) if (visto[i].f == f) { m = visto[i].m; break; }
  if (!m) {
    id pipe = (__bridge id)(void *)((char *)d->p - nf_o_pipe); NSString *nome = [object_getIvar(pipe, nf_i_frag) valueForKey:@"name"];
    m = ![nome hasPrefix:@"imp_"] ? GERAL_LE : [nome isEqual:@"imp_solid_fill_fragment_main"] ? COR : [nome isEqual:@"imp_glyph_atlas_fragment_main"] ? LETRA : [nome isEqual:@"imp_rrect_blur_fragment_main"] ? SOMBRA : [nome containsString:@"framebuffer"] ? GERAL_LE : GERAL;
    if (n < 64) { visto[n].f = f; visto[n++].m = m; }
  }
  if (m == LETRA) {      // figurinhas coloridas e atlas de outro formato ficam com o shader
    const __isim_mtl_texture *t = d->fargs.textures[0]; const float *u = d->fargs.buffers[0]; int usa = 0; float alfa = 1; if (d->constant_value && d->p->fs_constants && d->constant_value(d->p->fs_constants, 0, &alfa, 4)) usa = 1; (void)usa;
    if (!t || !u || !d->fargs.samplers[0] || u[0] == 1 || !((t->format == 1 && alfa == 1) || (t->format == 10 && alfa != 1) || ((t->format == 70 || t->format == 80) && alfa == 1))) return GERAL;
  }
  return m == COR && !d->fargs.buffers[0] ? GERAL : m;
}
#define NF_ALVO(e, o) ((alvo_cor *)((char *)(__bridge void *)(e) + (o)))
@interface NFPassada : NSObject { @public alvo_cor de, para; id tex; BOOL le; } @end @implementation NFPassada @end
static char nf_ps;
static const __isim_mtl_texture *nf_desc(id t) { return (void *)((char *)(__bridge void *)t + ivar_getOffset(class_getInstanceVariable(object_getClass(t), "_desc"))); }
static alvo_cor nf_alvo(id t) { const __isim_mtl_texture *d = nf_desc(t); return (alvo_cor){d->levels[0], d->level_bpr[0], d->width, d->height, d->format}; }
static void (*nf_ft)(id, SEL, id, unsigned long);
static void nf_textura(id e, SEL s, id t, unsigned long i) { NFPassada *p = objc_getAssociatedObject(e, &nf_ps); if (p && t == p->tex) p->le = YES; nf_ft(e, s, t, i); }
static id (*nf_ei)(id, SEL, id, id);
static id nf_enc_init(id e, SEL s, id cb, id desc) {
  desc = [desc copy]; id cs = [desc valueForKey:@"colorAttachments"], zs = [desc valueForKey:@"depthAttachment"], ss = [desc valueForKey:@"stencilAttachment"];
  id a = ((id (*)(id, SEL, unsigned long))objc_msgSend)(cs, sel_registerName("objectAtIndexedSubscript:"), 0), de = [a valueForKey:@"texture"], para = [a valueForKey:@"resolveTexture"];
  // O simulador guarda um valor por ponto mesmo com suavização. Desenhar direto no destino evita copiar a tela inteira,
  // menos quando a passada lê o próprio destino (vidro e outros efeitos sobre o fundo), o que só se sabe no fim dela.
  NFPassada *ps = nil; int (^num)(id, NSString *) = ^(id o, NSString *k) { return [[o valueForKey:k] intValue]; };
  if (de && para && num(a, @"storeAction") == 2 && num(a, @"loadAction") != 1 && !num(a, @"level") && !num(a, @"slice") && !num(a, @"resolveLevel") && !num(a, @"resolveSlice") && num(de, @"pixelFormat") == num(para, @"pixelFormat") && num(de, @"width") == num(para, @"width") && num(de, @"height") == num(para, @"height")) {
    ps = [NFPassada new]; ps->de = nf_alvo(de); ps->para = nf_alvo(para); ps->tex = para;
    ((void (*)(id, SEL, id))objc_msgSend)(cb, sel_registerName("addCommand:"), ^{ if (!ps->le) nf_troca(&ps->de, &ps->para); });
  }
  int fino = de && num(de, @"sampleCount") > 1; ((void (*)(id, SEL, id))objc_msgSend)(cb, sel_registerName("addCommand:"), ^{ nf_suave(fino); });
  BOOL lz = [zs valueForKey:@"texture"] && [[zs valueForKey:@"loadAction"] intValue] == 2, ls = [ss valueForKey:@"texture"] && [[ss valueForKey:@"loadAction"] intValue] == 2, juntos = lz && ls && [zs valueForKey:@"texture"] == [ss valueForKey:@"texture"];
  float z = [[zs valueForKey:@"clearDepth"] floatValue]; uint8_t st = (uint8_t)[[ss valueForKey:@"clearStencil"] intValue]; int fz = [[[zs valueForKey:@"texture"] valueForKey:@"pixelFormat"] intValue];
  juntos = juntos && fz == 260; BOOL so_z = lz && !juntos && fz == 252, so_s = ls && !juntos && [[[ss valueForKey:@"texture"] valueForKey:@"pixelFormat"] intValue] == 253;
  if (juntos || so_z) [zs setValue:@0 forKey:@"loadAction"]; if (juntos || so_s) [ss setValue:@0 forKey:@"loadAction"];
  e = nf_ei(e, s, cb, desc); if (e && ps) objc_setAssociatedObject(e, &nf_ps, ps, OBJC_ASSOCIATION_RETAIN); if (!e || !(juntos || so_z || so_s)) return e;
  alvo_cor tz = *NF_ALVO(e, nf_o_depth), ts = *NF_ALVO(e, nf_o_sten);
  ((void (*)(id, SEL, id))objc_msgSend)(e, sel_registerName("_isim_addCommand:"), ^{
    uint8_t v[8] = {0}; memcpy(v, &z, 4); if (juntos) { v[4] = st; nf_enche(&tz, v, 8); } if (so_z) nf_enche(&tz, v, 4); if (so_s) nf_enche(&ts, &st, 1);
  });
  return e;
}
static void (*nf_ee)(id, SEL);
static void nf_enc_fim(id e, SEL s) {
  if (!*((char *)(__bridge void *)e + nf_o_fim)) {
    NFPassada *p = objc_getAssociatedObject(e, &nf_ps); ((void (*)(id, SEL, id))objc_msgSend)(e, sel_registerName("_isim_addCommand:"), ^{ nf_termina(); nf_troca(0, 0); });
    if (p && !p->le) [((id (*)(id, SEL, unsigned long))objc_msgSend)([object_getIvar(e, nf_i_pass) valueForKey:@"colorAttachments"], sel_registerName("objectAtIndexedSubscript:"), 0) setValue:@1 forKey:@"storeAction"];      // já está no destino
  }
  nf_ee(e, s);
}
static void nf_desenho(void) {
  nf_enc = NSClassFromString(@"ISIMMTLRenderCommandEncoder"); Class p = NSClassFromString(@"ISIMMTLRenderPipelineState");
  Ivar a = class_getInstanceVariable(p, "_p"), z = class_getInstanceVariable(nf_enc, "_depth"), t = class_getInstanceVariable(nf_enc, "_stencil"), f = class_getInstanceVariable(nf_enc, "_ended"); nf_i_frag = class_getInstanceVariable(p, "_fragment"); nf_i_pass = class_getInstanceVariable(nf_enc, "_pass");
  Method i = class_getInstanceMethod(nf_enc, sel_registerName("initWithCommandBuffer:descriptor:")), q = class_getInstanceMethod(nf_enc, sel_registerName("endEncoding")), x = class_getInstanceMethod(nf_enc, sel_registerName("setFragmentTexture:atIndex:"));
  if (!x || !nf_i_pass || !a || !z || !t || !f || !nf_i_frag || !i || !q || !class_getInstanceMethod(nf_enc, sel_registerName("_isim_addCommand:"))) return;
  nf_o_pipe = ivar_getOffset(a); nf_o_depth = ivar_getOffset(z); nf_o_sten = ivar_getOffset(t); nf_o_fim = ivar_getOffset(f);
  if (!nf_desenho_liga()) { NSLog(@"NoMac: o desenho rápido do Flutter não ligou, fica o do simulador"); return; }
  nf_ei = (void *)method_setImplementation(i, (IMP)nf_enc_init); nf_ee = (void *)method_setImplementation(q, (IMP)nf_enc_fim); nf_ft = (void *)method_setImplementation(x, (IMP)nf_textura);
}
// A tela do NoMac mostra 2 pontos por ponto do iPhone. Desenhar em 3 e reduzir depois custava mais que o dobro e não aparecia.
static CGFloat (*nf_es)(id, SEL);
static CGFloat nf_escala(id t, SEL s) { CGFloat e = nf_es(t, s); return e > 2 ? 2 : e; }
__attribute__((constructor)) static void nf_liga(void) {
  nf_desenho();
  Method es = class_getInstanceMethod(NSClassFromString(@"UIScreen"), sel_registerName("scale")); if (es) nf_es = (void *)method_setImplementation(es, (IMP)nf_escala);
  Method rc = class_getInstanceMethod(NSString.class, @selector(rangeOfComposedCharacterSequenceAtIndex:)); nf_rc = (void *)method_setImplementation(rc, (IMP)nf_letra);
  Method th = class_getInstanceMethod(NSThread.class, @selector(name)); nf_nt = (void *)method_setImplementation(th, (IMP)nf_thread);
  Method u = class_getClassMethod(NSURL.class, @selector(fileURLWithPath:)); nf_url = (void *)method_setImplementation(u, (IMP)nf_pasta);
  Class d = NSClassFromString(@"ISIMMTLDevice"); class_addMethod(d, sel_registerName("supportsFeatureSet:"), (IMP)nf_sim, "B@:Q");
  Method m = class_getInstanceMethod(d, sel_registerName("newLibraryWithData:error:")); if (m) nf_lib = (void *)method_setImplementation(m, (IMP)nf_dados);
}
// No Metal, o índice só de uns (0xFFFF ou 0xFFFFFFFF) termina uma tira e começa outra; o Flutter usa isso nas formas com várias partes.
// O simulador lia esse índice como um vértice, fora da memória, e o app fechava. Aqui cada tira vira um desenho.
// O Flutter já escreveu os índices quando pede o desenho, então dá para ler agora.
typedef void (*nf_pede)(id, SEL, unsigned long, unsigned long, unsigned long, id, unsigned long);
static nf_pede nf_tira;
static void nf_tiras(id e, SEL s, unsigned long tipo, unsigned long n, unsigned long it, id b, unsigned long o) {
  const char *p = ((void *(*)(id, SEL))objc_msgSend)(b, sel_registerName("contents"));
  if ((tipo != 2 && tipo != 4) || !p) { nf_tira(e, s, tipo, n, it, b, o); return; }      // 2: tira de linhas; 4: tira de triângulos
  unsigned long z = it ? 4 : 2, ini = 0; p += o;
  for (unsigned long i = 0; i <= n; i++) {
    if (i < n && (it ? ((const unsigned *)p)[i] != 0xffffffffu : ((const unsigned short *)p)[i] != 0xffffu)) continue;
    if (i > ini) nf_tira(e, s, tipo, i - ini, it, b, o + ini * z);
    ini = i + 1;
  }
}
static id (*nf_folha)(id, SEL);
static id nf_prox(id l, SEL s) { if (![l valueForKey:@"device"]) { extern id nf_placa(void) __asm__("_MTLCreateSystemDefaultDevice"); [l setValue:nf_placa() forKey:@"device"]; } return nf_folha(l, s); }
// print() do Dart vai para o registro; o endereço da edição ao vivo vai para o arquivo que o flutter.sh espera
// Mostrar o quadro: o simulador copiava a tela três vezes, um byte por vez, com o desenho seguinte esperando. Aqui é uma cópia só, em outra linha.
static Ivar nf_i_lay, nf_i_tex; static char nf_ja;
static void nf_solta(void *info, const void *p, size_t n) { CFRelease(info); }
static void nf_mostra(id dr) {
  id lay = object_getIvar(dr, nf_i_lay), tex = object_getIvar(dr, nf_i_tex); const __isim_mtl_texture *t = nf_desc(tex);
  CGDataProviderRef p = CGDataProviderCreateWithData((__bridge_retained void *)tex, t->levels[0], (size_t)t->level_bpr[0] * t->height, nf_solta); CGColorSpaceRef c = CGColorSpaceCreateDeviceRGB(); BOOL op = [[lay valueForKey:@"opaque"] boolValue];
  CGImageRef i = CGImageCreate(t->width, t->height, 8, 32, t->level_bpr[0], c, (t->format == 80 ? kCGBitmapByteOrder32Little | (op ? kCGImageAlphaNoneSkipFirst : kCGImageAlphaPremultipliedFirst) : (op ? kCGImageAlphaNoneSkipLast : kCGImageAlphaPremultipliedLast)), p, 0, true, kCGRenderingIntentDefault);
  CGColorSpaceRelease(c); CGDataProviderRelease(p); if (!i) return; id im = (__bridge_transfer id)i;
  dispatch_async(dispatch_get_main_queue(), ^{ [lay setValue:im forKey:@"contents"]; });
}
static void (*nf_pr)(id, SEL);
static void nf_present(id d, SEL s) {   static dispatch_queue_t fila; static dispatch_once_t um; dispatch_once(&um, ^{ fila = dispatch_queue_create("nomac.mostra", DISPATCH_QUEUE_SERIAL); });
  int f = [[object_getIvar(d, nf_i_tex) valueForKey:@"pixelFormat"] intValue];
  if (f != 80 && f != 70) nf_pr(d, s);
  else if (!objc_getAssociatedObject(d, &nf_ja)) { objc_setAssociatedObject(d, &nf_ja, @YES, OBJC_ASSOCIATION_RETAIN); dispatch_async(fila, ^{ @autoreleasepool { nf_mostra(d); } }); }      // a textura volta para a fila quando o último dono solta o quadro
}
static void nf_diz(id c, SEL s, NSString *m) {
  NSRange r = [m rangeOfString:@"Dart VM service is listening on "]; NSString *arq = [NSBundle.mainBundle objectForInfoDictionaryKey:@"NoMacVivo"];
  const char *extra = getenv("NOMAC_EXTRA"); if (arq && extra) arq = [arq stringByAppendingFormat:@".%s", extra];      // cada tamanho de iPhone tem o seu
  if (r.length) { if (arq) [[m substringFromIndex:NSMaxRange(r)] writeToFile:arq atomically:YES encoding:NSUTF8StringEncoding error:nil]; return; }
  NSLog(@"%@", m);
}
__attribute__((visibility("default"))) void NoMacFlutterLiga(void) { Method g = class_getClassMethod(NSClassFromString(@"FlutterLogger"), sel_registerName("logDirect:")); if (g) method_setImplementation(g, (IMP)nf_diz);
  Method m = class_getClassMethod(NSClassFromString(@"FlutterMetalLayer"), sel_registerName("enabled")); if (m) method_setImplementation(m, (IMP)nf_nao);
  Method t = class_getInstanceMethod(NSClassFromString(@"ISIMMTLRenderCommandEncoder"), sel_registerName("drawIndexedPrimitives:indexCount:indexType:indexBuffer:indexBufferOffset:")); if (t) nf_tira = (nf_pede)method_setImplementation(t, (IMP)nf_tiras);
  Class dr = NSClassFromString(@"_CAMetalDrawable") ?: NSClassFromString(@"Metal._CAMetalDrawable"); Method pr = class_getInstanceMethod(dr, sel_registerName("present")); nf_i_lay = class_getInstanceVariable(dr, "_layer"); nf_i_tex = class_getInstanceVariable(dr, "_texture"); if (pr && nf_i_lay && nf_i_tex) nf_pr = (void *)method_setImplementation(pr, (IMP)nf_present);
  Method f = class_getInstanceMethod(NSClassFromString(@"CAMetalLayer"), sel_registerName("nextDrawable")); nf_folha = (void *)method_setImplementation(f, (IMP)nf_prox); }
