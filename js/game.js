/* Чаёвня — логика игры: команды чата, рецепт, очки, анимации, интерфейс */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const { STATION } = Art;
  const ChatKit = window.ChatKit;

  /* ---------- параметры и настройки ---------- */
  const params = new URLSearchParams(location.search);
  const TIME_SCALE = Math.min(50, Math.max(0.05, parseFloat(params.get('fast')) || 1));
  const AIR_SPEED = Math.min(TIME_SCALE, 3);
  const SKINS = Art.SKINS;
  const OUTFIT_STYLES = Art.OUTFIT_STYLES || [{ key: 'dress', name: 'Платье с фартуком' }];
  const ZONE_MODES = ['wall', 'fog', 'pixels', 'dome', 'rain', 'warn', 'off'];
  const ZONE_RAMP_K = 0.22;            // доля времени зоны в конце, когда она «накрывает» кухню
  // Пыльная буря (как на Мирамаре): периодическое ненастье, не связанное ни с таймером зоны, ни с её вариантом.
  // Буря выбивает окно; пока она идёт, вся работа стоит (включая уже начатую: таймеры чайника и настоя
  // замирают), а команды не выполняются — работает только «!штора». Каждое «!штора» задёргивает ткань
  // чуть дальше; три сообщения — штора закрыта, буря осталась за окном. Закрытая штора висит ещё 10 секунд
  // и плавно открывается. Не успели — буря проходит сама, но кухня простояла, а таймер большой зоны тикал.
  // Всё расписание (первая буря, пауза, длительность, сколько раз !штора, сколько держится штора,
  // длительность радио) настраивается в настройках: prefs.stormFirst / stormGap / stormSec /
  // stormNeed / curtainHold / radioSec, включение бури — prefs.stormOn.
  const CURTAIN_OPEN = 1.6;            // столько секунд штора плавно открывается в конце
  const CURTAIN_CLOSE = 0.32;          // столько секунд штора доезжает до конца после последнего «!штора»
  const CURTAIN_STEP = 0.5;            // столько секунд занимает один шаг шторы (1/3 → 2/3 → 3/3)
  const smooth01 = function (x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };   // мягкое начало и конец
  const STORM_PTS = 10;                // за каждое «!штору»: сколько кто задёрнул, столько раз и +10
  const STORM_TS = function () { return Math.min(TIME_SCALE, 20); };
  // ночью за окном Викенди — снежная буря (белая), днём на закате Мирамара — пыльная (песочная)
  function snowStorm() { return skyView().mode === 'night'; }
  function stormName() { return snowStorm() ? 'Снежная буря' : 'Пыльная буря'; }
  function stormNameLow() { return snowStorm() ? 'снежная буря' : 'буря'; }
  function stormNameDat() { return snowStorm() ? 'снежной бури' : 'бури'; }
  function stormLife() { return Math.max(1.5, prefs.stormSec / STORM_TS()); }
  function stormFirst() { return prefs.stormFirst / STORM_TS(); }
  function stormGap() { return prefs.stormGap / STORM_TS(); }
  function curtainHold() { return prefs.curtainHold; }
  // Радио (доп. задание «Включить радио»): пока играет музыка, героиня работает и двигается быстрее
  const RADIO_SP = 1.3;
  function radioLife() { return prefs.radioSec; }
  function radioOn() { return now < state.radioUntil; }
  const HAIR_STYLES = [
    { key: 'long', name: 'Длинные' }, { key: 'twin', name: 'Хвостики' }, { key: 'bob', name: 'Каре' }, { key: 'bun', name: 'Пучок' },
  ];
  const AIRDROP_SPOTS = [166, 288, 462];

  const STEP_PTS = 10, EXTRA_PTS = 5, SERVE_PTS = 20, BONUS_PTS = 20, TEAM_PTS = 5, TEAM_BONUS = 10;

  // Бафы от аирдропа: до трёх одинаковых подряд, каждый следующий поднимает множитель.
  const BUFF_MAX = 3;
  const BUFF_KEYS = ['energy', 'medkit', 'chicken', 'pan'];
  const ENERGY_MUL = [1, 1.2, 1.4, 1.65];   // скорость кипения и настоя
  const HEAL_MUL = [1, 1.2, 1.4, 1.65];     // скорость движений и действий героини
  const CHICKEN_MUL = [1, 1.2, 1.4, 1.6];   // множитель очков
  // Бафы от энергетика / аптечки / курочки теперь действуют ограниченное время (prefs.buffSec, по умолчанию 45 сек)
  // и стакаются: каждый следующий лут добавляет ещё один уровень-таймер (1 шт. — ×1.2, 2 — ×1.4, 3 — максимум).
  // Когда таймер верхнего уровня истекает, множитель опускается на ступеньку ниже. Сковородка сама не тратится:
  // она лежит в рюкзаке (state.stock.pan), пока чат не напишет «!сковорода» — тогда она сразу же добавляет время
  // к таймеру синей зоны (+25% от времени зоны из настроек), но не выше самого этого максимума.
  const TIMED_BUFFS = ['energy', 'medkit', 'chicken'];
  const PAN_BONUS_K = 0.25;   // сколько от времени зоны (prefs.zoneSec) добавляет одна сковородка по «!сковорода»
  function buffSec() { return Math.max(5, Math.min(300, Number(prefs.buffSec) || DEFAULTS.buffSec)); }
  function timedBuffLeft(key) {
    const arr = (state.buffUntil && state.buffUntil[key]) || [];
    let best = 0;
    for (let i = 0; i < arr.length; i++) if (arr[i] > now && (best === 0 || arr[i] < best)) best = arr[i];
    return best ? Math.ceil(best - now) : 0;
  }
  function updateBuffs() {
    const s = state;
    if (!s.buffUntil) return;
    TIMED_BUFFS.forEach(function (k) {
      const arr = s.buffUntil[k] || [];
      const alive = arr.filter(function (t) { return t > now; });
      if (alive.length !== arr.length) s.buffUntil[k] = alive;
      const lvl = Math.min(BUFF_MAX, alive.length);
      if (s.buffs[k] !== lvl) s.buffs[k] = lvl;
    });
  }

  // Настройки сохраняются в localStorage (ключ chaevnya.prefs). Таблица игроков не сохраняется.
  const DEFAULTS = {
    channel: '', ytChannel: '', ytMode: 'unofficial', ytApiKey: '', kickChannel: '', vkChannel: '', neonTitle: '', chatProxy: '',
    girlName: 'Тяпа', demo: true, sound: true, feed: true,
    boilSec: 90, brewSec: 55, presentSec: 9,
    zoneMode: 'wall', zoneSec: 240,
    airDelayMin: 14, airDelayMax: 20, airFall: 4.2, airLife: 28,
    lootMin: 2, lootMax: 3, buffSec: 45,
    hairStyle: 'long', hairColor: 'pink', eyeColor: 'violet', neonColor: 'pink', outfitStyle: 'dress', outfitColor: 'blue',
    skyMode: 'auto',   // что видно за окном: auto (по часам) | sunset (закат Мирамара) | night (ночь)
    stormOn: true, stormFirst: 30, stormGap: 50, stormSec: 22, stormNeed: 3, curtainHold: 10,
    stormEndless: false,   // буря не стихает сама: ждёт, пока чат задёрнет штору (!штора)
    radioSec: 20,
    testBar: false,    // компактное поле теста над бегущей строкой (для проверки; в OBS выключено)
  };
  const SKY_MODES = ['auto', 'sunset', 'night'];
  const LIMITS = {
    boilSec: [10, 600], brewSec: [5, 600], presentSec: [2, 30], zoneSec: [10, 1800],
    airDelayMin: [3, 180], airDelayMax: [3, 180], airFall: [1, 20], airLife: [5, 180],
    lootMin: [1, 6], lootMax: [1, 6], buffSec: [5, 300],
    stormFirst: [3, 900], stormGap: [3, 900], stormSec: [3, 300], stormNeed: [1, 9], curtainHold: [0, 120],
    radioSec: [3, 300],
  };
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  function num(v, d) { v = parseFloat(v); return isFinite(v) ? v : d; }
  let prefs = Object.assign({}, DEFAULTS);
  try { Object.assign(prefs, JSON.parse(localStorage.getItem('chaevnya.prefs') || '{}')); } catch (e) { /* ignore */ }
  if (params.has('channel')) prefs.channel = params.get('channel');
  if (params.has('yt')) prefs.ytChannel = params.get('yt');
  if (params.has('ytmode')) prefs.ytMode = params.get('ytmode');
  if (params.has('ytkey')) prefs.ytApiKey = params.get('ytkey');
  if (params.has('kick')) prefs.kickChannel = params.get('kick');
  if (params.has('vk')) prefs.vkChannel = params.get('vk');
  if (params.has('neon')) prefs.neonTitle = params.get('neon');
  if (params.has('proxy')) prefs.chatProxy = params.get('proxy');
  if (params.has('demo')) prefs.demo = !/^(0|false|off)$/i.test(params.get('demo'));
  if (params.has('sound')) prefs.sound = !/^(0|false|off)$/i.test(params.get('sound'));
  if (params.has('feed')) prefs.feed = !/^(0|false|off)$/i.test(params.get('feed'));
  if (params.has('test')) prefs.testBar = !/^(0|false|off)$/i.test(params.get('test'));
  function flag(v, d) { return v === undefined || v === null ? d : !(v === false || v === 0 || /^(0|false|off|no)$/i.test(String(v))); }
  function swapIfNeeded(a, b) { if (prefs[a] > prefs[b]) { const t = prefs[a]; prefs[a] = prefs[b]; prefs[b] = t; } }
  // старые/битые сохранения не должны ломать игру
  function sanitizePrefs() {
    Object.keys(LIMITS).forEach(function (k) {
      if (k === 'airFall') return; // дробное значение, обрабатывается ниже
      const lim = LIMITS[k];
      prefs[k] = clamp(Math.round(num(prefs[k], DEFAULTS[k])), lim[0], lim[1]);
    });
    prefs.airFall = Math.round(clamp(num(prefs.airFall, DEFAULTS.airFall), LIMITS.airFall[0], LIMITS.airFall[1]) * 10) / 10;
    swapIfNeeded('lootMin', 'lootMax'); swapIfNeeded('airDelayMin', 'airDelayMax');
    if (prefs.zoneMode === 'ring' || prefs.zoneMode === 'storm') prefs.zoneMode = 'wall'; // старые режимы
    if (ZONE_MODES.indexOf(prefs.zoneMode) < 0) prefs.zoneMode = DEFAULTS.zoneMode;
    if (SKY_MODES.indexOf(prefs.skyMode) < 0) prefs.skyMode = DEFAULTS.skyMode;
    prefs.stormOn = flag(prefs.stormOn, DEFAULTS.stormOn);
    prefs.stormEndless = flag(prefs.stormEndless, DEFAULTS.stormEndless);
    prefs.testBar = flag(prefs.testBar, DEFAULTS.testBar);
    if (!HAIR_STYLES.some(function (s) { return s.key === prefs.hairStyle; })) prefs.hairStyle = DEFAULTS.hairStyle;
    if (!SKINS.hair[prefs.hairColor]) prefs.hairColor = DEFAULTS.hairColor;
    if (!SKINS.eyes[prefs.eyeColor]) prefs.eyeColor = DEFAULTS.eyeColor;
    if (!SKINS.neon || !SKINS.neon[prefs.neonColor]) prefs.neonColor = DEFAULTS.neonColor;
    if (!OUTFIT_STYLES.some(function (s) { return s.key === prefs.outfitStyle; })) prefs.outfitStyle = DEFAULTS.outfitStyle;
    if (!SKINS.outfits || !SKINS.outfits[prefs.outfitColor]) prefs.outfitColor = DEFAULTS.outfitColor;
    prefs.girlName = String(prefs.girlName == null ? '' : prefs.girlName).replace(/\s+/g, ' ').trim().slice(0, 16) || DEFAULTS.girlName;
    prefs.channel = String(prefs.channel == null ? '' : prefs.channel).trim().slice(0, 30);
    prefs.ytChannel = String(prefs.ytChannel == null ? '' : prefs.ytChannel).trim().slice(0, 200);
    // режим YouTube: официальный (Data API v3 по ключу) или неофициальный (без ключа, как раньше)
    prefs.ytMode = String(prefs.ytMode || '').toLowerCase() === 'official' ? 'official' : 'unofficial';
    prefs.ytApiKey = String(prefs.ytApiKey == null ? '' : prefs.ytApiKey).trim().slice(0, 200);
    prefs.kickChannel = String(prefs.kickChannel == null ? '' : prefs.kickChannel).trim().slice(0, 80);
    prefs.vkChannel = String(prefs.vkChannel == null ? '' : prefs.vkChannel).trim().slice(0, 200);
    // заголовок неоновой вывески — отдельная настройка (раньше на вывеске горел ник канала Twitch)
    prefs.neonTitle = String(prefs.neonTitle == null ? '' : prefs.neonTitle).replace(/\s+/g, ' ').trim().slice(0, 24);
    prefs.chatProxy = String(prefs.chatProxy == null ? '' : prefs.chatProxy).trim().slice(0, 200);
    prefs.demo = !!prefs.demo; prefs.sound = !!prefs.sound; prefs.feed = !!prefs.feed;
  }
  sanitizePrefs();
  function savePrefs() { try { localStorage.setItem('chaevnya.prefs', JSON.stringify(prefs)); } catch (e) { /* ignore */ } }
  // имя героини (можно переименовать в настройках) и подстановка {g} в текстах
  const G = () => prefs.girlName || DEFAULTS.girlName;
  const T = (text) => String(text == null ? '' : text).replace(/\{g\}/g, G());
  const fmtMul = (m) => String(Math.round(m * 100) / 100);   // 1.2 / 1.4 / 1.65 / 1.6

  // эффективные длительности: настройки (в секундах) с учётом ?fast=N
  const effBoil = () => prefs.boilSec / TIME_SCALE;
  const effBrew = () => prefs.brewSec / TIME_SCALE;
  const effPresent = () => Math.max(1.2, prefs.presentSec / Math.min(TIME_SCALE, 4));
  const effZone = () => prefs.zoneMode === 'off' ? Infinity : prefs.zoneSec / Math.min(TIME_SCALE, 20);
  const effAirDelay = () => rand(prefs.airDelayMin, prefs.airDelayMax) / AIR_SPEED;
  const effAirFall = () => prefs.airFall / AIR_SPEED;
  const effAirLife = () => prefs.airLife / AIR_SPEED;
  const effLootCount = () => { const a = Math.min(prefs.lootMin, prefs.lootMax), b = Math.max(prefs.lootMin, prefs.lootMax); return a + Math.floor(Math.random() * (b - a + 1)); };

  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const BANG = '<b class="bang">!</b>';
  const fmt = (s) => esc(s).replace(/!/g, BANG);
  const rand = (a, b) => a + Math.random() * (b - a);

  /* ---------- команды ---------- */
  const EXTRAS = [
    { key: 'sugar', cmd: '!сахар', label: 'сахар', maxHint: 'Три ложки сахара — максимум! А то слипнется~', aliases: ['сахар', 'сахара', 'сахару', 'sugar', 'подсласти', 'сладко'] },
    { key: 'milk', cmd: '!молоко', label: 'молоко', maxHint: 'Молока больше трёх порций не влезет — чашка не резиновая~', aliases: ['молоко', 'молока', 'milk', 'молочка'] },
    { key: 'lemon', cmd: '!лимон', label: 'лимон', maxHint: 'Три лимона — максимум! Кисло же~', aliases: ['лимон', 'лимона', 'lemon', 'лимончик'] },
    { key: 'mint', cmd: '!мята', label: 'мята', maxHint: 'Три веточки мяты — максимум!', aliases: ['мята', 'мяты', 'мяту', 'mint'] },
    { key: 'raspberry', cmd: '!малина', label: 'малина', maxHint: 'Три горсти малины — максимум!', aliases: ['малина', 'малины', 'малину', 'малинка', 'raspberry', 'rasp'] },
  ];
  const EXTRA_BY_KEY = {};
  EXTRAS.forEach((e) => { EXTRA_BY_KEY[e.key] = e; });
  // Добавки — счётчики: любую можно добавлять до трёх раз. В рецепте чая указано, сколько нужно (need);
  // всё сверх нужного — «перебор»: чай испорчен, а тот, кто переборщил, не получает очки за шаг
  // и платит штраф. В карточке чая у каждой добавки видно «сколько/сколько нужно» (например 2/1).
  const EXTRA_MAX = 3, OVER_FINE = 10;
  const EXTRA_NAMES = {};   // именительный падеж для ленты и подсказок
  EXTRAS.forEach(function (e) { EXTRA_NAMES[e.key] = e.key === 'sugar' ? 'сахар' : e.key === 'milk' ? 'молоко' : e.key === 'lemon' ? 'лимон' : e.key === 'mint' ? 'мята' : 'малина'; });
  function needOf(req, key) { const v = req[key]; return typeof v === 'number' ? v : (v ? 1 : 0); }
  function capFirst(t) { return t.charAt(0).toUpperCase() + t.slice(1); }

  // Доп. задания на чай: необязательные. Пока чайник греется или настаивается чай,
  // можно размяться и заработать бонусные очки. Каждое — один раз за варку,
  // в карточке показываются 5 случайных из списка.
  const BONUS_PICK = 5;
  const BONUS_TASKS = [
    { key: 'window', cmd: '!окно', label: 'Проветрить кухню', pts: 8, x: 212, time: 2.0, pose: 'reach', fx: 'wind',
      line: ['Открыла окошко — пусть будет свежо~', 'Проветрила! Чувствуете, как повеяло?'],
      aliases: ['окно', 'проветрить', 'проветри', 'форточка', 'window'] },
    { key: 'wipe', cmd: '!стол', label: 'Протереть стол', pts: 8, x: 334, time: 2.2, pose: 'stir', fx: 'wipe',
      line: ['Раз-два — и стол блестит!', 'Протёрла стойку, красота~'],
      aliases: ['стол', 'протереть', 'вытереть', 'протри', 'wipe'] },
    { key: 'cactus', cmd: '!кактус', label: 'Полить кактус', pts: 8, x: 452, time: 2.0, pose: 'reach', fx: 'water',
      line: ['Кактус, пей~ Ты же не колючий, правда?', 'Полила кактус! Он кажется доволен~'],
      aliases: ['кактус', 'полить', 'полила', 'cactus'] },
    { key: 'stretch', cmd: '!разминка', label: 'Разминка', pts: 8, x: null, time: 2.0, pose: 'dance', fx: 'stars',
      line: ['Разминка! Руки выше, хвостик ровнее~', 'Потянулись! Пока чайник греется — самое то~'],
      aliases: ['разминка', 'зарядка', 'потянуться', 'stretch'] },
    { key: 'hands', cmd: '!руки', label: 'Помыть руки', pts: 8, x: 186, time: 2.0, pose: 'fill', fx: 'sudsy',
      line: ['Чистые руки — залог вкусного чая!', 'Помыла руки, теперь всё по-гигиенически~'],
      aliases: ['руки', 'помыть', 'помыться', 'умыться', 'wash'] },
    { key: 'warm', cmd: '!греться', label: 'Погреться у плиты', pts: 8, x: 244, time: 2.0, pose: 'reach', fx: 'warm',
      line: ['Ох, как тепло от плиты~', 'Грею ладошки, пока вода греется!'],
      aliases: ['греться', 'согреться', 'тепло', 'погреться', 'warm'] },
    { key: 'radio', cmd: '!радио', label: 'Включить радио', pts: 8, x: 376, time: 2.0, pose: 'reach', fx: 'notes',
      line: ['Радио включено! Ловите волну «Чайный ФМ»~', 'Ля-ля-ля! Радио играет — и работается веселее~'],
      aliases: ['радио', 'музыка', 'приёмник', 'приемник', 'radio', 'music'] },
    { key: 'song', cmd: '!песенка', label: 'Спеть песенку', pts: 8, x: null, time: 2.4, pose: 'dance', fx: 'notes',
      line: ['Ля-ля-ля~ Чайная песенка!', 'Пою про чай и тёплый вечер~'],
      aliases: ['песенка', 'песня', 'спой', 'song'] },
    { key: 'smile', cmd: '!улыбка', label: 'Улыбнуться чату', pts: 8, x: null, time: 1.8, pose: 'blush', fx: 'hearts',
      line: ['Улыбнитесь! Так теплее~', 'Ловите улыбку, чат! ♥'],
      aliases: ['улыбка', 'улыбнись', 'smile'] },
  ];
  const TASK_BY_KEY = {};
  BONUS_TASKS.forEach(function (t) { TASK_BY_KEY['bonus:' + t.key] = t; });

  const ALIASES = {};
  function addAliases(key, list) { list.forEach((a) => { ALIASES[a] = key; }); }
  addAliases('water', ['вода', 'воды', 'воду', 'водичка', 'набрать', 'набери', 'water']);
  addAliases('boil', ['плита', 'плиту', 'вскипятить', 'кипятить', 'нагреть', 'boil', 'stove', 'огонь']);
  addAliases('cup', ['чашка', 'чашку', 'кружка', 'кружку', 'cup', 'mug']);
  addAliases('tea', ['заварка', 'заварку', 'заварки', 'чайный', 'листья', 'tea', 'leaves']);
  addAliases('pour', ['налить', 'залить', 'залей', 'pour']);
  addAliases('stir', ['мешать', 'размешать', 'помешать', 'stir']);
  addAliases('serve', ['чай', 'чаек', 'чаёк', 'подать', 'подача', 'готово', 'serve', 'tea-time']);
  addAliases('dance', ['танец', 'танцевать', 'станцуй', 'dance', 'плясать']);
  addAliases('pet', ['погладить', 'обнять', 'обнимашки', 'pet', 'hug', 'гладить']);
  addAliases('loot', ['лут', 'лутнуть', 'аирдроп', 'аирдропа', 'аирдропнуть', 'дроп', 'забрать', 'посылка', 'посылку', 'ящик', 'loot', 'airdrop']);
  addAliases('curtain', ['штора', 'штору', 'шторы', 'шторка', 'шторку', 'шторкой', 'занавес', 'занавеску', 'занавесь', 'закрой', 'закройте', 'закрыть', 'закрывай', 'curtain', 'curtains']);
  addAliases('pan', ['сковорода', 'сковородка', 'сковороду', 'сковородку', 'сковороды', 'сковородки', 'сковородой', 'сковородкой', 'сковородочка', 'pan']);
  EXTRAS.forEach((e) => e.aliases.forEach((a) => { ALIASES[a] = e.key; }));
  BONUS_TASKS.forEach(function (t) { t.aliases.forEach(function (a) { ALIASES[a] = 'bonus:' + t.key; }); });

  const ORDERS = [
    { name: 'Чай «Эрангель»', req: {} },
    { name: 'Чай с сахаром', req: { sugar: 1 } },
    { name: 'Чай «Пекадо»', req: { sugar: 2 } },
    { name: 'Чай по-английски', req: { milk: true } },
    { name: 'Чай «Мирамар»', req: { lemon: true } },
    { name: 'Малиновый чай', req: { raspberry: true } },
    { name: 'Мятный чай', req: { mint: true } },
    { name: 'Молоко и сахар', req: { milk: true, sugar: 1 } },
    { name: 'Лимон с сахаром', req: { lemon: true, sugar: 1 } },
    { name: 'Чай «Санок»', req: { raspberry: true, mint: true } },
  ];

  const LOOTS = [
    { key: 'helmet', name: 'шлем 3 уровня', pts: 10, note: 'Теперь {g} в шлеме — голове не страшно' },
    { key: 'pan', name: 'сковородка', pts: 15, note: 'В рюкзаке: !сковорода — +время зоне' },
    { key: 'energy', name: 'энергетик', pts: 10, note: 'Баф на время: кипение и настой ×1.2…×1.65, стакается' },
    { key: 'chicken', name: 'курочка', pts: 20, note: 'Баф на время: очки за команды ×1.2…×1.6, стакается' },
    { key: 'medkit', name: 'аптечка', pts: 15, note: 'Баф на время: движения и работа ×1.2…×1.65, стакается' },
  ];

  function orderSub(order) {
    const r = order.req, parts = [];
    EXTRAS.forEach((e) => { const n = needOf(r, e.key); if (n > 0) parts.push(e.label + (n > 1 ? ' ×' + n : '')); });
    return parts.length ? 'добавки: ' + parts.join(', ') : 'без добавок — просто хорошо';
  }

  function orderKeys(order) {
    const r = order.req, keys = [];
    EXTRAS.forEach((e) => { if (needOf(r, e.key) > 0) keys.push(e.key); });
    return keys;
  }

  /* ---------- состояние раунда ---------- */
  function makeState(order) {
    return {
      order: order, kettleWater: false, kettleOnStove: false, boilStart: 0, boilEnd: 0, boiled: false,
      cupReady: false, teaLeaves: false, pourReq: false, poured: false, brewStart: 0, brewEnd: 0, brewed: false,
      sugar: 0, milk: 0, lemon: 0, mint: 0, raspberry: 0, stirred: false, stirStart: 0, stirEnd: 0, stirDone: false, served: false,
      serveResult: null, helpers: new Map(), zoneEnd: now + effZone(), zoneWarned: false, helmet: false,
      storm: null, stormNextAt: now + stormFirst(),   // пыльная буря (со своим расписанием)
      curtainUntil: 0,                               // до какого времени штора закрыта (держится 10 с и плавно уезжает)
      curtainCloseFrom: 0,                           // с какой ширины штора доезжает до конца после бури
      radioUntil: 0,                                 // до какого времени играет радио (баф скорости)
      buffs: { energy: 0, medkit: 0, chicken: 0, pan: 0 },          // активные уровни/заряды (energy/medkit/chicken считаются из buffUntil)
      buffUntil: { energy: [], medkit: [], chicken: [] },           // до какого времени действует каждый уровень-таймер бафа
      stock: { pan: 0 },                                            // что лежит в рюкзаке и ждёт команды (сковородка)
    };
  }
  function makeView() {
    return {
      kettleSink: false, kettleOnStove: false, burner: false, kettleAtCup: false,
      cup: false, leaves: false, poured: false, sugar: 0, milk: 0, lemon: 0, mint: 0, raspberry: 0,
      cupHeld: false, cupOnTray: false,
    };
  }
  function pickOrder(prev) {
    let o = pick(ORDERS);
    for (let i = 0; i < 6 && prev && o.name === prev.name; i++) o = pick(ORDERS);
    return Object.assign({}, o);
  }

  let now = performance.now() / 1000;
  let roundNo = 1;
  let state = makeState(pickOrder(null));
  let v = makeView();
  let phase = 'play'; // play | serving | present | zoneout
  let presentEnd = 0;
  let zoneOutEnd = 0;
  let nextChatterAt = now + 20;
  let funCooldownUntil = 0;
  let confettiDone = false;
  let bonusTasks = [];                 // выбранные доп. задания текущей варки: {key, done, by}
  let bonusFx = { kind: '', until: 0 }; // эффект-частицы выполняемого доп. задания
  function pickBonusTasks() {
    const pool = BONUS_TASKS.slice();
    bonusTasks = [];
    for (let i = 0; i < BONUS_PICK && pool.length; i++) bonusTasks.push({ key: pool.splice(Math.floor(Math.random() * pool.length), 1)[0].key, done: false, by: '', removeAt: 0, removing: false });
  }
  pickBonusTasks();

  const scores = new Map();      // login -> {display, color, points}
  const userLast = new Map();    // login -> last command time
  const feed = [];
  const particles = [];

  const girl = {
    x: 310, dir: 1, pose: 'idle', poseT: 0, action: null, queue: [],
    blinkAt: now + 3, blinkUntil: 0, blink: false, happy: false, blushStrong: false, mouthOpen: false, helmet: false,
    presentKind: '', scared: false, scaredT: 0,   // реакция на поданный чай (ideal/close/over) и испуг в бурю
    hairStyle: 'long', hair: '#f48fb1', hairDark: '#c96b8e', hairLight: '#ffc0d6', eye: '#5b4bb8', eyeLight: '#8a7be0',
  };
  // скин Тяпы из настроек: причёска, цвет волос, цвет глаз
  function applySkin() {
    const hc = SKINS.hair[prefs.hairColor] || SKINS.hair[DEFAULTS.hairColor];
    const ec = SKINS.eyes[prefs.eyeColor] || SKINS.eyes[DEFAULTS.eyeColor];
    const oc = (SKINS.outfits && SKINS.outfits[prefs.outfitColor]) || null;
    girl.hairStyle = prefs.hairStyle; girl.hair = hc.base; girl.hairDark = hc.dark; girl.hairLight = hc.light;
    girl.eye = ec.base; girl.eyeLight = ec.light;
    girl.outfitStyle = prefs.outfitStyle;
    girl.dress = oc ? oc.base : null; girl.dressShade = oc ? oc.shade : null;
    girl.apron = oc ? oc.apron : null; girl.apronShade = oc ? oc.apronShade : null;
  }
  applySkin();

  // аирдропы: за варку их может выпасть от lootMin до lootMax штук
  let dropId = 0;
  const drops = [];        // посылки текущей варки
  let dropsPlanned = 0;    // сколько ещё не запущено
  let dropsArmed = false;  // отсчёт до первого аирдропа стартует только после первой команды за варку
  let lastDropX = 0;       // где приземлялась предыдущая посылка
  function spawnDrop(at) {
    drops.push({ id: ++dropId, phase: 'wait', nextAt: at, x: pick(AIRDROP_SPOTS), dropStart: 0, landAt: 0, leaveAt: 0, loot: null, yBottom: 0 });
    dropsPlanned--;
  }
  function planDrops() {
    drops.length = 0; lastDropX = 0;
    dropsPlanned = effLootCount();
    // если отсчёт уже запущен (поменяли настройки посреди варки) — перезапускаем его,
    // иначе первый аирдроп ждёт первой команды в этой варке
    if (dropsArmed && dropsPlanned > 0) spawnDrop(now + effAirDelay());
  }
  // первая команда варки запускает отсчёт до первого аирдропа в случайный момент
  function armDrops() {
    if (dropsArmed || phase !== 'play') return;
    dropsArmed = true;
    if (dropsPlanned > 0) spawnDrop(now + effAirDelay());
  }
  // «главная» посылка для отладки: приземлившаяся (самая старая), иначе летящая, иначе ожидающая
  function activeDrop() {
    const byPhase = function (ph) { return drops.filter(function (d) { return d.phase === ph; }); };
    const landed = byPhase('landed').sort(function (x, y) { return x.landAt - y.landAt; });
    const gone = byPhase('gone');
    return landed[0] || byPhase('falling')[0] || byPhase('wait')[0] || gone[gone.length - 1] || { phase: 'gone', x: 0, yBottom: 0, loot: null };
  }
  planDrops();
  // Декоративный самолёт за окном: иногда пролетает в одну из сторон, из него выпрыгивают
  // пиксельные парашютисты или мини-дропы. Чат с ними не взаимодействует — это просто фон.
  // Массив jumpers всегда ограничен (1–4 объекта) и очищается в конце события.
  const fly = { active: false, dir: 1, kind: 'pixels', x: 0, y: 36, speed: 30, nextAt: now + rand(15, 28), dropped: 0, count: 0, jumpers: [] };
  function updateWindowFly(dt) {
    if (phase !== 'play') { if (fly.active) { fly.active = false; fly.jumpers.length = 0; } return; }
    if (!fly.active) {
      if (now < fly.nextAt) return;
      fly.active = true;
      fly.dir = Math.random() < 0.5 ? 1 : -1;
      fly.kind = Math.random() < 0.6 ? 'pixels' : 'crate';
      fly.count = fly.kind === 'pixels' ? 3 + Math.floor(Math.random() * 3) : 1 + Math.floor(Math.random() * 2);
      fly.x = fly.dir > 0 ? 158 : 264;
      fly.y = rand(31, 43);
      fly.speed = rand(24, 34);
      fly.dropped = 0;
      fly.jumpers.length = 0;
      fly.nextAt = now + rand(26, 48);
      return;
    }
    fly.x += fly.dir * fly.speed * dt;
    // «пассажиры» выпрыгивают, пока самолёт над серединой окна
    while (fly.dropped < fly.count && fly.jumpers.length < 4) {
      const jx = (fly.dir > 0 ? 182 : 240) + fly.dir * fly.dropped * 10;
      if (fly.dir > 0 ? fly.x < jx : fly.x > jx) break;
      fly.jumpers.push({ x: fly.x, y: fly.y + 3, vx: fly.dir * rand(1, 7), vy: rand(5, 9), kind: fly.kind, hue: fly.dropped, t: 0 });
      fly.dropped++;
    }
    for (let i = fly.jumpers.length - 1; i >= 0; i--) {
      const j = fly.jumpers[i];
      j.t += dt;
      j.vy = Math.min(j.vy + 24 * dt, 21);
      j.x += j.vx * dt;
      j.y += j.vy * dt * (j.t < 0.25 ? 1 : 0.8);
      if (j.y > 106) fly.jumpers.splice(i, 1);
    }
    const gone = fly.dir > 0 ? fly.x > 274 : fly.x < 148;
    if (gone && !fly.jumpers.length) fly.active = false;
  }
  const bubble = { text: '', until: 0, startedAt: -10 };
  let toastUntil = 0, lootUntil = 0;

  /* ---------- пузырь, лента, очки ---------- */
  function say(text, dur, force) {
    dur = dur || 3.5;
    text = T(text);
    if (!force && now < bubble.until && bubble.text !== text && now - bubble.startedAt < 0.55) return; // не тараторить
    bubble.text = text; bubble.until = now + dur; bubble.startedAt = now;
    const el = $('bubbleText');
    if (el._t !== text) { el.innerHTML = fmt(text); el._t = text; }
  }
  let curCmd = null;   // строка ленты с текущей командой: hint() во время её разбора помечает её как не прошедшую
  function hint(text) {
    say(text, 3.4);
    if (curCmd && curCmd.status === 'pending') { curCmd.status = 'fail'; ui.feedDirty = true; }
    if (now - (hint._lastSfx || -10) > 1.2) { hint._lastSfx = now; sfx('err'); }
  }
  function addFeed(e) { feed.push(e); if (feed.length > 14) feed.shift(); ui.feedDirty = true; }
  // Цвет ника из чата не должен сливаться с тёмной панелью: считаем яркость и тёмные цвета
  // (синий, фиолетовый, тёмно-красный, чёрный…) подмешиваем к белому до читаемого контраста.
  function nickLum(r, g, b) {
    const lin = function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  }
  function nickColor(c) {
    let r = 255, g = 209, b = 102;   // если цвет не распознан — тёплый золотистый
    const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(c || '').trim());
    if (m) {
      const h = m[1].length === 3 ? m[1].replace(/./g, function (ch) { return ch + ch; }) : m[1];
      r = parseInt(h.slice(0, 2), 16); g = parseInt(h.slice(2, 4), 16); b = parseInt(h.slice(4, 6), 16);
    }
    for (let i = 0; i < 12 && nickLum(r, g, b) < 0.30; i++) { r = Math.round(r + (255 - r) * 0.2); g = Math.round(g + (255 - g) * 0.2); b = Math.round(b + (255 - b) * 0.2); }
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }
  // множитель очков от «курочки» (фаза I–III)
  function pointMul() { return CHICKEN_MUL[state.buffs.chicken] || 1; }
  function buffMul() { return Math.round(100 * pointMul()); }
  function credit(user, pts) {
    const key = (user.login || user.display || '?').toLowerCase();
    let s = scores.get(key);
    if (!s) { s = { display: user.display || user.login, color: user.color || ChatKit.fallbackColor(key), points: 0 }; scores.set(key, s); }
    s.points += Math.round(pts * pointMul()); s.display = user.display || user.login; s.color = user.color || s.color;
  }
  // штраф «испортившему»: очки списываются без множителей (может уйти в минус)
  function penalize(user, pts) {
    const key = (user.login || user.display || '?').toLowerCase();
    let e = scores.get(key);
    if (!e) { e = { display: user.display || user.login, color: user.color || ChatKit.fallbackColor(key), points: 0 }; scores.set(key, e); }
    e.points -= pts; e.display = user.display || user.login; e.color = user.color || e.color;
  }
  function creditStep(user, pts, atX) {
    credit(user, pts);
    state.helpers.set(user.login || user.display, user.display || user.login);
  }

  /* ---------- звук ---------- */
  let audio = null;
  function ensureAudio() {
    if (!audio) {
      try { const AC = window.AudioContext || window.webkitAudioContext; if (AC) audio = new AC(); } catch (e) { audio = null; }
    }
    if (audio && audio.state === 'suspended') audio.resume().catch(function () {});
  }
  function tone(freq, at, dur, type, vol, slideTo) {
    if (!audio) return;
    const t0 = audio.currentTime + at;
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol || 0.05, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(audio.destination);
    o.start(t0); o.stop(t0 + dur + 0.04);
  }
  function sfx(kind) {
    if (!prefs.sound) return;
    ensureAudio();
    if (!audio) return;
    if (kind === 'done') { tone(880, 0, 0.09, 'triangle', 0.05); tone(1320, 0.08, 0.13, 'triangle', 0.05); }
    else if (kind === 'whistle') { tone(520, 0.02, 0.22, 'sine', 0.035, 1500); }
    else if (kind === 'serve') { [659, 784, 988].forEach((f, i) => tone(f, i * 0.07, 0.12, 'triangle', 0.045)); }
    else if (kind === 'fanfare') { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.1, 0.17, 'triangle', 0.055)); }
    else if (kind === 'err') { tone(220, 0, 0.1, 'square', 0.022); }
    else if (kind === 'pop') { tone(700, 0, 0.05, 'square', 0.02); }
    else if (kind === 'loot') { [784, 988, 1175].forEach(function (f, i) { tone(f, i * 0.06, 0.11, 'square', 0.03); }); }
    else if (kind === 'plane') { tone(95, 0, 0.7, 'sawtooth', 0.028, 60); tone(140, 0.1, 0.6, 'sawtooth', 0.018, 82); }
    else if (kind === 'zone') { tone(330, 0, 0.5, 'sawtooth', 0.035, 90); tone(220, 0.18, 0.6, 'square', 0.025, 60); }
    else if (kind === 'clang') { tone(1180, 0, 0.16, 'triangle', 0.06, 980); tone(1570, 0.01, 0.22, 'square', 0.022, 1320); tone(740, 0.02, 0.3, 'triangle', 0.03, 620); }
    else if (kind === 'bonus') { tone(988, 0, 0.08, 'triangle', 0.045); tone(1319, 0.07, 0.15, 'triangle', 0.045); }
    else if (kind === 'hot') { tone(1047, 0, 0.07, 'triangle', 0.045); tone(1568, 0.06, 0.14, 'triangle', 0.04); }
    else if (kind === 'storm') { tone(70, 0, 0.9, 'sawtooth', 0.03, 42); tone(118, 0.12, 0.7, 'square', 0.018, 66); tone(190, 0.3, 0.5, 'sawtooth', 0.012, 90); }
  }

  /* ---------- анимации девушки ---------- */
  const POSE_BY_TYPE = {
    fill: 'fill', boil: 'place', cup: 'reach', tea: 'reach', pour: 'pour', stir: 'stir',
    dance: 'dance', pet: 'blush', pick: 'pick', carry: 'carry',
    sugar: 'sprinkle', milk: 'sprinkle', lemon: 'sprinkle', mint: 'sprinkle', raspberry: 'sprinkle',
  };
  function enqueue(type, targetX, time, opts) {
    girl.queue.push(Object.assign({ type: type, targetX: Math.round(targetX), time: time, pose: POSE_BY_TYPE[type] || type }, opts || {}));
  }
  function updateGirl(dt) {
    const g = girl;
    if (phase === 'present') {
      g.pose = 'sip'; g.poseT += dt; g.dir = 1;
      return;
    }
    // буря: всё замирает на месте — ни шага, ни нового действия; после неё работа продолжится с того же места
    if (phase === 'play' && state.storm) {
      g.pose = 'idle'; g.poseT += dt;
      return;
    }
    // «аптечка» и радио: героиня быстрее ходит и делает всё в руках
    const sp = (HEAL_MUL[state.buffs.medkit] || 1) * (radioOn() ? RADIO_SP : 1);
    if (!g.action && g.queue.length) {
      g.action = g.queue.shift();
      g.action.phase = Math.abs(g.x - g.action.targetX) < 1 ? 'act' : 'walk';
      if (g.action.phase === 'act') { g.poseT = 0; if (g.action.onAct) g.action.onAct(); }
    }
    const a = g.action;
    if (!a) { g.pose = 'idle'; g.poseT += dt; return; }
    if (a.phase === 'walk') {
      const dx = a.targetX - g.x, step = 95 * dt * sp;
      if (Math.abs(dx) <= step) {
        g.x = a.targetX; a.phase = 'act'; g.poseT = 0;
        if (a.onAct) a.onAct();
      } else {
        g.x += Math.sign(dx) * step; g.dir = Math.sign(dx) || g.dir;
      }
      g.pose = 'walk'; g.poseT += dt;
    } else {
      g.pose = a.pose; g.poseT += dt * sp;
      if (g.poseT >= a.time) {
        const done = a.onDone;
        g.action = null; g.pose = 'idle'; g.poseT = 0;
        if (done) done();
      }
    }
  }

  /* ---------- проверка чая ---------- */
  function checkOrder(s) {
    const req = s.order.req, missing = [], extra = [];
    EXTRAS.forEach((e) => {
      const need = needOf(req, e.key), have = s[e.key] || 0, name = EXTRA_NAMES[e.key];
      if (have < need) missing.push(name + ' ×' + (need - have));
      if (have > need) extra.push(name + ' ' + have + '/' + need);   // перебор: видно, сколько/сколько нужно
    });
    const ok = missing.length === 0 && extra.length === 0;
    // Три исхода (и три разные анимации подачи):
    //   ideal — всё по рецепту; close — «не совсем тот, что хотели» (чего-то не хватает, но перебора нет;
    //   например, каждого дополнения добавили не больше одного или не добавили вовсе); over — переборщили (есть лишнее).
    const kind = ok ? 'ideal' : (extra.length ? 'over' : 'close');
    let text = '';
    if (!ok) {
      const parts = [];
      if (missing.length) parts.push('не хватает: ' + missing.join(', '));
      if (extra.length) parts.push('лишнее: ' + extra.join(', '));
      text = parts.join('; ');
    }
    return { ok: ok, kind: kind, text: text, missing: missing, extra: extra };
  }

  /* ---------- обработка команд ---------- */
  let chatPulseAt = 0;   // когда последний раз кто-то написал в чат (для вспышки неона)
  function onChat(user, text, opts) {
    opts = opts || {};
    if (opts.showAll) chatPulseAt = now;   // настоящее сообщение из чата Twitch или демо-болталка
    const raw = String(text == null ? '' : text).trim().replace(/\s+/g, ' ');
    if (!raw) return;
    // откуда прилетело сообщение: twitch / yt / kick (у демо-ботов и поля теста метки нет)
    const src = opts.test ? '' : (opts.src || '');
    if (raw[0] !== '!') {
      if (opts.showAll) addFeed({ kind: 'chat', nick: user.display, color: user.color, text: raw, src: src });
      return;
    }
    // подсвечиваем в ленте только настоящие команды из чата; команды из поля «Тест команды» (ник «ты»)
    // идут как обычные сообщения — без золотой полоски, чтобы не путать их с чатом.
    // status: pending → ok (прошла) / fail (не прошла: неизвестная команда, подсказка-отказ, антиспам).
    const entry = { kind: opts.test ? 'test' : 'cmd', nick: user.display, color: user.color, text: raw, status: 'pending', src: src };
    addFeed(entry);
    curCmd = entry;
    const first = raw.slice(1).split(' ')[0].toLowerCase().replace(/[.,!?;:)\]]+$/g, '');
    const key = ALIASES[first];
    if (!key) { entry.status = 'fail'; curCmd = null; return; }
    const uid = String(user.login || user.display || '?').toLowerCase();
    const last = userLast.get(uid);
    // антиспам от одного ника — 0.9 сек, НО «!штора» можно писать залпом (например, три сообщения подряд за секунду):
    // в бурю каждое сообщение должно засчитываться, иначе штору не задёрнуть быстро. «!лут» тоже не режем,
    // когда посылка уже на столе: иначе ник, поспамивший «!лут» в полёте, в момент приземления получал бы
    // молчаливый отказ, ящик оставался бы лежать, и его мог забрать кто-то другой (или тот же ник попозже).
    // Тестовые команды — тоже без паузы.
    const lootReady = key === 'loot' && drops.some(function (d) { return d.phase === 'landed'; });
    const panReady = key === 'pan' && state.stock.pan > 0;   // несколько сковородок из рюкзака можно тратить залпом
    if (key !== 'curtain' && !lootReady && !panReady && !opts.test && last != null && now - last < 0.9) { entry.status = 'fail'; curCmd = null; return; }
    userLast.set(uid, now);
    dispatch(key, user);
    if (entry.status === 'pending') entry.status = 'ok';   // команда дошла до дела и не получила отказа-подсказки
    curCmd = null;
  }

  function dispatch(key, user) {
    const s = state;
    if (key === 'curtain') { doCurtain(user); return; }   // единственная команда, которая работает в бурю
    if (phase !== 'play') { hint(phase === 'zoneout' ? 'Зона! Спасаемся, потом чай~' : 'Секундочку, я пью чай~'); return; }
    if (s.storm) {
      hint(pick(snowStorm()
        ? ['Снежная буря! Окно выбило, ничего не видно — задёргивай штору: !штора', 'Снег стеной! Сначала задёрни штору: !штору', 'Ничего не вижу из-за снежной бури! Штора: !штора']
        : ['Буря! Окно выбило, ничего не видно — задёргивай штору: !штора', 'Пыль стеной! Сначала задёрни штору: !штору', 'Ничего не вижу из-за бури! Штора: !штору']));
      return;
    }
    armDrops();
    if (key === 'dance' || key === 'pet') { doFun(key, user); return; }
    if (key === 'loot') { doLoot(user); return; }
    if (key === 'pan') { doPan(user); return; }
    if (TASK_BY_KEY[key]) { doBonus(key, user); return; }

    // Всё, что делает героиня руками, встаёт в очередь и проигрывается по одному действию.
    // Таймеры (кипение, настой) запускаются только тогда, когда действие реально началось:
    // чайник встал на плиту / кипяток полился в чашку. Пока греется чайник, можно параллельно
    // готовить чашку и заварку; добавки и помешивание — только после того, как кипяток уже налит.
    switch (key) {
      case 'water':
        if (s.kettleWater) return hint('В чайнике уже есть водичка! Теперь вскипяти: !плита');
        s.kettleWater = true; creditStep(user, STEP_PTS, STATION.sink); sfx('pop');
        enqueue('fill', STATION.sink, 2.8, { pose: 'fill', onAct: function () { if (state === s) v.kettleSink = true; } });
        return;
      case 'boil':
        if (!s.kettleWater) return hint('Сначала набери воды в чайник: !вода');
        if (s.boiled) return hint('Чайник уже вскипел! Лей воду: !налить');
        if (s.kettleOnStove) return hint(s.boilStart ? 'Чайник уже на плите, водичка греется~' : 'Уже несу чайник на плиту~');
        s.kettleOnStove = true; creditStep(user, STEP_PTS, STATION.stove); sfx('pop');
        enqueue('boil', STATION.stove, 1.4, {
          pose: 'place', onAct: function () {
            if (state !== s) return;
            v.kettleSink = false; v.kettleOnStove = true; v.burner = true;
            // таймер кипения стартует, только когда чайник реально оказался на плите
            s.boilStart = now; s.boilEnd = now + effBoil();
          },
        });
        return;
      case 'cup':
        if (s.cupReady) return hint('Чашка уже на стойке!');
        s.cupReady = true; creditStep(user, STEP_PTS, STATION.cup); sfx('pop');
        enqueue('cup', STATION.cup, 1.5, { pose: 'reach', onAct: function () { if (state === s) v.cup = true; } });
        return;
      case 'tea':
        if (!s.cupReady) return hint('Сначала достань чашку: !чашка');
        if (s.teaLeaves) return hint('Заварка уже в чашке!');
        s.teaLeaves = true; creditStep(user, STEP_PTS, STATION.pantry); sfx('pop');
        enqueue('tea', STATION.pantry, 1.8, { pose: 'reach', onAct: function () { if (state === s) v.leaves = true; } });
        return;
      case 'pour':
        if (s.poured || s.pourReq) return hint('Вода уже налита! Добавляй добавки и !мешать');
        if (!s.kettleOnStove && !s.boiled) return hint('Чайник ещё пустой: !вода → !плита');
        if (!s.boiled) return hint(s.boilStart ? 'Водичка ещё не вскипела, подожди чуток~' : 'Чайник ещё не на плите — сначала !плита');
        if (!s.teaLeaves) return hint('Сначала положи заварку в чашку: !заварка');
        s.pourReq = true; creditStep(user, STEP_PTS, STATION.cup); sfx('pop');
        enqueue('pour', STATION.cup, 4.6, {
          pose: 'pour', onAct: function () {
            if (state !== s) return;
            v.kettleOnStove = false; v.burner = false; v.kettleAtCup = true; v.poured = true;
            // чай начинает настаиваться с момента, когда кипяток полился в чашку
            s.poured = true; s.brewStart = now; s.brewEnd = now + effBrew();
          },
        });
        return;
      case 'stir':
        if (s.pourReq && !s.poured) return hint('Секундочку, я ещё наливаю кипяток~');
        if (!s.poured) return hint('Сначала залей кипяток: !налить');
        if (s.stirred) return hint('Уже размешано!');
        // мешать можно, когда чай настоялся; если чего-то из добавок не хватает — размешать и подать всё равно можно
        // (выйдет «не совсем тот чай»), если же перебор — тоже можно (выйдет «перебор»)
        if (!s.brewed) return hint(s.brewEnd > now ? 'Пусть чай ещё настояится, осталось ~' + Math.max(1, Math.ceil(s.brewEnd - now)) + ' сек — потом размешаем: !мешать' : 'Пусть чай ещё чуть-чуть настояится — потом размешаем: !мешать');
        s.stirred = true; creditStep(user, STEP_PTS, STATION.cup); sfx('pop');
        enqueue('stir', STATION.cup, 3.2, {
          pose: 'stir',
          onAct: function () { if (state !== s) return; s.stirStart = now; s.stirEnd = now + 3.2 / (HEAL_MUL[state.buffs.medkit] || 1); },
          onDone: function () { if (state === s) s.stirDone = true; },
        });
        return;
      case 'serve':
        if (!s.poured) return hint('Чай ещё не налит! Начни с !вода');
        if (!s.stirred) return hint('Сначала размешай чай ложечкой: !мешать');
        if (!s.brewed) return hint('Пусть чай ещё настояится, осталось ~' + Math.max(1, Math.ceil(s.brewEnd - now)) + ' сек');
        if (girl.action || girl.queue.length) return hint('Секундочку, я ещё не всё досыпала и не домешала~');
        startServing(user);
        return;
    }

    const ex = EXTRA_BY_KEY[key];
    if (!ex) return;
    if (s.pourReq && !s.poured) return hint('Секундочку, я ещё наливаю кипяток~');
    if (!s.poured) return hint('Сначала залей кипяток: !налить');
    if ((s[key] || 0) >= EXTRA_MAX) return hint(ex.maxHint);
    const need = needOf(s.order.req, key), who = user.display || user.login || 'ты';
    const over = (s[key] || 0) >= need;   // эта порция уже сверх рецепта — перебор
    s[key]++;
    if (over) {
      // «испортил» чай: очки за шаг не начисляются, вместо них штраф; в карточке чип краснеет (2/1)
      penalize(user, OVER_FINE);
      addFloat(STATION.cup, 116, 'перебор! −' + OVER_FINE, '#ff9a9a', 1.6);
      addFeed({ kind: 'sys', text: 'Перебор! ' + EXTRA_NAMES[key] + ' ' + s[key] + '/' + need + ' — чай испорчен → ' + who + ' (−' + OVER_FINE + ')' });
      say(capFirst(EXTRA_NAMES[key]) + ' ' + s[key] + '/' + need + ' — перебор! ' + who + ', ты испортил(а) чай: минус ' + OVER_FINE + ' очков!', 4.0, true);
      sfx('err');
    } else {
      creditStep(user, EXTRA_PTS, STATION.cup); sfx('pop');
    }
    enqueue(key, STATION.cup, 1.4, { pose: 'sprinkle', onAct: function () { if (state === s) v[key]++; } });
  }

  const FUN_LINES = {
    dance: ['Танцуем! Ля-ля-ля~', 'Смотрите, как я умею!', 'Танцуем, пока чайник греется!', 'Ля-ля-ля, чай-чай-чай~'],
    pet: ['Хи-хи, щекотно~', 'Спасибо за обнимашки!', 'Мур-мур~', 'Ещё немного тепла для чата!'],
  };
  function doFun(kind, user) {
    if (phase !== 'play' || girl.action || girl.queue.length > 0) return hint('Секундочку, я занята~');
    if (now < funCooldownUntil) return hint('Дайте передохнуть, я же не робот~');
    funCooldownUntil = now + 7;
    if (kind === 'dance') enqueue('dance', girl.x, 3.6, { pose: 'dance' });
    else enqueue('pet', girl.x, 2.6, { pose: 'blush' });
    say(pick(FUN_LINES[kind]), 2.8);
  }

  // необязательное задание: героиня должна быть свободна, поэтому лучше всего делать его,
  // пока греется чайник или настаивается чай (таймеры при этом продолжают идти)
  function doBonus(key, user) {
    const s = state, t = TASK_BY_KEY[key];
    const rec = bonusTasks.find(function (b) { return b.key === t.key; });
    if (!rec) return hint('Такого доп. задания сейчас нет — глянь список слева~');
    if (rec.done) return hint('Это доп. задание уже выполнено! Выбери другое~');
    if (phase !== 'play') return hint(phase === 'zoneout' ? 'Зона! Спасаемся, потом задания~' : 'Секундочку, я пью чай~');
    if (girl.action || girl.queue.length) return hint('Секундочку, я занята — доп. задание сделаю, когда освобожусь~');
    rec.done = true; rec.by = user.display || user.login;
    rec.removeAt = now + 10;   // зачёркнутая строка висит 10 секунд, потом строка убирается
    const bx = t.x == null ? girl.x : t.x;
    creditStep(user, t.pts, bx);
    sfx('bonus');
    bonusFx = { kind: t.fx, until: 0 };
    const go = function () { bonusFx = { kind: t.fx, until: now + t.time + 0.15 }; };
    enqueue(t.key, bx, t.time, { pose: t.pose, onAct: function () { if (state === s) go(); } });
    say(pick(t.line), 2.8);
    let extraNote = '';
    if (t.key === 'radio') {
      // «Включить радио» — не просто очки: на 20 секунд радио играет и ускоряет работу (как маленький баф)
      s.radioUntil = now + radioLife();
      extraNote = ', радио: работа ×' + RADIO_SP.toFixed(1) + ' на ' + radioLife() + ' сек';
      addFloat(girl.x, 120, '♪ радио ×' + RADIO_SP.toFixed(1) + '!', '#9fe8ff', 1.5);
      sfx('hot');
    }
    addFeed({ kind: 'sys', text: 'Доп. задание: ' + t.label + ' → ' + (user.display || 'ты') + ' (+' + Math.round(t.pts * pointMul()) + extraNote + ')' });
    updateExtraCard();
  }

  function doLoot(user) {
    const s = state;
    const landed = drops.filter(function (d) { return d.phase === 'landed'; }).sort(function (a, b) { return a.landAt - b.landAt; });
    if (!landed.length) {
      if (drops.some(function (d) { return d.phase === 'falling'; })) return hint('Посылка ещё летит! Сейчас приземлится~');
      if (drops.some(function (d) { return d.phase === 'wait'; })) return hint('Аирдропа пока нет. Жди посылку с неба~');
      if (dropsPlanned > 0) return hint('Посылки уже разобрали! Жди следующий аирдроп~');
      return hint('Аирдропы закончились! Жди новый чай~');
    }
    const air = landed[0];
    const item = air.loot || pick(LOOTS);
    air.phase = 'gone';
    updateBuffs();
    const b = s.buffs;
    let lvl = 0, maxed = false, line = '';
    if (item.key === 'helmet') {
      s.helmet = true; girl.helmet = true;
      line = 'Шлем 3 уровня! ' + G() + ' в нём как настоящий боец!';
    } else if (item.key === 'pan') {
      // сковородка не используется сама: кладём в рюкзак, пока чат не напишет «!сковорода»
      s.stock.pan = Math.min(9, (s.stock.pan || 0) + 1);
      line = 'Сковородка в рюкзаке (там уже ' + s.stock.pan + ')! Напиши !сковорода — ' + G() + ' сразу добавит время синему таймеру (не выше максимума)!';
    } else {
      // энергетик / аптечка / курочка: баф включается сразу, но теперь он на время (buffSec сек) и стакается уровнями
      const arr = s.buffUntil[item.key] || [];
      const alive = arr.filter(function (t) { return t > now; });
      if (alive.length < BUFF_MAX) {
        alive.push(now + buffSec()); s.buffUntil[item.key] = alive; b[item.key] = lvl = alive.length;
      } else { s.buffUntil[item.key] = alive; b[item.key] = lvl = alive.length; maxed = true; }
      const secTxt = maxed ? ', быстрее уже некуда!' : ' на ' + buffSec() + ' сек!';
      if (item.key === 'energy') line = 'Энергетик! Кипячу и завариваю быстрее — ×' + fmtMul(ENERGY_MUL[lvl]) + secTxt;
      else if (item.key === 'chicken') line = 'Курочка! Очки за команды — ×' + CHICKEN_MUL[lvl].toFixed(1) + (maxed ? ', больше некуда!' : ' на ' + buffSec() + ' сек!');
      else if (item.key === 'medkit') line = 'Аптечка! Двигаюсь и работаю быстрее — ×' + fmtMul(HEAL_MUL[lvl]) + secTxt;
    }
    creditStep(user, item.pts);
    addFeed({ kind: 'sys', text: 'Аирдроп вскрыт: ' + item.name + ' → ' + (user.display || 'ты') + ' (+' + Math.round(item.pts * pointMul()) + ')' });
    showLoot(item, user.display || 'ты');
    say(line, 4, true);
    sfx('loot');
    for (let i = 0; i < 16; i++) addSpark(air.x + rand(-9, 9), 186 + rand(-6, 4), rand(-45, 45), rand(-80, -20), rand(0.5, 1.1), pick(['#ffd166', '#ffffff', '#98aa5e', '#ff8f6e']));
  }

  // «!сковорода»: достать сковородку из рюкзака и СРАЗУ добавить время синему таймеру,
  // но не выше максимума из настроек (prefs.zoneSec, с учётом ускорения ?fast=N)
  function doPan(user) {
    const s = state, nm = user.display || user.login || 'ты';
    updateBuffs();
    if (!(s.stock.pan > 0)) return hint('Сковородки нет! Забери аирдроп: !лут');
    if (prefs.zoneMode === 'off' || !zoneInfo().on) return hint('Синяя зона выключена — сковородка пока не нужна, пусть лежит в рюкзаке~');
    const total = effZone();
    const before = Math.max(0, s.zoneEnd - now);
    const add = Math.max(3, total * PAN_BONUS_K);
    // «не выше максимума»: если в таймер влезет меньше половины прибавки, сковородку тратить нельзя — почти всё сгорит
    if (total - before < add * 0.5) {
      return hint('Таймер синей зоны почти полный (' + Math.ceil(before) + ' из ' + Math.round(total) + ' сек) — сковородка почти вся сгорит впустую! Потрать её, когда останется меньше ' + Math.floor(total - add * 0.5) + ' сек~');
    }
    const after = Math.min(total, before + add);
    s.zoneEnd = now + after;
    s.zoneWarned = false;   // если зона уже «горела», после добавления времени предупреждение сработает заново
    s.stock.pan--;
    enqueue('pan', girl.x, 2.0, { pose: 'pan' });
    const gain = Math.round(after - before);
    addFeed({ kind: 'sys', text: nm + ' — сковородка! Синему таймеру +' + gain + ' сек → ' + Math.ceil(after) + ' сек (в рюкзаке ещё ' + s.stock.pan + ')' });
    say('А ну пошла отсюда, зона! У меня сковородка! +' + gain + ' сек!', 3.2, true);
    sfx('clang');
    for (let i = 0; i < 20; i++) addSpark(girl.x + rand(-14, 16), 150 + rand(-20, 20), rand(-90, 90), rand(-90, 30), rand(0.4, 0.9), pick(['#ffd166', '#ffffff', '#b9c4d8', '#ff9a9a']));
  }

  /* ---------- подача и смена раунда ---------- */
  function startServing(user) {
    const s = state;
    phase = 'serving'; s.served = true; confettiDone = false;
    credit(user, SERVE_PTS);
    s.helpers.set(user.login || user.display, user.display || user.login);
    const res = checkOrder(s);
    s.serveResult = res;
    s.helpers.forEach(function (display, login) {
      const key = String(login).toLowerCase();
      let e = scores.get(key);
      if (!e) { e = { display: display, color: ChatKit.fallbackColor(key), points: 0 }; scores.set(key, e); }
      e.points += Math.round((TEAM_PTS + (res.ok ? TEAM_BONUS : 0)) * pointMul());
    });
    if (res.ok) credit(user, BONUS_PTS);
    addFeed({ kind: 'sys', text: 'Чай готов! ' + (res.kind === 'ideal' ? 'Получился идеально!' : res.kind === 'close' ? 'Вышел не совсем таким, как хотели…' : 'Ну и перебор… Вышел совсем не тот чай!') });
    say(pick(['Готово! Несу~', 'Чай готов! Сейчас попробую!', 'Ура, получилось!']), 2.6);
    sfx('serve');
    enqueue('pick', STATION.cup, 0.9, { pose: 'pick', onDone: function () { v.cup = false; v.cupHeld = true; } });
    enqueue('carry', STATION.tray, 1.0, { pose: 'carry', onDone: function () { v.cupHeld = false; v.cupOnTray = true; startPresentation(); } });
  }

  function startPresentation() {
    const s = state, res = s.serveResult, o = s.order;
    phase = 'present'; presentEnd = now + effPresent();
    v.cupHeld = true; v.cupOnTray = false;
    girl.pose = 'sip'; girl.dir = 1; girl.poseT = 0; girl.presentKind = res.kind || (res.ok ? 'ideal' : 'close');
    // три разные реакции-анимации: ideal — конфетти, восторг и сердечки; close — «хм, не совсем то» с вопросами;
    // over — «перебор!»: кривится, трясётся, зеленеет, вокруг летят зелёные «мурашки»
    if (res.kind === 'ideal' && !confettiDone) { confettiDone = true; confettiBurst(); }
    if (res.kind === 'ideal') {
      showToast('<b>★ ПОБЕДНЫЙ УЖИН' + BANG + ' ★</b><br>Чай №' + roundNo + ' · ' + esc(o.name) + '<br>Приготовлен идеально' + BANG + ' Команда получает бонус' + BANG, 6);
      say(pick(['Победный ужин! Точнее, чайный~ Спасибо, чат! ♥', 'Идеально! Спасибо, чат! ♥', 'Ммм, именно то, что хотелось~', 'Вот это чай! Обожаю!']), 4.5);
    } else if (res.kind === 'over') {
      showToast('<b>Чай №' + roundNo + ':</b> перебор — ' + esc(res.text) + '<br>Ну кто же столько сыплет' + BANG + ' В следующий раз — по рецепту', 6);
      say(pick(['Ой-ой… Ну кто же столько сыплет! Я же просила по рецепту~', 'Фу-у-у, сплошной перебор! Такой чай пить невозможно~', 'Кажется, я перепила всего сразу… Больше так не делайте!']), 4.5);
    } else {
      showToast('<b>Чай №' + roundNo + ':</b> ' + esc(res.text) + '<br>Не совсем то, что хотели… В следующий раз получится' + BANG, 6);
      say(pick(['Хм-м… Чай готов, но вышел чуть другой~', 'Не совсем то, что хотелось… Но я и такой выпью!', 'Что-то не то… Чего-то в нём не хватает~']), 4.5);
    }
    sfx(res.kind === 'ideal' ? 'fanfare' : res.kind === 'over' ? 'err' : 'serve');
  }

  function resetRound() {
    roundNo++;
    state = makeState(pickOrder(state.order));
    v = makeView();
    phase = 'play';
    buildOrderCard();   // новый чай — пересобираем карточку (название, чипы добавок, зона)
    toastUntil = 0; toastEl.classList.add('hidden');
    lootUntil = 0; lootEl.classList.add('hidden');
    girl.pose = 'idle'; girl.poseT = 0; girl.helmet = false; girl.presentKind = ''; girl.scared = false; girl.scaredT = 0;
    bonusFx = { kind: '', until: 0 }; pickBonusTasks(); buildExtraCard();
    dropsArmed = false; planDrops(); whistleDone = false; userLast.clear();
    fly.active = false; fly.jumpers.length = 0; fly.nextAt = now + rand(15, 28);
    nextChatterAt = now + 24; funCooldownUntil = now + 2;
    addFeed({ kind: 'sys', text: 'Новый чай №' + roundNo + ': ' + state.order.name + ' (' + orderSub(state.order) + ')' });
    say('Так, новый чай: ' + state.order.name, 4.2);
  }

  /* ---------- частицы ---------- */
  const CONFETTI_COLORS = ['#ffd166', '#ff8fb3', '#7ee0d0', '#b79cff', '#ffb37a', '#fff3e0', '#8be9fd'];
  function addSteam(x, y, opt) {
    if (particles.length > 380) return;
    const life = rand(1.1, 2.0);
    particles.push(Object.assign({ kind: 'steam', x: x, y: y, vx: rand(-4, 4), vy: rand(-22, -13), life: life, maxLife: life, size: Math.random() < 0.4 ? 3 : 2, sway: rand(3, 8), ph: rand(0, 6) }, opt || {}));
  }
  function addDot(x, y, vx, vy, life, color, size, g) {
    if (particles.length > 380) return;
    particles.push({ kind: 'dot', x: x, y: y, vx: vx, vy: vy, g: g || 0, life: life, maxLife: life, color: color, size: size || 1 });
  }
  function addSpark(x, y, vx, vy, life, color) {
    if (particles.length > 400) return;
    particles.push({ kind: 'spark', x: x, y: y, vx: vx, vy: vy, life: life, maxLife: life, color: color });
  }
  // всплывающие надписи в мире (например, «перебор! −10» или «♪ радио ×1.3!»); массив всегда короткий
  const floats = [];
  function addFloat(x, y, text, color, dur) {
    floats.push({ x: x, y: y, text: text, color: color || '#ffe08a', from: now, until: now + (dur || 1.25) });
    if (floats.length > 10) floats.splice(0, floats.length - 10);
  }
  function confettiBurst() {
    for (let i = 0; i < 64; i++) {
      const life = rand(1.3, 2.4);
      particles.push({ kind: 'confetti', x: STATION.tray + rand(-22, 22), y: 128 + rand(0, 12), vx: rand(-170, 170), vy: rand(-170, -40), g: 230, drag: 0.5, life: life, maxLife: life, w: Math.random() < 0.5 ? 2 : 3, h: Math.random() < 0.4 ? 2 : 3, color: pick(CONFETTI_COLORS) });
    }
    for (let i = 0; i < 22; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(20, 70);
      addSpark(STATION.tray + rand(-10, 10), 150 + rand(-20, 10), Math.cos(a) * sp, Math.sin(a) * sp - 20, rand(0.5, 1.1), pick(['#ffd166', '#ffffff', '#ffb3d1']));
    }
  }

  const acc = { steam: 0, cup: 0, drop: 0, fill: 0, sprinkle: 0, spark: 0, rest: 0, air: 0, buff: 0, bonus: 0, present: 0 };
  function spawnParticles(dt) {
    const s = state, a = girl.action, posing = a && a.phase === 'act' ? a.type : null;
    const boilPct = s.kettleOnStove && s.boilEnd > 0 && !s.boiled ? clamp((now - s.boilStart) / Math.max(0.001, s.boilEnd - s.boilStart), 0, 1) : (s.boiled ? 1 : 0);
    const en = s.buffs.energy || 0, med = s.buffs.medkit || 0, chk = s.buffs.chicken || 0;

    // пар из чайника на плите: с «энергетиком» его заметно больше
    if (v.kettleOnStove && (v.burner || s.boiled) && !(posing === 'pour')) {
      acc.steam += dt * (s.boiled ? 3.2 : 3.2 + 13 * boilPct) * (1 + 0.65 * en);
      while (acc.steam >= 1) {
        acc.steam -= 1;
        addSteam(STATION.stove + 13 + rand(-4, 5), 168 + rand(-2, 1));
      }
    }
    // «энергетик»: искры и пар-гейзеры вокруг чайника, пока он кипит
    if (en > 0 && v.kettleOnStove && v.burner && !s.boiled) {
      acc.buff += dt * (en * 2.2);
      while (acc.buff >= 1) {
        acc.buff -= 1;
        if (Math.random() < 0.5) addSpark(STATION.stove + rand(-17, 17), 188 + rand(-6, 2), rand(-12, 12), rand(-34, -14), rand(0.3, 0.6), pick(['#ffd166', '#fff3b0', '#8fdcff']));
        else addSteam(STATION.stove + rand(-6, 8), 166 + rand(-2, 3), { rgb: '220,240,255', amax: 0.62, size: 3, vy: rand(-38, -24) - en * 4, life: rand(0.7, 1.3) });
      }
    }
    // пар из чашки
    if (v.poured && v.cup && !v.cupHeld) {
      acc.cup += dt * (s.brewed ? 7 : 4.5);
      while (acc.cup >= 1) {
        acc.cup -= 1;
        addSteam(STATION.cup + rand(-5, 5), 186 + rand(-1, 1));
        particles[particles.length - 1].vy = rand(-20, -12);
      }
    }
    // струя при наливании
    if (posing === 'pour') {
      acc.drop += dt * 12;
      while (acc.drop >= 1) {
        acc.drop -= 1;
        addDot(STATION.cup - 2 + rand(-2, 2), 168 + rand(0, 20), rand(-6, 6), rand(30, 60), 0.35, pick(['#bfe8ff', '#8fdcff', '#e6f6ff']), 1, 120);
        if (Math.random() < 0.3) addSpark(STATION.cup + rand(-5, 5), 187, rand(-14, 14), rand(-24, -6), 0.35, '#dff4ff');
      }
    }
    // брызги при наборе воды
    if (posing === 'fill') {
      acc.fill += dt * 9;
      while (acc.fill >= 1) {
        acc.fill -= 1;
        addDot(STATION.sink - 6 + rand(-3, 3), 178, rand(-16, 16), rand(-30, -12), 0.45, pick(['#bfe8ff', '#8fdcff']), 1, 150);
      }
    }
    // посыпка добавок
    if (posing && (posing === 'sugar' || EXTRA_BY_KEY[posing])) {
      const colors = { sugar: '#fff8ea', milk: '#fff3e0', lemon: '#ffe066', mint: '#69d39a', raspberry: '#e0457b' };
      acc.sprinkle += dt * 26;
      while (acc.sprinkle >= 1) {
        acc.sprinkle -= 1;
        addDot(STATION.cup + rand(-4, 3), 172 + rand(0, 3), rand(-6, 6), rand(35, 65), 0.3, colors[posing], 1, 70);
      }
    }
    // помешивание
    if (posing === 'stir') {
      acc.spark += dt * 5;
      while (acc.spark >= 1) { acc.spark -= 1; addSpark(STATION.cup + rand(-7, 7), 184 + rand(-4, 2), rand(-10, 10), rand(-26, -10), 0.5, pick(['#ffe9b0', '#ffffff', '#ffb3d1'])); }
    }
    // отдых после налива: лёгкий пар от чайника
    if (v.kettleAtCup && posing !== 'pour' && phase === 'play') {
      acc.rest += dt * 2.2;
      while (acc.rest >= 1) { acc.rest -= 1; addSteam(STATION.cup + 36 + rand(-2, 10), 180 + rand(-2, 1)); }
    }
    // красный дым от приземлившегося аирдропа
    if (phase === 'play') {
      for (let i = 0; i < drops.length; i++) {
        const d = drops[i];
        if (d.phase !== 'landed') continue;
        acc.air += dt * 9;
        while (acc.air >= 1) {
          acc.air -= 1;
          addSteam(d.x + rand(-5, 5), 184 + rand(-2, 1), { rgb: '255,95,95', amax: 0.6, size: 3, vy: rand(-26, -14), life: rand(1.0, 1.8) });
        }
      }
    }
    // «аптечка»: зелёные крестики-искры вокруг героини; «курочка»: золотые звёздочки
    if ((med || chk) && (phase === 'play' || phase === 'serving')) {
      acc.buff += dt * (med * 1.1 + chk * 1.5);
      while (acc.buff >= 1) {
        acc.buff -= 1;
        const useMed = med && (Math.random() < med / (med + chk * 1.2));
        if (useMed) addSpark(girl.x + rand(-18, 18), 138 + rand(-6, 80), rand(-5, 5), rand(-22, -9), rand(0.5, 0.9), pick(['#8fe0a8', '#b6f0c8', '#eafff0']));
        else addSpark(girl.x + rand(-20, 20), 136 + rand(-8, 84), rand(-7, 7), rand(-24, -10), rand(0.45, 0.85), pick(['#ffd166', '#ffe9a8', '#fff3e0']));
      }
    }
    // подача чая: у каждого исхода свои частицы (после первого глотка, ~0.9 сек)
    if (phase === 'present') {
      const pk = girl.presentKind || 'ideal', since = (girl.poseT || 0) - 0.9;
      if (since > 0) {
        if (pk === 'ideal') {
          acc.present += dt * 6;
          while (acc.present >= 1) {
            acc.present -= 1;
            addSpark(girl.x + rand(-24, 24), 140 + rand(-8, 8), rand(-6, 6), rand(-30, -16), rand(0.5, 0.95), pick(['#ff8fb3', '#ffd166', '#ffe9a8', '#ffd0e0', '#ffffff']));
          }
        } else if (pk === 'over') {
          acc.present += dt * 8;
          while (acc.present >= 1) {
            acc.present -= 1;
            addSpark(girl.x + rand(-18, 18), 140 + rand(-8, 6), rand(-34, 34), rand(-34, -12), rand(0.35, 0.7), pick(['#9acb7a', '#b6e08a', '#7fb36a', '#d6e8a8']));
          }
        } else {
          acc.present += dt * 1.3;
          while (acc.present >= 1) {
            acc.present -= 1;
            addSteam(girl.x + rand(8, 22), 136 + rand(-4, 2), { rgb: '255,243,224', amax: 0.7, size: 2, vy: rand(-16, -10), life: rand(0.6, 1.0) });
          }
        }
      }
    }
    // эффекты доп. заданий: ветерок из окна, блеск протёртого стола, капли для кактуса, звёздочки и сердечки
    if (bonusFx.until > now && bonusFx.kind && phase === 'play') {
      acc.bonus += dt * 11;
      while (acc.bonus >= 1) {
        acc.bonus -= 1;
        if (bonusFx.kind === 'wind') addSpark(rand(162, 262), rand(34, 100), rand(22, 46), rand(-5, 5), rand(0.5, 0.9), pick(['#cfe8ff', '#ffffff', '#b6d8f0']));
        else if (bonusFx.kind === 'wipe') addSpark(334 + rand(-24, 26), 190 + rand(-5, 2), rand(-10, 10), rand(-22, -6), rand(0.35, 0.6), pick(['#ffffff', '#ffe9b0', '#ffd166']));
        else if (bonusFx.kind === 'water') addDot(452 + rand(-9, 9), 70 + rand(0, 8), rand(-4, 4), rand(30, 48), 0.5, pick(['#8fdcff', '#bfe8ff', '#69d39a']), 1, 120);
        else if (bonusFx.kind === 'hearts') addSpark(girl.x + rand(-20, 20), 136 + rand(-6, 58), rand(-6, 6), rand(-22, -9), rand(0.5, 0.9), pick(['#ff8fb3', '#ffd0e0', '#ffb3d1']));
        else if (bonusFx.kind === 'sudsy') addSpark(186 + rand(-12, 12), 172 + rand(-8, 8), rand(-12, 12), rand(-30, -12), rand(0.35, 0.7), pick(['#ffffff', '#bfe8ff', '#8fdcff']));
        else if (bonusFx.kind === 'warm') addSpark(244 + rand(-14, 14), 186 + rand(-10, 4), rand(-6, 6), rand(-30, -14), rand(0.4, 0.8), pick(['#ffd166', '#ffb37a', '#ffe9a8']));
        else if (bonusFx.kind === 'notes') addSpark(girl.x + rand(-18, 18), 136 + rand(-6, 56), rand(-8, 8), rand(-28, -14), rand(0.5, 0.9), pick(['#ffb3d1', '#b79cff', '#ffe9b0']));
        else addSpark(girl.x + rand(-22, 22), 140 + rand(-8, 58), rand(-9, 9), rand(-26, -10), rand(0.4, 0.8), pick(['#ffd166', '#fff3e0', '#ffb3d1']));
      }
    }
    // блёстки во время подачи
    if (phase === 'present') {
      acc.spark += dt * 9;
      while (acc.spark >= 1) {
        acc.spark -= 1;
        addSpark(STATION.tray + rand(-26, 26), 132 + rand(-16, 30), rand(-8, 8), rand(-22, -6), rand(0.4, 0.8), pick(['#ffd166', '#ffb3d1', '#ffffff']));
      }
    }
  }

  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.g) p.vy += p.g * dt;
      if (p.drag) { p.vx *= Math.max(0, 1 - p.drag * dt); p.vy *= Math.max(0, 1 - p.drag * dt * 0.4); }
      if (p.sway) p.vx = Math.sin((now + p.ph) * 3.2) * p.sway;
    }
  }

  /* ---------- подсказки и демо-чат ---------- */
  const CHATTER_TEXT = (window.ChatKit && ChatKit.DEMO_CHATTER) || ['ня~'];
  function chatterHint() {
    const s = state;
    if (!s.kettleWater) return pick(['Чат, я жду! Наберите !вода', 'Для начала набери воды: !вода', 'Так, кому налить? Команда !вода']);
    if (!s.kettleOnStove) return pick(['Водичка набрана! Теперь на плиту: !плита', 'Поставь чайник: !плита', 'Не забудь про чашку: !чашка']);
    if (!s.boilStart) return pick(['Несу чайник на плиту…', 'Ставлю чайник, сейчас начнёт греться~']);
    if (!s.boiled) {
      if (!s.cupReady) return pick(['Пока греется вода — достань чашку: !чашка', 'Чайник греется! Самое время взять чашку: !чашка']);
      if (!s.teaLeaves) return pick(['Не забудьте заварку: !заварка', 'Пока вода греется — положи заварку: !заварка']);
      return pick(['Ждём, пока водичка вскипит…', 'Чайник греется, сейчас как засвистит!', 'Почти-почти…']);
    }
    if (!s.poured && !s.pourReq) return pick(['Вскипело! Лейте: !налить', 'Пора наливать: !налить']);
    if (s.pourReq && !s.poured) return pick(['Наливаю кипяток…', 'Секундочку, разливаю~']);
    if (!s.brewed) {
      const res = checkOrder(s);
      if (res.missing.length) return 'Для чая нужно: ' + res.missing.join(', ') + ' — команды !сахар, !молоко, !лимон, !мята, !малина';
      return pick(['Чай настаивается…', 'Ещё чуть-чуть, и будет готово~']);
    }
    const res = checkOrder(s);
    if (res.missing.length && !s.stirred) return 'Не хватает: ' + res.missing.join(', ') + ' — добавь или размешай и так: !мешать';
    if (res.missing.length && s.stirred) return 'Не хватает: ' + res.missing.join(', ') + '. Ничего, размешаю и подам: !чай';
    if (res.extra.length) return 'Ой, лишнее: ' + res.extra.join(', ') + '. Ладно, размешаем и так? !мешать';
    if (!s.stirred) return pick(['Ложечку! Размешай: !мешать', 'Осталось размешать: !мешать']);
    if (!s.stirDone) return pick(['Мешаю-мешаю, ложечкой звеню~', 'Ещё чуть-чуть помешаю…']);
    return pick(['Всё готово! Командуй: !чай', 'Я готова! Скажи: !чай']);
  }

  const demo = { nextAt: now + 1.2 };
  function chooseDemoCommand() {
    const s = state;
    const r = Math.random();
    if (phase === 'serving') return (r < 0.45 && !girl.action) ? pick(['!танец', '!погладить']) : null;
    if (phase === 'present') return r < 0.22 ? pick(['!танец', '!погладить']) : null;
    if (phase === 'zoneout') return null;
    if (s.storm) return '!штора';          // буря: все, кто может, бегут задёргивать штору
    // сковородка — только с команды: боты тратят её, когда таймер зоны уже заметно просел
    if (s.stock.pan > 0 && prefs.zoneMode !== 'off' && (s.zoneEnd - now) < effZone() * 0.6 && Math.random() < 0.6) return '!сковорода';
    if (drops.some(function (d) { return d.phase === 'landed'; }) && Math.random() < 0.45) return '!лут';
    const pool = [];
    if (!s.kettleWater) pool.push('!вода');
    else if (!s.kettleOnStove) pool.push('!плита');
    if (!s.cupReady) pool.push('!чашка');
    else if (!s.teaLeaves) pool.push('!заварка');
    if (s.teaLeaves && s.boiled && !s.poured && !s.pourReq) pool.push('!налить');
    if (s.poured) {
      const req = s.order.req;
      EXTRAS.forEach(function (e) { if ((s[e.key] || 0) < needOf(req, e.key)) pool.push(e.cmd); });
      if (s.brewed && !s.stirred) pool.push('!мешать');
      if (s.stirred && s.brewed) pool.push('!чай');
    }
    if (pool.length && r < 0.84) return pick(pool);
    // пока ждём таймеры — можно сделать доп. задание или подурачиться
    if (!girl.action && !girl.queue.length) {
      const bt = bonusTasks.filter(function (b) { return !b.done; });
      if (bt.length && r > 0.8) return pick(bt).cmd;
      if (now >= funCooldownUntil && r > 0.93) return pick(['!танец', '!погладить']);
    }
    if (pool.length && r > 0.97) return pick(pool);
    return null;
  }
  function demoTick() {
    if (!prefs.demo || now < demo.nextAt) return;
    if (phase === 'play' && state.storm) demo.nextAt = now + rand(0.5, 1.0);   // в бурю чат активнее: спасает кухню
    else demo.nextAt = now + rand(1.0, 2.4) / Math.min(TIME_SCALE, 3);
    const u = pick(ChatKit.DEMO_USERS);
    const user = { login: u[0].toLowerCase(), display: u[0], color: u[1] };
    const cmd = chooseDemoCommand();
    if (cmd) onChat(user, cmd, { showAll: true });
    else onChat(user, pick(CHATTER_TEXT), { showAll: true });
  }

  /* ---------- аирдроп и синяя зона ---------- */
  function updateAirdrop() {
    for (let i = drops.length - 1; i >= 0; i--) {
      const air = drops[i];
      if (air.phase === 'wait') {
        if (now >= air.nextAt) {
          // свободное место на стойке, чтобы посылки не падали друг на друга
          const busy = drops.filter(function (d) { return d.phase === 'falling' || d.phase === 'landed'; }).map(function (d) { return d.x; });
          const idle = AIRDROP_SPOTS.filter(function (x) { return busy.indexOf(x) < 0; });
          const fresh = idle.filter(function (x) { return x !== lastDropX; });
          air.phase = 'falling'; air.dropStart = now; air.x = pick(fresh.length ? fresh : idle.length ? idle : AIRDROP_SPOTS); lastDropX = air.x; air.loot = pick(LOOTS); air.yBottom = -20;
          if (dropsPlanned > 0) spawnDrop(now + effAirDelay());
          addFeed({ kind: 'sys', text: 'Аирдроп летит! Первый !лут забирает посылку' });
          say('С неба летит аирдроп! Кто первый напишет !лут?', 4.0);
          sfx('plane');
        }
      } else if (air.phase === 'falling') {
        const p = clamp((now - air.dropStart) / effAirFall(), 0, 1);
        const ease = 1 - Math.pow(1 - p, 2.2);
        air.yBottom = -20 + 220 * ease;
        // ящик «садится» на стол, когда его нижний край уже у столешницы (ease к этому моменту ~0.9):
        // с этого же момента и только с него работает !лут — визуал и логика совпадают
        if (p >= 0.9) {
          air.phase = 'landed'; air.landAt = now; air.yBottom = 200; air.leaveAt = now + effAirLife();
          say('Посылка приземлилась! Забирай: !лут', 4.0);
          sfx('pop');
          for (let k = 0; k < 10; k++) addDot(air.x + rand(-12, 12), 199, rand(-30, 30), rand(-20, -4), rand(0.4, 0.8), '#d9c9a8', 1, 60);
        }
      } else if (air.phase === 'landed') {
        if (now >= air.leaveAt) {
          air.phase = 'gone';
          addFeed({ kind: 'sys', text: 'Аирдроп улетел… Не успели' });
        }
      }
    }
  }

  // текущее состояние большой зоны (таймера): режим, остаток, «горячая» фаза
  function zoneInfo() {
    const mode = prefs.zoneMode;
    if (mode === 'off') return { on: false, mode: mode, total: 0, rem: Infinity, k: 1, ramp: 0, urgent: false };
    const total = effZone(), rem = Math.max(0, state.zoneEnd - now), ramp = total * ZONE_RAMP_K;
    return { on: true, mode: mode, total: total, rem: rem, k: clamp(rem / total, 0, 1), ramp: ramp, urgent: rem <= ramp };
  }
  const ZONE_TEXT = {
    wall: { feed: 'Синяя стена накрыла кухню! Чай остыл…', say: 'Ай! Синяя стена! Спасаемся, потом новый чай~' },
    fog: { feed: 'Синий туман поглотил кухню! Чай остыл…', say: 'Ай! Туман! Спасаемся, потом новый чай~' },
    pixels: { feed: 'Синие пиксели съели кухню! Чай остыл…', say: 'Ай! Кухню съедают пиксели! Спасаемся~' },
    dome: { feed: 'Синий купол сжался и раздавил кухню! Чай остыл…', say: 'Ай! Купол! Спасаемся, потом новый чай~' },
    rain: { feed: 'Синяя гроза смыла кухню! Чай остыл…', say: 'Ай! Ливень! Спасаемся, потом новый чай~' },
    warn: { feed: 'Синяя зона накрыла кухню! Чай остыл…', say: 'Ай! Синяя зона! Спасаемся, потом новый чай~' },
    off: { feed: '', say: '' },
  };
  // что рисовать поверх сцены (null — ничего)
  function zoneView() {
    const z = zoneInfo();
    if (!z.on) return null;
    if (phase === 'zoneout') return { mode: z.mode, out: true, a: 0.62 + 0.08 * Math.sin(now * 10) };
    if (phase !== 'play') return null;
    const p = clamp(1 - z.k, 0, 1);      // прогресс от начала варки (0) до конца (1)
    if (z.mode === 'wall') return { mode: 'wall', p: p, a: 0.70 + 0.22 * p, flash: 0 };
    if (z.mode === 'fog') return { mode: 'fog', p: p, a: 0.70 + 0.24 * p, flash: 0 };
    if (z.mode === 'pixels') return { mode: 'pixels', p: 0.07 + 0.93 * p, seed: roundNo * 7 + 3, a: 0.88, flash: 0 };
    if (z.mode === 'dome') return { mode: 'dome', p: p, a: 0.72 + 0.20 * p, flash: 0 };
    if (z.mode === 'rain') return { mode: 'rain', p: p, a: 0.70 + 0.22 * p, seed: roundNo * 13 + 5, flash: 0 };
    // warn: только предупреждение в последние секунды
    let a = 0;
    if (z.urgent) { const q = 1 - z.k / ZONE_RAMP_K; a = (0.25 + 0.75 * q) * (0.72 + 0.28 * Math.abs(Math.sin(now * 5.2))); }
    return { mode: 'warn', a: a, flash: 0 };
  }
  // зона накрыла кухню — расплата для всех: каждый игрок в «ОТРЯДЕ» теряет 20% своих очков (минимум 1)
  const ZONE_LOSS = 0.2;
  function zonePenalty() {
    const parts = []; let total = 0;
    scores.forEach(function (e) {
      if (e.points <= 0) return;
      const loss = Math.max(1, Math.round(e.points * ZONE_LOSS));
      e.points -= loss; total += loss; parts.push(e.display + ' −' + loss);
    });
    return { total: total, parts: parts };
  }
  function zoneOut() {
    const zt = ZONE_TEXT[prefs.zoneMode] || ZONE_TEXT.wall;
    phase = 'zoneout'; zoneOutEnd = now + 3.8;
    const pen = zonePenalty();
    const penPct = Math.round(ZONE_LOSS * 100);
    girl.queue.length = 0; girl.action = null; girl.pose = 'idle'; girl.poseT = 0;
    drops.forEach(function (d) { if (d.phase !== 'gone') d.phase = 'gone'; });
    dropsPlanned = 0; dropsArmed = false; bonusFx = { kind: '', until: 0 };
    state.storm = null; state.curtainUntil = 0; state.curtainCloseFrom = 0; state.radioUntil = 0;
    addFeed({ kind: 'sys', text: zt.feed });
    addFeed({ kind: 'sys', text: pen.total > 0 ? 'Зона накрыла кухню — отряд теряет ' + penPct + '% очков: ' + pen.parts.join(', ') + ' (всего −' + pen.total + ')' : 'Зона накрыла кухню — отряд теряет ' + penPct + '% очков, но терять пока нечего' });
    showToast('<b>СИНЯЯ ЗОНА' + BANG + '</b><br>Кухня вне зоны — чай остыл, всё насмарку…<br>Отряд теряет ' + penPct + '% очков' + (pen.total > 0 ? ' (−' + pen.total + ')' : '') + '! Скоро новый чай' + BANG, 3.8);
    say(zt.say, 3.4);
    sfx('zone');
  }
  // предупреждение в начале «горячей» фазы
  function zoneWarn(z) {
    if (state.zoneWarned || !z.urgent || z.rem <= 0) return;
    state.zoneWarned = true;
    const sec = Math.max(1, Math.ceil(z.rem));
    if (z.mode === 'wall') {
      addFeed({ kind: 'sys', text: 'Синяя стена рядом! Кухня уйдёт в зону через ' + sec + ' сек' });
      say('Стена совсем близко! Успей подать чай: !чай', 3.4);
    } else if (z.mode === 'fog') {
      addFeed({ kind: 'sys', text: 'Туман поднимается! Кухня утонет в зоне через ' + sec + ' сек' });
      say('Туман-туман! Успей подать чай: !чай', 3.4);
    } else if (z.mode === 'pixels') {
      addFeed({ kind: 'sys', text: 'Пиксели подбираются! Кухня исчезнет в зоне через ' + sec + ' сек' });
      say('Пиксели-пиксели! Успей подать чай: !чай', 3.4);
    } else if (z.mode === 'dome') {
      addFeed({ kind: 'sys', text: 'Купол сжимается! Кухня окажется в зоне через ' + sec + ' сек' });
      say('Купол сжимается! Успей подать чай: !чай', 3.4);
    } else if (z.mode === 'rain') {
      addFeed({ kind: 'sys', text: 'Гроза возвращается! Кухню смоет через ' + sec + ' сек' });
      say('Ой, тучи сгущаются! Успей подать чай: !чай', 3.4);
    } else {
      addFeed({ kind: 'sys', text: 'Внимание: синяя зона накроет кухню через ' + sec + ' сек! Успей подать чай' });
      say('Ой-ой, зона на подходе! Успей подать чай: !чай', 3.4);
    }
    sfx('zone');
  }

  /* ---------- пыльная буря: периодическое ненастье, мешающее работе ----------
     Как на Мирамаре: налетает пыльная стена вне зависимости от большой зоны (работает при любом её
     варианте, даже при «Выкл») и от её таймера — по своему расписанию. Буря выбивает окно: стекло
     трескается, дыра светится пылью, ветер тянет пыль в кухню. Пока буря идёт, вся работа стоит:
     команды не выполняются (героиня лишь подсказывает про штору), начатое действие замирает, таймеры
     чайника и настоя не идут. Единственная работающая команда — «!штора»: каждое
     сообщение задёргивает ткань дальше (1/3 → 2/3 → 3/3); на третьем штора закрыта, буря осталась за
     окном, и каждое «!штору» приносит автору +10 (кто задёрнул дважды — +20 и т.д.). Закрытая штора висит ещё 10 секунд и плавно открывается.
     Не успели за 22 секунды — буря уходит сама, но кухня простояла, а таймер большой зоны всё это
     время тикал (очки ни у кого не отнимаются). */
  function startStorm() {
    const s = state;
    s.storm = { startAt: now, until: now + stormLife(), hits: 0, need: prefs.stormNeed, who: [], animFrom: 0, animTo: 0, animStart: 0 };   // who — кто из чата задёргивал штору
    s.curtainUntil = 0; s.curtainCloseFrom = 0;
    addFeed({ kind: 'sys', text: stormName() + ' выбила окно! Работа стоит — задёрните штору: !штора (×' + prefs.stormNeed + ')' });
    say(snowStorm() ? 'Снежная буря! Окно выбило, снег стеной! Задёргивайте штору: !штору' : 'Буря! Окно выбило, пыль стеной! Задёргивайте штору: !штора', 4.0, true);
    sfx('storm');
  }
  function endStorm(user, byChat) {
    const s = state;
    if (!s.storm) return;
    const who = (s.storm.who || []).filter(function (p) { return p && p.name; });   // кто задёргивал — до обнуления бури
    const fromWidth = stormCurtainClosed(s.storm);
    s.storm = null; s.stormNextAt = now + stormGap();
    if (byChat) {
      // штора плавно доезжает до конца (0.32 с), висит закрытой (curtainHold) и плавно открывается
      s.curtainCloseFrom = fromWidth;
      s.curtainUntil = now + CURTAIN_CLOSE + curtainHold() + CURTAIN_OPEN;
      // очки — за вклад: каждое «!штору» приносит его автору +10 (кто задёрнул дважды — +20, втроём по разу — каждому +10).
      // Раньше +10 получал только последний, и те, кто реально задёргивал штору до него, оставались ни с чем.
      const parts = who.map(function (p) {
        const n = Math.max(1, p.hits || 1);
        credit({ login: p.login || p.uid, display: p.name, color: p.color }, STORM_PTS * n);
        return p.name + ' (+' + Math.round(STORM_PTS * n * pointMul()) + ')';
      });
      // благодарность: один человек задёргивал штору — «Спасибо, имя!», несколько — «Спасибо, чат!»
      const thanks = who.length === 1 ? who[0].name : 'чат';
      addFeed({ kind: 'sys', text: 'Штора задёрнута — ' + stormNameLow() + ' осталась за окном! → ' + parts.join(', ') });
      say('Штора задёрнута! ' + (snowStorm() ? 'Снежная буря' : 'Буря') + ' осталась за окном~ Спасибо, ' + thanks + '!', 3.4, true);
      sfx('clang');
    } else {
      addFeed({ kind: 'sys', text: stormName() + ' утихла сама… Сколько же мы простояли!' });
      say('Ох, наконец-то развиднелось… Сколько мы простояли!', 3.6, true);
      sfx('pop');
    }
  }
  function doCurtain(user) {
    const s = state;
    if (phase !== 'play') { hint('Секундочку, сейчас не до шторы~'); return; }
    if (!s.storm) { hint('Нет ' + stormNameDat() + ' — штора и так отведена, работаем~'); return; }
    // запоминаем, кто задёргивал и сколько раз: один ник — один участник, но каждый его «!штору» считается в очках
    const uid = String(user.login || user.display || '?').toLowerCase();
    const uname = user.display || user.login || 'ты';
    if (!s.storm.who) s.storm.who = [];
    let rec = null;
    for (let i = 0; i < s.storm.who.length; i++) if (s.storm.who[i].uid === uid) { rec = s.storm.who[i]; break; }
    if (!rec) { rec = { uid: uid, name: uname, hits: 0, login: user.login || uid, display: uname, color: user.color }; s.storm.who.push(rec); }
    rec.hits = (rec.hits || 0) + 1; rec.name = uname; rec.display = uname;
    // плавный шаг шторы: ткань едет от текущего положения к новому (1/3 → 2/3 → 3/3) за CURTAIN_STEP
    const st = s.storm;
    st.animFrom = stormCurtainClosed(st);
    st.hits++;
    st.animTo = clamp(st.hits / st.need, 0, 1);
    st.animStart = now;
    if (st.hits >= st.need) { st.hits = st.need; endStorm(user, true); return; }
    say('Штора ' + s.storm.hits + '/' + s.storm.need + '! Задёрни ещё: !штора', 2.8, true);
    sfx('pop');
  }
  function updateStorm() {
    const s = state;
    if (phase !== 'play' || !prefs.stormOn) return;
    // при «буря не стихает сама» (prefs.stormEndless) буря ждёт !штору сколько угодно и сама не заканчивается
    if (s.storm) { if (now >= s.storm.until && !prefs.stormEndless) endStorm(null, false); return; }
    if (now < s.stormNextAt) return;
    startStorm();
  }
  function stormView() {
    const st = state.storm;
    if (!st || phase !== 'play') return null;
    const life = Math.max(0.01, st.until - st.startAt), el = Math.max(0, now - st.startAt), left = Math.max(0, st.until - now);
    // буря налетает мягко (~1.9 с) и так же мягко рассеивается (~1.6 с); в бесконечной буре не рассеивается, пока не задёрнут штору
    const a = clamp(Math.min(smooth01(el / 1.9), prefs.stormEndless ? 1 : smooth01(left / 1.6)), 0, 1);
    const cv = curtainView();
    return { a: a, p: clamp(el / life, 0, 1), hits: st.hits, need: st.need, left: left, seed: roundNo * 11 + 7, closed: cv ? cv.closed : 0, endless: !!prefs.stormEndless, el: el, night: skyView().mode !== 'sunset' };
  }
  // насколько штора закрыта прямо сейчас во время бури (плавно едет от шага к шагу)
  function stormCurtainClosed(st) {
    if (!st || !(st.hits > 0)) return 0;
    const from = clamp(st.animFrom || 0, 0, 1), target = clamp(st.hits / st.need, 0, 1);
    const k = smooth01((now - (st.animStart || 0)) / CURTAIN_STEP);
    return clamp(from + (target - from) * k, 0, 1);
  }
  // штора: во время бури плавно едет к hits/need; после — доезжает, висит закрытой (curtainHold) и плавно уезжает влево
  function curtainView() {
    const s = state;
    if (phase === 'play' && s.storm) {
      const c = stormCurtainClosed(s.storm);
      return c > 0.002 ? { closed: c } : null;
    }
    if (s.curtainUntil > now) {
      const left = s.curtainUntil - now, hold = curtainHold();
      const closedSpan = hold + CURTAIN_OPEN;          // время «наглухо закрыта» + плавное открытие
      if (left > closedSpan) {                         // ещё доезжает до полной ширины
        const k = smooth01(1 - (left - closedSpan) / CURTAIN_CLOSE);
        const from = clamp(s.curtainCloseFrom || 0, 0, 1);
        return { closed: clamp(from + (1 - from) * k, 0, 1) };
      }
      if (left >= CURTAIN_OPEN) return { closed: 1 };
      return { closed: smooth01(left / CURTAIN_OPEN) };
    }
    return null;
  }
  // небо за окном: auto — по часам компьютера (закат 06:00–21:59, ночь 22:00–05:59), либо вручную
  function skyView() {
    const m = prefs.skyMode;
    if (m === 'sunset' || m === 'night') return { mode: m };
    const h = new Date().getHours();
    return { mode: (h >= 22 || h < 6) ? 'night' : 'sunset' };
  }

  /* ---------- обновление мира ---------- */
  let whistleDone = false;
  function update(dt) {
    updateBuffs();   // истёкшие уровни энергетика/аптечки/курочки снимаем до всей остальной логики
    demo.nextAt = Math.max(demo.nextAt, now - 5);
    for (let i = floats.length - 1; i >= 0; i--) if (now >= floats[i].until) floats.splice(i, 1);
    // таймеры раунда
    if (phase === 'play') {
      updateStorm();
      const stormHold = !!state.storm;   // буря: начатое замирает, таймеры чайника и настоя ждут
      if (stormHold) {
        if (state.stirEnd > now) { state.stirStart += dt; state.stirEnd += dt; }   // помешивание тоже ждёт
      }
      // таймер кипения идёт, только когда чайник уже на плите (boilEnd > 0)
      if (state.kettleOnStove && !state.boiled && state.boilEnd > 0) {
        if (stormHold) state.boilEnd += dt;   // в бурю кипение стоит
        else {
          // «энергетик»: фаза I–III ускоряет кипение
          const extra = (ENERGY_MUL[state.buffs.energy] || 1) - 1;
          if (extra > 0) state.boilEnd -= extra * dt;
          const pct = (now - state.boilStart) / Math.max(0.001, state.boilEnd - state.boilStart);
          if (!whistleDone && pct >= 0.86) { whistleDone = true; sfx('whistle'); }
          if (now >= state.boilEnd) {
            state.boiled = true;
            addFeed({ kind: 'sys', text: 'Чайник вскипел! Пора наливать: !налить' });
            say('Ух, вскипело! Лей: !налить', 3.4); sfx('done');
          }
        }
      }
      // настой идёт с момента, когда кипяток полился в чашку; «энергетик» ускоряет и его
      if (state.poured && !state.brewed && state.brewEnd > 0) {
        if (stormHold) state.brewEnd += dt;   // в бурю настой стоит
        else {
          const extra = (ENERGY_MUL[state.buffs.energy] || 1) - 1;
          if (extra > 0) state.brewEnd -= extra * dt;
          if (now >= state.brewEnd) {
            state.brewed = true;
            var brewMiss = checkOrder(state).missing;
            if (brewMiss.length) {
              // не хватает добавок: можно досыпать, а можно размешать и так — выйдет «не совсем тот чай»
              addFeed({ kind: 'sys', text: 'Чай настоялся! Не хватает: ' + brewMiss.join(', ') + ' — добавь или размешай и так: !мешать' });
              say('Настоялось! Не хватает: ' + brewMiss.join(', ') + '. Добавь или размешай и так: !мешать', 4.2, true); sfx('done');
            } else {
              addFeed({ kind: 'sys', text: 'Чай настоялся! Пора размешать: !мешать' });
              say('Настоялось! Пора размешать: !мешать', 3.4, true); sfx('done');
            }
          }
        }
      }
      updateAirdrop();
      updateWindowFly(dt);
      const zi = zoneInfo();
      if (zi.on) {
        if (zi.rem <= 0) zoneOut();   // сковородка больше не тратится сама: время зоны добавляется только по «!сковорода»
        else zoneWarn(zi);
      }
      if (phase === 'play' && now >= nextChatterAt && !state.storm && !girl.action && !girl.queue.length && now >= bubble.until) {
        say(chatterHint(), 4.0);
        nextChatterAt = now + rand(22, 30);
      }
    } else if (phase === 'zoneout') {
      if (now >= zoneOutEnd) resetRound();
    } else if (phase === 'present') {
      if (now >= presentEnd) resetRound();
    }

    updateGirl(dt);
    spawnParticles(dt);
    updateParticles(dt);
    demoTick();

    // мимика
    if (now >= girl.blinkAt) { girl.blinkUntil = now + 0.13; girl.blinkAt = now + rand(2.2, 5.5); }
    girl.blink = now < girl.blinkUntil;
    girl.helmet = !!state.helmet;
    // испуг в бурю: только пока идёт буря и не идёт подача чая (в подаче — своя реакция)
    girl.scared = !!(state.storm && phase === 'play');
    girl.scaredT = girl.scared ? Math.max(0, now - state.storm.startAt) : 0;
    // «happy» (закрытые счастливые глаза) в подаче зависит от исхода: только «идеально» и после первого глотка
    const sipHappy = girl.pose === 'sip' && (girl.presentKind || 'ideal') === 'ideal' && (girl.poseT || 0) >= 0.9;
    girl.happy = girl.pose === 'dance' || girl.pose === 'blush' || girl.pose === 'pan' || sipHappy;
    girl.blushStrong = girl.pose === 'blush' || sipHappy;
    const talking = now < bubble.until && girl.pose !== 'sip' && girl.pose !== 'dance';
    girl.mouthOpen = talking && (Math.floor(now * 9) % 2 === 0);

    if (toastUntil && now >= toastUntil) { toastUntil = 0; $('toast').classList.add('hidden'); }
    if (lootUntil && now >= lootUntil) { lootUntil = 0; lootEl.classList.add('hidden'); }
  }

  /* ---------- отрисовка ---------- */
  const canvas = $('game');
  const ctx = canvas.getContext('2d');
  function render() {
    const s = state;
    const boilPct = s.kettleOnStove && s.boilEnd > 0 && !s.boiled ? clamp((now - s.boilStart) / Math.max(0.001, s.boilEnd - s.boilStart), 0, 1) : (s.boiled ? 1 : 0);
    const brewPct = s.poured && s.brewEnd > 0 && !s.brewed ? clamp((now - s.brewStart) / Math.max(0.001, s.brewEnd - s.brewStart), 0, 1) : (s.brewed ? 1 : 0);
    // синяя зона и аирдропы для отрисовки
    let air = null;
    if (phase === 'play') {
      air = drops.filter(function (d) { return d.phase === 'falling' || d.phase === 'landed'; })
        .map(function (d) { return { phase: d.phase, x: d.x, yBottom: d.yBottom }; });
    }
    const zone = zoneView();
    // «в чате пишут»: вывеска вспыхивает и пускает пузырьки (затухает за ~1.8 сек)
    const chatPulse = chatPulseAt ? clamp(1 - (now - chatPulseAt) / 1.8, 0, 1) : 0;
    Art.render(ctx, { t: now, state: s, v: v, girl: girl, timers: { boilPct: boilPct, brewPct: brewPct }, particles: particles, phase: phase, roundNo: roundNo, air: air, zone: zone, storm: stormView(), curtain: curtainView(), sky: skyView(), neon: neonText(), neonColor: prefs.neonColor, chatPulse: chatPulse, buffs: s.buffs, plane: fly, floats: floats });

    // облачко речи
    const bEl = $('bubble');
    const show = now < bubble.until && bubble.text;
    if (show) {
      bEl.classList.remove('hidden');
      const w = bEl.offsetWidth || 80;
      bEl.style.left = clamp(Math.round(35.2 + girl.x * 0.92593 - w / 2), 152, 478 - w) + 'px';   // координаты сцены: x = 35.2 + girl.x * 0.92593
      bEl.style.top = 'auto';
    } else if (!bEl.classList.contains('hidden')) bEl.classList.add('hidden');
  }

  /* ---------- интерфейс ---------- */
  const ui = { order: null, chips: {}, chipNone: null, boardSig: null, feedDirty: true, buffSig: null };
  const orderCard = $('orderCard'), boardCard = $('boardCard'), chatFeed = $('chatFeed');
  const toastEl = $('toast'), lootEl = $('lootCard'), buffBar = $('buffBar');

  // карточка вскрытого аирдропа: иконка, название, очки и кто забрал
  function showLoot(item, display) {
    const note = T(item.note) + (item.key === 'pan' ? ' · запас: ' + (state.stock.pan || 0) : '');
    $('lootTitle').innerHTML = '★ АИРДРОП ВСКРЫТ' + BANG + ' ★';
    $('lootName').textContent = item.name;
    $('lootBy').textContent = 'забрал(а): ' + display;
    $('lootPts').textContent = '+' + item.pts;
    $('lootNote').textContent = note; $('lootNote').title = note;
    Art.drawLootIcon($('lootIcon'), item.key);
    lootEl.classList.remove('hidden', 'pop');
    void lootEl.offsetWidth;
    lootEl.classList.add('pop');
    lootUntil = now + 5.5;
  }

  function cmdHtml(c) { return '<span class="cmd">' + (c[0] === '!' ? BANG + esc(c.slice(1)) : esc(c)) + '</span>'; }

  function buildOrderCard() {
    const s = state;
    const rows = [
      ['water', 'Вода'], ['boil', 'Вскипятить'], ['cup', 'Чашка'], ['tea', 'Заварка'], ['pour', 'Залить кипятком'],
      ['brew', 'Настоять'], ['extras', 'Добавки'], ['stir', 'Размешать'], ['serve', 'Подать чай'],
    ];
    let html = '<div class="card-title"><span>ЧАЙ №' + roundNo + '</span><span>☕</span></div>';
    html += '<div class="order-name">' + esc(s.order.name) + '</div>';
    html += '<div class="order-sub">' + esc(orderSub(s.order)) + '</div>';
    // видно только 4 строки шагов; список сам подъезжает к текущему этапу
    html += '<div class="stepsView"><div class="stepsInner">';
    for (let i = 0; i < rows.length; i++) {
      html += '<div class="step" data-k="' + rows[i][0] + '"><i class="ico"></i><span class="lbl">' + rows[i][1] + '</span><span class="right"></span></div>';
      if (rows[i][0] === 'extras') {
        // у каждой добавки один и тот же вид «сколько/сколько нужно»; лишние (не из рецепта и не добавленные) прячутся
        html += '<div class="chips">' + EXTRAS.map(function (e) { return '<span class="chip" data-ex="' + e.key + '"></span>'; }).join('') + '<span class="chip" data-ex="none">без добавок</span></div>';
      }
    }
    html += '</div></div>';
    html += '<div class="zone-row"><span class="zlbl">СИНЯЯ ЗОНА</span><span class="zbar"><i></i></span><span class="ztime">--:--</span></div>';
    orderCard.innerHTML = html;
    ui.order = {}; ui.chips = {};
    ui.steps = { view: orderCard.querySelector('.stepsView'), inner: orderCard.querySelector('.stepsInner'), y: null };
    orderCard.querySelectorAll('.step').forEach(function (el) { ui.order[el.getAttribute('data-k')] = { el: el, right: el.querySelector('.right'), cls: '', html: '' }; });
    orderCard.querySelectorAll('.chip').forEach(function (el) { ui.chips[el.getAttribute('data-ex')] = { el: el, html: '', cls: '' }; });
    const zr = orderCard.querySelector('.zone-row');
    ui.zone = { row: zr, bar: zr.querySelector('.zbar i'), time: zr.querySelector('.ztime'), lbl: zr.querySelector('.zlbl'), cls: '', t: '', w: -1, tt: '' };
  }

  function updateOrderCard() {
    const s = state, o = ui.order;
    if (!o) return;
    function set(k, cls, right) {
      const e = o[k]; if (!e) return;
      const cl = 'step ' + cls;
      if (e.cls !== cl) { e.el.className = cl; e.cls = cl; }
      if (e.html !== right) { e.right.innerHTML = right; e.html = right; }
    }
    // полоска таймера; если готовка ускорена (энергетик), перед полоской горит значок «×1.4» — видно прямо в шаге,
    // а секунды показывают реальное оставшееся время (оно и тикает быстрее)
    function bar(pct, secs, fastMul) {
      const fast = fastMul > 1;
      const badge = fast ? '<span class="fast">×' + fmtMul(fastMul) + '</span>' : '';
      return badge + '<span class="bar' + (fast ? ' fastbar' : '') + '"' + (fast ? ' style="width:15px"' : '') + '><i style="width:' + Math.round(pct * 100) + '%"></i></span><span class="secs">' + Math.max(0, Math.round(secs)) + 'с</span>';
    }
    // пока таймер ещё не пошёл — вместо пустой полоски пишем, чего ждём
    function waitText(kind) {
      const q = (girl.action ? [girl.action] : []).concat(girl.queue);
      if (kind === 'boil') {
        const fi = q.findIndex(function (a) { return a.type === 'fill'; }), bi = q.findIndex(function (a) { return a.type === 'boil'; });
        if (fi >= 0 && (bi < 0 || fi < bi)) return 'набираю воду…';
        if (q.some(function (a) { return a.type === 'boil'; })) return 'несу на плиту…';
        return 'ставлю на плиту…';
      }
      if (kind === 'pour') return 'несу к чашке…';
      return 'ожидание…';
    }

    set('water', s.kettleWater ? 'done' : 'active', cmdHtml('!вода'));

    const eMul = ENERGY_MUL[state.buffs.energy] || 1;   // во сколько раз энергетик ускоряет кипение и настой
    if (s.boiled) set('boil', 'done', cmdHtml('!плита'));
    else if (s.kettleOnStove && s.boilStart > 0) set('boil', 'progress', bar(clamp((now - s.boilStart) / Math.max(0.001, s.boilEnd - s.boilStart), 0, 1), Math.max(0, Math.ceil(s.boilEnd - now)), eMul));
    else if (s.kettleOnStove) set('boil', 'wait', waitText('boil'));   // вода ещё набирается / чайник несут — таймер кипения не пошёл
    else set('boil', s.kettleWater ? 'active' : 'todo', cmdHtml('!плита'));

    set('cup', s.cupReady ? 'done' : 'active', cmdHtml('!чашка'));
    set('tea', s.teaLeaves ? 'done' : (s.cupReady ? 'active' : 'todo'), cmdHtml('!заварка'));

    if (s.poured) set('pour', 'done', cmdHtml('!налить'));
    else if (s.pourReq) set('pour', 'wait', waitText('pour'));         // уже несёт чайник к чашке
    else set('pour', (s.teaLeaves && s.boiled) ? 'active' : 'todo', cmdHtml('!налить'));

    if (s.brewed) set('brew', 'done', '');
    else if (s.poured) set('brew', 'progress', bar(clamp((now - s.brewStart) / Math.max(0.001, s.brewEnd - s.brewStart), 0, 1), Math.max(0, Math.ceil(s.brewEnd - now)), eMul));
    else set('brew', 'todo', cmdHtml('авто'));

    // добавки активны, только когда кипяток уже реально в чашке
    const res = checkOrder(s);
    const keys = orderKeys(s.order);
    const satisfied = res.ok;
    let exCls = 'todo', exRight = '';
    if (!keys.length) { exCls = s.poured ? (res.extra.length ? 'bad' : 'done') : 'todo'; }
    else if (satisfied) exCls = 'done';
    else if (s.poured && !s.served) exCls = res.extra.length ? 'bad' : 'active';
    set('extras', exCls, exRight);

    const req = s.order.req;
    let shownExtras = 0;
    EXTRAS.forEach(function (e) {
      const c = ui.chips[e.key]; if (!c) return;
      const need = needOf(req, e.key), have = s[e.key] || 0;
      const visible = need > 0 || have > 0;
      if (visible) shownExtras++;
      // одинаково у всех: «!лимон 1/1»; перебор — «!лимон 2/1» красным
      let html = '', cls = 'chip';
      if (visible) {
        html = BANG + esc(e.label) + ' ' + have + '/' + need;
        if (have > need) cls = 'chip over';
        else if (have === need) cls = 'chip done';
        else if (s.poured && !s.served) cls = 'chip active';
      }
      const hidden = !visible;
      if (c.html !== html) { c.el.innerHTML = html; c.html = html; }
      if (c.hidden !== hidden) { c.el.style.display = hidden ? 'none' : ''; c.hidden = hidden; }
      if (c.cls !== cls) { c.el.className = cls; c.cls = cls; }
    });
    const cn = ui.chips.none;
    if (cn) {
      const html = 'без добавок', hidden = shownExtras > 0, cls = 'chip' + (s.poured ? ' done' : '');
      if (cn.html !== html) { cn.el.innerHTML = html; cn.html = html; }
      if (cn.hidden !== hidden) { cn.el.style.display = hidden ? 'none' : ''; cn.hidden = hidden; }
      if (cn.cls !== cls) { cn.el.className = cls; cn.cls = cls; }
    }

    // помешивание: пока героиня не домешала — таймер, как у кипения и настоя
    if (!s.stirred) {
      if (!s.poured) set('stir', 'todo', cmdHtml('!мешать'));
      else if (!s.brewed) set('stir', 'wait', 'после настоя');
      else set('stir', 'active', cmdHtml('!мешать'));
    }
    else if (s.stirDone) set('stir', 'done', cmdHtml('!мешать'));
    else if (s.stirEnd > 0) set('stir', 'progress', bar(clamp((now - s.stirStart) / Math.max(0.001, s.stirEnd - s.stirStart), 0, 1), Math.max(0, Math.ceil(s.stirEnd - now))));
    else set('stir', 'wait', 'беру ложку…');
    set('serve', s.served ? 'done' : (s.poured && s.stirred && s.brewed ? 'active' : 'todo'), cmdHtml('!чай'));

    // синяя зона
    const z = ui.zone;
    if (z) {
      const zi = zoneInfo();
      let zcls, zlbl, zpct, ztime;
      if (!zi.on) { zcls = 'zone-row off'; zlbl = 'ЗОНА ВЫКЛ'; zpct = 1; ztime = '—'; }
      else if (phase === 'zoneout') { zcls = 'zone-row urgent'; zlbl = 'ЗОНА'; zpct = 0; ztime = '0:00'; }
      else if (phase !== 'play') { zcls = 'zone-row safe'; zlbl = 'ВНЕ ЗОНЫ'; zpct = 1; ztime = 'OK'; }
      else {
        const rem = zi.rem, urgent = zi.urgent;
        zcls = 'zone-row' + (urgent ? ' urgent' : '');
        zlbl = urgent ? 'ЗОНА' + '!' : (zi.mode === 'fog' ? 'ТУМАН' : zi.mode === 'pixels' ? 'ПИКСЕЛИ' : zi.mode === 'dome' ? 'КУПОЛ' : zi.mode === 'rain' ? 'ГРОЗА' : 'СИНЯЯ ЗОНА');
        zpct = clamp(rem / zi.total, 0, 1);
        ztime = Math.floor(rem / 60) + ':' + ('0' + Math.floor(rem % 60)).slice(-2);
      }
      if (z.cls !== zcls) { z.row.className = zcls; z.cls = zcls; }
      if (z.t !== zlbl) { z.lbl.innerHTML = fmt(zlbl); z.t = zlbl; }
      const w = Math.round(zpct * 100);
      if (z.w !== w) { z.bar.style.width = w + '%'; z.w = w; }
      if (z.tt !== ztime) { z.time.textContent = ztime; z.tt = ztime; }
    }

    // автоскролл шагов: в окне 4 строки, текущий этап держим на виду (обычно второй строкой)
    const sv = ui.steps;
    if (sv) {
      const keys = ['water', 'boil', 'cup', 'tea', 'pour', 'brew', 'extras', 'stir', 'serve'];
      let focus = null, fallback = null;
      for (let i = 0; i < keys.length; i++) {
        const e = o[keys[i]]; if (!e || e.cls === 'step done') continue;
        if (e.cls === 'step active' || e.cls === 'step wait' || e.cls === 'step progress') { focus = e.el; break; }
        if (!fallback) fallback = e.el;
      }
      if (!focus) focus = fallback || (o.serve && o.serve.el);
      if (focus) {
        const viewH = sv.view.clientHeight || 40;
        const maxY = Math.max(0, sv.inner.offsetHeight - viewH);
        const y = clamp(Math.round(focus.offsetTop - 10), 0, maxY);
        if (sv.y !== y) { sv.y = y; sv.inner.style.transform = 'translateY(' + (-y) + 'px)'; }
      }
    }
  }

  // активные бафы от аирдропа: компактные плашки «название ×множитель» (без фаз)
  function updateBuffBar() {
    updateBuffs();
    const s = state, b = s.buffs, sec = buffSec();
    const radioLeft = s.radioUntil > now ? Math.ceil(s.radioUntil - now) : 0;
    const eLeft = timedBuffLeft('energy'), mLeft = timedBuffLeft('medkit'), cLeft = timedBuffLeft('chicken');
    const stPan = (s.stock && s.stock.pan) || 0;
    const sig = (s.helmet ? 'h' : '') + '|' + b.energy + ':' + eLeft + '|' + b.medkit + ':' + mLeft + '|' + b.chicken + ':' + cLeft + '|' + stPan + '|r' + radioLeft;
    if (sig === ui.buffSig) return;
    ui.buffSig = sig;
    function chip(cls, label, val, title) {
      return '<span class="buff ' + cls + '" title="' + esc(title) + '"><b>' + esc(label) + '</b>' + (val ? ' <em>' + esc(val) + '</em>' : '') + '</span>';
    }
    let html = '';
    if (b.energy) html += chip('b-energy', 'энерг.', '×' + fmtMul(ENERGY_MUL[b.energy]) + ' · ' + eLeft + 'с', 'Энергетик: кипение и настой быстрее в ' + fmtMul(ENERGY_MUL[b.energy]) + ' раза, чайник кипит сильнее. Баф на время: ' + eLeft + ' с до снижения (активно ' + b.energy + ' из ' + BUFF_MAX + ', каждый энергетик — +' + sec + ' с).' + (b.energy > 1 ? ' Потом останется ×' + fmtMul(ENERGY_MUL[b.energy - 1]) + '.' : ''));
    if (b.medkit) html += chip('b-medkit', 'аптеч.', '×' + fmtMul(HEAL_MUL[b.medkit]) + ' · ' + mLeft + 'с', 'Аптечка: ' + G() + ' двигается и работает быстрее в ' + fmtMul(HEAL_MUL[b.medkit]) + ' раза. Баф на время: ' + mLeft + ' с до снижения (активно ' + b.medkit + ' из ' + BUFF_MAX + ', каждая аптечка — +' + sec + ' с).' + (b.medkit > 1 ? ' Потом останется ×' + fmtMul(HEAL_MUL[b.medkit - 1]) + '.' : ''));
    if (b.chicken) html += chip('b-chicken', 'курочка', '×' + CHICKEN_MUL[b.chicken].toFixed(1) + ' · ' + cLeft + 'с', 'Курочка: очки за команды ×' + CHICKEN_MUL[b.chicken].toFixed(1) + '. Баф на время: ' + cLeft + ' с до снижения (активно ' + b.chicken + ' из ' + BUFF_MAX + ', каждая курочка — +' + sec + ' с).' + (b.chicken > 1 ? ' Потом останется ×' + CHICKEN_MUL[b.chicken - 1].toFixed(1) + '.' : ''));
    if (stPan > 0) html += chip('b-pan b-stock', 'сковор.', stPan + ' шт. · !сковорода', 'Сковородка в рюкзаке: ' + stPan + ' шт. Сама не используется — напиши !сковорода, и ' + G() + ' сразу добавит время синему таймеру (+25% от времени зоны, не выше максимума из настроек; пока таймер почти полный, сковородка не тратится)');
    if (radioLeft) html += chip('b-radio', 'радио', '×' + RADIO_SP.toFixed(1) + ' · ' + radioLeft + 'с', 'Радио из доп. задания «Включить радио»: ' + G() + ' двигается и работает быстрее в ' + RADIO_SP.toFixed(1) + ' раза, пока играет музыка');
    buffBar.innerHTML = html;
    buffBar.classList.toggle('hidden', !html);
  }

  function updateBoard() {
    const arr = Array.from(scores.values()).sort(function (a, b) { return b.points - a.points; }).slice(0, 5);
    const sig = arr.map(function (e) { return e.display + ':' + e.points; }).join('|');
    if (sig === ui.boardSig) return;
    ui.boardSig = sig;
    let html = '<div class="card-title"><span>★ ОТРЯД</span><span>🏆</span></div>';
    if (!arr.length) html += '<div class="brow empty">пока никого…</div>';
    else arr.forEach(function (e, i) {
      html += '<div class="brow"><span class="bn" style="color:' + esc(nickColor(e.color)) + '">' + (i + 1) + '. ' + esc(e.display) + '</span><span class="bp">' + e.points + '</span></div>';
    });
    boardCard.innerHTML = html;
  }

  const SRC_TAGS = { twitch: 'Twitch', yt: 'YouTube', kick: 'Kick', vk: 'VK' };
  function updateFeed() {
    if (!ui.feedDirty) return;
    ui.feedDirty = false;
    chatFeed.innerHTML = feed.map(function (e) {
      if (e.kind === 'sys') return '<div class="fl sys">★ ' + fmt(e.text) + '</div>';
      // у команд (из чата и из поля теста) справа значок: зелёная галочка — прошла, красный крестик — нет
      const mark = e.status === 'ok' ? '<span class="mark ok">✓</span>' : e.status === 'fail' ? '<span class="mark fail">✗</span>' : '';
      const cls = e.kind + (e.status && e.kind !== 'chat' ? ' ' + e.status : '');
      // метка платформы, откуда пришло сообщение (Twitch / YouTube / Kick / VK), — та же расцветка, что в настройках
      const srcHtml = SRC_TAGS[e.src] ? '<span class="src ' + e.src + '">' + SRC_TAGS[e.src] + '</span>' : '';
      return '<div class="fl ' + cls + '">' + srcHtml + '<b style="color:' + esc(nickColor(e.color)) + '">' + esc(e.nick) + '</b>: <span class="t">' + fmt(e.text) + '</span>' + mark + '</div>';
    }).join('');
  }

  function showToast(html, dur) {
    toastEl.innerHTML = html; toastEl.classList.remove('hidden');
    toastUntil = now + (dur || 5);
  }

  // карточка доп. заданий: 4 строки «название · команда · +очки», выполненные зачёркнуты
  const extraCard = $('extraCard');
  function buildExtraCard() {
    let html = '<div class="card-title"><span>★ ДОП. ЗАДАНИЯ</span><span>+очки</span></div>';
    bonusTasks.forEach(function (b) {
      const t = TASK_BY_KEY['bonus:' + b.key];
      html += '<div class="xrow" data-k="' + t.key + '"><span class="xname">' + esc(t.label) + '</span><span class="xcmd">' + fmt(t.cmd) + '</span><span class="xpts">+' + t.pts + '</span></div>';
    });
    extraCard.innerHTML = html;
    extraCard.classList.remove('empty');
  }
  // выполняемые задания зачёркиваются; через 10 секунд строка плавно сворачивается и исчезает,
  // а освободившееся место занимает лента чата
  function updateExtraCard() {
    let leaving = 0;
    bonusTasks.forEach(function (b) {
      const row = extraCard.querySelector('.xrow[data-k="' + b.key + '"]');
      if (!row) return;
      const t = TASK_BY_KEY['bonus:' + b.key];
      row.classList.toggle('done', b.done);
      row.title = b.done ? 'Выполнил(а): ' + b.by + ' · +' + Math.round(t.pts * pointMul()) + ' очков' : 'Необязательное задание: напиши ' + t.cmd + ' в чат, пока ' + G() + ' свободна';
      if (b.done && b.removeAt && now >= b.removeAt && !b.removing) {
        b.removing = true;
        row.classList.add('out');
        setTimeout(function () {
          if (row.parentNode === extraCard) extraCard.removeChild(row);
          if (!extraCard.querySelector('.xrow')) extraCard.classList.add('empty');   // все задания выполнены — сворачиваем и заголовок
        }, 420);
      }
      if (b.removing) leaving++;
    });
    if (leaving === bonusTasks.length && bonusTasks.length && bonusTasks.every(function (b) { return b.removing; })) extraCard.classList.add('empty');
  }

  // компактная подсказка-бегущая строка внизу левой панели (вместо окна «помощи»)
  const TICKER_TIPS = [
    'Что делать с чаем — в карточке слева, команды пиши в чат: {g} всё сделает сама',
    'Пока чайник греется — параллельно готовь чашку: !чашка и !заварка',
    'Добавки — после !налить: !сахар · !молоко · !лимон · !мята · !малина; любую можно до трёх раз, но всё сверх рецепта — перебор: чай испорчен, а переборщившему штраф −10',
    'Настоялось? Размешай: !мешать — и подавай: !чай',
    'Аирдроп: первый !лут вскрывает посылку — энергетик, аптечка и курочка дают баф на время, а сковородка лежит в рюкзаке, пока не напишешь !сковорода (добавит время синей зоне)',
    'Зона идёт — не зевай: накроет кухню — весь отряд теряет 20% очков; сковородка из аирдропа отбивает её, пока есть заряды',
    'Буря выбивает окно (на закате — пыльная, ночью на Викенди — снежная): работа стоит, пока чат не задёрнет штору трижды — !штору ×3; каждый, кто задёрнул штору, получает +10 за каждое своё «!штору», штора потом 10 секунд держится и плавно открывается',
    'Доп. задание «!радио» включает музыку: пока она играет, {g} работает и двигается быстрее (×1.3), длительность — в настройках',
    'Доп. задания необязательны, но за них дают бонусные очки — успей сделать, пока {g} свободна',
    'Просто подурачиться: !танец и !погладить',
  ];
  let tickerIdx = -1, tickerNextAt = 0;
  function updateTicker() {
    if (now < tickerNextAt) return;
    tickerNextAt = now + 13;
    tickerIdx = (tickerIdx + 1) % TICKER_TIPS.length;
    const el = $('tickerText');
    el.innerHTML = fmt(T(TICKER_TIPS[tickerIdx]));
    el.style.animation = 'none';
    void el.offsetWidth;
    el.style.animation = '';
  }

  /* ---------- чаты стрима (Twitch / YouTube / Kick / VK) и настройки ---------- */
  let neonName = prefs.neonTitle;               // заголовок неоновой вывески (обновляется при вводе)
  function neonText() { return neonName || 'Чаёвня'; }
  function setNeonName(v) {
    neonName = String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, 24);
    if (prefs.neonTitle !== neonName) { prefs.neonTitle = neonName; savePrefs(); }
    const el = $('neonPreview'); if (el) el.textContent = neonText();
  }
  function chatProxyBases() { return [prefs.chatProxy].concat(ChatKit.DEFAULT_PROXY_BASES || []); }
  ChatKit.setProxyBases(chatProxyBases());

  function deliverChat(msg) {
    onChat({ login: msg.login, display: msg.display, color: msg.color }, msg.text, { showAll: true, src: msg.platform || '' });
  }

  const twitch = new ChatKit.TwitchChat({
    onMessage: function (msg) { deliverChat(msg); },
    onStatus: function (status, info) { setConnStatus('twitch', status, info); },
  });
  const youtube = new ChatKit.YouTubeChat({
    onMessage: function (msg) { deliverChat(msg); },
    onStatus: function (status, info) { setConnStatus('yt', status, info); },
  });
  const kick = new ChatKit.KickChat({
    onMessage: function (msg) { deliverChat(msg); },
    onStatus: function (status, info) { setConnStatus('kick', status, info); },
  });
  const vk = new ChatKit.VKChat({
    onMessage: function (msg) { deliverChat(msg); },
    onStatus: function (status, info) { setConnStatus('vk', status, info); },
  });
  const chatState = {
    twitch: { status: 'disconnected', info: '' },
    yt: { status: 'disconnected', info: '' },
    kick: { status: 'disconnected', info: '' },
    vk: { status: 'disconnected', info: '' },
  };
  const CHAT_STATUS_EL = { twitch: 'connStatus', yt: 'ytStatus', kick: 'kickStatus', vk: 'vkStatus' };
  function anyChatConnected() {
    return chatState.twitch.status === 'connected' || chatState.yt.status === 'connected' || chatState.kick.status === 'connected' || chatState.vk.status === 'connected';
  }
  function refreshDemoFromChats() {
    // хотя бы один чат подключён — демо-боты выключаются; если все отвалились с ошибкой — демо возвращается
    if (anyChatConnected()) {
      if (prefs.demo) { prefs.demo = false; $('demoCheck').checked = false; savePrefs(); }
      return;
    }
    const failed = chatState.twitch.status === 'error' || chatState.yt.status === 'error' || chatState.kick.status === 'error' || chatState.vk.status === 'error';
    if (failed && !prefs.demo) {
      prefs.demo = true; $('demoCheck').checked = true; savePrefs();
      demo.nextAt = Math.min(demo.nextAt, now + 0.5);
    }
  }
  function renderChatStatus(key) {
    const el = $(CHAT_STATUS_EL[key]); if (!el) return;
    const st = chatState[key].status, info = chatState[key].info;
    let text = '', cls = 'set-status';
    if (st === 'connected') {
      cls = 'set-status ok';
      if (key === 'twitch') text = 'Подключено к #' + twitch.channel;
      else if (key === 'yt') text = info || ('YouTube: ' + (youtube.title || youtube.videoId || 'эфир'));
      else if (key === 'vk') text = info || vk._connectedInfo();
      else text = info || ('Kick: ' + kick.slug + (kick.live ? '' : ' (не в эфире)'));
    } else if (st === 'connecting') {
      if (key === 'twitch') text = 'Подключаюсь к #' + twitch.channel + '…';
      else if (key === 'yt') text = info || 'Подключаюсь к YouTube…';
      else if (key === 'vk') text = info || 'Подключаюсь к VK…';
      else text = info || 'Подключаюсь к Kick…';
    } else if (st === 'error') {
      cls = 'set-status err';
      text = info || 'Ошибка подключения';
    } else {
      text = key === 'twitch' ? (prefs.demo ? 'Демо-чат (боты)' : 'Не подключено') : 'Не подключено';
    }
    el.textContent = text;
    el.className = cls;
  }
  function setConnStatus(key, status, info) {
    chatState[key] = { status: status, info: info || '' };
    refreshDemoFromChats();
    renderChatStatus('twitch'); renderChatStatus('yt'); renderChatStatus('kick'); renderChatStatus('vk');
  }

  function doConnect() {
    const ch = $('channelInput').value.trim();
    prefs.channel = ch; savePrefs(); ensureAudio();
    if (!ch) { setConnStatus('twitch', 'error', 'Впиши ник канала, например missa_tea'); return; }
    twitch.connect(ch);
  }
  function doConnectYt() {
    const v = $('ytInput').value.trim();
    prefs.ytChannel = v;
    if ($('ytKeyInput')) prefs.ytApiKey = $('ytKeyInput').value.trim().slice(0, 200);
    sanitizePrefs(); savePrefs(); ensureAudio();
    ChatKit.setProxyBases(chatProxyBases());
    // пустой ввод и пустой ключ в официальном режиме проверит сам YouTubeChat и покажет подсказку в строке статуса
    youtube.connect(v, { mode: prefs.ytMode, apiKey: prefs.ytApiKey });
  }
  function doConnectKick() {
    const raw = $('kickInput').value.trim();
    const slug = ChatKit.cleanKick(raw);
    if (slug && /^[a-z0-9_][a-z0-9_-]{1,29}$/.test(slug)) {
      prefs.kickChannel = slug;
      if ($('kickInput').value !== slug) $('kickInput').value = slug;
    } else prefs.kickChannel = raw;
    sanitizePrefs(); savePrefs(); ensureAudio();
    if (!raw) { setConnStatus('kick', 'error', 'Впиши ник канала Kick, например xqc'); return; }
    kick.connect(raw);
  }
  function doConnectVk() {
    const raw = $('vkInput').value.trim();
    const slug = ChatKit.cleanVk(raw);
    if (slug && /^[a-z0-9_.-]{3,60}$/.test(slug)) {
      prefs.vkChannel = slug;
      if ($('vkInput').value !== slug) $('vkInput').value = slug;
    } else prefs.vkChannel = raw;
    sanitizePrefs(); savePrefs(); ensureAudio();
    ChatKit.setProxyBases(chatProxyBases());
    if (!raw) { setConnStatus('vk', 'error', 'Впиши ник канала VK Видео Live или ссылку live.vkvideo.ru/ник'); return; }
    vk.connect(raw);
  }
  function sendTest(inputEl) {
    const inp = inputEl && inputEl.value !== undefined ? inputEl : $('testInput');
    let val = inp.value.trim(); if (!val) return;
    if (val[0] !== '!') val = '!' + val;
    inp.value = '';
    ensureAudio();
    onChat({ login: 'ты', display: 'ты', color: '#ffd166' }, val, { showAll: false, test: true });
  }

  /* ---------- настройки: привязка элементов ---------- */
  const TIMER_FIELDS = [
    ['tBoil', 'boilSec'], ['tBrew', 'brewSec'], ['tPresent', 'presentSec'], ['tZone', 'zoneSec'],
    ['tAirMin', 'airDelayMin'], ['tAirMax', 'airDelayMax'], ['tAirFall', 'airFall'], ['tAirLife', 'airLife'],
    ['lootMin', 'lootMin'], ['lootMax', 'lootMax'], ['buffSec', 'buffSec'],
    ['tStormFirst', 'stormFirst'], ['tStormSec', 'stormSec'], ['tStormGap', 'stormGap'], ['tStormNeed', 'stormNeed'], ['tCurtainHold', 'curtainHold'],
    ['tRadioSec', 'radioSec'],
  ];
  const ZONE_HINTS = {
    wall: 'Синяя стена с искрами ползёт справа налево и к концу варки накрывает кухню.',
    fog: 'Синий туман поднимается снизу волнистой пеленой и затапливает кухню.',
    pixels: 'Синие пиксельные блоки съедают экран с краёв к центру.',
    dome: 'Синяя энергетическая сфера с сеткой и бегущими дугами сжимается от краёв к центру.',
    rain: 'Синяя гроза: сверху набегают тучи, ливень усиливается, сверкают молнии.',
    warn: 'Тихо, пока не останется время на предупреждение: тогда синеет по краям.',
    off: 'Зона выключена: чай можно не торопить.',
  };
  const ZONE_STORM_HINT = ' В любом режиме (даже при «Выкл») периодически налетает буря (на закате — пыльная, ночью — снежная) и выбивает окно: пока она идёт, вся работа стоит — даже начатая, таймеры чайника и настоя замирают, а команды не выполняются. Работает только !штора: три сообщения задёргивают штору и оставляют бурю за окном (каждому +10 за каждое его «!штору»), штора висит ещё 10 секунд и плавно открывается; не успели — буря утихнет сама секунд через 22 (или будет ждать !штору, если включена галочка «Буря не стихает сама»), но таймер большой зоны всё это время тикает, а когда зона накроет кухню, весь отряд потеряет 20% очков.';
  (function buildSkinUI() {
    $('hairStyle').innerHTML = HAIR_STYLES.map(function (st) { return '<option value="' + st.key + '">' + esc(st.name) + '</option>'; }).join('');
    function fill(el, colors) {
      el.innerHTML = Object.keys(colors).map(function (k) {
        const c = colors[k];
        const base = c.base || ('rgb(' + c.rgb.join(',') + ')');
        return '<button type="button" class="sw" data-key="' + k + '" title="' + esc(c.name) + '" style="--c:' + base + ';--d:' + (c.dark || base) + '"></button>';
      }).join('');
    }
    fill($('hairColors'), SKINS.hair);
    fill($('eyeColors'), SKINS.eyes);
    fill($('neonColors'), SKINS.neon || {});
    if ($('outfitStyle')) {
      $('outfitStyle').innerHTML = OUTFIT_STYLES.map(function (st) { return '<option value="' + st.key + '">' + esc(st.name) + '</option>'; }).join('');
      fill($('outfitColors'), SKINS.outfits || {});
    }
  })();

  function syncPrefsUI() {
    $('channelInput').value = prefs.channel;
    if ($('ytInput')) $('ytInput').value = prefs.ytChannel;
    if ($('ytKeyInput')) $('ytKeyInput').value = prefs.ytApiKey;
    document.querySelectorAll('#ytModes .mode-btn').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-ytmode') === prefs.ytMode); });
    if ($('ytKeyRow')) $('ytKeyRow').classList.toggle('hidden', prefs.ytMode !== 'official');
    if ($('ytOfficialHint')) $('ytOfficialHint').classList.toggle('hidden', prefs.ytMode !== 'official');
    if ($('ytWarn')) $('ytWarn').classList.toggle('hidden', prefs.ytMode === 'official');
    if ($('kickInput')) $('kickInput').value = prefs.kickChannel;
    if ($('vkInput')) $('vkInput').value = prefs.vkChannel;
    if ($('neonTitleInput')) $('neonTitleInput').value = prefs.neonTitle;
    neonName = prefs.neonTitle;
    $('girlNameInput').value = prefs.girlName;
    if ($('radioGirlName')) $('radioGirlName').textContent = G();
    if ($('neonPreview')) $('neonPreview').textContent = neonText();
    $('demoCheck').checked = prefs.demo;
    $('soundCheck').checked = prefs.sound;
    $('feedCheck').checked = prefs.feed;
    $('stormCheck').checked = prefs.stormOn;
    $('stormEndlessCheck').checked = prefs.stormEndless;
    $('testBarCheck').checked = prefs.testBar;
    $('testBar').classList.toggle('hidden', !prefs.testBar);
    TIMER_FIELDS.forEach(function (f) { $(f[0]).value = prefs[f[1]]; });
    document.querySelectorAll('#zoneModes .mode-btn').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-zone') === prefs.zoneMode); });
    document.querySelectorAll('#skyModes .mode-btn').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-sky') === prefs.skyMode); });
    $('zoneHint').textContent = (ZONE_HINTS[prefs.zoneMode] || '') + ZONE_STORM_HINT;
    $('hairStyle').value = prefs.hairStyle;
    if ($('outfitStyle')) $('outfitStyle').value = prefs.outfitStyle;
    document.querySelectorAll('#outfitColors .sw').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-key') === prefs.outfitColor); });
    // у костюма-скелета свой чёрно-белый цвет: палитра одежды не действует, показываем подсказку и приглушаем кружки
    if ($('outfitColors')) {
      const skelOn = prefs.outfitStyle === 'skeleton';
      $('outfitColors').style.opacity = skelOn ? '0.45' : '';
      $('outfitColors').style.pointerEvents = skelOn ? 'none' : '';
    }
    if ($('outfitHint')) $('outfitHint').classList.toggle('hidden', prefs.outfitStyle !== 'skeleton');
    document.querySelectorAll('#hairColors .sw').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-key') === prefs.hairColor); });
    document.querySelectorAll('#eyeColors .sw').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-key') === prefs.eyeColor); });
    document.querySelectorAll('#neonColors .sw').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-key') === prefs.neonColor); });
    chatFeed.classList.toggle('hidden', !prefs.feed);
  }
  function restartZoneTimer() { state.zoneEnd = now + effZone(); state.zoneWarned = false; }

  // сразу применяем изменённую настройку к тому, что идёт прямо сейчас
  function applyTimingNow(key) {
    const s = state;
    if (key === 'boilSec' && s.kettleOnStove && !s.boiled) s.boilEnd = s.boilStart + effBoil();
    else if (key === 'brewSec' && s.poured && !s.brewed) s.brewEnd = s.brewStart + effBrew();
    else if (key === 'zoneSec') restartZoneTimer();
    else if ((key === 'lootMin' || key === 'lootMax') && phase === 'play') planDrops();
    else if (key === 'stormSec' && s.storm) s.storm.until = s.storm.startAt + stormLife();
    else if (key === 'stormNeed' && s.storm) s.storm.need = prefs.stormNeed;
    else if (key === 'stormOn') { if (!prefs.stormOn) s.storm = null; else if (phase === 'play' && !s.storm) s.stormNextAt = now + stormFirst(); }
    else if (key === 'stormFirst' && phase === 'play' && !s.storm) s.stormNextAt = now + stormFirst();
    else if (key === 'stormGap' && phase === 'play' && !s.storm) s.stormNextAt = Math.min(s.stormNextAt, now + stormGap());
    else if (key === 'curtainHold' && s.curtainUntil > now) s.curtainUntil = Math.min(s.curtainUntil, now + CURTAIN_CLOSE + curtainHold() + CURTAIN_OPEN);
  }
  TIMER_FIELDS.forEach(function (f) {
    const el = $(f[0]), key = f[1];
    el.addEventListener('change', function () {
      prefs[key] = el.value === '' ? DEFAULTS[key] : el.value;
      sanitizePrefs(); savePrefs(); syncPrefsUI();
      applyTimingNow(key);
    });
  });
  $('stormCheck').addEventListener('change', function (e) {
    prefs.stormOn = !!e.target.checked; sanitizePrefs(); savePrefs(); syncPrefsUI(); applyTimingNow('stormOn');
  });
  $('stormEndlessCheck').addEventListener('change', function (e) {
    prefs.stormEndless = !!e.target.checked; sanitizePrefs(); savePrefs(); syncPrefsUI();
  });
  document.querySelectorAll('#zoneModes .mode-btn').forEach(function (b) {
    b.addEventListener('click', function () {
      prefs.zoneMode = b.getAttribute('data-zone'); sanitizePrefs(); savePrefs(); syncPrefsUI(); restartZoneTimer();
    });
  });
  document.querySelectorAll('#skyModes .mode-btn').forEach(function (b) {
    b.addEventListener('click', function () {
      prefs.skyMode = b.getAttribute('data-sky'); sanitizePrefs(); savePrefs(); syncPrefsUI();
    });
  });
  $('hairStyle').addEventListener('change', function (e) { prefs.hairStyle = e.target.value; sanitizePrefs(); savePrefs(); applySkin(); syncPrefsUI(); });
  $('outfitStyle').addEventListener('change', function (e) {
    prefs.outfitStyle = e.target.value;
    // «Костюм-скелет» — готовый образ как на референсе: длинные белые волосы (потом причёску и цвет можно менять свободно)
    if (prefs.outfitStyle === 'skeleton') { prefs.hairStyle = 'long'; prefs.hairColor = 'snow'; }
    sanitizePrefs(); savePrefs(); applySkin(); syncPrefsUI();
  });
  function onSwatch(id, key) {
    $(id).addEventListener('click', function (e) {
      const b = e.target && e.target.closest ? e.target.closest('.sw') : null; if (!b) return;
      prefs[key] = b.getAttribute('data-key'); sanitizePrefs(); savePrefs(); applySkin(); syncPrefsUI();
    });
  }
  onSwatch('hairColors', 'hairColor'); onSwatch('eyeColors', 'eyeColor'); onSwatch('outfitColors', 'outfitColor');
  // цвет неона применяется сразу, без перезапуска
  $('neonColors').addEventListener('click', function (e) {
    const b = e.target && e.target.closest ? e.target.closest('.sw') : null; if (!b) return;
    prefs.neonColor = b.getAttribute('data-key'); sanitizePrefs(); savePrefs(); syncPrefsUI();
  });

  $('settingsClose').addEventListener('click', function () { $('settings').classList.add('hidden'); });
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape') $('settings').classList.add('hidden'); });
  // настройки открываются кликом по самой героине (кнопки в углу нет — она только для стримера):
  // координаты клика переводим из экранных в логические 480×270 и проверяем прямоугольник вокруг неё
  const gameCanvas = $('game');
  function girlHit(e) {
    const r = gameCanvas.getBoundingClientRect();
    if (!r.width || !r.height) return false;
    const lx = (e.clientX - r.left) / r.width * 480, ly = (e.clientY - r.top) / r.height * 270;
    const gx = Math.round(girl.x);
    return lx >= gx - 30 && lx <= gx + 30 && ly >= 112 && ly <= 212;
  }
  gameCanvas.addEventListener('click', function (e) {
    if (!girlHit(e)) return;
    ensureAudio();
    $('settings').classList.toggle('hidden');
  });
  gameCanvas.addEventListener('mousemove', function (e) {
    gameCanvas.style.cursor = girlHit(e) && $('settings').classList.contains('hidden') ? 'pointer' : 'default';
  });
  /* --- чат Twitch --- */
  $('connectBtn').addEventListener('click', doConnect);
  $('disconnectBtn').addEventListener('click', function () { twitch.disconnect(); });
  $('channelInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') doConnect(); });
  $('channelInput').addEventListener('input', function (e) { prefs.channel = e.target.value.trim().slice(0, 30); savePrefs(); });
  $('channelInput').addEventListener('change', function () { sanitizePrefs(); savePrefs(); });
  /* --- чат YouTube --- */
  $('ytConnectBtn').addEventListener('click', doConnectYt);
  $('ytDisconnectBtn').addEventListener('click', function () { youtube.disconnect(); });
  $('ytInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') doConnectYt(); });
  $('ytInput').addEventListener('input', function (e) { prefs.ytChannel = e.target.value.trim().slice(0, 200); savePrefs(); });
  $('ytInput').addEventListener('change', function () { sanitizePrefs(); savePrefs(); syncPrefsUI(); });
  // переключатель «Официальный (API-ключ)» / «Неофициальный (без ключа)»
  document.querySelectorAll('#ytModes .mode-btn').forEach(function (b) {
    b.addEventListener('click', function () {
      const next = b.getAttribute('data-ytmode') === 'official' ? 'official' : 'unofficial';
      const changed = prefs.ytMode !== next;
      prefs.ytMode = next; sanitizePrefs(); savePrefs(); syncPrefsUI();
      // если YouTube уже подключался другим способом — закрываем старое подключение, чтобы не смешивать режимы
      if (changed && chatState.yt.status !== 'disconnected') youtube.disconnect();
    });
  });
  $('ytKeyInput').addEventListener('input', function (e) { prefs.ytApiKey = e.target.value.trim().slice(0, 200); savePrefs(); });
  $('ytKeyInput').addEventListener('change', function () { sanitizePrefs(); savePrefs(); syncPrefsUI(); });
  $('ytKeyInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') doConnectYt(); });
  /* --- чат Kick --- */
  $('kickConnectBtn').addEventListener('click', doConnectKick);
  $('kickDisconnectBtn').addEventListener('click', function () { kick.disconnect(); });
  $('kickInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') doConnectKick(); });
  $('kickInput').addEventListener('input', function (e) { prefs.kickChannel = e.target.value.trim().slice(0, 80); savePrefs(); });
  $('kickInput').addEventListener('change', function () { sanitizePrefs(); savePrefs(); syncPrefsUI(); });
  /* --- чат VK Видео Live --- */
  $('vkConnectBtn').addEventListener('click', doConnectVk);
  $('vkDisconnectBtn').addEventListener('click', function () { vk.disconnect(); });
  $('vkInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') doConnectVk(); });
  $('vkInput').addEventListener('input', function (e) { prefs.vkChannel = e.target.value.trim().slice(0, 200); savePrefs(); });
  $('vkInput').addEventListener('change', function () { sanitizePrefs(); savePrefs(); syncPrefsUI(); });
  /* --- неоновая вывеска: заголовок вводится отдельно от ников каналов --- */
  $('neonTitleInput').addEventListener('input', function (e) { setNeonName(e.target.value); });
  $('neonTitleInput').addEventListener('change', function () { sanitizePrefs(); savePrefs(); syncPrefsUI(); });
  $('neonTitleInput').addEventListener('blur', function () { sanitizePrefs(); savePrefs(); syncPrefsUI(); });
  // Имя можно стереть полностью: пустое поле — это «зовут по умолчанию» (в подсказке-плейсхолдере видно «Тяпа»),
  // поэтому во время набора поле не перезаписывается и стереть его до конца ничего не мешает. Окончательно
  // выравниваем (пробелы, длина) только при уходе из поля / нажатии Enter.
  function readGirlName(commit) {
    const el = $('girlNameInput');
    const clean = String(el.value == null ? '' : el.value).replace(/\s+/g, ' ').trim().slice(0, 16);
    prefs.girlName = clean;   // может быть и пустым: G() тогда вернёт имя по умолчанию
    if (commit && el.value !== clean) el.value = clean;
    savePrefs();
    if ($('radioGirlName')) $('radioGirlName').textContent = clean || DEFAULTS.girlName;
  }
  $('girlNameInput').addEventListener('input', function () { readGirlName(false); });
  $('girlNameInput').addEventListener('change', function () { readGirlName(true); });
  $('girlNameInput').addEventListener('blur', function () { readGirlName(true); });
  $('demoCheck').addEventListener('change', function (e) {
    prefs.demo = e.target.checked; savePrefs();
    renderChatStatus('twitch'); renderChatStatus('yt'); renderChatStatus('kick'); renderChatStatus('vk');
    if (prefs.demo) demo.nextAt = now + 0.4;
  });
  $('soundCheck').addEventListener('change', function (e) { prefs.sound = e.target.checked; savePrefs(); if (prefs.sound) { ensureAudio(); sfx('done'); } });
  $('feedCheck').addEventListener('change', function (e) { prefs.feed = e.target.checked; savePrefs(); chatFeed.classList.toggle('hidden', !prefs.feed); });
  $('testBtn').addEventListener('click', function () { sendTest(); });
  $('testInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') sendTest(); });
  // компактное поле теста над бегущей строкой (включается галочкой в настройках или ?test=1)
  $('quickTestBtn').addEventListener('click', function () { sendTest($('quickTestInput')); });
  $('quickTestInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') sendTest($('quickTestInput')); });
  $('testBarCheck').addEventListener('change', function (e) { prefs.testBar = !!e.target.checked; savePrefs(); syncPrefsUI(); });
  $('stage').addEventListener('pointerdown', ensureAudio);
  document.addEventListener('keydown', ensureAudio, { once: true });
  syncPrefsUI();
  renderChatStatus('twitch'); renderChatStatus('yt'); renderChatStatus('kick'); renderChatStatus('vk');

  /* ---------- масштабирование под окно / OBS ---------- */
  function fit() {
    const st = $('stage');
    const k = Math.min(window.innerWidth / 480, window.innerHeight / 270);
    const x = (window.innerWidth - 480 * k) / 2, y = (window.innerHeight - 270 * k) / 2;
    st.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + k + ')';
  }
  window.addEventListener('resize', fit);
  fit();

  /* ---------- главный цикл ---------- */
  let lastFrame = performance.now() / 1000;
  let uiAcc = 0;
  function frame(ts) {
    const t = ts / 1000;
    let dt = t - lastFrame; lastFrame = t;
    if (!(dt > 0)) dt = 0;
    if (dt > 0.1) dt = 0.1;
    now = t;
    update(dt);
    render();
    uiAcc += dt;
    if (uiAcc >= 0.1) {
      uiAcc = 0;
      updateOrderCard();
      updateExtraCard();
      updateBoard();
      updateBuffBar();
    }
    updateFeed();
    updateTicker();
    requestAnimationFrame(frame);
  }

  buildOrderCard();
  buildExtraCard();
  updateExtraCard();
  updateOrderCard();
  updateBoard();
  updateBuffBar();
  addFeed({ kind: 'sys', text: 'Чай №1: ' + state.order.name + ' (' + orderSub(state.order) + ')' });
  say('Всем привет! Заварим чай? ♥', 4);

  if (params.get('connect') !== '0') {
    if (prefs.channel) twitch.connect(prefs.channel);
    if (prefs.ytChannel) youtube.connect(prefs.ytChannel, { mode: prefs.ytMode, apiKey: prefs.ytApiKey });
    if (prefs.kickChannel) kick.connect(prefs.kickChannel);
    if (prefs.vkChannel) vk.connect(prefs.vkChannel);
  }

  requestAnimationFrame(frame);

  // для отладки и автотестов
  window.__chaevnya = {
    onChat: onChat, prefs: prefs, twitch: twitch, youtube: youtube, kick: kick, vk: vk, chatState: chatState, girl: girl, savePrefs: savePrefs, applySkin: applySkin, syncPrefsUI: syncPrefsUI, setNeonName: setNeonName,
    get state() { return state; }, get view() { return v; }, get phase() { return phase; }, get now() { return now; },
    get roundNo() { return roundNo; }, get scores() { return scores; }, get particles() { return particles; },
    get airdrop() { return activeDrop(); }, get drops() { return drops; }, get dropsPlanned() { return dropsPlanned; }, get dropsArmed() { return dropsArmed; },
    get zoneTime() { return effZone(); }, get zoneInfo() { return zoneInfo(); }, get zoneView() { return zoneView(); }, get presentEnd() { return presentEnd; },
    get neon() { return neonText(); }, get chatPulseAt() { return chatPulseAt; }, get bonusTasks() { return bonusTasks; }, get bonusFx() { return bonusFx; }, get plane() { return fly; },    get storm() { return state.storm; }, get stormView() { return stormView(); }, get stormNextAt() { return state.stormNextAt; },
    rebuildOrder: buildOrderCard, get floats() { return floats; },
    get testBarShown() { return prefs.testBar; },
    get radioUntil() { return state.radioUntil; }, get radioOn() { return radioOn(); },
    get curtainView() { return curtainView(); }, get curtainUntil() { return state.curtainUntil; }, get skyView() { return skyView(); },
  };
})();
