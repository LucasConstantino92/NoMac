// O que o C do iPhone tem e o Swift do motor ainda não enxerga. Entra sozinho em todo app Swift (ver extras.py).
#pragma once
#include <stdio.h>
#include <sys/types.h>
#include <time.h>
#include <pthread.h>
#include <MacTypes.h>
#include <os/lock.h>
#ifdef __cplusplus
extern "C" {
#endif
typedef int suseconds_t;
typedef unsigned char u_char;
typedef unsigned short u_short;
typedef unsigned int u_int;
typedef unsigned long u_long;
static inline int fseeko(FILE *f, off_t at, int from) { return fseek(f, (long)at, from); }
static inline off_t ftello(FILE *f) { return (off_t)ftell(f); }
// O sistema do motor tem as travas de leitura e escrita, mas não as declara. Tamanhos iguais aos do iPhone.
#ifndef PTHREAD_RWLOCK_INITIALIZER
typedef struct { long __sig; char __opaque[192]; } pthread_rwlock_t;
typedef struct { long __sig; char __opaque[16]; } pthread_rwlockattr_t;
#define PTHREAD_RWLOCK_INITIALIZER {0x2DA8B3B4, {0}}
int pthread_rwlock_init(pthread_rwlock_t *_Nonnull l, const pthread_rwlockattr_t *_Nullable a);
int pthread_rwlock_destroy(pthread_rwlock_t *_Nonnull l);
int pthread_rwlock_rdlock(pthread_rwlock_t *_Nonnull l);
int pthread_rwlock_tryrdlock(pthread_rwlock_t *_Nonnull l);
int pthread_rwlock_wrlock(pthread_rwlock_t *_Nonnull l);
int pthread_rwlock_trywrlock(pthread_rwlock_t *_Nonnull l);
int pthread_rwlock_unlock(pthread_rwlock_t *_Nonnull l);
#endif
#ifdef __OBJC__
#ifndef NS_SWIFT_NONISOLATED
#define NS_SWIFT_NONISOLATED
#endif
enum { kNilOptions = 0 };
int objc_sync_enter(id _Nonnull obj);
int objc_sync_exit(id _Nonnull obj);
void objc_removeAssociatedObjects(id _Nonnull object);
#include <objc/message.h>
id _Nullable nomac_le_json(id _Nonnull dados, unsigned long opcoes, id _Nullable *_Nonnull erro);
static inline void nomac_fila(id _Nonnull quem, const void *_Nullable fila) { ((void (*)(id, SEL, const void *))objc_msgSend)(quem, sel_registerName("setUnderlyingQueue:"), fila); }
#endif
#ifdef __cplusplus
}
#endif
