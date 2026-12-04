# Banana: product vision

> **The money friend Gen Z India can call.** Banana knows your actual money, remembers you, speaks your language
> (Hindi, English, Hinglish), talks first when something matters, and never sells you anything.

This is the product vision. The evidence behind it (market, competitors, regulation, complaints) is in
[THESIS.md](THESIS.md), with numbered sources. Below, `[n]` points to a source there, and **[inferred]** marks a
judgement of ours that no source states.

---

## 1. Who it's for

**Gen Z India (18–29), and first-time investors in particular.**

- They are the market now. People under 30 make up 59% of new NSE investor registrations this financial year, and the
  median new investor is about 27 [1]. Under-30s were 23.5% of NSE's investors in March 2020 and are 37.9% today [1].
- They start small. The ₹250 "Chhoti SIP" exists for them [6], and the average SIP is about ₹3,200 a month [4].
- They are UPI natives: 66% of 18–25-year-olds prefer UPI [10]. SIPs on UPI AutoPay are exempt from the new UPI
  charges [11].
- They learn money from feeds. 56% of investors take information from finfluencers [12]. Among Gen Z, YouTube drives
  91% of product discovery and 93% find finfluencers credible [13].
- They get hurt. Under-30s are 43% of F&O traders, and 88.55% of them lost money in FY26 [8]. In 2025 Indians lost
  ₹22,495 crore to cyber fraud, about three-quarters of it to investment scams [16].

**Primary persona, Riya, 23, Lucknow [inferred].** Riya is in her first job and earns ₹35k a month. She has a Groww
account with three SIPs her cousin suggested, and two small-cap funds she bought after an Instagram reel. She also
holds one stock from a Telegram tip, which is down 30%. She thinks about trying options because "everyone made money
in October". She'd never pay an adviser and wouldn't know where to find one: India has about 1,071 SEBI-registered
advisers for 13.8 crore investors, roughly 1.28 lakh investors each [21]. When the market falls, she wants to ask
someone whether this is normal, in Hinglish, at 11 pm.

## 2. The problem

Gen Z India has more access to markets than any generation before it, and less help with them.

1. **No one to ask.** Advice is regulated, scarce and priced for the affluent. What fills the gap is finfluencers,
   friends and Telegram groups [12][13].
2. **The incentives point the wrong way.** Brokers earn when you trade: F&O, margin funding, regular-plan
   commissions [18][29][30]. Nobody in the chain earns from keeping a nervous first-timer calm and invested [inferred].
3. **The tools assume you already know.** Many funds overlapping, direct vs regular, LTCG at 12.5% over ₹1.25 lakh,
   CAS statements, nominee rules: the confusion is constant [75][76][77].
4. **Emotion, not information, drives the big mistakes.** People panic-sell in a fall [20][74] and stop SIPs; the SIP
   stoppage ratio was 116.7% in October 2026 [5]. FOMO drives them into small caps and options [8][72].
5. **English-first, text-first.** In SEBI's investor survey, 47% want financial education in Hindi, 47% in a regional
   language, and 5% in English [12].

## 3. What Banana is

**A companion, not a broker and not an adviser.** Banana is education-first by law and by design: no tips, no
targets, no guarantees. It makes the user's own money understandable, remembers them, and turns up at the right
moment.

| Pillar | What it means | Live today |
|---|---|---|
| **Knows your money** | Holdings, P&L, goals and tax, from a CAS import or what you tell it; not generic answers | ✅ CAS import, portfolio, X-ray, tax view, goals |
| **Live Indian data** | NSE/BSE prices, every mutual fund NAV, IPOs; every number checked against a tool before you hear it | ✅ mfapi.in, quotes, policy review |
| **Remembers you** | Goals, worries, what you decided last time, across chat, calls and WhatsApp | ✅ memory facts with consent |
| **Talks first** | "Your SIP is due", "your fund fell 4% today, here's why that's normal", "this stock is on the ASM list" | ✅ alerts engine, daily briefing |
| **Where you are** | A phone-style voice call in Hindi or Hinglish, WhatsApp, the app | ✅ voice (Ultravox), chat; WhatsApp waitlist |
| **Safe by design** | Never stores PAN, Aadhaar or credentials; encrypted Vault; consent ledger; audit; output review | ✅ guard, Vault, policy, evals |
| **Honest** | Says what it can't do yet | ✅ in the prompt |

### The moments Banana owns [inferred, from the complaint research in THESIS §6]

