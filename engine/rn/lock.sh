# gera compat/nomac_trava.so : uma trava unica em volta das funcoes pango_* que o isim-runtime usa
cd "$NM/compat"; R=$(readlink -f "$HOME/.local/lib/isim/$NOMAC_ISIM")/bin/isim-runtime
syms=$(nm -D --undefined-only $R | awk '{print $NF}' | sed 's/@.*//' | grep -E '^pango_' | grep -vE '^pango_(layout_set_markup|parse_markup)$' | sort -u)
{ cat <<'C'
#define _GNU_SOURCE
#include <dlfcn.h>
#include <pthread.h>
static pthread_mutex_t m = PTHREAD_RECURSIVE_MUTEX_INITIALIZER_NP;
static __thread void *pilha[256]; static __thread int topo;
__attribute__((used)) void *nm_entra(void **real, const char *nome, void *volta) { pthread_mutex_lock(&m); if (!*real) *real = dlsym(RTLD_NEXT, nome); pilha[topo++] = volta; return *real; }
__attribute__((used)) void *nm_sai(void) { void *v = pilha[--topo]; pthread_mutex_unlock(&m); return v; }
__asm__(".text\n.type nm_ponte,@function\nnm_ponte:\n"   /* r10 = &real, r11 = nome, [rsp] = retorno */
 "pushq %rbp\nmovq %rsp,%rbp\npushq %rdi\npushq %rsi\npushq %rdx\npushq %rcx\npushq %r8\npushq %r9\npushq %rax\nsubq $136,%rsp\nandq $-16,%rsp\n"
 "movups %xmm0,(%rsp)\nmovups %xmm1,16(%rsp)\nmovups %xmm2,32(%rsp)\nmovups %xmm3,48(%rsp)\nmovups %xmm4,64(%rsp)\nmovups %xmm5,80(%rsp)\nmovups %xmm6,96(%rsp)\nmovups %xmm7,112(%rsp)\n"
 "movq %r10,%rdi\nmovq %r11,%rsi\nmovq 8(%rbp),%rdx\ncall nm_entra\nmovq %rax,%r11\n"
 "movups (%rsp),%xmm0\nmovups 16(%rsp),%xmm1\nmovups 32(%rsp),%xmm2\nmovups 48(%rsp),%xmm3\nmovups 64(%rsp),%xmm4\nmovups 80(%rsp),%xmm5\nmovups 96(%rsp),%xmm6\nmovups 112(%rsp),%xmm7\n"
 "leaq -56(%rbp),%rsp\npopq %rax\npopq %r9\npopq %r8\npopq %rcx\npopq %rdx\npopq %rsi\npopq %rdi\npopq %rbp\n"
 "leaq 1f(%rip),%r10\nmovq %r10,(%rsp)\njmp *%r11\n"
 "1: subq $40,%rsp\nmovq %rax,(%rsp)\nmovq %rdx,8(%rsp)\nmovups %xmm0,16(%rsp)\ncall nm_sai\nmovq %rax,%r11\nmovq (%rsp),%rax\nmovq 8(%rsp),%rdx\nmovups 16(%rsp),%xmm0\naddq $40,%rsp\njmp *%r11\n");
#define F(n) static void *r_##n; __asm__(".globl " #n "\n.type " #n ",@function\n" #n ": leaq r_" #n "(%rip),%r10\nleaq s_" #n "(%rip),%r11\njmp nm_ponte\n.section .rodata\ns_" #n ": .asciz \"" #n "\"\n.text\n"); __attribute__((used)) static void **u_##n = &r_##n;
C
for s in $syms; do echo "F($s)"; done; cat <<'C'
#include <stdlib.h>
#include <string.h>
/* emoji: o motor escreve cada metade do par UTF-16 como 3 bytes; junta nas 4 bytes certas do UTF-8 */
static char *junta(const char *t, int *n) {
  int l = *n < 0 ? (int)strlen(t) : *n, j = 0; const unsigned char *s = (const void *)t; char *o = malloc(l + 1);
  for (int i = 0; i < l;) {
    if (i + 5 < l && s[i] == 0xED && s[i+1] >= 0xA0 && s[i+1] < 0xB0 && s[i+3] == 0xED && s[i+4] >= 0xB0 && s[i+4] < 0xC0) {
      unsigned hi = (s[i+1] & 15) << 6 | (s[i+2] & 63), lo = (s[i+4] & 15) << 6 | (s[i+5] & 63), c = 0x10000 + (hi << 10 | lo);
      o[j++] = 0xF0 | c >> 18; o[j++] = 0x80 | (c >> 12 & 63); o[j++] = 0x80 | (c >> 6 & 63); o[j++] = 0x80 | (c & 63); i += 6;
    } else o[j++] = s[i++];
  }
  o[j] = 0; *n = j; return o;
}
void pango_layout_set_markup(void *l, const char *t, int n) { static void (*r)(void *, const char *, int); pthread_mutex_lock(&m); if (!r) r = dlsym(RTLD_NEXT, "pango_layout_set_markup"); char *o = junta(t, &n); r(l, o, n); free(o); pthread_mutex_unlock(&m); }
int pango_parse_markup(const char *t, int n, unsigned a, void *b, void *c, void *d, void *e) { static int (*r)(const char *, int, unsigned, void *, void *, void *, void *); pthread_mutex_lock(&m); if (!r) r = dlsym(RTLD_NEXT, "pango_parse_markup"); char *o = junta(t, &n); int v = r(o, n, a, b, c, d, e); free(o); pthread_mutex_unlock(&m); return v; }
C
} > nomac_trava.c
gcc -O1 -shared -fPIC -o nomac_trava.so nomac_trava.c -ldl -lpthread
