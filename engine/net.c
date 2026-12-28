// Internet lenta ou desligada, só para o iPhone. Entra no aparelho e nos apps; o que é do próprio PC (localhost: Metro, edição ao vivo, depurador) não muda.
// NOMAC_REDE: arquivo com três números de 32 bits: modo (0 normal, 1 lenta, 2 sem internet), porta do atraso (engine/net.py) e quantas vezes mudou.
#define _GNU_SOURCE
#include <arpa/inet.h>
#include <dlfcn.h>
#include <errno.h>
#include <fcntl.h>
#include <ifaddrs.h>
#include <net/if.h>
#include <netdb.h>
#include <netinet/in.h>
#include <pthread.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/socket.h>
#include <unistd.h>

enum { NORMAL, LENTA, SEM };
enum { MAX = 65536 };
static volatile uint32_t *rede;
static volatile uint8_t fora[MAX];      // conexões que saem do PC
static pthread_once_t uma = PTHREAD_ONCE_INIT;

static void abre(void) {
    const char *f = getenv("NOMAC_REDE"); int fd = f ? open(f, O_RDONLY | O_CLOEXEC) : -1;
    if (fd < 0) return;
    void *p = mmap(NULL, 12, PROT_READ, MAP_SHARED, fd, 0); close(fd);
    if (p != MAP_FAILED) rede = p;
}
static uint32_t modo(void) { pthread_once(&uma, abre); return rede ? rede[0] : NORMAL; }
static int local(const struct sockaddr *a) {
    if (a->sa_family == AF_INET) return ntohl(((const struct sockaddr_in *)a)->sin_addr.s_addr) >> 24 == 127;
    const struct in6_addr *b = &((const struct sockaddr_in6 *)a)->sin6_addr;
    return IN6_IS_ADDR_LOOPBACK(b) || (IN6_IS_ADDR_V4MAPPED(b) && b->s6_addr[12] == 127);
}
static int internet(const struct sockaddr *a) { return a && (a->sa_family == AF_INET || a->sa_family == AF_INET6) && !local(a); }

// Mudou o modo: derruba o que estava aberto, como quando um iPhone troca de rede, para o app conectar de novo já no modo novo.
static void *vigia(void *arg) {
    uint32_t antes = rede[2]; (void)arg;
    for (;;) {
        usleep(150000);
        if (rede[2] == antes) continue;
        antes = rede[2];
        for (int fd = 0; fd < MAX; fd++) {
            if (!fora[fd]) continue;
            struct sockaddr_storage a; socklen_t n = sizeof a; fora[fd] = 0;
            if (getpeername(fd, (struct sockaddr *)&a, &n)) continue;
            uint16_t porta = ntohs(a.ss_family == AF_INET6 ? ((struct sockaddr_in6 *)&a)->sin6_port : ((struct sockaddr_in *)&a)->sin_port);
            if (internet((struct sockaddr *)&a) || (rede[1] && porta == rede[1])) shutdown(fd, SHUT_RDWR);
        }
    }
    return NULL;
}
static void liga(void) { pthread_t t; if (rede && !pthread_create(&t, NULL, vigia, NULL)) pthread_detach(t); }

