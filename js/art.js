/* Чаёвня — пиксельная отрисовка сцены (canvas 480x270, всё рисуется кодом, без картинок) */
(function () {
  'use strict';

  const W = 480, H = 270, ITEM_Y = 200;
  const STATION = { sink: 186, stove: 244, cup: 310, pantry: 376, tray: 424 };

  const P = {
    wall: '#2a2040', wall2: '#31264c', wallDot: '#3d2f5c',
    cTop: '#c98a58', cSeam: '#b0764a', cLip: '#96603c', cFront: '#7d4d33',
    panel: '#8f5a3a', panelIn: '#835134', handle: '#e8c07a',
    skin: '#ffd9b8', skinShade: '#f2b994', blush: '#ff9aa8', blushSoft: '#f9b3bc',
    hair: '#f48fb1', hairDark: '#c96b8e', hairLight: '#ffc0d6',
    iris: '#5b4bb8', irisLight: '#8a7be0', lash: '#4a2a44',
    dress: '#6c7bf0', dressShade: '#4d5ac4', apron: '#fff3e0', apronShade: '#ecd5b8',
    metal: '#cfd6e4', metalShade: '#98a2b8', metalLight: '#eef2fa', metalDark: '#7d879c', handleDark: '#4a3f52',
    cup: '#fff3e0', cupShade: '#ecd5b8', cupRim: '#ffe6cf',
    bow: '#7ee0d0', bowDark: '#4bb8a8', pink: '#ff8fb3', gold: '#ffd166',
  };

  function px(ctx, x, y, w, h, c) {
    ctx.fillStyle = c;
    ctx.fillRect(Math.round(x), Math.round(y), Math.ceil(w), Math.ceil(h));
  }

  function glow(ctx, x, y, r, color) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    ctx.restore();
  }

  function alpha(ctx, a, fn) {
    ctx.save(); ctx.globalAlpha = a; fn(); ctx.restore();
  }

  /* ---------------- фон ---------------- */

  function drawWall(ctx) {
    px(ctx, 0, 0, W, H, P.wall);
    for (let x = 0; x < W; x += 32) px(ctx, x, 0, 16, 200, P.wall2);
    for (let y = 26; y < 190; y += 30) {
      for (let x = (Math.floor(y / 30) % 2 ? 24 : 8); x < W; x += 32) {
        px(ctx, x, y, 2, 2, P.wallDot);
        px(ctx, x + 7, y + 9, 1, 1, P.wallDot);
      }
    }
    px(ctx, 0, 0, W, 8, '#3b2d59');
    px(ctx, 0, 8, W, 2, '#1c1430');
    px(ctx, 0, 10, W, 1, '#4a3a70');
  }

  const STARS = [[176, 36], [192, 50], [224, 30], [216, 64], [182, 68], [246, 56], [198, 40], [232, 72]];
  // Декоративный самолёт за окном: пролетает в одну из сторон, из него выпрыгивают
  // пиксельные парашютисты или мини-аирдропы. Рисуется только внутри стекла (клип по окну).
  function drawWindowFly(ctx, fly, t) {
    if (!fly || !fly.active) return;
    ctx.save();
    ctx.beginPath(); ctx.rect(165, 23, 92, 74); ctx.clip();
    const d = fly.dir >= 0 ? 1 : -1;
    // самолёт (только пока в пределах окна)
    if (fly.x > 150 && fly.x < 272) {
      const x = Math.round(fly.x), y = Math.round(fly.y);
      const rx = function (dx, w) { return d > 0 ? x + dx : x - dx - w + 1; };
      const c1 = '#cfdcf6', c2 = '#93a7d4', c3 = '#62749f';
      px(ctx, rx(-9, 18), y - 1, 18, 3, c1);          // фюзеляж
      px(ctx, rx(-9, 18), y + 1, 18, 1, c2);
      px(ctx, rx(9, 2), y, 2, 1, c1);                 // нос
      px(ctx, rx(4, 4), y - 2, 4, 1, '#7fd6ff');      // кабина
      px(ctx, rx(-2, 2), y - 4, 2, 4, c2);            // крылья
      px(ctx, rx(-2, 2), y + 2, 2, 4, c3);
      px(ctx, rx(-9, 2), y - 4, 2, 3, c2);            // хвост
      px(ctx, rx(-10, 1), y, 1, 1, (Math.floor(t * 4) % 2) === 0 ? '#ff6b6b' : '#ffd166');   // маячок
    }
    // «пассажиры»: пиксельные человечки с куполами или мини-дропы
    for (let i = 0; i < fly.jumpers.length; i++) {
      const j = fly.jumpers[i];
      const x = Math.round(j.x), y = Math.round(j.y);
      if (y > 100) continue;
      const fade = Math.max(0, Math.min(1, (98 - y) / 10));   // растворяются у подоконника
      if (fade <= 0.03) continue;
      ctx.globalAlpha = fade;
      const open = Math.min(1, j.t / 0.25);                    // купол раскрывается
      // парашютисты бывают только четырёх цветов: оранжевый, жёлтый, синий, зелёный — других не дано
      const PARA = ['#ff9a3c', '#ffd23c', '#4a9cff', '#4fd06a'];
      const PARA_DK = ['#c96a22', '#c99a22', '#2a6cd0', '#2f9a4a'];
      if (open < 0.5) {
        // только выпрыгнул — компактная фигурка
        px(ctx, x - 1, y - 1, 3, 4, j.kind === 'pixels' ? PARA[j.hue % PARA.length] : '#e05858');
        if (j.kind === 'pixels') px(ctx, x - 1, y - 1, 3, 1, PARA_DK[j.hue % PARA_DK.length]);
        px(ctx, x - 1, y + 3, 1, 2, '#0c1028'); px(ctx, x + 1, y + 3, 1, 2, '#0c1028');
      } else if (j.kind === 'pixels') {
        const c = PARA[j.hue % PARA.length], dk = PARA_DK[j.hue % PARA_DK.length];
        px(ctx, x - 4, y - 6, 9, 1, c); px(ctx, x - 3, y - 7, 7, 1, c); px(ctx, x - 5, y - 5, 11, 1, c); px(ctx, x - 2, y - 8, 5, 1, c);
        px(ctx, x - 5, y - 4, 11, 1, dk);
        px(ctx, x - 2, y - 4, 5, 1, c + 'cc');
        px(ctx, x - 4, y - 4, 1, 2, '#0c1028'); px(ctx, x + 3, y - 4, 1, 2, '#0c1028');
        px(ctx, x - 1, y - 1, 3, 3, c); px(ctx, x, y - 1, 1, 3, '#ffffff');
        px(ctx, x - 1, y + 2, 1, 2, '#0c1028'); px(ctx, x + 1, y + 2, 1, 2, '#0c1028');
      } else {
        // мини-аирдроп: зелёный полосатый купол и красный ящичек
        px(ctx, x - 5, y - 9, 11, 2, '#4fd06a'); px(ctx, x - 4, y - 11, 9, 2, '#3f9a4f');
        px(ctx, x - 4, y - 7, 2, 2, '#2f7a3c'); px(ctx, x, y - 7, 2, 2, '#2f7a3c'); px(ctx, x + 4, y - 7, 1, 2, '#2f7a3c');
        px(ctx, x - 3, y - 5, 1, 2, '#0c1028'); px(ctx, x + 3, y - 5, 1, 2, '#0c1028');
        px(ctx, x - 3, y - 3, 7, 6, '#b23a3a'); px(ctx, x - 3, y - 3, 7, 1, '#e05858');
        px(ctx, x - 2, y - 3, 1, 6, '#1a1428'); px(ctx, x + 2, y - 3, 1, 6, '#1a1428');
        px(ctx, x - 1, y - 1, 3, 2, '#3d66c8');
      }
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  // Небо за окном. night — луна и звёзды; sunset — закат Мирамара: раскалённое небо полосами,
  // солнце у горизонта, облака, холмы и кактусы. Что рисовать, решает view.sky.mode (настройка «Небо за окном»).
  function drawSky(ctx, t, sky) {
    const mode = sky && sky.mode === 'sunset' ? 'sunset' : 'night';
    ctx.save();
    ctx.beginPath(); ctx.rect(165, 23, 92, 74); ctx.clip();
    if (mode === 'night') {
      // ночное небо полосами: от тёмно-синего к чуть более светлому у горизонта
      px(ctx, 165, 23, 92, 9, '#0d1336');
      px(ctx, 165, 32, 92, 11, '#121a44');
      px(ctx, 165, 43, 92, 12, '#182254');
      px(ctx, 165, 55, 92, 12, '#1f2d66');
      px(ctx, 165, 67, 92, 11, '#263876');
      px(ctx, 165, 78, 92, 10, '#2d4384');
      px(ctx, 165, 88, 92, 9, '#344d90');
      // звёзды: мерцают
      STARS.concat([[170, 28], [206, 24], [238, 62], [174, 50], [252, 34], [244, 72]].map(function (p, i) { return [(p[0] + 1) % 2 ? p[0] : p[0] + 3, p[1]]; })).forEach(function (st, i) {
        const tw = 0.35 + 0.6 * Math.abs(Math.sin(t * 1.4 + i * 1.3));
        alpha(ctx, tw, function () { px(ctx, st[0], st[1], i % 5 === 0 ? 2 : 1, i % 5 === 0 ? 2 : 1, '#fff6d6'); });
        if (i % 5 === 0) { alpha(ctx, tw * 0.5, function () { px(ctx, st[0] - 1, st[1] + 0, 4, 1, '#fff6d6'); px(ctx, st[0], st[1] - 1, 1, 4, '#fff6d6'); }); }
      });
      // луна с мягким гало, кратерами и лёгким дымчатым облачком
      glow(ctx, 236, 42, 24, 'rgba(255,236,180,0.26)');
      glow(ctx, 236, 42, 10, 'rgba(255,244,205,0.30)');
      px(ctx, 232, 35, 8, 1, '#fff0c2'); px(ctx, 230, 36, 12, 1, '#fff0c2');
      px(ctx, 229, 37, 14, 10, '#ffe9b0'); px(ctx, 230, 47, 12, 1, '#ffe9b0'); px(ctx, 232, 48, 8, 1, '#f2d695');
      px(ctx, 236, 40, 3, 3, '#e6cf96'); px(ctx, 233, 44, 2, 2, '#ecd79e'); px(ctx, 239, 45, 2, 1, '#ecd79e'); px(ctx, 238, 37, 2, 2, '#f6e2ad');
      px(ctx, 235, 39, 1, 1, '#fff6d6');
      // тонкие ночные облака
      px(ctx, 176, 55, 26, 1, 'rgba(96,124,204,0.42)'); px(ctx, 182, 56, 18, 1, 'rgba(70,96,176,0.38)');
      px(ctx, 224, 62, 28, 1, 'rgba(96,124,204,0.38)'); px(ctx, 230, 63, 16, 1, 'rgba(70,96,176,0.34)');
      px(ctx, 168, 38, 14, 1, 'rgba(90,116,196,0.30)'); px(ctx, 250, 50, 7, 1, 'rgba(90,116,196,0.30)');
      // Заснеженный Викенди: дальние снежные горы, заснеженные холмы, ёлки в снегу
      // горный массив
      px(ctx, 165, 82, 92, 15, '#2f457e');
      px(ctx, 172, 80, 12, 2, '#2f457e'); px(ctx, 180, 76, 10, 6, '#2f457e'); px(ctx, 200, 80, 14, 2, '#2f457e');
      px(ctx, 214, 74, 12, 7, '#2f457e'); px(ctx, 230, 79, 12, 5, '#2f457e'); px(ctx, 244, 78, 13, 6, '#2f457e');
      // снежные шапки и освещённые луной склоны
      px(ctx, 184, 76, 3, 2, '#ffffff'); px(ctx, 181, 78, 8, 2, '#dfeaff'); px(ctx, 179, 80, 12, 2, '#a9c0e8'); px(ctx, 177, 82, 16, 1, '#829fd6');
      px(ctx, 218, 74, 4, 2, '#ffffff'); px(ctx, 215, 76, 10, 2, '#dfeaff'); px(ctx, 213, 78, 14, 2, '#a9c0e8'); px(ctx, 211, 80, 18, 1, '#829fd6');
      px(ctx, 248, 78, 4, 1, '#ffffff'); px(ctx, 245, 79, 11, 2, '#dfeaff'); px(ctx, 243, 81, 15, 2, '#a9c0e8');
      px(ctx, 200, 81, 8, 1, '#dfeaff'); px(ctx, 172, 81, 6, 1, '#dfeaff');
      // заснеженные холмы
      px(ctx, 165, 89, 92, 6, '#3f5896');
      px(ctx, 188, 87, 20, 2, '#3f5896'); px(ctx, 226, 86, 14, 3, '#3f5896'); px(ctx, 250, 88, 7, 1, '#3f5896');
      px(ctx, 190, 87, 16, 1, '#e4eeff'); px(ctx, 228, 86, 10, 1, '#e4eeff'); px(ctx, 252, 88, 4, 1, '#e4eeff');
      // снежная равнина с лунными бликами
      px(ctx, 165, 94, 92, 3, '#8ea9d8');
      px(ctx, 168, 94, 20, 1, '#c7d9f4'); px(ctx, 198, 94, 26, 1, '#b3c9ea'); px(ctx, 232, 94, 18, 1, '#c7d9f4');
      px(ctx, 165, 96, 92, 1, '#bfd3f0');
      alpha(ctx, 0.30 + 0.08 * Math.sin(t * 1.1), function () { px(ctx, 170, 95, 9, 1, '#ffffff'); px(ctx, 196, 96, 12, 1, '#ffffff'); px(ctx, 228, 95, 7, 1, '#ffffff'); });
      // ёлки в снегу (вместо кактусов)
      const fir = function (fx, by, sc) {
        // ствол
        px(ctx, fx, by - 2, 2, 3, '#101d38');
        // ярусы лап: тёмная зелень + снег сверху
        px(ctx, fx - 4 * sc, by - 6, 10 * sc, 2, '#173b46'); px(ctx, fx - 3 * sc, by - 6, 8 * sc, 1, '#e8f2ff');
        px(ctx, fx - 3 * sc, by - 9, 8 * sc, 3, '#1c4650'); px(ctx, fx - 2 * sc, by - 9, 6 * sc, 1, '#f4f9ff'); px(ctx, fx - 3 * sc, by - 8, 2 * sc, 1, '#cfe0f8');
        px(ctx, fx - 2 * sc, by - 12, 6 * sc, 3, '#21525a'); px(ctx, fx - 1 * sc, by - 12, 4 * sc, 1, '#ffffff'); px(ctx, fx - 2 * sc, by - 11, 1 * sc, 1, '#cfe0f8');
        px(ctx, fx - 1 * sc, by - 14, 4 * sc, 2, '#21525a'); px(ctx, fx, by - 15, 2 * sc, 1, '#ffffff'); px(ctx, fx - 1 * sc, by - 14, 2 * sc, 1, '#f4f9ff');
      };
      fir(180, 95, 1); fir(248, 95, 1); fir(198, 94, 0.6);
      // редкие снежинки, кружащиеся в ночном воздухе
      for (let i = 0; i < 14; i++) {
        const sx = 166 + ((i * 29 + t * (4 + (i % 3) * 2)) % 90), sy = 23 + ((i * 37 + t * (7 + (i % 4) * 3)) % 70);
        alpha(ctx, 0.35 + 0.4 * Math.abs(Math.sin(t * 1.7 + i)), function () { px(ctx, sx, sy, 1, 1, '#ffffff'); });
      }
    } else {
      // закат Мирамара: полосы от фиолетово-синего к раскалённому золоту у горизонта
      px(ctx, 165, 23, 92, 8, '#2b1a4a');
      px(ctx, 165, 31, 92, 11, '#5a2350');
      px(ctx, 165, 42, 92, 12, '#9c2f4a');
      px(ctx, 165, 54, 92, 12, '#d24a3c');
      px(ctx, 165, 66, 92, 12, '#f07e38');
      px(ctx, 165, 78, 92, 12, '#ffb14a');
      px(ctx, 165, 90, 92, 7, '#ffd77a');
      // первые звёзды в тёмной верхней полосе
      [[176, 26], [212, 28], [248, 25], [232, 33]].forEach((s, i) => {
        const a = 0.35 + 0.4 * Math.abs(Math.sin(t * 1.2 + i * 1.7));
        alpha(ctx, a, () => px(ctx, s[0], s[1], 1, 1, '#fff6d6'));
      });
      // солнце у горизонта (пиксельный диск с мягким гало)
      glow(ctx, 232, 75, 28, 'rgba(255,214,120,0.55)');
      px(ctx, 230, 67, 4, 1, '#ffe9a8'); px(ctx, 228, 68, 8, 1, '#ffe9a8');
      px(ctx, 227, 69, 10, 1, '#ffe9a8'); px(ctx, 226, 70, 12, 4, '#ffe9a8');
      px(ctx, 226, 74, 12, 2, '#ffd166'); px(ctx, 227, 76, 10, 1, '#ffd166'); px(ctx, 228, 77, 8, 1, '#ffc04a');
      // полосы облаков: тёмные сверху, с огненной подсветкой снизу
      [[172, 40, 22, '#6e2a55'], [214, 36, 30, '#532250'], [196, 47, 26, '#7c2e56'], [236, 52, 22, '#8a3352'], [170, 55, 18, '#a23a50'], [222, 62, 34, '#b8433f'], [186, 63, 16, '#c24a3c']].forEach((c, i) => {
        px(ctx, c[0], c[1], c[2], 2, c[3]);
        px(ctx, c[0] + 2, c[1] + 2, c[2] - 4, 1, i < 3 ? '#8a3352' : '#ff9a4a');
      });
      // дальние холмы и ближние скалы
      px(ctx, 165, 85, 92, 12, '#6a2a52');
      px(ctx, 172, 83, 12, 2, '#6a2a52'); px(ctx, 180, 81, 10, 2, '#6a2a52'); px(ctx, 200, 83, 14, 2, '#6a2a52');
      px(ctx, 214, 80, 10, 3, '#6a2a52'); px(ctx, 230, 82, 12, 3, '#6a2a52'); px(ctx, 244, 84, 12, 1, '#6a2a52');
      px(ctx, 165, 92, 92, 5, '#3a1a42');
      px(ctx, 190, 90, 18, 2, '#3a1a42'); px(ctx, 226, 89, 12, 3, '#3a1a42'); px(ctx, 250, 91, 7, 1, '#3a1a42');
      px(ctx, 165, 95, 92, 2, '#2a1230');
      // кактусы-силуэты
      px(ctx, 180, 88, 2, 10, '#24102e'); px(ctx, 177, 91, 2, 4, '#24102e'); px(ctx, 178, 94, 2, 1, '#24102e');
      px(ctx, 183, 90, 2, 3, '#24102e'); px(ctx, 182, 92, 1, 1, '#24102e');
      px(ctx, 246, 92, 2, 6, '#24102e'); px(ctx, 244, 93, 2, 3, '#24102e'); px(ctx, 248, 94, 2, 2, '#24102e');
    }
    ctx.restore();
  }

  // Разбитое окно: буря выбила почти всё стекло — зияет огромная рваная дыра, сквозь которую
  // видно пыльную мглу; по краям рамы торчат осколки, во все стороны разбегаются трещины,
  // внутри проёма крутится песчаный вихрь. Рисуется под рамой и под шторой (штора закрывает дыру).
  function drawBrokenGlass(ctx, t, amt, night) {
    const X0 = 165, Y0 = 23, X1 = 257, Y1 = 97;
    const poly = function (pts, fill, stroke) {
      ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath();
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke(); }
    };
    ctx.save();
    ctx.globalAlpha = amt == null ? 1 : Math.max(0, Math.min(1, amt));
    ctx.beginPath(); ctx.rect(X0, Y0, 92, 74); ctx.clip();

    // 1. Вместо стекла — пыльная мгла за окном (сверху темнее, снизу светится песок)
    const g = ctx.createLinearGradient(0, Y0, 0, Y1);
    if (night) {                       // ночью за выбитым окном — тёмная снежная мгла (ночь, а не день)
      g.addColorStop(0, '#0d1432'); g.addColorStop(0.45, '#1c2b52'); g.addColorStop(0.8, '#364d7e'); g.addColorStop(1, '#637cac');
    } else {
      g.addColorStop(0, '#5a3a24'); g.addColorStop(0.45, '#a56f36'); g.addColorStop(0.8, '#d9a04e'); g.addColorStop(1, '#f2c878');
    }
    ctx.fillStyle = g; ctx.fillRect(X0, Y0, 92, 74);
    if (night) {                       // холодное свечение снежной мглы в проёме
      glow(ctx, 211, 60, 34, 'rgba(170,196,240,0.22)');
      glow(ctx, 211, 60, 14, 'rgba(190,210,246,0.24)');
    }

    // 2. Вихри пыли в проёме (закручиваются по кругу)
    const spin = t * 3.2;
    for (let i = 0; i < 5; i++) {
      const cx = 206 + i * 9 + Math.sin(t * 1.3 + i) * 4, cy = 42 + i * 8 + Math.cos(t * 1.1 + i * 2) * 4;
      ctx.strokeStyle = (night ? 'rgba(190,210,244,' : 'rgba(255,228,160,') + ((night ? 0.42 : 0.30) + 0.20 * Math.sin(t * 4 + i)).toFixed(3) + ')';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(cx, cy, 13 + i * 2, 5 + (i % 2) * 2, 0.35, spin + i, spin + i + 2.0); ctx.stroke();
    }
    // песчинки, летящие сквозь дыру в комнату
    for (let i = 0; i < 16; i++) {
      const ph = ((t * (0.6 + (i % 5) * 0.12) + i * 0.137) % 1 + 1) % 1;
      const sx = 178 + (i * 37) % 72, sy = 30 + (i * 23) % 58;
      const x = sx - ph * 34, y = sy + ph * 20;
      if (night) {
        // снежинки, летящие из проёма в комнату
        for (let k = 0; k < 2; k++) {
          const j = (i * 7 + k * 11) % 23, sxp = 170 + (j * 31) % 82, syp = 28 + (j * 17) % 62;
          const ph2 = ((t * (0.55 + (j % 5) * 0.1) + j * 0.173) % 1 + 1) % 1;
          ctx.fillStyle = 'rgba(214,228,250,' + (0.75 * (1 - ph2)).toFixed(3) + ')';
          ctx.fillRect(Math.round(sxp - ph2 * 28 - Math.sin(t * 3 + j) * 3), Math.round(syp + ph2 * 20), 2, 2);
        }
        continue;
      }
      ctx.fillStyle = 'rgba(255,232,170,' + (0.50 * (1 - ph)).toFixed(3) + ')';
      ctx.fillRect(Math.round(x), Math.round(y), 2, 1);
    }

    // 3. Остатки стекла по краям рамы: полупрозрачные полосы + зубцы-осколки, торчащие внутрь
    const GL = 'rgba(150,198,240,0.50)', ED = 'rgba(232,246,255,0.92)', GL2 = 'rgba(196,226,250,0.72)';
    ctx.fillStyle = GL;
    ctx.fillRect(X0, Y0, 92, 5); ctx.fillRect(X0, Y0, 5, 74); ctx.fillRect(X1 - 5, Y0, 5, 74); ctx.fillRect(X0, Y1 - 5, 92, 5);
    // верхние зубцы (вниз)
    [[166,174,36],[175,183,44],[184,192,34],[193,202,46],[203,211,37],[212,221,43],[222,231,33],[232,240,45],[241,250,36],[250,258,42]].forEach(function (z, i) {
      poly([[z[0], Y0 + 4], [z[1], Y0 + 4], [(z[0] + z[1]) / 2 + (i % 2 ? 1.5 : -1.5), z[2]]], i % 2 ? GL2 : GL, ED);
    });
    // левые зубцы (вправо)
    [[26,36,177],[37,47,174],[48,58,182],[59,69,175],[70,80,181],[81,91,174]].forEach(function (z, i) {
      poly([[X0 + 4, z[0]], [X0 + 4, z[1]], [z[2], (z[0] + z[1]) / 2 + (i % 2 ? 1.5 : -1.5)]], i % 2 ? GL2 : GL, ED);
    });
    // правые зубцы (влево)
    [[25,35,246],[36,46,250],[47,57,243],[58,68,249],[69,79,242],[80,90,247]].forEach(function (z, i) {
      poly([[X1 - 4, z[0]], [X1 - 4, z[1]], [z[2], (z[0] + z[1]) / 2 + (i % 2 ? -1.5 : 1.5)]], i % 2 ? GL2 : GL, ED);
    });
    // нижние зубцы (вверх)
    [[167,176,86],[177,186,92],[187,196,83],[197,206,93],[207,216,84],[217,226,92],[227,236,85],[237,246,93],[247,256,86]].forEach(function (z, i) {
      poly([[z[0], Y1 - 4], [z[1], Y1 - 4], [(z[0] + z[1]) / 2 + (i % 2 ? 1.5 : -1.5), z[2]]], i % 2 ? GL2 : GL, ED);
    });

    // 4. Трещины, разбегающиеся от дыры к самой раме
    const crack = function (x0, y0, x1, y1, sd) {
      const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
      for (let i = 0; i <= n; i++) {
        const k = i / Math.max(1, n);
        const jx = (i % 4 === 1) ? ((i + sd) % 2 ? 1 : -1) : 0;
        const jy = (i % 4 === 3) ? ((i + sd) % 2 ? -1 : 1) : 0;
        px(ctx, Math.round(x0 + (x1 - x0) * k) + jx, Math.round(y0 + (y1 - y0) * k) + jy, 1, 1, 'rgba(236,247,255,0.9)');
      }
    };
    crack(196, 33, 173, 24, 1); crack(207, 57, 166, 52, 2); crack(196, 64, 168, 84, 3);
    crack(205, 80, 196, 95, 4); crack(226, 26, 219, 24, 5); crack(246, 30, 252, 24, 6);
    crack(251, 56, 256, 62, 7); crack(240, 84, 248, 95, 8); crack(212, 22, 205, 25, 9);

    // 5. Пара особо крупных осколков, ещё держащихся на раме
    poly([[166, 26], [190, 24], [178, 40]], GL2, ED);
    poly([[246, 24], [257, 26], [257, 44], [250, 38]], GL2, ED);
    poly([[257, 78], [257, 95], [238, 96], [247, 84]], GL2, ED);
    poly([[165, 74], [176, 86], [165, 92]], GL2, ED);
    // одиночные осколки, повисшие в проёме
    poly([[222, 58], [229, 55], [226, 64]], GL2, ED);
    poly([[206, 66], [212, 63], [210, 71]], GL, ED);
    poly([[238, 62], [244, 60], [241, 68]], GL, ED);
    ctx.restore();
  }

  // Анимация разбития окна: в момент старта бури от удара по стеклу (центр окна) разбегаются трещины,
  // вспыхивает блик, а потом из проёма веером вылетают осколки стекла и падают вниз под тяжестью.
  // el — секунд с начала бури; 0..~1.8 с. Рисуется поверх неба и под рамой/подоконником.
  function drawWindowBreak(ctx, t, el, brokenAmt) {
    const X0 = 165, Y0 = 23, X1 = 257, Y1 = 97, cx = 207, cy = 57;
    const clamp01 = function (x) { return Math.max(0, Math.min(1, x)); };
    ctx.save();
    // 1. Трещины от удара: быстро растут от центра к раме, потом тают, уступая место дыре
    if (el < 0.8) {
      ctx.save();
      ctx.beginPath(); ctx.rect(X0, Y0, 92, 74); ctx.clip();
      const grow = clamp01(el / 0.36), fade = 1 - clamp01((el - 0.3) / 0.5);
      for (let i = 0; i < 12; i++) {
        const ang = i * 2.399 + 0.35, len = (22 + (i % 4) * 9) * grow;
        ctx.strokeStyle = 'rgba(240,250,255,' + (0.9 * fade).toFixed(3) + ')';
        ctx.lineWidth = i % 3 === 0 ? 1.5 : 1;
        ctx.beginPath(); ctx.moveTo(cx, cy);
        for (let k = 1; k <= 5; k++) {
          const r = len * k / 5, j = (k % 2 ? 1 : -1) * 2.2;
          ctx.lineTo(Math.round(cx + Math.cos(ang) * r + Math.cos(ang + 1.57) * j), Math.round(cy + Math.sin(ang) * r + Math.sin(ang + 1.57) * j));
        }
        ctx.stroke();
      }
      if (el < 0.16) {                       // белая звёздочка удара
        const s0 = 1 - el / 0.16;
        ctx.fillStyle = 'rgba(255,255,255,' + (0.9 * s0).toFixed(3) + ')';
        ctx.fillRect(cx - 5, cy - 1, 11, 2); ctx.fillRect(cx - 1, cy - 5, 2, 11);
      }
      ctx.restore();
    }
    // 2. Вспышка-блик в момент удара
    if (el < 0.32) {
      const k = 1 - el / 0.32, rr = 10 + el * 150;
      const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, rr);
      g.addColorStop(0, 'rgba(255,250,235,' + (0.75 * k).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(255,240,210,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, rr, 0, Math.PI * 2); ctx.fill();
    }
    // 3. Осколки: вылетают из окна в стороны и вниз, кувыркаются, к ~1.7 с опадают
    if (el > 0.05 && el < 1.8) {
      const age = el - 0.05;
      for (let i = 0; i < 26; i++) {
        const ang = i * 2.399 + 0.4, sp = 44 + ((i * 37) % 76);
        const vx = Math.cos(ang) * sp * (i % 3 === 0 ? 0.55 : 1.05), vy = Math.sin(ang) * sp * 0.62 - 34;
        const x = cx + vx * age, y = cy + vy * age + 88 * age * age;
        if (x < 132 || x > 292 || y > 206) continue;
        const sz = 2.4 + ((i * 7) % 5) * 0.8;
        const rot = age * (3.2 + (i % 5)) * (i % 2 ? 1 : -1) + i;
        const al = (1 - clamp01((age - 1.0) / 0.75)) * (0.72 + (i % 3) * 0.1);
        if (al <= 0.02) continue;
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(rot) * sz * 1.9, y + Math.sin(rot) * sz * 1.9);
        ctx.lineTo(x + Math.cos(rot + 2.4) * sz, y + Math.sin(rot + 2.4) * sz);
        ctx.lineTo(x + Math.cos(rot + 4.35) * sz * 0.95, y + Math.sin(rot + 4.35) * sz * 0.95);
        ctx.closePath();
        ctx.fillStyle = i % 3 === 0 ? 'rgba(220,240,255,' + al.toFixed(3) + ')' : (i % 3 === 1 ? 'rgba(150,198,240,' + al.toFixed(3) + ')' : 'rgba(120,160,220,' + al.toFixed(3) + ')');
        ctx.fill();
        if (i % 4 === 0) { ctx.strokeStyle = 'rgba(244,252,255,' + (al * 0.8).toFixed(3) + ')'; ctx.lineWidth = 1; ctx.stroke(); }
      }
      // стеклянная пыльца — мелкие искры, вспыхивающие на лету
      for (let i = 0; i < 14; i++) {
        const aa = i * 1.7, xx = cx + Math.cos(aa) * (18 + (i * 13) % 44) * age, yy = cy + Math.sin(aa) * 20 * age + 60 * age * age;
        const al = (1 - clamp01(age / 0.9)) * 0.85;
        if (al > 0.02) { ctx.fillStyle = 'rgba(255,250,230,' + al.toFixed(3) + ')'; ctx.fillRect(Math.round(xx), Math.round(yy), 1, 1); }
      }
    }
    ctx.restore();
  }

  function drawWindow(ctx, t, fly, sky, storm) {
    const X0 = 165, Y0 = 23, X1 = 257, Y1 = 97;
    px(ctx, 160, 18, 102, 84, '#7a4e34');
    px(ctx, 160, 18, 102, 2, '#a06a45');
    px(ctx, 165, 23, 92, 74, '#131838');
    drawSky(ctx, t, sky);
    drawWindowFly(ctx, fly, t);
    const st = storm && typeof storm === 'object' ? storm : (storm ? { el: 9, a: 1 } : null);
    const el = st ? (st.el == null ? 9 : st.el) : -1;
    const broke = st ? Math.max(0, Math.min(1, (el - 0.1) / 0.55)) : 0;
    // блик на целом стекле (пока оно не разбито)
    if (broke < 0.9) {
      ctx.save();
      ctx.beginPath(); ctx.rect(X0, Y0, 92, 74); ctx.clip();
      alpha(ctx, (1 - broke) * 0.35, function () {
        for (let i = 0; i < 9; i++) px(ctx, 176 + i * 2, 80 - i * 2, 2, 1, '#dff0ff');
        for (let i = 0; i < 5; i++) px(ctx, 188 + i * 2, 86 - i * 2, 2, 1, '#dff0ff');
        for (let i = 0; i < 4; i++) px(ctx, 244 + i * 2, 36 - i * 2, 2, 1, '#dff0ff');
      });
      ctx.restore();
    }
    if (broke > 0) drawBrokenGlass(ctx, t, broke, !sky || sky.mode !== 'sunset');
    if (st && el >= 0 && el < 1.8) drawWindowBreak(ctx, t, el, broke);
    // рама
    px(ctx, 209, 23, 3, 74, '#7a4e34');
    px(ctx, 165, 57, 92, 3, '#7a4e34');
    px(ctx, 165, 23, 92, 1, '#0c1028');
    px(ctx, 165, 23, 1, 74, '#0c1028');
    // подоконник + росток
    px(ctx, 154, 102, 114, 4, '#a06b46');
    px(ctx, 154, 102, 114, 1, '#c98a58');
    px(ctx, 154, 106, 114, 2, '#5c3826');
    px(ctx, 246, 96, 8, 6, '#d98a5c');
    px(ctx, 248, 90, 4, 6, '#4fb57e');
    px(ctx, 244, 92, 4, 4, '#69d39a');
    px(ctx, 252, 91, 4, 4, '#69d39a');
  }

  // Штора на окне: карниз и ткань, задёрнутая на долю closed (0..1). Во время бури каждое «!штора»
  // двигает край ткани дальше (1/3 → 2/3 → 3/3); после бури штора висит закрытой и плавно уезжает влево.
  function drawCurtain(ctx, cv, t) {
    if (!cv || !(cv.closed > 0.002)) return;
    const c = Math.max(0, Math.min(1, cv.closed));
    const X0 = 157, TOP = 20, BOT = 100, FULL = 106;
    const W = Math.max(3, Math.round(FULL * c));
    ctx.save();
    // карниз с наконечниками
    px(ctx, 151, 15, 118, 3, '#3a2430');
    px(ctx, 151, 15, 118, 1, '#6b4652');
    px(ctx, 149, 13, 4, 7, '#c9a24a'); px(ctx, 267, 13, 4, 7, '#c9a24a');
    px(ctx, 149, 13, 1, 7, '#f0d488'); px(ctx, 267, 13, 1, 7, '#f0d488');
    // кольца на карнизе
    for (let rx = X0 + 2; rx < X0 + W; rx += 7) px(ctx, rx, 18, 2, 3, '#e0b45c');
    // ткань: складки вертикальными полосами
    const fold = ['#7c2038', '#9c2c48', '#bd425f', '#8e2742'];
    for (let x = 0; x < W; x++) {
      const band = Math.floor((x + 1) / 5) % 4;
      const wave = Math.sin(x * 0.9 + t * 1.6) > 0.75 ? 1 : 0;   // лёгкая рябь по ткани
      px(ctx, X0 + x, TOP, 1, BOT - TOP, fold[(band + wave) % 4]);
    }
    // верхний сбор и золотая тесьма
    px(ctx, X0, TOP, W, 3, '#5e1a2e');
    px(ctx, X0, TOP + 3, W, 1, '#e0b45c');
    // нижний край: золотая кайма и фестоны
    px(ctx, X0, BOT - 4, W, 1, '#e0b45c');
    px(ctx, X0, BOT - 3, W, 3, '#641a30');
    for (let x = 0; x + 4 <= W; x += 8) px(ctx, X0 + x, BOT, 5, 2, '#641a30');
    // ведущий край (пока штора не закрыта до конца) — плотный рулон с кисточкой
    if (c < 0.999) {
      const ex = X0 + W;
      px(ctx, ex - 2, TOP, 3, BOT - TOP + 1, '#5e1a2e');
      px(ctx, ex - 1, TOP, 1, BOT - TOP + 1, '#e0b45c');
      px(ctx, ex - 2, BOT + 1, 3, 5, '#e0b45c'); px(ctx, ex - 1, BOT + 6, 1, 3, '#c9a24a');
    }
    // тень от шторы на стене/окне
    px(ctx, X0 + W, TOP, 2, BOT - TOP, 'rgba(10,6,20,0.28)');
    ctx.restore();
  }

  function drawJar(ctx, x, baseY, w, h, fill, lidC, labelC) {
    px(ctx, x, baseY - h, w, h, fill);
    px(ctx, x, baseY - h, 1, h, 'rgba(255,255,255,0.35)');
    px(ctx, x + w - 2, baseY - h + 2, 2, h - 2, 'rgba(0,0,0,0.18)');
    px(ctx, x - 1, baseY - h - 3, w + 2, 3, lidC);
    px(ctx, x + 1, baseY - h - 5, w - 2, 2, lidC);
    if (labelC) {
      px(ctx, x + 2, baseY - Math.floor(h / 2) - 3, w - 4, 7, labelC);
      px(ctx, x + 3, baseY - Math.floor(h / 2), w - 6, 1, 'rgba(0,0,0,0.25)');
    }
  }

  function drawShelf(ctx) {
    const Y = 112;
    px(ctx, 322, Y, 152, 4, '#8a5a3c');
    px(ctx, 322, Y, 152, 1, '#b07a52');
    px(ctx, 332, Y + 4, 3, 6, '#6b4029');
    px(ctx, 462, Y + 4, 3, 6, '#6b4029');
    drawJar(ctx, 328, Y, 16, 20, '#e0526e', '#f2c14e', '#fff3e0');
    drawJar(ctx, 349, Y, 16, 22, '#ffcf5c', '#d98a5c', '#fff3e0');
    drawJar(ctx, 370, Y, 16, 19, '#69d39a', '#c9d1e0', null);
    drawJar(ctx, 391, Y, 18, 24, '#3c8f6e', '#d9a066', '#fff3e0');
    px(ctx, 394, Y - 14, 3, 5, '#2f7a5b'); px(ctx, 399, Y - 16, 3, 7, '#2f7a5b');
    // заварник-декор
    px(ctx, 416, Y - 12, 22, 12, '#e8a15c'); px(ctx, 416, Y - 12, 22, 2, '#f6c084');
    px(ctx, 420, Y - 17, 14, 5, '#e8a15c'); px(ctx, 425, Y - 20, 4, 3, '#8a5a3c');
    px(ctx, 410, Y - 10, 6, 3, '#e8a15c'); px(ctx, 408, Y - 14, 3, 5, '#e8a15c');
    px(ctx, 438, Y - 11, 3, 6, '#c97a3c'); px(ctx, 441, Y - 9, 2, 4, '#c97a3c');
    // растение
    px(ctx, 449, Y - 12, 11, 12, '#c97a4e'); px(ctx, 449, Y - 12, 11, 2, '#e09a6a');
    px(ctx, 452, Y - 24, 4, 12, '#4fb57e'); px(ctx, 447, Y - 20, 4, 5, '#69d39a'); px(ctx, 457, Y - 21, 4, 6, '#69d39a'); px(ctx, 454, Y - 26, 2, 4, '#7ee0a0');
  }

  function drawLamp(ctx) {
    px(ctx, 291, 0, 2, 22, '#1c1528');
    for (let i = 0; i < 14; i++) {
      const half = 5 + i;
      px(ctx, 292 - half, 22 + i, half * 2, 1, i < 3 ? '#f0b06a' : (i % 4 === 0 ? '#cf8146' : '#d98a4c'));
    }
    px(ctx, 275, 36, 34, 2, '#ffd28a');
    px(ctx, 289, 38, 6, 5, '#fff1c4');
    px(ctx, 291, 43, 2, 2, '#ffe08a');
  }

  const BULBS = ['#ffd166', '#ff8fa3', '#7ee0d0', '#b79cff', '#ffb37a'];
  function drawLights(ctx, t) {
    for (let x = 0; x < W; x++) px(ctx, x, 5 + 9 * Math.sin(Math.PI * x / W), 1, 1, '#140f22');
    let i = 0;
    for (let x = 16; x < W; x += 32, i++) {
      const y = Math.round(6 + 9 * Math.sin(Math.PI * x / W));
      const col = BULBS[i % BULBS.length];
      px(ctx, x + 1, y, 1, 1, '#140f22');
      const a = 0.55 + 0.45 * Math.abs(Math.sin(t * 2.0 + i * 1.7));
      alpha(ctx, a, () => {
        px(ctx, x, y + 1, 3, 4, col);
        px(ctx, x - 1, y + 2, 5, 2, col);
        px(ctx, x + 1, y + 1, 1, 1, '#ffffff');
      });
      glow(ctx, x + 1, y + 3, 9, 'rgba(255,220,160,0.10)');
    }
  }

  /* ---------------- девушка ---------------- */

  function drawArms(ctx, gx, y0, pose, dir, t, dress, gloves) {
    const d = dir >= 0 ? 1 : -1, S = gloves ? SKEL.glove : P.skin, D = dress || P.dress;
    // без перчаток предплечье — кожа, в перчатках (костюм-скелет) — длинный чёрный рукав до кисти
    const FA = gloves ? D : P.skin, F = gloves ? SKEL.gloveDark : S;
    // кисть: тыльная сторона S, пальцы F (в перчатке — белая ладонь и тёмные пальцы; без перчаток всё одним цветом)
    const hand = (x, y, w, h, fingers) => {
      px(ctx, x, y, w, h, S);
      if (!gloves) return;
      if (fingers === 'all') px(ctx, x, y, w, h, F);
      else if (fingers === 'top') px(ctx, x, y, w, 2, F);
      else if (fingers === 'right') px(ctx, x + w - 2, y, 2, h, F);
      else if (fingers === 'left') px(ctx, x, y, 2, h, F);
      else px(ctx, x, y + h - 2, w, 2, F);
    };
    const idleR = () => { px(ctx, gx - 18, 178 + y0, 5, 8, D); hand(gx - 17, 186 + y0, 4, 6, 'bottom'); };
    const idleL = () => { px(ctx, gx + 13, 178 + y0, 5, 8, D); hand(gx + 13, 186 + y0, 4, 6, 'bottom'); };
    const point = (s) => {
      if (s > 0) {
        px(ctx, gx + 14, 176 + y0, 6, 5, D); hand(gx + 20, 177 + y0, 6, 4, 'right'); hand(gx + 26, 175 + y0, 4, 5, 'all');
        idleR();
      } else {
        px(ctx, gx - 20, 176 + y0, 6, 5, D); hand(gx - 26, 177 + y0, 6, 4, 'left'); hand(gx - 30, 175 + y0, 4, 5, 'all');
        idleL();
      }
    };
    switch (pose) {
      case 'fill': case 'place': case 'reach': case 'pour': case 'sprinkle': case 'stir': case 'pick': case 'carry':
        point(d); break;
      case 'sip':
        if (d > 0) { px(ctx, gx + 12, 176 + y0, 5, 5, D); px(ctx, gx + 14, 170 + y0, 4, 7, FA); hand(gx + 15, 165 + y0, 5, 5, 'top'); idleR(); }
        else { px(ctx, gx - 17, 176 + y0, 5, 5, D); px(ctx, gx - 18, 170 + y0, 4, 7, FA); hand(gx - 20, 165 + y0, 5, 5, 'top'); idleL(); }
        break;
      case 'dance': {
        const up = Math.floor(t * 7) % 2 === 0;
        const armL = (up) => up ? (px(ctx, gx - 18, 170 + y0, 5, 8, D), px(ctx, gx - 19, 161 + y0, 4, 10, FA), hand(gx - 20, 155 + y0, 5, 6, 'top'))
                                : (px(ctx, gx - 20, 176 + y0, 5, 7, D), px(ctx, gx - 23, 170 + y0, 4, 7, FA), hand(gx - 24, 164 + y0, 5, 6, 'bottom'));
        const armR = (up) => up ? (px(ctx, gx + 13, 170 + y0, 5, 8, D), px(ctx, gx + 15, 161 + y0, 4, 10, FA), hand(gx + 15, 155 + y0, 5, 6, 'top'))
                                : (px(ctx, gx + 15, 176 + y0, 5, 7, D), px(ctx, gx + 19, 170 + y0, 4, 7, FA), hand(gx + 20, 164 + y0, 5, 6, 'bottom'));
        armL(up); armR(!up);
        break;
      }
      case 'blush':
        px(ctx, gx - 20, 180 + y0, 5, 6, D); px(ctx, gx - 20, 174 + y0, 4, 7, FA); hand(gx - 18, 168 + y0, 5, 6, 'top');
        px(ctx, gx + 15, 180 + y0, 5, 6, D); px(ctx, gx + 16, 174 + y0, 4, 7, FA); hand(gx + 13, 168 + y0, 5, 6, 'top');
        break;
      case 'pan':
        if (d > 0) {
          px(ctx, gx + 13, 170 + y0, 5, 8, D); px(ctx, gx + 15, 160 + y0, 4, 11, FA); hand(gx + 16, 156 + y0, 5, 5, 'top');
          px(ctx, gx + 15, 144 + y0, 11, 3, '#5c5c6b'); px(ctx, gx + 16, 144 + y0, 7, 1, '#9a9aab');
          px(ctx, gx + 9, 147 + y0, 23, 7, '#4a4a57'); px(ctx, gx + 9, 147 + y0, 23, 2, '#75758a');
          px(ctx, gx + 12, 149 + y0, 17, 3, '#3a3a45'); px(ctx, gx + 12, 148 + y0, 7, 1, '#a8a8bc');
          px(ctx, gx + 12, 154 + y0, 17, 2, '#2f2f39'); px(ctx, gx + 10, 154 + y0, 2, 2, '#2f2f39'); px(ctx, gx + 29, 154 + y0, 2, 2, '#2f2f39');
          idleR();
        } else {
          px(ctx, gx - 18, 170 + y0, 5, 8, D); px(ctx, gx - 19, 160 + y0, 4, 11, FA); hand(gx - 21, 156 + y0, 5, 5, 'top');
          px(ctx, gx - 26, 144 + y0, 11, 3, '#5c5c6b'); px(ctx, gx - 23, 144 + y0, 7, 1, '#9a9aab');
          px(ctx, gx - 32, 147 + y0, 23, 7, '#4a4a57'); px(ctx, gx - 32, 147 + y0, 23, 2, '#75758a');
          px(ctx, gx - 29, 149 + y0, 17, 3, '#3a3a45'); px(ctx, gx - 19, 148 + y0, 7, 1, '#a8a8bc');
          px(ctx, gx - 29, 154 + y0, 17, 2, '#2f2f39'); px(ctx, gx - 12, 154 + y0, 2, 2, '#2f2f39'); px(ctx, gx - 31, 154 + y0, 2, 2, '#2f2f39');
          idleL();
        }
        break;
      default:
        idleR(); idleL();
    }
  }

  function drawHelmet(ctx, gx, y0, girl) {
    // Шлем 3 уровня как в PUBG (Altyn / «Спецназ»): чёрный стальной купол с атласным бликом,
    // широкое цельное забрало с узкой смотровой щелью в стальной рамке, винты по бокам
    // рамки и боковые шарниры с латунными болтами.
    const D = '#252831', DM = '#343845', DL = '#4f5567', DLL = '#727a90', DD = '#191b22';
    const PM = '#2b2f3a', PL = '#474d5e', PLL = '#6b7389', PD = '#1b1d26', PDD = '#0f1016';
    const SL = '#06080c';
    const BR = '#c9a24a', BRL = '#f4d67e', BRD = '#7e6226';
    const sym = function (y, half, c) { px(ctx, gx - half, y0 + y, half * 2, 1, c); };

    // --- купол ---
    const dome = [[113, 3], [114, 6], [115, 8], [116, 10], [117, 12], [118, 13], [119, 14], [120, 15], [121, 16], [122, 17], [123, 18], [124, 18], [125, 19], [126, 19], [127, 20], [128, 20], [129, 20], [130, 20], [131, 20], [132, 20], [133, 20], [134, 20]];
    dome.forEach(function (r) { sym(r[0], r[1], D); });
    // широкий атласный блик сверху слева: тёмная полоса, поверх неё яркая кромка
    px(ctx, gx - 5, y0 + 115, 5, 1, '#3b4050'); px(ctx, gx - 8, y0 + 116, 7, 1, '#3b4050'); px(ctx, gx - 10, y0 + 117, 7, 1, '#3b4050');
    px(ctx, gx - 12, y0 + 118, 6, 1, '#3b4050'); px(ctx, gx - 14, y0 + 119, 5, 1, '#3b4050'); px(ctx, gx - 15, y0 + 120, 5, 1, '#363b4a');
    px(ctx, gx - 16, y0 + 121, 4, 1, '#363b4a'); px(ctx, gx - 17, y0 + 122, 4, 1, '#363b4a'); px(ctx, gx - 18, y0 + 123, 3, 1, '#30343f');
    px(ctx, gx - 4, y0 + 114, 5, 1, DL); px(ctx, gx - 8, y0 + 115, 7, 1, DL); px(ctx, gx - 10, y0 + 116, 7, 1, DL);
    px(ctx, gx - 12, y0 + 117, 7, 1, DL); px(ctx, gx - 13, y0 + 118, 5, 1, DL); px(ctx, gx - 14, y0 + 119, 4, 1, DM);
    px(ctx, gx - 15, y0 + 120, 3, 1, DM); px(ctx, gx - 16, y0 + 121, 3, 1, DM); px(ctx, gx - 17, y0 + 122, 3, 1, DM);
    px(ctx, gx - 4, y0 + 114, 2, 1, DLL); px(ctx, gx - 7, y0 + 115, 3, 1, DLL); px(ctx, gx - 9, y0 + 116, 2, 1, DLL);
    px(ctx, gx - 11, y0 + 117, 2, 1, DLL);
    // тень справа и снизу купола
    px(ctx, gx + 8, y0 + 116, 3, 1, DD); px(ctx, gx + 10, y0 + 117, 4, 1, DD); px(ctx, gx + 11, y0 + 118, 4, 1, DD);
    px(ctx, gx + 12, y0 + 119, 5, 2, DD); px(ctx, gx + 13, y0 + 121, 5, 3, DD); px(ctx, gx + 15, y0 + 124, 5, 11, DD);
    px(ctx, gx + 12, y0 + 126, 4, 9, DD); px(ctx, gx + 9, y0 + 131, 4, 4, DD);
    // тонкий контровой свет по правому краю
    px(ctx, gx + 16, y0 + 121, 1, 2, DL); px(ctx, gx + 18, y0 + 123, 1, 3, '#3a3e4c'); px(ctx, gx + 19, y0 + 126, 1, 8, PD);

    // --- забрало ---
    const vis = [[134, 22], [135, 22], [136, 22], [137, 22], [138, 22], [139, 22], [140, 22], [141, 23], [142, 23], [143, 23], [144, 23], [145, 23], [146, 23], [147, 23], [148, 23], [149, 23], [150, 23], [151, 23], [152, 23], [153, 22], [154, 22], [155, 22], [156, 22], [157, 22], [158, 21], [159, 20], [160, 19], [161, 17], [162, 15], [163, 12]];
    vis.forEach(function (r) { sym(r[0], r[1], PM); });
    // верхняя грань забрала
    sym(134, 22, PL); sym(135, 21, '#383d4b'); px(ctx, gx - 21, y0 + 134, 8, 1, PLL);
    // боковые фаски: слева светлая, справа тёмная
    vis.forEach(function (r) {
      const y = r[0], h = r[1];
      if (y >= 136 && y <= 157) {
        px(ctx, gx - h, y0 + y, 2, 1, PL); px(ctx, gx - h, y0 + y, 1, 1, PLL);
        px(ctx, gx + h - 2, y0 + y, 2, 1, PD); px(ctx, gx + h - 1, y0 + y, 1, 1, PDD);
      }
      if (y >= 158) { px(ctx, gx + h - 4, y0 + y, 4, 1, PD); px(ctx, gx + h - 2, y0 + y, 2, 1, PDD); px(ctx, gx - h, y0 + y, (y <= 161 ? 2 : 1), 1, (y <= 161 ? PL : '#333846')); }
      if (y === 163) { px(ctx, gx - h, y0 + y, h * 2, 1, PD); }
      if (y === 162) { px(ctx, gx + 6, y0 + y, h - 6, 1, PD); }
    });
    // нижняя тень забрала и блик на подбородке
    px(ctx, gx - 10, y0 + 160, 12, 1, '#343946'); px(ctx, gx - 8, y0 + 161, 10, 1, '#333846');
    px(ctx, gx - 12, y0 + 163, 8, 1, 'rgba(15,16,22,0.9)');

    // --- рамка смотровой щели ---
    px(ctx, gx - 15, y0 + 137, 30, 13, PL);
    px(ctx, gx - 15, y0 + 137, 30, 1, PLL); px(ctx, gx - 15, y0 + 138, 1, 11, PLL);
    px(ctx, gx - 15, y0 + 149, 30, 1, PDD); px(ctx, gx + 13, y0 + 138, 2, 12, PD);
    px(ctx, gx - 13, y0 + 139, 26, 10, '#31354200' ? '#313542' : '#313542');
    px(ctx, gx + 11, y0 + 140, 2, 8, PD);
    // смотровая щель
    px(ctx, gx - 11, y0 + 141, 22, 7, SL);
    px(ctx, gx - 11, y0 + 141, 22, 1, '#141c2c');
    px(ctx, gx - 11, y0 + 146, 22, 1, '#1a2b47');
    px(ctx, gx - 11, y0 + 147, 22, 1, '#0f1a2e');
    px(ctx, gx + 3, y0 + 142, 3, 1, '#22314d');
    // глаза в щели (цвет глаз из настроек)
    const eg = girl.eyeLight || '#8a7be0', ed = girl.eye || '#5b4bb8';
    if (girl.happy || girl.blink) {
      px(ctx, gx - 9, y0 + 144, 4, 1, eg); px(ctx, gx + 5, y0 + 144, 4, 1, eg);
    } else {
      px(ctx, gx - 9, y0 + 143, 4, 3, ed); px(ctx, gx + 5, y0 + 143, 4, 3, ed);
      px(ctx, gx - 9, y0 + 145, 4, 1, eg); px(ctx, gx + 5, y0 + 145, 4, 1, eg);
      px(ctx, gx - 9, y0 + 143, 1, 1, '#ffffff'); px(ctx, gx + 5, y0 + 143, 1, 1, '#ffffff');
    }

    // --- винты по бокам рамки ---
    const screw = function (x, y) {
      px(ctx, gx + x, y0 + y, 2, 2, '#8a90a5'); px(ctx, gx + x, y0 + y, 1, 1, '#cdd2e2'); px(ctx, gx + x + 1, y0 + y + 1, 1, 1, '#2a2d38');
      px(ctx, gx + x, y0 + y + 2, 2, 1, PDD);
    };
    screw(-19, 140); screw(17, 140); screw(-19, 150); screw(17, 150);

    // --- боковые шарниры с латунными болтами ---
    px(ctx, gx - 25, y0 + 134, 5, 13, PD); px(ctx, gx - 25, y0 + 134, 5, 1, PL); px(ctx, gx - 25, y0 + 135, 1, 11, PL); px(ctx, gx - 21, y0 + 136, 1, 10, '#3a3e4c'); px(ctx, gx - 25, y0 + 146, 5, 1, PDD);
    px(ctx, gx + 20, y0 + 134, 5, 13, PD); px(ctx, gx + 20, y0 + 134, 5, 1, PL); px(ctx, gx + 24, y0 + 135, 1, 11, PL); px(ctx, gx + 20, y0 + 136, 1, 10, '#3a3e4c'); px(ctx, gx + 20, y0 + 146, 5, 1, PDD);
    const bolt = function (x, y) {
      px(ctx, gx + x, y0 + y, 3, 3, BRD); px(ctx, gx + x, y0 + y, 2, 2, BR); px(ctx, gx + x, y0 + y, 1, 1, BRL);
    };
    bolt(-24, 138); bolt(21, 138);

    // тень от шлема на шее
    px(ctx, gx - 12, y0 + 164, 24, 1, 'rgba(20,10,30,0.40)');
    px(ctx, gx - 8, y0 + 165, 16, 1, 'rgba(20,10,30,0.25)');
  }

  function drawHairBack(ctx, gx, y0, sway, style, HC, HD, HL) {
    if (style === 'twin') {
      // два хвостика
      px(ctx, gx - 30 + sway, 141 + y0, 11, 11, HC); px(ctx, gx - 32 + sway, 152 + y0, 9, 20, HC); px(ctx, gx - 30 + sway, 172 + y0, 7, 9, HD); px(ctx, gx - 27 + sway, 178 + y0, 5, 5, HD);
      px(ctx, gx + 19 + sway, 141 + y0, 11, 11, HC); px(ctx, gx + 23 + sway, 152 + y0, 9, 20, HC); px(ctx, gx + 23 + sway, 172 + y0, 7, 9, HD); px(ctx, gx + 24 + sway, 178 + y0, 5, 5, HD);
      px(ctx, gx - 16, 136 + y0, 32, 8, HD); px(ctx, gx - 18, 144 + y0, 36, 22, HD); px(ctx, gx - 14, 165 + y0, 28, 3, HD);
      return;
    }
    if (style === 'bob') {
      px(ctx, gx - 16, 136 + y0, 32, 6, HD); px(ctx, gx - 19, 142 + y0, 38, 20, HD); px(ctx, gx - 17, 162 + y0, 34, 4, HD); px(ctx, gx - 13, 166 + y0, 26, 2, HD);
      return;
    }
    if (style === 'bun') {
      // пучок на макушке
      px(ctx, gx - 6, 124 + y0, 12, 2, HD); px(ctx, gx - 8, 126 + y0, 16, 7, HD); px(ctx, gx - 7, 133 + y0, 14, 2, HD);
      px(ctx, gx - 5, 125 + y0, 7, 2, HC); px(ctx, gx - 3, 124 + y0, 4, 1, HL); px(ctx, gx + 3, 128 + y0, 3, 4, HD);
      px(ctx, gx - 16, 136 + y0, 32, 10, HD); px(ctx, gx - 18, 145 + y0, 36, 32, HD);
      px(ctx, gx - 18 + sway, 177 + y0, 8, 6, HD); px(ctx, gx - 8 + sway, 179 + y0, 7, 5, HD); px(ctx, gx + 2 + sway, 179 + y0, 6, 5, HD); px(ctx, gx + 11 + sway, 177 + y0, 7, 6, HD);
      return;
    }
    // long — длинные волосы
    px(ctx, gx - 16, 136 + y0, 32, 12, HD);
    px(ctx, gx - 18, 146 + y0, 36, 44, HD);
    px(ctx, gx - 18 + sway, 188 + y0, 8, 6, HD);
    px(ctx, gx - 8 + sway, 190 + y0, 7, 6, HD);
    px(ctx, gx + 2 + sway, 190 + y0, 6, 6, HD);
    px(ctx, gx + 11 + sway, 188 + y0, 7, 6, HD);
  }

  function drawHairFront(ctx, gx, y0, sway, style, HC, HD, HL, P, headband) {
    if (style === 'twin') {
      px(ctx, gx - 15, 135 + y0, 30, 2, HC);
      px(ctx, gx - 17, 137 + y0, 34, 8, HC);
      px(ctx, gx - 17, 145 + y0, 9, 7, HC);
      px(ctx, gx - 8, 145 + y0, 6, 4, HC);
      px(ctx, gx + 3, 145 + y0, 6, 4, HC);
      px(ctx, gx + 8, 145 + y0, 9, 7, HC);
      px(ctx, gx - 9, 145 + y0, 2, 6, HC); px(ctx, gx - 7, 149 + y0, 2, 3, HC);
      px(ctx, gx + 3, 145 + y0, 2, 6, HC); px(ctx, gx + 5, 149 + y0, 2, 3, HC);
      px(ctx, gx - 9, 137 + y0, 10, 2, HL); px(ctx, gx + 4, 138 + y0, 5, 1, HL);
      // резинки для хвостиков
      px(ctx, gx - 25, 140 + y0, 5, 4, P.bow); px(ctx, gx - 24, 141 + y0, 3, 2, P.bowDark);
      px(ctx, gx + 20, 140 + y0, 5, 4, P.bow); px(ctx, gx + 21, 141 + y0, 3, 2, P.bowDark);
      return;
    }
    if (style === 'bob') {
      px(ctx, gx - 15, 135 + y0, 30, 2, HC);
      px(ctx, gx - 17, 137 + y0, 34, 8, HC);
      px(ctx, gx - 19, 145 + y0, 6, 18, HC); px(ctx, gx + 13, 145 + y0, 6, 18, HC);
      px(ctx, gx - 15, 160 + y0, 3, 4, HC); px(ctx, gx + 12, 160 + y0, 3, 4, HC);
      px(ctx, gx - 13, 143 + y0, 26, 5, HC);
      px(ctx, gx - 13, 148 + y0, 6, 2, HC); px(ctx, gx - 5, 148 + y0, 4, 1, HC); px(ctx, gx + 2, 147 + y0, 6, 3, HC); px(ctx, gx + 9, 148 + y0, 4, 2, HC);
      px(ctx, gx - 10, 137 + y0, 10, 2, HL); px(ctx, gx + 4, 138 + y0, 5, 1, HL);
      // ободок
      px(ctx, gx - 17, 139 + y0, 34, 2, P.bow); px(ctx, gx - 17, 141 + y0, 34, 1, P.bowDark);
      return;
    }
    if (style === 'bun') {
      px(ctx, gx - 15, 135 + y0, 30, 2, HC);
      px(ctx, gx - 17, 137 + y0, 34, 8, HC);
      px(ctx, gx - 17, 145 + y0, 11, 8, HC);
      px(ctx, gx - 6, 145 + y0, 6, 4, HC);
      px(ctx, gx, 145 + y0, 8, 6, HC);
      px(ctx, gx + 8, 145 + y0, 9, 7, HC);
      px(ctx, gx - 19, 147 + y0, 5, 17, HC); px(ctx, gx + 14, 147 + y0, 5, 17, HC);
      px(ctx, gx - 9, 137 + y0, 10, 2, HL); px(ctx, gx + 4, 138 + y0, 5, 1, HL);
      // резинка пучка
      px(ctx, gx - 6, 132 + y0, 12, 3, P.bow); px(ctx, gx - 5, 133 + y0, 10, 1, P.bowDark);
      return;
    }
    // long
    px(ctx, gx - 15, 135 + y0, 30, 2, HC);
    px(ctx, gx - 17, 137 + y0, 34, 8, HC);
    px(ctx, gx - 17, 145 + y0, 9, 7, HC);
    px(ctx, gx - 8, 145 + y0, 8, 5, HC);
    px(ctx, gx, 145 + y0, 7, 8, HC);
    px(ctx, gx + 7, 145 + y0, 10, 6, HC);
    px(ctx, gx - 19, 147 + y0, 5, 22, HC);
    px(ctx, gx + 14, 147 + y0, 5, 22, HC);
    px(ctx, gx - 19 + sway, 169 + y0, 4, 6, HD);
    px(ctx, gx + 15 + sway, 169 + y0, 4, 6, HD);
    px(ctx, gx - 9, 137 + y0, 11, 2, HL);
    px(ctx, gx + 5, 138 + y0, 5, 1, HL);
    if (headband) {
      // кружевная повязка с жемчужинками вместо бантика (костюм-скелет): зубчатый край, лента и тень на волосах
      const B0 = '#f7f4ff', B1 = '#cbc3df', B2 = '#9f97b6';
      for (let i = -13; i <= 11; i += 4) px(ctx, gx + i, 133 + y0, 3, 1, B0);
      px(ctx, gx - 15, 134 + y0, 31, 1, B0);
      px(ctx, gx - 16, 135 + y0, 33, 1, B0);
      for (let i = -15; i <= 13; i += 4) { px(ctx, gx + i, 135 + y0, 2, 1, B1); px(ctx, gx + i + 2, 134 + y0, 1, 1, B1); }
      px(ctx, gx - 17, 136 + y0, 35, 1, B2);
      px(ctx, gx - 18, 137 + y0, 3, 1, B2); px(ctx, gx + 16, 137 + y0, 3, 1, B2);
      // ленты, спускающиеся к вискам
      px(ctx, gx - 19, 137 + y0, 3, 5, B0); px(ctx, gx - 19, 142 + y0, 3, 1, B2);
      px(ctx, gx + 16, 137 + y0, 3, 5, B0); px(ctx, gx + 16, 142 + y0, 3, 1, B2);
      return;
    }
    // бантик
    px(ctx, gx + 11, 134 + y0, 5, 5, P.bow);
    px(ctx, gx + 18, 134 + y0, 5, 5, P.bow);
    px(ctx, gx + 15, 136 + y0, 4, 3, P.bowDark);
    px(ctx, gx + 12, 135 + y0, 2, 1, P.dress); px(ctx, gx + 19, 135 + y0, 2, 1, P.dress);
    px(ctx, gx + 17, 133 + y0, 1, 1, HL);
  }

  // маленький пиксельный глиф (например, «?» над головой) по битовой карте 5×7: сначала тень, потом цвет
  function drawGlyph(ctx, x, y, rows, color, shadow) {
    for (let r = 0; r < rows.length; r++) for (let c = 0; c < rows[r].length; c++) {
      if (rows[r][c] !== '1') continue;
      if (shadow) px(ctx, x + c + 1, y + r + 1, 1, 1, shadow);
      px(ctx, x + c, y + r, 1, 1, color);
    }
  }
  const GLYPH_Q = ['01110', '10001', '00001', '00010', '00100', '00000', '00100'];

  function drawGirl(ctx, girl, t) {
    const pose = girl.pose, dir = girl.dir;
    // выражение во время подачи чая: ideal — довольная, close — «хм, не совсем то», over — «перебор!»;
    // в бурю — испуганное лицо (сначала шок, потом дрожащий испуг)
    const pk = pose === 'sip' && girl.presentKind ? girl.presentKind : '';
    const pt = girl.poseT || 0;
    const SIP_T = 0.9;                        // столько секунд героиня сначала просто отпивает
    const react = !!pk && pt >= SIP_T;        // после первого глотка начинается реакция
    const scared = !!girl.scared;
    const shocked = scared && (girl.scaredT || 0) < 1.15;
    // «перебор»: после глотка её заметно потряхивает; в бурю: мелкая дрожь; «идеально»: довольно подпрыгивает
    const shake = (react && pk === 'over') ? (Math.floor(pt * 18) % 2 ? 1 : 0)
                : (scared && !shocked) ? (Math.floor(t * 9) % 2 ? 1 : 0) : 0;
    const gx = Math.round(girl.x) + shake;
    const HC = girl.hair || P.hair, HD = girl.hairDark || P.hairDark, HL = girl.hairLight || P.hairLight;
    const IR = girl.eye || P.iris, IRL = girl.eyeLight || P.irisLight, style = girl.hairStyle || 'long';
    const skel = girl.outfitStyle === 'skeleton';   // костюм-скелет: маска на лице, повязка вместо бантика, перчатки
    const y0 = pose === 'walk' ? ((Math.floor(t * 9) % 2) ? -1 : 0)
             : pose === 'dance' ? ((Math.floor(t * 7) % 2) ? -2 : 0)
             : (pose === 'sip' && react && pk === 'ideal') ? ((Math.floor((pt - SIP_T) * 4.2) % 2) ? -1 : 0)
             : pose === 'idle' ? ((Math.floor(t * 1.6) % 2) ? 1 : 0) : 0;
    const sway = Math.round(Math.sin(t * 2.2) * 1);

    // волосы сзади
    drawHairBack(ctx, gx, y0, sway, style, HC, HD, HL);

    // одежда (стиль и цвет из настроек)
    drawOutfit(ctx, gx, y0, girl);

    // голова
    px(ctx, gx - 12, 139 + y0, 24, 26, P.skin);
    px(ctx, gx - 14, 143 + y0, 28, 20, P.skin);
    px(ctx, gx - 6, 164 + y0, 12, 1, P.skinShade);
    px(ctx, gx - 16, 152 + y0, 2, 5, P.skin); px(ctx, gx + 14, 152 + y0, 2, 5, P.skin);

    // причёска (под шлемом не рисуем — всё равно закрыта)
    if (!girl.helmet) drawHairFront(ctx, gx, y0, sway, style, HC, HD, HL, P, skel);

    // лицо
    const fx = dir * 1 + (react && pk === 'close' ? 1 : 0);   // «хм» — голова чуть склоняется набок
    const eyeY = 152 + y0;
    const mY = eyeY + 8, mc = '#b4566e';

    // «перебор»: после глотка лицо слегка зеленеет (лёгкая полупрозрачная дымка поверх лица)
    if (react && pk === 'over') {
      ctx.fillStyle = 'rgba(140,190,100,' + (0.20 + 0.06 * Math.sin(t * 6)).toFixed(3) + ')';
      ctx.fillRect(gx - 11, eyeY - 5, 22, 19);
    }

    // ---- глаза ----
    if (scared) {
      // испуг: большие круглые глаза (белки + крошечные зрачки); в первые ~1.1 сек — шок, ещё шире
      const eyeH = shocked ? 6 : 5, top = eyeY - (shocked ? 1 : 0);
      const ex = [-11, 5];
      for (let i = 0; i < 2; i++) {
        const x0 = gx + ex[i] + fx;
        px(ctx, x0 + 1, top, 4, 1, P.lash); px(ctx, x0, top + 1, 1, eyeH - 2, P.lash); px(ctx, x0 + 5, top + 1, 1, eyeH - 2, P.lash);
        px(ctx, x0 + 1, top + 1, 4, eyeH - 2, '#fff8f2');
        const jx = shocked ? 0 : (Math.floor(t * 13 + i) % 2 ? 1 : 0);
        const jy = shocked ? 0 : (Math.floor(t * 9) % 2 ? 1 : 0);
        const px0 = x0 + 1 + jx + (i === 0 ? 1 : 0), py0 = top + 1 + jy;
        px(ctx, px0, py0, 2, shocked ? 2 : 3, IR);
        px(ctx, px0, py0, 1, 1, '#1b1428');
      }
      // брови «домиком» (в шоке взлетели выше)
      const by = eyeY - (shocked ? 5 : 4);
      px(ctx, gx - 10 + fx, by, 2, 1, HD); px(ctx, gx - 8 + fx, by - 1, 3, 1, HD);
      px(ctx, gx + 5 + fx, by - 1, 3, 1, HD); px(ctx, gx + 8 + fx, by, 2, 1, HD);
      // румянец пропадает — на щеках холодные тени
      px(ctx, gx - 13 + fx, eyeY + 7, 4, 2, '#d9d0e0');
      px(ctx, gx + 10 + fx, eyeY + 7, 4, 2, '#d9d0e0');
      // рот: в шоке — большой открытый, потом мелко дрожит
      if (shocked) {
        px(ctx, gx - 2 + fx, mY - 1, 5, 4, '#8a3d55'); px(ctx, gx - 1 + fx, mY + 1, 3, 2, '#d97a8f');
      } else {
        const wob = Math.floor(t * 14) % 2;
        px(ctx, gx - 3 + fx, mY + wob, 2, 1, mc); px(ctx, gx - 1 + fx, mY + 1 - wob, 2, 1, mc); px(ctx, gx + 1 + fx, mY + wob, 2, 1, mc);
      }
      // капелька пота, съезжающая по виску (в шоке — застыла у виска)
      const ph = shocked ? 0.12 : (t * 0.9) % 1;
      if (ph < 0.82) {
        const sx = gx + 15 + fx, sy = 141 + y0 + Math.round(ph * 14);
        px(ctx, sx, sy, 2, 3, '#8fd4ff'); px(ctx, sx, sy, 1, 1, '#d9f2ff');
      }
    } else if (girl.happy || girl.blink) {
      px(ctx, gx - 10 + fx, eyeY + 3, 5, 1, P.lash); px(ctx, gx - 11 + fx, eyeY + 2, 1, 1, P.lash); px(ctx, gx - 5 + fx, eyeY + 2, 1, 1, P.lash);
      px(ctx, gx + 5 + fx, eyeY + 3, 5, 1, P.lash); px(ctx, gx + 4 + fx, eyeY + 2, 1, 1, P.lash); px(ctx, gx + 10 + fx, eyeY + 2, 1, 1, P.lash);
    } else if (react && pk === 'over') {
      // «перебор!»: глаза крепко зажмурены «> <», ресницы сходятся к переносице
      const L = gx - 10 + fx, R = gx + 5 + fx;
      px(ctx, L, eyeY, 1, 1, P.lash); px(ctx, L + 1, eyeY + 1, 1, 1, P.lash); px(ctx, L + 2, eyeY + 2, 1, 2, P.lash); px(ctx, L + 1, eyeY + 4, 1, 1, P.lash); px(ctx, L, eyeY + 5 - 1, 1, 1, P.lash);
      px(ctx, R + 4, eyeY, 1, 1, P.lash); px(ctx, R + 3, eyeY + 1, 1, 1, P.lash); px(ctx, R + 2, eyeY + 2, 1, 2, P.lash); px(ctx, R + 3, eyeY + 4, 1, 1, P.lash); px(ctx, R + 4, eyeY + 4, 1, 1, P.lash);
    } else {
      // обычные глаза (в т.ч. во время «хм» и до реакции): у «хм» зрачок сдвинут вбок-вверх
      const look = react && pk === 'close';
      px(ctx, gx - 10 + fx, eyeY, 5, 1, P.lash); px(ctx, gx - 10 + fx, eyeY + 1, 5, 5, P.lash);
      px(ctx, gx - 9 + fx, eyeY + 1, 3, 4, IR); px(ctx, gx - 9 + fx, eyeY + 4, 3, 1, IRL);
      px(ctx, gx - 9 + fx + (look ? 1 : 0), eyeY + 1 + (look ? 1 : 0), 1, 1, look ? '#2a1d3d' : '#ffffff');
      if (look) px(ctx, gx - 7 + fx, eyeY + 2, 1, 2, '#2a1d3d');
      px(ctx, gx + 5 + fx, eyeY, 5, 1, P.lash); px(ctx, gx + 5 + fx, eyeY + 1, 5, 5, P.lash);
      px(ctx, gx + 6 + fx, eyeY + 1, 3, 4, IR); px(ctx, gx + 6 + fx, eyeY + 4, 3, 1, IRL);
      px(ctx, gx + 6 + fx + (look ? 1 : 0), eyeY + 1 + (look ? 1 : 0), 1, 1, look ? '#2a1d3d' : '#ffffff');
      if (look) px(ctx, gx + 8 + fx, eyeY + 2, 1, 2, '#2a1d3d');
    }
    // ---- брови ----
    if (!scared) {
      if (react && pk === 'close') {
        // «хм»: левая бровь как обычно, правая удивлённо приподнята
        px(ctx, gx - 9 + fx, eyeY - 3, 4, 1, HD);
        px(ctx, gx + 6 + fx, eyeY - 5, 4, 1, HD); px(ctx, gx + 9 + fx, eyeY - 4, 1, 1, HD);
      } else if (react && pk === 'over') {
        // «перебор»: брови домиком
        px(ctx, gx - 9 + fx, eyeY - 3, 2, 1, HD); px(ctx, gx - 7 + fx, eyeY - 4, 3, 1, HD);
        px(ctx, gx + 5 + fx, eyeY - 4, 3, 1, HD); px(ctx, gx + 8 + fx, eyeY - 3, 2, 1, HD);
      } else {
        px(ctx, gx - 9 + fx, eyeY - 3, 4, 1, HD);
        px(ctx, gx + 6 + fx, eyeY - 3, 4, 1, HD);
      }
    }
    // ---- румянец ----
    if (!scared) {
      const strong = girl.blushStrong || (react && pk === 'ideal');
      px(ctx, gx - 14 + fx, eyeY + 7, 5, 2, strong ? P.blush : P.blushSoft);
      px(ctx, gx + 10 + fx, eyeY + 7, 5, 2, strong ? P.blush : P.blushSoft);
      if (strong) { px(ctx, gx - 12 + fx, eyeY + 7, 1, 1, '#ff6f8a'); px(ctx, gx + 12 + fx, eyeY + 7, 1, 1, '#ff6f8a'); }
    }
    // ---- рот ----
    if (scared) {
      // рот уже нарисован в блоке испуга
    } else if (react && pk === 'over') {
      // «перебор!»: рот кривится, язык высунут, у угла рта — зеленоватые «мурашки»
      const wob = Math.floor(t * 16) % 2 ? 1 : 0;
      px(ctx, gx - 2 + fx, mY + wob, 5, 3, '#8a3d55'); px(ctx, gx - 1 + fx, mY + 1 + wob, 3, 1, '#d97a8f');
      px(ctx, gx + 1 + fx, mY + 3 + wob, 3, 3, '#ff8fa8'); px(ctx, gx + 2 + fx, mY + 4 + wob, 1, 1, '#ffc2cf');
      px(ctx, gx + 5 + fx, mY + 1, 2, 2, '#9acb7a'); px(ctx, gx + 8 + fx, mY - 1, 1, 2, '#9acb7a');
    } else if (react && pk === 'close') {
      // «не совсем то»: кривая задумчивая ухмылка
      px(ctx, gx - 2 + fx, mY + 1, 2, 1, mc); px(ctx, gx + fx, mY, 2, 1, mc); px(ctx, gx + 2 + fx, mY + 1, 2, 1, mc);
    } else if (react && pk === 'ideal') {
      // «идеально!»: широкая довольная улыбка
      px(ctx, gx - 3 + fx, mY, 1, 1, mc); px(ctx, gx - 2 + fx, mY + 1, 5, 1, mc); px(ctx, gx + 3 + fx, mY, 1, 1, mc);
    } else if (girl.mouthOpen) {
      px(ctx, gx - 1 + fx, mY, 3, 2, '#8a3d55'); px(ctx, gx + fx, mY + 1, 1, 1, '#d97a8f');
    } else if (girl.happy || pose === 'sip' || pose === 'idle') {
      px(ctx, gx - 2 + fx, mY, 1, 1, mc); px(ctx, gx - 1 + fx, mY + 1, 3, 1, mc); px(ctx, gx + 2 + fx, mY, 1, 1, mc);
    } else {
      px(ctx, gx - 1 + fx, mY, 3, 1, mc);
    }

    // маска на лице (костюм-скелет): закрывает нос и рот; реакция на чай читается по глазам, бровям, румянцу и значкам
    if (skel && !girl.helmet) {
      const mx = gx + fx, MM = '#1a1920', MD = '#0d0c12', ML = '#2d2b38', MH = '#403e4f';
      // силуэт маски: узкая переносица между глазами (eyeY+4..5) и широкие щёки ниже линии глаз (eyeY+6..11), скруглённый подбородок
      const mrows = [[4, 3], [5, 3], [6, 11], [7, 11], [8, 11], [9, 11], [10, 10], [11, 8], [12, 4]];
      mrows.forEach(function (r) { px(ctx, mx - r[1], eyeY + r[0], r[1] * 2 + 1, 1, MM); });
      px(ctx, mx - 3, eyeY + 4, 7, 1, MH);                 // блик на переносице
      px(ctx, mx - 6, eyeY + 5, 9, 1, ML);
      px(ctx, mx - 1, eyeY + 6, 2, 3, ML);                 // шов по центру
      px(ctx, mx - 1, eyeY + 9, 2, 4, MD);
      px(ctx, mx + 7, eyeY + 6, 4, 5, MD);                 // тень справа
      px(ctx, mx - 9, eyeY + 7, 2, 2, ML);                 // блик слева
      px(ctx, mx - 8, eyeY + 10, 17, 1, MD);               // нижняя кромка
      px(ctx, mx - 11, eyeY + 6, 1, 5, MD); px(ctx, mx + 10, eyeY + 10, 1, 1, MD);
      // «перебор»: маска тоже слегка зеленеет (рта не видно, но нехорошо)
      if (react && pk === 'over') {
        ctx.fillStyle = 'rgba(140,190,100,' + (0.22 + 0.06 * Math.sin(t * 6)).toFixed(3) + ')';
        ctx.fillRect(mx - 11, eyeY + 6, 23, 6);
        ctx.fillRect(mx - 3, eyeY + 4, 7, 2);
      }
    }

    // «хм, не совсем то»: над головой всплывает и покачивается вопросительный знак
    if (react && pk === 'close' && !girl.helmet) {
      const bob = Math.round(Math.sin(t * 3.2) * 1.5);
      drawGlyph(ctx, gx + 17, 125 + y0 + bob, GLYPH_Q, '#fff3e0', '#2a1d3d');
    }
    // «перебор!»: над головой поднимаются зелёные волны дурноты
    if (react && pk === 'over') {
      for (let i = 0; i < 3; i++) {
        const bx = gx - 16 + i * 14 + Math.round(Math.sin(t * 5 + i * 1.7) * 2), by = 133 + y0 - (i % 2) + Math.round(Math.cos(t * 4 + i) * 1);
        px(ctx, bx, by, 2, 1, '#9acb7a'); px(ctx, bx + (i % 2 ? 1 : -1), by - 2, 2, 1, '#b6e08a'); px(ctx, bx, by - 4, 2, 1, '#9acb7a');
      }
    }
    // в бурю в шоке над головой «!»
    if (scared && shocked && !girl.helmet) {
      const bob = Math.round(Math.sin(t * 12) * 1);
      px(ctx, gx + 19, 124 + y0 + bob, 2, 5, '#2a1d3d'); px(ctx, gx + 19, 130 + y0 + bob, 2, 2, '#2a1d3d');
      px(ctx, gx + 18, 123 + y0 + bob, 2, 5, '#ffd166'); px(ctx, gx + 18, 130 + y0 + bob, 2, 2, '#ffd166');
    }

    // шлем 3 уровня (лут из аирдропа) — поверх причёски и лица
    if (girl.helmet) drawHelmet(ctx, gx, y0, girl);

    // рукава: у костюма-скелета — чёрные (цвет костюма) и перчатки; у рубашки с жилетом — цвет жилета; у остальных — цвет платья
    drawArms(ctx, gx, y0, pose, dir, t, skel ? SKEL.suit : (girl.outfitStyle === 'shirt' ? (girl.apron || P.apron) : (girl.dress || P.dress)), skel);
  }

  // Костюм-скелет: чёрное боди с белым принтом (грудина, рёбра, позвоночник, таз), маска на лице и перчатки.
  // Цвет костюма всегда чёрно-белый (цвет одежды из настроек на него не влияет).
  const SKEL = {
    suit: '#17161d', light: '#272533', dark: '#0d0c12', deep: '#08070c',
    bone: '#f3f0e9', boneShade: '#c7c1b6', boneLight: '#ffffff',
    glove: '#f3f1f7', gloveDark: '#1c1a23',
    tights: '#221c21', tightsDot: '#3d3239', boot: '#121116', bootLight: '#2e2c38', lace: '#d9d4e0',
  };

  function drawSkeletonSuit(ctx, X, Y) {
    const SU = SKEL.suit, SL = SKEL.light, SD = SKEL.dark, SDD = SKEL.deep;
    const B = SKEL.bone, BS = SKEL.boneShade, BL = SKEL.boneLight;
    // шея и ворот-стойка
    px(ctx, X - 4, 164 + Y, 8, 3, P.skin);
    px(ctx, X - 4, 166 + Y, 8, 1, P.skinShade);
    // силуэт: покатые плечи с рукавами-реглан, узкая талия, бёдра (ниже стойки скрыто, но рисуем целиком)
    const rows = [[167, 6], [168, 9], [169, 12], [170, 14],
      [171, 16], [172, 16], [173, 16], [174, 16], [175, 16], [176, 16], [177, 16],
      [178, 13], [179, 13], [180, 13], [181, 13], [182, 13], [183, 13], [184, 13], [185, 13], [186, 12],
      [187, 11], [188, 11], [189, 12], [190, 13], [191, 14], [192, 14], [193, 14], [194, 14], [195, 14], [196, 14], [197, 14], [198, 14], [199, 14], [200, 14]];
    rows.forEach(function (r) {
      const y = r[0], h = r[1];
      px(ctx, X - h, y + Y, h * 2 + 1, 1, SU);
      if (y === 167) px(ctx, X - h, y + Y, h * 2 + 1, 1, SL);                 // ворот
      if (h >= 13 && y >= 172) px(ctx, X + h - 3, y + Y, 4, 1, SD);           // тень по правому боку
      if (y >= 172 && y <= 173) px(ctx, X - h + 1, y + Y, 4, 1, SL);          // блик на левом плече
      if (y >= 178 && y <= 186) px(ctx, X - h, y + Y, 1, 1, SL);              // тонкий блик по левому боку
    });
    px(ctx, X - 15, 170 + Y, 5, 1, SL); px(ctx, X - 16, 171 + Y, 3, 2, SL);
    px(ctx, X + 13, 174 + Y, 1, 4, '#1f1d29');                               // шов рукава справа
    px(ctx, X - 9, 186 + Y, 19, 1, SD); px(ctx, X - 10, 188 + Y, 20, 1, SDD); // тень под грудью и на талии

    // --- принт: кости ---
    const b = function (x, y, w, h, c) { px(ctx, X + x, y + Y, w, h, c || B); };
    const bp = function (x, y, w, h, c) { b(x, y, w, h, c); b(-x - w + 1, y, w, h, c); };  // симметричная пара
    // грудина
    b(-1, 172, 1, 12, BL); b(0, 172, 1, 12, B);
    // четыре пары рёбер: от грудины в стороны, кончики загибаются (верхние вверх, нижние вниз)
    bp(-3, 174, 2, 1); bp(-8, 175, 6, 1); bp(-9, 174, 2, 1); bp(-8, 175, 2, 1, BS);
    bp(-3, 177, 2, 1); bp(-9, 178, 8, 1); bp(-10, 179, 2, 1);
    bp(-3, 180, 2, 1); bp(-9, 181, 8, 1); bp(-10, 182, 2, 1);
    bp(-3, 183, 2, 1); bp(-8, 184, 7, 1); bp(-9, 185, 2, 1, BS);
    // позвоночник: позвонки чередуются по ширине
    const vert = [[186, 2], [187, 1], [188, 2], [189, 1], [190, 2], [191, 1]];
    vert.forEach(function (v) { b(-v[1], v[0], v[1] * 2 + 1, 1, B); if (v[1] === 2) b(-1, v[0], 1, 1, BL); });
    // таз: «крылья» с двумя отверстиями (нижняя часть уходит за стойку)
    bp(-6, 189, 4, 1); bp(-7, 190, 5, 1); bp(-9, 191, 6, 1);
    bp(-10, 192, 3, 1); bp(-5, 192, 4, 1);
    bp(-11, 193, 3, 1); bp(-6, 193, 5, 1);
    b(-1, 192, 1, 3, BS);

    // ноги: тёмные колготки в сеточку и чёрные ботинки на шнуровке (в игре скрыты стойкой, рисуем для полноты образа)
    for (let i = 0; i < 2; i++) {
      const lx = X + (i ? 3 : -11);
      px(ctx, lx, 200 + Y, 8, 15, SKEL.tights);
      for (let yy = 202; yy < 214; yy += 3) for (let xx = 0; xx < 8; xx += 3) px(ctx, lx + xx + ((yy / 3) % 2 ? 1 : 0), yy + Y, 1, 1, SKEL.tightsDot);
      px(ctx, lx - 1, 215 + Y, 10, 22, SKEL.boot); px(ctx, lx - 1, 215 + Y, 10, 1, SKEL.bootLight);
      for (let k = 0; k < 4; k++) px(ctx, lx + 3, 219 + k * 4 + Y, 3, 1, SKEL.lace);
    }
  }

  // Одежда: стили «платье с фартуком», «сарафан», «худи», «рубашка с жилетом», «костюм-скелет» и 8 цветов.
  // Видна только верхняя часть (ниже стойка), поэтому различия — в вырезе, воротнике, поясе, кармане и жилете.
  function drawOutfit(ctx, gx, y0, girl) {
    const style = girl.outfitStyle || 'dress';
    const DR = girl.dress || P.dress, DS = girl.dressShade || P.dressShade;
    const AP = girl.apron || P.apron, AS = girl.apronShade || P.apronShade, X = gx, Y = y0;
    if (style === 'skeleton') { drawSkeletonSuit(ctx, X, Y); return; }
    // основа — платье
    px(ctx, X - 12, 170 + Y, 24, 8, DR);
    px(ctx, X - 15, 177 + Y, 30, 40, DR);
    px(ctx, X + 9, 177 + Y, 6, 40, DS);
    if (style === 'sundress') {
      // сарафан: открытые плечи и вырез, бретели, пояс с бантиком
      px(ctx, X - 4, 164 + Y, 8, 6, P.skin); px(ctx, X - 4, 166 + Y, 8, 2, P.skinShade);
      px(ctx, X - 8, 167 + Y, 16, 5, P.skin);
      px(ctx, X - 10, 172 + Y, 20, 4, DR); px(ctx, X - 9, 176 + Y, 18, 2, DS);
      px(ctx, X - 9, 168 + Y, 2, 5, AP); px(ctx, X + 7, 168 + Y, 2, 5, AP);
      px(ctx, X - 11, 178 + Y, 2, 2, AP); px(ctx, X + 9, 178 + Y, 2, 2, AP);
      px(ctx, X - 14, 186 + Y, 28, 3, DS);
      px(ctx, X - 1, 186 + Y, 2, 2, AP); px(ctx, X - 5, 187 + Y, 4, 3, AP); px(ctx, X + 1, 187 + Y, 4, 3, AP);
      px(ctx, X - 2, 189 + Y, 1, 3, AP); px(ctx, X + 1, 189 + Y, 1, 3, AP);
      return;
    }
    if (style === 'hoodie') {
      // худи: капюшон-воротник, молния, шнурки и карман-кенгуру
      px(ctx, X - 4, 164 + Y, 8, 6, P.skin); px(ctx, X - 4, 166 + Y, 8, 2, P.skinShade);
      px(ctx, X - 11, 167 + Y, 22, 5, DS); px(ctx, X - 9, 172 + Y, 18, 2, DS);
      px(ctx, X - 9, 167 + Y, 18, 1, DR);
      px(ctx, X - 1, 169 + Y, 2, 31, DS); px(ctx, X, 171 + Y, 1, 26, '#ffe9b0');
      px(ctx, X - 9, 184 + Y, 18, 9, DS);
      px(ctx, X - 8, 184 + Y, 16, 1, '#ffe9b0'); px(ctx, X - 8, 185 + Y, 1, 8, '#ffe9b0'); px(ctx, X + 7, 185 + Y, 1, 8, '#ffe9b0');
      px(ctx, X - 6, 172 + Y, 1, 8, AP); px(ctx, X + 5, 172 + Y, 1, 8, AP);
      px(ctx, X - 6, 180 + Y, 2, 2, AP); px(ctx, X + 4, 180 + Y, 2, 2, AP);
      px(ctx, X - 9, 173 + Y, 1, 9, DR); px(ctx, X + 8, 173 + Y, 1, 9, DS);
      return;
    }
    if (style === 'shirt') {
      // рубашка с цветным жилетом: белые рукава и воротник, жилет и бантик цвета одежды
      px(ctx, X - 4, 164 + Y, 8, 6, P.skin); px(ctx, X - 4, 166 + Y, 8, 2, P.skinShade);
      px(ctx, X - 12, 170 + Y, 24, 8, AP); px(ctx, X - 15, 177 + Y, 30, 40, AP); px(ctx, X + 9, 177 + Y, 6, 40, AS);
      px(ctx, X - 15, 173 + Y, 7, 22, DR); px(ctx, X + 8, 173 + Y, 7, 22, DR); px(ctx, X + 11, 179 + Y, 4, 15, DS);
      px(ctx, X - 15, 173 + Y, 7, 1, DS); px(ctx, X + 8, 173 + Y, 7, 1, DS);
      px(ctx, X - 8, 170 + Y, 7, 4, '#ffffff'); px(ctx, X + 1, 170 + Y, 7, 4, '#ffffff');
      px(ctx, X - 3, 173 + Y, 2, 3, '#ffffff'); px(ctx, X + 1, 173 + Y, 2, 3, '#ffffff');
      px(ctx, X - 1, 171 + Y, 2, 24, DR);
      px(ctx, X - 1, 178 + Y, 1, 1, '#ffe9b0'); px(ctx, X - 1, 184 + Y, 1, 1, '#ffe9b0'); px(ctx, X - 1, 190 + Y, 1, 1, '#ffe9b0');
      px(ctx, X - 5, 171 + Y, 5, 2, DR); px(ctx, X + 1, 171 + Y, 5, 2, DR); px(ctx, X - 1, 172 + Y, 2, 2, DS);
      px(ctx, X - 11, 186 + Y, 22, 2, DR); px(ctx, X + 6, 186 + Y, 3, 34, DS);
      return;
    }
    // платье с фартуком (по умолчанию)
    px(ctx, X - 4, 164 + Y, 8, 6, P.skin); px(ctx, X - 4, 166 + Y, 8, 2, P.skinShade);
    px(ctx, X - 7, 171 + Y, 14, 2, AP);
    px(ctx, X - 8, 178 + Y, 3, 40, AP); px(ctx, X + 5, 178 + Y, 3, 40, AP);
    px(ctx, X - 9, 186 + Y, 18, 34, AP); px(ctx, X + 5, 186 + Y, 4, 34, AS);
    px(ctx, X - 2, 190 + Y, 1, 1, P.pink); px(ctx, X + 1, 190 + Y, 1, 1, P.pink);
    px(ctx, X - 3, 191 + Y, 5, 1, P.pink); px(ctx, X - 2, 192 + Y, 3, 1, P.pink); px(ctx, X - 1, 193 + Y, 1, 1, P.pink);
  }

  /* ---------------- кухня ---------------- */

  function drawCounter(ctx) {
    px(ctx, 0, 194, W, 2, '#e8b27c');
    px(ctx, 0, 196, W, 10, P.cTop);
    px(ctx, 0, 197, W, 1, '#d99a66');
    px(ctx, 0, 200, W, 1, P.cSeam);
    px(ctx, 0, 205, W, 1, '#a86c46');
    px(ctx, 0, 206, W, 3, P.cLip);
    px(ctx, 0, 206, W, 1, '#c98a58');
    // фронт стола — простое дерево без дверец: на него ложатся полупрозрачные «ОТРЯД» и карточка аирдропа
    px(ctx, 0, 209, W, 61, P.cFront);
    px(ctx, 0, 209, W, 1, '#5c3826');
    px(ctx, 0, 210, W, 3, '#744628');
    for (let x = 24; x < W; x += 64) { px(ctx, x, 213, 1, 57, '#6b4029'); px(ctx, x + 1, 213, 1, 57, '#875636'); }
    px(ctx, 0, 236, W, 1, '#754729'); px(ctx, 0, 237, W, 1, '#855334');
    px(ctx, 0, 260, W, 10, '#6b4029'); px(ctx, 0, 264, W, 6, '#5c3826');
  }

  function drawStove(ctx, view) {
    const x = STATION.stove - 32, w = 64, v = view.v, t = view.t;
    px(ctx, x, 188, w, 10, '#352e47');
    px(ctx, x, 188, w, 1, '#5a5078');
    px(ctx, x, 197, w, 2, '#241d33');
    px(ctx, x + 6, 190, w - 12, 1, '#4a4260');
    px(ctx, x + 6, 194, w - 12, 1, '#4a4260');
    for (let gx = x + 10; gx < x + w - 6; gx += 11) px(ctx, gx, 190, 1, 6, '#4a4260');
    px(ctx, x + 4, 198, 4, 4, '#7d7794'); px(ctx, x + 11, 198, 4, 4, '#7d7794'); px(ctx, x + 18, 198, 4, 4, '#7d7794');
    px(ctx, x + 24, 198, 4, 4, '#c9d1e0');
    const on = v.burner || v.kettleOnStove;
    px(ctx, x + w - 10, 199, 3, 3, on ? ((Math.floor(t * 4) % 2) ? '#ff6b6b' : '#ffb0a0') : '#4a3a52');
    const en = (view.buffs && view.buffs.energy) || 0;
    if (v.burner && v.kettleOnStove) {
      // «энергетик»: огонь шире и выше, на сильном уровне — с голубыми искрами
      const n = 5 + en * 2, fx0 = STATION.stove - Math.round(n * 4 / 2);
      for (let i = 0; i < n; i++) {
        const fx = fx0 + i * 4;
        const h = 2 + (en >= 2 ? 1 : 0) + (en >= 3 ? 1 : 0) + (Math.floor(t * (12 + en * 4) + i * 3) % 2) + (en >= 3 && i % 3 === 0 ? 1 : 0);
        px(ctx, fx, 190 - h, 3, h, i % 2 ? '#ff9f43' : '#ffd166');
        if (en >= 1 && i % 2 === 0) px(ctx, fx + 1, 190 - h - 1, 1, 1, en >= 3 ? '#bfe8ff' : '#fff3b0');
      }
      glow(ctx, STATION.stove, 188, 34 + en * 8, 'rgba(255,150,60,' + (0.32 + 0.07 * en).toFixed(2) + ')');
      if (en >= 2) glow(ctx, STATION.stove, 184, 14 + en * 4, 'rgba(120,200,255,' + (0.10 + 0.06 * en).toFixed(2) + ')');
    } else if (v.kettleOnStove) {
      px(ctx, STATION.stove - 8, 189, 16, 1, '#a85a3a');
    }
  }

  function drawSink(ctx, view) {
    const filling = view.girl.pose === 'fill';
    px(ctx, 156, 196, 46, 6, '#8a5a3c');
    px(ctx, 159, 197, 40, 4, '#3f2a20');
    px(ctx, 158, 196, 42, 1, '#c98a58');
    // кран
    px(ctx, 160, 160, 22, 4, '#9aa3b8'); px(ctx, 178, 160, 4, 10, '#9aa3b8');
    px(ctx, 160, 164, 4, 32, '#9aa3b8'); px(ctx, 160, 160, 1, 36, '#c9d1e0'); px(ctx, 180, 160, 2, 10, '#c9d1e0');
    px(ctx, 156, 170, 8, 2, '#6f7890'); px(ctx, 153, 169, 3, 5, '#c9d1e0');
    px(ctx, 162, 194, 8, 2, '#6f7890');
    if (filling) {
      for (let y = 170; y < 180; y += 2) px(ctx, 179, y, 2, 2, (Math.floor(view.t * 14 + y) % 2) ? '#bfe8ff' : '#8fdcff');
      px(ctx, 177, 179, 1, 1, '#bfe8ff'); px(ctx, 183, 178, 1, 1, '#bfe8ff');
    }
  }

  function drawTray(ctx) {
    const x = STATION.tray - 24;
    px(ctx, x, 193, 48, 5, '#d9a066');
    px(ctx, x, 193, 48, 1, '#f0c088');
    px(ctx, x + 2, 195, 44, 1, '#b97a4e');
    px(ctx, x + 2, 198, 44, 2, '#a86c46');
  }

  function drawCaddy(ctx) {
    // баночка с заваркой на стойке
    const x = STATION.pantry - 8, y = 200;
    px(ctx, x, y - 16, 16, 16, '#3c8f6e');
    px(ctx, x, y - 16, 2, 16, '#5fb08c');
    px(ctx, x + 13, y - 15, 3, 15, '#2f7a5b');
    px(ctx, x - 1, y - 20, 18, 4, '#d9a066');
    px(ctx, x + 1, y - 22, 14, 2, '#b97a4e');
    px(ctx, x + 3, y - 12, 10, 9, '#fff3e0');
    px(ctx, x + 7, y - 10, 2, 5, '#3c8f6e'); px(ctx, x + 5, y - 8, 2, 2, '#3c8f6e'); px(ctx, x + 9, y - 8, 2, 2, '#3c8f6e');
  }

  function drawCookies(ctx) {
    px(ctx, 112, 198, 20, 2, '#f2d7c0'); px(ctx, 114, 197, 16, 1, '#fff3e0');
    px(ctx, 115, 194, 6, 4, '#d9a066'); px(ctx, 117, 193, 2, 2, '#e8b87a'); px(ctx, 124, 195, 6, 3, '#c98a58');
    px(ctx, 116, 195, 1, 1, '#6b4029'); px(ctx, 126, 196, 1, 1, '#6b4029');
  }

  /* ---------------- предметы ---------------- */

  function drawKettle(ctx, k, view) {
    let { x } = k;
    const { baseY, dir } = k, t = view.t;
    const en = (view.buffs && view.buffs.energy) || 0;
    // «энергетик»: на ×1.4 чайник подрагивает, на ×1.65 — трясётся ходуном
    if (k.boiling && en >= 2) x += (Math.floor(t * (en >= 3 ? 26 : 18)) % 2) ? 1 : -1;
    const M = P.metal, S = P.metalShade, L = P.metalLight, D = P.metalDark;
    // ручка
    px(ctx, x - 10, baseY - 17, 2, 5, P.handleDark);
    px(ctx, x + 8, baseY - 17, 2, 5, P.handleDark);
    px(ctx, x - 8, baseY - 23, 16, 2, P.handleDark);
    px(ctx, x - 6, baseY - 24, 12, 1, '#6b5f78');
    // корпус
    px(ctx, x - 7, baseY - 16, 14, 3, M);
    px(ctx, x - 9, baseY - 13, 18, 6, M);
    px(ctx, x - 10, baseY - 7, 20, 7, M);
    px(ctx, x + 4, baseY - 15, 3, 2, S); px(ctx, x + 5, baseY - 13, 4, 6, S); px(ctx, x + 6, baseY - 7, 4, 7, S);
    px(ctx, x - 8, baseY - 12, 2, 6, L); px(ctx, x - 9, baseY - 6, 2, 5, L);
    px(ctx, x - 10, baseY - 1, 20, 1, D);
    // носик
    const col = M, sh = S;
    if (dir >= 0) {
      px(ctx, x + 9, baseY - 12, 4, 3, col); px(ctx, x + 11, baseY - 14, 3, 2, col); px(ctx, x + 13, baseY - 16, 3, 2, col); px(ctx, x + 15, baseY - 18, 2, 2, col);
      px(ctx, x + 11, baseY - 12, 3, 1, sh); px(ctx, x + 14, baseY - 16, 2, 1, sh);
    } else {
      px(ctx, x - 13, baseY - 12, 4, 3, col); px(ctx, x - 14, baseY - 14, 3, 2, col); px(ctx, x - 16, baseY - 16, 3, 2, col); px(ctx, x - 17, baseY - 18, 2, 2, col);
      px(ctx, x - 14, baseY - 12, 3, 1, sh); px(ctx, x - 16, baseY - 16, 2, 1, sh);
    }
    // крышка и крутилка (с энергетиком крышка подпрыгивает)
    const lidY = (k.boiling && en >= 2 && (Math.floor(t * (en >= 3 ? 22 : 14)) % 2)) ? -1 : 0;
    px(ctx, x - 4, baseY - 19 + lidY, 8, 3, '#dfe5ef'); px(ctx, x - 3, baseY - 19 + lidY, 3, 1, '#ffffff'); px(ctx, x + 2, baseY - 18 + lidY, 2, 2, S);
    px(ctx, x - 1, baseY - 22 + lidY, 3, 3, '#5a4a44'); px(ctx, x - 1, baseY - 22 + lidY, 1, 1, '#8a7a70');

    if (k.pouring) {
      const sx = x - 16;
      for (let yy = baseY - 14; yy < 188; yy += 3) px(ctx, sx, yy, 2, 2, (Math.floor(t * 14 + yy) % 2) ? '#bfe8ff' : '#8fdcff');
      px(ctx, sx - 2 + (Math.floor(t * 10) % 4), 186, 1, 1, '#bfe8ff');
      px(ctx, sx + 2 - (Math.floor(t * 8) % 3), 185, 1, 1, '#e6f6ff');
    }
    if (k.boiling) {
      const w = view.timers.boilPct || 0;
      // свисток: с энергетиком пыхтит раньше и сильнее
      if (w > 0.55 - en * 0.1) {
        const puffs = 3 + en;
        for (let i = 0; i < puffs; i++) {
          const ph = (t * (2.2 + en * 0.5) + i * 0.37) % 1;
          alpha(ctx, 1 - ph, () => px(ctx, x + 16 + (i % 3) * 2 + Math.round(Math.sin((t + i) * 9) * 1.5), baseY - 20 - Math.round(ph * (9 + en * 2)), 2, 2, en >= 3 ? '#dff4ff' : '#ffffff'));
        }
      }
      // «энергетик»: пузырьки пара по бокам корпуса
      if (en >= 1) {
        for (let i = 0; i < en; i++) {
          const ph = (t * (3.2 + i * 0.4) + i * 0.41) % 1;
          const sx = x + (i % 2 ? 12 : -11) + Math.round(Math.sin((t + i) * 7) * 1.5);
          alpha(ctx, (1 - ph) * 0.9, () => px(ctx, sx, baseY - 8 - Math.round(ph * 12), 2, 2, '#e6f6ff'));
        }
      }
    }
  }

  function drawSpoon(ctx, x, y, t) {
    ctx.save();
    ctx.translate(x + 1, y);
    ctx.rotate(Math.sin(t * 9) * 0.42);
    px(ctx, -1, -15, 2, 14, '#d9b382');
    px(ctx, -1, -15, 1, 14, '#f0d6b8');
    px(ctx, -2, -17, 4, 2, '#f0d6b8');
    ctx.restore();
  }

  function drawCup(ctx, x, baseY, v, opts) {
    opts = opts || {};
    const held = !!opts.held, cup = P.cup, shade = P.cupShade;
    if (!held) {
      px(ctx, x - 9, baseY - 2, 18, 2, '#f2d7c0');
      px(ctx, x - 11, baseY - 1, 22, 1, '#d9b89e');
      px(ctx, x - 7, baseY, 14, 1, '#c9a88e');
      if (v.raspberry) {
        px(ctx, x + 6, baseY - 7, 4, 4, '#e0457b'); px(ctx, x + 7, baseY - 7, 1, 1, '#ff9ab8');
        px(ctx, x + 9, baseY - 4, 4, 3, '#c93a6b'); px(ctx, x + 10, baseY - 4, 1, 1, '#ff9ab8');
      }
      if (v.mint) {
        px(ctx, x + 5, baseY - 4, 5, 2, '#69d39a'); px(ctx, x + 8, baseY - 6, 4, 2, '#4fb57e'); px(ctx, x + 9, baseY - 5, 1, 2, '#69d39a');
        px(ctx, x - 12, baseY - 3, 4, 2, '#4fb57e');
      }
      if (v.milk) {
        const mx = x - 34, my = baseY;
        px(ctx, mx, my - 9, 8, 9, '#f4f7fb'); px(ctx, mx + 6, my - 8, 2, 8, '#d3dceb');
        px(ctx, mx - 1, my - 11, 3, 3, '#f4f7fb'); px(ctx, mx + 2, my - 10, 6, 2, '#e8eef6');
        px(ctx, mx + 1, my - 5, 6, 2, '#7fa8e0');
        px(ctx, mx, my - 1, 8, 1, '#b9c6d8');
      }
      const cubes = [[-16, -4], [-21, -4], [-18, -8]];
      for (let i = 0; i < Math.min(3, v.sugar); i++) {
        const cx = x + cubes[i][0], cy = baseY + cubes[i][1];
        px(ctx, cx, cy, 4, 4, '#fff8ea'); px(ctx, cx, cy + 3, 4, 1, '#e3d4bd'); px(ctx, cx + 3, cy, 1, 4, '#eadcc6');
      }
    }
    // корпус
    px(ctx, x - 7, baseY - 12, 14, 7, cup);
    px(ctx, x - 6, baseY - 5, 12, 3, cup);
    px(ctx, x - 5, baseY - 2, 10, 1, shade);
    px(ctx, x + 5, baseY - 11, 2, 6, shade);
    px(ctx, x - 6, baseY - 10, 1, 6, '#ffffff');
    // ручка
    px(ctx, x + 7, baseY - 9, 2, 1, cup); px(ctx, x + 9, baseY - 8, 1, 4, cup); px(ctx, x + 7, baseY - 5, 2, 1, cup);
    // ободок и чай
    px(ctx, x - 7, baseY - 12, 14, 1, P.cupRim);
    if (v.poured) {
      const tea = v.milk ? '#d9a679' : v.raspberry ? '#c2506f' : v.mint ? '#9fbf6a' : '#b5652e';
      px(ctx, x - 6, baseY - 11, 12, 1, tea);
      if (v.milk) { px(ctx, x - 4, baseY - 11, 3, 1, '#fff3e0'); px(ctx, x + 2, baseY - 11, 2, 1, '#f0d6b8'); }
      if (v.raspberry) px(ctx, x - 2, baseY - 11, 2, 1, '#f08aa8');
    } else if (v.leaves) {
      px(ctx, x - 5, baseY - 4, 2, 1, '#3c8f6e'); px(ctx, x - 1, baseY - 4, 2, 1, '#2f7a5b'); px(ctx, x + 3, baseY - 4, 1, 1, '#3c8f6e');
      px(ctx, x - 2, baseY - 6, 1, 1, '#3c8f6e'); px(ctx, x + 1, baseY - 7, 1, 1, '#2f7a5b');
    }
    if (!held) {
      px(ctx, x - 2, baseY - 8, 1, 1, P.pink); px(ctx, x + 1, baseY - 8, 1, 1, P.pink);
      px(ctx, x - 3, baseY - 7, 5, 1, P.pink); px(ctx, x - 2, baseY - 6, 3, 1, P.pink); px(ctx, x - 1, baseY - 5, 1, 1, P.pink);
    }
    if (v.lemon && !held) {
      px(ctx, x - 10, baseY - 16, 5, 1, '#ffe066'); px(ctx, x - 11, baseY - 15, 7, 2, '#ffe066'); px(ctx, x - 10, baseY - 13, 6, 1, '#f2b705');
      px(ctx, x - 8, baseY - 15, 1, 1, '#fff3b0'); px(ctx, x - 6, baseY - 15, 1, 1, '#fff3b0');
    }
  }

  /* ---------------- частицы и рендер ---------------- */

  function drawParticles(ctx, parts) {
    for (const p of parts) {
      const a = Math.max(0, Math.min(1, p.life / p.maxLife));
      if (p.kind === 'steam') {
        const s = p.size || 3;
        px(ctx, p.x, p.y, s, s, 'rgba(' + (p.rgb || '255,255,255') + ',' + (a * (p.amax || 0.42)).toFixed(3) + ')');
      } else if (p.kind === 'spark') {
        alpha(ctx, a, () => { px(ctx, p.x - 1, p.y, 3, 1, p.color); px(ctx, p.x, p.y - 1, 1, 3, p.color); });
      } else if (p.kind === 'confetti') {
        alpha(ctx, a, () => px(ctx, p.x, p.y, p.w || 2, p.h || 3, p.color));
      } else {
        alpha(ctx, a, () => px(ctx, p.x, p.y, p.size || 1, p.size || 2, p.color || '#fff'));
      }
    }
  }

  function drawVignette(ctx) {
    const g = ctx.createRadialGradient(240, 130, 120, 240, 135, 310);
    g.addColorStop(0, 'rgba(8,4,18,0)');
    g.addColorStop(1, 'rgba(8,4,18,0.45)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // лёгкие полосы-сканлайны для пиксельного вайба
    ctx.fillStyle = 'rgba(0,0,0,0.06)';
    for (let y = 0; y < H; y += 2) ctx.fillRect(0, y, W, 1);
  }

  function kettlePose(view) {
    const v = view.v, act = view.girl.action;
    const posing = act && act.phase === 'act' ? act.type : null;
    if (v.kettleAtCup) {
      if (posing === 'pour') return { x: STATION.cup + 12, baseY: 184, dir: -1, pouring: true };
      return { x: STATION.cup + 36, baseY: ITEM_Y, dir: 1 };
    }
    if (v.kettleOnStove) return { x: STATION.stove, baseY: 190, dir: 1, boiling: !view.state.boiled && view.state.kettleOnStove };
    if (v.kettleSink || posing === 'fill') return { x: STATION.sink, baseY: ITEM_Y, dir: 1 };
    return null;
  }

  function drawLine(ctx, x0, y0, x1, y1, color, steps) {
    for (let i = 0; i <= steps; i++) {
      const q = i / steps;
      px(ctx, x0 + (x1 - x0) * q, y0 + (y1 - y0) * q, 1, 1, color);
    }
  }

  function drawCrate(ctx, x, bottom, t, landed) {
    // ящик аирдропа как в PUBG: красный короб с синим брезентом на крышке и чёрными стропами-лентами
    const L = x - 10, T = bottom - 14;
    // красный корпус
    px(ctx, L, T + 3, 20, 11, '#b8392e');
    px(ctx, L, T + 3, 2, 11, '#d4503f');
    px(ctx, L + 14, T + 3, 6, 11, '#8e2a22');
    px(ctx, L + 16, T + 3, 4, 11, '#7a231c');
    px(ctx, L + 1, bottom - 2, 18, 2, '#6e1f1a');
    px(ctx, L + 3, T + 5, 1, 6, '#e06a55');
    // синий брезент на крышке со свисающими уголками
    px(ctx, L - 1, T, 22, 3, '#5a8fd8');
    px(ctx, L - 1, T, 22, 1, '#8ab6f0');
    px(ctx, L + 13, T + 1, 8, 2, '#3f6fc0');
    px(ctx, L - 1, T + 3, 3, 2, '#4a7cc9'); px(ctx, L + 18, T + 3, 3, 2, '#3562ad');
    px(ctx, x - 3, T + 1, 2, 3, '#7fb0ee'); px(ctx, x + 1, T + 2, 2, 2, '#3f6fc0');
    // чёрные ленты-стропы: поперёк крышки и двумя полосами по фасаду
    px(ctx, L - 1, T + 1, 22, 1, '#2a2530');
    px(ctx, x - 6, T + 2, 2, 12, '#2a2530'); px(ctx, x + 4, T + 2, 2, 12, '#2a2530');
    px(ctx, x - 6, T + 2, 1, 12, '#443c52'); px(ctx, x + 4, T + 2, 1, 12, '#443c52');
    if (landed) {
      // маячок
      px(ctx, x - 1, T - 3, 2, 3, '#7d879c');
      if (Math.floor(t * 3) % 2 === 0) { px(ctx, x - 2, T - 6, 4, 3, '#ff5a5a'); px(ctx, x - 1, T - 5, 2, 1, '#ffb0b0'); }
    }
  }

  // зелёный купол парашюта с пятью секциями и зубчатым нижним краем (как у аирдропа в PUBG)
  function drawChute(ctx, x, cy) {
    const N = 36, halfW = 18, gore = N / 5;
    for (let i = 0; i < N; i++) {
      const u = i - halfW + 0.5, nx = u / halfW;
      const domeTop = Math.round(7 * (1 - Math.sqrt(Math.max(0, 1 - nx * nx))));
      const g = Math.min(4, Math.floor((u + halfW) / gore));
      const q = ((u + halfW) - (g + 0.5) * gore) / (gore * 0.5);
      const seam = Math.abs(q) > 0.86;
      const bottom = seam ? 8 : 9 + Math.round(3 * Math.sqrt(Math.max(0, 1 - q * q)));
      for (let v = domeTop; v <= bottom; v++) {
        let c;
        if (seam) c = '#34702a';
        else if (v === domeTop) c = g <= 1 ? '#9ad95c' : (g === 2 ? '#86c94f' : '#72b743');
        else if (v === bottom) c = '#3d7c2c';
        else if (v === bottom - 1 && q > 0.2) c = g >= 3 ? '#3f7d2c' : '#4d8f30';
        else if (q < -0.15) c = g >= 3 ? '#5da33a' : '#78bc46';
        else if (q < 0.3) c = g >= 3 ? '#4f9132' : '#65aa3b';
        else c = g >= 3 ? '#437f2c' : '#569733';
        px(ctx, x + i - halfW, cy + v, 1, 1, c);
      }
    }
  }

  function drawAirdrop(ctx, air, t) {
    if (!air || air.phase === 'wait' || air.phase === 'gone') return;
    const x = air.x, bottom = air.yBottom;
    if (air.phase === 'falling') {
      const sway = Math.round(Math.sin(t * 2.4 + x * 0.01) * 1.2);
      const cy = bottom - 14 - 27;
      // стропы (чёрные, как на картинке)
      const lineC = '#221d2a';
      drawLine(ctx, x - 16, cy + 9, x - 8, bottom - 14, lineC, 16);
      drawLine(ctx, x - 9, cy + 8, x - 5, bottom - 14, lineC, 16);
      drawLine(ctx, x - 3, cy + 12, x - 2, bottom - 14, lineC, 16);
      drawLine(ctx, x + 3, cy + 12, x + 2, bottom - 14, lineC, 16);
      drawLine(ctx, x + 9, cy + 8, x + 5, bottom - 14, lineC, 16);
      drawLine(ctx, x + 16, cy + 9, x + 8, bottom - 14, lineC, 16);
      drawChute(ctx, x + sway, cy);
      drawCrate(ctx, x, bottom, t, false);
    } else if (air.phase === 'landed') {
      drawCrate(ctx, x, bottom, t, true);
    }
  }

  // иконки лута 18x18 для карточки «Аирдроп вскрыт»
  function drawLootIcon(canvas, key) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 18, 18);
    ctx.imageSmoothingEnabled = false;
    const R = function (x, y, w, h, c) { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
    const L = '#252831', LM = '#343845', LL = '#5b6276', LH = '#7f879d', PL = '#474d5e', PLL = '#6b7389', PD = '#1b1d26', PDD = '#0f1016', SL = '#06080c', BR = '#f4d67e', BRD = '#a8853a';
    if (key === 'helmet') {
      R(6, 2, 6, 1, LM); R(4, 3, 10, 1, LM); R(3, 4, 12, 1, L); R(2, 5, 14, 4, L);
      R(6, 2, 4, 1, LL); R(4, 3, 4, 1, LH); R(3, 4, 3, 1, LL);
      R(13, 5, 2, 4, '#171920');
      // рамка и щель
      R(2, 8, 14, 4, PL); R(2, 8, 14, 1, PLL); R(2, 8, 1, 4, PLL); R(2, 11, 14, 1, PDD); R(15, 8, 1, 4, PD);
      R(4, 9, 10, 2, SL); R(5, 9, 2, 1, '#8a7be0'); R(11, 9, 2, 1, '#8a7be0');
      // подбородок и болты
      R(3, 12, 12, 3, LM); R(3, 12, 1, 3, PL); R(14, 12, 1, 3, PDD); R(4, 15, 10, 1, PD); R(6, 16, 6, 1, PDD);
      R(1, 7, 1, 3, BRD); R(1, 7, 1, 2, BR); R(16, 7, 1, 3, BRD); R(16, 7, 1, 2, BR);
      R(11, 13, 1, 1, '#8a90a5'); R(5, 13, 1, 1, '#8a90a5');
    } else if (key === 'pan') {
      R(6, 3, 7, 1, '#6a6a7e'); R(4, 4, 11, 2, '#5c5c6b'); R(3, 6, 13, 4, '#4a4a57'); R(3, 6, 13, 1, '#75758a');
      R(4, 10, 11, 2, '#3a3a45'); R(5, 12, 9, 2, '#2f2f39'); R(6, 14, 7, 1, '#26262f');
      R(5, 7, 5, 1, '#8a8aa0'); R(6, 5, 5, 1, '#9a9aab');
      R(14, 5, 2, 2, '#3a3a45'); R(15, 6, 2, 2, '#2f2f39'); R(16, 7, 1, 1, '#4a4a57');
    } else if (key === 'energy') {
      R(5, 2, 8, 2, '#cfd6e4'); R(5, 2, 8, 1, '#eef2fa');
      R(4, 4, 10, 10, '#3f7fd6'); R(4, 4, 10, 1, '#2a5aa0'); R(4, 13, 10, 1, '#2a5aa0');
      R(4, 4, 1, 10, '#7fb0ee'); R(13, 4, 1, 10, '#2a5aa0');
      R(5, 14, 8, 2, '#98a2b8'); R(5, 15, 8, 1, '#6f7890');
      // молния
      R(9, 5, 2, 2, '#ffd166'); R(8, 7, 2, 2, '#ffd166'); R(8, 8, 3, 1, '#ffd166'); R(9, 9, 2, 2, '#ffd166'); R(8, 11, 2, 2, '#ffd166'); R(7, 10, 1, 2, '#ffd166');
    } else if (key === 'chicken') {
      R(5, 2, 7, 1, '#c97a3a'); R(4, 3, 9, 5, '#b5652e'); R(5, 8, 7, 2, '#9c4f25'); R(6, 10, 4, 1, '#8a4420');
      R(6, 3, 4, 1, '#e09a52'); R(5, 4, 2, 2, '#d98b45'); R(12, 4, 1, 3, '#7e3f1d');
      // косточка
      R(10, 10, 2, 2, '#fff3e0'); R(12, 11, 2, 2, '#f2e2c8'); R(13, 12, 2, 2, '#fff3e0'); R(15, 11, 2, 2, '#fff3e0'); R(14, 14, 2, 2, '#f2e2c8'); R(16, 13, 1, 3, '#d9c8a8');
    } else if (key === 'medkit') {
      R(7, 2, 4, 2, '#98a2b8'); R(7, 2, 4, 1, '#cfd6e4');
      R(2, 4, 14, 11, '#f2f4fa'); R(2, 4, 14, 1, '#ffffff'); R(13, 5, 3, 10, '#cdd4e4'); R(3, 14, 12, 2, '#b9c2d6');
      R(2, 4, 1, 11, '#d6dcea'); R(15, 4, 1, 11, '#98a2b8');
      R(8, 6, 2, 7, '#e04848'); R(5, 8, 8, 2, '#e04848'); R(8, 6, 1, 2, '#ff7070'); R(5, 8, 2, 1, '#ff7070');
    }
  }

  // цвет неона (выбирается в настройках)
  const NEON_COLORS = {
    pink:   { name: 'Розовый',   rgb: [255, 70, 150] },
    mint:   { name: 'Мятный',    rgb: [70, 230, 190] },
    gold:   { name: 'Золотой',   rgb: [255, 190, 70] },
    violet: { name: 'Сиреневый', rgb: [170, 120, 255] },
    blue:   { name: 'Небесный',  rgb: [80, 165, 255] },
    red:    { name: 'Алый',      rgb: [255, 80, 90] },
    green:  { name: 'Зелёный',   rgb: [110, 235, 110] },
    white:  { name: 'Белый',     rgb: [225, 230, 255] },
  };

  // неоновая вывеска канала на стене (над полкой, под лампой)
  // pulse: 0..1 — «в чате только что написали»: вывеска вспыхивает и пускает пузырьки-сообщения
  function drawNeon(ctx, txt, t, pulse, colorKey) {
    if (!txt) return;
    const rgb = (NEON_COLORS[colorKey] || NEON_COLORS.pink).rgb, R = rgb[0], Gc = rgb[1], B = rgb[2];
    const mix = function (k) { return [Math.round(R + (255 - R) * k), Math.round(Gc + (255 - Gc) * k), Math.round(B + (255 - B) * k)]; };
    const mid = mix(0.32), core = mix(0.82);
    const rgba = function (c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; };
    const p = Math.max(0, Math.min(1, pulse || 0));
    const cx = 324, baseY = 72;
    let size = 16, w = 0;
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    for (; size >= 6; size--) {
      ctx.font = '700 ' + size + 'px "Pixelify Sans", "Trebuchet MS", sans-serif';
      w = ctx.measureText(txt).width;
      if (w <= 98) break;   // вывеска целиком помещается между окном и правой стеной
    }
    // тёмная подложка-вывеска с креплениями
    const bx = Math.round(cx - w / 2 - 9), bw = Math.round(w + 18), by = Math.round(baseY - size - 4), bh = size + 12;
    px(ctx, bx, by, bw, bh, 'rgba(18,12,32,0.72)');
    px(ctx, bx, by, bw, 1, rgba(mid, 0.30 + 0.4 * p)); px(ctx, bx, by + bh - 1, bw, 1, rgba(mid, 0.22 + 0.3 * p));
    px(ctx, bx, by, 1, bh, rgba(mid, 0.22 + 0.3 * p)); px(ctx, bx + bw - 1, by, 1, bh, rgba(mid, 0.22 + 0.3 * p));
    px(ctx, bx + 2, by + 2, 1, 1, '#b9a6d8'); px(ctx, bx + bw - 3, by + 2, 1, 1, '#b9a6d8');
    px(ctx, bx + 2, by + bh - 3, 1, 1, '#b9a6d8'); px(ctx, bx + bw - 3, by + bh - 3, 1, 1, '#b9a6d8');
    px(ctx, cx - 1, 16, 2, by - 16, '#55496e');
    // мерцание неона; при новом сообщении в чате — вспышка
    const n = Math.sin(t * 37.0) * Math.sin(t * 5.3) * Math.sin(t * 1.1 + 0.7);
    const base = n > 0.86 ? 0.45 : (0.9 + 0.1 * Math.sin(t * 2.3));
    const flick = Math.min(1, base + p * 0.45);
    // мягкое свечение на стене (с пульсом — шире и ярче)
    glow(ctx, cx, baseY - size * 0.35, Math.max(30, w * 0.85) * (1 + 0.35 * p), rgba(rgb, (0.17 * flick + 0.22 * p).toFixed(3)));
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    // ореол
    ctx.shadowColor = rgba(rgb, '0.95'); ctx.shadowBlur = 16 + 8 * p; ctx.fillStyle = rgba(rgb, (0.85 * flick).toFixed(3));
    ctx.fillText(txt, cx, baseY);
    ctx.shadowBlur = 7; ctx.fillStyle = rgba(mid, (0.8 * flick).toFixed(3));
    ctx.fillText(txt, cx, baseY);
    // яркая трубка
    ctx.shadowBlur = 2; ctx.shadowColor = rgba(core, '0.95'); ctx.fillStyle = rgba(core, (0.95 * flick).toFixed(3));
    ctx.fillText(txt, cx, baseY);
    // неоновая полоска-подчёркивание
    ctx.fillStyle = rgba(mid, (0.75 * flick).toFixed(3));
    ctx.shadowColor = rgba(rgb, '0.9'); ctx.shadowBlur = 8;
    ctx.fillRect(Math.round(cx - w / 2 - 2), baseY + 4, Math.round(w + 4), 2);
    ctx.fillStyle = rgba(core, (0.9 * flick).toFixed(3));
    ctx.fillRect(Math.round(cx - w / 2 - 2), baseY + 4, Math.round(w + 4), 1);
    // пузырьки-сообщения: пока в чате пишут, от вывески вверх поднимаются маленькие «облачка»
    if (p > 0.02) {
      for (let i = 0; i < 4; i++) {
        const ph = ((t * 0.85 + i * 0.27) % 1 + 1) % 1;
        const bxx = Math.round(cx + Math.sin(i * 2.3 + t * 2.6) * (w * 0.42 + 6));
        const byy = Math.round(by - 3 - ph * 15);
        ctx.globalAlpha = p * (1 - ph) * 0.95;
        ctx.fillStyle = rgba(mid, '1');
        ctx.fillRect(bxx, byy, 5, 4); ctx.fillRect(bxx + 1, byy + 4, 2, 1);
        ctx.fillStyle = rgba(core, '1');
        ctx.fillRect(bxx + 1, byy + 1, 1, 1); ctx.fillRect(bxx + 3, byy + 1, 1, 1);
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    // крепления
    px(ctx, Math.round(cx - w / 2 - 5), baseY + 3, 2, 4, '#7d7794');
    px(ctx, Math.round(cx + w / 2 + 3), baseY + 3, 2, 4, '#7d7794');
    ctx.restore();
  }

  // «дождь» и сканлайны внутри синей зоны (в пределах прямоугольника)
  function zoneScan(ctx, x, y, w, h, a, t) {
    ctx.save();
    ctx.beginPath(); ctx.rect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); ctx.clip();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = 'rgba(90,150,255,' + (Math.min(1, a) * 0.20).toFixed(3) + ')';
    const y0 = Math.max(0, Math.floor(y / 4) * 4), y1 = Math.min(H, y + h);
    for (let yy = y0; yy < y1; yy += 4) ctx.fillRect(Math.round(x), yy, Math.round(w), 1);
    ctx.fillStyle = 'rgba(165,210,255,' + (Math.min(1, a) * 0.30).toFixed(3) + ')';
    const tt = t || 0;
    for (let i = 0; i < 22; i++) {
      const sx = (i * 53.7 + 11 + Math.sin(i * 3.1) * 9) % W, sp = 46 + (i % 4) * 14;
      const sy = ((i * 41.3 + tt * sp) % (H + 16)) - 10;
      ctx.fillRect(Math.round(sx), Math.round(sy), 1, 4);
    }
    ctx.restore();
  }

  // Большая синяя зона (таймер заказа): варианты из настроек
  //  wall   — силовая стена с искрами ползёт справа налево и к концу раунда накрывает кухню
  //  fog    — синий туман поднимается снизу волнистой пеленой, как вода
  //  pixels — синие пиксельные блоки съедают экран с краёв к центру
  //  dome   — синяя энергетическая сфера сжимается от краёв к центру
  //  rain   — синяя гроза: тучи набегают сверху, ливень и молнии усиливаются
  //  warn   — только предупреждение: синеет по краям в последние секунды
  //  out    — зона уже накрыла кухню
  function drawZone(ctx, z, t) {
    if (!z) return;
    const tt = t || 0;
    if (z.out) {
      const a = z.a == null ? 0.7 : z.a;
      ctx.fillStyle = 'rgba(40,92,240,' + a.toFixed(3) + ')';
      ctx.fillRect(0, 0, W, H);
      zoneScan(ctx, 0, 0, W, H, 0.7, tt);
      return;
    }
    const mode = z.mode || 'wall';
    if (mode === 'wall') {
      const p = z.p, a = z.a;
      const xf = Math.round(468 - 514 * Math.pow(p, 1.22));     // фронт стены: с правого края до левого
      if (xf <= 0) {
        // стена уже прошла экран
        ctx.fillStyle = 'rgba(44,100,248,' + Math.min(1, a * 0.86).toFixed(3) + ')';
        ctx.fillRect(0, 0, W, H);
        zoneScan(ctx, 0, 0, W, H, a, tt);
      } else if (xf < W) {
        ctx.save();
        ctx.beginPath(); ctx.rect(xf, 0, W - xf, H); ctx.clip();
        // толща стены: полупрозрачная, у фронта светлее и плотнее
        const g = ctx.createLinearGradient(xf + 84, 0, xf, 0);
        g.addColorStop(0, 'rgba(30,72,226,' + (a * 0.58).toFixed(3) + ')');
        g.addColorStop(0.45, 'rgba(44,104,252,' + (a * 0.68).toFixed(3) + ')');
        g.addColorStop(1, 'rgba(92,164,255,' + Math.min(1, a * 0.92).toFixed(3) + ')');
        ctx.fillStyle = g;
        ctx.fillRect(xf, 0, W - xf, H);
        zoneScan(ctx, xf, 0, W - xf, H, a, tt);
        // энергетическая сетка из ромбов, бегущая в толще стены
        ctx.globalCompositeOperation = 'lighter';
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(140,195,255,' + (a * 0.26).toFixed(3) + ')';
        const gap = 16, drift = (tt * 12) % gap;
        ctx.beginPath();
        for (let k = -H - gap; k < W + H + gap; k += gap) {
          const x0 = k + drift; ctx.moveTo(x0 + 0.5, 0); ctx.lineTo(x0 + H + 0.5, H);
          const x1 = k - drift + H; ctx.moveTo(x1 + 0.5, 0); ctx.lineTo(x1 - H + 0.5, H);
        }
        ctx.stroke();
        // светящаяся полоса у самого фронта
        const g2 = ctx.createLinearGradient(xf, 0, xf + 22, 0);
        g2.addColorStop(0, 'rgba(190,228,255,' + Math.min(1, a * 0.6).toFixed(3) + ')');
        g2.addColorStop(1, 'rgba(170,220,255,0)');
        ctx.fillStyle = g2; ctx.fillRect(xf, 0, 22, H);
        ctx.restore();
        // свечение фронта в безопасную зону, яркая кромка и искры
        const g3 = ctx.createLinearGradient(xf - 26, 0, xf, 0);
        g3.addColorStop(0, 'rgba(120,180,255,0)');
        g3.addColorStop(1, 'rgba(120,180,255,' + (a * 0.30).toFixed(3) + ')');
        ctx.fillStyle = g3; ctx.fillRect(xf - 26, 0, 26, H);
        ctx.save();
        ctx.shadowColor = 'rgba(110,180,255,1)'; ctx.shadowBlur = 14;
        ctx.fillStyle = 'rgba(175,222,255,' + Math.min(1, 0.6 + a * 0.4).toFixed(3) + ')';
        ctx.fillRect(xf - 1, 0, 3, H);
        ctx.shadowBlur = 4;
        ctx.fillStyle = 'rgba(240,250,255,0.95)';
        ctx.fillRect(xf, 0, 1, H);
        ctx.restore();
        for (let i = 0; i < 16; i++) {
          const sy = H + 10 - ((i * 37.7 + tt * (34 + (i % 5) * 13)) % (H + 20));
          const sx = xf + 3 + ((i * 7) % 12) + (i % 3) * 2 + Math.round(1.6 * Math.sin(tt * 4 + i * 1.9));
          px(ctx, sx, sy, 1, 2 + (i % 3), 'rgba(225,244,255,' + (0.5 + 0.4 * Math.abs(Math.sin(tt * 7 + i * 2.3))).toFixed(3) + ')');
        }
      }
    } else if (mode === 'fog') {
      const p = z.p, a = z.a;
      const base = 274 - 300 * Math.pow(p, 1.12);              // средний уровень тумана
      const wave = function (x) {
        return base + 4.5 * Math.sin(x * 0.045 + tt * 1.3) + 2.6 * Math.sin(x * 0.11 - tt * 2.1 + 1.3) + 1.4 * Math.sin(x * 0.23 + tt * 3.3);
      };
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(-4, H + 4);
      for (let x = -4; x <= W + 4; x += 6) ctx.lineTo(x, wave(x));
      ctx.lineTo(W + 4, H + 4); ctx.closePath();
      const g = ctx.createLinearGradient(0, base - 8, 0, H);
      g.addColorStop(0, 'rgba(104,166,255,' + Math.min(1, a * 0.66).toFixed(3) + ')');
      g.addColorStop(0.3, 'rgba(58,118,252,' + Math.min(1, a * 0.80).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(28,72,226,' + Math.min(1, a * 0.94).toFixed(3) + ')');
      ctx.fillStyle = g; ctx.fill();
      ctx.clip();
      zoneScan(ctx, 0, 0, W, H, a, tt);
      // клубы тумана, ползущие в толще
      for (let i = 0; i < 9; i++) {
        const cx = ((i * 61.3 + tt * (4 + (i % 3) * 3)) % (W + 80)) - 40;
        const cy = base + 12 + (i % 4) * 18 + Math.sin(tt * 0.9 + i) * 4;
        glow(ctx, cx, cy, 24 + (i % 3) * 8, 'rgba(176,218,255,' + (0.11 + 0.05 * Math.sin(tt * 1.7 + i)).toFixed(3) + ')');
      }
      // пузырьки
      for (let i = 0; i < 16; i++) {
        const period = 2.6 + (i % 5) * 0.6;
        const pr = ((tt / period + i * 0.37) % 1);
        const bx = (i * 43.1 + 17 + Math.sin(tt * 2 + i) * 5) % W;
        const by = H - pr * Math.max(0, H - base + 14);
        if (by > wave(bx) + 5) { px(ctx, bx, by, 1, 1, 'rgba(215,238,255,0.75)'); if (i % 3 === 0) px(ctx, bx - 1, by + 1, 3, 1, 'rgba(215,238,255,0.4)'); }
      }
      ctx.restore();
      // светящаяся кромка-пена
      ctx.save();
      ctx.shadowColor = 'rgba(130,190,255,0.95)'; ctx.shadowBlur = 10;
      ctx.strokeStyle = 'rgba(208,236,255,' + Math.min(1, 0.55 + a * 0.4).toFixed(3) + ')';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let x = -4; x <= W + 4; x += 6) { const y = wave(x); if (x === -4) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
      ctx.stroke();
      ctx.restore();
    } else if (mode === 'pixels') {
      // синие пиксельные блоки 10x10 съедают экран с краёв к центру
      const CS = 10, cols = 48, rows = 27;
      const pe = z.p, seed = z.seed || 1, a = z.a;
      for (let ry = 0; ry < rows; ry++) {
        for (let cx = 0; cx < cols; cx++) {
          const nx = (cx + 0.5 - 24) / 24, ny = (ry + 0.5 - 13.5) / 13.5;
          const edge = Math.min(1, Math.max(Math.abs(nx), Math.abs(ny)));
          const hsh = Math.sin((ry * 48 + cx) * 12.9898 + seed * 78.233) * 43758.5453;
          const r = hsh - Math.floor(hsh);
          const th = (1 - edge) * 0.86 + r * 0.12;
          if (pe <= th) continue;
          const age = Math.min(1, (pe - th) / 0.16);
          const flick = 0.87 + 0.13 * Math.sin(tt * 12 + cx * 1.7 + ry * 2.3);
          const al = Math.min(1, (0.50 + 0.32 * age) * a * flick);
          const X = cx * CS, Y = ry * CS;
          px(ctx, X, Y, CS, CS, 'rgba(52,112,250,' + al.toFixed(3) + ')');
          px(ctx, X, Y, CS - 1, 1, 'rgba(156,208,255,' + (al * 0.55).toFixed(3) + ')');
          px(ctx, X, Y, 1, CS - 1, 'rgba(156,208,255,' + (al * 0.40).toFixed(3) + ')');
          px(ctx, X + 1, Y + CS - 1, CS - 1, 1, 'rgba(20,50,170,' + (al * 0.45).toFixed(3) + ')');
          if (age < 0.55) px(ctx, X + 2, Y + 2, 3, 3, 'rgba(210,236,255,' + (0.55 * (1 - age / 0.55) * flick).toFixed(3) + ')');
          else if (r > 0.80) px(ctx, X + 4, Y + 4, 2, 2, 'rgba(200,232,255,' + (al * 0.55).toFixed(3) + ')');
        }
      }
    } else if (mode === 'dome') {
      // синяя энергетическая сфера сжимается от краёв к центру
      const p = z.p, a = z.a, cx = 240, cy = 136;
      const R = Math.max(0, 318 - 352 * p);
      if (R > 1) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, W, H);
        ctx.arc(cx, cy, R, 0, Math.PI * 2, true);
        const g = ctx.createRadialGradient(cx, cy, R * 0.7, cx, cy, Math.max(R + 1, 300));
        g.addColorStop(0, 'rgba(52,108,250,' + Math.min(1, a * 0.72).toFixed(3) + ')');
        g.addColorStop(1, 'rgba(26,64,214,' + Math.min(1, a * 0.92).toFixed(3) + ')');
        ctx.fillStyle = g;
        ctx.fill('evenodd');
        ctx.clip('evenodd');                 // дальше рисуем только вне круга
        zoneScan(ctx, 0, 0, W, H, a, tt);
        ctx.globalCompositeOperation = 'lighter';
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(140,195,255,' + (a * 0.22).toFixed(3) + ')';
        for (const k of [0, 1, 2]) { ctx.beginPath(); ctx.arc(cx, cy, R + 16 + k * 18 + ((tt * 10) % 18), 0, Math.PI * 2); ctx.stroke(); }
        ctx.restore();
        // светящаяся кромка купола
        ctx.save();
        ctx.shadowColor = 'rgba(120,185,255,1)'; ctx.shadowBlur = 14;
        ctx.strokeStyle = 'rgba(180,226,255,' + Math.min(1, 0.6 + a * 0.35).toFixed(3) + ')';
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
        ctx.shadowBlur = 4; ctx.strokeStyle = 'rgba(240,250,255,0.95)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
        // бегущие штрихи по кромке
        ctx.save();
        ctx.strokeStyle = 'rgba(225,244,255,' + (0.55 + 0.35 * Math.sin(tt * 5)).toFixed(3) + ')';
        ctx.lineWidth = 2;
        for (let k = 0; k < 12; k++) {
          const a0 = tt * 0.6 + k * Math.PI / 6;
          ctx.beginPath(); ctx.arc(cx, cy, R - 1, a0, a0 + 0.22); ctx.stroke();
        }
        ctx.restore();
      } else {
        ctx.fillStyle = 'rgba(44,100,248,' + Math.min(1, a * 0.9).toFixed(3) + ')';
        ctx.fillRect(0, 0, W, H);
        zoneScan(ctx, 0, 0, W, H, a, tt);
      }
    } else if (mode === 'rain') {
      // синяя гроза: тучи набегают сверху, ливень усиливается, сверкают молнии
      const p = z.p, a = z.a, seed = z.seed || 1;
      ctx.fillStyle = 'rgba(26,56,168,' + Math.min(1, 0.10 + 0.46 * p).toFixed(3) + ')';
      ctx.fillRect(0, 0, W, H);
      const cloudY = function (x) { return 10 + 54 * Math.pow(p, 1.15) + 7 * Math.sin(x * 0.055 + tt * 0.7 + seed) + 4 * Math.sin(x * 0.13 - tt * 1.1 + seed * 2.1); };
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(-4, -4);
      for (let x = -4; x <= W + 4; x += 8) ctx.lineTo(x, cloudY(x));
      ctx.lineTo(W + 4, -4); ctx.closePath();
      const cg = ctx.createLinearGradient(0, 0, 0, 20 + 70 * p);
      cg.addColorStop(0, 'rgba(14,20,62,' + Math.min(1, 0.88 + 0.1 * p).toFixed(3) + ')');
      cg.addColorStop(0.55, 'rgba(30,52,140,0.92)');
      cg.addColorStop(1, 'rgba(52,96,224,0.86)');
      ctx.fillStyle = cg; ctx.fill();
      ctx.clip();
      for (let i = 0; i < 10; i++) {
        const bx = ((i * 57.3 + tt * (3 + (i % 3) * 2) + seed * 29) % (W + 70)) - 35;
        const by = cloudY(bx) - 10 - (i % 3) * 7;
        glow(ctx, bx, by, 26 + (i % 3) * 8, 'rgba(120,160,255,' + (0.10 + 0.06 * Math.sin(tt * 1.3 + i)).toFixed(3) + ')');
      }
      ctx.restore();
      // ливень: косые струи, с дождём всё гуще
      const drops = Math.round(26 + 70 * p);
      ctx.save();
      ctx.strokeStyle = 'rgba(170,214,255,' + Math.min(1, 0.28 + 0.45 * p).toFixed(3) + ')';
      ctx.lineWidth = 1; ctx.beginPath();
      for (let i = 0; i < drops; i++) {
        const sp = 150 + (i % 5) * 34;
        const dx = ((i * 41.7 + seed * 13.7) % (W + 30)) - 10;
        const dy = ((i * 59.3 + tt * sp) % (H + 24)) - 12;
        if (dy < cloudY(dx) + 2) continue;
        ctx.moveTo(Math.round(dx), Math.round(dy)); ctx.lineTo(Math.round(dx - 2), Math.round(dy + 6 + (i % 3)));
      }
      ctx.stroke();
      ctx.restore();
      // молния: вспышка и ломаный разряд от тучи вниз
      const strikeT = tt * (0.26 + 0.34 * p);
      const k = Math.floor(strikeT), f = strikeT - k;
      if (f < 0.12) {
        const hsh = Math.abs(Math.sin((k + seed * 7.1) * 12.9898) * 43758.5453) % 1;
        const fl = (1 - f / 0.12) * (0.5 + 0.4 * p);
        ctx.fillStyle = 'rgba(186,222,255,' + (fl * 0.26).toFixed(3) + ')';
        ctx.fillRect(0, 0, W, H);
        const bx = 170 + hsh * 140, by0 = cloudY(bx) - 2;
        const segs = 7, len = 46 + hsh * 60;
        ctx.save();
        ctx.shadowColor = 'rgba(170,215,255,1)'; ctx.shadowBlur = 10;
        ctx.fillStyle = 'rgba(236,246,255,' + Math.min(1, 0.6 + fl).toFixed(3) + ')';
        let bx0 = bx, byy0 = by0;
        for (let sg = 1; sg <= segs; sg++) {
          const h2 = Math.abs(Math.sin((k * 3.3 + sg) * 21.113 + seed) * 43758.5453) % 1;
          const nx = bx + (h2 - 0.5) * 22 + (sg % 2 ? 4 : -4), ny = by0 + (len * sg) / segs;
          ctx.fillRect(Math.round(Math.min(bx0, nx)), Math.round(Math.min(byy0, ny)), 2, Math.round(Math.abs(ny - byy0)) + 1);
          bx0 = nx; byy0 = ny;
        }
        ctx.restore();
      }
    } else if (mode === 'warn') {
      const a = z.a || 0;
      if (a > 0.01) {
        const g = ctx.createRadialGradient(W / 2, 142, 70, W / 2, 142, 300);
        g.addColorStop(0, 'rgba(52,108,250,0)');
        g.addColorStop(0.55, 'rgba(56,114,252,' + (a * 0.25).toFixed(3) + ')');
        g.addColorStop(1, 'rgba(34,78,236,' + (a * 0.85).toFixed(3) + ')');
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
        const p = 0.5 + 0.5 * Math.sin(tt * 9);
        ctx.save();
        ctx.lineWidth = 5 + p * 3; ctx.strokeStyle = 'rgba(130,185,255,' + (a * (0.35 + 0.4 * p)).toFixed(3) + ')';
        ctx.shadowColor = 'rgba(90,150,255,0.9)'; ctx.shadowBlur = 12;
        ctx.strokeRect(3, 3, W - 6, H - 6);
        ctx.restore();
      }
    }
    // волна, накрывшая кухню
    if (z.flash > 0.01) {
      ctx.save();
      ctx.fillStyle = 'rgba(46,102,246,' + (z.flash * 0.66).toFixed(3) + ')';
      ctx.fillRect(0, 0, W, H);
      zoneScan(ctx, 0, 0, W, H, z.flash, tt);
      ctx.restore();
    }
  }

  function drawStorm(ctx, st, t) {
    if (!st || !(st.a > 0.001)) return;
    const a = Math.max(0, Math.min(1, st.a));
    const tt = t || 0, seed = st.seed || 0;
    const rnd = function (i, k) { const x = Math.sin(i * 127.1 + k * 311.7 + seed * 17.3) * 43758.5453; return x - Math.floor(x); };
    ctx.save();
    const nt = !!st.night;               // ночью на Викенди — белая снежная буря вместо песочной пыльной
    const dust = nt ? '198,214,242' : '238,198,122';
    // общая песочная мгла: гуще справа (оттуда летит стена пыли)
    const g = ctx.createLinearGradient(480, 0, 0, 0);
    if (nt) {
      // снежная буря: холодная сине-серая ночная мгла (снег виден, но не «день»)
      g.addColorStop(0, 'rgba(64,82,128,' + (0.54 * a).toFixed(3) + ')');
      g.addColorStop(0.45, 'rgba(88,108,152,' + (0.38 * a).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(118,138,178,' + (0.25 * a).toFixed(3) + ')');
    } else {
      g.addColorStop(0, 'rgba(214,166,92,' + (0.58 * a).toFixed(3) + ')');
      g.addColorStop(0.45, 'rgba(196,148,84,' + (0.38 * a).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(160,116,70,' + (0.26 * a).toFixed(3) + ')');
    }
    ctx.fillStyle = g; ctx.fillRect(0, 0, 480, 270);
    // стена пыли наезжает справа мягко, вместе с a (дышит и клубится)
    const grow = a * a * (3 - 2 * a);
    const wall = (48 + (16 + 14 * Math.sin(tt * 1.7) + 8 * Math.sin(tt * 4.3 + 1)) * grow) * grow;
    const gw = ctx.createLinearGradient(480, 0, 480 - wall - 34, 0);
    gw.addColorStop(0, 'rgba(' + dust + ',' + (0.62 * a).toFixed(3) + ')');
    gw.addColorStop(0.55, 'rgba(' + dust + ',' + (0.30 * a).toFixed(3) + ')');
    gw.addColorStop(1, 'rgba(' + dust + ',0)');
    ctx.fillStyle = gw; ctx.fillRect(480 - wall - 34, 0, wall + 34, 270);
    // клубы пыли на переднем крае стены — округлые, перекатываются
    for (let i = 0; i < 9; i++) {
      const cy = 12 + i * 31 + Math.sin(tt * 1.5 + i * 1.9) * 9;
      const cx = 480 - wall + 14 + Math.sin(tt * 0.9 + i * 2.3) * 18 * grow;
      const r = 26 + 12 * Math.sin(tt * 1.1 + i * 1.3);
      const gg = ctx.createRadialGradient(cx, cy, 1, cx, cy, r);
      gg.addColorStop(0, 'rgba(' + dust + ',' + (0.34 * a).toFixed(3) + ')');
      gg.addColorStop(1, 'rgba(' + dust + ',0)');
      ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    }
    // пыльные вихри-клубы: большие мягкие пятна, ползущие справа налево
    for (let i = 0; i < 6; i++) {
      const span = 640;
      const cx = 560 - ((((tt * (34 + i * 9) + i * 93) % span) + span) % span);
      const cy = 40 + rnd(i, 7) * 190 + Math.sin(tt * 1.3 + i * 2) * 10;
      const r = 26 + rnd(i, 8) * 32;
      const gg = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
      gg.addColorStop(0, 'rgba(' + dust + ',' + (0.30 * a).toFixed(3) + ')');
      gg.addColorStop(1, 'rgba(' + dust + ',0)');
      ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    }
    // косые песчаные струи, летящие справа налево с порывами
    const speed = 150 + 30 * Math.sin(tt * 1.1);
    for (let i = 0; i < 54; i++) {
      const sp = 0.6 + rnd(i, 1) * 0.9;
      const span = 560;
      const x = 520 - ((((tt * speed * sp + rnd(i, 2) * span) % span) + span) % span);
      const y = rnd(i, 3) * 270 + Math.sin(tt * 2 + i) * 3;
      const len = 8 + rnd(i, 4) * 26;
      const al = (0.16 + 0.34 * rnd(i, 5)) * a;
      ctx.fillStyle = nt ? (i % 3 === 0 ? 'rgba(214,206,244,' + al.toFixed(3) + ')' : 'rgba(160,146,206,' + al.toFixed(3) + ')')
                         : (i % 3 === 0 ? 'rgba(255,232,176,' + al.toFixed(3) + ')' : 'rgba(232,190,120,' + al.toFixed(3) + ')');
      for (let d = 0; d < len; d += 2) ctx.fillRect(Math.round(x + d), Math.round(y - d * 0.32), 2, 1);
    }
    // песчинки, скачущие у пола
    for (let i = 0; i < 28; i++) {
      const span = 500;
      const x = 490 - ((((tt * (70 + rnd(i, 9) * 90) + rnd(i, 10) * span) % span) + span) % span);
      const y = 196 + rnd(i, 11) * 70;
      ctx.fillStyle = 'rgba(' + dust + ',' + ((0.3 + 0.3 * rnd(i, 12)) * a).toFixed(3) + ')';
      ctx.fillRect(Math.round(x), Math.round(y), i % 3 === 0 ? 2 : 1, 1);
    }
    // из выбитого окна тянет пылью: чем меньше задёрнута штора, тем шире поток
    const closed = Math.max(0, Math.min(1, st.closed || 0));
    const cov = Math.round(106 * closed);           // на сколько пикселей уже задвинута ткань от x=157
    const exL = 157 + cov, exR = 257;               // открытая (ещё не закрытая шторой) часть окна
    if (exR - exL > 4) {
      // тёплое свечение у проёма
      const mx = (exL + exR) / 2, my = 60;
      const gh = ctx.createRadialGradient(mx, my, 2, mx, my, 62);
      gh.addColorStop(0, 'rgba(' + (nt ? '160,158,214' : '240,198,120') + ',' + (0.30 * a).toFixed(3) + ')');
      gh.addColorStop(1, 'rgba(' + (nt ? '160,158,214' : '240,198,120') + ',0)');
      ctx.fillStyle = gh; ctx.beginPath(); ctx.arc(mx, my, 62, 0, Math.PI * 2); ctx.fill();
      // струи пыли, вылетающие из проёма вниз-влево, в кухню
      for (let i = 0; i < 30; i++) {
        const sp = 0.7 + rnd(i, 31) * 0.9;
        const sx = exL + rnd(i, 32) * (exR - exL), sy = 26 + rnd(i, 33) * 64;
        const p = ((tt * 0.85 * sp + rnd(i, 34)) % 1 + 1) % 1;
        const L = 78;
        const al0 = (0.28 + 0.32 * rnd(i, 35)) * a;
        for (let d = 0; d < 16; d += 2) {
          const k = p + d / L;
          if (k >= 1) continue;
          const x = sx - k * L, y = sy + k * L * 0.58 + Math.sin(tt * 5 + i) * 1.5;
          ctx.fillStyle = 'rgba(' + (nt ? '190,184,232' : '248,214,146') + ',' + (al0 * (1 - k * 0.7)).toFixed(3) + ')';
          ctx.fillRect(Math.round(x), Math.round(y), 2, 1);
        }
      }
    }
    ctx.restore();
  }

  // всплывающие надписи в мире («×2 +10» и т.п.)
  function drawFloats(ctx, list, t) {
    if (!list || !list.length) return;
    ctx.save();
    ctx.font = '700 10px "Pixelify Sans", "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    for (let i = 0; i < list.length; i++) {
      const f = list[i];
      const p = Math.max(0, Math.min(1, (t - f.from) / Math.max(0.01, f.until - f.from)));
      if (p >= 1) continue;
      const y = Math.round(f.y - 16 * (1 - Math.pow(1 - p, 2)));
      ctx.globalAlpha = Math.min(1, (1 - p) * 2.2);
      ctx.fillStyle = 'rgba(8,16,40,0.9)';
      ctx.fillText(f.text, Math.round(f.x) + 1, y + 1);
      ctx.fillStyle = f.color || '#ffe08a';
      ctx.fillText(f.text, Math.round(f.x), y);
    }
    ctx.restore();
  }

  function render(ctx, view) {
    const t = view.t, g = view.girl, v = view.v;
    ctx.imageSmoothingEnabled = false;

    drawWall(ctx);
    drawWindow(ctx, t, view.plane, view.sky, view.storm || null);
    drawCurtain(ctx, view.curtain, t);
    drawShelf(ctx);
    drawLamp(ctx);
    drawNeon(ctx, view.neon, t, view.chatPulse || 0, view.neonColor);
    drawLights(ctx, t);
    glow(ctx, 292, 46, 150, 'rgba(255,190,110,0.20)');

    // ауры от бафов: «курочка» — тёплое золотое свечение, «аптечка» — мятное
    const bf = view.buffs || {};
    if (bf.chicken) glow(ctx, g.x, 152, 28 + bf.chicken * 7, 'rgba(255,200,90,' + (0.08 + 0.05 * bf.chicken).toFixed(2) + ')');
    if (bf.medkit) glow(ctx, g.x, 152, 26 + bf.medkit * 7, 'rgba(110,230,160,' + (0.07 + 0.05 * bf.medkit).toFixed(2) + ')');

    // девушка (за стойкой)
    drawGirl(ctx, g, t);

    // стойка и станции
    drawCounter(ctx);
    drawStove(ctx, view);
    drawSink(ctx, view);
    drawTray(ctx);
    drawCaddy(ctx);
    drawCookies(ctx);

    // чайник
    const k = kettlePose(view);
    if (k) drawKettle(ctx, k, view);

    // чашка на стойке
    if (v.cup && !v.cupHeld) {
      if (v.cupOnTray) drawCup(ctx, STATION.tray, 194, v, {});
      else {
        drawCup(ctx, STATION.cup, ITEM_Y, v, {});
        if (g.pose === 'stir') drawSpoon(ctx, STATION.cup, 189, t);
      }
    }
    // чашка в руках
    if (v.cupHeld) {
      const gx = Math.round(g.x), d = g.dir >= 0 ? 1 : -1;
      if (g.pose === 'sip') drawCup(ctx, gx + d * 4, 170, v, { held: true });
      else drawCup(ctx, gx + d * 27, 184, v, { held: true });
    }

    // аирдроп (может быть несколько посылок)
    if (view.air) view.air.forEach(function (a) { drawAirdrop(ctx, a, t); });

    drawParticles(ctx, view.particles);
    drawZone(ctx, view.zone, t);
    drawStorm(ctx, view.storm, t);
    drawFloats(ctx, view.floats, t);
    drawVignette(ctx);
  }

  // палитры скинов (используются в настройках)
  const HAIR_COLORS = {
    pink: { name: 'Розовый', base: '#f48fb1', dark: '#c96b8e', light: '#ffc0d6' },
    mint: { name: 'Мятный', base: '#7ee0c8', dark: '#4aa896', light: '#b8f5e6' },
    gold: { name: 'Золотой', base: '#ffd166', dark: '#c9993f', light: '#ffe9a8' },
    lilac: { name: 'Сиреневый', base: '#b79cff', dark: '#8368cc', light: '#dccdff' },
    cherry: { name: 'Вишнёвый', base: '#e0526e', dark: '#a83754', light: '#ff8fa3' },
    blue: { name: 'Небесный', base: '#6aa8ff', dark: '#4275c9', light: '#b3d4ff' },
    night: { name: 'Чёрный', base: '#5a4a6e', dark: '#382c4a', light: '#8a78a3' },
    snow: { name: 'Белый', base: '#f2ecff', dark: '#c4b9de', light: '#ffffff' },
  };
  const OUTFIT_COLORS = {
    blue: { name: 'Синий', base: '#6c7bf0', shade: '#4d5ac4', apron: '#fff3e0', apronShade: '#ecd5b8' },
    pink: { name: 'Розовый', base: '#ff8fb3', shade: '#c9587f', apron: '#fff3e0', apronShade: '#ecd5b8' },
    mint: { name: 'Мятный', base: '#4fc9a8', shade: '#2e9480', apron: '#f4fff9', apronShade: '#cfe6dc' },
    coral: { name: 'Коралловый', base: '#ff7a5c', shade: '#c24e38', apron: '#fff3e0', apronShade: '#ecd5b8' },
    lilac: { name: 'Сиреневый', base: '#a57cf0', shade: '#7450bd', apron: '#fbf3ff', apronShade: '#dccbe8' },
    gold: { name: 'Золотой', base: '#e8b64a', shade: '#b38226', apron: '#fff3e0', apronShade: '#ecd5b8' },
    teal: { name: 'Бирюзовый', base: '#2f97b8', shade: '#1f6a86', apron: '#f0fbff', apronShade: '#c9dfe8' },
    night: { name: 'Тёмный', base: '#4a4168', shade: '#2e2848', apron: '#e9e2f5', apronShade: '#c4b9de' },
  };
  const OUTFIT_STYLES = [
    { key: 'dress', name: 'Платье с фартуком' }, { key: 'sundress', name: 'Сарафан' },
    { key: 'hoodie', name: 'Худи' }, { key: 'shirt', name: 'Рубашка с жилетом' },
    { key: 'skeleton', name: 'Костюм-скелет' },
  ];
  const EYE_COLORS = {
    violet: { name: 'Фиалка', base: '#5b4bb8', light: '#8a7be0', dark: '#3d3185' },
    blue: { name: 'Небо', base: '#3f7fd6', light: '#7fb8ff', dark: '#2a5aa0' },
    green: { name: 'Изумруд', base: '#2f9a6e', light: '#6fd9a8', dark: '#1f6e4d' },
    amber: { name: 'Янтарь', base: '#c9822f', light: '#ffc46b', dark: '#8f5a1c' },
    red: { name: 'Рубин', base: '#c23b5a', light: '#ff7a96', dark: '#8c2740' },
    teal: { name: 'Бирюза', base: '#2a9aa8', light: '#6fd9e6', dark: '#1c6e79' },
  };
  window.Art = { render, W, H, ITEM_Y, STATION, drawCup: drawCup, drawLootIcon: drawLootIcon, SKINS: { hair: HAIR_COLORS, eyes: EYE_COLORS, neon: NEON_COLORS, outfits: OUTFIT_COLORS }, OUTFIT_STYLES: OUTFIT_STYLES };
})();
