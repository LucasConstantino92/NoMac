// Funções do sistema que bibliotecas já compiladas pedem (gRPC, Firestore, Analytics) e o motor não tem.
// Vai como biblioteca (.a): só entra no app que usa alguma delas.
#import <Foundation/Foundation.h>
#import <CoreFoundation/CoreFoundation.h>
#import <Security/Security.h>
#import <objc/runtime.h>
#include <arpa/inet.h>
#include <errno.h>
#include <fcntl.h>
#include <netdb.h>
#include <netinet/in.h>
#include <pthread.h>
#include <stdarg.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <sys/time.h>

// MARK: C++ que procura as funções de C pelo nome de C++
int nm_open(const char *c, int modo, ...) __asm("__Z4openPKciz");
int nm_open(const char *c, int modo, ...) { va_list a; va_start(a, modo); int p = (modo & O_CREAT) ? va_arg(a, int) : 0; va_end(a); return open(c, modo, p); }
int nm_fcntl(int fd, int o, ...) __asm("__Z5fcntliiz");
int nm_fcntl(int fd, int o, ...) { va_list a; va_start(a, o); void *p = va_arg(a, void *); va_end(a); return fcntl(fd, o, p); }
int nm_hora(struct timeval *t, void *z) __asm("__Z12gettimeofdayP7timevalPv");
int nm_hora(struct timeval *t, void *z) { return gettimeofday(t, z); }
void nm_sorteio(void *eu, const void *nome) __asm("__ZNSt3__113random_deviceC1ERKNS_12basic_stringIcNS_11char_traitsIcEENS_9allocatorIcEEEE");
void nm_sorteio(void *eu, const void *nome) {}
void nm_sorteio_fim(void *eu) __asm("__ZNSt3__113random_deviceD1Ev");
void nm_sorteio_fim(void *eu) {}
unsigned nm_sorteia(void *eu) __asm("__ZNSt3__113random_deviceclEv");
unsigned nm_sorteia(void *eu) { return arc4random(); }

// MARK: C
void *nm_memcpy(void *d, const void *s, size_t n, size_t cabe) __asm("___memcpy_chk");
void *nm_memcpy(void *d, const void *s, size_t n, size_t cabe) { if (n > cabe) abort(); return memcpy(d, s, n); }
int nm_mata(pthread_t t, int s) __asm("_pthread_kill");
int nm_mata(pthread_t t, int s) { return 0; }
int nm_cancela(pthread_t t) __asm("_pthread_cancel");
int nm_cancela(pthread_t t) { return 0; }

// setjmp guarda os registros que a função precisa devolver, a pilha e o endereço de volta.
__asm(".text\n.globl _sigsetjmp\n.p2align 4\n_sigsetjmp:\n"
      "movq %rbx,0(%rdi)\nmovq %rbp,8(%rdi)\nmovq %r12,16(%rdi)\nmovq %r13,24(%rdi)\nmovq %r14,32(%rdi)\nmovq %r15,40(%rdi)\n"
      "leaq 8(%rsp),%rax\nmovq %rax,48(%rdi)\nmovq (%rsp),%rax\nmovq %rax,56(%rdi)\nxorl %eax,%eax\nretq\n"
      ".globl _siglongjmp\n.p2align 4\n_siglongjmp:\n"
      "movl %esi,%eax\ntestl %eax,%eax\njne 1f\nincl %eax\n1:\n"
      "movq 0(%rdi),%rbx\nmovq 8(%rdi),%rbp\nmovq 16(%rdi),%r12\nmovq 24(%rdi),%r13\nmovq 32(%rdi),%r14\nmovq 40(%rdi),%r15\n"
      "movq 48(%rdi),%rsp\njmpq *56(%rdi)\n");

// Mensagens em pedaços: para uma conexão, é o mesmo que mandar um pedaço depois do outro.
struct nm_pedaco { void *base; size_t tamanho; };
struct nm_msg { void *nome; socklen_t nome_n; struct nm_pedaco *p; int n; void *controle; socklen_t controle_n; int sinais; };
ssize_t nm_manda(int fd, const struct nm_msg *m, int f) __asm("_sendmsg");
ssize_t nm_manda(int fd, const struct nm_msg *m, int f) {
  ssize_t t = 0;
  for (int i = 0; i < m->n; i++) {
    if (!m->p[i].tamanho) continue;
    ssize_t r = send(fd, m->p[i].base, m->p[i].tamanho, f);
    if (r < 0) return t ? t : -1;
    t += r;
    if ((size_t)r < m->p[i].tamanho) break;
  }
  return t;
}
ssize_t nm_recebe(int fd, struct nm_msg *m, int f) __asm("_recvmsg");
ssize_t nm_recebe(int fd, struct nm_msg *m, int f) {
  ssize_t t = 0;
  m->controle_n = 0; m->sinais = 0;
  for (int i = 0; i < m->n; i++) {
    if (!m->p[i].tamanho) continue;
    ssize_t r = recv(fd, m->p[i].base, m->p[i].tamanho, f);
    if (r < 0) return t ? t : -1;
    t += r;
    if ((size_t)r < m->p[i].tamanho) break;
  }
  return t;
}