int connect(int fd, const struct sockaddr *a, socklen_t n) {
    static int (*real)(int, const struct sockaddr *, socklen_t);
    static pthread_once_t vigiando = PTHREAD_ONCE_INIT;
    if (!real) real = (int (*)(int, const struct sockaddr *, socklen_t))dlsym(RTLD_NEXT, "connect");
    int sai = internet(a), cabe = fd >= 0 && fd < MAX;
    if (cabe) fora[fd] = (uint8_t)sai;
    if (!sai) return real(fd, a, n);
    uint32_t m = modo();
    if (!rede) return real(fd, a, n);
    pthread_once(&vigiando, liga);
    if (m == SEM) { errno = ENETUNREACH; return -1; }
    int tipo = 0; socklen_t tn = sizeof tipo;
    if (m != LENTA || !rede[1] || getsockopt(fd, SOL_SOCKET, SO_TYPE, &tipo, &tn) || tipo != SOCK_STREAM) return real(fd, a, n);
    // Sem caminho até lá (IPv6 numa rede que não tem): responde na hora, para quem chamou tentar o próximo endereço.
    int prova = socket(a->sa_family, SOCK_DGRAM | SOCK_CLOEXEC, 0);
    if (prova >= 0) { int r = real(prova, a, n), e = errno; close(prova); if (r) { errno = e; return -1; } }
    // Conecta no atraso e avisa, por fora, para onde esta conexão ia; quem ele reconhece é a porta de saída.
    struct sockaddr_storage eu, ele; socklen_t en; char ip[INET6_ADDRSTRLEN], aviso[128]; uint16_t destino, minha;
    memset(&eu, 0, sizeof eu);
    if (a->sa_family == AF_INET) {
        const struct sockaddr_in *d = (const struct sockaddr_in *)a; struct sockaddr_in *e = (struct sockaddr_in *)&eu;
        inet_ntop(AF_INET, &d->sin_addr, ip, sizeof ip); destino = ntohs(d->sin_port);
        e->sin_family = AF_INET; e->sin_addr.s_addr = htonl(INADDR_LOOPBACK); en = sizeof *e;
        ele = eu; ((struct sockaddr_in *)&ele)->sin_port = htons((uint16_t)rede[1]);
    } else {
        const struct sockaddr_in6 *d = (const struct sockaddr_in6 *)a; struct sockaddr_in6 *e = (struct sockaddr_in6 *)&eu;
        inet_ntop(AF_INET6, &d->sin6_addr, ip, sizeof ip); destino = ntohs(d->sin6_port);
        e->sin6_family = AF_INET6; inet_pton(AF_INET6, "::ffff:127.0.0.1", &e->sin6_addr); en = sizeof *e;
        ele = eu; ((struct sockaddr_in6 *)&ele)->sin6_port = htons((uint16_t)rede[1]);
    }
    struct sockaddr_storage qual; socklen_t qn = sizeof qual;
    if (bind(fd, (struct sockaddr *)&eu, en) || getsockname(fd, (struct sockaddr *)&qual, &qn)) return real(fd, a, n);
    minha = ntohs(a->sa_family == AF_INET ? ((struct sockaddr_in *)&qual)->sin_port : ((struct sockaddr_in6 *)&qual)->sin6_port);
    struct sockaddr_in atraso = { .sin_family = AF_INET, .sin_port = htons((uint16_t)rede[1]), .sin_addr.s_addr = htonl(INADDR_LOOPBACK) };
    int u = socket(AF_INET, SOCK_DGRAM | SOCK_CLOEXEC, 0), k = snprintf(aviso, sizeof aviso, "%u %s %u", minha, ip, destino);
    if (u >= 0) { sendto(u, aviso, (size_t)k, 0, (struct sockaddr *)&atraso, sizeof atraso); close(u); }
    return real(fd, (struct sockaddr *)&ele, en);
}

// Sem internet, o nome vira um endereço que não leva a lugar nenhum: o connect acima responde "sem rede", que o iOS chama de offline, e não "servidor não existe".
int getaddrinfo(const char *nome, const char *servico, const struct addrinfo *pede, struct addrinfo **sai) {
    static int (*real)(const char *, const char *, const struct addrinfo *, struct addrinfo **);
    if (!real) real = (int (*)(const char *, const char *, const struct addrinfo *, struct addrinfo **))dlsym(RTLD_NEXT, "getaddrinfo");
    struct in6_addr b;
    if (nome && modo() == SEM && strcasecmp(nome, "localhost") && inet_pton(AF_INET, nome, &b) != 1 && inet_pton(AF_INET6, nome, &b) != 1)
        nome = pede && pede->ai_family == AF_INET6 ? "2001:db8::1" : "192.0.2.1";
    return real(nome, servico, pede, sai);
}
// É por aqui que o motor sabe se há rede (NWPathMonitor, Reachability, NetInfo).
int getifaddrs(struct ifaddrs **lista) {
    static int (*real)(struct ifaddrs **);
    if (!real) real = (int (*)(struct ifaddrs **))dlsym(RTLD_NEXT, "getifaddrs");
    int r = real(lista);
    if (!r && modo() == SEM) for (struct ifaddrs *a = *lista; a; a = a->ifa_next) if (!(a->ifa_flags & IFF_LOOPBACK)) a->ifa_flags &= ~(unsigned)(IFF_UP | IFF_RUNNING);
    return r;
}
