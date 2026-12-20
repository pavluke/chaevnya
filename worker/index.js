/* «Чаёвня» — маленький прокси для чтения чата YouTube Live.
 *
 * Зачем он нужен: браузер не пускает страницу с GitHub Pages / Cloudflare Pages
 * к служебным адресам YouTube (youtube.com/youtubei) из-за CORS. Этот код
 * работает как _worker.js на Cloudflare Pages (https://chaevnya.pages.dev/api/...)
 * и как обычный Worker; он проксирует ровно несколько нужных адресов — только
 * чтение чата, без авторизации зрителей — и отдаёт ответы с CORS-заголовком.
 * Чат Kick читается браузером напрямую (kick.com/api/v2/channels/…), без прокси.
 *
 * Эндпоинты:
 *   GET  /health
 *   GET  /yt/resolve?input=...                  — найти трансляцию YouTube и токен чата
 *   POST /yt/chat  {key, clientVersion, continuation} — очередная порция сообщений чата
 */

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function json(obj, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, CORS),
  });
}
function fail(message, status) { return json({ error: message }, status || 400); }

/* ---------- YouTube ---------- */
function extractJsonAfter(html, marker) {
  const i = html.indexOf(marker);
  if (i < 0) return null;
  let s = i + marker.length;
  while (s < html.length && /\s/.test(html[s])) s++;
  if (html[s] !== '{') return null;
  let depth = 0, inStr = false, esc = false;
  for (let j = s; j < html.length; j++) {
    const c = html[j];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
    } else if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) {
        try { return JSON.parse(html.slice(s, j + 1)); } catch (e) { return null; }
      }
    }
  }
  return null;
}

function findLiveChatRenderer(node, depth) {
  if (!node || typeof node !== 'object' || (depth || 0) > 14) return null;
  if (Array.isArray(node)) {
    for (const v of node) {
      const r = findLiveChatRenderer(v, (depth || 0) + 1);
      if (r) return r;
    }
    return null;
  }
  if (node.liveChatRenderer && typeof node.liveChatRenderer === 'object' && node.liveChatRenderer.continuations) return node.liveChatRenderer;
  for (const k of Object.keys(node)) {
    const r = findLiveChatRenderer(node[k], (depth || 0) + 1);
    if (r) return r;
  }
  return null;
}

function findFirstObject(node, key, depth) {
  if (!node || typeof node !== 'object' || (depth || 0) > 16) return null;
  if (Array.isArray(node)) {
    for (const v of node) {
      const r = findFirstObject(v, key, (depth || 0) + 1);
      if (r) return r;
    }
    return null;
  }
  if (node[key] && typeof node[key] === 'object') return node[key];
  for (const k of Object.keys(node)) {
    const r = findFirstObject(node[k], key, (depth || 0) + 1);
    if (r) return r;
  }
  return null;
}

function firstContinuation(continuations) {
  if (!Array.isArray(continuations)) return null;
  for (const c of continuations) {
    if (!c || typeof c !== 'object') continue;
    const d = c.timedContinuationData || c.invalidationContinuationData || c.reloadContinuationData;
    if (d && d.continuation) return { continuation: d.continuation, timeoutMs: Number(d.timeoutMs) || 0 };
  }
  return null;
}

function parseYtInput(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  let m = s.match(/(?:[?&]v=|\/live\/|youtu\.be\/|\/shorts\/|\/embed\/)([A-Za-z0-9_-]{11})/);
  if (m) return { type: 'video', id: m[1] };
  if (/^[A-Za-z0-9_-]{11}$/.test(s) && !s.startsWith('@')) return { type: 'video', id: s };
  m = s.match(/(?:youtube\.com|youtu\.be)\/@([A-Za-z0-9._-]{2,60})/i);
  if (m) return { type: 'handle', id: m[1] };
  m = s.match(/(?:youtube\.com|youtu\.be)\/channel\/(UC[A-Za-z0-9_-]{22})/i);
  if (m) return { type: 'channel', id: m[1] };
  if (/^@[A-Za-z0-9._-]{2,60}$/.test(s)) return { type: 'handle', id: s.slice(1) };
  if (/^UC[A-Za-z0-9_-]{22}$/.test(s)) return { type: 'channel', id: s };
  if (/^[A-Za-z0-9._-]{2,60}$/.test(s)) return { type: 'handle', id: s };
  return null;
}

