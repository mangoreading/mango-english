import { supabase } from '../../shared/supabase';

/** 긴 음원을 말하기 평가 서버 함수(transcribe, OpenAI)가 받을 수 있는 짧은 조각(WAV 16kHz 모노, 약 4분 이하)으로 잘라 차례로 글자로 바꾼다.
 *  조각 경계는 목표 길이 앞쪽 3초 안에서 소리가 가장 작은 곳(말 사이 쉬는 곳)에 둔다. */
const RATE = 16000, MAX_S = 240, SEEK_S = 8; // 4분(약 7.7MB) 조각. OpenAI 한 번에 25MB 까지

async function decode(file: File): Promise<Float32Array> {
  const buf = await file.arrayBuffer();
  const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
  const ab = await ctx.decodeAudioData(buf); void ctx.close();
  const off = new OfflineAudioContext(1, Math.ceil(ab.duration * RATE), RATE);
  const src = off.createBufferSource(); src.buffer = ab; src.connect(off.destination); src.start();
  return (await off.startRendering()).getChannelData(0);
}
function cuts(pcm: Float32Array): number[] {
  const out: number[] = []; let s = 0; const win = Math.floor(RATE * 0.05);
  while (pcm.length - s > MAX_S * RATE) {
    const hi = s + MAX_S * RATE, lo = hi - SEEK_S * RATE; let best = hi, bestE = Infinity;
    for (let p = lo; p < hi - win; p += win) { let e = 0; for (let i = p; i < p + win; i++) e += pcm[i] * pcm[i]; if (e < bestE) { bestE = e; best = p + (win >> 1); } }
    out.push(best); s = best;
  }
  return out;
}
function wav(pcm: Float32Array): Blob {
  const n = pcm.length, b = new DataView(new ArrayBuffer(44 + n * 2)); const w = (o: number, t: string) => { for (let i = 0; i < t.length; i++) b.setUint8(o + i, t.charCodeAt(i)); };
  w(0, 'RIFF'); b.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, RATE, true); b.setUint32(28, RATE * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); w(36, 'data'); b.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) b.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 0x7fff, true);
  return new Blob([b], { type: 'audio/wav' });
}
/** 이번 변환에 쓰인 모델(화면에 알려 주기 위해) */
export const usedModels = new Set<string>(); export const fallbackNotes: string[] = [];
async function sttOnce(piece: Blob, hint: string): Promise<string> {
  const { data, error } = await supabase.functions.invoke('transcribe', { body: piece, headers: { 'Content-Type': 'audio/wav', 'x-hint': encodeURIComponent(hint) } });
  if (error) { let msg = (error as Error).message; try { const j = await (error as unknown as { context: Response }).context.json(); msg = j.error ?? msg; } catch { /* 그대로 */ } throw new Error(msg); }
  const d = data as { text?: string; model?: string; fellBack?: boolean; why?: string } | null; if (d?.model) usedModels.add(d.model); if (d?.fellBack && d.why && fallbackNotes.length < 3) fallbackNotes.push(d.why);
  return String(d?.text ?? '').trim();
}

/** 변환 점검: 조각(약 4분)마다 길이와 단어 수를 비교해 빠진 곳이 있는지 살핀다 */
export interface AudioCheck { name: string; secs: number; words: number; wpm: number; pieces: number; flags: { from: number; to: number; words: number; wpm: number; why: string }[] }
const wc = (t: string) => (t.trim() ? t.trim().split(/\s+/).length : 0);
const median = (a: number[]) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : 0; };

export async function audioToText(file: File, onProgress: (done: number, total: number) => void, hint = ''): Promise<{ text: string; check: AudioCheck }> {
  const pcm = await decode(file); const marks = [0, ...cuts(pcm), pcm.length]; const out: string[] = []; const ps: { from: number; to: number; words: number }[] = [];
  onProgress(0, marks.length - 1);
  for (let i = 0; i < marks.length - 1; i++) {
    const piece = wav(pcm.subarray(marks[i], marks[i + 1]));
    let t = ''; try { t = await sttOnce(piece, hint); } catch { t = await sttOnce(piece, hint); } // 일시 오류면 한 번 더
    if (t) out.push(t); ps.push({ from: marks[i] / RATE, to: marks[i + 1] / RATE, words: wc(t) }); onProgress(i + 1, marks.length - 1);
  }
  // 점검: 말하는 속도(분당 단어 수)가 너무 낮거나 같은 파일의 다른 구간보다 훨씬 낮으면 의심
  const rate = (x: { from: number; to: number; words: number }) => (x.words / Math.max(1, x.to - x.from)) * 60;
  const med = median(ps.filter((x) => x.to - x.from >= 20 && x.words > 0).map(rate));
  const flags = ps.map((x, i) => ({ x, i, w: rate(x), len: x.to - x.from })).filter(({ x, w, len }) => (x.words === 0 && len >= 8) || (len >= 20 && (w < 40 || (med > 0 && w < med * 0.5))))
    .map(({ x, i, w }) => ({ from: Math.round(x.from), to: Math.round(x.to), words: x.words, wpm: Math.round(w), why: x.words === 0 ? '글자가 하나도 없음' : i === ps.length - 1 ? '마지막 구간의 글이 적음(끝부분이 빠졌을 수 있음)' : '다른 구간보다 글이 적음(일부가 빠졌을 수 있음)' }));
  const secs = Math.round(pcm.length / RATE); const words = ps.reduce((a, x) => a + x.words, 0);
  return { text: out.join(' '), check: { name: file.name, secs, words, wpm: Math.round((words / Math.max(1, secs)) * 60), pieces: ps.length, flags } };
}
