/* Чтение чата Twitch (анонимный IRC через WebSocket) + данные для демо-чата */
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
      this.onMessage({ login: login, display: display, color: color, text: text, id: tags.id || '' });
    }
  }

  window.ChatKit = {
    TwitchChat: TwitchChat,
    DEMO_USERS: DEMO_USERS,
    DEMO_CHATTER: DEMO_CHATTER,
    fallbackColor: fallbackColor,
    cleanChannel: cleanChannel,
  };
})();
