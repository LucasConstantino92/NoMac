// Toque e tela ao vivo. O motor só aceita um dedo que aperta, anda e solta em separado quando tem janela; aqui ela existe, mas não aparece.
// NOMAC_TOQUE: FIFO com um evento por linha, em pontos da tela: "d X Y" aperta, "m X Y" move, "u X Y" solta, "w X Y DX DY" rola.
//   "p X Y" aperta com dois dedos, o segundo espelhado no centro da tela (pinça e giro); "q X Y" aperta com os dois andando juntos.
// NOMAC_TELA: FIFO por onde sai cada quadro novo, só com as faixas que mudaram:
//   [tamanho: 4][largura: 2][altura: 2][faixas: 2] e, por faixa, [y: 2][tamanho: 4][PNG], com o byte mais alto primeiro.
// Só o aparelho cria janela; nos apps isto não faz nada.
#define _GNU_SOURCE
#include <dlfcn.h>
#include <errno.h>
#include <fcntl.h>
#include <pthread.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

// SDL_MouseMotionEvent, SDL_MouseButtonEvent e SDL_MouseWheelEvent do SDL 3 (o formato faz parte da interface pública dele).
typedef union {
    struct { uint32_t type, reserved; uint64_t timestamp; uint32_t window, which, state; float x, y, xrel, yrel; } motion;
    struct { uint32_t type, reserved; uint64_t timestamp; uint32_t window, which; uint8_t button; bool down; uint8_t clicks, pad; float x, y; } button;
    struct { uint32_t type, reserved; uint64_t timestamp; uint32_t window, which; float x, y; uint32_t direction; float mouse_x, mouse_y; int32_t integer_x, integer_y; } wheel;
    uint8_t size[128];
} Event;
typedef struct { int x, y, w, h; } Rect;
float SDL_GetWindowPixelDensity(void *win) { (void)win; const char *s = getenv("ISIM_SHOT_SCALE"); return s ? (float)atof(s) : 2; }
static volatile uint16_t teclas;      // o motor pergunta por Alt e Shift quando o dedo aperta: é assim que ele cria o segundo dedo
uint16_t SDL_GetModState(void) { return teclas; }
enum { SHIFT = 1, ALT = 0x100 };
enum { MOTION = 0x400, DOWN = 0x401, UP = 0x402, WHEEL = 0x403 };

static void *le(void *arg) {
    bool (*push)(Event *) = (bool (*)(Event *))dlsym(RTLD_DEFAULT, "SDL_PushEvent");
    int fd = open(arg, O_RDWR | O_CLOEXEC);      // leitura e escrita: nunca vê fim de arquivo
    char line[128], kind; float x, y, dx, dy, lx = 0, ly = 0; size_t n = 0; int k;
    if (fd < 0 || !push) return NULL;
    // read direto: um FILE preso esperando a próxima linha travaria o fork que abre os apps.
    while (read(fd, line + n, 1) == 1) {
        if (line[n] != '\n') { if (n < sizeof line - 1) n++; continue; }
        line[n] = 0; n = 0;
        if ((k = sscanf(line, "%c %f %f %f %f", &kind, &x, &y, &dx, &dy)) < 3) continue;
        Event e; memset(&e, 0, sizeof e);
        if (kind == 'm') {      // um salto grande (gesto rápido, PC ocupado) vira passos: num salto só o app reconhece o gesto, mas não anda com ele
            float ax = x - lx, ay = y - ly, d = ax * ax + ay * ay; int passos = d > 160 * 160 ? 8 : d > 20 * 20 ? 4 : 1;
            e.motion.type = MOTION; e.motion.state = 1; e.motion.xrel = ax / passos; e.motion.yrel = ay / passos;
            for (int i = 1; i <= passos; i++) { e.motion.x = lx + ax * i / passos; e.motion.y = ly + ay * i / passos; if (i < passos) push(&e); }
        }
        else if (strchr("dpqu", kind)) {
            if (kind != 'u') teclas = kind == 'p' ? ALT : kind == 'q' ? ALT | SHIFT : 0;
            e.button.type = kind == 'u' ? UP : DOWN; e.button.button = 1; e.button.down = kind != 'u'; e.button.clicks = 1; e.button.x = x; e.button.y = y;
        }
        else if (kind == 'w' && k == 5) {      // o motor anda 30 pontos por passo; passo quebrado é rolagem contínua, como a de um trackpad
            e.wheel.type = WHEEL; e.wheel.x = -dx / 30; e.wheel.y = dy / 30 + 0.0001f; e.wheel.mouse_x = x; e.wheel.mouse_y = y;
        }
        else continue;
        lx = x; ly = y;
        push(&e);
    }
    return NULL;
}

