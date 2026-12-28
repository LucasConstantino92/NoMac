// O motor abre a CoreMotion dele; quem precisa de movimento recebe a do NoMac, que lê a posição do iPhone (engine/motion.py).
// NOMAC_COREMOTION: a biblioteca pronta (motion.sh). Se ela ainda não existe, fica a do motor.
#define _GNU_SOURCE
#include <dlfcn.h>
#include <fcntl.h>
#include <stdarg.h>
#include <stdlib.h>
#include <string.h>

static const char *troca(const char *volatile v) {      // volatile: o compilador acha que o nome nunca é nulo, e o React Native abre um nome nulo
    const char *p = v;
    static const char fim[] = "/usr/lib/swift/libswiftCoreMotion.dylib"; size_t n = p ? strlen(p) : 0; const char *nossa;
    return n >= sizeof fim - 1 && !strcmp(p + n - (sizeof fim - 1), fim) && (nossa = getenv("NOMAC_COREMOTION")) ? nossa : NULL;
}
static int abre(const char *nome, const char *p, int f, mode_t m) {
    int (*real)(const char *, int, ...) = dlsym(RTLD_NEXT, nome); const char *nossa = (f & O_ACCMODE) == O_RDONLY ? troca(p) : NULL;
    int fd = nossa ? real(nossa, f, m) : -1;
    return fd >= 0 ? fd : real(p, f, m);
}
#define MODO mode_t m = 0; if (f & (O_CREAT | O_TMPFILE)) { va_list a; va_start(a, f); m = va_arg(a, mode_t); va_end(a); }
int open(const char *p, int f, ...) { MODO return abre("open", p, f, m); }
int open64(const char *p, int f, ...) { MODO return abre("open64", p, f, m); }
