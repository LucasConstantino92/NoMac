// Qual é o processador, no formato antigo do Mach-O. O simulador só tem um.
#pragma once
#include <mach/machine.h>
#include <string.h>
enum NXByteOrder { NX_UnknownByteOrder, NX_LittleEndian, NX_BigEndian };
typedef struct { const char *name; cpu_type_t cputype; cpu_subtype_t cpusubtype; enum NXByteOrder byteorder; const char *description; } NXArchInfo;
static inline const NXArchInfo *NXGetLocalArchInfo(void) {
  static const NXArchInfo eu = {"x86_64", 0x01000007, 3, NX_LittleEndian, "Intel x86-64"};
  return &eu;
}
static inline const NXArchInfo *NXGetArchInfoFromCpuType(cpu_type_t t, cpu_subtype_t s) {
  static const NXArchInfo arm = {"arm64", 0x0100000c, 0, NX_LittleEndian, "ARM64"};
  (void)s;
  return t == 0x01000007 ? NXGetLocalArchInfo() : t == 0x0100000c ? &arm : (const NXArchInfo *)0;
}
static inline const NXArchInfo *NXGetArchInfoFromName(const char *n) { return NXGetArchInfoFromCpuType(!strcmp(n, "x86_64") ? 0x01000007 : !strcmp(n, "arm64") ? 0x0100000c : 0, 0); }
