import "./style.css";
import { C64, PAL, type RomSet } from "@gausszhou/core";
import { AudioOutput } from "./audio";
import { Input } from "./input";
import { loadDefaultRoms, parseDroppedFiles } from "./roms";
import { Screen } from "./screen";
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

const screen = new Screen(canvas);

let c64: C64 | null = null;
let paused = false;
let lastTime = 0;
let accumulator = 0;

const audio = new AudioOutput();
let audioStarted = false;
let audioRate = 44100;

function setStatus(text: string): void {
  statusEl.textContent = text;
}

function togglePause(): void {
  paused = !paused;
  accumulator = 0;
  c64?.sid.drainSamples();
  setStatus(paused ? "已暂停（Esc 继续）" : "运行中");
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
  if (audioStarted) c64.sid.setSampleRate(audioRate);
  paused = false;
  accumulator = 0;
  setStatus(note);
}

function loop(now: number): void {
  if (lastTime === 0) lastTime = now;
  const delta = Math.min(now - lastTime, 250);
  lastTime = now;
  accumulator += delta;

  if (c64 && !paused) {
    let budget = 4;
    while (accumulator >= FRAME_MS && budget > 0) {
      screen.render(c64.runFrame());
      const samples = c64.sid.drainSamples();
      if (audioStarted) audio.push(samples);
      accumulator -= FRAME_MS;
      budget -= 1;
    }
    if (accumulator > FRAME_MS * 4) accumulator = 0;
  }

  requestAnimationFrame(loop);
}

async function handleFiles(files: File[]): Promise<void> {
  if (files.length === 0) return;
  try {
    const { roms, images } = await parseDroppedFiles(files);
    if (roms) {
      boot(roms, "已加载自备 ROM");
      return;
    }
    if (images.length > 0) {
      setStatus(
        `收到 ${images.length} 个映像：${images.map((file) => file.name).join("、")}（M5 支持装载）`,
      );
      return;
    }
    setStatus("需要 KERNAL / BASIC / CHARGEN 三个 ROM 文件");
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
