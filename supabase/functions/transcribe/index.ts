// Book Summary 용 긴 음원 → 글자 변환(OpenAI). 본사(hq_admin / hq_editor)만 쓸 수 있다.
// OpenAI 키는 Supabase 비밀 값 OPENAI_API_KEY(이미지 생성에 쓰는 것과 같은 값)에서만 읽는다. 모델은 OPENAI_TRANSCRIBE_MODEL(기본 gpt-transcribe). 그 모델이 실패하면 whisper-1 로 한 번 더 시도하고, 어떤 모델로 변환했는지 알려 준다.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const MODEL = Deno.env.get('OPENAI_TRANSCRIBE_MODEL') ?? 'gpt-transcribe';
const FALLBACK = 'whisper-1';
const MAX_BYTES = 24_000_000; // OpenAI 파일 상한 25MB 보다 작게
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-hint', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
    const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: 'Bearer ' + token } } });
    const { data: u } = await asUser.auth.getUser(token);
    if (!u?.user) return json({ error: '로그인이 필요해요' }, 401);
    const { data: prof } = await asUser.from('profiles').select('role').eq('id', u.user.id).maybeSingle();
    if (!prof || !['hq_admin', 'hq_editor'].includes(prof.role)) return json({ error: '본사 계정만 쓸 수 있어요' }, 403);
    const key = Deno.env.get('OPENAI_API_KEY');
    if (!key) return json({ error: 'OPENAI_API_KEY 가 설정되어 있지 않아요' }, 500);

    const audio = new Uint8Array(await req.arrayBuffer());
    if (audio.length < 2000) return json({ error: '음원이 너무 짧아요' }, 400);
    if (audio.length > MAX_BYTES) return json({ error: '음원 조각이 너무 커요' }, 400);
    let hint = ''; try { hint = decodeURIComponent(req.headers.get('x-hint') ?? '').slice(0, 400).trim(); } catch { /* 무시 */ }
    const run = (model: string) => {
      const fd = new FormData();
      fd.append('file', new Blob([audio], { type: 'audio/wav' }), 'part.wav'); fd.append('model', model); fd.append('language', 'en'); fd.append('response_format', 'text');
      if (hint) fd.append('prompt', hint); // 책 제목·저자·인물 이름을 알려 주면 고유명사를 더 정확히 받아 적는다
      return fetch('https://api.openai.com/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: 'Bearer ' + key }, body: fd });
    };
    let model = MODEL; let r = await run(model); let why = '';
    if (!r.ok && MODEL !== FALLBACK) { why = `${MODEL}: ${r.status} ${(await r.text()).slice(0, 120)}`; model = FALLBACK; r = await run(model); } // 새 모델이 안 되면 기존 모델로
    if (!r.ok) return json({ error: 'OpenAI 오류 ' + r.status + ' ' + (await r.text()).slice(0, 200) + (why ? ' (먼저 시도: ' + why + ')' : '') }, 502);
    return json({ text: (await r.text()).trim(), model, fellBack: !!why, why });
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
