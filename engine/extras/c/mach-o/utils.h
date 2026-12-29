#pragma once
#include <mach-o/loader.h>
#include <sys/ucontext.h>
#ifndef MH_MAGIC
#define MH_MAGIC 0xfeedface
#endif
#ifndef MH_CIGAM
#define MH_CIGAM 0xcefaedfe
#endif
#ifndef MH_CIGAM_64
#define MH_CIGAM_64 0xcffaedfe
#endif
#ifndef CPU_SUBTYPE_ARM_V7S
#define CPU_SUBTYPE_ARM_V7S 11
#endif
#ifndef CPU_SUBTYPE_ARM_V7K
#define CPU_SUBTYPE_ARM_V7K 12
#endif
#ifndef MH_EXECUTE_SYM
#define MH_EXECUTE_SYM "_mh_execute_header"
#endif
struct dylib { union { uint32_t offset; } name; uint32_t timestamp, current_version, compatibility_version; };
struct dylib_command { uint32_t cmd, cmdsize; struct dylib dylib; };
#ifndef OSSwapBigToHostInt32
#define OSSwapBigToHostInt32(x) __builtin_bswap32(x)
#endif
