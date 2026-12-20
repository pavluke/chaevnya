/* «Чаёвня» — маленький прокси для чтения чатов YouTube Live и VK Видео Live.
 *
 * Зачем он нужен: браузер не пускает страницу с GitHub Pages / Cloudflare Pages
 * к служебным адресам YouTube (youtube.com/youtubei) и VK Видео Live
 * (api.live.vkvideo.ru) из-за CORS. Этот код
 * работает как _worker.js на Cloudflare Pages (https://chaevnya.pages.dev/api/...)
 * и как обычный Worker; он проксирует ровно несколько нужных адресов — только
 * чтение чата, без авторизации зрителей — и отдаёт ответы с CORS-заголовком.
 * Чат Kick читается браузером напрямую (kick.com/api/v2/channels/…), без прокси.
 *
 * Эндпоинты:
 *   GET  /health
 *   GET  /yt/resolve?input=...                  — найти трансляцию YouTube и токен чата
 *   POST /yt/chat  {key, clientVersion, continuation} — очередная порция сообщений чата
 *   GET  /vk/resolve?input=...                  — проверить канал VK Видео Live (ник или ссылка)
 *   GET  /vk/chat?channel=...                   — последние сообщения чата канала VK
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

/* ---------- VK Видео Live (vkvideo.ru / live.vkvideo.ru, раньше VK Play Live) ---------- */
// Публичный чат канала читается без входа и ключей:
//   GET https://api.live.vkvideo.ru/v8/channel/{ник}                         — ник, статус эфира
//   GET https://api.live.vkvideo.ru/v1/blog/{ник}                           — есть ли чат
//   GET https://api.live.vkvideo.ru/v1/blog/{ник}/public_video_stream/chat  — последние сообщения
// CORS у VK разрешён только для live.vkvideo.ru, поэтому браузер ходит через этот прокси.
const VK_API = 'https://api.live.vkvideo.ru';
const VK_HEADERS = {
  'User-Agent': UA,
  'Accept': 'application/json',
  'Accept-Language': 'ru-RU,ru;q=0.9,en;q=0.8',
  'Origin': 'https://live.vkvideo.ru',
  'Referer': 'https://live.vkvideo.ru/',
};
function cleanVkInput(raw) {
  const s = String(raw == null ? '' : raw).trim()
    .replace(/^https?:\/\/(www\.|m\.)?(live\.vkvideo\.ru|vkplay\.live|vkvideo\.ru|vk\.com)\//i, '')
    .replace(/^(www\.|m\.)?(live\.vkvideo\.ru|vkplay\.live|vkvideo\.ru)\//i, '')
    .replace(/[?#].*$/, '')
    .split('/')[0]
    .replace(/^@/, '')
    .trim().toLowerCase();
  return /^[a-z0-9_.-]{3,60}$/.test(s) ? s : '';
}
function vkDecodeContent(c) {
  if (typeof c !== 'string') return '';
  const s = c.trim();
  if (!s) return '';
  if (s[0] === '[') {
    try {
      const a = JSON.parse(s);
      if (Array.isArray(a) && typeof a[0] === 'string') return a[0];
    } catch (e) { /* не JSON — отдадим как есть */ }
  }
  return c;
}
// Сообщение VK приходит как массив кусочков: text / smile / mention / link.
// Текст внутри text завёрнут в JSON-строку вида ["привет","unstyled",[]].
function vkMessageText(parts) {
  if (!Array.isArray(parts)) return '';
  let out = '';
  // смайлы, упоминания и ссылки отделяем пробелами от соседнего текста
  function add(s) { if (s) out += ' ' + s + ' '; }
  for (const p of parts) {
    if (!p || typeof p !== 'object') continue;
    const t = p.type;
    if (t === 'smile') {
      if (p.name) add(':' + String(p.name).replace(/[:\s]/g, '') + ':');
    } else if (t === 'mention') {
      const n = p.displayName || p.nick || p.name;
      if (n) add('@' + n);
    } else if (t === 'link') {
      const u = vkDecodeContent(p.content) || p.url || '';
      if (u) add(u);
    } else {
      const s = vkDecodeContent(p.content);
      if (s) out += s;
    }
  }
  return out.replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/ ([.,!?;)])/g, '$1');
}
function vkNotFound(slug) {
  return fail('Канал VK «' + slug + '» не найден — проверь ссылку или ник', 404);
}

async function vkResolve(url) {
  const raw = url.searchParams.get('input') || '';
  const slug = cleanVkInput(raw);
  if (!slug) return fail('Впиши ник канала VK Видео Live или ссылку live.vkvideo.ru/ник', 400);
  let r;
  try {
    r = await fetch(VK_API + '/v8/channel/' + encodeURIComponent(slug), { headers: VK_HEADERS });
  } catch (e) {
    return fail('Не удалось связаться с VK Видео Live: ' + (e && e.message || e), 502);
  }
  if (r.status === 404 || r.status === 400) return vkNotFound(slug);
  if (!r.ok) return fail('VK Видео Live ответил ' + r.status, 502);
  let data;
  try { data = await r.json(); } catch (e) { return fail('VK Видео Live вернул не JSON', 502); }
  const ch = data && data.data && data.data.channel;
  if (!ch || !ch.id) return vkNotFound(slug);
  // У v8 нет признака «есть ли чат» — уточняем в v1/blog; если не получилось, считаем, что чат есть
  let hasChat = true;
  try {
    const r2 = await fetch(VK_API + '/v1/blog/' + encodeURIComponent(slug), { headers: VK_HEADERS });
    if (r2.ok) {
      const b = await r2.json();
      if (b && b.hasChat === false) hasChat = false;
    }
  } catch (e) { /* ignore */ }
  return json({
    channel: slug,
    nick: String(ch.nick || slug),
    url: ch.url || slug,
    live: ch.channelStatus === 'online',
    hasChat: hasChat,
  });
}

async function vkChat(url) {
  const slug = cleanVkInput(url.searchParams.get('channel') || '');
  if (!slug) return fail('Не указан канал VK', 400);
  const limit = Math.max(5, Math.min(100, Math.round(Number(url.searchParams.get('limit')) || 50)));
  let r;
  try {
    r = await fetch(VK_API + '/v1/blog/' + encodeURIComponent(slug) + '/public_video_stream/chat?limit=' + limit, { headers: VK_HEADERS });
  } catch (e) {
    return fail('Не удалось связаться с VK Видео Live: ' + (e && e.message || e), 502);
  }
  if (r.status === 404 || r.status === 400) return vkNotFound(slug);
  if (!r.ok) return fail('VK Видео Live ответил ' + r.status, 502);
  let data;
  try { data = await r.json(); } catch (e) { return fail('VK Видео Live вернул не JSON', 502); }
  const list = Array.isArray(data && data.data) ? data.data : [];
  const messages = [];
  for (const m of list) {
    if (!m || m.id == null) continue;
    if (m.isDeleted || m.isPrivate) continue;
    const a = m.author || {};
    const text = vkMessageText(m.data);
    if (!text) continue;
    messages.push({
      id: String(m.id),
      nick: String(a.nick || a.displayName || a.name || 'зритель').slice(0, 60),
      text: text.slice(0, 500),
      ts: Number(m.createdAt) || 0,
    });
  }
  // сообщения идут от новых к старым — клиент сам развернёт новые в хронологическом порядке
  return json({ channel: slug, messages: messages });
}

async function handleApi(request, url) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  try {
    if (url.pathname === '/health') return json({ ok: true, service: 'chaevnya-chat' });
    if (url.pathname === '/yt/resolve') return await ytResolve(url);
    if (url.pathname === '/yt/chat') return await ytChat(request);
    if (url.pathname === '/vk/resolve') return await vkResolve(url);
    if (url.pathname === '/vk/chat') return await vkChat(url);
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
