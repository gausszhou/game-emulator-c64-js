/** 6502 寻址模式。 */
export type Mode =
  | "IMP"
  | "ACC"
  | "IMM"
  | "ZP"
  | "ZPX"
  | "ZPY"
  | "ABS"
  | "ABX"
  | "ABY"
  | "IND"
  | "IZX"
  | "IZY"
  | "REL";

/** 官方指令助记符。 */
export type Mnemonic =
  | "ADC" | "AND" | "ASL" | "BCC" | "BCS" | "BEQ" | "BIT" | "BMI"
  | "BNE" | "BPL" | "BRK" | "BVC" | "BVS" | "CLC" | "CLD" | "CLI"
  | "CLV" | "CMP" | "CPX" | "CPY" | "DEC" | "DEX" | "DEY" | "EOR"
  | "INC" | "INX" | "INY" | "JMP" | "JSR" | "LDA" | "LDX" | "LDY"
  | "LSR" | "NOP" | "ORA" | "PHA" | "PHP" | "PLA" | "PLP" | "ROL"
  | "ROR" | "RTI" | "RTS" | "SBC" | "SEC" | "SED" | "SEI" | "STA"
  | "STX" | "STY" | "TAX" | "TAY" | "TSX" | "TXA" | "TXS" | "TYA";

export interface Instruction {
  op: Mnemonic;
  mode: Mode;
  /** 基础周期数（不含跨页/分支惩罚）。 */
  cycles: number;
}

/** 查表：未定义的非法操作码按 2 周期 NOP 处理（M1 不接受非法指令）。 */
const TABLE: Instruction[] = new Array(256).fill({ op: "NOP", mode: "IMP", cycles: 2 });

function def(code: number, op: Mnemonic, mode: Mode, cycles: number): void {
  TABLE[code] = { op, mode, cycles };
}

// ADC
def(0x69, "ADC", "IMM", 2);
def(0x65, "ADC", "ZP", 3);
def(0x75, "ADC", "ZPX", 4);
def(0x6d, "ADC", "ABS", 4);
def(0x7d, "ADC", "ABX", 4);
def(0x79, "ADC", "ABY", 4);
def(0x61, "ADC", "IZX", 6);
def(0x71, "ADC", "IZY", 5);

// AND
def(0x29, "AND", "IMM", 2);
def(0x25, "AND", "ZP", 3);
def(0x35, "AND", "ZPX", 4);
def(0x2d, "AND", "ABS", 4);
def(0x3d, "AND", "ABX", 4);
def(0x39, "AND", "ABY", 4);
def(0x21, "AND", "IZX", 6);
def(0x31, "AND", "IZY", 5);

// ASL
def(0x0a, "ASL", "ACC", 2);
def(0x06, "ASL", "ZP", 5);
def(0x16, "ASL", "ZPX", 6);
def(0x0e, "ASL", "ABS", 6);
def(0x1e, "ASL", "ABX", 7);

// 分支
def(0x90, "BCC", "REL", 2);
def(0xb0, "BCS", "REL", 2);
def(0xf0, "BEQ", "REL", 2);
def(0x30, "BMI", "REL", 2);
def(0xd0, "BNE", "REL", 2);
def(0x10, "BPL", "REL", 2);
def(0x50, "BVC", "REL", 2);
def(0x70, "BVS", "REL", 2);

// BIT
def(0x24, "BIT", "ZP", 3);
def(0x2c, "BIT", "ABS", 4);

def(0x00, "BRK", "IMP", 7);

// 标志位
def(0x18, "CLC", "IMP", 2);
def(0xd8, "CLD", "IMP", 2);
def(0x58, "CLI", "IMP", 2);
def(0xb8, "CLV", "IMP", 2);
def(0x38, "SEC", "IMP", 2);
def(0xf8, "SED", "IMP", 2);
def(0x78, "SEI", "IMP", 2);

// CMP
def(0xc9, "CMP", "IMM", 2);
def(0xc5, "CMP", "ZP", 3);
def(0xd5, "CMP", "ZPX", 4);
def(0xcd, "CMP", "ABS", 4);
def(0xdd, "CMP", "ABX", 4);
def(0xd9, "CMP", "ABY", 4);
def(0xc1, "CMP", "IZX", 6);
def(0xd1, "CMP", "IZY", 5);

// CPX / CPY
def(0xe0, "CPX", "IMM", 2);
def(0xe4, "CPX", "ZP", 3);
def(0xec, "CPX", "ABS", 4);
def(0xc0, "CPY", "IMM", 2);
def(0xc4, "CPY", "ZP", 3);
def(0xcc, "CPY", "ABS", 4);

// DEC
def(0xc6, "DEC", "ZP", 5);
def(0xd6, "DEC", "ZPX", 6);
def(0xce, "DEC", "ABS", 6);
def(0xde, "DEC", "ABX", 7);
def(0xca, "DEX", "IMP", 2);
def(0x88, "DEY", "IMP", 2);

