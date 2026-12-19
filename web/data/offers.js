// Student offers. ALL OFFERS HERE ARE DEMO OFFERS for the prototype:
// none of these merchants has agreed to them. Keep `demo: true` until a
// merchant confirms an offer in writing.
//
// type:
//   'percent'  – show student ID + this screen at the counter
//   'code'     – reusable promo code shown on the voucher
//   'cashback' – simulated cashback recorded once on redemption (demo only)
// expiry: 'YYYY-MM-DD' or null when the offer has no end date.
window.EXPLORA_OFFERS = [
  { id: 'kha-10', placeId: 22, type: 'percent', badge: '10% off',
    title: '10% off all drinks', eligibility: 'Monash University Malaysia students with a valid student ID.',
    expiry: '2027-03-31', terms: 'Dine-in or takeaway. One drink per visit. Not valid with other promotions.', demo: true },
  { id: 'fgc-rm2', placeId: 14, type: 'code', badge: 'RM2 off', code: 'EXPLORA-FG2',
    title: 'RM2 off any handcrafted drink', eligibility: 'Any student with an Explora account.',
    expiry: '2027-02-28', terms: 'Reusable: one use per visit. Minimum spend RM10.', demo: true },
  { id: 'mbl-cb8', placeId: 183, type: 'cashback', badge: '8% cashback', cashbackRate: 0.08, sampleSpend: 30,
    title: '8% demo cashback on burgers', eligibility: 'Signed-in Explora users.',
    expiry: null, terms: 'Demo only: no real money is paid. Cashback is calculated on a sample RM30 bill.', demo: true },
  { id: 'pelita-late', placeId: 188, type: 'percent', badge: '10% off',
    title: '10% off after 10pm', eligibility: 'Monash students with a valid student ID.',
    expiry: '2027-01-31', terms: 'Valid 10pm–6am. Maximum discount RM5 per bill.', demo: true },
  { id: 'ramenmob-15', placeId: 215, type: 'code', badge: '15% off', code: 'RAMENMOB15',
    title: '15% off ramen sets, Mon–Thu', eligibility: 'Any student with an Explora account.',
    expiry: '2027-04-30', terms: 'Reusable. Monday to Thursday only. Dine-in only.', demo: true },
  { id: 'kubis-cb10', placeId: 160, type: 'cashback', badge: '10% cashback', cashbackRate: 0.10, sampleSpend: 20,
    title: '10% demo cashback on bowls', eligibility: 'Signed-in Explora users.',
    expiry: '2027-03-15', terms: 'Demo only: no real money is paid. Cashback is calculated on a sample RM20 bill.', demo: true },
  { id: 'tgv-rm3', placeId: 349, type: 'code', badge: 'RM3 off', code: 'EXPSTUDENT',
    title: 'RM3 off weekday movie tickets', eligibility: 'Students aged 18+ with a valid student ID.',
    expiry: '2027-06-30', terms: 'Reusable. Monday to Thursday screenings only. Excludes premium halls.', demo: true },
  { id: 'gamers-20', placeId: 67, type: 'percent', badge: '20% off',
    title: '20% off your first hour', eligibility: 'Monash students with a valid student ID.',
    expiry: null, terms: 'First hour of play only. One per student per day.', demo: true },
  { id: 'bump-15', placeId: 298, type: 'percent', badge: '15% off',
    title: '15% off a student day pass', eligibility: 'Full-time students with a valid student ID.',
    expiry: '2027-05-31', terms: 'Weekdays before 5pm. Shoe rental not included.', demo: true },
  { id: 'bookx-cb5', placeId: 76, type: 'cashback', badge: '5% cashback', cashbackRate: 0.05, sampleSpend: 50,
    title: '5% demo cashback on books', eligibility: 'Signed-in Explora users.',
    expiry: null, terms: 'Demo only: no real money is paid. Cashback is calculated on a sample RM50 bill.', demo: true },
  { id: 'yogurt-top', placeId: 65, type: 'code', badge: 'Free topping', code: 'FROYOTOP',
    title: 'Free extra topping', eligibility: 'Any student with an Explora account.',
    expiry: '2027-01-31', terms: 'Reusable. One free topping per cup.', demo: true },
  { id: 'foodcity-cb', placeId: 129, type: 'cashback', badge: 'RM1 cashback', cashbackFlat: 1, sampleSpend: 10,
    title: 'RM1 demo cashback on lunch', eligibility: 'Signed-in Explora users.',
    expiry: null, terms: 'Demo only: no real money is paid. Minimum sample spend RM10.', demo: true },
  { id: 'meeples-10', placeId: 26, type: 'percent', badge: '10% off',
    title: '10% off table time on weekdays', eligibility: 'Monash students with a valid student ID.',
    expiry: '2027-03-31', terms: 'Monday to Friday. Whole group must show student IDs.', demo: true },
  { id: 'tealive-rm1', placeId: 333, type: 'code', badge: 'RM1 off', code: 'EXPLORA1',
    title: 'RM1 off any regular drink', eligibility: 'Any student with an Explora account.',
    expiry: '2027-02-28', terms: 'Reusable. One drink per transaction.', demo: true },
  { id: 'lagoon-weekday', placeId: 74, type: 'percent', badge: 'Student rate',
    title: 'Student weekday entry rate', eligibility: 'Full-time students with a valid student ID.',
    expiry: null, terms: 'Weekdays only, excluding public and school holidays. Check the official site for current prices.', demo: true },
];
