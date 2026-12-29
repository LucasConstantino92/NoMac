// Os atalhos do C da Apple que o motor não traz. Ver NoMacObjC.h.
#pragma once
#ifndef __BEGIN_DECLS
#ifdef __cplusplus
#define __BEGIN_DECLS extern "C" {
#define __END_DECLS }
#else
#define __BEGIN_DECLS
#define __END_DECLS
#endif
#endif
// As versões do iOS que o cabeçalho do motor não nomeia: sem elas uma biblioteca se compila como se o iPhone fosse antigo.
#include <Availability.h>
#ifndef __IPHONE_8_0
#define __IPHONE_8_0 80000
#endif
#ifndef __IPHONE_9_0
#define __IPHONE_9_0 90000
#endif
#ifndef __IPHONE_10_0
#define __IPHONE_10_0 100000
#endif
#ifndef __IPHONE_11_0
#define __IPHONE_11_0 110000
#endif
#ifndef __IPHONE_12_0
#define __IPHONE_12_0 120000
#endif
#ifndef __IPHONE_13_0
#define __IPHONE_13_0 130000
#endif
#ifndef __IPHONE_14_0
#define __IPHONE_14_0 140000
#endif
#ifndef __IPHONE_15_0
#define __IPHONE_15_0 150000
#endif
#ifndef __IPHONE_16_0
#define __IPHONE_16_0 160000
#endif
#ifndef __IPHONE_13_4
#define __IPHONE_13_4 130400
#endif
#ifndef __IPHONE_14_5
#define __IPHONE_14_5 140500
#endif
#ifndef __IPHONE_15_4
#define __IPHONE_15_4 150400
#endif
#ifndef __IPHONE_16_4
#define __IPHONE_16_4 160400
#endif
#ifndef __IPHONE_OS_VERSION_MAX_ALLOWED
#define __IPHONE_OS_VERSION_MAX_ALLOWED 170000
#endif
// API_AVAILABLE(macosx(10.14)), o nome antigo do macOS.
#ifndef __ISIM_AV_I_macosx
#define __ISIM_AV_I_macosx(v)
#define __ISIM_AV_U_macosx
#define __ISIM_AV_D_macosx(a, b)
#endif
#ifndef __unused
#define __unused __attribute__((__unused__))
#endif
#ifndef __used
#define __used __attribute__((__used__))
#endif
#ifndef __deprecated
#define __deprecated __attribute__((__deprecated__))
#endif
#ifndef __deprecated_msg
#define __deprecated_msg(m) __attribute__((__deprecated__(m)))
#endif
#ifndef __printflike
#define __printflike(f, a) __attribute__((__format__(__printf__, f, a)))
#endif
#ifndef __dead2
#define __dead2 __attribute__((__noreturn__))
#endif
#ifndef __pure2
#define __pure2 __attribute__((__const__))
#endif