// EOR
def(0x49, "EOR", "IMM", 2);
def(0x45, "EOR", "ZP", 3);
def(0x55, "EOR", "ZPX", 4);
def(0x4d, "EOR", "ABS", 4);
def(0x5d, "EOR", "ABX", 4);
def(0x59, "EOR", "ABY", 4);
def(0x41, "EOR", "IZX", 6);
def(0x51, "EOR", "IZY", 5);

// INC
def(0xe6, "INC", "ZP", 5);
def(0xf6, "INC", "ZPX", 6);
def(0xee, "INC", "ABS", 6);
def(0xfe, "INC", "ABX", 7);
def(0xe8, "INX", "IMP", 2);
def(0xc8, "INY", "IMP", 2);

// 跳转
def(0x4c, "JMP", "ABS", 3);
def(0x6c, "JMP", "IND", 5);
def(0x20, "JSR", "ABS", 6);

// LDA
def(0xa9, "LDA", "IMM", 2);
def(0xa5, "LDA", "ZP", 3);
def(0xb5, "LDA", "ZPX", 4);
def(0xad, "LDA", "ABS", 4);
def(0xbd, "LDA", "ABX", 4);
def(0xb9, "LDA", "ABY", 4);
def(0xa1, "LDA", "IZX", 6);
def(0xb1, "LDA", "IZY", 5);

// LDX
def(0xa2, "LDX", "IMM", 2);
def(0xa6, "LDX", "ZP", 3);
def(0xb6, "LDX", "ZPY", 4);
def(0xae, "LDX", "ABS", 4);
def(0xbe, "LDX", "ABY", 4);

// LDY
def(0xa0, "LDY", "IMM", 2);
def(0xa4, "LDY", "ZP", 3);
def(0xb4, "LDY", "ZPX", 4);
def(0xac, "LDY", "ABS", 4);
def(0xbc, "LDY", "ABX", 4);

// LSR
def(0x4a, "LSR", "ACC", 2);
def(0x46, "LSR", "ZP", 5);
def(0x56, "LSR", "ZPX", 6);
def(0x4e, "LSR", "ABS", 6);
def(0x5e, "LSR", "ABX", 7);

def(0xea, "NOP", "IMP", 2);

// ORA
def(0x09, "ORA", "IMM", 2);
def(0x05, "ORA", "ZP", 3);
def(0x15, "ORA", "ZPX", 4);
def(0x0d, "ORA", "ABS", 4);
def(0x1d, "ORA", "ABX", 4);
def(0x19, "ORA", "ABY", 4);
def(0x01, "ORA", "IZX", 6);
def(0x11, "ORA", "IZY", 5);

// 栈
def(0x48, "PHA", "IMP", 3);
def(0x08, "PHP", "IMP", 3);
def(0x68, "PLA", "IMP", 4);
def(0x28, "PLP", "IMP", 4);

// ROL
def(0x2a, "ROL", "ACC", 2);
def(0x26, "ROL", "ZP", 5);
def(0x36, "ROL", "ZPX", 6);
def(0x2e, "ROL", "ABS", 6);
def(0x3e, "ROL", "ABX", 7);

// ROR
def(0x6a, "ROR", "ACC", 2);
def(0x66, "ROR", "ZP", 5);
def(0x76, "ROR", "ZPX", 6);
def(0x6e, "ROR", "ABS", 6);
def(0x7e, "ROR", "ABX", 7);

def(0x40, "RTI", "IMP", 6);
def(0x60, "RTS", "IMP", 6);

// SBC
def(0xe9, "SBC", "IMM", 2);
def(0xe5, "SBC", "ZP", 3);
def(0xf5, "SBC", "ZPX", 4);
def(0xed, "SBC", "ABS", 4);
def(0xfd, "SBC", "ABX", 4);
def(0xf9, "SBC", "ABY", 4);
def(0xe1, "SBC", "IZX", 6);
def(0xf1, "SBC", "IZY", 5);

// STA
def(0x85, "STA", "ZP", 3);
def(0x95, "STA", "ZPX", 4);
def(0x8d, "STA", "ABS", 4);
def(0x9d, "STA", "ABX", 5);
def(0x99, "STA", "ABY", 5);
def(0x81, "STA", "IZX", 6);
def(0x91, "STA", "IZY", 6);

// STX / STY
def(0x86, "STX", "ZP", 3);
def(0x96, "STX", "ZPY", 4);
def(0x8e, "STX", "ABS", 4);
def(0x84, "STY", "ZP", 3);
def(0x94, "STY", "ZPX", 4);
def(0x8c, "STY", "ABS", 4);

// 传输
def(0xaa, "TAX", "IMP", 2);
def(0xa8, "TAY", "IMP", 2);
def(0xba, "TSX", "IMP", 2);
def(0x8a, "TXA", "IMP", 2);
def(0x9a, "TXS", "IMP", 2);
def(0x98, "TYA", "IMP", 2);

export const INSTRUCTIONS: ReadonlyArray<Instruction> = TABLE;
