// draw.c: desenha mais rápido o que o Flutter pede ao Metal do simulador.
// O simulador acordava todos os núcleos a cada desenho e tratava um ponto de cada vez. Aqui os desenhos de uma passada são
// juntados e feitos de uma vez, por quadrados da tela, com caminhos próprios para o que o Flutter mais usa (cor, texto, sombra e imagem).
// O que este arquivo não conhece continua no caminho do simulador. As estruturas e as regras de desenho seguem as do isim 0.36.0
// (https://github.com/kolabs-dev/isim, licença Apache 2.0, texto em engine/isim-webkit.LICENSE, arquivos MTLRaster.c e MTLRaster.h), adaptadas.
#include <isim_metal_abi.h>
#include <dlfcn.h>
#include <math.h>
#include <pthread.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include "draw.h"

typedef float f4 __attribute__((ext_vector_type(4)));
typedef float f8 __attribute__((ext_vector_type(8)));
typedef int i4 __attribute__((ext_vector_type(4)));
typedef int i8 __attribute__((ext_vector_type(8)));
typedef unsigned char b4 __attribute__((ext_vector_type(4)));
typedef unsigned char b8 __attribute__((ext_vector_type(8)));
enum { QUADRO = 64 };

static void (*original)(const alvo_desenho *);
static void (*paralelo)(uint32_t, void (*)(void *, uint32_t, int), void *);
static void (*abre)(uint32_t, const uint8_t *, float *);
static void (*fecha)(uint32_t, uint8_t *, const float *);
static uint32_t (*tamanho)(uint32_t);

// ---- uma passada: os desenhos que esperam ----
typedef struct { alvo_cor t; uint8_t v[16]; uint32_t n; } limpeza;
static limpeza limpas[8]; static uint32_t nlimpas;
typedef struct { uint32_t v[3], id; float sx[3], sy[3], sz[3], iw[3]; int64_t X[3], Y[3], area; int32_t x0, y0, x1, y1; float zoff; uint8_t frente, reto, par; } tri;
typedef struct { alvo_desenho d; int modo; float *pos; uint8_t *saida; uint32_t nv, cv, passo; tri *t; uint32_t nt, ct; int32_t sx0, sy0, sx1, sy1; } item;
static item *itens; static uint32_t nitens, citens;
static uint32_t *ini, *lista_i, *lista_t, qx, qy; static size_t c_lista;
static pthread_mutex_t trava = PTHREAD_MUTEX_INITIALIZER;

