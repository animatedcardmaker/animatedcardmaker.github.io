# V98 checklist — 31/12/2026 (live deploy nahi, zip only)
Base: v97 live zip. Scrolling badhaya nahi; premium sideways rail se kam kiya.

## Skill ek-ek
1 ai-design: hero ek headline/ek CTA rakha, text-mask headline.
2 ui-ux-pro-max: 48px+ target purane, focus/aria purane, reduced-motion, mobile cursor/trail band.
3 vengeance: tilt, image-trail, micro-interaction.
4 21st.dev: marquee + sideways rail + sticky-stack pattern (copy nahi, CLI/MCP connect nahi).
5 Astryx: design tokens :root me (library install nahi, React site nahi hai).
6 unslop: overlay pointer-none, saaf spacing, AI-glow nahi.
7 hallmark: editorial headline, film-grain halka, colour-shift occasion par.
8 hairline: canvas single-line particle jod hero me.
9 website_live_qa: JS syntax + grep + zip test; asal phone/live check deploy ke baad.
10 GLM audit: v97 GLM redesign base; naye relation/32 change GLM quota se baki the, ye v98 unka local version hai.
11 design system: tokens, 8pt spacing note, type scale purani, 60-30-10 cream/ink/accent.
12 Three.js: CDN library nahi lagayi (CSP + weight); Three.js-pattern canvas particle/line lagaya — sachha farak.
13 ScrollTrigger: GSAP library nahi; ScrollTrigger-pattern IntersectionObserver reveal + rAF scroll-scrub progress.

## Effects 10/10
text mask, sideways scroll (premium rail), sticky stack (shop desktop), image trail (hero desktop), marquee (occasion, hover pause), scroll scrub (progress bar), tilt card (big/preview), film grain, colour shift (occasion click), cursor label (desktop).

## 32-point sachha status
Frontend ho gaya/tha: Debounce search 250ms, Lazy images, WebP premium, Pagination Load More, Skeleton premium, Optimistic cart, Layout shift aspect-ratio, Responsive, Empty search state, Transitions.
Edge/Cloudflare: Brotli edge, Horizontal scaling + Load balancer + Stateless Functions, Cache headers WebP immutable (Redis ki jagah edge cache; Redis laga nahi).
Backend code me hai (D1/secret set hone par live): Rate limiting, SQL injection prepared bind, API keys ADMIN/WEBHOOK token, Idempotency webhook replay, Logs email_log, Queue/cron reminders, N+1 batch query pattern.
Nahi hai / jhooth nahi: Password hashing (password hai hi nahi; unlock key plain DB me hai — hash baki), RBAC (sirf admin token, role nahi), Secure cookies (cookie use hi nahi), Circuit breaker, Backup auto, Tracing, API timeouts pakke, Integration tests live, Auto rollback, P95 naapa nahi.