// MARK: CoreFoundation e Security
CFIndex nm_bytes(CFStringRef s, CFRange r, uint32_t cod, UInt8 perda, Boolean marca, UInt8 *onde, CFIndex cabe, CFIndex *usou) __asm("_CFStringGetBytes");
CFIndex nm_bytes(CFStringRef s, CFRange r, uint32_t cod, UInt8 perda, Boolean marca, UInt8 *onde, CFIndex cabe, CFIndex *usou) {
  NSStringEncoding e = cod == 0x08000100 ? NSUTF8StringEncoding : cod == 0x0100 ? NSUTF16LittleEndianStringEncoding : cod == 0x0201 ? NSISOLatin1StringEncoding : NSASCIIStringEncoding;
  NSString *t = [(__bridge NSString *)s substringWithRange:NSMakeRange(r.location, r.length)];
  NSData *d = [t dataUsingEncoding:e allowLossyConversion:perda != 0];
  while (onde && (CFIndex)d.length > cabe && t.length) {
    t = [t substringToIndex:[t rangeOfComposedCharacterSequenceAtIndex:t.length - 1].location];
    d = [t dataUsingEncoding:e allowLossyConversion:perda != 0];
  }
  if (onde && d.length) memcpy(onde, d.bytes, d.length);
  if (usou) *usou = d.length;
  return d ? t.length : 0;
}
OSStatus nm_confia(SecTrustRef c, dispatch_queue_t fila, void (^pronto)(SecTrustRef, bool, CFErrorRef)) __asm("_SecTrustEvaluateAsyncWithError");
OSStatus nm_confia(SecTrustRef c, dispatch_queue_t fila, void (^pronto)(SecTrustRef, bool, CFErrorRef)) {
  CFRetain(c);
  dispatch_async(fila, ^{
    CFErrorRef e = NULL;
    bool ok = SecTrustEvaluateWithError(c, &e);
    pronto(c, ok, e);
    if (e) CFRelease(e);
    CFRelease(c);
  });
  return 0;
}

// MARK: Tarefas que dá para cancelar e esperar
@interface NoMacTarefa : NSObject { @public BOOL cancelada; dispatch_group_t grupo; }
@end
@implementation NoMacTarefa
@end
static char chaveTarefa;
dispatch_block_t nm_tarefa(unsigned long opcoes, dispatch_block_t faz) __asm("_dispatch_block_create") NS_RETURNS_RETAINED;
dispatch_block_t nm_tarefa(unsigned long opcoes, dispatch_block_t faz) {
  NoMacTarefa *t = [NoMacTarefa new];
  t->grupo = dispatch_group_create();
  dispatch_group_enter(t->grupo);
  __block BOOL saiu = NO;
  dispatch_block_t b = [^{
    if (!t->cancelada) faz();
    if (!saiu) { saiu = YES; dispatch_group_leave(t->grupo); }
  } copy];
  objc_setAssociatedObject(b, &chaveTarefa, t, OBJC_ASSOCIATION_RETAIN);
  return b;
}
void nm_tarefa_cancela(dispatch_block_t b) __asm("_dispatch_block_cancel");
void nm_tarefa_cancela(dispatch_block_t b) { NoMacTarefa *t = objc_getAssociatedObject(b, &chaveTarefa); if (t) t->cancelada = YES; }
long nm_tarefa_cancelada(dispatch_block_t b) __asm("_dispatch_block_testcancel");
long nm_tarefa_cancelada(dispatch_block_t b) { NoMacTarefa *t = objc_getAssociatedObject(b, &chaveTarefa); return t && t->cancelada; }
long nm_tarefa_espera(dispatch_block_t b, dispatch_time_t ate) __asm("_dispatch_block_wait");
long nm_tarefa_espera(dispatch_block_t b, dispatch_time_t ate) { NoMacTarefa *t = objc_getAssociatedObject(b, &chaveTarefa); return t ? dispatch_group_wait(t->grupo, ate) : 0; }

