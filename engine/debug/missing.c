// Funções da biblioteca do iPhone que pacotes Swift usam e o motor ainda não tem. Se um dia ele tiver, vale a dele.
extern double lgamma(double), floor(double), fmod(double, double);
extern float lgammaf(float);
extern long double lgammal(long double);
static int sinal(double x) { return x < 0 && floor(x) != x && fmod(floor(x), 2) != 0 ? -1 : 1; }
__attribute__((weak)) double lgamma_r(double x, int *s) { *s = sinal(x); return lgamma(x); }
__attribute__((weak)) float lgammaf_r(float x, int *s) { *s = sinal(x); return lgammaf(x); }
__attribute__((weak)) long double lgammal_r(long double x, int *s) { *s = sinal((double)x); return lgammal(x); }
// O tipo OutputSpan (Swift 6.2) existe no sistema do motor, mas o ligador só o mostra a apps que pedem iOS 26.
extern void *dlsym(void *, const char *);
struct meta { const void *tipo; long estado; };
__attribute__((weak, visibility("hidden"))) struct meta nomac_outputspan(long pedido, const void *a, const void *b, const void *c) __asm__("_$ss10OutputSpanVMa");
struct meta nomac_outputspan(long pedido, const void *a, const void *b, const void *c) {
  static struct meta (*real)(long, const void *, const void *, const void *);
  if (!real) real = (struct meta (*)(long, const void *, const void *, const void *))dlsym((void *)-2, "$ss10OutputSpanVMa");
  return real(pedido, a, b, c);
}
