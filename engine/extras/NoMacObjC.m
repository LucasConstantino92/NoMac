#import "NoMacShared.h"
#import "NoMacObjC.h"
#import <UIKit/UIKit.h>
#import <objc/message.h>
#import <dlfcn.h>
#import <objc/runtime.h>
#import <pthread.h>

@implementation NSDictionary (NoMacExtras)
- (NSArray *)keysSortedByValueWithOptions:(NSSortOptions)opts usingComparator:(NSComparator)cmptr {
  return [self.allKeys sortedArrayWithOptions:opts usingComparator:^NSComparisonResult(id a, id b) { return cmptr(self[a], self[b]); }];
}
@end

// Copiar um dicionário que não existe dá um vazio no iPhone; no motor derrubava o app.
static void *(*dicionarioDe)(void *, SEL, void *);
static void *dicionario(void *eu, SEL s, void *outro) { return dicionarioDe(eu, s, outro ?: (__bridge void *)@{}); }
// A lista de chamadas da thread. A do motor cai em função async do Swift, que guarda a pilha marcada num bit alto.
static NSArray *chamadas(Class eu, SEL s) {
  NSMutableArray *r = [NSMutableArray array];
  uintptr_t fim = (uintptr_t)pthread_get_stackaddr_np(pthread_self()), q = (uintptr_t)__builtin_frame_address(0), antes = 0;
  while (q > antes && !(q & 7) && q + 16 <= fim && r.count < 256) {
    uintptr_t *p = (uintptr_t *)q;
    if (!p[1]) break;
    [r addObject:@(p[1])];
    antes = q; q = p[0] & ~(1UL << 60);
  }
  return r;
}
// O motor confere o certificado do servidor por conta própria e não o entrega ao app. Sem ele, as bibliotecas pedem a conferência normal.
static void *semCertificado(id eu, SEL s) { return NULL; }
// UTF-32 com a ordem dos bytes escolhida, que o motor não conhece (o Google Analytics conta letras assim).
#define ALTO(c) (((c) & 0xFC00) == 0xD800)
#define BAIXO(c) (((c) & 0xFC00) == 0xDC00)
static BOOL utf32(NSStringEncoding e) { return e == 0x9c000100 || e == 0x98000100; }
static NSUInteger (*tamanhoDe)(id, SEL, NSStringEncoding);
static NSUInteger tamanho(NSString *t, SEL s, NSStringEncoding e) {
  if (!utf32(e)) return tamanhoDe(t, s, e);
  NSUInteger n = 0, l = t.length;
  for (NSUInteger i = 0; i < l; i++, n += 4)
    if (ALTO([t characterAtIndex:i]) && i + 1 < l && BAIXO([t characterAtIndex:i + 1])) i++;
  return n;
}
static BOOL (*bytesDe)(id, SEL, void *, NSUInteger, NSUInteger *, NSStringEncoding, NSStringEncodingConversionOptions, NSRange, NSRangePointer);
static BOOL bytes(NSString *t, SEL s, void *b, NSUInteger max, NSUInteger *usado, NSStringEncoding e, NSStringEncodingConversionOptions o, NSRange r, NSRangePointer resto) {
  if (!utf32(e)) return bytesDe(t, s, b, max, usado, e, o, r, resto);
  NSUInteger i = r.location, fim = NSMaxRange(r), n = 0;
  while (i < fim && n + 4 <= max) {
    uint32_t c = [t characterAtIndex:i++];
    if (ALTO(c) && i < fim && BAIXO([t characterAtIndex:i])) c = ((c - 0xD800) << 10) + ([t characterAtIndex:i++] - 0xDC00) + 0x10000;
    if (e == 0x98000100) c = __builtin_bswap32(c);
    if (b) memcpy((char *)b + n, &c, 4);
    n += 4;
  }
  if (usado) *usado = n;
  if (resto) *resto = NSMakeRange(i, fim - i);
  return n > 0;
}
id nomac_le_json(id dados, unsigned long opcoes, id *erro) { NSError *e; id r = [NSJSONSerialization JSONObjectWithData:dados options:opcoes error:&e]; *erro = e; return r; }
void nomac_junta(Class de, NSString *para) {
  Class c = NSClassFromString(para);
  for (int k = 0; c && k < 2; k++) {      // os métodos do objeto e depois os da classe
    unsigned n = 0;
    Method *m = class_copyMethodList(k ? object_getClass(de) : de, &n);
    for (unsigned i = 0; i < n; i++)
      if (method_getName(m[i]) != @selector(load)) class_replaceMethod(k ? object_getClass(c) : c, method_getName(m[i]), method_getImplementation(m[i]), method_getTypeEncoding(m[i]));
    free(m);
  }
}
@interface NoMacAcertos : NSObject
@end
@implementation NoMacAcertos
+ (void)load {
  Method m = class_getInstanceMethod(NSDictionary.class, @selector(initWithDictionary:));
  class_addMethod(NSClassFromString(@"NSURLProtectionSpace"), @selector(serverTrust), (IMP)semCertificado, "^{__SecTrust=}@:");
  Method t = class_getInstanceMethod(NSString.class, @selector(lengthOfBytesUsingEncoding:));
  if (t) tamanhoDe = (void *)method_setImplementation(t, (IMP)tamanho);
  Method b = class_getInstanceMethod(NSString.class, @selector(getBytes:maxLength:usedLength:encoding:options:range:remainingRange:));
  if (b) bytesDe = (void *)method_setImplementation(b, (IMP)bytes);
  Method p = class_getClassMethod(NSThread.class, @selector(callStackReturnAddresses));
  if (p) method_setImplementation(p, (IMP)chamadas);
  if (m) dicionarioDe = (void *)method_setImplementation(m, (IMP)dicionario);
}
@end
@implementation NSDictionary (NoMacEscreve)
- (instancetype)initWithContentsOfFile:(NSString *)caminho { NSDictionary *d = [NSDictionary dictionaryWithContentsOfFile:caminho]; return d ? [self initWithDictionary:d] : nil; }
- (instancetype)initWithContentsOfURL:(NSURL *)url { NSDictionary *d = [NSDictionary dictionaryWithContentsOfURL:url]; return d ? [self initWithDictionary:d] : nil; }
- (BOOL)writeToURL:(NSURL *)url atomically:(BOOL)junto { return url.isFileURL && [self writeToFile:url.path atomically:junto]; }
@end
// Só existe um NSNull no iPhone, mesmo pedindo outro, e há quem compare pelo endereço (o Flutter).
static NSNull *nulo;
@implementation NSNull (NoMacUnico)
+ (void)load { nulo = [NSNull null]; }
- (instancetype)init { return nulo ?: self; }
@end
@interface NSCharacterSet (NoMacDentro)
@property (copy) id test;      // como o motor guarda o conjunto: um bloco que responde se a letra é dele
@end
@implementation NSCharacterSet (NoMacExtras)
// Os acentos e sinais que se juntam à letra anterior.
+ (NSCharacterSet *)nonBaseCharacterSet {
  static NSCharacterSet *c; static dispatch_once_t uma;
  dispatch_once(&uma, ^{
    static const unsigned f[][2] = {{0x300, 0x36F}, {0x483, 0x489}, {0x591, 0x5BD}, {0x610, 0x61A}, {0x64B, 0x65F}, {0x6D6, 0x6DC}, {0x900, 0x903}, {0x93A, 0x94F}, {0xE31, 0xE31}, {0xE34, 0xE3A}, {0xE47, 0xE4E}, {0x1AB0, 0x1AFF}, {0x1DC0, 0x1DFF}, {0x20D0, 0x20FF}, {0x302A, 0x302F}, {0x3099, 0x309A}, {0xFE00, 0xFE0F}, {0xFE20, 0xFE2F}};
    NSMutableCharacterSet *m = [NSMutableCharacterSet new];
    for (size_t i = 0; i < sizeof f / sizeof *f; i++) [m addCharactersInRange:NSMakeRange(f[i][0], f[i][1] - f[i][0] + 1)];
    c = [m copy];
  });
  return c;
}
@end
@implementation NSMutableCharacterSet (NoMacExtras)
- (void)formIntersectionWithCharacterSet:(NSCharacterSet *)outro { [self invert]; [self formUnionWithCharacterSet:outro.invertedSet]; [self invert]; }
- (void)addCharactersInRange:(NSRange)f { [self formUnionWithCharacterSet:[NSCharacterSet characterSetWithRange:f]]; }
- (void)removeCharactersInRange:(NSRange)f { [self formIntersectionWithCharacterSet:[NSCharacterSet characterSetWithRange:f].invertedSet]; }
- (void)invert { self.test = self.invertedSet.test; }
@end
@implementation NSMutableArray (NoMacExtras)
- (void)sortUsingFunction:(NSInteger (*)(id, id, void *))f context:(void *)c { [self sortUsingComparator:^NSComparisonResult(id a, id b) { return (NSComparisonResult)f(a, b, c); }]; }
@end
@implementation NSAssertionHandler
+ (NSAssertionHandler *)currentHandler { static NSAssertionHandler *h; static dispatch_once_t uma; dispatch_once(&uma, ^{ h = [self new]; }); return h; }
static void falhou(NSString *onde, NSString *arquivo, NSInteger linha, NSString *texto, va_list a) {
  NSString *t = texto ? [[NSString alloc] initWithFormat:texto arguments:a] : @"";
  NSLog(@"*** Assertion failure in %@, %@:%ld", onde, arquivo, (long)linha);
  @throw [NSException exceptionWithName:NSInternalInconsistencyException reason:t userInfo:nil];
}
- (void)handleFailureInMethod:(SEL)m object:(id)q file:(NSString *)f lineNumber:(NSInteger)l description:(NSString *)t, ... { va_list a; va_start(a, t); falhou([NSString stringWithFormat:@"-[%@ %@]", [q class], NSStringFromSelector(m)], f, l, t, a); }
- (void)handleFailureInFunction:(NSString *)n file:(NSString *)f lineNumber:(NSInteger)l description:(NSString *)t, ... { va_list a; va_start(a, t); falhou(n, f, l, t, a); }
@end
@implementation NSDate (NoMacExtras)
+ (NSTimeInterval)timeIntervalSinceReferenceDate { return NSDate.date.timeIntervalSinceReferenceDate; }
@end
@implementation UIButton (NoMacExtras)
- (UIEdgeInsets)imageEdgeInsets { return [objc_getAssociatedObject(self, _cmd) UIEdgeInsetsValue]; }
- (void)setImageEdgeInsets:(UIEdgeInsets)m { objc_setAssociatedObject(self, @selector(imageEdgeInsets), [NSValue valueWithUIEdgeInsets:m], OBJC_ASSOCIATION_RETAIN); }
- (UIEdgeInsets)titleEdgeInsets { return [objc_getAssociatedObject(self, _cmd) UIEdgeInsetsValue]; }
- (void)setTitleEdgeInsets:(UIEdgeInsets)m { objc_setAssociatedObject(self, @selector(titleEdgeInsets), [NSValue valueWithUIEdgeInsets:m], OBJC_ASSOCIATION_RETAIN); }
@end
@implementation NSBundle (NoMacExtras)
- (instancetype)initWithURL:(NSURL *)url { return url.isFileURL ? [self initWithPath:url.path] : nil; }
- (NSArray *)pathsForResourcesOfType:(NSString *)tipo inDirectory:(NSString *)pasta {
  NSString *base = self.resourcePath ?: self.bundlePath;
  if (pasta.length) base = [base stringByAppendingPathComponent:pasta];
  NSMutableArray *r = [NSMutableArray array];
  for (NSString *n in [NSFileManager.defaultManager contentsOfDirectoryAtPath:base error:NULL])
    if (!tipo.length || [n.pathExtension isEqualToString:tipo]) [r addObject:[base stringByAppendingPathComponent:n]];
  return r;
}
+ (NSArray *)preferredLocalizationsFromArray:(NSArray *)tem forPreferences:(NSArray *)quer {
  for (NSString *q in quer ?: NSLocale.preferredLanguages) {
    for (NSString *p = q; p.length; p = [p rangeOfString:@"-" options:NSBackwardsSearch].location == NSNotFound ? nil : [p substringToIndex:[p rangeOfString:@"-" options:NSBackwardsSearch].location])
      for (NSString *t in tem) if ([t caseInsensitiveCompare:p] == NSOrderedSame) return @[ t ];
  }
  return tem.count ? @[ tem[0] ] : @[];
}
@end
@implementation UNCalendarNotificationTrigger (NoMacExtras)
+ (instancetype)triggerWithDateMatchingComponents:(NSDateComponents *)d repeats:(BOOL)repete {
  NSMutableDictionary *v = [NSMutableDictionary dictionary];
  for (NSString *k in @[ @"year", @"month", @"day", @"hour", @"minute", @"second", @"weekday" ]) {
    NSInteger n = [[d valueForKey:k] integerValue];
    if (n != NSDateComponentUndefined) v[k] = @(n);
  }
  return [[self alloc] initWithComponentValues:v repeats:repete];
}
@end
@implementation NSObject (NoMacTLS)
- (tls_protocol_version_t)TLSMinimumSupportedProtocolVersion { return tls_protocol_version_TLSv12; }
- (void)setTLSMinimumSupportedProtocolVersion:(tls_protocol_version_t)v {}
@end