// ---- tela ----
// O motor desenha numa das três cópias enquanto outra é comprimida; se ele for mais rápido, vale só a mais nova.
typedef struct { uint32_t flags, format; int w, h, pitch; void *pixels; } Surface;      // começo de SDL_Surface
enum { ARGB = 0x16362004, FAIXA = 96, OPERARIOS = 4, MAX = 64 };
static pthread_mutex_t trava = PTHREAD_MUTEX_INITIALIZER;
static pthread_cond_t chegou = PTHREAD_COND_INITIALIZER;
static Surface *desenho, *pronta, *livres[8]; static int nlivres;
static int tela = -1, largura, altura;

typedef struct { uint8_t *dado, *cru; size_t tem, n; } Faixa;
static Faixa faixas[MAX];
static struct { const uint8_t *px; int pitch, w, h; } atual;
static int lista[MAX], nlista, proxima;
static int (*z_compress)(uint8_t *, unsigned long *, const uint8_t *, unsigned long, int);
static unsigned long (*z_crc)(unsigned long, const uint8_t *, unsigned);
static void *(*d_novo)(int); static size_t (*d_zlib)(void *, const void *, size_t, void *, size_t); static uint32_t (*d_crc)(uint32_t, const void *, size_t);

static uint8_t *p32(uint8_t *p, uint32_t v) { p[0] = v >> 24; p[1] = v >> 16; p[2] = v >> 8; p[3] = v; return p + 4; }
static uint8_t *p16(uint8_t *p, unsigned v) { p[0] = v >> 8; p[1] = v; return p + 2; }
static uint32_t crc(const uint8_t *p, size_t n) { return d_crc ? d_crc(0, p, n) : (uint32_t)z_crc(0, p, (unsigned)n); }
static uint8_t *bloco(uint8_t *p, const char *tipo, size_t n) { p32(p, (uint32_t)n); memcpy(p + 4, tipo, 4); return p32(p + 8 + n, crc(p + 4, n + 4)); }

