import "./style.css";
import { C64, PAL, type C64Snapshot, type DriveMode, type RomSet } from "@gausszhou/core";
import { AudioOutput } from "./audio";
import { Input } from "./input";
import { loadDefaultRoms, parseDroppedFiles } from "./roms";
import { Screen } from "./screen";
import { deserializeSnapshot, loadStoredSnapshot, serializeSnapshot, storeSnapshot } from "./save-state";
import { VirtualKeyboard } from "./virtual-keyboard";

const FRAME_MS = 1000 / PAL.frameHz;

function requireElement<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`页面结构缺失：${selector}`);
  return element;
}

const canvas = requireElement<HTMLCanvasElement>("#screen");
const statusEl = requireElement<HTMLElement>("#status");
const overlay = requireElement<HTMLElement>("#drop-overlay");
const romInput = requireElement<HTMLInputElement>("#rom-input");
const vkToggle = requireElement<HTMLButtonElement>("#vk-toggle");
const vkPanel = requireElement<HTMLElement>("#virtual-keyboard");
const soundToggle = requireElement<HTMLButtonElement>("#sound-toggle");
const driveToggle = requireElement<HTMLButtonElement>("#drive-toggle");
const pauseToggle = requireElement<HTMLButtonElement>("#pause-toggle");
const resetButton = requireElement<HTMLButtonElement>("#reset-button");
const saveStateButton = requireElement<HTMLButtonElement>("#save-state");
const restoreStateButton = requireElement<HTMLButtonElement>("#restore-state");
const exportStateButton = requireElement<HTMLButtonElement>("#export-state");
const importStateButton = requireElement<HTMLButtonElement>("#import-state");
const stateInput = requireElement<HTMLInputElement>("#state-input");
const speedToggle = requireElement<HTMLButtonElement>("#speed-toggle");
const scaleToggle = requireElement<HTMLButtonElement>("#scale-toggle");
const scanlineToggle = requireElement<HTMLButtonElement>("#scanline-toggle");
const fullscreenToggle = requireElement<HTMLButtonElement>("#fullscreen-toggle");
const scanlinesEl = requireElement<HTMLElement>(".scanlines");
const perfEl = requireElement<HTMLElement>("#perf");

const screen = new Screen(canvas);

let c64: C64 | null = null;
let paused = false;
let lastTime = 0;
let accumulator = 0;
let speed = 1;
let perfFrames = 0;
let perfSince = 0;
let savedState: C64Snapshot | null = null;
let preferredDriveMode: DriveMode = "trap";

type ImageKind = "prg" | "d64" | "crt";

interface PendingImage {
  name: string;
  kind: ImageKind;
  bytes: Uint8Array;
}

let pendingImage: PendingImage | null = null;
let awaitingReady = false;

const READY_CODES = [18, 5, 1, 4, 25, 46]; // R E A D Y .

function isBasicReady(machine: C64): boolean {
  const ram = machine.bus.ram;
  for (let offset = 0; offset <= 1000 - READY_CODES.length; offset++) {
    let match = true;
    for (let index = 0; index < READY_CODES.length; index++) {
      if (ram[0x0400 + offset + index] !== READY_CODES[index]) {
        match = false;
        break;
      }
    }
    if (match) return true;
  }
  return false;
}

const audio = new AudioOutput();
let audioStarted = false;
let audioRate = 44100;

function setStatus(text: string): void {
  statusEl.textContent = text;
}

function setPaused(value: boolean): void {
  paused = value;
  accumulator = 0;
  c64?.sid.drainSamples();
  pauseToggle.textContent = paused ? "Resume" : "Pause";
  setStatus(paused ? "已暂停（Esc 继续）" : "运行中");
}

function togglePause(): void {
  setPaused(!paused);
}

function cycleSpeed(): void {
  speed = speed === 1 ? 2 : speed === 2 ? 4 : 1;
  speedToggle.textContent = `${speed}×`;
  accumulator = 0;
  setStatus(speed === 1 ? "正常速度" : `快进 ${speed}×（声音暂停）`);
}

function cycleScale(): void {
  const next = screen.currentScale >= 3 ? 1 : screen.currentScale + 1;
  screen.setScale(next);
  scaleToggle.textContent = `${next}×`;
  setStatus(`画布缩放 ${next}×（整数倍）`);
}

function toggleScanlines(): void {
  const off = scanlinesEl.classList.toggle("off");
  scanlineToggle.textContent = off ? "No Scan" : "Scanlines";
  setStatus(off ? "扫描线已关闭" : "扫描线已开启");
}

function toggleFullscreen(): void {
  if (document.fullscreenElement) {
    void document.exitFullscreen();
    return;
  }
  void document.querySelector(".monitor")?.requestFullscreen?.().catch((error: Error) => {
    setStatus(`全屏失败：${error.message}`);
  });
}

function saveState(): void {
  if (!c64) return;
  savedState = c64.snapshot();
  storeSnapshot(savedState);
  setStatus("存档已保存（内存 + 本机 localStorage）");
}