1. **"My portfolio is red. Is this normal?"** A calm, numbers-first answer from your own data and history, in your
   language. This is the "this is normal, hold" moment the Orange founder says nobody gave him [20].
2. **"Someone on Telegram says buy X."** A legitimacy check: ASM/GSM lists, look-alike tickers, pump-and-dump
   patterns, SEBI enforcement history. Zerodha's own CEO tells users to run tips past an AI [19].
3. **"Should I try F&O?"** The SEBI numbers, your own portfolio size next to the average loss, and what options
   actually are. Education, not a lecture.
4. **"I have ₹2,000 a month. What now?"** A goal, the SIP it needs with step-ups, and what an index fund is.
   Banana doesn't name a fund to buy.
5. **"I'm about to sell. What's the tax?"** LTCG/STCG, the ₹1.25 lakh exemption left, and harvesting room, before
   you hit sell.
6. **"Am I doing this right?"** A monthly check-in that reviews overlap, direct vs regular costs and goal drift.

## 4. Principles

1. **Your money, not money in general.** Every answer uses the user's own numbers or says it doesn't have them.
2. **Calm over clicks.** We measure months invested and panic avoided, not trades placed [inferred].
3. **Never sell.** No commissions on what we explain, and no product placement in answers. If we ever earn from a
   product, the user sees it first.
4. **Explain, don't instruct.** Trade-offs and numbers, never "buy X". This is SEBI's line and also our brand.
5. **Voice-first, vernacular-first.** Hinglish is a first-class language, not a translation.
6. **Collect the least.** No PAN, Aadhaar, bank or demat credentials, ever. CAS PDFs are parsed in the browser.
7. **Every number is checked.** The model narrates; tools compute; a policy pass blocks any figure no tool returned.

## 5. Roadmap

| Horizon | Theme | What ships |
|---|---|---|
| **Now (Dec 2026 – Mar 2027)** | *Know my money* | CAS import ✅, X-ray ✅, tax view ✅, goals ✅, voice + chat ✅. Next: WhatsApp out of waitlist; a "Calm mode" market-fall check-in; a tip and app legitimacy checker (ASM/GSM, look-alikes, SEBI orders, fake-app lists); stock/fund thesis cards with 30-day-lagged data (thesis engine). |
| **Next (Q2–Q3 2027)** | *Talk first, everywhere* | Proactive WhatsApp nudges (SIP due, goal drift, fall context); Hindi and Hinglish voice quality; 2–3 more Indian languages (Tamil, Telugu, Marathi); monthly "money check-in" call; family mode (explain it to my parents); first paid tier. |
| **Later (Q4 2027+)** | *Act, safely* | Read-only account data via a regulated Account Aggregator partner (FIU via a regulated entity); execution-only MF orders and broker-placed orders the user approves, through a registered partner (EOP/broker); referral to fee-only SEBI RIAs for personal advice, with Banana preparing the brief. |

What we will not build: F&O trading, tips or "calls", copy-trading, leaderboards, or any streak that rewards trading
activity.

## 6. Business model (proposed) [inferred]

- **Free:** chat, voice minutes up to a cap, portfolio X-ray, alerts. This is the habit loop.
- **Banana Plus (₹99–149 a month, or about ₹999 a year):** unlimited voice, the monthly check-in call, tax-harvesting
  views, family mode, and deeper thesis cards. Priced around a streaming subscription for a first-jobber, and paid
  over UPI AutoPay.
- **Later, partner revenue the user sees:** a fixed referral fee from fee-only RIAs (never commission on products),
  and execution through a broker partner with a flat, disclosed fee per order. No F&O, MTF or regular-plan
  commission, ever.
- Why subscription: every Indian AI assistant so far is a feature inside a broker that earns from activity (GR-1,
  Ask Angel, mIND) [17][26][27]. A subscription is the only model whose revenue grows when the user stays calm.
  Cleo shows Gen Z will pay a subscription for a money companion with a personality (THESIS §5) [42][43].

## 7. What success looks like [inferred]

- **North star:** monthly active users who had a "money moment" (a check-in, an alert they acted on, or a question
  answered from their own data).
- **Health:** the user's SIP continuation rate against the industry stoppage ratio [5]; share of users with zero
  F&O exposure added after joining; tips checked; NPS among first-time investors.
- **Year 1:** 1 lakh registered, 25k monthly active, 5% paying. That's about 0.2% of the roughly 5.2 crore under-30 investors, so
  distribution, not market size, is the constraint.