static uint32_t novo_v(item *it) {
  if (it->nv == it->cv) { it->cv = it->cv ? it->cv * 2 : 64; it->pos = realloc(it->pos, (size_t)it->cv * 16); it->saida = realloc(it->saida, (size_t)it->cv * (it->passo ? it->passo : 1)); }
  return it->nv++;
}
static float dist(const item *it, uint32_t v, int k, float gb) {
  const float *c = it->pos + (size_t)v * 4;
  switch (k) { case 0: return c[3] - 1e-6f; case 1: return it->d.depth_clamp ? 1 : c[2]; case 2: return it->d.depth_clamp ? 1 : c[3] - c[2];
    case 3: return gb * c[3] - c[0]; case 4: return gb * c[3] + c[0]; case 5: return gb * c[3] - c[1]; default: return gb * c[3] + c[1]; }
}
static uint32_t corta_v(item *it, uint32_t a, uint32_t b, float t) {
  uint32_t n = novo_v(it); float *ca = it->pos + (size_t)a * 4, *cb = it->pos + (size_t)b * 4, *cn = it->pos + (size_t)n * 4;
  for (int i = 0; i < 4; i++) cn[i] = ca[i] + (cb[i] - ca[i]) * t;
  if (it->passo && it->d.p->vs->interpolate) { float w[3] = {1 - t, t, 0}; uint8_t *o = it->saida; size_t z = it->passo; it->d.p->vs->interpolate(o + a * z, o + b * z, o + b * z, w, o + n * z); }
  return n;
}
static void monta(item *it, uint32_t a, uint32_t b, uint32_t c, uint32_t id) {
  const alvo_desenho *d = &it->d; uint32_t v[3] = {a, b, c}; tri p; memset(&p, 0, sizeof p); const double *vp = d->viewport;
  for (int i = 0; i < 3; i++) {
    const float *q = it->pos + (size_t)v[i] * 4; float inv = 1.0f / q[3];
    p.v[i] = v[i]; p.iw[i] = inv; p.sx[i] = (float)(vp[0] + (q[0] * inv * 0.5 + 0.5) * vp[2]); p.sy[i] = (float)(vp[1] + (0.5 - q[1] * inv * 0.5) * vp[3]);
    float z = (float)(vp[4] + q[2] * inv * (vp[5] - vp[4]));
    if (d->depth_clamp) { float lo = (float)fmin(vp[4], vp[5]), hi = (float)fmax(vp[4], vp[5]); z = z < lo ? lo : z > hi ? hi : z; }
    p.sz[i] = z; p.X[i] = llroundf(p.sx[i] * 256.0f); p.Y[i] = llroundf(p.sy[i] * 256.0f);
  }
  float aw = (p.sx[1] - p.sx[0]) * (p.sy[2] - p.sy[0]) - (p.sx[2] - p.sx[0]) * (p.sy[1] - p.sy[0]), an = d->viewport[3] >= 0 ? -aw : aw;
  p.frente = d->winding == 0 ? an < 0 : an > 0; if ((d->cull == 1 && p.frente) || (d->cull == 2 && !p.frente)) return;
  p.id = id; p.area = (p.X[1] - p.X[0]) * (p.Y[2] - p.Y[0]) - (p.Y[1] - p.Y[0]) * (p.X[2] - p.X[0]); if (!p.area) return;
  if (p.area < 0) {
#define TROCA(T, q) { T t = q[1]; q[1] = q[2]; q[2] = t; }
    TROCA(uint32_t, p.v) TROCA(float, p.sx) TROCA(float, p.sy) TROCA(float, p.sz) TROCA(float, p.iw) TROCA(int64_t, p.X) TROCA(int64_t, p.Y) p.area = -p.area;
  }
  if (d->depth_bias != 0 || d->depth_slope != 0) {
    float A = (float)p.area / 65536.0f, gx = ((p.sz[1] - p.sz[0]) * (p.sy[2] - p.sy[0]) - (p.sz[2] - p.sz[0]) * (p.sy[1] - p.sy[0])) / A, gy = ((p.sx[1] - p.sx[0]) * (p.sz[2] - p.sz[0]) - (p.sx[2] - p.sx[0]) * (p.sz[1] - p.sz[0])) / A;
    float o = d->depth_bias * (1.0f / (1 << 24)) + d->depth_slope * fmaxf(fabsf(gx), fabsf(gy)), l = d->depth_bias_clamp; p.zoff = (l > 0 && o > l) || (l < 0 && o < l) ? l : o;
  }
  int32_t x0 = (int32_t)floorf(fminf(p.sx[0], fminf(p.sx[1], p.sx[2]))), y0 = (int32_t)floorf(fminf(p.sy[0], fminf(p.sy[1], p.sy[2]))), x1 = (int32_t)ceilf(fmaxf(p.sx[0], fmaxf(p.sx[1], p.sx[2]))), y1 = (int32_t)ceilf(fmaxf(p.sy[0], fmaxf(p.sy[1], p.sy[2])));
  p.x0 = x0 > it->sx0 ? x0 : it->sx0; p.y0 = y0 > it->sy0 ? y0 : it->sy0; p.x1 = x1 < it->sx1 ? x1 : it->sx1; p.y1 = y1 < it->sy1 ? y1 : it->sy1;
  if (p.x0 > p.x1 || p.y0 > p.y1) return;
  p.reto = p.iw[0] == p.iw[1] && p.iw[1] == p.iw[2];
  if (it->nt == it->ct) { it->ct = it->ct ? it->ct * 2 : 16; it->t = realloc(it->t, (size_t)it->ct * sizeof(tri)); }
  it->t[it->nt++] = p;
}
static void corta(item *it, uint32_t a, uint32_t b, uint32_t c, uint32_t id, float gb) {
  uint32_t in[16] = {a, b, c}, out[16]; int n = 3, dentro = 1;
  for (int k = 0; k < 7 && dentro; k++) for (int i = 0; i < 3; i++) if (dist(it, in[i], k, gb) < 0) { dentro = 0; break; }
  if (dentro) { monta(it, a, b, c, id); return; }
  for (int k = 0; k < 7 && n >= 3; k++) {
    int m = 0;
    for (int i = 0; i < n && m < 15; i++) {
      uint32_t p = in[i], q = in[(i + 1) % n]; float dp = dist(it, p, k, gb), dq = dist(it, q, k, gb);
      if (dp >= 0) out[m++] = p;
      if ((dp >= 0) != (dq >= 0) && m < 15) out[m++] = corta_v(it, p, q, dp / (dp - dq));
    }
    memcpy(in, out, sizeof(uint32_t) * (size_t)m); n = m;
  }
  for (int i = 1; i + 1 < n; i++) monta(it, in[0], in[i], in[i + 1], id);
}
static uint32_t indice(const alvo_desenho *d, uint32_t k) {
  if (!d->index_size) return d->start + k;
  uint32_t i; if (d->index_size == 2) { uint16_t s; memcpy(&s, d->indices + 2 * k, 2); i = s; } else memcpy(&i, d->indices + 4 * k, 4);
  return (uint32_t)((int64_t)i + d->base_vertex);
}
// Dois triângulos seguidos que formam um retângulo em pé viram um só: metade das contas e nenhuma emenda no meio.
static int canto(const tri *t) { for (int i = 0; i < 3; i++) { int a = (i + 1) % 3, b = (i + 2) % 3; if ((t->X[i] == t->X[a] && t->Y[i] == t->Y[b]) || (t->X[i] == t->X[b] && t->Y[i] == t->Y[a])) return i; } return -1; }
static int perto(float a, float b, float c, float d) { return fabsf(a + b - c - d) <= 1e-5f * (fabsf(a) + fabsf(b) + fabsf(c) + fabsf(d)); }
static int retangulo(const item *it, const tri *a, const tri *b) {
  if (!a->reto || !b->reto || a->par || a->frente != b->frente || a->zoff != b->zoff || a->iw[0] != b->iw[0] || a->area != b->area) return 0;
  int i = canto(a), j = canto(b); if (i < 0 || j < 0 || a->X[i] == b->X[j] || a->Y[i] == b->Y[j]) return 0;
  int p = (i + 1) % 3, q = (i + 2) % 3, u = (j + 1) % 3, v = (j + 2) % 3; if (a->X[p] != b->X[u] || a->Y[p] != b->Y[u]) { int t = u; u = v; v = t; }
  if (a->X[p] != b->X[u] || a->Y[p] != b->Y[u] || a->X[q] != b->X[v] || a->Y[q] != b->Y[v] || a->sz[p] != b->sz[u] || a->sz[q] != b->sz[v] || !perto(a->sz[i], b->sz[j], a->sz[p], a->sz[q])) return 0;
  const uint8_t *o = it->saida; size_t z = it->passo; const uint8_t *vi = o + a->v[i] * z, *vj = o + b->v[j] * z, *vp = o + a->v[p] * z, *vq = o + a->v[q] * z;
  if ((a->v[p] != b->v[u] && memcmp(vp, o + b->v[u] * z, z)) || (a->v[q] != b->v[v] && memcmp(vq, o + b->v[v] * z, z))) return 0;
  for (size_t k = 0; k + 4 <= z; k += 4) { float f[4]; memcpy(&f[0], vi + k, 4); memcpy(&f[1], vj + k, 4); memcpy(&f[2], vp + k, 4); memcpy(&f[3], vq + k, 4); if (!perto(f[0], f[1], f[2], f[3]) && memcmp(f, f + 2, 8) && (memcmp(&f[0], &f[3], 4) || memcmp(&f[1], &f[2], 4))) return 0; }
  return 1;
}
// os vértices e os triângulos de um desenho
static void prepara(void *ctx, uint32_t n, int quem) {
  item *it = &itens[n]; const alvo_desenho *d = &it->d; const alvo_pipeline *p = d->p; (void)ctx; (void)quem;
  it->nv = it->nt = 0; it->passo = p->vs->stage_size; it->cv = 0;
  it->sx0 = d->scissor[0] > 0 ? d->scissor[0] : 0; it->sy0 = d->scissor[1] > 0 ? d->scissor[1] : 0; it->sx1 = d->scissor[0] + d->scissor[2] - 1; it->sy1 = d->scissor[1] + d->scissor[3] - 1;
  if (it->sx1 > (int32_t)d->width - 1) it->sx1 = (int32_t)d->width - 1; if (it->sy1 > (int32_t)d->height - 1) it->sy1 = (int32_t)d->height - 1;
  if (it->sx0 > it->sx1 || it->sy0 > it->sy1) return;
  __isim_mtl_args args = d->vargs; args.constant_value = d->constant_value; args.constants = p->vs_constants; if (p->vs_prepare) p->vs_prepare(&args);
  __isim_mtl_vertex_in vin; memset(&vin, 0, sizeof vin); vin.args = &args; vin.base_vertex = (uint32_t)d->base_vertex; vin.base_instance = d->base_instance;
  for (int a = 0; a < ISIM_MTL_MAX_ATTRIBUTES; a++) vin.attr_format[a] = p->attr_format[a];
  uint32_t total = d->count * d->instances; it->cv = total + 16; it->pos = malloc((size_t)it->cv * 16); it->saida = malloc((size_t)it->cv * (it->passo ? it->passo : 1)); it->nv = total;
  for (uint32_t i = 0; i < total; i++) {
    uint32_t inst = i / d->count; vin.vertex_id = indice(d, i % d->count); vin.instance_id = inst + d->base_instance;
    for (int a = 0; a < ISIM_MTL_MAX_ATTRIBUTES; a++) {
      if (!p->attr_format[a]) continue;
      uint32_t b = p->attr_buffer[a]; vin.attr[a] = 0; if (b >= ISIM_MTL_MAX_BUFFERS || !d->vargs.buffers[b]) continue;
      uint32_t modo = p->layout_step[b], taxa = p->layout_rate[b] ? p->layout_rate[b] : 1; uint64_t k = modo == 0 ? 0 : modo == 2 ? d->base_instance + inst / taxa : vin.vertex_id;
      vin.attr[a] = (const uint8_t *)d->vargs.buffers[b] + k * p->layout_stride[b] + p->attr_offset[a];
    }
    float ponto = 1; p->vs->vertex(&vin, it->pos + (size_t)i * 4, &ponto, it->saida + (size_t)i * it->passo);
  }
  double vm = fmax(fabs(d->viewport[2]), fabs(d->viewport[3])); float gb = (float)((1 << 21) / (vm > 1 ? vm : 1)); if (gb < 1) gb = 1;
  uint32_t id = 0;
  for (uint32_t s = 0; s < d->instances; s++) {
    uint32_t f = s * d->count;
    if (d->prim == 3) for (uint32_t k = 0; k + 2 < d->count; k += 3) corta(it, f + k, f + k + 1, f + k + 2, id++, gb);
    else for (uint32_t k = 0; k + 2 < d->count; k++) { if (k & 1) corta(it, f + k + 1, f + k, f + k + 2, id++, gb); else corta(it, f + k, f + k + 1, f + k + 2, id++, gb); }
  }
  uint32_t n2 = 0; for (uint32_t k = 0; k < it->nt; k++) { if (n2 != k) it->t[n2] = it->t[k]; if (k + 1 < it->nt && retangulo(it, &it->t[n2], &it->t[k + 1])) { it->t[n2].par = 1; k++; } n2++; }
  it->nt = n2;
}