function ytText(o) {
  if (!o) return '';
  if (typeof o === 'string') return o;
  if (o.simpleText != null) return String(o.simpleText);
  if (Array.isArray(o.runs)) {
    return o.runs.map(function (r) {
      if (!r) return '';
      if (r.text != null) return r.text;
      if (r.emoji) {
        const sh = r.emoji.shortcuts;
        if (Array.isArray(sh) && sh.length) return sh[0];
        const acc = r.emoji.accessibility && r.emoji.accessibility.accessibilityData;
        if (acc && acc.label) return acc.label;
      }
      return '';
    }).join('');
  }
  return '';
}

function decodeHtml(s) {
  return String(s || '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}

async function ytResolve(url) {
  const input = url.searchParams.get('input') || '';
  const parsed = parseYtInput(input);
  if (!parsed) return fail('Впиши ссылку на трансляцию YouTube, её ID или @ник канала', 400);
  let target;
  if (parsed.type === 'video') target = 'https://www.youtube.com/watch?v=' + encodeURIComponent(parsed.id);
  else if (parsed.type === 'handle') target = 'https://www.youtube.com/@' + encodeURIComponent(parsed.id) + '/live';
  else target = 'https://www.youtube.com/channel/' + encodeURIComponent(parsed.id) + '/live';

  let r;
  try {
    r = await fetch(target, {
      redirect: 'follow',
      headers: {
        'User-Agent': UA,
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'ru-RU,ru;q=0.9,en;q=0.8',
        'Cookie': 'CONSENT=YES+1; SOCS=CAI',
      },
    });
  } catch (e) {
    return fail('Не удалось связаться с YouTube: ' + (e && e.message || e), 502);
  }
  if (r.status === 404) return fail('Канал или трансляция не найдены — проверь ссылку или @ник', 404);
  if (!r.ok) return fail('YouTube ответил ' + r.status, 502);
  const html = await r.text();

  let data = null;
  for (const marker of ['var ytInitialData = ', 'window["ytInitialData"] = ', 'ytInitialData = ']) {
    data = extractJsonAfter(html, marker);
    if (data) break;
  }
  let player = null;
  for (const marker of ['var ytInitialPlayerResponse = ', 'ytInitialPlayerResponse = ']) {
    player = extractJsonAfter(html, marker);
    if (player) break;
  }
  if (!data) return fail('YouTube вернул неожиданную страницу — попробуй ещё раз', 502);

  const chat = findLiveChatRenderer(data, 0);
  const cont = chat ? firstContinuation(chat.continuations) : null;
  const keyMatch = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/);
  const verMatch = html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/);
  const vd = player && player.videoDetails;
  const mf = player && player.microformat && player.microformat.playerMicroformatRenderer;
  const pvi = findFirstObject(data, 'videoPrimaryInfoRenderer', 0);
  const svi = findFirstObject(data, 'videoSecondaryInfoRenderer', 0);
  const owner = svi && svi.owner && svi.owner.videoOwnerRenderer;
  const ep = findFirstObject(data, 'currentVideoEndpoint', 0);
  const liveNow = !!(mf && mf.liveBroadcastDetails && mf.liveBroadcastDetails.isLiveNow);
  const videoId = (vd && vd.videoId) || (ep && ep.watchEndpoint && ep.watchEndpoint.videoId) ||
    ((html.match(/"videoId":"([A-Za-z0-9_-]{11})"/) || [])[1]) || (parsed.type === 'video' ? parsed.id : '');
  const titleTag = (html.match(/<meta name="title" content="([^"]*)"/) || html.match(/<title>([^<]*)<\/title>/) || [])[1] || '';
  const title = (vd && vd.title) || ytText(pvi && pvi.title) || decodeHtml(titleTag).replace(/\s*-\s*YouTube$/, '') || '';
  const channel = (vd && vd.author) || ytText(owner && owner.title) || '';
  const isLive = !!(chat && cont) || liveNow || !!(vd && vd.isLive && vd.isLiveContent);

  if (!isLive || !cont) {
    return json({
      live: false, videoId: videoId, title: title, channel: channel,
      error: videoId ? 'Похоже, трансляция ещё не началась или уже закончилась' : 'Живая трансляция на канале не найдена',
    });
  }
  if (!keyMatch || !verMatch) return fail('Не удалось получить ключ чата YouTube', 502);
  const vdAuthor = vd && vd.author;
  return json({
    live: true,
    videoId: videoId,
    title: title,
    channel: channel || vdAuthor || '',
    chat: { key: keyMatch[1], clientVersion: verMatch[1], continuation: cont.continuation },
  });
}