// O simulador desenha sem HDR.
@implementation UIGraphicsImageRendererFormat (NoMacExtras)
- (BOOL)prefersExtendedRange { return NO; }
- (void)setPrefersExtendedRange:(BOOL)on {}
@end

// A fila atual fica em uma variável que o motor não expõe, mas dispatch_queue_get_label(NULL) a lê logo no início (igual a
// rn/compat/NoMacCompat.m). Se o código do motor mudar, vale a aproximação: a principal, ou uma comum.
dispatch_queue_t dispatch_get_current_queue(void) {
#if defined(__x86_64__)
  const unsigned char *f = (const unsigned char *)(void *)dispatch_queue_get_label;
  if (f[9] == 0x48 && f[10] == 0x8d && f[11] == 0x3d && f[16] == 0xff && f[17] == 0x17) {
    int d; __builtin_memcpy(&d, f + 12, 4);
    void **v = (void **)(f + 16 + d);
    void *q = *((void **(*)(void *))v[0])(v);
    if (q) return (__bridge dispatch_queue_t)q;
  }
#endif
  return NSThread.isMainThread ? dispatch_get_main_queue() : dispatch_get_global_queue(QOS_CLASS_DEFAULT, 0);
}

// No iPhone, uma camada nova pede o ajuste de quem a recebeu, e layoutIfNeeded desce até as camadas de dentro.
static IMP troca(Class dona, SEL qual, id bloco) {
  Method m = class_getInstanceMethod(dona, qual);
  return m ? method_setImplementation(m, imp_implementationWithBlock(bloco)) : NULL;
}
static void desce(CALayer *l, void (*real)(id, SEL), int fundo) {
  real(l, @selector(layoutIfNeeded));
  if (fundo > 60) return;
  // As camadas das telas (UIView) o motor já ajusta.
  for (CALayer *s in l.sublayers.copy) if (![(id)s.delegate isKindOfClass:UIView.class]) desce(s, real, fundo + 1);
}
// presentationLayer: no iPhone é uma cópia da mesma classe, feita por init(layer:). O motor devolve uma CALayer comum, e o
// Swift lia nela os campos da classe do app: valores sem sentido e quedas. Aqui a cópia certa recebe os valores do momento.
static double valorAgora(CALayer *l, CABasicAnimation *a, double de, double ate) {
  CFTimeInterval t = [l convertTime:CACurrentMediaTime() fromLayer:nil] - a.beginTime;
  double d = a.duration > 0 ? a.duration : 0.25, v = t * a.speed / d + a.timeOffset / d, total = a.repeatDuration > 0 ? a.repeatDuration / d : a.repeatCount > 0 ? a.repeatCount : 1;
  v = v < 0 ? 0 : v > total ? total : v;
  double p = v >= total ? 1 : v - floor(v);
  if (a.autoreverses && ((long)v & 1)) p = 1 - p;
  return de + (ate - de) * p;
}
static CALayer *momento(CALayer *l, CALayer *p) {
  if (!p || p.class == l.class || class_getMethodImplementation(p.class, @selector(initWithLayer:)) == class_getMethodImplementation(l.class, @selector(initWithLayer:))) return p;
  CALayer *c = [[l.class alloc] initWithLayer:l];
  if (!c) return p;
  [CATransaction begin]; CATransaction.disableActions = YES;
  c.anchorPoint = p.anchorPoint; c.bounds = p.bounds; c.position = p.position; c.zPosition = p.zPosition; c.transform = p.transform; c.opacity = p.opacity;
  c.backgroundColor = p.backgroundColor; c.cornerRadius = p.cornerRadius; c.borderWidth = p.borderWidth; c.borderColor = p.borderColor;
  c.shadowOpacity = p.shadowOpacity; c.shadowRadius = p.shadowRadius; c.shadowOffset = p.shadowOffset; c.shadowColor = p.shadowColor;
  for (NSString *k in l.animationKeys) {
    CABasicAnimation *a = (id)[l animationForKey:k];
    if (![a isKindOfClass:CABasicAnimation.class] || !a.keyPath || [p respondsToSelector:NSSelectorFromString(a.keyPath)] || ![c respondsToSelector:NSSelectorFromString(a.keyPath)]) continue;
    id de = a.fromValue ?: [l valueForKey:a.keyPath], ate = a.toValue ?: [l valueForKey:a.keyPath];
    if ([de isKindOfClass:NSNumber.class] && [ate isKindOfClass:NSNumber.class]) [c setValue:@(valorAgora(l, a, [de doubleValue], [ate doubleValue])) forKey:a.keyPath];
  }
  [CATransaction commit];
  objc_setAssociatedObject(c, sel_registerName("nomacModelo"), l, OBJC_ASSOCIATION_RETAIN);
  return c;
}
// Campos dinâmicos de uma camada (@NSManaged, @dynamic): no iPhone o CALayer cria a leitura e a escrita, pede a ação da
// mudança e redesenha a cada quadro enquanto uma animação deles corre. É assim que o Lottie anda.
static NSString *campoDinamico(Class c, SEL sel, char *tipo) {
  NSString *n = NSStringFromSelector(sel);
  BOOL grava = [n hasPrefix:@"set"] && [n hasSuffix:@":"] && n.length > 4;
  if (grava) n = [[n substringWithRange:NSMakeRange(3, 1)].lowercaseString stringByAppendingString:[n substringWithRange:NSMakeRange(4, n.length - 5)]];
  objc_property_t p = [n containsString:@":"] ? NULL : class_getProperty(c, n.UTF8String);
  char *d = p ? property_copyAttributeValue(p, "D") : NULL, *t = d ? property_copyAttributeValue(p, "T") : NULL;
  *tipo = t ? *t : 0;
  free(d); free(t);
  return *tipo ? n : nil;
}
static NSMutableDictionary *campos(CALayer *l) {
  static char chave;
  NSMutableDictionary *d = objc_getAssociatedObject(l, &chave);
  if (!d) objc_setAssociatedObject(l, &chave, d = [NSMutableDictionary new], OBJC_ASSOCIATION_RETAIN);
  return d;
}
static id campoLe(CALayer *l, NSString *n) { return campos(l)[n] ?: [l.class defaultValueForKey:n]; }
static void campoGrava(CALayer *l, NSString *n, id v) {
  id<CAAction> a = CATransaction.disableActions ? nil : [l actionForKey:n];
  campos(l)[n] = v;
  if (a && (id)a != NSNull.null) [a runActionForKey:n object:l arguments:nil];
  if ([l.class needsDisplayForKey:n]) [l setNeedsDisplay];
}
#define CAMPO(letra, T, ler) case letra: \
    return class_addMethod(c, sel, grava ? imp_implementationWithBlock(^(CALayer *l, T v) { campoGrava(l, n, @(v)); }) : imp_implementationWithBlock(^T(CALayer *l) { return (T)[campoLe(l, n) ler]; }), grava ? "v@:" #T : #T "@:")
static BOOL criaCampo(Class c, SEL sel) {
  char tipo;
  NSString *n = campoDinamico(c, sel, &tipo);
  if (!n) return NO;
  BOOL grava = [NSStringFromSelector(sel) hasSuffix:@":"];
  switch (tipo) {
    CAMPO('d', double, doubleValue); CAMPO('f', float, floatValue); CAMPO('B', BOOL, boolValue); CAMPO('c', char, charValue);
    CAMPO('q', long long, longLongValue); CAMPO('Q', unsigned long long, unsignedLongLongValue); CAMPO('i', int, intValue); CAMPO('I', unsigned, unsignedIntValue);
    case '@': return class_addMethod(c, sel, grava ? imp_implementationWithBlock(^(CALayer *l, id v) { campoGrava(l, n, v); }) : imp_implementationWithBlock(^id(CALayer *l) { return campoLe(l, n); }), grava ? "v@:@" : "@@:");
  }
  return NO;
}
// Uma animação de campo que pede desenho chama display a cada quadro, até acabar.
@interface NoMacQuadro : NSObject { @public __weak CALayer *camada; } @end
@implementation NoMacQuadro
- (void)passo:(CADisplayLink *)link {
  CALayer *l = camada;
  BOOL corre = NO;
  for (NSString *k in l.animationKeys) {
    CAPropertyAnimation *a = (id)[l animationForKey:k];
    char t;
    if ([a isKindOfClass:CAPropertyAnimation.class] && a.keyPath && campoDinamico(l.class, NSSelectorFromString(a.keyPath), &t) && [l.class needsDisplayForKey:a.keyPath]) corre = YES;
  }
  if (corre) { [l setNeedsDisplay]; return; }
  [link invalidate];
  if (l) objc_setAssociatedObject(l, sel_registerName("nomacQuadro"), nil, OBJC_ASSOCIATION_RETAIN);
}
@end
static void ligaCampos(void) {
  Class meta = object_getClass(CALayer.class);
  SEL resolve = @selector(resolveInstanceMethod:);
  BOOL (*antes)(id, SEL, SEL) = (BOOL (*)(id, SEL, SEL))class_getMethodImplementation(meta, resolve);
  class_replaceMethod(meta, resolve, imp_implementationWithBlock(^BOOL(Class c, SEL sel) { return criaCampo(c, sel) || antes(c, resolve, sel); }), "B@::");
  __block void (*poe)(id, SEL, id, id); poe = (void (*)(id, SEL, id, id))troca(CALayer.class, @selector(addAnimation:forKey:), ^(CALayer *l, CAPropertyAnimation *a, NSString *k) {
    poe(l, @selector(addAnimation:forKey:), a, k);
    char t;
    if (![a isKindOfClass:CAPropertyAnimation.class] || !a.keyPath || objc_getAssociatedObject(l, sel_registerName("nomacQuadro"))) return;
    if (!campoDinamico(l.class, NSSelectorFromString(a.keyPath), &t) || ![l.class needsDisplayForKey:a.keyPath]) return;
    NoMacQuadro *q = [NoMacQuadro new]; q->camada = l;
    CADisplayLink *link = [CADisplayLink displayLinkWithTarget:q selector:@selector(passo:)];
    objc_setAssociatedObject(l, sel_registerName("nomacQuadro"), link, OBJC_ASSOCIATION_RETAIN);
    [link addToRunLoop:NSRunLoop.mainRunLoop forMode:NSRunLoopCommonModes];
  });
}
// Um Binding pode ir para outra janela ou outro UIHostingController (avisos, painéis). No iPhone, mudar o valor redesenha todos
// os que o usam; o motor só redesenhava o dono. Com poucas telas SwiftUI vivas, uma avisa as outras.
static void ligaTelas(void) {
  Class tela = objc_getClass("_TtC7SwiftUI12_SUIHostView");
  if (!tela) return;
  // "avisadas" só redesenham porque outra pediu: o que elas pedem durante esse desenho não volta para as outras, senão duas
  // telas ficariam se chamando para sempre.
  NSHashTable *vivas = [NSHashTable weakObjectsHashTable], *avisadas = [NSHashTable weakObjectsHashTable];
  __block BOOL avisando = NO, pediu = NO;
  __block __unsafe_unretained UIView *desenhando = nil;
  void (*pede)(id, SEL) = (void (*)(id, SEL))class_getMethodImplementation(tela, @selector(setNeedsLayout));
  void (*daMae)(id, SEL) = (void (*)(id, SEL))class_getMethodImplementation(class_getSuperclass(tela), @selector(layoutSubviews));
  __block void (*desenha)(id, SEL); desenha = (void (*)(id, SEL))troca(tela, @selector(layoutSubviews), ^(UIView *v) {
    // Algumas bibliotecas (react-native-pager-view) trocam a classe da tela por uma filha criada na hora. Aí o "super" do motor
    // volta para esta mesma classe, sem fim: a segunda chamada é a que devia ir para a classe-mãe.
    if (desenhando == v && object_getClass(v) != tela) { daMae(v, @selector(layoutSubviews)); return; }
    UIView *antes = desenhando;
    desenhando = v;
    BOOL tinha = pediu;
    pediu = NO;
    desenha(v, @selector(layoutSubviews));
    // O motor só sabe as posições na segunda passada; no iPhone já valem na primeira, e quem mede a tela logo depois lia zero.
    // No máximo uma a cada décimo de segundo, para não dobrar o trabalho durante uma animação.
    NSTimeInterval agora = CACurrentMediaTime();
    if (pediu && agora - [objc_getAssociatedObject(v, sel_registerName("nomacPassada")) doubleValue] > 0.1) { objc_setAssociatedObject(v, sel_registerName("nomacPassada"), @(agora), OBJC_ASSOCIATION_RETAIN); desenha(v, @selector(layoutSubviews)); }
    desenhando = antes;
    pediu = tinha;
  });
  // O mesmo cuidado com o toque e com a troca de claro para escuro.
  SEL toca = @selector(hitTest:withEvent:), muda = @selector(traitCollectionDidChange:);
  UIView *(*tocaMae)(id, SEL, CGPoint, id) = (UIView *(*)(id, SEL, CGPoint, id))class_getMethodImplementation(class_getSuperclass(tela), toca);
  __block __unsafe_unretained UIView *tocando = nil, *mudando = nil;
  __block UIView *(*tocaTela)(id, SEL, CGPoint, id); tocaTela = (UIView *(*)(id, SEL, CGPoint, id))troca(tela, toca, ^UIView *(UIView *v, CGPoint p, UIEvent *e) {
    if (tocando == v && object_getClass(v) != tela) return tocaMae(v, toca, p, e);
    UIView *antes = tocando; tocando = v;
    UIView *r = tocaTela(v, toca, p, e);
    tocando = antes; return r;
  });
  void (*mudaMae)(id, SEL, id) = (void (*)(id, SEL, id))class_getMethodImplementation(class_getSuperclass(tela), muda);
  __block void (*mudaTela)(id, SEL, id); mudaTela = (void (*)(id, SEL, id))troca(tela, muda, ^(UIView *v, id t) {
    if (mudando == v && object_getClass(v) != tela) { mudaMae(v, muda, t); return; }
    UIView *antes = mudando; mudando = v;
    mudaTela(v, muda, t);
    mudando = antes;
  });
  class_replaceMethod(tela, @selector(setNeedsLayout), imp_implementationWithBlock(^(UIView *v) {
    pede(v, @selector(setNeedsLayout));
    if (avisando || !NSThread.isMainThread) return;
    [vivas addObject:v];
    if (desenhando == v) { pediu = YES; if ([avisadas containsObject:v]) return; } else [avisadas removeObject:v];
    if (vivas.count < 2 || vivas.count > 8) return;
    avisando = YES;
    for (UIView *o in vivas.allObjects) if (o != v && o != desenhando && o.window && !o.window.hidden) { [avisadas addObject:o]; [o setNeedsLayout]; }
    avisando = NO;
  }), "v@:");
}
// O motor roda as tarefas de uma NSOperationQueue sempre em uma fila comum; no iPhone elas rodam na underlyingQueue.
static __thread void *filaAtual;
static void naFila(NSOperation *op, void (^real)(void)) {
  NSOperationQueue *q = NSOperationQueue.currentQueue;
  dispatch_queue_t f = q && q != NSOperationQueue.mainQueue ? q.underlyingQueue : nil;
  if (!f || f == dispatch_get_main_queue() || filaAtual == (__bridge void *)f) { real(); return; }
  dispatch_sync(f, ^{ void *antes = filaAtual; filaAtual = (__bridge void *)f; real(); filaAtual = antes; });
}
// init(layer:) e init(windowScene:) do motor chamam outro init da classe do app, que ela pode nem ter; no iPhone só o da
// classe do sistema roda.
typedef id (*Constroi)(__attribute__((ns_consumed)) id, SEL, id) NS_RETURNS_RETAINED;
static Constroi copia, janela;
static id NS_RETURNS_RETAINED soDoSistema(Constroi original, Class sistema, __attribute__((ns_consumed)) id eu, SEL cmd, id de) {
  Class minha = object_getClass(eu), base = minha;
  const char *motor = class_getImageName(sistema);
  while (base != sistema && class_getImageName(base) != motor) base = class_getSuperclass(base);
  if (base == minha) return original(eu, cmd, de);
  object_setClass(eu, base);
  id r = original(eu, cmd, de);
  if (r) object_setClass(r, minha);
  return r;
}
static id NS_RETURNS_RETAINED copiaCerta(__attribute__((ns_consumed)) id eu, SEL cmd, id de) { return soDoSistema(copia, CALayer.class, eu, cmd, de); }
static id NS_RETURNS_RETAINED janelaCerta(__attribute__((ns_consumed)) id eu, SEL cmd, id de) { return soDoSistema(janela, UIWindow.class, eu, cmd, de); }
// No iPhone o aviso é um valor que o Swift pode alterar; no motor é um objeto fixo.
@implementation NSNotification (NoMacExtras)
- (void)nomacMudaUserInfo:(NSDictionary *)novo {
  Ivar v = class_getInstanceVariable(object_getClass(self), "_userInfo") ?: class_getInstanceVariable(object_getClass(self), "userInfo");
  if (v) object_setIvarWithStrongDefault(self, v, novo); else NSLog(@"NoMac: aviso sem userInfo editável");
}
@end
@implementation NEHotspotNetwork
- (NSString *)SSID { return @""; }
- (NSString *)BSSID { return @""; }
+ (void)fetchCurrentWithCompletionHandler:(void (^)(NEHotspotNetwork *))pronto { dispatch_async(dispatch_get_global_queue(0, 0), ^{ pronto(nil); }); }
@end
// A barra de status do simulador segue a tela aberta; os pedidos antigos ficam só anotados.
@implementation UIApplication (NoMacExtras)
- (UIStatusBarStyle)statusBarStyle { return [objc_getAssociatedObject(self, _cmd) integerValue]; }
- (void)setStatusBarStyle:(UIStatusBarStyle)estilo { objc_setAssociatedObject(self, @selector(statusBarStyle), @(estilo), OBJC_ASSOCIATION_RETAIN); }
- (void)setStatusBarStyle:(UIStatusBarStyle)estilo animated:(BOOL)animado { self.statusBarStyle = estilo; }
- (void)setStatusBarHidden:(BOOL)some animated:(BOOL)animado {}
@end
@implementation NSString (NoMacExtras)
+ (instancetype)stringWithContentsOfFile:(NSString *)caminho usedEncoding:(NSStringEncoding *)qual error:(NSError **)erro {
  NSData *d = [NSData dataWithContentsOfFile:caminho options:0 error:erro];
  if (!d) return nil;
  NSStringEncoding tenta[] = {NSUTF8StringEncoding, NSUTF16StringEncoding, NSISOLatin1StringEncoding};
  const unsigned char *b = d.bytes;
  if (d.length > 1 && ((b[0] == 0xFF && b[1] == 0xFE) || (b[0] == 0xFE && b[1] == 0xFF))) tenta[0] = NSUTF16StringEncoding;
  for (int i = 0; i < 3; i++) {
    NSString *t = [[self alloc] initWithData:d encoding:tenta[i]];
    if (t) { if (qual) *qual = tenta[i]; return t; }
  }
  return nil;
}
@end
// Ao colocar uma tela que ainda não está em lugar nenhum, o motor chama o removeFromSuperview dela; o iPhone não. Quem para algo
// ali (a câmera da Expo, por exemplo) parava ao aparecer. Cada classe que tem o seu passa a ignorar essa chamada.
static void semSaida(UIView *v) {
  static NSMutableSet *vistas; if (!vistas) vistas = [NSMutableSet new];
  SEL sai = @selector(removeFromSuperview);
  for (Class c = v.superview ? Nil : object_getClass(v); c && c != UIView.class && ![vistas containsObject:(id)c]; c = class_getSuperclass(c)) {
    [vistas addObject:(id)c];
    Method m = class_getInstanceMethod(c, sai);
    if (!m || m == class_getInstanceMethod(class_getSuperclass(c), sai)) continue;
    void (*antes)(id, SEL) = (void (*)(id, SEL))method_getImplementation(m);
    method_setImplementation(m, imp_implementationWithBlock(^(UIView *t) { if (t.superview) antes(t, sai); }));
  }
}
static void ligaSaida(void) {
  __block void (*poe)(id, SEL, id); poe = (void (*)(id, SEL, id))troca(UIView.class, @selector(addSubview:), ^(UIView *p, UIView *v) { if (v) semSaida(v); poe(p, @selector(addSubview:), v); });
  __block void (*em)(id, SEL, id, NSInteger); em = (void (*)(id, SEL, id, NSInteger))troca(UIView.class, @selector(insertSubview:atIndex:), ^(UIView *p, UIView *v, NSInteger i) { if (v) semSaida(v); em(p, @selector(insertSubview:atIndex:), v, i); });
}

@interface NoMacCamadas : NSObject
@end
@implementation NoMacCamadas
+ (void)load {
  if (objc_getAssociatedObject(CALayer.class, sel_registerName("nomacCamadas"))) return;
  objc_setAssociatedObject(CALayer.class, sel_registerName("nomacCamadas"), @YES, OBJC_ASSOCIATION_RETAIN);
  __block void (*ajusta)(id, SEL); ajusta = (void (*)(id, SEL))troca(CALayer.class, @selector(layoutIfNeeded), ^(CALayer *l) { desce(l, ajusta, 0); });
  __block void (*poe)(id, SEL, id); poe = (void (*)(id, SEL, id))troca(CALayer.class, @selector(addSublayer:), ^(CALayer *l, CALayer *s) { poe(l, @selector(addSublayer:), s); [l setNeedsLayout]; });
  __block void (*em)(id, SEL, id, unsigned); em = (void (*)(id, SEL, id, unsigned))troca(CALayer.class, @selector(insertSublayer:atIndex:), ^(CALayer *l, CALayer *s, unsigned i) { em(l, @selector(insertSublayer:atIndex:), s, i); [l setNeedsLayout]; });
  Method m = class_getInstanceMethod(CALayer.class, @selector(initWithLayer:));
  if (m) copia = (Constroi)method_setImplementation(m, (IMP)copiaCerta);
  Method j = class_getInstanceMethod(UIWindow.class, @selector(initWithWindowScene:));
  if (j) janela = (Constroi)method_setImplementation(j, (IMP)janelaCerta);
  ligaTelas();
  // O motor só tem estas duas nos campos de texto; as outras telas respondem "nenhuma".
  for (NSString *n in @[@"inputAccessoryView", @"inputView"]) class_addMethod(UIResponder.class, NSSelectorFromString(n), imp_implementationWithBlock(^id(id r) { return nil; }), "@@:");
  Class pagina = objc_getClass("WKWebView");
  for (NSString *n in @[@"pauseAllMediaPlaybackWithCompletionHandler:", @"suspendAllMediaPlayback:", @"resumeAllMediaPlayback:"]) if (pagina)
    class_addMethod(pagina, NSSelectorFromString(n), imp_implementationWithBlock(^(WKWebView *w, void (^pronto)(void)) {
      if (![n hasPrefix:@"resume"]) [w evaluateJavaScript:@"document.querySelectorAll('video,audio').forEach(e=>e.pause())" completionHandler:nil];
      if (pronto) pronto();
    }), "v@:@?");
  // Só o Swift enxerga a origem de uma posição; para o Objective-C ela fica sem resposta (não simulada).
  Class posicao = objc_getClass("CLLocation");
  if (posicao) class_addMethod(posicao, sel_registerName("sourceInformation"), imp_implementationWithBlock(^id(id p) { return nil; }), "@@:");
  CGMutablePathRef vazio = CGPathCreateMutable();
  Class contorno = object_getClass((__bridge id)vazio);
  CGPathRelease(vazio);
  // CGPath pelo nome ("path", "shadowPath"): o motor aceita cor, número e ponto, mas deixava o contorno vazio.
  __block void (*grava)(id, SEL, id, NSString *); grava = (void (*)(id, SEL, id, NSString *))troca(CALayer.class, @selector(setValue:forKey:), ^(CALayer *l, id v, NSString *k) {
    BOOL forma = [k isEqualToString:@"path"] && [l isKindOfClass:CAShapeLayer.class];
    if (!forma && ![k isEqualToString:@"shadowPath"]) return grava(l, @selector(setValue:forKey:), v, k);
    CGPathRef c = v && object_getClass(v) == contorno ? (__bridge CGPathRef)v : NULL;
    if (forma) ((CAShapeLayer *)l).path = c; else l.shadowPath = c;
  });
  __block id (*pega)(id, SEL, NSString *); pega = (id (*)(id, SEL, NSString *))troca(CALayer.class, @selector(valueForKey:), ^id(CALayer *l, NSString *k) {
    if ([k isEqualToString:@"path"] && [l isKindOfClass:CAShapeLayer.class]) return (__bridge id)((CAShapeLayer *)l).path;
    return [k isEqualToString:@"shadowPath"] ? (__bridge id)l.shadowPath : pega(l, @selector(valueForKey:), k);
  });
  ligaCampos();
  ligaSaida();
  // Um ajuste do tocador de vídeo que só o iPhone conhece (usado pela expo-video): sem efeito aqui, em vez de derrubar o app.
  Class tocador = objc_getClass("AVPlayerViewController") ?: objc_getClass("_TtC5AVKit22AVPlayerViewController");
  // As preferências do app também são lidas e gravadas por valueForKey.
  Class prefs = NSClassFromString(@"NSUserDefaults");
  class_addMethod(prefs, @selector(valueForUndefinedKey:), imp_implementationWithBlock(^id(NSUserDefaults *p, NSString *k) { return [p objectForKey:k]; }), "@@:@");
  class_addMethod(prefs, @selector(setValue:forUndefinedKey:), imp_implementationWithBlock(^(NSUserDefaults *p, id v, NSString *k) { [p setObject:v forKey:k]; }), "v@:@@");
  if (tocador) class_addMethod(tocador, @selector(setValue:forUndefinedKey:), imp_implementationWithBlock(^(id t, id v, NSString *k) {}), "v@:@@");
  __block id (*foto)(id, SEL); foto = (id (*)(id, SEL))troca(CALayer.class, @selector(presentationLayer), ^id(CALayer *l) { return momento(l, foto(l, @selector(presentationLayer))); });
  __block id (*modelo)(id, SEL); modelo = (id (*)(id, SEL))troca(CALayer.class, @selector(modelLayer), ^id(CALayer *l) { return objc_getAssociatedObject(l, sel_registerName("nomacModelo")) ?: modelo(l, @selector(modelLayer)); });
  __block void (*comeca)(id, SEL); comeca = (void (*)(id, SEL))troca(NSOperation.class, @selector(start), ^(NSOperation *op) { naFila(op, ^{ comeca(op, @selector(start)); }); });
}
@end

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
// @synchronized: o motor divide poucas travas entre todos os objetos, e dois sem relação podem cair na mesma e se esperar para sempre
// (o Firebase Performance parava o app ao abrir). Como no iPhone, aqui cada objeto em uso tem a sua.
typedef struct TravaDoObjeto { struct TravaDoObjeto *prox; void *obj; int uso; pthread_mutex_t m; } TravaDoObjeto;
#define NOMAC_LISTAS 64
static struct { pthread_mutex_t m; TravaDoObjeto *l; } travas[NOMAC_LISTAS] = { [0 ... NOMAC_LISTAS - 1] = { PTHREAD_MUTEX_INITIALIZER, NULL } };
static inline unsigned listaDe(void *o) { uintptr_t v = (uintptr_t)o; return (unsigned)((v >> 4) ^ (v >> 10)) % NOMAC_LISTAS; }
int objc_sync_enter(id obj) {
  void *o = (__bridge void *)obj;
  if (!o) return 0;
  unsigned i = listaDe(o);
  pthread_mutex_lock(&travas[i].m);
  TravaDoObjeto *t = travas[i].l, *livre = NULL;
  for (; t && !(t->uso && t->obj == o); t = t->prox) if (!t->uso) livre = t;
  if (!t && (t = livre)) t->obj = o;
  if (!t) {
    t = calloc(1, sizeof *t);
    pthread_mutexattr_t a;
    pthread_mutexattr_init(&a);
    pthread_mutexattr_settype(&a, PTHREAD_MUTEX_RECURSIVE);
    pthread_mutex_init(&t->m, &a);
    pthread_mutexattr_destroy(&a);
    t->obj = o;
    t->prox = travas[i].l;
    travas[i].l = t;
  }
  t->uso++;
  pthread_mutex_unlock(&travas[i].m);
  return pthread_mutex_lock(&t->m);
}
int objc_sync_exit(id obj) {
  void *o = (__bridge void *)obj;
  if (!o) return 0;
  unsigned i = listaDe(o);
  pthread_mutex_lock(&travas[i].m);
  TravaDoObjeto *t = travas[i].l;
  while (t && !(t->uso && t->obj == o)) t = t->prox;
  int erro = t ? pthread_mutex_unlock(&t->m) : -1;
  if (t && !erro) t->uso--;
  pthread_mutex_unlock(&travas[i].m);
  return erro ? -1 : 0;
}

// Criar vazio e preencher depois ([[NSMutableURLRequest alloc] init]) é comum em bibliotecas, e no motor o app caía:
// as classes de internet dele só aceitam nascer com o endereço. Aqui nascem com um qualquer, e o pedido fica sem nenhum, como no iPhone.
static void nasceVazia(NSString *nome, void *(*faz)(void *)) {
  Class c = NSClassFromString(nome); Method m = c ? class_getInstanceMethod(c, @selector(init)) : NULL;
  if (m) class_replaceMethod(c, @selector(init), (IMP)faz, method_getTypeEncoding(m));
}
#define NOMAC_ENVIA(volta, ...) ((volta (*)(void *, SEL, ##__VA_ARGS__))objc_msgSend)
static void *pedidoVazio(void *p) {
  static NSURL *nada; static dispatch_once_t uma; dispatch_once(&uma, ^{ nada = [NSURL URLWithString:@"about:blank"]; });
  p = NOMAC_ENVIA(void *, NSURL *)(p, @selector(initWithURL:), nada);
  if (p && [(__bridge id)p respondsToSelector:@selector(setURL:)]) NOMAC_ENVIA(void, NSURL *)(p, @selector(setURL:), nil);
  return p;
}
static void *respostaVazia(void *r) {
  return NOMAC_ENVIA(void *, NSURL *, NSString *, NSInteger, NSString *)(r, @selector(initWithURL:MIMEType:expectedContentLength:textEncodingName:), [NSURL URLWithString:@"about:blank"], nil, -1, nil);
}
static void *respostaHTTPVazia(void *r) {
  return NOMAC_ENVIA(void *, NSURL *, NSInteger, NSString *, NSDictionary *)(r, @selector(initWithURL:statusCode:HTTPVersion:headerFields:), [NSURL URLWithString:@"about:blank"], 200, nil, nil);
}
static void *guardaVazia(void *g) {
  return NOMAC_ENVIA(void *, NSUInteger, NSUInteger, NSString *)(g, @selector(initWithMemoryCapacity:diskCapacity:diskPath:), 512000, 10000000, nil);
}
__attribute__((constructor)) static void nm_nascemVazias(void) {
  nasceVazia(@"NSURLRequest", pedidoVazio);
  nasceVazia(@"NSMutableURLRequest", pedidoVazio);
  nasceVazia(@"NSURLResponse", respostaVazia);
  nasceVazia(@"NSHTTPURLResponse", respostaHTTPVazia);
  nasceVazia(@"NSURLCache", guardaVazia);
}

// Botão de storyboard ou xib com imagem de fundo: o motor lia a imagem e não a punha no botão.
@interface NSObject (NoMacMontadorBotao)
- (id)archive;
- (NSBundle *)bundle;
- (id)objectForID:(id)nome found:(BOOL *)achou;
@end
static void fundosDosBotoes(id no, NSObject *l, int fundo) {
  if (fundo > 60) return;
  if ([no isKindOfClass:NSArray.class]) { for (id f in no) fundosDosBotoes(f, l, fundo + 1); return; }
  if (![no isKindOfClass:NSDictionary.class]) return;
  id props = no[@"props"], estados = [props isKindOfClass:NSDictionary.class] ? props[@"$states"] : nil;
  if ([estados isKindOfClass:NSArray.class] && no[@"id"]) for (NSDictionary *e in estados) {
    id nome = [e isKindOfClass:NSDictionary.class] && [e[@"backgroundImage"] isKindOfClass:NSDictionary.class] ? e[@"backgroundImage"][@"name"] : nil;
    if (![nome isKindOfClass:NSString.class]) continue;
    BOOL tem = NO; UIButton *b = [l objectForID:no[@"id"] found:&tem]; UIControlState s = [e[@"state"] unsignedIntegerValue];
    if (![b isKindOfClass:UIButton.class] || [b backgroundImageForState:s]) continue;
    UIImage *i = [e[@"backgroundImage"][@"system"] boolValue] ? [UIImage systemImageNamed:nome] : [UIImage imageNamed:nome inBundle:[l bundle] compatibleWithTraitCollection:nil];
    if (i) [b setBackgroundImage:i forState:s];
  }
  for (id f in [no allValues]) fundosDosBotoes(f, l, fundo + 1);
}

// Vista posta no storyboard sem nenhuma regra de layout: fica no quadro desenhado, como no Xcode.
// O motor a deixava à mercê do layout, e um botão só com imagem de fundo encolhia até sumir.
static void vistasSemRegra(id no, NSObject *l, NSHashTable *comRegra, int fundo) {
  if (fundo > 60) return;
  if ([no isKindOfClass:NSArray.class]) { for (id f in no) vistasSemRegra(f, l, comRegra, fundo + 1); return; }
  if (![no isKindOfClass:NSDictionary.class]) return;
  id props = no[@"props"], usa = [props isKindOfClass:NSDictionary.class] ? props[@"translatesAutoresizingMaskIntoConstraints"] : nil;
  if (usa && no[@"id"] && ![usa boolValue] && [props[@"frame"] isKindOfClass:NSDictionary.class]) {
    BOOL tem = NO; UIView *v = [l objectForID:no[@"id"] found:&tem];
    if ([v isKindOfClass:UIView.class] && v.superview && ![v.superview isKindOfClass:UIStackView.class] && ![comRegra containsObject:v] && !v.constraints.count && !CGRectIsEmpty(v.frame))
      v.translatesAutoresizingMaskIntoConstraints = YES;
  }
  for (id f in [no allValues]) vistasSemRegra(f, l, comRegra, fundo + 1);
}

// Telas de storyboard e xib: o app pode ligar uma medida (IBOutlet NSLayoutConstraint), e a que só vale em outro tamanho
// de iPhone continua guardada pela tela. O motor não achava medidas ao fazer as ligações e soltava as desligadas,
// a ligação virava nil, e o app caía ao usá-la (a janela do Firebase In-App Messaging).
@interface NSObject (NoMacMontador)
- (NSDictionary *)constraintsByID;
- (UIViewController *)sceneController;
@end
__attribute__((constructor)) static void nm_medidasGuardadas(void) {
  Class c = objc_getClass("__IsimIBLoader"); SEL q = sel_registerName("applyConnections"), feito = sel_registerName("nomac_medidasGuardadas");
  Method m = c ? class_getInstanceMethod(c, q) : NULL;
  if (!m || class_getInstanceMethod(c, feito) || ![c instancesRespondToSelector:@selector(constraintsByID)] || ![c instancesRespondToSelector:@selector(sceneController)]) return;
  class_addMethod(c, feito, imp_implementationWithBlock(^(id l) {}), "v@:");
  void (*real)(id, SEL) = (void (*)(id, SEL))method_getImplementation(m);
  method_setImplementation(m, imp_implementationWithBlock(^(NSObject *l) {
    NSMutableArray *soltas = [NSMutableArray new];
    NSDictionary *todas = [l constraintsByID];
    if ([todas isKindOfClass:NSDictionary.class]) for (NSLayoutConstraint *k in todas.allValues) if ([k isKindOfClass:NSLayoutConstraint.class] && !k.active) [soltas addObject:k];
    if (soltas.count) {
      id dono = [l sceneController];
      if (!dono) { UIView *v = [soltas[0] firstItem]; while ([v isKindOfClass:UIView.class] && v.superview) v = v.superview; dono = v; }
      if (dono) objc_setAssociatedObject(dono, (__bridge void *)l.class, [(objc_getAssociatedObject(dono, (__bridge void *)l.class) ?: @[]) arrayByAddingObjectsFromArray:soltas], OBJC_ASSOCIATION_RETAIN);
    }
    real(l, q);
    if ([l respondsToSelector:@selector(archive)] && [l respondsToSelector:@selector(bundle)]) {
      fundosDosBotoes([l archive], l, 0);
      NSHashTable *comRegra = [NSHashTable hashTableWithOptions:NSPointerFunctionsObjectPointerPersonality];
      if ([todas isKindOfClass:NSDictionary.class]) for (NSLayoutConstraint *k in todas.allValues) if ([k isKindOfClass:NSLayoutConstraint.class]) { if (k.firstItem) [comRegra addObject:k.firstItem]; if (k.secondItem) [comRegra addObject:k.secondItem]; }
      vistasSemRegra([l archive], l, comRegra, 0);
    }
  }));
  SEL busca = sel_registerName("objectForID:found:"); Method b = class_getInstanceMethod(c, busca);
  if (!b) return;
  id (*acha)(id, SEL, id, BOOL *) = (id (*)(id, SEL, id, BOOL *))method_getImplementation(b);
  method_setImplementation(b, imp_implementationWithBlock(^id(NSObject *l, id nome, BOOL *achou) {
    BOOL tem = NO; id o = acha(l, busca, nome, &tem);
    if (!tem && !o && nome) { id k = [l constraintsByID][nome]; if ([k isKindOfClass:NSLayoutConstraint.class]) { o = k; tem = YES; } }
    if (achou) *achou = tem;
    return o;
  }));
}

// Janela mostrada com hidden = NO, sem makeKeyAndVisible: a tela dela também recebe viewWillAppear e viewDidAppear.
// O motor só avisava no makeKeyAndVisible, e a faixa do Firebase In-App Messaging esperava escondida para sempre.
@interface UIViewController (NoMacVisivel)
- (BOOL)_isim_isVisible;
@end
__attribute__((constructor)) static void nm_janelaMostrada(void) {
  SEL q = @selector(setHidden:); Class c = UIWindow.class; Method m = class_getInstanceMethod(c, q);
  if (!m || ![UIViewController instancesRespondToSelector:@selector(_isim_isVisible)]) return;
  void (*real)(id, SEL, BOOL) = (void (*)(id, SEL, BOOL))method_getImplementation(m);
  class_replaceMethod(c, q, imp_implementationWithBlock(^(UIWindow *j, BOOL some) {
    BOOL estava = j.hidden;
    real(j, q, some);
    if (some || !estava) return;
    __weak UIWindow *fraca = j;
    dispatch_async(dispatch_get_main_queue(), ^{
      UIWindow *w = fraca; UIViewController *r = w.rootViewController;
      if (!r || w.hidden || r.view.window != w || [r _isim_isVisible]) return;
      [r beginAppearanceTransition:YES animated:NO];
      [w layoutIfNeeded];
      [r endAppearanceTransition];
    });
  }), method_getTypeEncoding(m));
}

// Toque com duas janelas no mesmo nível: vale a que está por cima, a mais nova, como no iPhone.
// O motor ficava com a mais antiga, e nada reagia numa janela mostrada sobre o app sem virar a principal.
static CGFloat (*nivelReal)(id, SEL);
static CGFloat nivelNoToque(UIWindow *j, SEL q) {
  static void *deToque; static void *outros[16]; static int quantos;
  CGFloat n = nivelReal(j, q); void *de = __builtin_return_address(0);
  if (de != deToque) {
    for (int i = 0; i < quantos; i++) if (outros[i] == de) return n;
    Dl_info d;
    if (!NSThread.isMainThread || !dladdr(de, &d) || !d.dli_sname || !strstr(d.dli_sname, "handle_touch")) { if (NSThread.isMainThread && quantos < 16) outros[quantos++] = de; return n; }
    deToque = de;
  }
  NSUInteger x = [UIApplication.sharedApplication.windows indexOfObjectIdenticalTo:j];
  return x == NSNotFound ? n : n + x * 1e-6;
}
__attribute__((constructor)) static void nm_toqueNaDeCima(void) {
  Method m = class_getInstanceMethod(UIWindow.class, @selector(windowLevel));
  if (m) nivelReal = (CGFloat (*)(id, SEL))method_setImplementation(m, (IMP)nivelNoToque);
}
