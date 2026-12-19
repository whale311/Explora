// Illustrative photos (Unsplash licence). They show the KIND of place, not the
// actual venue, and the site labels them "Illustrative photo".
// To use a real venue photo, add it to assets/photos and set `photo` in curation.js.
window.EXPLORA_PHOTOS = {
  dir: 'assets/photos/',
  // keyword rules, checked in order against name + cuisine (lower case)
  rules: [
    [/ramen|menya|izakaya|rakuzen|sukiya|daruma|dozo|kushiya|japanese|tai syou|shun\b|ki restaurant|nihonkai|papasan/, 'ramen'],
    [/sushi|wasabi/, 'sushi'],
    [/pizza|pizzeria|domino/, 'pizza'],
    [/burger|kgb|shake shack|crunchy/, 'burger'],
    [/chicken|kfc|texas|allace|richeese|bonchon|marrybrown|hot bird/, 'friedchicken'],
    [/korean|galbi|bbq|barbecue|yakiniku|bun sik|dodo|bang ga|jang sa|tamkoko|mo-ka-ta|hwa ga/, 'korean'],
    [/dim sum|cantonese|din tai|dumpling|canton|ting ho/, 'dimsum'],
    [/hotpot|steamboat|shabu|lok lok|haidilao|mala/, 'asian'],
    [/noodle|mee|pan mee|hokkien|beef bowl|kopitiam|white coffee|cha chaan|char chan/, 'noodles'],
    [/banana leaf|mamak|nasi kandar|curry|tandoori|indian|pakistani|india gate|jahangeer|aliff/, 'curry'],
    [/canai|roti/, 'roti'],
    [/nasi lemak|malaysian|kampung|selera|food court|medan|gerai|warung|ayam|indonesian|wartek|penang/, 'malay'],
    [/arab|shamiah|kebab|mexican|taco|tex-mex|chachi/, 'nightdining'],
    [/thai|seafood|chinese|asian|claypot|vegetarian|xin|restoran|restaurant/, 'rice'],
    [/western|italian|steak|pasta|bistro|fish_and_chips|fish & chips|chili|nando|brasserie|kitchen/, 'restaurant'],
    [/salad|poke|healthy|kubis/, 'salad'],
    [/sandwich|subway|bakery|bread|pastry|bake|pretzel|auntie anne|strudel|gokoku/, 'bread'],
    [/cake/, 'cake'],
    [/ice cream|ice_cream|yogurt|frozen|gelato|scoop|llao|baskin|froyo/, 'icecream'],
    [/dessert|kuih|tanghulu|bingsu|hanbing|cream factory|aboong/, 'parfait'],
    [/matcha|hojicha|green tea/, 'matcha'],
    [/bubble|tea|chagee|chatto|mixue|bingxue|gong cha|chatramue|sipzz|beutea|juice|smoothie|drinks/, 'bubbletea'],
    [/coffee|kopi|espresso|roaster|starbucks|zus|luckin|kenangan|coffee_shop|cafe|café/, 'latte'],
    [/cinema|gsc|tgv|screen/, 'cinema'],
    [/game|gamer|mezastar|panda|v ride/, 'arcade'],
    [/boulder|climb/, 'climbing'],
    [/badminton|racquet|sport/, 'badminton'],
    [/gym|fit|pilates|dance/, 'gym'],
    [/lagoon|paintball|park/, 'friends-outdoor'],
    [/library|book/, 'books'],
    [/pub|bar\b|beer|club|enclave|nelly|harry/, 'bar'],
  ],
  // fallback by category, and a second gallery photo per category
  byCategory: {
    Food: ['restaurant', 'asian'],
    Cafe: ['cafe', 'study'],
    Dessert: ['donuts', 'parfait'],
    Fun: ['friends', 'arcade'],
    Outdoors: ['friends-outdoor', 'badminton'],
    Shops: ['shop', 'books'],
  },
};
