// O estado do processador no momento de uma falha, na forma que o iPhone simulado em Intel usa.
#pragma once
#include <mach/mach.h>
#include <signal.h>
#include <stddef.h>
#include <stdint.h>
#define _STRUCT_X86_THREAD_STATE64 struct __darwin_x86_thread_state64
_STRUCT_X86_THREAD_STATE64 { uint64_t __rax, __rbx, __rcx, __rdx, __rdi, __rsi, __rbp, __rsp, __r8, __r9, __r10, __r11, __r12, __r13, __r14, __r15, __rip, __rflags, __cs, __fs, __gs; };
typedef _STRUCT_X86_THREAD_STATE64 x86_thread_state64_t;
#define _STRUCT_X86_EXCEPTION_STATE64 struct __darwin_x86_exception_state64
_STRUCT_X86_EXCEPTION_STATE64 { uint16_t __trapno, __cpu; uint32_t __err; uint64_t __faultvaddr; };
#define _STRUCT_X86_FLOAT_STATE64 struct __darwin_x86_float_state64
_STRUCT_X86_FLOAT_STATE64 { uint32_t __tudo[131]; };
#define _STRUCT_MCONTEXT64 struct __darwin_mcontext64
_STRUCT_MCONTEXT64 { _STRUCT_X86_EXCEPTION_STATE64 __es; _STRUCT_X86_THREAD_STATE64 __ss; _STRUCT_X86_FLOAT_STATE64 __fs; };
#define _STRUCT_MCONTEXT _STRUCT_MCONTEXT64
typedef _STRUCT_MCONTEXT64 *mcontext_t;
#define _STRUCT_UCONTEXT struct __darwin_ucontext
_STRUCT_UCONTEXT { int uc_onstack; sigset_t uc_sigmask; stack_t uc_stack; _STRUCT_UCONTEXT *uc_link; size_t uc_mcsize; _STRUCT_MCONTEXT64 *uc_mcontext; };
typedef _STRUCT_UCONTEXT ucontext_t;
#ifndef x86_THREAD_STATE64
#define x86_THREAD_STATE64 4
#define x86_THREAD_STATE64_COUNT ((mach_msg_type_number_t)(sizeof(x86_thread_state64_t) / sizeof(int)))
#endif
// No simulador uma parte do app não lê o estado de outra: responde que não deu.
typedef uint32_t *thread_state_t;
typedef uintptr_t pointer_t;
#include <pthread.h>
#include <string.h>
#include <mach-o/loader.h>
#include <objc/message.h>
static inline kern_return_t thread_get_state(thread_t t, int tipo, thread_state_t onde, mach_msg_type_number_t *n) { (void)t; (void)tipo; (void)onde; (void)n; return 5; }
static inline int pthread_getname_np(pthread_t t, char *nome, size_t n) { (void)t; if (n) nome[0] = 0; return 0; }
#ifndef MACH_PORT_INDEX
#define MACH_PORT_INDEX(p) ((p) >> 8)
#endif
#define objc_msgSend_fpret objc_msgSend
#define objc_msgSendSuper_stret objc_msgSend_stret
static inline const struct section_64 *getsectbynamefromheader_64(const struct mach_header_64 *m, const char *seg, const char *sec) {
  const char *p = (const char *)(m + 1);
  for (uint32_t i = 0; i < m->ncmds; i++, p += ((const struct load_command *)p)->cmdsize) {
    if (((const struct load_command *)p)->cmd != LC_SEGMENT_64) continue;
    const struct segment_command_64 *s = (const struct segment_command_64 *)p;
    const struct section_64 *x = (const struct section_64 *)(s + 1);
    for (uint32_t k = 0; k < s->nsects; k++) if (!strncmp(x[k].segname, seg, 16) && !strncmp(x[k].sectname, sec, 16)) return x + k;
  }
  return NULL;
}
#define getsectbynamefromheader(m, seg, sec) ((const struct section *)NULL)