static void comprime(int i, void *d) {
    int y0 = i * FAIXA, h = atual.h - y0 < FAIXA ? atual.h - y0 : FAIXA, w = atual.w;
    size_t linha = (size_t)w * 3 + 1, cru = linha * h, cabe = cru + cru / 100 + 4096;
    Faixa *f = &faixas[i];
    if (f->tem < cabe) { free(f->dado); free(f->cru); f->dado = malloc(cabe); f->cru = malloc(cabe); f->tem = f->dado && f->cru ? cabe : 0; }
    f->n = 0;
    if (!f->tem) return;
    for (int y = 0; y < h; y++) {      // cor menos a do pixel ao lado: degradês e fundos lisos ficam pequenos
        const uint8_t *s = atual.px + (size_t)(y0 + y) * atual.pitch; uint8_t *o = f->cru + linha * y, r = 0, g = 0, b = 0;
        *o++ = 1;
        for (int x = 0; x < w; x++, s += 4, o += 3) { o[0] = s[2] - r; o[1] = s[1] - g; o[2] = s[0] - b; r = s[2]; g = s[1]; b = s[0]; }
    }
    uint8_t *p = f->dado; memcpy(p, "\x89PNG\r\n\x1a\n", 8); p += 8;
    uint8_t *c = p + 8; p32(c, w); p32(c + 4, h); memcpy(c + 8, "\x08\x02\0\0\0", 5); p = bloco(p, "IHDR", 13);
    size_t n = 0;
    if (d) n = d_zlib(d, f->cru, cru, p + 8, cabe - 256);
    else { unsigned long m = cabe - 256; if (!z_compress(p + 8, &m, f->cru, cru, 1)) n = m; }
    if (!n) return;
    p = bloco(p, "IDAT", n); p = bloco(p, "IEND", 0);
    f->n = p - f->dado;
}
static pthread_barrier_t larga, chega;
static void trabalha(void *d) { for (int k; (k = __atomic_fetch_add(&proxima, 1, __ATOMIC_ACQ_REL)) < nlista;) comprime(lista[k], d); }
static void *operario(void *arg) {
    void *d = d_novo ? d_novo(1) : NULL; (void)arg;
    for (;;) { pthread_barrier_wait(&larga); trabalha(d); pthread_barrier_wait(&chega); }
    return NULL;
}
static bool manda(const uint8_t *p, size_t n) {
    while (n) { ssize_t k = write(tela, p, n); if (k < 0 && errno == EINTR) continue; if (k <= 0) return false; p += k; n -= k; }
    return true;
}
static void *envia(void *arg) {
    void *d = d_novo ? d_novo(1) : NULL; uint8_t *antes = NULL; int aw = 0, ah = 0; (void)arg;
    pthread_t t; pthread_barrier_init(&larga, NULL, OPERARIOS); pthread_barrier_init(&chega, NULL, OPERARIOS);
    for (int i = 1; i < OPERARIOS; i++) if (pthread_create(&t, NULL, operario, NULL)) return NULL;
    for (;;) {
        pthread_mutex_lock(&trava); while (!pronta) pthread_cond_wait(&chegou, &trava);
        Surface *s = pronta; pronta = NULL; pthread_mutex_unlock(&trava);
        size_t passo = (size_t)s->w * 4; bool nova = aw != s->w || ah != s->h;
        if (nova) { free(antes); antes = malloc(passo * s->h); aw = antes ? s->w : 0; ah = s->h; }
        atual.px = s->pixels; atual.pitch = s->pitch; atual.w = s->w; atual.h = s->h; nlista = 0;
        for (int i = 0; antes && i < MAX && i * FAIXA < s->h; i++) {
            bool mudou = nova;
            for (int y = i * FAIXA; y < (i + 1) * FAIXA && y < s->h; y++) {
                const uint8_t *l = atual.px + (size_t)y * atual.pitch;
                if (nova || memcmp(antes + passo * y, l, passo)) { memcpy(antes + passo * y, l, passo); mudou = true; }
            }
            if (mudou) lista[nlista++] = i;
        }
        if (nlista) {
            __atomic_store_n(&proxima, 0, __ATOMIC_RELEASE);
            pthread_barrier_wait(&larga); trabalha(d); pthread_barrier_wait(&chega);
            uint8_t cab[10], *p; size_t total = 6; int n = 0;
            for (int k = 0; k < nlista; k++) if (faixas[lista[k]].n) { total += 6 + faixas[lista[k]].n; n++; }
            p = p32(cab, (uint32_t)total); p = p16(p, s->w); p = p16(p, s->h); p16(p, n);
            bool foi = manda(cab, 10);
            for (int k = 0; foi && k < nlista; k++) { Faixa *f = &faixas[lista[k]]; if (f->n) { p16(cab, lista[k] * FAIXA); p32(cab + 2, (uint32_t)f->n); foi = manda(cab, 6) && manda(f->dado, f->n); } }
            if (!foi) return NULL;
        }
        pthread_mutex_lock(&trava); livres[nlivres++] = s; pthread_mutex_unlock(&trava);
    }
}
static Surface *cria(void) {
    Surface *(*novo)(int, int, uint32_t) = (Surface *(*)(int, int, uint32_t))dlsym(RTLD_NEXT, "SDL_CreateSurface");
    return novo ? novo(largura, altura, ARGB) : NULL;
}
static bool prepara(const char *fifo) {
    // libdeflate vem com o motor e é bem mais rápida; sem ela serve a zlib, que o cairo já usa.
    char p[4096]; ssize_t n = readlink("/proc/self/exe", p, sizeof p - 64); void *b = NULL;
    if (n > 0) { p[n] = 0; char *q = strrchr(p, '/'); if (q) { strcpy(q, "/../lib/libdeflate.so.0"); b = dlopen(p, RTLD_NOW); } }
    if (!b) b = dlopen("libdeflate.so.0", RTLD_NOW);
    if (b) { d_novo = (void *(*)(int))dlsym(b, "libdeflate_alloc_compressor"); d_zlib = (size_t (*)(void *, const void *, size_t, void *, size_t))dlsym(b, "libdeflate_zlib_compress"); d_crc = (uint32_t (*)(uint32_t, const void *, size_t))dlsym(b, "libdeflate_crc32"); }
    if (!d_novo || !d_zlib || !d_crc) {
        d_novo = NULL; d_zlib = NULL; d_crc = NULL;
        b = dlopen("libz.so.1", RTLD_NOW); if (!b) return false;
        z_compress = (int (*)(uint8_t *, unsigned long *, const uint8_t *, unsigned long, int))dlsym(b, "compress2"); z_crc = (unsigned long (*)(unsigned long, const uint8_t *, unsigned))dlsym(b, "crc32");
        if (!z_compress || !z_crc) return false;
    }
    tela = open(fifo, O_RDWR | O_CLOEXEC);
    pthread_t t;
    return tela >= 0 && !pthread_create(&t, NULL, envia, NULL) && !pthread_detach(t);
}

