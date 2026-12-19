// Curated layer on top of places.js (which is generated from the CSV).
// Edit this file to feature a place, add a description, price range, tags or
// a recommendation reason. Keys are the place `id` from the CSV.
//
// IMPORTANT: everything here is DEMO information written for the prototype.
// Prices, ratings and practical tags (halal, Wi-Fi, etc.) are NOT verified.
// Replace them with checked data before launch, and set `verified: true`
// on a place only once a teammate has confirmed it.
//
// Fields (all optional):
//   price:   [min, max] typical spend per person in RM
//   rating:  0–5 (demo)
//   tags:    any of halal, wifi, aircon, late, groups, power
//            ("late" is also added automatically from OSM opening hours)
//   desc:    one or two sentences
//   reasons: short student-friendly reasons shown on recommendation cards
//   photo:   key of an illustrative photo in assets/photos (see photos.js)
//   cat:     override the CSV category (Food, Cafe, Dessert, Fun, Outdoors, Shops)
//   featured: true to include in "Your recommendations"
window.EXPLORA_CURATION = {
  // ---------- Cafés ----------
  22:  { price: [12, 22], rating: 4.6, tags: ['wifi', 'aircon', 'power'], photo: 'latte', featured: true,
         desc: 'Specialty coffee roaster on the lower ground floor of Sunway Square Mall. Calm enough for a reading session between classes.',
         reasons: ['Study spot with power outlets'] },
  14:  { price: [10, 20], rating: 4.5, tags: ['wifi', 'aircon'], photo: 'cafe', featured: true,
         desc: 'Cosy café at Sunway Geo Avenue, one of the closest coffee stops to campus.',
         reasons: ['Close to campus'] },
  26:  { price: [15, 35], rating: 4.6, tags: ['groups', 'aircon'], photo: 'friends', featured: true,
         desc: 'Board-game café in SS15 with a big shelf of games. Pay for table time and snacks; good for a group night out.',
         reasons: ['Good for groups'] },
  33:  { price: [10, 20], rating: 4.4, tags: ['wifi', 'power'], photo: 'study', featured: true,
         desc: 'Neighbourhood café a few minutes on foot from the Monash campus.',
         reasons: ['Closest café to campus'] },
  32:  { price: [10, 18], rating: 4.5, tags: ['aircon'], photo: 'matcha',
         desc: 'Matcha-focused drinks and desserts in Sunway Square Mall.', reasons: ['Matcha fix'] },
  39:  { price: [12, 22], rating: 4.6, tags: ['aircon'], photo: 'matcha',
         desc: 'Hojicha and matcha drinks and soft serve in Sunway Square Mall.', reasons: ['Treat yourself'] },
  317: { price: [8, 14], rating: 4.2, tags: ['aircon'], photo: 'bubbletea',
         desc: 'Bubble-tea chain outlet in Sunway Square Mall.', reasons: ['Budget drinks'] },
  333: { price: [6, 12], rating: 4.0, tags: ['halal', 'aircon'], photo: 'bubbletea', featured: true,
         desc: 'Tea and coffee chain outlet a short walk from campus.', reasons: ['Drinks under RM12'] },
  343: { price: [7, 14], rating: 4.3, tags: ['halal', 'aircon', 'wifi'], photo: 'latte',
         desc: 'Coffee chain outlet on level 1 of Sunway Square Mall.', reasons: ['Budget coffee'] },
  4:   { price: [6, 14], rating: 4.1, tags: ['groups'], photo: 'noodles',
         desc: 'Kopitiam-style breakfast and lunch spot with local favourites.', reasons: ['Budget lunch'] },

  // ---------- Desserts ----------
  65:  { price: [8, 16], rating: 4.3, tags: ['aircon'], photo: 'icecream',
         desc: 'Frozen yogurt with toppings in Sunway Square Mall.', reasons: ['Sweet study break'] },
  347: { price: [10, 18], rating: 4.4, tags: ['aircon'], photo: 'icecream', featured: true,
         desc: 'Frozen yogurt chain on level 1 of Sunway Square Mall.', reasons: ['Sweet study break'] },
  44:  { price: [5, 12], rating: 4.3, tags: ['aircon'], photo: 'bread',
         desc: 'Bakery counter in Sunway Square Mall for grab-and-go breakfast.', reasons: ['Breakfast under RM12'] },
  49:  { price: [6, 15], rating: 4.5, tags: ['aircon'], photo: 'bread',
         desc: 'Japanese-style bakery with soft breads and pastries.', reasons: ['Grab-and-go breakfast'] },
  25:  { price: [6, 12], rating: 4.2, tags: ['groups'], photo: 'parfait',
         desc: 'Dessert shop in SS15 for an after-dinner sweet.', reasons: ['Dessert under RM12'] },
  58:  { price: [8, 15], rating: 4.4, tags: [], photo: 'cake',
         desc: 'Cake shop in SS15. Handy for birthday slices.', reasons: ['Birthday cake run'] },

  // ---------- Food ----------
  183: { price: [18, 32], rating: 4.5, tags: ['groups', 'aircon'], photo: 'burger', featured: true,
         desc: 'Local burger joint about a 7-minute walk from campus.', reasons: ['Treat-yourself burger'] },
  188: { price: [8, 15], rating: 4.1, tags: ['halal', 'groups'], photo: 'curry', featured: true,
         desc: 'Nasi kandar restaurant in SS15. OpenStreetMap lists it as open 24/7.', reasons: ['Late-night supper'] },
  190: { price: [7, 14], rating: 4.3, tags: ['halal'], photo: 'malay',
         desc: 'Nasi lemak spot in SS15 that runs late into the night.', reasons: ['Late-night supper'] },
  176: { price: [8, 15], rating: 4.4, tags: [], photo: 'burger',
         desc: 'Night-time burger stall near campus (PJS 11/7).', reasons: ['Late-night supper'] },
  160: { price: [15, 25], rating: 4.4, tags: ['aircon', 'wifi'], photo: 'salad', featured: true,
         desc: 'Poke and salad bowls a few minutes from campus.', reasons: ['Healthy lunch near campus'] },
  117: { price: [8, 18], rating: 4.0, tags: ['groups'], photo: 'asian',
         desc: 'Lok lok (skewers) spot right by campus. Pick, dip, share.', reasons: ['Good for groups'] },
  129: { price: [7, 14], rating: 4.0, tags: ['groups'], photo: 'rice', featured: true,
         desc: 'Food court next to campus with lots of stalls to choose from.', reasons: ['Budget lunch'] },
  170: { price: [6, 13], rating: 3.9, tags: ['halal', 'groups'], photo: 'rice',
         desc: 'Open-air food court about a 6-minute walk from campus.', reasons: ['Budget lunch'] },
  215: { price: [20, 32], rating: 4.5, tags: ['aircon'], photo: 'ramen', featured: true,
         desc: 'Ramen bar on level 1 of Sunway Square Mall.', reasons: ['Rainy-day ramen'] },
  174: { price: [22, 35], rating: 4.6, tags: ['aircon'], photo: 'ramen',
         desc: 'Japanese ramen shop in SS15.', reasons: ['Rainy-day ramen'] },
  197: { price: [15, 35], rating: 4.2, tags: ['aircon', 'groups'], photo: 'sushi',
         desc: 'Conveyor-style sushi in Sunway Square Mall.', reasons: ['Good for groups'] },
  123: { price: [12, 30], rating: 4.1, tags: ['aircon'], photo: 'sushi',
         desc: 'Sushi chain outlet in Sunway Square Mall.', reasons: ['Quick sushi lunch'] },
  364: { price: [50, 90], rating: 4.6, tags: ['aircon', 'groups'], photo: 'asian',
         desc: 'Hot-pot restaurant at Sunway Pyramid. Best split between friends.', reasons: ['Celebration dinner'] },
  358: { price: [30, 60], rating: 4.5, tags: ['aircon', 'groups'], photo: 'dimsum',
         desc: 'Taiwanese dumpling restaurant at Sunway Pyramid.', reasons: ['Parents-in-town dinner'] },
  104: { price: [12, 25], rating: 4.3, tags: ['groups'], photo: 'dimsum',
         desc: 'Cantonese dim sum at the SS15 Courtyard.', reasons: ['Weekend dim sum'] },
  269: { price: [20, 35], rating: 4.3, tags: ['groups', 'aircon'], photo: 'korean',
         desc: 'Korean dak galbi (stir-fried chicken) in SS15, cooked at the table.', reasons: ['Good for groups'] },
  136: { price: [12, 22], rating: 4.2, tags: ['aircon'], photo: 'korean',
         desc: 'Korean street-food style meals in Sunway Square Mall.', reasons: ['Budget Korean'] },
  115: { price: [7, 14], rating: 4.0, tags: ['halal', 'groups'], photo: 'roti',
         desc: 'Banana-leaf mamak in SS15. OpenStreetMap lists it as open 24/7.', reasons: ['Late-night supper'] },
  271: { price: [10, 18], rating: 4.2, tags: ['groups'], photo: 'curry',
         desc: 'Banana-leaf rice at Sunway Geo Avenue, close to campus.', reasons: ['Big portions'] },
  287: { price: [12, 22], rating: 4.3, tags: ['groups'], photo: 'noodles',
         desc: 'Noodle house in SS15 popular with international students.', reasons: ['Taste of home'] },
  198: { price: [12, 20], rating: 4.4, tags: [], photo: 'noodles',
         desc: 'Noodle shop in SS15.', reasons: ['Budget lunch'] },
  98:  { price: [20, 40], rating: 4.3, tags: ['groups'], photo: 'pizza',
         desc: 'New York-style pizza in SS15, sold by the slice or whole pie.', reasons: ['Pizza night'] },
  184: { price: [20, 40], rating: 4.4, tags: ['groups', 'aircon'], photo: 'pizza',
         desc: 'Pizza place in SS15 with whole pies to share.', reasons: ['Pizza night'] },
  162: { price: [8, 16], rating: 4.2, tags: [], photo: 'friedchicken',
         desc: 'Fried chicken shop in SS15. OpenStreetMap lists 10:00–21:00 daily.', reasons: ['Budget lunch'] },
  235: { price: [15, 25], rating: 4.3, tags: ['aircon'], photo: 'salad',
         desc: 'Build-your-own salad bowls on level 1 of Sunway Square Mall.', reasons: ['Healthy lunch'] },
  191: { price: [10, 18], rating: 4.3, tags: ['halal', 'aircon'], photo: 'malay',
         desc: 'Nasi lemak in Sunway Square Mall.', reasons: ['Local favourite'] },
  154: { price: [8, 16], rating: 4.2, tags: ['aircon', 'wifi'], photo: 'noodles',
         desc: 'Malaysian kopitiam classics in Sunway Square Mall.', reasons: ['Budget lunch'] },
  375: { price: [8, 18], rating: 3.9, tags: ['halal', 'aircon', 'wifi', 'power'], photo: 'burger',
         desc: 'Fast-food outlet in PJS 8.', reasons: ['Quick bite'] },
  376: { price: [8, 18], rating: 3.9, tags: ['halal', 'aircon', 'wifi'], photo: 'burger',
         desc: 'Fast-food outlet near SS15. OpenStreetMap lists it as open 24/7.', reasons: ['Late-night supper'] },

  // ---------- Fun ----------
  349: { price: [15, 25], rating: 4.4, tags: ['aircon', 'groups'], photo: 'cinema', featured: true, cat: 'Fun',
         desc: 'Cinema on level 2 of Sunway Square Mall.', reasons: ['Movie night'] },
  350: { price: [15, 25], rating: 4.3, tags: ['aircon', 'groups'], photo: 'cinema', cat: 'Fun',
         desc: 'Cinema at Sunway Pyramid.', reasons: ['Movie night'] },
  75:  { price: [25, 45], rating: 4.2, tags: ['aircon', 'groups'], photo: 'friends', cat: 'Fun',
         desc: 'Ice-skating rink inside Sunway Pyramid.', reasons: ['Something different'] },
  67:  { price: [10, 30], rating: 4.3, tags: ['aircon', 'groups'], photo: 'arcade', featured: true, cat: 'Fun',
         desc: 'Gaming lounge on level 2 of Sunway Square Mall.', reasons: ['Good for groups'] },
  70:  { price: [15, 30], rating: 4.2, tags: ['aircon', 'groups'], photo: 'friends', cat: 'Fun',
         desc: 'Self-photo studio in Sunway Square Mall. Bring friends and props.', reasons: ['Memories with friends'] },
  69:  { price: [30, 60], rating: 4.5, tags: ['groups', 'aircon'], photo: 'nightdining', cat: 'Fun',
         desc: 'Stand-up comedy venue in PJU 9. Check their listings for show nights.', reasons: ['Night out'] },
  296: { price: [30, 60], rating: 4.2, tags: ['groups', 'aircon'], photo: 'bar', cat: 'Fun',
         desc: 'Pub on level 1 of Sunway Square Mall.', reasons: ['Night out'] },

  // ---------- Shops ----------
  76:  { price: [10, 60], rating: 4.7, tags: ['aircon', 'wifi', 'power'], photo: 'books', featured: true, cat: 'Shops',
         desc: 'Large bookshop with reading space on level 2 of Sunway Square Mall.', reasons: ['Study spot with power outlets'] },

  // ---------- Outdoors & active ----------
  74:  { price: [90, 200], rating: 4.5, tags: ['groups'], photo: 'friends-outdoor', featured: true, cat: 'Outdoors',
         desc: 'Theme park with water park, wildlife park and extreme rides, next to Sunway Pyramid. Look out for student or weekday pricing on the official site.',
         reasons: ['End-of-semester day out'] },
  73:  { price: [40, 80], rating: 4.2, tags: ['groups'], photo: 'friends-outdoor', cat: 'Outdoors',
         desc: 'Paintball at Sunway Extreme Park, south of campus.', reasons: ['Good for groups'] },
  298: { price: [30, 50], rating: 4.6, tags: ['aircon', 'groups'], photo: 'climbing', featured: true, cat: 'Outdoors',
         desc: 'Bouldering gym across two floors of Sunway Square Mall. Beginners welcome.', reasons: ['Try something new'] },
  299: { price: [20, 40], rating: 4.1, tags: ['groups'], photo: 'badminton', cat: 'Outdoors',
         desc: 'Badminton courts for hire in Subang. Split the court fee with friends.', reasons: ['Good for groups'] },
  304: { price: [15, 30], rating: 4.0, tags: ['groups'], photo: 'badminton', cat: 'Outdoors',
         desc: 'Badminton courts at Sunway Extreme Park.', reasons: ['Cheap exercise'] },
};
