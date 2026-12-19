/* Pixel-art companion accessories, drawn from tiny character grids.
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

  // where accessories sit on each companion picture (percent of the image box)
  const PETS = {
    cat: { img: 'assets/companion/brown_cat.png', species: 'Cat',
      hat: { x: 65, bottom: 22, w: 42 }, glasses: { x: 72, y: 55, w: 40 }, outfit: { x: 11, y: 52, w: 41 } },
    dog: { img: 'assets/companion/white_dog.png', species: 'Dog',
      hat: { x: 65, bottom: 11, w: 40 }, glasses: { x: 70.5, y: 41, w: 34 }, outfit: { x: 20, y: 62, w: 40 } },
  };

  // equipped: { hat: 'beanie', glasses: null, outfit: 'hoodie' }
  function pet(species, equipped, name) {
    const P = PETS[species] || PETS.cat;
    const e = equipped || {};
    let acc = '';
    if (e.outfit && ACC.outfit[e.outfit]) acc += `<div class="acc" style="left:${P.outfit.x}%;top:${P.outfit.y}%;width:${P.outfit.w}%">${svg(ACC.outfit[e.outfit].grid)}</div>`;
    if (e.glasses && ACC.glasses[e.glasses]) acc += `<div class="acc" style="left:${P.glasses.x}%;top:${P.glasses.y}%;width:${P.glasses.w}%;transform:translate(-50%,-50%)">${svg(ACC.glasses[e.glasses].grid)}</div>`;
    if (e.hat && ACC.hat[e.hat]) acc += `<div class="acc" style="left:${P.hat.x}%;bottom:${100 - P.hat.bottom}%;width:${P.hat.w}%;transform:translateX(-50%)">${svg(ACC.hat[e.hat].grid)}</div>`;
    const alt = `${name || 'Your companion'}, a pixel ${P.species.toLowerCase()}`;
    return `<div class="pet"><img src="${P.img}" alt="${alt.replace(/"/g, '&quot;')}">${acc}</div>`;
  }
  const itemArt = (slot, id) => (ACC[slot] && ACC[slot][id] ? svg(ACC[slot][id].grid) : '');

  window.X.pixel = { pet, itemArt, PETS };
})();
