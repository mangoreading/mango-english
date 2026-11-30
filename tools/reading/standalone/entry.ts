// 단독 실행판(Pre_Level_Prototype.html) 진입점. 학습앱의 원서 엔진(@mango/mr)을 그대로 쓰고,
// 서버(Supabase) 대신 브라우저 저장소(localStorage·IndexedDB)와 브라우저 음성으로 연결한다. Azure 음성/발음평가는 쓰지 않는다.
import { MR_MARKUP, mrThemeClass, startMr, type MrCtx } from '../../../packages/mr/src/index';

declare global { interface Window { MR_DATA: { books: any[]; images: Record<string, string>; words: string[] } } }
const D = window.MR_DATA;
const PKEY = 'mr_pre_progress_v2';
const asset = (dest: string) => (dest ? 'assets/' + (D.images[dest] ?? dest) : '');

const load = (): MrCtx['progress'] => { try { return JSON.parse(localStorage.getItem(PKEY) || '{}'); } catch { return {}; } };
const progress = load();

// ---- 영상(STEP 7) 보관: IndexedDB ----
const idb = (): Promise<IDBDatabase> => new Promise((res, rej) => {
  const r = indexedDB.open('mango_pre', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('takes', { keyPath: 'id' });
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
const tx = async <T,>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
  const db = await idb();
  return new Promise((res, rej) => { const q = f(db.transaction('takes', mode).objectStore('takes')); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
};

const wordSet = new Set(D.words);
const ctx: MrCtx = {
  userId: 'student', progress,
  books: D.books.map((b) => ({ code: b.code, title: b.title, emoji: b.emoji, week: b.week, ar: b.ar, coverUrl: asset(b.cover) })),
  async loadBook(code) {
    const b = D.books.find((x) => x.code === code); if (!b) throw new Error('책을 찾지 못했어요: ' + code);
    return { id: b.code, title: b.title, cover: asset(b.cover), ar: b.ar, ...b.content, pages: b.content.pages.map((p: any) => ({ ...p, img: asset(p.img) })) };
  },
  saveProgress(code, p) { progress[code] = p; try { localStorage.setItem(PKEY, JSON.stringify(progress)); } catch { /* 저장 불가 */ } },
  async listTakes() {
    const rows = (await tx('readonly', (s) => s.getAll())) as any[];
    return rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((r) => ({ id: r.id, bookId: r.bookId, createdAt: r.createdAt, filename: r.filename, url: URL.createObjectURL(r.blob) }));
  },
  async saveTake(code, blob) {
    const ts = new Date(); const p = (n: number) => String(n).padStart(2, '0');
    const filename = `student_${code}_${ts.getFullYear()}-${p(ts.getMonth() + 1)}-${p(ts.getDate())}_${p(ts.getHours())}-${p(ts.getMinutes())}.${blob.type.includes('mp4') ? 'mp4' : 'webm'}`;
    await tx('readwrite', (s) => s.put({ id: code + '-' + Date.now(), bookId: code, createdAt: ts.toISOString(), filename, blob }));
  },
  wordImg: (w) => (wordSet.has(String(w).toLowerCase()) ? 'assets/words/' + String(w).toLowerCase() + '.png' : undefined),
  exit: () => { location.reload(); },
};

const root = document.getElementById('root')!;
root.className = 'mr-root ' + mrThemeClass();
root.innerHTML = MR_MARKUP;
startMr(ctx);
