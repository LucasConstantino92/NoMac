// Segura o começo do app até o depurador se ligar, para que ele pare também no que roda ao abrir.
#include <stdlib.h>
#include <string.h>
#include <stdio.h>
#include <unistd.h>
__attribute__((constructor)) static void nomac_espera(void) {
    const char *d = getenv("ISIM_DATA"); char f[1024];
    if (!d || strlen(d) > 900) return;
    snprintf(f, sizeof f, "%s/depurar-espera", d);
    for (int i = 0; i < 600 && access(f, F_OK) == 0; i++) usleep(10000);
}