async function ytChat(request) {
  let body;
  try { body = await request.json(); } catch (e) { return fail('Некорректный запрос', 400); }
  const cont = String(body && body.continuation || '');
  const key = String(body && body.key || '');
  const ver = String(body && body.clientVersion || '2.20261217.11.00');
  if (!cont || cont.length > 4000 || !/^[A-Za-z0-9_%=+./-]+$/.test(cont)) return fail('Некорректный токен чата', 400);
  if (!key || key.length > 80 || !/^[A-Za-z0-9_-]+$/.test(key)) return fail('Некорректный ключ', 400);

  const target = 'https://www.youtube.com/youtubei/v1/live_chat/get_live_chat?key=' + encodeURIComponent(key) + '&prettyPrint=false';
  let r;
  try {
    r = await fetch(target, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': UA,
        'Origin': 'https://www.youtube.com',
        'Referer': 'https://www.youtube.com/',
        'Accept-Language': 'ru-RU,ru;q=0.9,en;q=0.8',
      },
      body: JSON.stringify({
        context: { client: { clientName: 'WEB', clientVersion: ver, hl: 'ru', gl: 'RU' } },
        continuation: cont,
        webClientInfo: { isDocumentHidden: false },
      }),
    });
  } catch (e) {
    return fail('Не удалось связаться с YouTube: ' + (e && e.message || e), 502);
  }
  if (!r.ok) {
    return json({ messages: [], ended: true, continuation: null, error: 'YouTube ответил ' + r.status });
  }
  let data;
  try { data = await r.json(); } catch (e) { return fail('YouTube вернул не JSON', 502); }
  if (data && data.error) {
    return json({ messages: [], ended: true, continuation: null, error: String(data.error.message || data.error.status || 'ошибка') });
  }
  const lcc = data && data.continuationContents && data.continuationContents.liveChatContinuation;
  if (!lcc) return json({ messages: [], ended: true, continuation: null });

  const messages = [];
  let ended = false;
  for (const act of (lcc.actions || [])) {
    if (!act || typeof act !== 'object') continue;
    if (act.closeLiveChatAction) { ended = true; continue; }
    const item = act.addChatItemAction && act.addChatItemAction.item;
    if (!item) continue;
    const r0 = item.liveChatTextMessageRenderer || item.liveChatPaidMessageRenderer || item.liveChatMembershipItemRenderer;
    if (!r0) continue;
    const text = ytText(r0.message).replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!text) continue;
    let ts = Number(r0.timestampUsec);
    if (!isFinite(ts) || ts <= 0) ts = Date.now() * 1000;
    messages.push({
      id: String(r0.id || ('yt-' + ts + '-' + messages.length)),
      author: ytText(r0.authorName).trim() || 'зритель',
      channelId: String(r0.authorExternalChannelId || ''),
      text: text.slice(0, 500),
      ts: Math.round(ts / 1000),
    });
  }
  const next = firstContinuation(lcc.continuations);
  if (!next) ended = true;
  return json({ messages: messages, ended: ended, continuation: next ? next.continuation : null, timeoutMs: next ? next.timeoutMs : 0 });
}

async function handleApi(request, url) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  try {
    if (url.pathname === '/health') return json({ ok: true, service: 'chaevnya-chat' });
    if (url.pathname === '/yt/resolve') return await ytResolve(url);
    if (url.pathname === '/yt/chat') return await ytChat(request);
    return fail('Не найдено', 404);
  } catch (e) {
    return fail('Ошибка прокси: ' + (e && e.message || e), 502);
  }
}

// Один и тот же код работает и как отдельный Worker (workers.dev), и как _worker.js на Cloudflare Pages:
// на Pages все запросы к /api/... уходят в прокси, остальное — обычная статика сайта.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      const apiUrl = new URL(url.href);
      apiUrl.pathname = url.pathname.slice(4) || '/';
      return handleApi(request, apiUrl);
    }
    if (env && env.ASSETS) return env.ASSETS.fetch(request);
    return handleApi(request, url);
  },
};