void *SDL_CreateWindow(const char *title, int w, int h, uint64_t flags) {
    void *(*real)(const char *, int, int, uint64_t) = (void *(*)(const char *, int, int, uint64_t))dlsym(RTLD_NEXT, "SDL_CreateWindow");
    void *win = real ? real(title, w, h, flags) : NULL;
    char *toque = getenv("NOMAC_TOQUE"), *saida = getenv("NOMAC_TELA");
    pthread_t t;
    if (win && toque && saida && prepara(saida) && !pthread_create(&t, NULL, le, strdup(toque))) pthread_detach(t);
    return win;
}
// O motor pede aqui onde desenhar o quadro novo e depois avisa que terminou.
Surface *SDL_GetWindowSurface(void *win) {
    bool (*tamanho)(void *, int *, int *) = (bool (*)(void *, int *, int *))dlsym(RTLD_NEXT, "SDL_GetWindowSize");
    int w = 0, h = 0; float k = SDL_GetWindowPixelDensity(win);
    if (tela < 0 || !tamanho || !tamanho(win, &w, &h)) return NULL;
    w = (int)(w * k + 0.5f); h = (int)(h * k + 0.5f);
    if (w != largura || h != altura) { largura = w; altura = h; }
    if (!desenho) { pthread_mutex_lock(&trava); if (nlivres) desenho = livres[--nlivres]; pthread_mutex_unlock(&trava); }
    if (desenho && (desenho->w != w || desenho->h != h)) {      // girou
        void (*solta)(Surface *) = (void (*)(Surface *))dlsym(RTLD_NEXT, "SDL_DestroySurface");
        if (solta) solta(desenho);
        desenho = NULL;
    }
    if (!desenho) desenho = cria();
    return desenho;
}
bool SDL_UpdateWindowSurface(void *win) {
    (void)win;
    if (!desenho) return true;
    pthread_mutex_lock(&trava);
    Surface *velha = pronta; pronta = desenho; desenho = velha;
    if (!desenho) { if (nlivres) desenho = livres[--nlivres]; }
    pthread_cond_signal(&chegou); pthread_mutex_unlock(&trava);
    return true;
}
// A janela nunca encolhe para caber num monitor.
bool SDL_GetDisplayUsableBounds(uint32_t display, Rect *r) { (void)display; *r = (Rect){ 0, 0, 8192, 8192 }; return true; }
