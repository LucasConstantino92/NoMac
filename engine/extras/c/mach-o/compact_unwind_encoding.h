#pragma once
#include <stdint.h>
typedef uint32_t compact_unwind_encoding_t;
struct unwind_info_section_header { uint32_t version, commonEncodingsArraySectionOffset, commonEncodingsArrayCount, personalityArraySectionOffset, personalityArrayCount, indexSectionOffset, indexCount; };
struct unwind_info_section_header_index_entry { uint32_t functionOffset, secondLevelPagesSectionOffset, lsdaIndexArraySectionOffset; };
enum {
  UNWIND_X86_64_MODE_MASK = 0x0F000000, UNWIND_X86_64_MODE_RBP_FRAME = 0x01000000, UNWIND_X86_64_MODE_STACK_IMMD = 0x02000000,
  UNWIND_X86_64_MODE_STACK_IND = 0x03000000, UNWIND_X86_64_MODE_DWARF = 0x04000000,
  UNWIND_X86_64_RBP_FRAME_REGISTERS = 0x00007FFF, UNWIND_X86_64_RBP_FRAME_OFFSET = 0x00FF0000,
  UNWIND_X86_64_FRAMELESS_STACK_SIZE = 0x00FF0000, UNWIND_X86_64_FRAMELESS_STACK_ADJUST = 0x0000E000,
  UNWIND_X86_64_FRAMELESS_STACK_REG_COUNT = 0x00001C00, UNWIND_X86_64_FRAMELESS_STACK_REG_PERMUTATION = 0x000003FF,
  UNWIND_X86_64_DWARF_SECTION_OFFSET = 0x00FFFFFF,
  UNWIND_X86_64_REG_NONE = 0, UNWIND_X86_64_REG_RBX, UNWIND_X86_64_REG_R12, UNWIND_X86_64_REG_R13, UNWIND_X86_64_REG_R14, UNWIND_X86_64_REG_R15, UNWIND_X86_64_REG_RBP,
};
