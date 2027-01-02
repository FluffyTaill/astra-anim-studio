// Runtime-only choice. No key contents, chat transcripts, or new host permission.
export interface SleepConfig { on: boolean; from: number; to: number; after: number; ignoreGlobalInput?: boolean }
export interface SleepSession { on: boolean; scheduled: boolean; manualUntil: number; started: number; character: string; state: string }
export interface SleepSignal { now: number; hour: number; idleSec: number; directAt: number; nativeDirect?: boolean; work?: boolean; }
export function inSleepHours(s: SleepConfig, h: number): boolean {
  return s.from > s.to ? h >= s.from || h < s.to : h >= s.from && h < s.to;
}
export function sleepWakeReason(s: SleepConfig, d: SleepSession, a: SleepSignal): string {
  if (!d.on) return "";
  if (!s.on) return "off";
  if (a.work) return "work";
  if (s.ignoreGlobalInput === true) {
    if (d.scheduled && !inSleepHours(s, a.hour)) return "schedule";
    if (a.nativeDirect || (a.directAt > d.started && a.directAt >= d.manualUntil)) return "direct";
    return "";
  }
  // Keep old global input behaviour and manual-test grace when the toggle is off.
  return a.now >= d.manualUntil && a.idleSec < 3 ? "input" : "";
}
export function directEngineWake(log: string): boolean {
  // Only public state transitions, not chat contents or tool arguments.
  return /^.*\[(?:anim|interaction)\]\s+(?:petting_start|dragged|action_start|clicked|click|speaking_start|speech_start|talk_start)\s*:\s*\S+\s*->\s*\S+/m.test(log);
}