// ---- os pontos de uma linha ----
static int compara(uint8_t f, float a, float b) { switch (f) { case 0: return 0; case 1: return a < b; case 2: return a == b; case 3: return a <= b; case 4: return a > b; case 5: return a != b; case 6: return a >= b; default: return 1; } }
static uint8_t marca_op(uint8_t op, uint8_t s, uint8_t r) { switch (op) { case 1: return 0; case 2: return r; case 3: return s == 255 ? 255 : s + 1; case 4: return s ? s - 1 : 0; case 5: return (uint8_t)~s; case 6: return (uint8_t)(s + 1); case 7: return (uint8_t)(s - 1); default: return s; } }
static float fator(uint8_t f, int c, const float *s, const float *d, const float *k) {
  switch (f) { case 0: return 0; case 1: return 1; case 2: return s[c]; case 3: return 1 - s[c]; case 4: return s[3]; case 5: return 1 - s[3]; case 6: return d[c]; case 7: return 1 - d[c]; case 8: return d[3]; case 9: return 1 - d[3];
    case 10: return c == 3 ? 1 : fminf(s[3], 1 - d[3]); case 11: return k[c]; case 12: return 1 - k[c]; case 13: return k[3]; case 14: return 1 - k[3]; default: return 1; }
}
static float mistura(uint8_t op, float s, float fs, float d, float fd) { switch (op) { case 1: return s * fs - d * fd; case 2: return d * fd - s * fs; case 3: return fminf(s, d); case 4: return fmaxf(s, d); default: return s * fs + d * fd; } }
static int inteiro(uint32_t f) { switch (f) { case 13: case 14: case 23: case 24: case 33: case 34: case 53: case 54: case 63: case 64: case 73: case 74: case 91: case 103: case 104: case 113: case 114: case 123: case 124: return 1; default: return 0; } }
static int real(uint32_t f) { switch (f) { case 25: case 55: case 65: case 92: case 93: case 105: case 115: case 125: return 1; default: return 0; } }
static f4 le4(const uint8_t *p) { b4 b; memcpy(&b, p, 4); return __builtin_convertvector(b, f4); }
static void poe4(uint8_t *p, f4 v) { v = __builtin_elementwise_min(__builtin_elementwise_max(v, (f4)0.0f), (f4)255.0f); b4 b = __builtin_convertvector(__builtin_convertvector(v, i4), b4); memcpy(p, &b, 4); }
static f4 un(f4 c) { return __builtin_elementwise_min(__builtin_elementwise_max(c, (f4)0.0f), (f4)1.0f); }

// ---- bordas suaves: como na placa de vídeo, quatro amostras por ponto ----
// Só os pontos de borda guardam as quatro. Os outros continuam com um valor só, direto na tela, no caminho rápido.
typedef struct { uint32_t cor[QUADRO * QUADRO][4]; float z[QUADRO * QUADRO][4]; uint8_t s[QUADRO * QUADRO][4], tem[QUADRO * QUADRO]; int nl[QUADRO], total; } amostras;
static amostras *suaves[32]; static int suave, pede_suave;
void nf_suave(int s) { pede_suave = s; }
static const int AX[4] = {-32, 96, -96, 32}, AY[4] = {-96, -32, 32, 96};      // em 1/256 de ponto

typedef struct { amostras *a; int tx, ty; const item *it; const tri *t; __isim_mtl_fragment_in f; __isim_mtl_args args; uint8_t *interp, *mapa; const item *pronto; } pincel;

// a cor de cada ponto da linha pela função do próprio shader
static void pesos(const tri *t, const double e[2], const double de[2], int i, float w[3], float *z, float *iw) {
  float l0 = (float)(e[0] + de[0] * i), l1 = (float)(e[1] + de[1] * i), l2 = 1 - l0 - l1; *z = l0 * t->sz[0] + l1 * t->sz[1] + l2 * t->sz[2] + t->zoff;
  if (t->reto) { w[0] = l0; w[1] = l1; w[2] = l2; *iw = t->iw[0]; return; }
  float a = l0 * t->iw[0], b = l1 * t->iw[1], c = l2 * t->iw[2], s = a + b + c; w[0] = a / s; w[1] = b / s; w[2] = c / s; *iw = s;
}
static void vary(pincel *p, const float w[3]) {
  const item *it = p->it; const alvo_pipeline *pl = it->d.p; if (!it->passo || !pl->vs->interpolate) { p->f.varyings = p->interp; return; }
  const uint8_t *o = it->saida; size_t z = it->passo; const tri *t = p->t; pl->vs->interpolate(o + t->v[0] * z, o + t->v[1] * z, o + t->v[2] * z, w, p->interp); p->f.varyings = p->interp;
  if (pl->ncopies) { for (uint32_t i = 0; i < pl->ncopies; i++) memcpy(p->mapa + pl->copies[i].dst, p->interp + pl->copies[i].src, pl->copies[i].size); p->f.varyings = p->mapa; }
}
static f8 raiz(f8 x) { return __builtin_elementwise_sqrt(x); }
static f8 sobe(f8 x, float e) {      // potência: a maioria das sombras do Flutter usa 2 e 0,5
  if (e == 2) return x * x; if (e == 0.5f) return raiz(x); if (e == 1) return x;
  i8 b = (i8)x, ex = (b >> 23) - 127; f8 m = (f8)((b & 0x7fffff) | 0x3f800000); i8 alto = m > 1.41421356f; m = (f8)(((i8)(m * 0.5f) & alto) | ((i8)m & ~alto)); f8 k = __builtin_convertvector(ex - alto, f8);      // x = m * 2^k, m perto de 1
  f8 t = (m - 1.0f) / (m + 1.0f), q = t * t, l = (k + t * (2.8853900817779268f + q * (0.9617966939259756f + q * (0.5770780163555854f + q * 0.4121986830635f)))) * e;
  l = __builtin_elementwise_min(__builtin_elementwise_max(l, (f8)-126.0f), (f8)126.0f); f8 i = __builtin_elementwise_floor(l), g = l - i;
  f8 r = 1.0f + g * (0.6931471806f + g * (0.2402265070f + g * (0.0555041087f + g * (0.0096181291f + g * 0.0013333558f)))); r = r * (f8)((__builtin_convertvector(i, i8) + 127) << 23);
  return (f8)((i8)r & (x > 0.0f));
}
#define SEMPRE8(x) ((f8){x, x, x, x, x, x, x, x})
static void sombra(const float *u, float x, float y, float dx, float dy, int n, float *a) {
  // rrect_blur.frag do Flutter, oito pontos por vez: u = cor, centro e ajuste, r1 e expoentes, 1/sigma, borda mínima e escala
  const float cx = u[4], cy = u[5], ax = u[6], ay = u[7], r1 = u[8], ex = u[9], ei = u[10], si = u[12], mb = u[13], es = u[14]; const f8 k = {0, 1, 2, 3, 4, 5, 6, 7};
  for (int i = 0; i < n; i += 8) {
    f8 px = __builtin_elementwise_abs(x + dx * (k + (float)i) - cx) - ax, py = __builtin_elementwise_abs(y + dy * (k + (float)i) - cy) - ay, z = (f8)0.0f;
    f8 mx = __builtin_elementwise_max(px, z), my = __builtin_elementwise_max(py, z), d = sobe(sobe(mx, ex) + sobe(my, ex), ei) + __builtin_elementwise_min(__builtin_elementwise_max(px, py), z) - r1;
    f8 p = si * (mb + d), q = si * d, p2 = p * p, q2 = q * q;
    p = p * 1.128379225730896f + (0.24295000731945038f + (0.03395000100135803f + p2 * 0.013241693377494812f) * (1.2732397317886353f * p2)) * (1.436697244644165f * (p * p2));
    q = q * 1.128379225730896f + (0.24295000731945038f + (0.03395000100135803f + q2 * 0.013241693377494812f) * (1.2732397317886353f * q2)) * (1.436697244644165f * (q * q2));
    f8 r = es * (p / raiz(1.0f + p * p) - q / raiz(1.0f + q * q)); memcpy(a + i, &r, (size_t)(n - i < 8 ? n - i : 8) * 4);
  }
}
static int borda(int v, int n, int modo) { if (v >= 0 && v < n) return v; if (modo == 2) { v %= n; return v < 0 ? v + n : v; } return v < 0 ? 0 : n - 1; }
static float meia(const uint8_t *p) { _Float16 h; memcpy(&h, p, 2); return (float)h; }