// MARK: Nome de site para endereço (dns_sd)
typedef void (*NMResposta)(void *ref, uint32_t sinais, uint32_t rede, int32_t erro, const char *nome, const struct sockaddr *end, uint32_t ttl, void *ctx);
@interface NoMacNome : NSObject { @public NMResposta avisa; void *ctx; NSString *nome; uint32_t tipos; BOOL fim; }
@end
@implementation NoMacNome
@end
int32_t nm_nome(void **ref, uint32_t sinais, uint32_t rede, uint32_t tipos, const char *nome, NMResposta avisa, void *ctx) __asm("_DNSServiceGetAddrInfo");
int32_t nm_nome(void **ref, uint32_t sinais, uint32_t rede, uint32_t tipos, const char *nome, NMResposta avisa, void *ctx) {
  NoMacNome *n = [NoMacNome new];
  n->avisa = avisa; n->ctx = ctx; n->nome = @(nome); n->tipos = tipos ?: 3;
  *ref = (void *)CFBridgingRetain(n);
  return 0;
}
int32_t nm_nome_fila(void *ref, dispatch_queue_t fila) __asm("_DNSServiceSetDispatchQueue");
int32_t nm_nome_fila(void *ref, dispatch_queue_t fila) {
  NoMacNome *n = (__bridge NoMacNome *)ref;
  dispatch_async(dispatch_get_global_queue(0, 0), ^{
    for (int k = 0; k < 2; k++) {
      int familia = k ? AF_INET6 : AF_INET;
      if (!(n->tipos & (k ? 2 : 1))) continue;
      struct addrinfo quer, *achou = NULL;
      memset(&quer, 0, sizeof quer);
      quer.ai_family = familia; quer.ai_socktype = SOCK_STREAM;
      int r = getaddrinfo(n->nome.UTF8String, NULL, &quer, &achou);
      dispatch_sync(fila, ^{
        BOOL algum = NO;
        for (struct addrinfo *a = r ? NULL : achou; a && !n->fim; a = a->ai_next) {
          if (a->ai_family != familia) continue;
          algum = YES;
          n->avisa(ref, 2 | (a->ai_next ? 1 : 0), 0, 0, n->nome.UTF8String, a->ai_addr, 60, n->ctx);
        }
        if (!algum && !n->fim) {
          struct sockaddr_storage nada;
          memset(&nada, 0, sizeof nada);
          nada.ss_family = familia;
          n->avisa(ref, 0, 0, -65554, n->nome.UTF8String, (struct sockaddr *)&nada, 0, n->ctx);
        }
      });
      if (achou) freeaddrinfo(achou);
    }
  });
  return 0;
}
void nm_nome_fim(void *ref) __asm("_DNSServiceRefDeallocate");
void nm_nome_fim(void *ref) { NoMacNome *n = CFBridgingRelease(ref); n->fim = YES; }

// MARK: StoreKit
// O Analytics cita a oferta de uma compra, que a StoreKit do motor não tem. Só é usada ao registrar uma compra com oferta.
__asm(".text\n.globl _$s8StoreKit11TransactionV5OfferV11PaymentModeVMa\n_$s8StoreKit11TransactionV5OfferV11PaymentModeVMa:\n"
      ".globl _$s8StoreKit11TransactionV5OfferV11PaymentModeV9freeTrialAGvgZ\n_$s8StoreKit11TransactionV5OfferV11PaymentModeV9freeTrialAGvgZ:\n"
      ".globl _$s8StoreKit11TransactionV5OfferV11paymentModeAE07PaymentF0VSgvg\n_$s8StoreKit11TransactionV5OfferV11paymentModeAE07PaymentF0VSgvg:\nud2\n"
      ".data\n.p2align 3\n.globl _$s8StoreKit11TransactionV5OfferV11PaymentModeVSQAAMc\n_$s8StoreKit11TransactionV5OfferV11PaymentModeVSQAAMc:\n"
      ".globl _$s8StoreKit11TransactionV5OfferV11PaymentModeVMn\n_$s8StoreKit11TransactionV5OfferV11PaymentModeVMn:\n"
      ".globl __swift_FORCE_LOAD_$_swiftSpatial\n__swift_FORCE_LOAD_$_swiftSpatial:\n.space 64\n.text\n");
