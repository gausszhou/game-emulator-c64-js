import type { C64Snapshot } from "@gausszhou/core";

const STORAGE_KEY = "c64-snapshot-v1";

/** 把快照中的 TypedArray 编码成普通 JSON 数组。 */
function replacer(_key: string, value: unknown): unknown {
  if (ArrayBuffer.isView(value) && !(value instanceof DataView)) {
    return { __u8: Array.from(value as Uint8Array) };
  }
  return value;
}

function reviver(_key: string, value: unknown): unknown {
  if (value && typeof value === "object" && "__u8" in value) {
    return Uint8Array.from((value as { __u8: number[] }).__u8);
  }
  return value;
}

export function serializeSnapshot(snapshot: C64Snapshot): string {
  return JSON.stringify(snapshot, replacer);
}

export function deserializeSnapshot(text: string): C64Snapshot {
  const parsed = JSON.parse(text, reviver) as C64Snapshot;
  if (parsed.version !== 1) throw new Error(`不支持的存档版本：${String(parsed.version)}`);
  if (!(parsed.ram instanceof Uint8Array) || parsed.ram.length !== 0x10000) {
    throw new Error("存档 RAM 数据损坏");
  }
  return parsed;
}

export function storeSnapshot(snapshot: C64Snapshot): void {
  try {
    localStorage.setItem(STORAGE_KEY, serializeSnapshot(snapshot));
  } catch {
    // 隐私模式或配额不足时静默降级为仅内存存档。
  }
}

export function loadStoredSnapshot(): C64Snapshot | null {
  try {
    const text = localStorage.getItem(STORAGE_KEY);
    return text ? deserializeSnapshot(text) : null;
  } catch {
    return null;
  }
}

export function hasStoredSnapshot(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}