static void misto(const alvo_desenho *d, const alvo_mistura *b, f4 sv, uint8_t *q) {
  uint32_t ft = d->color[0].format; if (!real(ft) && !inteiro(ft)) sv = un(sv); float s[4], v[4], o[4]; memcpy(s, &sv, 16); abre(ft, q, v);
  if (b->enabled && !inteiro(ft)) {
    for (int k = 0; k < 3; k++) o[k] = mistura(b->op_rgb, s[k], fator(b->src_rgb, k, s, v, d->blend_color), v[k], fator(b->dst_rgb, k, s, v, d->blend_color));
    o[3] = mistura(b->op_a, s[3], fator(b->src_a, 3, s, v, d->blend_color), v[3], fator(b->dst_a, 3, s, v, d->blend_color));
  } else memcpy(o, s, 16);
  for (int k = 0; k < 4; k++) if (!(b->write_mask & (8 >> k))) o[k] = v[k];
  fecha(ft, q, o);
}
static int cores(pincel *p, int y, int x0, int n, const double e[2], const double de[2], int32_t *ok, int *todos, f4 *cor);
static void linha(pincel *p, int y, int x0, int n, const double e[2], const double de[2]) {
  const item *it = p->it; const alvo_desenho *d = &it->d; const alvo_pipeline *pl = d->p; const tri *t = p->t;
  int32_t ok[QUADRO]; int tudo = 1; float w[3], z, iw;
  // profundidade e máscara (recortes e formas do Flutter)
  uint32_t fz = d->depth.format, bz = d->depth.base ? (fz == 250 ? 2 : fz == 260 ? 8 : 4) : 0; uint8_t *pz = bz ? d->depth.base + (size_t)y * d->depth.bpr + (size_t)x0 * bz : 0;
  uint32_t fs = d->stencil_t.format, bs = d->stencil_t.base ? (fs == 253 ? 1 : 8) : 0; uint8_t *ps = bs ? d->stencil_t.base + (size_t)y * d->stencil_t.bpr + (size_t)x0 * bs + (fs == 253 ? 0 : 4) : 0;
  const alvo_marca *m = &d->stencil[t->frente ? 0 : 1]; uint8_t ref = (uint8_t)d->stencil_ref[t->frente ? 0 : 1]; int usa_s = ps && d->stencil_on, usa_z = pz && d->depth_func != 7, plano = t->sz[0] == t->sz[1] && t->sz[1] == t->sz[2];
  float z0 = t->sz[0] + t->zoff;
#define Z(i) (plano ? z0 : (pesos(t, e, de, i, w, &z, &iw), z))
#define LEZ(i) (fz == 250 ? *(uint16_t *)(pz + 2 * (i)) / 65535.0f : *(float *)(pz + (size_t)(i) * bz))
#define ESTENCIL(i, op) { uint8_t s_ = ps[(size_t)(i) * bs], n_ = marca_op(op, s_, ref); ps[(size_t)(i) * bs] = (uint8_t)((s_ & ~m->write_mask) | (n_ & m->write_mask)); }
  if (usa_s || usa_z) {
    int c = 0;
    if (!usa_s && plano && fz != 250) {
      uint8_t f = d->depth_func;      // duas voltas iguais: com o passo fixo o compilador faz oito pontos por vez
#define VARRE(op) for (int i = 0; i < n; i++) { ok[i] = z0 op ((float *)pz)[(size_t)i * qz]; c += ok[i]; }
      if (bz == 8 && f == 4) { enum { qz = 2 }; VARRE(>) } else if (bz == 8 && f == 6) { enum { qz = 2 }; VARRE(>=) } else { size_t qz = bz / 4; if (f == 4) VARRE(>) else if (f == 6) VARRE(>=) else if (f == 1) VARRE(<) else if (f == 3) VARRE(<=) else for (int i = 0; i < n; i++) { ok[i] = compara(f, z0, LEZ(i)); c += ok[i]; } }
    } else for (int i = 0; i < n; i++) {
      ok[i] = 0;
      if (usa_s && !compara(m->func, (float)(ref & m->read_mask), (float)(ps[(size_t)i * bs] & m->read_mask))) { ESTENCIL(i, m->fail) continue; }
      if (usa_z && !compara(d->depth_func, Z(i), LEZ(i))) { if (usa_s) ESTENCIL(i, m->zfail) continue; }
      ok[i] = 1; c++;
    }
    if (!c) return; tudo = c == n;
  }
  const alvo_cor *a = &d->color[0]; const alvo_mistura *b = &pl->blend[0]; int pinta = pl->fs && a->base && (pl->fs->color_outputs & 1) && b->write_mask;
  f4 cor[QUADRO]; int uma = pinta ? cores(p, y, x0, n, e, de, ok, &tudo, cor) : 0;
  if (usa_s && m->pass) for (int i = 0; i < n; i++) if (tudo || ok[i]) ESTENCIL(i, m->pass)
  if (pz && d->depth_write && plano && bz == 8) { float *q = (float *)pz; if (tudo) for (int i = 0; i < n; i++) q[2 * i] = z0; else for (int i = 0; i < n; i++) q[2 * i] = ok[i] ? z0 : q[2 * i]; }
  else if (pz && d->depth_write) for (int i = 0; i < n; i++) if (tudo || ok[i]) { float v = Z(i); if (fz == 250) *(uint16_t *)(pz + 2 * i) = (uint16_t)(fminf(fmaxf(v, 0), 1) * 65535 + 0.5f); else *(float *)(pz + (size_t)i * bz) = v; }
  if (!pinta) return;
  // mistura com o que já está na tela
  uint32_t ft = a->format; int simples = b->write_mask == 15 && !(b->op_rgb | b->op_a), por_cima = simples && b->enabled && b->src_rgb == 1 && b->src_a == 1 && b->dst_rgb == 5 && b->dst_a == 5, copia = simples && (!b->enabled || (b->src_rgb == 1 && b->src_a == 1 && !b->dst_rgb && !b->dst_a));
  if ((ft == 80 || ft == 70) && (por_cima || copia)) {
    uint8_t *q = a->base + (size_t)y * a->bpr + (size_t)x0 * 4;
    if (uma) {
      f4 c = un(cor[0]); float r = copia ? 0 : 1 - c.w; if (por_cima && c.w <= 0 && c.x <= 0 && c.y <= 0 && c.z <= 0) return; if (ft == 80) c = c.zyxw; c = c * 255.0f + 0.5f;
      if (r <= 0) { uint32_t v; poe4((uint8_t *)&v, c); uint32_t *o = (uint32_t *)q; if (tudo) for (int i = 0; i < n; i++) o[i] = v; else for (int i = 0; i < n; i++) o[i] = ok[i] ? v : o[i]; return; }
      int i = 0; if (tudo) { f8 cc = {c.x, c.y, c.z, c.w, c.x, c.y, c.z, c.w}; for (; i + 2 <= n; i += 2) { b8 o; memcpy(&o, q + 4 * i, 8); f8 v = __builtin_elementwise_min(cc + __builtin_convertvector(o, f8) * r, (f8)255.0f); o = __builtin_convertvector(__builtin_convertvector(v, i8), b8); memcpy(q + 4 * i, &o, 8); } }
      for (; i < n; i++) if (tudo || ok[i]) poe4(q + 4 * i, c + le4(q + 4 * i) * r);
      return;
    }
    for (int i = 0; i < n; i++) if (tudo || ok[i]) {
      f4 c = un(cor[i]); if (por_cima && c.w <= 0 && c.x <= 0 && c.y <= 0 && c.z <= 0) continue; f4 k = (ft == 80 ? c.zyxw : c) * 255.0f + 0.5f; poe4(q + 4 * i, copia ? k : k + le4(q + 4 * i) * (1 - c.w));
    }
    return;
  }
  uint32_t bt = tamanho(ft); uint8_t *q = a->base + (size_t)y * a->bpr + (size_t)x0 * bt;
  for (int i = 0; i < n; i++) if (tudo || ok[i]) {
    misto(d, b, cor[uma ? 0 : i], q + (size_t)i * bt);
  }
}
static int cores(pincel *p, int y, int x0, int n, const double e[2], const double de[2], int32_t *ok, int *todos, f4 *cor) {      // devolve 1 quando é uma cor só
  const item *it = p->it; const alvo_desenho *d = &it->d; const alvo_pipeline *pl = d->p; const tri *t = p->t; const alvo_cor *a = &d->color[0]; float w[3], z, iw;
  switch (it->modo) {
    case COR: memcpy(&cor[0], d->fargs.buffers[0], 16); return 1;
    case SOMBRA: {
      float v0[2], v1[2], al[QUADRO + 8]; f4 u; pesos(t, e, de, 0, w, &z, &iw); vary(p, w); memcpy(v0, p->f.varyings, 8); pesos(t, e, de, QUADRO, w, &z, &iw); vary(p, w); memcpy(v1, p->f.varyings, 8);
      sombra(d->fargs.buffers[0], v0[0], v0[1], (v1[0] - v0[0]) / QUADRO, (v1[1] - v0[1]) / QUADRO, n, al); memcpy(&u, d->fargs.buffers[0], 16); for (int i = 0; i < n; i++) cor[i] = u * al[i]; break;
    }
    case LETRA: {      // glyph_atlas.frag com o atlas de um byte por ponto
      const __isim_mtl_texture *x = d->fargs.textures[0]; const __isim_mtl_sampler *s = d->fargs.samplers[0]; const uint8_t *u = d->fargs.buffers[0], *base = x->levels[0]; uint32_t bpr = x->level_bpr[0], bx = x->format == 1 || x->format == 10 ? 1 : 4, ca = bx == 1 ? 0 : 3; int W = (int)x->width, H = (int)x->height;
      f4 tc = {meia(u + 8), meia(u + 10), meia(u + 12), meia(u + 14)}; float ct; memcpy(&ct, u + 16, 4);
      float v0[2], v1[2]; pesos(t, e, de, 0, w, &z, &iw); vary(p, w); memcpy(v0, p->f.varyings, 8); pesos(t, e, de, QUADRO, w, &z, &iw); vary(p, w); memcpy(v1, p->f.varyings, 8);
      float ux = v0[0] * W, uy = v0[1] * H, dx = (v1[0] - v0[0]) * W / QUADRO, dy = (v1[1] - v0[1]) * H / QUADRO;
      for (int i = 0; i < n; i++) {
        float fx = ux + dx * i, fy = uy + dy * i, k;
        if (s->mag_filter == 1 || s->min_filter == 1) {
          fx -= 0.5f; fy -= 0.5f; int xi = (int)floorf(fx), yi = (int)floorf(fy); float gx = fx - xi, gy = fy - yi; int xa = borda(xi, W, 0), xb = borda(xi + 1, W, 0); const uint8_t *l0 = base + (size_t)borda(yi, H, 0) * bpr + ca, *l1 = base + (size_t)borda(yi + 1, H, 0) * bpr + ca;
          k = ((l0[xa * (int)bx] * (1 - gx) + l0[xb * (int)bx] * gx) * (1 - gy) + (l1[xa * (int)bx] * (1 - gx) + l1[xb * (int)bx] * gx) * gy) / 255.0f;
        } else k = base[(size_t)borda((int)floorf(fy), H, 0) * bpr + (size_t)borda((int)floorf(fx), W, 0) * bx + ca] / 255.0f;
        if (ct != 1 && k > 0 && k < 1) k = 1 - powf(1 - k, ct);
        cor[i] = tc * k;
      }
      break;
    }
    default: {
      __isim_mtl_fragment_in *f = &p->f; f->front_facing = t->frente; f->primitive_id = t->id;
      for (int i = 0; i < n; i++) {
        if (!(*todos) && !ok[i]) continue;
        pesos(t, e, de, i, w, &z, &iw); vary(p, w); f->position[0] = x0 + i + 0.5f; f->position[1] = y + 0.5f; f->position[2] = z; f->position[3] = iw;
        if (it->modo == GERAL_LE && a->base) abre(a->format, a->base + (size_t)y * a->bpr + (size_t)(x0 + i) * tamanho(a->format), f->color_in[0]);
        f->depth_written = 0;
        if (!pl->fs->fragment(f)) { if ((*todos)) { for (int k = 0; k < n; k++) ok[k] = 1; (*todos) = 0; } ok[i] = 0; continue; }
        memcpy(&cor[i], f->color[0], 16);
      }
    }
  }
  return 0;
}
// um ponto de borda, amostra por amostra
static void ponto(pincel *p, int y, int x, int quais, const double e[2], const double de[2]) {
  const item *it = p->it; const alvo_desenho *d = &it->d; const alvo_pipeline *pl = d->p; const tri *t = p->t; amostras *q = p->a; int k = (y - p->ty) * QUADRO + x - p->tx; const alvo_cor *a = &d->color[0];
  uint32_t *px = (uint32_t *)(a->base + (size_t)y * a->bpr) + x; uint8_t *pz = d->depth.base ? d->depth.base + (size_t)y * d->depth.bpr + (size_t)x * 8 : 0; uint32_t *cs = q->cor[k]; float *zs = q->z[k]; uint8_t *ss = q->s[k];
  if (!q->tem[k]) { q->tem[k] = 1; q->nl[y - p->ty]++; q->total++; for (int i = 0; i < 4; i++) { cs[i] = *px; if (pz) { zs[i] = *(float *)pz; ss[i] = pz[4]; } } }
  const alvo_marca *m = &d->stencil[t->frente ? 0 : 1]; uint8_t ref = (uint8_t)d->stencil_ref[t->frente ? 0 : 1]; float w[3], z, iw; pesos(t, e, de, 0, w, &z, &iw); int passa = 0;
#define MARCA(op) { uint8_t n_ = marca_op(op, ss[i], ref); ss[i] = (uint8_t)((ss[i] & ~m->write_mask) | (n_ & m->write_mask)); }
  for (int i = 0; i < 4; i++) if (quais & 1 << i) {
    if (pz && d->stencil_on && !compara(m->func, (float)(ref & m->read_mask), (float)(ss[i] & m->read_mask))) { MARCA(m->fail) continue; }
    if (pz && d->depth_func != 7 && !compara(d->depth_func, z, zs[i])) { if (d->stencil_on) MARCA(m->zfail) continue; }
    passa |= 1 << i;
  }
  if (!passa) return;
  const alvo_mistura *b = &pl->blend[0]; f4 cor[1]; int32_t ok[1] = {1}; int todos = 1, pinta = pl->fs && (pl->fs->color_outputs & 1) && b->write_mask;
  if (pinta) { if (it->modo == GERAL_LE) { uint32_t media = 0; for (int c = 0; c < 32; c += 8) media |= ((cs[0] >> c & 255) + (cs[1] >> c & 255) + (cs[2] >> c & 255) + (cs[3] >> c & 255) + 2) / 4 << c; *px = media; } cores(p, y, x, 1, e, de, ok, &todos, cor); if (!todos && !ok[0]) return; }
  f4 c = pinta ? un(cor[0]) : (f4)0.0f; int simples = b->write_mask == 15 && !(b->op_rgb | b->op_a), por_cima = simples && b->enabled && b->src_rgb == 1 && b->src_a == 1 && b->dst_rgb == 5 && b->dst_a == 5, copia = simples && (!b->enabled || (b->src_rgb == 1 && b->src_a == 1 && !b->dst_rgb && !b->dst_a));
  f4 o = (a->format == 80 ? c.zyxw : c) * 255.0f + 0.5f;
  for (int i = 0; i < 4; i++) if (passa & 1 << i) {
    if (pz) { if (d->stencil_on && m->pass) MARCA(m->pass) if (d->depth_write) zs[i] = z; }
    if (!pinta) continue;
    if (copia) poe4((uint8_t *)&cs[i], o); else if (por_cima) poe4((uint8_t *)&cs[i], o + le4((uint8_t *)&cs[i]) * (1 - c.w)); else misto(d, b, c, (uint8_t *)&cs[i]);
  }
  if (cs[0] == cs[1] && cs[1] == cs[2] && cs[2] == cs[3] && (!pz || (zs[0] == zs[1] && zs[1] == zs[2] && zs[2] == zs[3] && ss[0] == ss[1] && ss[1] == ss[2] && ss[2] == ss[3]))) {      // voltou a ser um valor só
    *px = cs[0]; if (pz) { *(float *)pz = zs[0]; pz[4] = ss[0]; } q->tem[k] = 0; q->nl[y - p->ty]--; q->total--;
  }
}
static void junta(pincel *p, const alvo_desenho *d) {      // fim do quadrado: a média das amostras vai para a tela
  amostras *q = p->a; if (!q->total) return;
  for (int l = 0; l < QUADRO; l++) if (q->nl[l]) {
    uint32_t *px = (uint32_t *)(d->color[0].base + (size_t)(p->ty + l) * d->color[0].bpr) + p->tx; uint8_t *pz = d->depth.base ? d->depth.base + (size_t)(p->ty + l) * d->depth.bpr + (size_t)p->tx * 8 : 0;
    for (int x = 0; x < QUADRO; x++) { int k = l * QUADRO + x; if (!q->tem[k]) continue; q->tem[k] = 0; const uint32_t *c = q->cor[k]; uint32_t v = 0; for (int i = 0; i < 32; i += 8) v |= ((c[0] >> i & 255) + (c[1] >> i & 255) + (c[2] >> i & 255) + (c[3] >> i & 255) + 2) / 4 << i; px[x] = v; if (pz) { *(float *)(pz + 8 * x) = q->z[k][0]; pz[8 * x + 4] = q->s[k][0]; } }
    q->nl[l] = 0;
  }
  q->total = 0;
}
static int64_t piso(int64_t a, int64_t b) { int64_t q = a / b; return q - (a % b != 0 && (a < 0) != (b < 0)); }      // divisão para baixo
typedef struct { int64_t ex[3], ey[3], bi[3]; int de[5], ate[5]; } lados;      // 4 amostras e o centro do ponto
static void trecho(const tri *t, const lados *l, int k, int64_t py, int64_t px, int *de, int *ate) {      // onde um lado começa e termina em uma linha
  int a = (k + 1) % 3; int64_t v = l->ex[k] * (py - t->Y[a]) - l->ey[k] * (px - t->X[a]) + l->bi[k], s = -l->ey[k] * 256;
  if (s > 0) { if (v < 0) { int64_t c = (-v + s - 1) / s; if (c > *de) *de = c > QUADRO ? QUADRO : (int)c; } } else if (s < 0) { int64_t c = piso(v, -s); if (c < *ate) *ate = c < -1 ? -1 : (int)c; } else if (v < 0) *ate = -1;
}
static void corre(pincel *p, int y, int x, int n, const double w0[2], const double dw[2], int bx) {      // pontos inteiros: os de um valor só vão de uma vez
  while (n > 0) {
    int c = n; if (p->a && p->a->nl[y - p->ty]) { const uint8_t *q = p->a->tem + (y - p->ty) * QUADRO + x - p->tx; c = 0; while (c < n && !q[c]) c++; }
    if (c) { double w[2] = {w0[0] + dw[0] * (x - bx), w0[1] + dw[1] * (x - bx)}; linha(p, y, x, c, w, dw); x += c; n -= c; }
    if (n > 0) { double w[2] = {w0[0] + dw[0] * (x - bx), w0[1] + dw[1] * (x - bx)}; ponto(p, y, x, 15, w, dw); x++; n--; }
  }
}
static void triangulo(pincel *p, const tri *t, int tx0, int ty0, int tx1, int ty1) {
  int x0 = t->x0 > tx0 ? t->x0 : tx0, y0 = t->y0 > ty0 ? t->y0 : ty0, x1 = t->x1 < tx1 ? t->x1 : tx1, y1 = t->y1 < ty1 ? t->y1 : ty1; if (x0 > x1 || y0 > y1) return;
  lados l; double A = 1.0 / (double)t->area; p->t = t; int fino = p->a && p->it->modo != LETRA && p->it->modo != SOMBRA, i0 = fino ? 0 : 4, i1 = fino ? 4 : 5;      // letras e sombras já vêm com a borda suave
  for (int k = 0; k < 3; k++) { int a = (k + 1) % 3, b = (k + 2) % 3; l.ex[k] = t->X[b] - t->X[a]; l.ey[k] = t->Y[b] - t->Y[a]; l.bi[k] = (l.ey[k] == 0 && l.ex[k] > 0) || l.ey[k] < 0 ? 0 : -1; }
#define AMX(i) ((i) == 4 ? 0 : AX[i])
#define AMY(i) ((i) == 4 ? 0 : AY[i])
  int64_t px = (int64_t)x0 * 256 + 128, cima = 0, baixo = 0; uint8_t livre[3] = {0, 0, 0};
  if (t->par) {
    int64_t esq = t->X[0] < t->X[1] ? t->X[0] : t->X[1], dir = t->X[0] > t->X[1] ? t->X[0] : t->X[1]; if (t->X[2] < esq) esq = t->X[2]; if (t->X[2] > dir) dir = t->X[2];
    cima = t->Y[0] < t->Y[1] ? t->Y[0] : t->Y[1]; baixo = t->Y[0] > t->Y[1] ? t->Y[0] : t->Y[1]; if (t->Y[2] < cima) cima = t->Y[2]; if (t->Y[2] > baixo) baixo = t->Y[2];
    for (int i = i0; i < i1; i++) { int64_t a = esq - px - AMX(i), b = dir - px - AMX(i); a = a <= 0 ? 0 : (a + 255) >> 8; b = b <= 0 ? -1 : ((b + 255) >> 8) - 1; l.de[i] = a > QUADRO ? QUADRO : (int)a; l.ate[i] = b > x1 - x0 ? x1 - x0 : (int)b; }
  } else {
    // o lado que não passa por este pedaço não precisa de conta linha a linha
    int64_t qx0 = (int64_t)x0 * 256, qx1 = (int64_t)x1 * 256 + 256, qy0 = (int64_t)y0 * 256, qy1 = (int64_t)y1 * 256 + 256;
    for (int k = 0; k < 3; k++) { int a = (k + 1) % 3; int64_t cx = l.ey[k] > 0 ? qx1 : qx0, cy = l.ex[k] > 0 ? qy0 : qy1; livre[k] = l.ex[k] * (cy - t->Y[a]) - l.ey[k] * (cx - t->X[a]) + l.bi[k] >= 0;
      cx = l.ey[k] > 0 ? qx0 : qx1; cy = l.ex[k] > 0 ? qy1 : qy0; if (l.ex[k] * (cy - t->Y[a]) - l.ey[k] * (cx - t->X[a]) + l.bi[k] < 0) return; }
  }
  if (!t->par) for (int i = i0; i < i1; i++) { l.de[i] = 0; l.ate[i] = x1 - x0; for (int k = 0; k < 3; k++) if (!l.ex[k] && !livre[k]) trecho(t, &l, k, 0, px + AMX(i), &l.de[i], &l.ate[i]); }      // lado em pé: igual em todas as linhas
  double dw[2] = {(double)(-l.ey[0] * 256) * A, (double)(-l.ey[1] * 256) * A};
  for (int y = y0; y <= y1; y++) {
    int64_t py = (int64_t)y * 256 + 128; int de[5], ate[5], fora0 = QUADRO, fora1 = -1, in0 = 0, in1 = QUADRO;
    for (int i = i0; i < i1; i++) {
      de[i] = l.de[i]; ate[i] = l.ate[i]; if (t->par) { int64_t ys = py + AMY(i); if (ys < cima || ys >= baixo) ate[i] = -1; } else for (int k = 0; k < 3; k++) if (l.ex[k] && !livre[k]) trecho(t, &l, k, py + AMY(i), px + AMX(i), &de[i], &ate[i]);
      if (de[i] > ate[i]) { in1 = -1; de[i] = QUADRO; ate[i] = -1; continue; }
      if (de[i] < fora0) fora0 = de[i]; if (ate[i] > fora1) fora1 = ate[i]; if (de[i] > in0) in0 = de[i]; if (ate[i] < in1) in1 = ate[i];
    }
    if (fora0 > fora1) continue;
    double w0[2]; for (int k = 0; k < 2; k++) { int a = (k + 1) % 3; w0[k] = (double)(l.ex[k] * (py - t->Y[a]) - l.ey[k] * (px - t->X[a])) * A; }
    int x = fora0;
#define BORDAS(fim) for (; x <= (fim); x++) { int q = 0; for (int i = 0; i < 4; i++) if (x >= de[i] && x <= ate[i]) q |= 1 << i; if (q) { double w[2] = {w0[0] + dw[0] * x, w0[1] + dw[1] * x}; ponto(p, y, x0 + x, q, w, dw); } }
    if (in0 > in1) { BORDAS(fora1) continue; }
    BORDAS(in0 - 1) corre(p, y, x0 + in0, in1 - in0 + 1, w0, dw, x0); x = in1 + 1; BORDAS(fora1)
  }
}
static void quadrado(void *ctx, uint32_t q, int quem) {
  uint32_t a = ini[q], b = ini[q + 1]; (void)ctx; (void)quem; int tx = (int)(q % qx) * QUADRO, ty = (int)(q / qx) * QUADRO;
  for (uint32_t i = 0; i < nlimpas; i++) {
    const limpeza *l = &limpas[i]; int x1 = tx + QUADRO < (int)l->t.width ? tx + QUADRO : (int)l->t.width, y1 = ty + QUADRO < (int)l->t.height ? ty + QUADRO : (int)l->t.height; uint32_t n = l->n;
    for (int y = ty; y < y1; y++) { uint8_t *o = l->t.base + (size_t)y * l->t.bpr; if (n == 1) memset(o + tx, l->v[0], (size_t)(x1 - tx)); else if (n == 4) { uint32_t v; memcpy(&v, l->v, 4); for (int x = tx; x < x1; x++) ((uint32_t *)o)[x] = v; } else if (n == 8) { uint64_t v; memcpy(&v, l->v, 8); for (int x = tx; x < x1; x++) ((uint64_t *)o)[x] = v; } else for (int x = tx; x < x1; x++) memcpy(o + (size_t)x * n, l->v, n); }
  }
  if (a == b) return;
  pincel p; p.a = 0; p.tx = tx; p.ty = ty; if (suave) { if (!suaves[quem]) suaves[quem] = calloc(1, sizeof(amostras)); p.a = suaves[quem]; }
  memset(&p.f, 0, sizeof p.f); p.pronto = 0; p.f.args = &p.args; _Alignas(16) uint8_t v1[2048], v2[2048]; memset(v1, 0, sizeof v1); memset(v2, 0, sizeof v2); p.interp = v1; p.mapa = v2;
  for (; a < b; a++) {
    const item *it = &itens[lista_i[a]]; p.it = it;
    if (p.pronto != it) { p.pronto = it; if (it->modo >= GERAL && it->d.p->fs) { p.args = it->d.fargs; p.args.constant_value = it->d.constant_value; p.args.constants = it->d.p->fs_constants; if (it->d.p->fs_prepare) it->d.p->fs_prepare(&p.args); } }
    triangulo(&p, &it->t[lista_t[a]], tx, ty, tx + QUADRO - 1, ty + QUADRO - 1);
  }
  if (p.a) junta(&p, &itens[lista_i[b - 1]].d);
}
void nf_termina(void) {      // desenha tudo o que esperava
  pthread_mutex_lock(&trava); if (!nitens && !nlimpas) { pthread_mutex_unlock(&trava); return; }
  suave = pede_suave; for (uint32_t i = 0; i < nitens && suave; i++) { const alvo_desenho *d = &itens[i].d; if ((d->color[0].format != 70 && d->color[0].format != 80) || !d->color[0].base || (d->depth.base && d->depth.format != 260) || (d->stencil_t.base && d->stencil_t.base != d->depth.base)) suave = 0; }
  paralelo(nitens, prepara, 0);
  qx = ((nitens ? itens[0].d.width : limpas[0].t.width) + QUADRO - 1) / QUADRO; qy = ((nitens ? itens[0].d.height : limpas[0].t.height) + QUADRO - 1) / QUADRO; uint32_t nq = qx * qy;
  ini = realloc(ini, (nq + 2) * sizeof *ini); memset(ini, 0, (nq + 2) * sizeof *ini);
#define PARA_CADA for (uint32_t i = 0; i < nitens; i++) for (uint32_t k = 0; k < itens[i].nt; k++) for (int ty = itens[i].t[k].y0 / QUADRO; ty <= itens[i].t[k].y1 / QUADRO; ty++) for (int tx = itens[i].t[k].x0 / QUADRO; tx <= itens[i].t[k].x1 / QUADRO; tx++)
  PARA_CADA ini[(uint32_t)ty * qx + (uint32_t)tx + 2]++;
  for (uint32_t q = 0; q < nq; q++) ini[q + 2] += ini[q + 1];
  size_t total = ini[nq + 1]; if (total > c_lista) { c_lista = total * 2; lista_i = realloc(lista_i, c_lista * 4); lista_t = realloc(lista_t, c_lista * 4); }
  PARA_CADA { uint32_t o = ini[(uint32_t)ty * qx + (uint32_t)tx + 1]++; lista_i[o] = i; lista_t[o] = k; }
  if (total || nlimpas) paralelo(nq, quadrado, 0);
  for (uint32_t i = 0; i < nitens; i++) { free(itens[i].pos); free(itens[i].saida); free(itens[i].t); }
  nitens = nlimpas = 0; pthread_mutex_unlock(&trava);
}
static alvo_cor de, para;      // nesta passada, o que ia para um lugar vai direto para o destino final
void nf_troca(const alvo_cor *a, const alvo_cor *b) { if (a) { de = *a; para = *b; } else de.base = 0; }
static void desenha(const alvo_desenho *d) {
  alvo_desenho outro; if (de.base && d->color[0].base == de.base) { outro = *d; outro.color[0] = para; d = &outro; }
  const alvo_pipeline *p = d->p; if (!p || !p->vs || !p->vs->vertex || !d->count || !d->instances) return;
  int outros = 0; for (int i = 1; i < ISIM_MTL_MAX_COLORS; i++) outros |= d->color[i].base != 0;
  uint32_t fs = d->stencil_t.format, fz = d->depth.format;
  if ((d->prim != 3 && d->prim != 4) || d->fill || d->visibility || !p->rasterize || outros || (p->fs && p->fs->writes_depth) || p->vs->stage_size > 2048 || (p->fs && p->fs->stage_size > 2048)
      || (d->depth.base && fz != 250 && fz != 252 && fz != 260) || (d->stencil_t.base && fs != 253 && fs != 260 && fs != 261)) { nf_termina(); original(d); return; }
  if (nitens && (itens[0].d.color[0].base != d->color[0].base || itens[0].d.depth.base != d->depth.base || itens[0].d.width != d->width || itens[0].d.height != d->height)) nf_termina();
  if (!nitens && nlimpas && (limpas[0].t.width != d->width || limpas[0].t.height != d->height)) nf_termina();
  pthread_mutex_lock(&trava);
  if (nitens == citens) { citens = citens ? citens * 2 : 256; itens = realloc(itens, citens * sizeof *itens); }
  item *it = &itens[nitens++]; memset((char *)it + sizeof it->d, 0, sizeof *it - sizeof it->d); it->d = *d; it->modo = nf_modo(d);
  pthread_mutex_unlock(&trava);
}
// ---- limpar a tela e a profundidade ----
// fica para o começo de cada quadrado, junto com os desenhos da passada
void nf_enche(const alvo_cor *t, const uint8_t *v, uint32_t n) {
  if (de.base && t->base == de.base) t = &para; if (!t->base || !t->width || !t->height) return; if (nitens || nlimpas == 8 || (nlimpas && (limpas[0].t.width != t->width || limpas[0].t.height != t->height))) nf_termina();
  pthread_mutex_lock(&trava); limpeza *l = &limpas[nlimpas++]; l->t = *t; memcpy(l->v, v, n > 16 ? 16 : n); l->n = n; pthread_mutex_unlock(&trava);
}

