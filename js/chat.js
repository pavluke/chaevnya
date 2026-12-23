/* Чтение чатов Twitch (анонимный IRC через WebSocket), YouTube Live, Kick и VK Видео Live + данные для демо-чата */
(function () {
  'use strict';

  const IGNORED_BOTS = new Set([
    'nightbot', 'streamelements', 'moobot', 'fossabot', 'streamlabs', 'wizebot', 'sery_bot',
    'commanderroot', 'own3d', 'soundalerts', 'creatisbot', 'kofiabot', 'botrixoficial', 'pretzelrocks',
  ]);

  const DEMO_USERS = [
    ['moonpixel', '#ffb86c'], ['NekoVanya', '#ff7eb6'], ['chai_lover', '#8be9fd'], ['Kira_Stream', '#bd93f9'],
    ['pixel_pasha', '#50fa7b'], ['sonya_nya', '#ff9ec4'], ['Toxic_Kot', '#ff6e6e'], ['lil_tea', '#f1fa8c'],
    ['Dima_228', '#7ee0d0'], ['Marmeladka', '#ffa8d3'], ['ZeroCool', '#8fb8ff'], ['pushistiy', '#ffd166'],
    ['Astra_xx', '#c9a0ff'], ['kefirking', '#9be37a'], ['Mila_Fox', '#ff9f6e'], ['kto_to_tam', '#a0e8ff'],
  ];

  const DEMO_CHATTER = [
    'ня~', 'какой уютный чай', 'ммм, чай', 'а можно с малиной?', 'pepega', 'стримерша, вернись!',
    'я тоже хочу чаю', 'чай — сила', '+1', 'красиво', 'очень вкусно пахнет', 'погладить котика',
    'чайный вайб', 'хорошего стрима!', 'а сахар будет?', 'это лучше всяких кликеров', 'ня-ня-ня',
    'как называется игра?', 'дайте ей печеньку', 'ждём-ждём', 'я за мятой!', 'топ контент',
    'куда зона?', 'быстрее, синяя зона!', 'я в домике', 'топ-1 будет!', 'лут! лут!', 'кто забрал сковородку?',
    'победный ужин близко', 'зона наступает, чат!', 'шлем 3 уровня ей идёт', 'прыгаем в Эрангель', 'чат, не спи, зона!',
    'позиция — кухня, всё чисто', 'нужен энергетик', 'аирдроп где?', 'сокомандники, не подведите',
  ];

  function unescapeTag(v) {
    return v.replace(/\\(.)/g, (m, c) => ({ s: ' ', ':': ';', '\\': '\\', r: '\r', n: '\n' }[c] || c));
  }

  function parseTags(str) {
    const out = {};
    if (!str) return out;
    for (const part of str.split(';')) {
      const i = part.indexOf('=');
      if (i < 0) continue;
      out[part.slice(0, i)] = unescapeTag(part.slice(i + 1));
    }
    return out;
  }

  function fallbackColor(name) {
    const palette = ['#ffb86c', '#ff7eb6', '#8be9fd', '#bd93f9', '#50fa7b', '#f1fa8c', '#ff9f6e', '#7ee0d0', '#c9a0ff'];
    let h = 0;
    for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
    return palette[h % palette.length];
  }

  function cleanChannel(channel) {
    return String(channel || '').trim().toLowerCase()
      .replace(/^#/, '')
      .replace(/^https?:\/\/(www\.|m\.)?twitch\.tv\//, '')
      .replace(/[?#].*$/, '')
      .replace(/\/+$/, '');
  }

  class TwitchChat {
    constructor(handlers) {
      this.onMessage = handlers.onMessage || function () {};
      this.onStatus = handlers.onStatus || function () {};
      this.onActivity = handlers.onActivity || function () {};
      this.ws = null;
      this.channel = '';
      this.manualClose = false;
      this.reconnectTimer = null;
      this.joinTimer = null;
      this.retry = 0;
      this.status = 'disconnected';
      this.joined = false;        // Twitch подтвердил вход в канал (JOIN / 366 / ROOMSTATE)
      this.msgCount = 0;          // сколько сообщений пришло с момента подключения
      this.lastMsgAt = 0;         // время последнего сообщения (Date.now())
      this.connectedAt = 0;
    }

    _setStatus(status, info) {
      this.status = status;
      this.onStatus(status, info || '');
    }

    _clearTimers() {
      if (this.reconnectTimer) { clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
      if (this.joinTimer) { clearTimeout(this.joinTimer); this.joinTimer = null; }
    }

    connect(channel) {
      const ch = cleanChannel(channel);
      if (!ch || !/^[a-z0-9_]{2,25}$/.test(ch)) {
        this._setStatus('error', 'Ник канала — латиница, цифры и «_», от 2 до 25 символов');
        return false;
      }
      this.disconnect(true);
      this.channel = ch;
      this.manualClose = false;
      this.retry = 0;
      this.joined = false;
      this.msgCount = 0;
      this.lastMsgAt = 0;
      this.connectedAt = 0;
      this._open();
      return true;
    }

    _open() {
      this._setStatus('connecting', 'Подключаюсь к серверу Twitch…');
      let ws;
      try {
        ws = new WebSocket('wss://irc-ws.chat.twitch.tv:443');
      } catch (e) {
        this._setStatus('error', 'Не удалось открыть WebSocket');
        return;
      }
      this.ws = ws;
      this.joined = false;
      ws.onopen = () => {
        if (this.ws !== ws) return;
        const nick = 'justinfan' + Math.floor(10000 + Math.random() * 80000);
        // PASS/NICK — анонимный вход, CAP — чтобы Twitch присылал ники и цвета, JOIN — вход в канал
        ws.send('PASS SCHMOOPIIE');
        ws.send('NICK ' + nick);
        ws.send('CAP REQ :twitch.tv/tags twitch.tv/commands');
        ws.send('JOIN #' + this.channel);
        this._setStatus('connecting', 'Вхожу в канал #' + this.channel + '…');
        // 001 от Twitch ещё не значит, что мы в канале: ждём JOIN/366/ROOMSTATE
        if (this.joinTimer) clearTimeout(this.joinTimer);
        this.joinTimer = setTimeout(() => {
          this.joinTimer = null;
          if (this.ws === ws && !this.joined) {
            this.manualClose = true;
            this.ws = null;
            try { ws.onclose = null; ws.close(); } catch (e) { /* ignore */ }
            this._setStatus('error', 'Не удалось войти в канал #' + this.channel + '. Проверь ник канала');
          }
        }, 8000);
      };
      ws.onmessage = (ev) => {
        if (this.ws !== ws) return;
        const lines = String(ev.data || '').split('\r\n');
        for (const line of lines) this._handleLine(line, ws);
      };
      ws.onerror = () => {
        if (this.ws !== ws) return;
        if (!this.joined) this._setStatus('error', 'Ошибка сети. Проверь интернет и ник канала');
      };
      ws.onclose = () => {
        if (this.ws !== ws) return;
        this.ws = null;
        this.joined = false;
        if (this.joinTimer) { clearTimeout(this.joinTimer); this.joinTimer = null; }
        if (this.manualClose) { this._setStatus('disconnected', ''); return; }
        this.retry = Math.min(this.retry + 1, 6);
        if (this.status !== 'error') this._setStatus('connecting', 'Соединение потеряно, переподключаюсь…');
        this.reconnectTimer = setTimeout(() => { if (!this.manualClose) this._open(); }, 1500 * this.retry);
      };
    }

    disconnect(silent) {
      this.manualClose = true;
      this._clearTimers();
      this.joined = false;
      this.msgCount = 0;
      this.lastMsgAt = 0;
      if (this.ws) {
        const ws = this.ws;
        this.ws = null;
        try { ws.onclose = null; ws.onmessage = null; ws.onerror = null; ws.onopen = null; ws.close(); } catch (e) { /* ignore */ }
      }
      if (!silent) this._setStatus('disconnected', '');
    }

    _onJoined(ws) {
      if (this.ws !== ws || this.joined) return;
      if (this.joinTimer) { clearTimeout(this.joinTimer); this.joinTimer = null; }
      this.joined = true;
      this.retry = 0;
      this.connectedAt = Date.now();
      this._setStatus('connected', '#' + this.channel);
    }

    _handleLine(raw, ws) {
      const line = String(raw || '').replace(/\r$/, '');
      if (!line) return;
      if (line.startsWith('PING')) { try { ws.send('PONG :tmi.twitch.tv'); } catch (e) { /* ignore */ } return; }
      if (line.startsWith('RECONNECT')) { try { ws.close(); } catch (e) { /* ignore */ } return; }

      let rest = line, tags = {};
      if (rest.startsWith('@')) {
        const sp = rest.indexOf(' ');
        if (sp < 0) return;
        tags = parseTags(rest.slice(1, sp));
        rest = rest.slice(sp + 1);
      }
      if (rest.startsWith(':tmi.twitch.tv') || rest.startsWith(':irc.chat.twitch.tv')) {
        if (/ 001 /.test(rest)) {
          // авторизация прошла; «подключено» скажем только после подтверждения входа в канал
          this.retry = 0;
          this._setStatus('connecting', 'Вхожу в канал #' + this.channel + '…');
        } else if (/ ROOMSTATE #/i.test(rest)) {
          this._onJoined(ws);
        } else if (/ NOTICE /.test(rest)) {
          const text = rest.indexOf(' :') >= 0 ? rest.slice(rest.indexOf(' :') + 2) : rest;
          if (/no such channel|does not exist|not a valid channel|could not find channel/i.test(text)) this._setStatus('error', 'Канал #' + this.channel + ' не найден');
          else if (/(login|authentication|improper)/i.test(text)) this._setStatus('error', 'Twitch отклонил подключение');
          else if (/msg_channel_suspended|msg_banned|suspended|banned/i.test((tags['msg-id'] || '') + ' ' + text)) this._setStatus('error', 'Канал #' + this.channel + ' заблокирован Twitch');
        }
        return;
      }
      const join = rest.match(/^:([^!@\s]+)![^ ]+ JOIN #(\S+)/i);
      if (join) {
        if (join[2].toLowerCase() === this.channel) this._onJoined(ws);
        return;
      }
      if (/^:\S+ 366 /.test(rest)) { this._onJoined(ws); return; }
      const m = rest.match(/^:([^!@]+)![^ ]+ PRIVMSG #\S+ :([\s\S]*)$/);
      if (!m) return;
      const login = m[1].toLowerCase();
      if (IGNORED_BOTS.has(login)) return;
      let text = m[2] || '';
      const act = text.match(/^\u0001ACTION ([\s\S]*)\u0001$/);
      if (act) text = act[1];
      text = text.replace(/[\u0000-\u001f]/g, ' ').trim();
      if (!text) return;
      const display = tags['display-name'] || m[1];
      const color = /^#[0-9a-fA-F]{6}$/.test(tags.color || '') ? tags.color : fallbackColor(login);
      this.msgCount++;
      this.lastMsgAt = Date.now();
      this.onActivity(this.msgCount);
      this.onMessage({ login: login, display: display, color: color, text: text, id: tags.id || '', platform: 'twitch' });
    }
  }

  /* ---------- прокси для YouTube и VK Видео Live (Cloudflare Pages / Worker) ---------- */
  // Страница с GitHub Pages не может напрямую обратиться к YouTube и VK Видео Live из-за CORS,
  // поэтому запросы идут через маленький прокси (worker/index.js). Основной адрес — тот же сайт
  // на Cloudflare Pages, запасной — отдельный Worker; свой адрес можно задать через ?proxy=…
  const DEFAULT_PROXY_BASES = [
    'https://chaevnya.pages.dev/api',
    'https://chaevnya-chat.dpvlnk.workers.dev',
  ];
  let proxyBases = DEFAULT_PROXY_BASES.slice();
  function setProxyBases(list) {
    const out = [];
    (Array.isArray(list) ? list : []).concat(DEFAULT_PROXY_BASES).forEach(function (b) {
      const s = String(b || '').trim().replace(/\/+$/, '');
      if (s && out.indexOf(s) < 0) out.push(s);
    });
    proxyBases = out;
  }
  function fetchTimeout(url, opt, ms) {
    return new Promise(function (resolve, reject) {
      let done = false;
      const ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
      const timer = setTimeout(function () {
        if (done) return;
        done = true;
        if (ctrl) { try { ctrl.abort(); } catch (e) { /* ignore */ } }
        reject(new Error('timeout'));
      }, ms);
      const o = Object.assign({}, opt || {});
      if (ctrl) o.signal = ctrl.signal;
      fetch(url, o).then(function (res) {
        if (done) return;
        done = true; clearTimeout(timer); resolve(res);
      }, function (err) {
        if (done) return;
        done = true; clearTimeout(timer); reject(err);
      });
    });
  }
  function proxyJson(path, opt) {
    let i = 0, lastErr = null;
    function attempt() {
      if (i >= proxyBases.length) return Promise.reject(lastErr || new Error('Сервер для чтения чата недоступен'));
      const base = proxyBases[i++];
      return fetchTimeout(base + path, opt, 12000).then(function (res) {
        return res.text().then(function (txt) {
          let data = null;
          try { data = JSON.parse(txt); } catch (e) { data = null; }
          if (!res.ok) {
            const msg = (data && data.error) || ('Ошибка сервера (' + res.status + ')');
            const err = new Error(msg);
            // понятные ошибки (канал/трансляция не найдены и т.п.) не прячем за перебором зеркал
            if (res.status >= 400 && res.status < 500 && res.status !== 429) { err.final = true; throw err; }
            lastErr = err;
            return attempt();
          }
          if (!data) { lastErr = new Error('Сервер вернул не JSON'); return attempt(); }
          return data;
        });
      }, function () {
        lastErr = new Error('Сервер для чтения чата недоступен. Проверь интернет');
        return attempt();
      });
    }
    return attempt();
  }

  /* ---------- YouTube Data API v3 (официальный режим: браузер ходит в Google напрямую по API-ключу) ---------- */
  // Google отдаёт CORS для любых источников (включая file://), поэтому официальный режим обходится без прокси.
  // Понимает ссылки на трансляцию (watch, live, youtu.be, shorts), /channel/UC…, @ник, /c/ник, /user/ник и просто ник.
  function ytParseInput(raw) {
    const s = String(raw == null ? '' : raw).trim();
    if (!s) return { kind: '', value: '' };
    let m = s.match(/(?:youtu\.be\/|\/live\/|\/shorts\/|\/embed\/|\/v\/)([A-Za-z0-9_-]{11})(?:[?&#/]|$)/i);
    if (!m) m = s.match(/[?&]v=([A-Za-z0-9_-]{11})(?:[&#/]|$)/i);
    if (m && /youtu/i.test(s)) return { kind: 'video', value: m[1] };
    m = s.match(/(?:\/channel\/|^)(UC[A-Za-z0-9_-]{22})(?:[?&#/]|$)/);
    if (m) return { kind: 'channel', value: m[1] };
    m = s.match(/(?:youtube\.com\/|^)@([^/?#\s]+)/i);
    if (m) return { kind: 'handle', value: m[1] };
    m = s.match(/youtube\.com\/(?:user|c)\/([^/?#\s]+)/i);
    if (m) {
      let v = m[1];
      try { v = decodeURIComponent(v); } catch (e) { /* ignore */ }
      return { kind: 'name', value: v };
    }
    if (/^[A-Za-z0-9_.-]{2,60}$/.test(s)) return { kind: 'handle', value: s.replace(/^@/, '') };
    return { kind: '', value: '' };
  }

  function ytErr(kind, msg) { const e = new Error(msg); e.kind = kind; return e; }

  // Превращаем ответ-ошибку Google в понятную русскую подсказку и метку kind
  function ytApiErrorInfo(status, data) {
    const e = (data && data.error) || {};
    const errs = Array.isArray(e.errors) ? e.errors : [];
    const details = Array.isArray(e.details) ? e.details : [];
    const reasons = errs.map(function (x) { return x && x.reason; })
      .concat(details.map(function (d) { return d && d.reason; }))
      .filter(Boolean);
    const msg = String(e.message || '');
    const raw = JSON.stringify(data || {});
    function has(r) { return reasons.indexOf(r) >= 0 || new RegExp('"' + r + '"').test(raw); }
    if (has('API_KEY_INVALID') || has('keyInvalid') || /API key not valid/i.test(msg)) {
      return ytErr('key', 'API-ключ YouTube не подошёл. Проверь ключ и что в проекте Google Cloud включён YouTube Data API v3.');
    }
    if (has('SERVICE_DISABLED') || has('accessNotConfigured')) {
      return ytErr('key', 'В проекте Google Cloud не включён YouTube Data API v3 — включи его и повтори.');
    }
    if (has('ipRefererBlocked') || has('requestsFromRefererBlocked') || has('keyRestricted') || /referer/i.test(msg)) {
      return ytErr('key', 'Ключ ограничен по сайту или IP. В настройках ключа разреши этот сайт (или сними ограничения) и повтори.');
    }
    if (has('quotaExceeded') || has('dailyLimitExceeded') || (status === 403 && /quota/i.test(msg))) {
      return ytErr('quota', 'Квота YouTube API на сегодня закончилась (10 000 единиц в сутки). Она сбросится в полночь по времени Pacific — или переключись на неофициальный режим без ключа.');
    }
    if (has('rateLimitExceeded') || has('userRateLimitExceeded') || status === 429) {
      return ytErr('rate', 'YouTube API просит сбавить темп: слишком много запросов. Подожди несколько секунд.');
    }
    if (has('liveChatEnded') || has('liveChatFinished')) {
      return ytErr('ended', 'Трансляция на YouTube завершилась');
    }
    if (has('liveChatNotFound') || has('liveChatDisabled') || has('liveChatPermanentFailure')) {
      return ytErr('ended', 'Чат YouTube недоступен: трансляция завершилась или чат отключён');
    }
    if (has('videoNotFound') || has('channelNotFound') || has('playlistNotFound') || status === 404) {
      return ytErr('notfound', 'Трансляция или канал на YouTube не найдены');
    }
    return ytErr('other', 'Ошибка YouTube API' + (status ? ' (' + status + ')' : '') + (msg ? ': ' + msg.slice(0, 120) : ''));
  }

  function ytApiGet(path, params, key) {
    const url = new URL('https://www.googleapis.com/youtube/v3/' + path);
    Object.keys(params || {}).forEach(function (k) {
      const v = params[k];
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v);
    });
    url.searchParams.set('key', key);
    return fetchTimeout(url.toString(), { method: 'GET', cache: 'no-store' }, 12000).then(function (res) {
      return res.text().then(function (txt) {
        let data = null;
        try { data = JSON.parse(txt); } catch (e) { data = null; }
        if (!res.ok) throw ytApiErrorInfo(res.status, data);
        if (!data) throw ytErr('other', 'YouTube API вернул не JSON');
        return data;
      });
    }, function () {
      throw ytErr('net', 'Нет связи с YouTube API. Проверь интернет');
    });
  }

  /* ---------- YouTube Live (неофициальный режим без ключей: прокси находит трансляцию и отдаёт чат; официальный — через Data API v3) ---------- */
  class YouTubeChat {
    constructor(handlers) {
      this.onMessage = handlers.onMessage || function () {};
      this.onStatus = handlers.onStatus || function () {};
      this.onActivity = handlers.onActivity || function () {};
      this.status = 'disconnected';
      this.manualClose = false;
      this.input = '';
      this.runId = 0;
      this.timer = null;
      this.retry = 0;
      this.videoId = ''; this.title = ''; this.channelName = '';
      this.key = ''; this.clientVersion = ''; this.continuation = '';
      this.mode = 'unofficial'; this.apiKey = '';
      this.liveChatId = ''; this.pageToken = ''; this.historySkipped = false;
      this.seen = new Set(); this.seenOrder = [];
      this.pollMs = 5000;
      this.msgCount = 0; this.lastMsgAt = 0; this.connectedAt = 0;
    }

    _setStatus(status, info) {
      this.status = status;
      this.onStatus(status, info || '');
    }
    _clearTimer() { if (this.timer) { clearTimeout(this.timer); this.timer = null; } }
    _schedule(run, ms) {
      this._clearTimer();
      const self = this;
      this.timer = setTimeout(function () {
        self.timer = null;
        if (run !== self.runId || self.manualClose) return;
        self._poll(run);
      }, Math.max(200, ms));
    }
    _fail(run, msg) {
      if (run !== this.runId || this.manualClose) return;
      this._clearTimer();
      this.manualClose = true;
      this._setStatus('error', msg || 'Ошибка чата YouTube');
    }
    _remember(id) {
      if (!id) return;
      if (this.seen.has(id)) return;
      this.seen.add(id); this.seenOrder.push(id);
      if (this.seenOrder.length > 3000) {
        for (let i = 0; i < 1500; i++) this.seen.delete(this.seenOrder[i]);
        this.seenOrder = this.seenOrder.slice(1500);
      }
    }
    _connectedInfo() { return 'YouTube' + (this.mode === 'official' ? ' (API)' : '') + ': ' + (this.title || this.channelName || this.videoId || 'эфир'); }

    // options: { mode: 'official' | 'unofficial', apiKey: '…' }
    connect(input, options) {
      const opts = options || {};
      const mode = opts.mode === 'official' ? 'official' : 'unofficial';
      const apiKey = String(opts.apiKey == null ? '' : opts.apiKey).trim().slice(0, 200);
      const raw = String(input == null ? '' : input).trim().slice(0, 200);
      if (!raw) { this._setStatus('error', 'Вставь ссылку на трансляцию YouTube или @ник канала'); return false; }
      if (mode === 'official' && !apiKey) {
        this._setStatus('error', 'Впиши API-ключ YouTube Data API v3 (или переключись на неофициальный режим без ключа)');
        return false;
      }
      this.disconnect(true);
      this.manualClose = false;
      this.mode = mode;
      this.apiKey = apiKey;
      this.input = raw;
      this.retry = 0;
      const run = ++this.runId;
      this._open(run);
      return true;
    }

    _open(run) {
      if (this.mode === 'official') { this._openOfficial(run); return; }
      this._openUnofficial(run);
    }

    _openUnofficial(run) {
      const self = this;
      this._setStatus('connecting', 'Ищу трансляцию на YouTube…');
      proxyJson('/yt/resolve?input=' + encodeURIComponent(this.input), { method: 'GET', cache: 'no-store' }).then(function (j) {
        if (run !== self.runId || self.manualClose) return;
        if (!j || !j.live || !j.chat || !j.chat.continuation) {
          self._fail(run, (j && j.error) || 'Живая трансляция на YouTube не найдена');
          return;
        }
        self.videoId = j.videoId || '';
        self.title = j.title || '';
        self.channelName = j.channel || '';
        self.key = j.chat.key; self.clientVersion = j.chat.clientVersion; self.continuation = j.chat.continuation;
        self.seen = new Set(); self.seenOrder = [];
        self.msgCount = 0; self.lastMsgAt = 0;
        self._setStatus('connecting', 'Подключаюсь к чату YouTube…');
        self._firstPoll(run);
      }).catch(function (err) {
        if (run !== self.runId || self.manualClose) return;
        self._fail(run, (err && err.message) || 'Не удалось найти трансляцию на YouTube');
      });
    }

    _post(run) {
      return proxyJson('/yt/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: this.key, clientVersion: this.clientVersion, continuation: this.continuation }),
      });
    }

    // Первая порция — это история чата до подключения: запоминаем её id, но в игру не отправляем
    _firstPoll(run) {
      const self = this;
      this._post(run).then(function (j) {
        if (run !== self.runId || self.manualClose) return;
        const msgs = (j && j.messages) || [];
        for (const m of msgs) if (m && m.id) self._remember(m.id);
        if (!j || j.ended || !j.continuation) {
          self._fail(run, (j && j.error) || 'Трансляция на YouTube уже завершилась');
          return;
        }
        self.continuation = j.continuation;
        self.pollMs = Math.min(5000, Math.max(1500, Number(j.timeoutMs) || 5000));
        self.retry = 0; self.connectedAt = Date.now();
        self._setStatus('connected', self._connectedInfo());
        self._schedule(run, self.pollMs);
      }).catch(function (err) {
        if (run !== self.runId || self.manualClose) return;
        self._fail(run, (err && err.message) || 'Не удалось подключиться к чату YouTube');
      });
    }

    /* ----- официальный режим: YouTube Data API v3 ----- */
    // Поиск эфира: ссылка на видео → videos.list (1 единица); канал → channels.list (1) + search.list (100) + videos.list (1).
    // Дальше чат читается через liveChat/messages (5 единиц за опрос, обычно раз в 5 секунд).
    _openOfficial(run) {
      const self = this, key = this.apiKey;
      const parsed = ytParseInput(this.input);
      this._setStatus('connecting', 'Ищу трансляцию на YouTube (официальный API)…');
      function finish(j) {
        if (run !== self.runId || self.manualClose) return;
        self.videoId = j.videoId || ''; self.title = j.title || ''; self.channelName = j.channel || '';
        self.liveChatId = j.liveChatId || ''; self.pageToken = ''; self.historySkipped = false;
        self.seen = new Set(); self.seenOrder = [];
        self.msgCount = 0; self.lastMsgAt = 0;
        self._setStatus('connecting', 'Подключаюсь к чату YouTube…');
        self._firstPollOfficial(run);
      }
      function fail(err) {
        if (run !== self.runId || self.manualClose) return;
        self._fail(run, (err && err.message) || 'Не удалось найти трансляцию на YouTube');
      }
      if (!parsed.kind) {
        fail(ytErr('notfound', 'Не понял ссылку или ник YouTube. Вставь ссылку на трансляцию, @ник или ник канала'));
        return;
      }
      function fromVideo(videoId) {
        return ytApiGet('videos', { part: 'snippet,liveStreamingDetails', id: videoId }, key).then(function (j) {
          const it = j && j.items && j.items[0];
          if (!it) throw ytErr('notfound', 'Видео на YouTube не найдено — проверь ссылку');
          const sn = it.snippet || {};
          const chatId = it.liveStreamingDetails && it.liveStreamingDetails.activeLiveChatId;
          if (sn.liveBroadcastContent !== 'live' || !chatId) {
            throw ytErr('notfound', 'Это видео сейчас не в прямом эфире (или чат у него отключён)');
          }
          finish({ videoId: it.id, title: sn.title || '', channel: sn.channelTitle || '', liveChatId: chatId });
        });
      }
      function firstChannelId(j) {
        const it = j && j.items && j.items[0];
        return (it && it.id) || null;
      }
      function findChannelId() {
        if (parsed.kind === 'channel') return Promise.resolve(parsed.value);
        const v = parsed.value;
        function soft(p) {
          return p.catch(function (err) {
            if (err && (err.kind === 'key' || err.kind === 'quota' || err.kind === 'rate')) throw err;
            return null;
          });
        }
        return soft(ytApiGet('channels', { part: 'id', forHandle: '@' + v }, key).then(firstChannelId))
          .then(function (id) { return id || soft(ytApiGet('channels', { part: 'id', forUsername: v }, key).then(firstChannelId)); })
          .then(function (id) {
            if (id || parsed.kind !== 'name') return id;
            return ytApiGet('search', { part: 'snippet', type: 'channel', q: v, maxResults: 1 }, key).then(function (j) {
              const it = j && j.items && j.items[0];
              return (it && it.snippet && it.snippet.channelId) || (it && it.id && it.id.channelId) || null;
            });
          });
      }
      if (parsed.kind === 'video') { fromVideo(parsed.value).catch(fail); return; }
      findChannelId().then(function (channelId) {
        if (run !== self.runId || self.manualClose) return;
        if (!channelId) throw ytErr('notfound', 'Канал YouTube «' + parsed.value + '» не найден — проверь ник или ссылку');
        self._setStatus('connecting', 'Ищу прямой эфир на канале…');
        return ytApiGet('search', { part: 'snippet', channelId: channelId, eventType: 'live', type: 'video', maxResults: 5 }, key).then(function (j) {
          const items = (j && j.items) || [];
          const live = items.filter(function (it) { return it && it.id && it.id.videoId; })[0];
          if (!live) throw ytErr('notfound', 'На канале «' + parsed.value + '» сейчас нет прямого эфира');
          return fromVideo(live.id.videoId);
        });
      }).catch(fail);
    }

    _apiChat() {
      return ytApiGet('liveChat/messages', {
        liveChatId: this.liveChatId,
        part: 'snippet,authorDetails',
        maxResults: 200,
        pageToken: this.pageToken || '',
      }, this.apiKey);
    }
    _apiPollMs(j) {
      const ms = Number(j && j.pollingIntervalMillis) || 5000;
      return Math.min(10000, Math.max(2000, ms));
    }
    _firstPollOfficial(run) { this._pollOfficial(run); }
    _pollOfficial(run) {
      const self = this;
      this._apiChat().then(function (j) {
        if (run !== self.runId || self.manualClose) return;
        const first = !self.historySkipped;
        self.historySkipped = true;
        const items = (j && j.items) || [];
        for (const it of items) {
          if (!it || !it.id) continue;
          if (first || self.seen.has(it.id)) { self._remember(it.id); continue; }
          self._remember(it.id);
          self._deliverOfficial(it);
        }
        self.pageToken = (j && j.nextPageToken) || self.pageToken || '';
        self.pollMs = self._apiPollMs(j);
        self.retry = 0;
        if (self.status !== 'connected') { self.connectedAt = Date.now(); self._setStatus('connected', self._connectedInfo()); }
        self._schedule(run, self.pollMs);
      }).catch(function (err) { self._officialError(run, err); });
    }
    _deliverOfficial(it) {
      const sn = it.snippet || {}, ad = it.authorDetails || {};
      const raw = sn.displayMessage || (sn.textMessageDetails && sn.textMessageDetails.messageText) || '';
      const text = String(raw).replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim();
      if (!text) return;
      const nick = String(ad.displayName || 'зритель').slice(0, 40);
      const seed = ad.channelId || nick;
      const uid = String(seed).toLowerCase();
      this.msgCount++; this.lastMsgAt = Date.now();
      this.onActivity(this.msgCount);
      this.onMessage({
        login: 'yt:' + uid,
        display: nick,
        color: fallbackColor(seed),
        text: text.slice(0, 500),
        id: it.id,
        platform: 'yt',
      });
    }
    _officialError(run, err) {
      if (run !== this.runId || this.manualClose) return;
      const kind = err && err.kind;
      // квота, ключ, конец эфира — повторять бессмысленно, показываем понятную причину и останавливаемся
      if (kind === 'quota' || kind === 'key' || kind === 'ended' || kind === 'notfound') {
        this._fail(run, (err && err.message) || 'Ошибка чата YouTube'); return;
      }
      this.retry++;
      if (this.retry > 6) {
        this._fail(run, kind === 'rate' ? ((err && err.message) || 'Слишком много запросов к YouTube API') : 'Связь с чатом YouTube потеряна');
        return;
      }
      this._setStatus('connecting', kind === 'rate' && err && err.message ? err.message : 'Связь с чатом YouTube потеряна, переподключаюсь…');
      this._schedule(run, Math.min(2000 * this.retry, 8000));
    }

    _poll(run) {
      if (this.mode === 'official') { this._pollOfficial(run); return; }
      const self = this;
      this._post(run).then(function (j) {
        if (run !== self.runId || self.manualClose) return;
        const msgs = (j && j.messages) || [];
        for (const m of msgs) {
          if (!m || !m.text || !m.id) continue;
          if (self.seen.has(m.id)) continue;
          self._remember(m.id);
          const nick = String(m.author || 'зритель').slice(0, 40);
          const uid = String(m.channelId || nick).toLowerCase();
          self.msgCount++; self.lastMsgAt = Date.now();
          self.onActivity(self.msgCount);
          self.onMessage({
            login: 'yt:' + uid,
            display: nick,
            color: fallbackColor(m.channelId || nick),
            text: String(m.text).slice(0, 500),
            id: m.id,
            platform: 'yt',
          });
        }
        if (j && j.ended) { self._fail(run, j.error || 'Трансляция на YouTube завершилась'); return; }
        if (j && j.continuation) self.continuation = j.continuation;
        self.pollMs = Math.min(5000, Math.max(1500, Number(j && j.timeoutMs) || 5000));
        self.retry = 0;
        if (self.status !== 'connected') { self.connectedAt = Date.now(); self._setStatus('connected', self._connectedInfo()); }
        self._schedule(run, self.pollMs);
      }).catch(function (err) {
        if (run !== self.runId || self.manualClose) return;
        self.retry++;
        if (self.retry > 6) { self._fail(run, 'Связь с чатом YouTube потеряна'); return; }
        self._setStatus('connecting', 'Связь с чатом YouTube потеряна, переподключаюсь…');
        self._schedule(run, Math.min(2000 * self.retry, 8000));
      });
    }

    disconnect(silent) {
      this.manualClose = true;
      this._clearTimer();
      this.runId++;
      this.seen = new Set(); this.seenOrder = [];
      this.continuation = ''; this.msgCount = 0; this.lastMsgAt = 0;
      this.liveChatId = ''; this.pageToken = ''; this.historySkipped = false; this.apiKey = '';
      if (!silent) this._setStatus('disconnected', '');
    }
  }

  /* ---------- Kick (без ключей: канал и последние сообщения читаются напрямую) ---------- */
  function cleanKick(v) {
    return String(v == null ? '' : v).trim().toLowerCase()
      .replace(/^https?:\/\/(www\.|m\.)?kick\.com\//, '')
      .replace(/^(www\.|m\.)?kick\.com\//, '')
      .replace(/[?#].*$/, '')
      .split('/')[0]
      .replace(/^@/, '');
  }
  function kickText(content) {
    return String(content == null ? '' : content)
      .replace(/\[emote:\d+:([^\]]+)\]/g, ':$1:')
      .replace(/[\u0000-\u001f]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  class KickChat {
    constructor(handlers) {
      this.onMessage = handlers.onMessage || function () {};
      this.onStatus = handlers.onStatus || function () {};
      this.onActivity = handlers.onActivity || function () {};
      this.status = 'disconnected';
      this.manualClose = false;
      this.slug = '';
      this.channelId = 0;
      this.live = false;
      this.title = '';
      this.runId = 0;
      this.timer = null;
      this.retry = 0;
      this.pollMs = 3000;
      this.seen = new Set(); this.seenOrder = [];
      this.msgCount = 0; this.lastMsgAt = 0; this.connectedAt = 0;
    }

    _setStatus(status, info) {
      this.status = status;
      this.onStatus(status, info || '');
    }
    _clearTimer() { if (this.timer) { clearTimeout(this.timer); this.timer = null; } }
    _schedule(run, ms) {
      this._clearTimer();
      const self = this;
      this.timer = setTimeout(function () {
        self.timer = null;
        if (run !== self.runId || self.manualClose) return;
        self._poll(run);
      }, Math.max(200, ms));
    }
    _fail(run, msg) {
      if (run !== this.runId || this.manualClose) return;
      this._clearTimer();
      this.manualClose = true;
      this._setStatus('error', msg || 'Ошибка чата Kick');
    }
    _remember(id) {
      if (!id || this.seen.has(id)) return;
      this.seen.add(id); this.seenOrder.push(id);
      if (this.seenOrder.length > 3000) {
        for (let i = 0; i < 1500; i++) this.seen.delete(this.seenOrder[i]);
        this.seenOrder = this.seenOrder.slice(1500);
      }
    }
    _connectedInfo() { return 'Kick: ' + this.slug + (this.live ? '' : ' (не в эфире)'); }

    connect(channel) {
      const slug = cleanKick(channel);
      if (!slug || !/^[a-z0-9_][a-z0-9_-]{1,29}$/.test(slug)) {
        this._setStatus('error', 'Ник канала Kick — латиница, цифры, «_» и «-», от 2 до 30 символов');
        return false;
      }
      this.disconnect(true);
      this.manualClose = false;
      this.slug = slug;
      this.retry = 0;
      const run = ++this.runId;
      this._open(run);
      return true;
    }

    _open(run) {
      const self = this;
      this._setStatus('connecting', 'Ищу канал Kick «' + this.slug + '»…');
      fetchTimeout('https://kick.com/api/v2/channels/' + encodeURIComponent(this.slug), {
        headers: { 'Accept': 'application/json' }, cache: 'no-store',
      }, 12000).then(function (res) {
        if (run !== self.runId || self.manualClose) return null;
        if (res.status === 404) { const e = new Error('Канал Kick «' + self.slug + '» не найден'); e.final = true; throw e; }
        if (!res.ok) throw new Error('Kick ответил ' + res.status);
        return res.json();
      }).then(function (j) {
        if (!j || run !== self.runId || self.manualClose) return;
        if (!j.id) { self._fail(run, 'Не удалось получить данные канала Kick'); return; }
        self.channelId = j.id;
        const ls = j.livestream;
        self.live = !!(ls && ls.is_live);
        self.title = (ls && (ls.session_title || ls.title)) || '';
        self.seen = new Set(); self.seenOrder = [];
        self.msgCount = 0; self.lastMsgAt = 0;
        self._setStatus('connecting', 'Подключаюсь к чату Kick «' + self.slug + '»…');
        self._firstPoll(run);
      }).catch(function (err) {
        if (run !== self.runId || self.manualClose) return;
        self._fail(run, (err && err.message) || 'Не удалось подключиться к Kick');
      });
    }

    _getMessages(run) {
      const self = this;
      return fetchTimeout('https://kick.com/api/v2/channels/' + this.channelId + '/messages', {
        headers: { 'Accept': 'application/json' }, cache: 'no-store',
      }, 12000).then(function (res) {
        if (run !== self.runId) return null;
        if (!res.ok) throw new Error('Kick ответил ' + res.status);
        return res.json();
      });
    }

    _list(j) { return (j && j.data && Array.isArray(j.data.messages)) ? j.data.messages : []; }

    // Первая порция — история до подключения: запоминаем id и не показываем её в игре
    _firstPoll(run) {
      const self = this;
      this._getMessages(run).then(function (j) {
        if (run !== self.runId || self.manualClose) return;
        for (const m of self._list(j)) if (m && m.id) self._remember(String(m.id));
        self.retry = 0; self.connectedAt = Date.now();
        self._setStatus('connected', self._connectedInfo());
        self._schedule(run, self.pollMs);
      }).catch(function () {
        if (run !== self.runId || self.manualClose) return;
        self.retry++;
        if (self.retry > 5) { self._fail(run, 'Не удалось прочитать чат Kick «' + self.slug + '»'); return; }
        self._setStatus('connecting', 'Жду ответа от чата Kick…');
        self.timer = setTimeout(function () {
          self.timer = null;
          if (run !== self.runId || self.manualClose) return;
          self._firstPoll(run);
        }, Math.min(1500 * self.retry, 6000));
      });
    }

    _poll(run) {
      const self = this;
      this._getMessages(run).then(function (j) {
        if (run !== self.runId || self.manualClose) return;
        const list = self._list(j);
        const fresh = [];
        for (const m of list) {
          if (!m || !m.id) continue;
          const id = String(m.id);
          if (self.seen.has(id)) continue;
          self._remember(id);
          const text = kickText(m.content);
          if (!text) continue;
          fresh.push({ m: m, id: id, text: text });
        }
        // в ответе новые сообщения идут первыми — отправляем их в хронологическом порядке
        for (let k = fresh.length - 1; k >= 0; k--) {
          const m = fresh[k].m;
          const sender = m.sender || {};
          const login = String(sender.slug || sender.username || 'зритель').toLowerCase();
          const nick = String(sender.username || sender.slug || 'зритель').slice(0, 40);
          const c = sender.identity && /^#[0-9a-fA-F]{6}$/.test(sender.identity.color || '') ? sender.identity.color : fallbackColor(login);
          self.msgCount++; self.lastMsgAt = Date.now();
          self.onActivity(self.msgCount);
          self.onMessage({
            login: 'kick:' + login,
            display: nick,
            color: c,
            text: fresh[k].text.slice(0, 500),
            id: fresh[k].id,
            platform: 'kick',
          });
        }
        self.retry = 0;
        if (self.status !== 'connected') { self.connectedAt = Date.now(); self._setStatus('connected', self._connectedInfo()); }
        self._schedule(run, self.pollMs);
      }).catch(function () {
        if (run !== self.runId || self.manualClose) return;
        self.retry++;
        if (self.retry > 6) { self._fail(run, 'Связь с чатом Kick потеряна'); return; }
        self._setStatus('connecting', 'Связь с чатом Kick потеряна, переподключаюсь…');
        self._schedule(run, Math.min(2000 * self.retry, 8000));
      });
    }

    disconnect(silent) {
      this.manualClose = true;
      this._clearTimer();
      this.runId++;
      this.seen = new Set(); this.seenOrder = [];
      this.channelId = 0; this.msgCount = 0; this.lastMsgAt = 0;
      if (!silent) this._setStatus('disconnected', '');
    }
  }

  /* ---------- VK Видео Live (vkvideo.ru / live.vkvideo.ru; раньше VK Play Live) ----------
   * Без ключей и входа: прокси сайта (worker/index.js) читает публичный чат канала
   * через api.live.vkvideo.ru — браузер напрямую не может из-за CORS.
   * Ник канала — из ссылки live.vkvideo.ru/ник, vkplay.live/ник, vkvideo.ru/ник или просто ник. */
  function cleanVk(v) {
    return String(v == null ? '' : v).trim()
      .replace(/^https?:\/\/(www\.|m\.)?(live\.vkvideo\.ru|vkplay\.live|vkvideo\.ru|vk\.com)\//i, '')
      .replace(/^(www\.|m\.)?(live\.vkvideo\.ru|vkplay\.live|vkvideo\.ru)\//i, '')
      .replace(/[?#].*$/, '')
      .split('/')[0]
      .replace(/^@/, '')
      .trim().toLowerCase();
  }

  class VKChat {
    constructor(handlers) {
      this.onMessage = handlers.onMessage || function () {};
      this.onStatus = handlers.onStatus || function () {};
      this.onActivity = handlers.onActivity || function () {};
      this.status = 'disconnected';
      this.manualClose = false;
      this.slug = '';
      this.nick = '';
      this.live = false;
      this.runId = 0;
      this.timer = null;
      this.retry = 0;
      this.pollMs = 2500;
      this.seen = new Set(); this.seenOrder = [];
      this.msgCount = 0; this.lastMsgAt = 0; this.connectedAt = 0;
    }

    _setStatus(status, info) {
      this.status = status;
      this.onStatus(status, info || '');
    }
    _clearTimer() { if (this.timer) { clearTimeout(this.timer); this.timer = null; } }
    _schedule(run, ms) {
      this._clearTimer();
      const self = this;
      this.timer = setTimeout(function () {
        self.timer = null;
        if (run !== self.runId || self.manualClose) return;
        self._poll(run);
      }, Math.max(200, ms));
    }
    _fail(run, msg) {
      if (run !== this.runId || this.manualClose) return;
      this._clearTimer();
      this.manualClose = true;
      this._setStatus('error', msg || 'Ошибка чата VK');
    }
    _remember(id) {
      if (!id || this.seen.has(id)) return;
      this.seen.add(id); this.seenOrder.push(id);
      if (this.seenOrder.length > 3000) {
        for (let i = 0; i < 1500; i++) this.seen.delete(this.seenOrder[i]);
        this.seenOrder = this.seenOrder.slice(1500);
      }
    }
    _connectedInfo() { return 'VK: ' + (this.nick || this.slug) + (this.live ? '' : ' (не в эфире)'); }

    connect(channel) {
      const raw = String(channel == null ? '' : channel).trim();
      if (!raw) { this._setStatus('error', 'Впиши ник канала VK Видео Live или ссылку live.vkvideo.ru/ник'); return false; }
      const slug = cleanVk(raw);
      if (!slug || !/^[a-z0-9_.-]{3,60}$/.test(slug)) {
        this._setStatus('error', 'Ник канала VK — латиница, цифры, «_», «-» и «.», от 3 до 60 символов');
        return false;
      }
      this.disconnect(true);
      this.manualClose = false;
      this.slug = slug;
      this.nick = '';
      this.live = false;
      this.retry = 0;
      const run = ++this.runId;
      this._open(run);
      return true;
    }

    _open(run) {
      const self = this;
      this._setStatus('connecting', 'Ищу канал VK «' + this.slug + '»…');
      proxyJson('/vk/resolve?input=' + encodeURIComponent(this.slug), { method: 'GET', cache: 'no-store' }).then(function (j) {
        if (run !== self.runId || self.manualClose) return;
        if (!j || !j.channel) { self._fail(run, (j && j.error) || 'Канал VK «' + self.slug + '» не найден'); return; }
        if (j.hasChat === false) { self._fail(run, 'У канала VK «' + (j.nick || self.slug) + '» нет чата'); return; }
        self.slug = j.channel;
        self.nick = j.nick || j.channel;
        self.live = !!j.live;
        self.seen = new Set(); self.seenOrder = [];
        self.msgCount = 0; self.lastMsgAt = 0;
        self._setStatus('connecting', 'Подключаюсь к чату VK «' + self.slug + '»…');
        self._firstPoll(run);
      }).catch(function (err) {
        if (run !== self.runId || self.manualClose) return;
        self._fail(run, (err && err.message) || 'Не удалось подключиться к VK Видео Live');
      });
    }

    _getMessages(run) {
      const self = this;
      return proxyJson('/vk/chat?channel=' + encodeURIComponent(this.slug), { method: 'GET', cache: 'no-store' }).then(function (j) {
        if (run !== self.runId) return null;
        return j;
      });
    }

    _list(j) { return (j && Array.isArray(j.messages)) ? j.messages : []; }

    // Первая порция — история до подключения: запоминаем id и не показываем её в игре
    _firstPoll(run) {
      const self = this;
      this._getMessages(run).then(function (j) {
        if (run !== self.runId || self.manualClose || j === null) return;
        for (const m of self._list(j)) if (m && m.id != null) self._remember(String(m.id));
        self.retry = 0; self.connectedAt = Date.now();
        self._setStatus('connected', self._connectedInfo());
        self._schedule(run, self.pollMs);
      }).catch(function () {
        if (run !== self.runId || self.manualClose) return;
        self.retry++;
        if (self.retry > 5) { self._fail(run, 'Не удалось прочитать чат VK «' + self.slug + '»'); return; }
        self._setStatus('connecting', 'Жду ответа от чата VK…');
        self.timer = setTimeout(function () {
          self.timer = null;
          if (run !== self.runId || self.manualClose) return;
          self._firstPoll(run);
        }, Math.min(1500 * self.retry, 6000));
      });
    }

    _poll(run) {
      const self = this;
      this._getMessages(run).then(function (j) {
        if (run !== self.runId || self.manualClose || j === null) return;
        const list = self._list(j);
        const fresh = [];
        for (const m of list) {
          if (!m || m.id == null) continue;
          const id = String(m.id);
          if (self.seen.has(id)) continue;
          self._remember(id);
          const text = String(m.text == null ? '' : m.text).replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim();
          if (!text) continue;
          fresh.push({ m: m, id: id, text: text });
        }
        // в ответе новые сообщения идут первыми — отправляем их в хронологическом порядке
        for (let k = fresh.length - 1; k >= 0; k--) {
          const m = fresh[k].m;
          const nick = String(m.nick || 'зритель').replace(/\s+/g, ' ').trim().slice(0, 40) || 'зритель';
          const login = nick.toLowerCase();
          self.msgCount++; self.lastMsgAt = Date.now();
          self.onActivity(self.msgCount);
          self.onMessage({
            login: 'vk:' + login,
            display: nick,
            color: fallbackColor(login),
            text: fresh[k].text.slice(0, 500),
            id: fresh[k].id,
            platform: 'vk',
          });
        }
        self.retry = 0;
        if (self.status !== 'connected') { self.connectedAt = Date.now(); self._setStatus('connected', self._connectedInfo()); }
        self._schedule(run, self.pollMs);
      }).catch(function () {
        if (run !== self.runId || self.manualClose) return;
        self.retry++;
        if (self.retry > 6) { self._fail(run, 'Связь с чатом VK потеряна'); return; }
        self._setStatus('connecting', 'Связь с чатом VK потеряна, переподключаюсь…');
        self._schedule(run, Math.min(2000 * self.retry, 8000));
      });
    }

    disconnect(silent) {
      this.manualClose = true;
      this._clearTimer();
      this.runId++;
      this.seen = new Set(); this.seenOrder = [];
      this.nick = ''; this.live = false; this.msgCount = 0; this.lastMsgAt = 0;
      if (!silent) this._setStatus('disconnected', '');
    }
  }

  window.ChatKit = {
    TwitchChat: TwitchChat,
    YouTubeChat: YouTubeChat,
    KickChat: KickChat,
    VKChat: VKChat,
    DEMO_USERS: DEMO_USERS,
    DEMO_CHATTER: DEMO_CHATTER,
    fallbackColor: fallbackColor,
    cleanChannel: cleanChannel,
    cleanKick: cleanKick,
    cleanVk: cleanVk,
    ytParseInput: ytParseInput,
    setProxyBases: setProxyBases,
    DEFAULT_PROXY_BASES: DEFAULT_PROXY_BASES,
  };
})();
