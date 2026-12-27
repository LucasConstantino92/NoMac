// LD_PRELOAD de diagnostico: registra a pilha em /tmp/queda.txt quando o app quebra, inclusive com a pilha estourada.
#define _GNU_SOURCE
#include <signal.h>
#include <dlfcn.h>
#include <pthread.h>
#include <stdlib.h>
#include <stdio.h>
#include <string.h>
#include <unistd.h>
#include <fcntl.h>
#include <sys/mman.h>
#include <sys/uio.h>
#include <ucontext.h>
static struct sigaction dele[65]; static int feito;
static void alt(void){ stack_t s={0}; s.ss_size=256*1024; s.ss_sp=mmap(0,s.ss_size,PROT_READ|PROT_WRITE,MAP_PRIVATE|MAP_ANONYMOUS,-1,0); sigaltstack(&s,0); }
static int le(unsigned long a,unsigned long*v,int n){ struct iovec l={v,8*n},r={(void*)a,8*n}; return process_vm_readv(getpid(),&l,1,&r,1,0)==8*n; }
static void pega(int n,siginfo_t*i,void*c){
  if(i->si_code!=0&&!__sync_lock_test_and_set(&feito,1)){
    ucontext_t*u=c; int f=open("/tmp/queda.txt",O_CREAT|O_TRUNC|O_WRONLY,0644); char b[160]; unsigned long bp=u->uc_mcontext.gregs[REG_RBP],v[2];
    dprintf(f,"sinal %d endereco %p rsp %llx\nF %llx\n",n,i->si_addr,u->uc_mcontext.gregs[REG_RSP],u->uc_mcontext.gregs[REG_RIP]);
    if(le(u->uc_mcontext.gregs[REG_RSP],v,1)) dprintf(f,"S %lx\n",v[0]);
    for(int k=0;k<120&&le(bp,v,2);k++){ dprintf(f,"F %lx\n",v[1]); if(v[0]<=bp) break; bp=v[0]; }
    int m=open("/proc/self/maps",O_RDONLY); int r; while((r=read(m,b,sizeof b))>0) write(f,b,r); close(f);
  }
  struct sigaction*d=&dele[n]; if(d->sa_flags&SA_SIGINFO&&d->sa_sigaction) d->sa_sigaction(n,i,c); else if(d->sa_handler>(void(*)(int))1) d->sa_handler(n); else { signal(n,SIG_DFL); raise(n); }
}
typedef int(*sa_t)(int,const struct sigaction*,struct sigaction*);
static int interessa(int n){ return n==SIGSEGV||n==SIGBUS||n==SIGILL||n==SIGTRAP||n==SIGABRT; }
int sigaction(int n,const struct sigaction*a,struct sigaction*o){ static sa_t r; if(!r) r=dlsym(RTLD_NEXT,"sigaction");
  if(!interessa(n)) return r(n,a,o); if(o)*o=dele[n]; if(a) dele[n]=*a; struct sigaction s={0}; s.sa_sigaction=pega; s.sa_flags=SA_SIGINFO|SA_ONSTACK; return r(n,&s,0); }
struct arg{void*(*f)(void*);void*a;}; static void*ini(void*p){ struct arg a=*(struct arg*)p; free(p); alt(); return a.f(a.a); }
int pthread_create(pthread_t*t,const pthread_attr_t*at,void*(*f)(void*),void*a){ static int(*r)(pthread_t*,const pthread_attr_t*,void*(*)(void*),void*); if(!r) r=dlsym(RTLD_NEXT,"pthread_create");
  struct arg*p=malloc(sizeof*p); p->f=f; p->a=a; return r(t,at,ini,p); }
__attribute__((constructor)) static void c(void){ alt(); int s[]={SIGSEGV,SIGBUS,SIGILL,SIGTRAP,SIGABRT}; for(int i=0;i<5;i++) sigaction(s[i],0,0); }

static void anota(const char*q){ if(__sync_lock_test_and_set(&feito,1)) return; int f=open("/tmp/queda.txt",O_CREAT|O_TRUNC|O_WRONLY,0644); dprintf(f,"%s\n",q);
  unsigned long bp=(unsigned long)__builtin_frame_address(0),v[2]; char b[160]; for(int k=0;k<120&&le(bp,v,2);k++){ dprintf(f,"F %lx\n",v[1]); if(v[0]<=bp) break; bp=v[0]; }
  int m=open("/proc/self/maps",O_RDONLY),r; while((r=read(m,b,sizeof b))>0) write(f,b,r); close(f); }
__attribute__((noreturn)) void abort(void){ anota("abort()"); signal(SIGABRT,SIG_DFL); static int(*r)(int); r=dlsym(RTLD_NEXT,"raise"); r(SIGABRT); _exit(134); }
// origem das excecoes: a pilha de cada lancamento vai para /tmp/lance-N.txt (as 6 ultimas)
int _Unwind_RaiseException(void*e){ static int(*r)(void*); static int q; if(!r) r=dlsym(RTLD_NEXT,"_Unwind_RaiseException");
  char n[40]; snprintf(n,sizeof n,"/tmp/lance-%d.txt",__sync_fetch_and_add(&q,1)%6); int f=open(n,O_CREAT|O_TRUNC|O_WRONLY,0644); dprintf(f,"excecao lancada\n");
  unsigned long bp=(unsigned long)__builtin_frame_address(0),v[2]; char b[160]; for(int k=0;k<700&&le(bp+8*k,v,1);k++) if(v[0]>0x100000000ul) dprintf(f,"P %lx\n",v[0]);   // varredura: o motor nao guarda rbp
  int m=open("/proc/self/maps",O_RDONLY),z; while((z=read(m,b,sizeof b))>0) write(f,b,z); close(f); close(m); return r(e); }