static int desvia(uint8_t *f, void *novo) {
  uintptr_t pg = (uintptr_t)f & ~(uintptr_t)16383; if (mprotect((void *)pg, 32768, PROT_READ | PROT_WRITE | PROT_EXEC)) return 0;
  uint8_t j[14] = {0xff, 0x25}; memcpy(j + 6, &novo, 8); memcpy(f, j, 14); mprotect((void *)pg, 32768, PROT_READ | PROT_EXEC); return 1;
}
// Só troca se as funções forem exatamente as do isim que este arquivo conhece.
int nf_desenho_liga(void) {
  void *h = dlopen("/System/Library/Frameworks/Metal.framework/Metal", RTLD_LAZY); if (!h) return 0;
  uint8_t *f = dlsym(h, "isim_mtl_draw_run"), *c = dlsym(h, "isim_mtl_fill"); paralelo = dlsym(h, "isim_mtl_parallel"); abre = dlsym(h, "isim_mtl_unpack"); fecha = dlsym(h, "isim_mtl_pack"); tamanho = dlsym(h, "isim_mtl_bpp");
  static const uint8_t esperado[20] = {0x55, 0x48, 0x89, 0xe5, 0x41, 0x57, 0x41, 0x56, 0x41, 0x55, 0x41, 0x54, 0x53, 0x48, 0x81, 0xec, 0x08, 0x01, 0, 0};
  if (!f || !c || !paralelo || !abre || !fecha || !tamanho || memcmp(f, esperado, 20) || memcmp(c, "\x48\x83\x3f\x00\x0f\x84", 6)) return 0;
  uint8_t *m = mmap(0, 4096, PROT_READ | PROT_WRITE | PROT_EXEC, MAP_PRIVATE | MAP_ANON, -1, 0); if (m == MAP_FAILED) return 0;
  void *volta = f + 20; memcpy(m, f, 20); m[20] = 0xff; m[21] = 0x25; memset(m + 22, 0, 4); memcpy(m + 26, &volta, 8); original = (void *)m;
  return desvia(f, desenha) && desvia(c, nf_enche);
}
