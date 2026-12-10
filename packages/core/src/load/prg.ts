/** PRG 映像：前两字节是小端装载地址，其余是数据。 */
export interface PrgImage {
  loadAddress: number;
  /** 装载结束地址（不含），按 16 位回绕。 */
  endAddress: number;
  data: Uint8Array;
  /** 入口地址；BASIC 程序为 $0801，机器码程序为装载地址。 */
  entry: number;
  /** 装载地址是 $0801 时按 BASIC 程序处理。 */
  basic: boolean;
}

export function parsePrg(bytes: Uint8Array): PrgImage {
  if (bytes.length < 3) {
    throw new Error(`PRG 文件过短：${bytes.length} 字节`);
  }
  const loadAddress = bytes[0]! | (bytes[1]! << 8);
  const data = bytes.subarray(2);
  return {
    loadAddress,
    endAddress: (loadAddress + data.length) & 0xffff,
    data,
    entry: loadAddress,
    basic: loadAddress === 0x0801,
  };
}
