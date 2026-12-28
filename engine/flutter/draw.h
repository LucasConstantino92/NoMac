// Estruturas do Metal do isim 0.36.0 (MTLRaster.h, licença Apache 2.0), com nomes próprios.
#pragma once
#include <isim_metal_abi.h>
#include <stddef.h>
typedef struct { uint8_t *base; uint32_t bpr, width, height, format; } alvo_cor;
typedef struct { uint8_t enabled, src_rgb, dst_rgb, op_rgb, src_a, dst_a, op_a, write_mask; } alvo_mistura;
typedef struct { uint8_t func, fail, zfail, pass; uint32_t read_mask, write_mask; } alvo_marca;
typedef struct { uint32_t src, dst, size; } alvo_copia;
typedef struct {
  const __isim_mtl_render *vs, *fs; void (*vs_prepare)(const __isim_mtl_args *), (*fs_prepare)(const __isim_mtl_args *); const void *vs_constants, *fs_constants;
  uint32_t attr_format[ISIM_MTL_MAX_ATTRIBUTES], attr_offset[ISIM_MTL_MAX_ATTRIBUTES], attr_buffer[ISIM_MTL_MAX_ATTRIBUTES], layout_stride[ISIM_MTL_MAX_ATTRIBUTES], layout_step[ISIM_MTL_MAX_ATTRIBUTES], layout_rate[ISIM_MTL_MAX_ATTRIBUTES];
  uint32_t ncopies; alvo_copia copies[64]; alvo_mistura blend[ISIM_MTL_MAX_COLORS]; uint32_t rasterize;
} alvo_pipeline;
typedef struct {
  const alvo_pipeline *p; __isim_mtl_args vargs, fargs; int (*constant_value)(const void *, uint32_t, void *, uint32_t);
  double viewport[6]; int32_t scissor[4]; uint8_t cull, winding, fill, depth_clamp; float depth_bias, depth_slope, depth_bias_clamp, blend_color[4];
  uint8_t depth_func, depth_write, stencil_on; alvo_marca stencil[2]; uint32_t stencil_ref[2]; uint8_t prim, index_size; const uint8_t *indices;
  uint32_t start, count, instances, base_instance; int32_t base_vertex; alvo_cor color[ISIM_MTL_MAX_COLORS], depth, stencil_t; uint32_t width, height; uint64_t *visibility; uint8_t visibility_count;
} alvo_desenho;
enum { COR = 1, LETRA, SOMBRA, GERAL, GERAL_LE };      // GERAL_LE: o shader lê o que já está na tela
int nf_modo(const alvo_desenho *d);      // NoMacFlutter.m: pelo nome do shader
int nf_desenho_liga(void);
void nf_termina(void);
void nf_enche(const alvo_cor *t, const uint8_t *v, uint32_t n);
void nf_troca(const alvo_cor *a, const alvo_cor *b);
void nf_suave(int sim);      // a passada pede bordas suaves
