/* Pixel art: the companion, its cosmetics, backgrounds and pixel icons.
   Built from the earlier pixel prototype (archive/pixel-prototype).
   Item ids match public.companion_items in the database (prices live there).
   Each grid row is a string; each character maps to a colour in PAL ('.' = empty). */
(function () {
  'use strict';
  const PAL = {
    n: '#1E3A8A', // navy outline
    o: '#FF6B2C', // orange
    O: '#E5501A', // dark orange
    b: '#2563EB', // cobalt
    l: '#93C5FD', // light blue
    s: '#DBEAFE', // sky
    y: '#FACC15', // gold
    d: '#CA8A04', // dark gold
    w: '#FFFFFF',
    p: '#F9A8D4', // pink
    k: '#A16207', // brown
    t: '#D6B47A', // khaki
    g: '#16A34A', // green
    G: '#86EFAC', // light green
    r: '#EF4444', // red
    m: '#1F2937', // near-black
    v: '#7C3AED', // violet
    c: '#EADBC8', // cream
    T: '#14B8A6', // lagoon teal
    K: '#0F172A', // night sky
    P: '#C084FC', // dusk purple
    e: '#166534', // dark green
  };

  function svg(grid, cls = 'px', fill = false) {
    const h = grid.length;
    const w = Math.max(...grid.map(r => r.length));
    let rects = '';
    grid.forEach((row, y) => {
      // merge horizontal runs of the same colour into one rect
      let x = 0;
      while (x < row.length) {
        const ch = row[x];
        let run = 1;
        while (x + run < row.length && row[x + run] === ch) run++;
        if (ch !== '.' && ch !== ' ' && PAL[ch]) {
          rects += `<rect x="${x}" y="${y}" width="${run}" height="1" fill="${PAL[ch]}"/>`;
        }
        x += run;
      }
    });
    return `<svg class="${cls}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid ${fill ? 'slice' : 'meet'}" shape-rendering="crispEdges" aria-hidden="true">${rects}</svg>`;
  }

  // ------------------------------------------------------------------
  // Wearables
  // ------------------------------------------------------------------
  const ACC = {
    hat: {
      gradcap: { grid: [
        '.......nn.......',
        '.....nnmmnn.....',
        '...nnmmmmmmnn...',
        '.nnmmmmmmmmmmnn.',
        '...nnmmmmmmnny..',
        '....nmmmmmmn.y..',
        '....nmmmmmmn.yy.',
        '....nnnnnnnn....',
      ]},
      bucket: { grid: [
        '....nnnnnnnn....',
        '...noooooooon...',
        '...nbbbbbbbbn...',
        '.nnoooooooooonn.',
        'noooooooooooooon',
        '.nnnnnnnnnnnnnn.',
      ]},
      beanie: { grid: [
        '.......yy.......',
        '......nyyn......',
        '....nnbbbbnn....',
        '...nbbbbbbbbn...',
        '..nbblbblbblbn..',
        '..nbbbbbbbbbbn..',
        '.nwwwwwwwwwwwwn.',
        '.nnnnnnnnnnnnnn.',
      ]},
      partyhat: { grid: [
        '.......yy.......',
        '.......nn.......',
        '......nppn......',
        '......npbn......',
        '.....nppppn.....',
        '.....nbppbn.....',
        '....nppppppn....',
        '....npbppbpn....',
        '...nnnnnnnnnn...',
      ]},
      chef: { grid: [
        '...nnn.nnn.nnn..',
        '..nwwwnwwwnwwwn.',
        '..nwwwwwwwwwwwn.',
        '...nwwwwwwwwwn..',
        '....nwwwwwwwn...',
        '....nwwwwwwwn...',
        '....ncccccccn...',
        '....nnnnnnnnn...',
      ]},
      songkok: { grid: [
        '....nnnnnnnn....',
        '...nmmmmmmmmn...',
        '..nmmmmmmmmmmn..',
        '..nmmmmmmmmmmn..',
        '..nmmmmmmmmmmn..',
        '..nnnnnnnnnnnn..',
      ]},
      crown: { grid: [
        '.y.....yy.....y.',
        'nyn...nyyn...nyn',
        'nyyn.nyyyyn.nyyn',
        'nyyynyyyyyynyyyn',
        'nyyyyyyyyyyyyyyn',
        'nyyryyybbyyyryyn',
        'nyyyyyyyyyyyyyyn',
        'nddddddddddddddn',
        'nnnnnnnnnnnnnnnn',
      ]},
    },
    glasses: {
      shades: { grid: [
        'nnnnnnnnnnnnnnnn',
        '.nmmmmnnnnmmmmn.',
        '.nmwmmn..nmwmmn.',
        '..nmmn....nmmn..',
        '...nn......nn...',
      ]},
      specs: { grid: [
        '..nnn......nnn..',
        '.nlwln....nlwln.',
        '.nllln.nn.nllln.',
        '..nnn......nnn..',
      ]},
      stars: { grid: [
        '...n........n...',
        '..nyn......nyn..',
        'nnyyynnnnnnyyynn',
        '.nyyyn....nyyyn.',
        '.nynyn....nynyn.',
        '.n...n....n...n.',
      ]},
      hearts: { grid: [
        '.nn.nn....nn.nn.',
        'nppnppn..nppnppn',
        'npppppnnnnpppppn',
        '.npppn....npppn.',
        '..npn......npn..',
        '...n........n...',
      ]},
      monocle: { grid: [
        '..........nnn...',
        '.........nlwln..',
        '.........nllln..',
        '..........nnn...',
        '...........y....',
        '............y...',
        '.............y..',
      ]},
    },
    outfit: {
      varsity: { grid: [
        '..nnnnnnnnnnnnnnnn..',
        '.noooooooooooooooon.',
        'nowwoooooooooooowwon',
        'noooooonwnwnooooooon',
        'noooooonwwwnooooooon',
        'noooooonwnwnooooooon',
        'nowwoooooooooooowwon',
        '.nnnnnnnnnnnnnnnnnn.',
      ]},
      hoodie: { grid: [
        '..nnnnnnnnnnnnnnnn..',
        '.nbbbbbbbbbbbbbbbbn.',
        'nbbbbbbbwbbwbbbbbbbn',
        'nbbbbbbbwbbwbbbbbbbn',
        'nbbbbbnnnnnnnnbbbbbn',
        'nbbbbbnllllllnbbbbbn',
        'nbbbbbnnnnnnnnbbbbbn',
        '.nnnnnnnnnnnnnnnnnn.',
      ]},
      vest: { grid: [
        '..nnnnnnnnnnnnnnnn..',
        '.nttttttttttttttttn.',
        'nttnnnnttttttnnnnttn',
        'nttnGGnttttttnGGnttn',
        'nttnnnnttttttnnnnttn',
        'ntttttttyyyytttttttn',
        'nttttttttttttttttttn',
        '.nnnnnnnnnnnnnnnnnn.',
      ]},
      raincoat: { grid: [
        '..nnnnnnnnnnnnnnnn..',
        '.nyyyyyyyyyyyyyyyyn.',
        'nyyyyyyyynnyyyyyyyyn',
        'nyyddyyyynnyyyyddyyn',
        'nyyddyyyynnyyyyddyyn',
        'nyyyyyyyynnyyyyyyyyn',
        'nddddddddddddddddddn',
        '.nnnnnnnnnnnnnnnnnn.',
      ]},
      batik: { grid: [
        '..nnnnnnnnnnnnnnnn..',
        '.noyoyoyonnoyoyoyon.',
        'nyokyokyonnoykoykoyn',
        'noyoyoyoynnyoyoyoyon',
        'nkoykoyknwwnkyokyokn',
        'noyoyoyoynnyoyoyoyon',
        'nyokyokyonnoykoykoyn',
        '.nnnnnnnnnnnnnnnnnn.',
      ]},
      cape: { grid: [
        '..nnnnnnnnnnnnnnnn..',
        '.nvvvvvvyyyyvvvvvvn.',
        'nvvvvvvvyrryvvvvvvvn',
        'nvvvvvvvvyyvvvvvvvvn',
        'nvvvvvvvvvvvvvvvvvvn',
        'nvvvvvvvvvvvvvvvvvvn',
        'nyyyyyyyyyyyyyyyyyyn',
        '.nnnnnnnnnnnnnnnnnn.',
      ]},
    },
  };

  // ------------------------------------------------------------------
  // Backgrounds: small pixel scenes painted cell by cell (32 x 24)
  // ------------------------------------------------------------------
  const W = 32, H = 24;
  const hash = (x, y, s) => { let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) % 1000; };
  const inCircle = (x, y, cx, cy, r) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
  function scene(paint) {
    const g = [];
    for (let y = 0; y < H; y++) { let row = ''; for (let x = 0; x < W; x++) row += paint(x, y); g.push(row); }
    return g;
  }
  const BG = {
    'bg-campus': () => scene((x, y) => {
      if (inCircle(x, y, 26, 4, 2.2)) return 'y';
      if (y === 3 && x >= 5 && x <= 10 || y === 2 && x >= 6 && x <= 9 || y === 5 && x >= 15 && x <= 19 || y === 4 && x >= 16 && x <= 18) return 'w';
      if (y >= 9 && y <= 16 && x >= 2 && x <= 13) {               // campus building
        if (y === 9) return 'n';
        if ((x === 4 || x === 7 || x === 10) && y % 2 === 1 && y < 16) return 'l';
        return 'c';
      }
      if (y >= 12 && y <= 16 && (x === 22 || x === 23)) return 'k'; // tree trunk
      if (inCircle(x, y, 22.5, 10, 3.2)) return 'g';
      if (y >= 17) return (Math.floor(x / 4) % 2 ? 'G' : 'g');
      return y < 6 ? 'l' : 's';
    }),
    'bg-stars': () => scene((x, y) => {
      if (inCircle(x, y, 7, 5, 3) && !inCircle(x, y, 8.6, 4, 2.6)) return 'c';
      if (y >= 18 + Math.round(Math.sin(x / 4) * 2)) return 'm';
      const r = hash(x, y, 3);
      if (y < 17 && r < 22) return 'w';
      if (y < 17 && r < 30) return 'y';
      return y < 8 ? 'K' : 'n';
    }),
    'bg-lagoon': () => scene((x, y) => {
      if (y < 14 && inCircle(x, y, 16, 14, 5)) return 'y';
      if (x >= 25 && x <= 26 && y >= 7 && y <= 15) return 'm';        // palm trunk
      if (y >= 5 && y <= 8 && Math.abs(x - 25.5) <= 9 - y && Math.abs(x - 25.5) >= 1) return 'm';
      if (y >= 15) return (hash(x, y, 7) < 120 ? (Math.abs(x - 16) < 5 ? 'y' : 'w') : 'T');
      return y < 4 ? 'v' : y < 8 ? 'P' : y < 11 ? 'p' : 'o';
    }),
    'bg-market': () => scene((x, y) => {
      if (y === 3 + (x % 8 === 4 ? 1 : 0)) return x % 3 === 0 ? 'y' : x % 3 === 1 ? 'r' : 'o';
      if (y >= 11 && y <= 13 && (x % 11) !== 10) return (Math.floor(x / 2) % 2 ? 'r' : 'w'); // awnings
      if (y >= 14 && y <= 18 && (x % 11) !== 10) return y === 14 ? 'y' : 'k';             // stalls
      if (y >= 19) return 'm';
      return hash(x, y, 5) < 18 ? 'w' : 'K';
    }),
    'bg-passport': () => scene((x, y) => {
      const cx = (x % 10) - 4.5, cy = (y % 10) - 4.5;
      const ring = cx * cx + cy * cy;
      if (ring <= 9 && ring >= 5) return 'o';
      if (ring < 2) return 'O';
      return (x + y) % 6 < 3 ? 'y' : 'd';
    }),
  };
  const bgCache = {};
  const bgArt = id => (BG[id] ? (bgCache[id] = bgCache[id] || svg(BG[id](), 'px bg-px', true)) : '');

  // where accessories sit on each companion picture (percent of the image box)
  const PETS = {
    cat: { img: 'assets/companion/brown_cat.png', species: 'Cat',
      hat: { x: 65, bottom: 22, w: 42 }, glasses: { x: 72, y: 55, w: 40 }, outfit: { x: 11, y: 52, w: 41 } },
    dog: { img: 'assets/companion/white_dog.png', species: 'Dog',
      hat: { x: 65, bottom: 11, w: 40 }, glasses: { x: 70.5, y: 41, w: 34 }, outfit: { x: 20, y: 62, w: 40 } },
  };

  // equipped: { hat: 'beanie', glasses: null, outfit: 'hoodie', background: 'bg-stars' }
  // opts: { size: 'sm' | 'md' | 'lg', idle: true, bubble: 'text' }
  function pet(species, equipped, name, opts = {}) {
    const P = PETS[species] || PETS.cat;
    const e = equipped || {};
    let acc = '';
    if (e.outfit && ACC.outfit[e.outfit]) acc += `<div class="acc" style="left:${P.outfit.x}%;top:${P.outfit.y}%;width:${P.outfit.w}%">${svg(ACC.outfit[e.outfit].grid)}</div>`;
    if (e.glasses && ACC.glasses[e.glasses]) acc += `<div class="acc" style="left:${P.glasses.x}%;top:${P.glasses.y}%;width:${P.glasses.w}%;transform:translate(-50%,-50%)">${svg(ACC.glasses[e.glasses].grid)}</div>`;
    if (e.hat && ACC.hat[e.hat]) acc += `<div class="acc" style="left:${P.hat.x}%;bottom:${100 - P.hat.bottom}%;width:${P.hat.w}%;transform:translateX(-50%)">${svg(ACC.hat[e.hat].grid)}</div>`;
    const alt = `${name || 'Your companion'}, a pixel ${P.species.toLowerCase()}`;
    const body = `<div class="pet${opts.idle ? ' idle' : ''}"><img src="${P.img}" alt="${esc(alt)}">${acc}</div>`;
    const bg = e.background && BG[e.background] ? `<div class="pet-bg">${bgArt(e.background)}</div>` : '';
    return `<div class="pet-scene pet-${opts.size || 'md'}${bg ? ' has-bg' : ''}">${bg}${body}${opts.bubble ? `<div class="pet-bubble" aria-live="polite">${esc(opts.bubble)}</div>` : ''}</div>`;
  }
  // A small round face for avatars (friends, chat). Clipped to a circle by CSS.
  function face(species, equipped, label) {
    return `<span class="pet-face" role="img" aria-label="${esc(label || 'Companion')}">${pet(species, equipped, label, { size: 'face' })}</span>`;
  }
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  function itemArt(slot, id) {
    if (slot === 'background') return `<span class="bg-swatch">${bgArt(id)}</span>`;
    return ACC[slot] && ACC[slot][id] ? svg(ACC[slot][id].grid) : '';
  }

  // equipped item ids (array from the server) -> { slot: id }
  function slotsFrom(ids) {
    const out = {};
    (ids || []).forEach(id => {
      if (BG[id]) out.background = id;
      else for (const s of ['hat', 'glasses', 'outfit']) if (ACC[s][id]) out[s] = id;
    });
    return out;
  }

  // ------------------------------------------------------------------
  // Pixel icons from the prototype (coins, stamps)
  // ------------------------------------------------------------------
  const ICONS = {
    coin: [
      '..nnnn..',
      '.nyyyyn.',
      'nyywyydn',
      'nywyyydn',
      'nyyyyydn',
      'nyyyyydn',
      '.nddddn.',
      '..nnnn..',
    ],
    star: [
      '....n....',
      '...nyn...',
      'nnnnyynnn',
      'nyyyyyyyn',
      '.nyyyyyn.',
      '..nyyyn..',
      '.nyynyyn.',
      '.nnn.nnn.',
    ],
    starEmpty: [
      '....n....',
      '...nsn...',
      'nnnnssnnn',
      'nsssssssn',
      '.nsssssn.',
      '..nsssn..',
      '.nssnssn.',
      '.nnn.nnn.',
    ],
    starHalf: [
      '....n....',
      '...nyn...',
      'nnnnysnnn',
      'nyyyysssn',
      '.nyyyssn.',
      '..nyysn..',
      '.nyynssn.',
      '.nnn.nnn.',
    ],
    pin: [
      '..nnnn..',
      '.noooon.',
      'noowwoon',
      'noowwoon',
      '.noooon.',
      '..noon..',
      '...nn...',
      '........',
    ],
    house: [
      '...nn...',
      '..noon..',
      '.noooon.',
      'noooooon',
      '.nwwwwn.',
      '.nwnnwn.',
      '.nwnnwn.',
      '.nnnnnn.',
    ],
    paw: [
      '.nn...nn.',
      'nkkn.nkkn',
      '.nn.n.nn.',
      '...nkn...',
      '..nkkkn..',
      '.nkkkkkn.',
      '.nkkkkkn.',
      '..nnnnn..',
    ],
    wallet: [
      '..nnnnn..',
      '.nlllllnn',
      'nnnnnnnnn',
      'nbbbbbbbn',
      'nbbbbnnnn',
      'nbbbbnyyn',
      'nbbbbnnnn',
      'nbbbbbbbn',
      'nnnnnnnnn',
    ],
    search: [
      '.nnnn...',
      'nwwwwn..',
      'nwlwwn..',
      'nwwwwn..',
      '.nnnnn..',
      '....nnn.',
      '.....nnn',
      '......n.',
    ],
    bowl: [
      '...k.k...',
      '..k.k....',
      '...k.k...',
      'nnnnnnnnn',
      'nwwwwwwwn',
      '.nooooon.',
      '..nooon..',
      '...nnn...',
    ],
    cup: [
      '.l..l....',
      '..l..l...',
      'nnnnnnn..',
      'nwwwwwnnn',
      'nwkkwwn.n',
      'nwwwwwnnn',
      '.nwwwn...',
      '..nnn....',
    ],
    icecream: [
      '..nnnn..',
      '.nppppn.',
      '.npwppn.',
      'nnnnnnnn',
      '.nyyyyn.',
      '..nyyn..',
      '..nyyn..',
      '...nn...',
    ],
    game: [
      '.nnnnnnn.',
      'nvvvvvvvn',
      'nvwvvvyvn',
      'nwwwvyvyn',
      'nvwvvvyvn',
      'nvvnnnvvn',
      '.nn...nn.',
    ],
    ball: [
      '..nnnn..',
      '.nwwwwn.',
      'nwnwwnwn',
      'nwwnnwwn',
      'nwwnnwwn',
      'nwnwwnwn',
      '.nwwwwn.',
      '..nnnn..',
    ],
    moon: [
      '..nnnn..',
      '.nyyn...',
      'nyyn..y.',
      'nyyn....',
      'nyyn....',
      'nyyyn.nn',
      '.nyyyyn.',
      '..nnnn..',
    ],
    bag: [
      '...nnn...',
      '..n...n..',
      'nnnnnnnnn',
      'nyyyyyyyn',
      'nyyyyyyyn',
      'nyynnnyyn',
      'nyyyyyyyn',
      'nnnnnnnnn',
    ],
    cap: [
      '....n....',
      '..nnbnn..',
      'nnbbbbbnn',
      '..nnbnny.',
      '..nbbbn.y',
      '..nnnnn.y',
    ],
    bus: [
      '.nnnnnnn.',
      'nbbbbbbbn',
      'nswnswnsn',
      'nswnswnsn',
      'nbbbbbbbn',
      'nyybbbyyn',
      'nnnnnnnnn',
      '.nn...nn.',
    ],
    walk: [
      '...nn...',
      '...nn...',
      '..nnnn..',
      '.n.nn.n.',
      '...nn...',
      '..n..n..',
      '.n....n.',
      'n......n',
    ],
    heart: [
      '.nn.nn.',
      'nrrnrrn',
      'nrwrrrn',
      'nrrrrrn',
      '.nrrrn.',
      '..nrn..',
      '...n...',
    ],
    gift: [
      '.nn.nn.',
      'n.nnn.n',
      'nnnnnnn',
      'norrron',
      'nnnrnnn',
      'nooroon',
      'nooroon',
      'nnnnnnn',
    ],
    bolt: [
      '...nnn',
      '..nyyn',
      '.nyyn.',
      'nyyyyn',
      'nnyyn.',
      '.nyn..',
      '.nn...',
    ],
    plug: [
      '.n..n.',
      '.n..n.',
      'nnnnnn',
      'nlllln',
      'nlllln',
      '.nlln.',
      '..nn..',
      '..nn..',
    ],
    book: [
      'nnnnnnnn',
      'nbbbbbwn',
      'nbwwbbwn',
      'nbbbbbwn',
      'nbwwbbwn',
      'nbbbbbwn',
      'nnnnnnnn',
    ],
    flag: [
      'nnnnnn.',
      'nooooon',
      'nowoon.',
      'nooooon',
      'nnnnnn.',
      'n......',
      'n......',
      'n......',
    ],
    trophy: [
      'nnnnnnnn',
      'nyyyyyyn',
      'yynyyyny',
      '.nyyyyn.',
      '..nyyn..',
      '...nn...',
      '..nddn..',
      '.nnnnnn.',
    ],
    megaphone: [
      '......nn',
      '....nnon',
      'nnnnooon',
      'nwwooon.',
      'nnnnooon',
      '.n..nnon',
      '.n....nn',
    ],
  };
  const icon = (name, cls) => (ICONS[name] ? svg(ICONS[name], cls || 'px') : '');
  const STAMP_ICON = { Food: 'bowl', Cafe: 'cup', Dessert: 'icecream', Fun: 'game', Outdoors: 'ball', Shops: 'bag' };
  const STAMP_TINT = { Food: '#E5501A', Cafe: '#A16207', Dessert: '#DB2777', Fun: '#7C3AED', Outdoors: '#16A34A', Shops: '#2563EB' };
  function stamp(category, label, sub) {
    const tint = STAMP_TINT[category] || '#1E3A8A';
    return `<div class="pstamp" style="--tint:${tint}">
      <div class="pstamp-ring"><div class="pstamp-icon">${icon(STAMP_ICON[category] || 'flag')}</div></div>
      <strong>${esc(label)}</strong>${sub ? `<span>${esc(sub)}</span>` : ''}</div>`;
  }

  // What the companion says (tap it on the Companion page)
  const LINES = [
    "Let's find somewhere new today!",
    'Psst: check in at the counter to collect a stamp.',
    'Weekly quests reset on Monday. Have you finished yours?',
    "Hungry? Spin the wheel and I'll pick.",
    'Bring a friend: food tastes better together.',
    'Remember your umbrella. Sunway rain is no joke.',
    'Every new place on your Passport brings me closer to a crown…',
    'Drop a pin on the map for your favourite study spot.',
  ];

  window.X.pixel = { pet, face, itemArt, slotsFrom, PETS, ACC, BG, bgArt, icon, stamp, LINES, svg };
})();