function restoreState(): void {
  if (!c64) return;
  if (!savedState) savedState = loadStoredSnapshot();
  if (!savedState) {
    setStatus("还没有可恢复的存档");
    return;
  }
  c64.restore(savedState);
  setPaused(false);
  setStatus("已恢复存档（驱动器与键盘状态不包含在存档内）");
}

function toggleDriveMode(): void {
  if (!c64) return;
  preferredDriveMode = c64.driveMode === "trap" ? "true" : "trap";
  c64.setDriveMode(preferredDriveMode);
  driveToggle.textContent = `Drive: ${preferredDriveMode === "trap" ? "Trap" : "True"}`;
  setStatus(
    preferredDriveMode === "trap"
      ? "磁盘装载：KERNAL LOAD 陷阱（快速）"
      : '磁盘装载：真实 1541 IEC（D64 自动 LOAD"*",8；多文件请手动 LOAD）',
  );
}

function exportState(): void {
  if (!c64) return;
  const snapshot = savedState ?? c64.snapshot();
  const blob = new Blob([serializeSnapshot(snapshot)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `c64-state-${Date.now()}.json`;
  link.click();
  URL.revokeObjectURL(url);
  setStatus("存档已导出为 JSON 文件");
}

async function importState(file: File): Promise<void> {
  if (!c64) return;
  try {
    const snapshot = deserializeSnapshot(await file.text());
    c64.restore(snapshot);
    savedState = snapshot;
    storeSnapshot(snapshot);
    setPaused(false);
    setStatus(`已导入存档 ${file.name}`);
  } catch (error) {
    setStatus(`导入失败：${(error as Error).message}`);
  }
}

function resetMachine(): void {
  if (!c64) return;
  c64.ejectDisk();
  c64.ejectCartridge();
  c64.reset();
  pendingImage = null;
  awaitingReady = false;
  setPaused(false);
  speed = 1;
  speedToggle.textContent = "1×";
  c64.setDriveMode(preferredDriveMode);
  setStatus("已复位到 BASIC");
}

async function enableAudio(): Promise<void> {
  if (audioStarted) return;
  try {
    audioRate = await audio.start();
    c64?.sid.setSampleRate(audioRate);
    audioStarted = true;
    soundToggle.textContent = "静音";
    setStatus(`声音已开启（${audioRate} Hz）`);
  } catch (error) {
    setStatus(`音频启动失败：${(error as Error).message}`);
  }
}

const handleMatrix: (row: number, column: number, pressed: boolean) => void = (
  row,
  column,
  pressed,
) => {
  c64?.keyboard.setKey(row, column, pressed);
};

new Input(window, handleMatrix, togglePause);
new VirtualKeyboard(vkPanel, handleMatrix);

function boot(roms: RomSet, note: string): void {
  c64 = new C64(roms);
  c64.setDriveMode(preferredDriveMode);
  if (audioStarted) c64.sid.setSampleRate(audioRate);
  paused = false;
  accumulator = 0;
  pendingImage = null;
  awaitingReady = false;
  savedState = null;
  setStatus(note);
}

function applyImage(image: PendingImage): void {
  if (!c64) return;
  try {
    if (image.kind === "d64" && c64.driveMode === "true") {
      c64.ejectDisk();
      const disk = c64.mountDisk(image.bytes);
      c64.queueText('LOAD"*",8,1\r');
      setStatus(`真驱动器：已挂载 ${image.name}（${disk.name}），已发送 LOAD"*",8,1`);
      return;
    }
    if (image.kind === "crt") {
      c64.ejectDisk();
      const cartridge = c64.mountCartridge(image.bytes);
      const entry = cartridge.autostart ? "已从 $8000 启动" : "已映射到卡带地址";
      setStatus(`已装载卡带 ${image.name}（${entry}）`);
      return;
    }
    c64.ejectCartridge();
    c64.ejectDisk();
    let program;
    if (image.kind === "prg") {
      program = c64.loadPrg(image.bytes);
    } else {
      const disk = c64.mountDisk(image.bytes);
      program = c64.loadFirstFile();
      if (!program) {
        throw new Error(`磁盘 ${disk.name || "(未命名)"} 中没有 PRG 文件`);
      }
    }
    c64.startProgram(program);
    const address = `$${program.loadAddress.toString(16).toUpperCase().padStart(4, "0")}`;
    setStatus(`已装载 ${image.name}（${address}${program.basic ? "，RUN" : "，跳转入口"}）`);
  } catch (error) {
    setStatus(`装载失败：${(error as Error).message}`);
  }
}

async function queueImage(file: File): Promise<void> {
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (extension !== "prg" && extension !== "d64" && extension !== "crt") {
    setStatus(`暂不支持 ${file.name}（支持 .prg / .d64 / .crt）`);
    return;
  }
  if (!c64) {
    setStatus("固件尚未就绪，请稍后再试");
    return;
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const image: PendingImage = { name: file.name, kind: extension, bytes };

  if (extension === "crt") {
    applyImage(image);
    return;
  }

  if (isBasicReady(c64) && !paused) {
    applyImage(image);
    return;
  }

  c64.ejectDisk();
  c64.reset();
  paused = false;
  accumulator = 0;
  pendingImage = image;
  awaitingReady = true;
  setStatus(`正在重启并装载 ${file.name}…`);
}

function loop(now: number): void {
  if (lastTime === 0) lastTime = now;
  const delta = Math.min(now - lastTime, 250);
  lastTime = now;
  accumulator += delta;

  if (c64 && !paused) {
    let budget = 4 * speed;
    while (accumulator >= FRAME_MS && budget > 0) {
      screen.render(c64.runFrame());
      perfFrames++;
      const samples = c64.sid.drainSamples();
      if (audioStarted && speed === 1) audio.push(samples);
      accumulator -= FRAME_MS;
      budget -= 1;
    }

    if (awaitingReady && isBasicReady(c64)) {
      awaitingReady = false;
      const image = pendingImage;
      pendingImage = null;
      if (image) applyImage(image);
    }
    if (accumulator > FRAME_MS * 4 * speed) accumulator = 0;
  }

  if (perfSince === 0) perfSince = now;
  if (now - perfSince >= 500) {
    const fps = (perfFrames * 1000) / (now - perfSince);
    perfEl.textContent = `${fps.toFixed(1)} FPS · ${speed}×${paused ? " · 暂停" : ""}`;
    perfFrames = 0;
    perfSince = now;
  }

  requestAnimationFrame(loop);
}

async function handleFiles(files: File[]): Promise<void> {
  if (files.length === 0) return;
  try {
    const { roms, images } = await parseDroppedFiles(files);
    if (roms) boot(roms, "已加载自备 ROM");

    if (images.length > 0) {
      await queueImage(images[0]!);
      return;
    }
    if (roms) return;
    setStatus("需要 KERNAL / BASIC / CHARGEN 三个 ROM 文件，或 .prg / .d64 映像");
  } catch (error) {
    setStatus(`装载失败：${(error as Error).message}`);
  }
}

window.addEventListener("dragover", (event) => {
  event.preventDefault();
  overlay.classList.add("active");
});

window.addEventListener("dragleave", (event) => {
  if (event.relatedTarget === null) overlay.classList.remove("active");
});

window.addEventListener("drop", (event) => {
  event.preventDefault();
  overlay.classList.remove("active");
  void handleFiles(Array.from(event.dataTransfer?.files ?? []));
});

romInput.addEventListener("change", () => {
  void handleFiles(Array.from(romInput.files ?? []));
  romInput.value = "";
});

pauseToggle.addEventListener("click", togglePause);
driveToggle.addEventListener("click", toggleDriveMode);
resetButton.addEventListener("click", resetMachine);
saveStateButton.addEventListener("click", saveState);
restoreStateButton.addEventListener("click", restoreState);
exportStateButton.addEventListener("click", exportState);
importStateButton.addEventListener("click", () => stateInput.click());
stateInput.addEventListener("change", () => {
  const file = stateInput.files?.[0];
  stateInput.value = "";
  if (file) void importState(file);
});
speedToggle.addEventListener("click", cycleSpeed);
scaleToggle.addEventListener("click", cycleScale);
scanlineToggle.addEventListener("click", toggleScanlines);
fullscreenToggle.addEventListener("click", toggleFullscreen);

window.addEventListener("keydown", (event) => {
  if (event.key === "F2") {
    event.preventDefault();
    cycleSpeed();
  } else if (event.key === "F3") {
    event.preventDefault();
    cycleScale();
  } else if (event.key === "F4") {
    event.preventDefault();
    toggleScanlines();
  } else if (event.key === "F11") {
    event.preventDefault();
    toggleFullscreen();
  }
});

soundToggle.addEventListener("click", () => {
  if (!audioStarted) {
    void enableAudio();
    return;
  }
  audio.setMuted(!audio.isMuted);
  soundToggle.textContent = audio.isMuted ? "取消静音" : "静音";
  setStatus(audio.isMuted ? "声音已静音" : "声音已开启");
});

window.addEventListener("pointerdown", () => void enableAudio(), { once: true });
window.addEventListener("keydown", () => void enableAudio(), { once: true });

vkToggle.addEventListener("click", () => {
  vkPanel.hidden = !vkPanel.hidden;
  if (!vkPanel.hidden) setStatus("虚拟键盘已展开");
});

if (window.matchMedia("(pointer: coarse)").matches) {
  vkPanel.hidden = false;
}

requestAnimationFrame(loop);

void loadDefaultRoms()
  .then((roms) => boot(roms, "默认固件：MEGA65 Open ROMs"))
  .catch((error: unknown) => {
    setStatus(`默认 ROM 加载失败：${(error as Error).message}`);
  });
