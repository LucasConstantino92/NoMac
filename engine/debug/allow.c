// Entra em cada app do iPhone: sem isto o Linux só deixa um programa depurar os próprios filhos.
#include <sys/prctl.h>
__attribute__((constructor)) static void nomac_permite(void) { prctl(PR_SET_PTRACER, PR_SET_PTRACER_ANY, 0, 0, 0); }
