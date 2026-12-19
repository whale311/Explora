// Pixel-art icons and companion accessories, drawn from tiny character grids.
// Each grid row is a string; each character maps to a colour in PAL ('.' = empty).
(function () {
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
  };

  function svg(grid, cls = 'px') {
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
    return `<svg class="${cls}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${rects}</svg>`;
  }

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

  // Accessories: 16 cols for hats/glasses, 20 cols for outfits.
  const ACC = {
    hat: {
      gradcap: { name: 'Monash Grad Cap', price: 300, grid: [
        '.......nn.......',
        '.....nnmmnn.....',
        '...nnmmmmmmnn...',
        '.nnmmmmmmmmmmnn.',
        '...nnmmmmmmnny..',
        '....nmmmmmmn.y..',
        '....nmmmmmmn.yy.',
        '....nnnnnnnn....',
      ]},
      bucket: { name: 'Bucket Hat', price: 150, grid: [
        '....nnnnnnnn....',
        '...noooooooon...',
        '...nbbbbbbbbn...',
        '.nnoooooooooonn.',
        'noooooooooooooon',
        '.nnnnnnnnnnnnnn.',
      ]},
      beanie: { name: 'Beanie', price: 120, grid: [
        '.......yy.......',
        '......nyyn......',
        '....nnbbbbnn....',
        '...nbbbbbbbbn...',
        '..nbblbblbblbn..',
        '..nbbbbbbbbbbn..',
        '.nwwwwwwwwwwwwn.',
        '.nnnnnnnnnnnnnn.',
      ]},
    },
    glasses: {
      shades: { name: 'Pixel Shades', price: 140, grid: [
        'nnnnnnnnnnnnnnnn',
        '.nmmmmnnnnmmmmn.',
        '.nmwmmn..nmwmmn.',
        '..nmmn....nmmn..',
        '...nn......nn...',
      ]},
      specs: { name: 'Round Specs', price: 100, grid: [
        '..nnn......nnn..',
        '.nlwln....nlwln.',
        '.nllln.nn.nllln.',
        '..nnn......nnn..',
      ]},
      stars: { name: 'Star Glasses', price: 180, grid: [
        '...n........n...',
        '..nyn......nyn..',
        'nnyyynnnnnnyyynn',
        '.nyyyn....nyyyn.',
        '.nynyn....nynyn.',
        '.n...n....n...n.',
      ]},
    },
    outfit: {
      varsity: { name: 'Varsity Jacket', price: 220, grid: [
        '..nnnnnnnnnnnnnnnn..',
        '.noooooooooooooooon.',
        'nowwoooooooooooowwon',
        'noooooonwnwnooooooon',
        'noooooonwwwnooooooon',
        'noooooonwnwnooooooon',
        'nowwoooooooooooowwon',
        '.nnnnnnnnnnnnnnnnnn.',
      ]},
      hoodie: { name: 'Hoodie', price: 180, grid: [
        '..nnnnnnnnnnnnnnnn..',
        '.nbbbbbbbbbbbbbbbbn.',
        'nbbbbbbbwbbwbbbbbbbn',
        'nbbbbbbbwbbwbbbbbbbn',
        'nbbbbbnnnnnnnnbbbbbn',
        'nbbbbbnllllllnbbbbbn',
        'nbbbbbnnnnnnnnbbbbbn',
        '.nnnnnnnnnnnnnnnnnn.',
      ]},
      vest: { name: 'Explorer Vest', price: 260, grid: [
        '..nnnnnnnnnnnnnnnn..',
        '.nttttttttttttttttn.',
        'nttnnnnttttttnnnnttn',
        'nttnGGnttttttnGGnttn',
        'nttnnnnttttttnnnnttn',
        'ntttttttyyyytttttttn',
        'nttttttttttttttttttn',
        '.nnnnnnnnnnnnnnnnnn.',
      ]},
    },
  };

  function icon(name, cls) { return ICONS[name] ? svg(ICONS[name], cls) : ''; }

  // Fill every [data-icon] placeholder in a root element.
  function hydrate(root = document) {
    root.querySelectorAll('[data-icon]').forEach(el => {
      if (!el.dataset.filled) { el.innerHTML = icon(el.dataset.icon); el.dataset.filled = '1'; }
    });
  }

  // A deterministic fake QR code: finder squares + seeded noise. Placeholder only.
  function fakeQR(seedStr) {
    let h = 2166136261;
    for (const c of seedStr) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
    const rnd = () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 1000) / 1000; };
    const N = 25;
    let rects = '';
    const finder = (x, y) => {
      rects += `<rect x="${x}" y="${y}" width="7" height="7" fill="#1E3A8A"/><rect x="${x + 1}" y="${y + 1}" width="5" height="5" fill="#fff"/><rect x="${x + 2}" y="${y + 2}" width="3" height="3" fill="#1E3A8A"/>`;
    };
    const inFinder = (x, y) => (x < 8 && y < 8) || (x >= N - 8 && y < 8) || (x < 8 && y >= N - 8);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if (inFinder(x, y)) continue;
      if (x >= 10 && x <= 14 && y >= 10 && y <= 14) continue; // logo hole
      if (rnd() > 0.52) rects += `<rect x="${x}" y="${y}" width="1" height="1" fill="#1E3A8A"/>`;
    }
    finder(0, 0); finder(N - 7, 0); finder(0, N - 7);
    rects += `<rect x="10" y="10" width="5" height="5" fill="#FF6B2C"/><rect x="11" y="11" width="3" height="3" fill="#FACC15"/>`;
    return `<svg class="px" viewBox="0 0 ${N} ${N}" xmlns="http://www.w3.org/2000/svg" aria-label="Voucher QR code (placeholder)">${rects}</svg>`;
  }

  window.Pixel = { svg, icon, hydrate, fakeQR, ACC, ICONS };
})();
