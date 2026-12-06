import { useEffect, useRef } from 'react';
import './mf-pages.css';
import { mount as mountRental } from './rental';
import { mount as mountSchedule } from './schedule';

/** 도서 대여 하위 탭 ↔ 프로토타입 내부 탭 이름 */
export type RentalTab = 'rentals' | 'rstats' | 'rbooks';
const TO_INNER: Record<RentalTab, string> = { rentals: 'rentals', rstats: 'stats', rbooks: 'books' };
const FROM_INNER: Record<string, RentalTab> = { rentals: 'rentals', stats: 'rstats', books: 'rbooks' };

const DEMO = (what: string) => `<div class="mf-demo">${what} · 예시 데이터 <span class="demo-note">(<button type="button" id="resetBtn">예시 데이터로 초기화</button>)</span></div>`;
const RENTAL_HTML = `<div class="band"><div class="wrap" id="filters"></div></div>
<main class="main wrap" style="padding-left:0;padding-right:0"><section class="left wrap" id="left"></section><aside class="right wrap" id="right"></aside></main>
${DEMO('도서 대여')}<div class="toast" id="toast" role="status"></div>`;
const SCHEDULE_HTML = `<div class="band"><div class="wrap" id="filters"></div></div>
<main class="main sch-main wrap" style="padding-left:0;padding-right:0"><section class="left wrap" id="left"></section><aside class="right wrap" id="right"></aside></main>
${DEMO('학습일정')}<div class="modal" id="modal" hidden></div><div class="toast" id="toast" role="status"></div>`;

/** 도서 대여 (대여 관리 / 학생별 대여현황 / 대여 도서 관리) */
export function RentalPage({ tab, onTab }: { tab: RentalTab; onTab: (t: RentalTab) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const api = useRef<{ setTab: (t: string) => void; destroy: () => void } | null>(null);
  const cb = useRef(onTab); cb.current = onTab;
  const first = useRef(tab);
  useEffect(() => {
    const el = ref.current!; el.innerHTML = RENTAL_HTML;
    api.current = mountRental(el, { tab: TO_INNER[first.current], onTab: (t: string) => { const m = FROM_INNER[t]; if (m) cb.current(m); } });
    return () => { api.current?.destroy(); api.current = null; el.innerHTML = ''; };
  }, []);
  useEffect(() => { api.current?.setTab(TO_INNER[tab]); }, [tab]);
  return <div ref={ref} className="mf-page" />;
}

/** 학습관리 > 학습일정 */
export function SchedulePage() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current!; el.innerHTML = SCHEDULE_HTML;
    // 인쇄 영역은 화면 밖(body 바로 아래)에 둔다 — 인쇄할 때 이것만 보이게 하기 위해
    const pa = document.createElement('div'); pa.id = 'printArea'; pa.setAttribute('aria-hidden', 'true'); document.body.appendChild(pa);
    const api = mountSchedule(el, {});
    return () => { api.destroy(); pa.remove(); el.innerHTML = ''; };
  }, []);
  return <div ref={ref} className="mf-page" />;
}
