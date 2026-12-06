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

export async function audioToText(file: File, onProgress: (done: number, total: number) => void, hint = ''): Promise<string> {
  const pcm = await decode(file); const marks = [0, ...cuts(pcm), pcm.length]; const out: string[] = [];
  onProgress(0, marks.length - 1);
  for (let i = 0; i < marks.length - 1; i++) {
    const piece = wav(pcm.subarray(marks[i], marks[i + 1]));
    let t = ''; try { t = await sttOnce(piece, hint); } catch { t = await sttOnce(piece, hint); } // 일시 오류면 한 번 더
    if (t) out.push(t); onProgress(i + 1, marks.length - 1);
  }
  return out.join(' ');
}
