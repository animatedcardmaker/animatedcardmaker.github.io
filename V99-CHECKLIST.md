# V99 checklist — 31/12/2026

Galti (Sandeep): design preview nahi ho raha tha cards me jab words likhega.
Maker preview sirf halka gradient + text tha, icon hamesha 💌 rehta tha,
pattern/headline/design naam dikhta hi nahi tha — download PNG wala asal
design preview me nazar nahi aata tha.

Fix:
- Preview ab download PNG (renderCard) jaisa asal card design hai:
  rich occasion gradient + pattern layer + floating decoration (har
  occasion/relation alag: New Year 🎆, Birthday 🎂🎈, Love 💌🌹,
  Thank You 💐, Wedding 💍, Good Morning ☕, Sorry 🕊️, Congrats 🏆)
  + cream panel + bada icon + occasion headline (Happy Birthday! aadi)
  + For naam + message + From + design naam.
- Words likhte hi (TO/FROM/MESSAGE input) preview text live badalta hai,
  design ke upar hi dikhta hai. Upar "● LIVE DESIGN PREVIEW" badge.
- Occasion badalne par pura design badalta hai — sirf naam nahi:
  gradient, pattern, decoration, icon, headline, accent rang sab.
- Design tile/Pin chune par usi design ka icon + naam preview me aata hai;
  dusre occasion par galat design nahi dikhta (occ guard, PNG me bhi).
- Pehle load par hi design paint hota hai (paintPreview init).
- Mobile: preview sticky + order pehle jaisa hi rakha, decoration
  pointer-events none, reduced-motion par animation band.

Proof:
- JS 2/2 node --check pass, JSON-LD 4/4 parse.
- DOM test: 8/8 occasion design (bg/icon/headline/pattern/deco 6/accent)
  + typed words (title/msg/from) live — ALL PASS.
- Design tile + mismatch guard test pass.
- Secret grep 0 (zip banate samay check).

Limit sachhi:
- Live deploy parent karega; asal phone visual deploy ke baad hi hoga.
- Backend/D1/secret wala hissa pehle jaisa hi hai, is fix me nahi badla.
