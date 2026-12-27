// O motor nao tem este cabecalho; o SQLite e outros so precisam que ele exista e do tipo abaixo.
#pragma once
#include <sys/types.h>
#include <stdint.h>
struct statfs { uint32_t f_bsize; int32_t f_iosize; uint64_t f_blocks, f_bfree, f_bavail, f_files, f_ffree; uint32_t f_type, f_flags; char f_fstypename[16], f_mntonname[1024], f_mntfromname[1024]; };
#define MNT_RDONLY 1
static __inline__ int fstatfs(int fd, struct statfs *s) { __builtin_memset(s, 0, sizeof *s); s->f_bsize = 4096; __builtin_memcpy(s->f_fstypename, "apfs", 5); return 0; }
static __inline__ int statfs(const char *caminho, struct statfs *s) { return fstatfs(0, s); }
// a permissao ja foi dada ao criar o arquivo
static __inline__ int fchmod(int fd, mode_t modo) { return 0; }
