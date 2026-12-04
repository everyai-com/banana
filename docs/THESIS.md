# Banana: market research and investment thesis

*Research cut-off: 4 December 2026. Prepared for EveryAI. Companion to [VISION.md](VISION.md).*

**How to read this.** Every fact carries a numbered source `[n]` from §12. **[inferred]** marks our own judgement,
estimate or arithmetic, which no source states. **[unverified]** marks a claim we found only in one weak source.
Money is in ₹ with Indian grouping (1 lakh = 100,000; 1 crore = 10 million).

---

## 1. The thesis in one paragraph

India's new investors are overwhelmingly young. People under 30 make up 59% of new NSE registrations [1]. They arrive
with UPI, small SIPs and a phone full of finfluencers, and they are losing money in F&O and to investment scams at
record scale [8][9][16]. India has about 1,000 SEBI-registered investment advisers for nearly 14 crore investors
[2][21], and every large platform earns more when users trade more [18][29][30]. **Banana is the money friend Gen Z
can call:** a voice-first, Hinglish-native, education-only AI companion that knows the user's actual portfolio,
remembers them, and speaks up first when something matters. It earns from the user's subscription, never from their
trades. That is the one business model that gets paid for keeping a first-time investor calm, invested and away from
the traps **[inferred]**.

## 2. Problem

| | Evidence |
|---|---|
| **Gen Z is the market** | Under-30s: 59% of FY27-to-date new NSE investors; median new investor about 27; 37.9% of all investors, up from 23.5% in March 2020 [1]. 13.81 crore unique NSE investors (October 2026) [3]. |
| **…and gets hurt** | F&O, FY26: 87.7% of individual traders lost money, ₹91,685 crore in net losses [8]. Under-30s are 43% of traders (32.8 lakh), and 88.55% of them lost [8]. 35% of F&O traders hold no equity at all [8]. FY22–24: 93% lost, more than ₹1.8 lakh crore [9]. |
| **Scams** | ₹22,495 crore lost to cyber fraud in 2025, about 76% of it to investment fraud [16]. SEBI ordered Avadhut Sathe's academy to refund ₹546 crore [63] and began prosecuting him on 4 December 2026 [64]. |
| **Learning from feeds** | 59% of investors get information from friends and family and 56% from finfluencers. Only 36% have moderate or high knowledge, and under 1% have attended investor education [12]. Gen Z: YouTube drives 91% of discovery, and 93% find finfluencers credible [13]. Only 2% of finfluencers are SEBI-registered, yet 33% give stock tips [70]. |
| **No one to ask** | About 1,000 RIAs (SEBI chair, March 2026), down from more than 1,500 in 2020 [21][78]. That is about 1.3 lakh NSE investors per adviser **[inferred: 13.81 crore ÷ about 1,071]**. |
| **Small tickets, fragile habits** | Average SIP about ₹3,200 a month **[inferred: ₹32,160 crore ÷ 10 crore accounts]** [4]. ₹250 Chhoti SIPs: 3.22 lakh accounts, and many first-timers drop out early [7]. Small-ticket SIP folios fell by 1.4 million in FY26 [23]. The SIP stoppage ratio was 116.7% in October 2026 [5]. |
| **Language** | 47% want financial education in Hindi, 47% in a regional language, 5% in English [12]. |
| **UPI natives** | 66% of 18–25-year-olds prefer UPI [10]. 24.7 billion UPI transactions in November 2026 [22]. SIPs on UPI AutoPay are exempt from the merchant fee introduced on 15 October 2026 [11]. |

## 3. Market size

| Layer | Size | Basis |
|---|---|---|
| Unique NSE investors | 13.81 crore | [3] |
| **Under-30 investors (TAM, users)** | **about 5.2 crore** | 37.9% × 13.81 crore **[inferred]** [1][3] |
| New under-30 investors a year | about 90 lakh | 90.3 lakh registrations in 7 months of FY27 [3], annualised to about 1.5 crore, × 59% under 30 [1] **[inferred]** |
| Under-30 F&O traders (highest-harm segment) | 32.8 lakh | [8] |
| Unique mutual fund investors | about 6.5 crore | [25] |
| Demat accounts | about 24.4 crore | [14] |
| **SAM: under-30s on smartphones who hold MFs or stocks and speak Hindi, English or Hinglish** | **about 3 crore** | about 60% of the under-30 TAM **[inferred; assumption]** |
| **Revenue at 2% paid penetration of SAM** | **about ₹72 crore ARR** | 6 lakh × ₹1,200 a year **[inferred]** |
| Revenue at 5% plus partner revenue | ₹200–300 crore ARR | **[inferred]** |

How sizing compares: Cleo, the US Gen Z money assistant, reports about $250M ARR [42]. Jar reached 35M+ users, 95% of
them first-time savers, with ₹10/day gold over UPI [32]. Ant's Maxiaocai claimed 70M MAU [48]. Gen Z money companions
reach mass scale; the question is monetisation, not demand **[inferred]**.

## 4. Why now

1. **The demographic flip has happened.** Most new investors are now under 30 [1], and India's mutual fund AUM is
   still only about 22% of GDP against a global average near 65% [25].
2. **The regulator has pushed out the bad actors and left the space empty.**
   - Regulated firms may not work with unregistered finfluencers [55].
   - "Education" may not use price data under 30 days old to imply a view (3 months from January 2025; 30 days
     from 1 July 2026) [56][57].
   - F&O curbs [9] and big enforcement orders [63][65].
   - The demand for guidance remains, and the supply of tips is shrinking **[inferred]**.
3. **Voice AI got cheap and good enough.** Real-time speech-native voice now costs about $0.05 a minute [79], which
   makes a 10-minute Hinglish call cost under ₹50 **[inferred]**.
4. **Incumbents just validated the category.** Groww launched GR-1 [17], Angel One "Ask Angel" [27], INDmoney mIND
   [26], Zerodha Kite MCP [28]. All are text, all sit inside a broker, and all serve people who already trade
   **[inferred]**.
5. **The rails exist.**
   - Account Aggregator: 500M consents fulfilled by September 2026 [60].
   - SEBI execution-only platforms for direct mutual funds [62].
   - CAS statements users can import today.
   - UPI AutoPay.
6. **The trust gap is wide open.** 72% of Indian investors would trust a human over a robo-adviser [80]; only about
   15% trust AI alone for a final decision [73]. An AI that is honest about its limits and hands off to humans has
   room to win trust **[inferred]**.

## 5. Competition

### India

| Player | What it is | Scale | AI | Model | Gen Z fit |
|---|---|---|---|---|---|
| **Orange Invest / Padii** | AI "finance-nerdy friend you can call"; WhatsApp, waitlist | No public numbers; $1.2M raise claimed only in an investor post **[unverified]** | Voice + WhatsApp (claimed) | Not public | **Direct rival.** Its terms say it is education only and "does not place orders… No action is taken on your behalf" [37]. Its pitch and job post say it "executes" [38][39], and a user says they bought MFs, stocks and an IPO "through the Orange ecosystem" [40]. HQ is given as Bengaluru, founded 2024, in one place and Hyderabad in the manifesto [39][20]. On 4 December 2026 the site is a "Coming soon" page and its terms and privacy pages return 404. |
| **Groww** | #1 broker; listed November 2025 | 13.8M NSE active clients (30%); #1 in F&O at 28% [30]. Q2 FY27 profit ₹725 crore [31] | **GR-1** (October 2026): holdings + live data, insight cards, order review cards; text [17] | Broking, F&O, MTF, AMC; **Groww Prime moves MF buys to regular plans** [18] | Huge distribution; conflicted incentives |
| **Zerodha** | Flat-fee broker | 6.76M active, #3 [30]; FY26 profit ₹4,283 crore [29] | Kite MCP: plug your account into Claude and others [28] | Broking, MTF (about 10% of revenue) [29] | Trusted but DIY; CEO tells users to check WhatsApp tips with an AI [19] |
| **Angel One** | Broker | 6.76M active [30] | "Ask Angel" GenAI co-pilot (April 2026) [27] | Broking, F&O | Trader-centric |
| **INDmoney** | Tracker + broker + US stocks | About 699K active broking clients; FY25 revenue ₹164 crore, cash loss ₹76 crore [26] | mIND chat assistant [26] | Broking, FX markup, distribution | Aspirational; edge eroding |
| **Dhan** | Trader broker | 1.12M active; FY25 profit ₹408 crore [36] | Charting, no consumer assistant | Broking, F&O | Active traders only |
| **Kuvera (CRED)** | Direct MFs | About 200K MAU, about ₹33,000 crore AUM [35] | "Recommendations" | Direct, zero-commission | Affluent |
| **Fi** | Neobank | Banking wound down March 2026; pivoted to enterprise AI [33] | n/a | n/a | Gen Z neobank failed |
| **Jupiter** | Neobank | 3M+ customers, 1M+ AA users; FY25 revenue ₹84 crore [34] | "AI-led tools" planned | Banking, credit, distribution | Shrinking ambitions |
| **Jar** | Daily gold savings | 35M+ users, 95% first-time savers; FY25 revenue ₹208 crore [32] | None notable | Gold spread | **Proves Gen Z mass scale**; stops at gold |

### Worldwide

| Player | Lesson for Banana |
|---|---|
| **Cleo (US)** | Gen Z will adopt a money AI with personality ("Roast mode", comedy writers) [43]; voice + memory since 2025 [42]. About $250M ARR, but most of it is cash-advance fees, and the FTC fined it $17M for deceptive advances and blocked cancellations [41][42]. **Don't monetise through credit or dark patterns.** |
| **Origin (US)** | "SEC-regulated AI financial advisor" at $99 a year via its own RIA [44]. **Registration can be a feature, not just a cost.** |
| **Robinhood Cortex** | AI inside the broker, no buy/sell calls at launch; then moved to placing orders [45]. **Incumbents will add execution fast.** |
| **ChatGPT "Finances"** | About 200M people a month ask ChatGPT about money. Account linking (US, Plaid) reached free users in October 2026; framed as not advice [46]. **The biggest platform risk.** |
| **Perplexity Finance** | Free live NSE/BSE data in India since August 2025 [47]. **Data access is commoditised.** |
| **Ant Maxiaocai (China)** | 70M MAU claimed, 45% in tier-3-and-below cities [48]. **An AI money manager can reach mass, small-town users.** |
| **Klarna** | Replaced support with AI, then rehired humans [50]. **Keep a human path.** |
| **Revolut AIR, Plum** | Banks and fintechs add assistants; Plum is seeking FCA advice permission [49][81]. |

### White space **[inferred]**

1. Every big Indian AI assistant is a text research tool inside a broker, for people who already trade.
2. No regulated player offers phone-call-style voice in Hindi or Hinglish for beginners.
3. No one is paid to keep a nervous first-timer calm and invested: incumbents earn from F&O, MTF, FX and regular-plan
   commissions.
4. Orange/Padii is the only close rival, and it blurs the education-versus-execution line in public.

## 6. What users complain about

- **Apps fail on big days.**
  - Kite froze at the opening bell on 3 February 2026 [66].
  - A Cloudflare outage took down Zerodha, Groww and Upstox in market hours [67].
  - Angel One paid ₹19.2 crore in outage compensation [82].
  - A consumer court ordered Groww to refund ₹11.86 lakh over a portfolio display dispute [68].
- **Dark patterns and upsell.**
  - FOMO nudges [69].
  - Regular plans pushed through Groww Prime [18].
  - Surprise DP charges [83].
  - SEBI's draft ad code would ban dark patterns and account-opening rewards [69].
- **Confusion.**
  - Fund overlap ("secretly cloning each other") [75].
  - Direct vs regular [76]: individuals hold only about 30% of their MF AUM in direct plans [84].
  - Capital gains in the ITR [77].
  - KYC "on hold" and nominee scares.
- **Bad advice and scams.**
  - Finfluencers [70].
  - WhatsApp tip groups leading to fake apps [16].
  - A student who started at 18 and lost ₹7 lakh plus his father's savings by 20 (4 December 2026) [72].
- **Emotion.**
  - Panic-selling and stopping SIPs: a couple earning ₹5 lakh a month moved to FDs after poor returns [74].
  - "Should I pause my SIP?" comes back every fall [5].
- **Wanting a human, in their language.**
  - 72% trust a human over a robo-adviser [80], and only about 15% trust AI alone for the final decision [73].
  - Language demand [12].
  - An early Padii user: "Am I even doing this right?" [40].
  - Orange's founder: "All I wanted was someone I could just call." [20]
- **No public complaints about Orange/Padii** were found.

**Jobs to be done for Gen Z [inferred]:**
1. "Tell me if this red is normal so I don't panic-sell."
2. "Turn my scattered funds into one clear answer."
3. "Is this tip or app legit?"
4. "What's the tax before I sell?"
5. "Let me ask in Hinglish, by voice, without being sold to."
6. "Keep me away from F&O and FOMO."

## 7. Wedge

**Start with the moment of fear, not the moment of purchase [inferred].**

- **Entry:** import a CAS statement (no credentials, parsed in the browser), then get one honest answer about your
  money:
  - X-ray: overlap, regular vs direct cost, concentration;
  - tax view;
  - goals.
- **Hook:** the voice call. "Call Banana" in Hinglish at 11 pm when the market is red.
- **Habit:** proactive nudges on WhatsApp and in the app: SIP due, fall context, surveillance flags, goal drift.
- **Viral loop:** "Check this tip with Banana". Forwarding a Telegram or WhatsApp tip to Banana and getting a red-flag
  check back is a shareable, protective act. It turns the finfluencer channel against itself.

Why this beats starting with execution: it needs no licence, it builds trust before money moves, and it collects
the user context (holdings, goals, worries) that makes everything after it personal **[inferred]**.

## 8. Moat **[inferred]**

Today's moats are thin. Models and market data are commodities [46][47]. What compounds:

1. **Personal memory and money context.** Each month of holdings, goals, decisions and worries makes Banana more
   useful to that user and costlier to leave. A general chatbot starts from zero.
2. **Trust as a brand, enforced in code.**
   - Guard: no PAN, Aadhaar or credentials.
   - Output review: no tips, no unsourced figures.
   - Evals in CI, a consent ledger and an audit log.
   - This is what lets an AI speak about money in a market where SEBI holds the firm "solely responsible" for AI
     output [53]. Compliance is a capability that is slow to copy.
3. **Vernacular voice tuned for money.** Hinglish and Devanagari, spoken amounts ("das lakh"), finance terms kept
   in English. Tuning, evals and a voice persona build up over time.
4. **Distribution through protection.** The tip-checker and scam alerts earn word of mouth that brokers can't
   credibly copy, because they profit from the activity.
5. **Aligned business model.** Subscription revenue grows with retention, not turnover. Incumbents can't copy that
   without hurting their F&O and MTF income [18][29].

## 9. Business model **[inferred]**

| Stream | When | Price | Notes |
|---|---|---|---|
| Free tier | Now | ₹0 | Chat, capped voice minutes, X-ray, alerts |
| **Banana Plus** | 2027 | ₹99–149 a month, or about ₹999 a year | Unlimited voice, monthly check-in call, tax harvesting, family mode, deeper thesis cards. Paid by UPI AutoPay. |
| RIA referral | 2027+ | Flat fee from a fee-only RIA, disclosed | Banana prepares the brief; the RIA advises. IA fees are capped at ₹1.51 lakh per family per year [51]. |
| Execution via partner | 2028 | Flat, disclosed per order | Through an EOP or broker partner [62]. **Never** F&O, MTF or regular-plan commission. |
| B2B2C | Optional | Per seat | Employers and colleges: financial wellness for first-jobbers. |

**Unit economics sketch [inferred].** Voice at about $0.05 a minute [79] is about ₹4.4 a minute. A Plus user with
60 voice minutes a month costs about ₹265 in voice alone, more than the ₹99–149 price. Plus therefore needs a
fair-use cap (for example 30 minutes, about ₹130), or voice must move to cheaper stacks as volume grows. Chat and
WhatsApp are much cheaper. Since 1 October 2026 WhatsApp charges per service message [85], so it is not free
either.

## 10. Regulation: where the line is

| Rule | What it says | What it means for Banana |
|---|---|---|
| **IA Regulations, 2013** (amended December 2024) | Personalised advice needs RIA registration. Fees capped at ₹1.51 lakh per family per year. A new part-time IA category. An IA using AI is "solely responsible" and must disclose its use [51]. | Stay education-only: explain, never recommend a specific security for the user. Partner with RIAs later. |
| **RA Regulations, 2014** (amended December 2024) | A buy/sell/hold view on a named security is "research". General market trends and broad indices are excluded [52]. | Thesis cards: bull and bear side by side, no rating or target, a legal note. Open question for counsel: does a personalised AI bull/bear thesis count as "research"? |
| **Intermediaries Reg 16C** (February 2025) | Regulated persons are solely responsible for AI output, in-house or from a vendor [53]. | Applies once Banana partners with or becomes a regulated entity. Logging, replay and evals now. |
| **AI/ML guidelines** | Consultation June 2025 (governance, testing, 5-year retention, disclosure) [54]. The SEBI chair said on 14 November 2026 that final guidelines are coming "soon" [54]. | Build to the consultation now. |
| **Finfluencer rules** | Since 29 August 2024 regulated entities may not work with unregistered advisers [55]. Education may not use recent price data to name a security in a way that implies a view: 3 months from January 2025 [56], **30 days from 1 July 2026** [57]. | Banana shows the user's own holdings at today's prices as fact. Thesis valuations use prices at least 30 days old (the thesis engine adopted `THESIS_PRICE_LAG_DAYS=30`). |
| **Retail algo framework** (February 2025) | Algos go through brokers, every order is tagged, black-box algos need RA registration [58]. | Never offer strategies or automated trading. |
| **Account Aggregator** (RBI) | A Financial Information User must be a regulated entity [59]. 17 AAs; 500M consents fulfilled [60]. Depositories and AMCs are data providers [86]. | CAS import today. AA later only through a regulated partner or our own registration. |
| **Execution-only platforms** (SEBI, June 2023) | Direct-plan MF execution by an AMFI-registered Category 1 EOP or a broker; no advice [62]. | The cleanest path to "act". Keep advice and execution separate. |
| **DPDP Act and Rules 2025** | Rules notified 13 November 2025. Consent managers from 13 November 2026; notice, consent and security duties from 13 May 2027 [61]. | The consent ledger, deletion and minimal collection are already built. Add DPDP notices before May 2027. |
| **WhatsApp Business Platform** | From 15 January 2026, general-purpose AI assistants are barred except where the law requires them; service messages are billed per message from 1 October 2026 [85]. | Position Banana on WhatsApp as a business-specific money service, not a general assistant. |

## 11. Risks

| Risk | Likelihood | Mitigation **[inferred]** |
|---|---|---|
| **Regulatory reclassification**: personalised AI explanations treated as advice or research | Medium | No security-specific calls; 30-day lag on thesis data; legal opinion before launching thesis cards; RIA partner; disclose AI use now. |
| **Platform giants**: ChatGPT Finances comes to India, or Perplexity is free [46][47] | High | Win on India-specific trust, vernacular voice, proactive nudges and compliance. Consider being *in* ChatGPT and Claude via MCP, as Zerodha did [28]. |
| **Incumbent copy**: Groww GR-1 adds voice and Hinglish [17] | High | Incumbents are conflicted: they earn from activity. Be the neutral layer across brokers. |
| **Orange/Padii** gets there first with the same pitch | Medium | Out-execute on compliance clarity (we say exactly what we do), live product (it is "Coming soon") and voice quality. |
| **Willingness to pay**: Gen Z may not pay | High | A free core; Plus tied to tax season and the monthly call; partner revenue later. Jar shows ₹10/day habits work over UPI [32]. |
| **AI error about money** | Medium | Tool-only numbers, a policy review, evals in CI and a human hand-off. |
| **Voice cost** | Medium | Fair-use caps and model routing (see §9). |
| **WhatsApp policy** [85] | Medium | Business-specific positioning; the app and voice stay primary. |
| **Data security breach** | Low–Medium | We never collect credentials or IDs; the Vault is AES-256-GCM; we keep the least data. |
| **Market downturn** stops new investors | Medium | Banana is *most* useful in a downturn: that is the calm wedge. |

## 12. Sources

1. NSE Market Pulse via Tribune, "India's median investor age drops to 33… under-30 share rises to 37.9%" (Jul 2026). https://www.tribuneindia.com/news/business/indias-median-investor-age-drops-to-33-from-38-under-30-share-rises-to-37-9-from-23-5-since-2020-nse-report/
2. NSE Market Pulse, October 2026 (data to 30 Sep 2026). https://nsearchives.nseindia.com/web/mediaattachment/2026-10/Market_Pulse_October_2026.pdf
3. NSE Market Pulse, November 2026 (data to 31 Oct 2026). https://nsearchives.nseindia.com/web/mediaattachment/2026-11/Market_Pulse_November_2026.pdf
4. AMFI Monthly Note, October 2026; AMFI industry data. https://www.amfiindia.com/uploads/AMFI_Monthly_Note_October2026_cd03bc1103.pdf · https://www.amfiindia.com/mutual-fund
5. CNBC-TV18, "SIP stoppage ratio jumps over 116% in October" (Nov 2026). https://www.cnbctv18.com/personal-finance/sip-stoppage-ratio-jumps-over-116-pc-in-october-key-numbers-explained-20032101.htm
6. BusinessLine, "MFs attempt sachetisation of SIPs… ₹250" (21 Feb 2025). https://www.thehindubusinessline.com/markets/mfs-attempt-sachetisation-of-sips-halves-entry-barrier-to-250/article69247117.ece
7. News18, "Chhoti SIPs… many first-time investors are dropping out early" (2026). https://www.news18.com/business/markets/chhoti-sips-rs-250-monthly-investments-see-rapid-growth-but-many-first-time-investors-are-dropping-out-early-ws-l-10214692.html
8. SEBI, study of F&O trading by individuals, FY26 (20 Aug 2026), plus press release; BusinessLine on under-30 traders. https://www.sebi.gov.in/sebi_data/attachdocs/aug-2026/1787233506209.pdf · https://www.sebi.gov.in/sebi_data/attachdocs/aug-2026/1787236407005.pdf · https://www.thehindubusinessline.com/markets/retail-fo-gets-younger-as-trading-outpaces-equity-wealth/article71374411.ece
9. SEBI, F&O study FY22–FY24 (23 Sep 2024); F&O measures circular (1 Oct 2024). https://www.sebi.gov.in/sebi_data/attachdocs/sep-2024/1727086965496.pdf · https://www.sebi.gov.in/sebi_data/attachdocs/oct-2024/1727786261636.pdf
10. PIB, UPI evaluation survey: 66% of 18–25-year-olds prefer UPI (Feb 2026). https://www.pib.gov.in/PressReleseDetailm.aspx?PRID=2228651&lang=2&reg=3
11. Mint, "New UPI charges… SIP exempt" (Sep 2026). https://www.livemint.com/money/personal-finance/new-upi-charges-mdr-fee-digital-payment-india-sip-mutual-fund-11789543008901.html
12. SEBI Investor Survey 2025, main report (Jan 2026); Moneylife summary on language preference. https://www.sebi.gov.in/sebi_data/commondocs/jan-2026/Investor%20Survey%202025%20Main%20Report.pdf · https://moneylife.in/article/just-1-in-10-indian-households-invests-in-stocks-finfluencers-driving-retail-trends-sebi-survey/78471.html
13. Moneycontrol, "Gen Z investing paradox… SEBI survey" (1 Oct 2025). https://www.moneycontrol.com/news/business/markets/gen-z-investing-paradox-most-are-risk-averse-despite-high-awareness-of-mfs-stocks-shows-sebi-survey-13592550.html
14. Economic Times, demat additions hit 9-month high in October 2026. https://economictimes.indiatimes.com/markets/stocks/news/demat-account-additions-hit-9-month-high-in-october-as-ipo-boom-draws-investors/articleshow/135589337.cms
15. AMFI Factbook 2026 (unique investors 6.14 crore; direct 45.1% of AUM). https://www.amfiindia.com/uploads/AMFI_Factbook2026_14b34a6447.pdf
16. ThePrint, "Indians lost ₹22,495 crore [to cybercrime in 2025], mainly in investment scams" (21 Feb 2026). https://theprint.in/india/cybercrime-saw-24-spike-in-2025-indians-lost-rs-22495-crore-mainly-in-investment-scams/2859930/
17. Groww, "GR-1: AI investing assistant" (23 Oct 2026). https://groww.in/updates/gr-1-ai-investing-assistant-groww
18. NDTV Profit, "'Disappeared or pivoted': Nithin Kamath… as Groww shifts to regular MFs" (9 Jul 2026). https://www.ndtvprofit.com/markets/disappeared-or-pivoted-nithin-kamath-takes-swipe-as-groww-shifts-to-regular-mfs-11749255
19. Mint, Nithin Kamath on WhatsApp tips and pump-and-dumps (21 Oct 2026). https://www.livemint.com/market/stock-market-news/got-stock-tips-on-whatsapp-zerodhas-nithin-kamath-warns-against-pump-and-dump-schemes-advises-asking-chatgpt-11792578165904.html
20. Orange Invest, Manifesto (indexed copy; 404 on 4 Dec 2026). https://www.orangeinvest.app/Manifesto
21. SEBI-registered RIAs: 1,071 and RAs: 2,329 (31 Oct 2026, from SEBI's intermediary list); SEBI chair's speech, about 1,000 RIAs (16 Mar 2026). https://productgrowth.in/numbers/sebi-registered-investment-advisers-india/ · https://www.sebi.gov.in/sebi_data/attachdocs/mar-2026/1773646328969.pdf
22. NPCI UPI statistics; Mint, November 2026 UPI. https://www.npci.org.in/product/upi/product-statistics/ · https://www.livemint.com/money/personal-finance/upi-transactions-rise-21-to-24-72-billion-in-november-total-transaction-value-climbs-to-31-13-lakh-crore-11796120221309.html
23. Business Standard, "Small-ticket SIPs see first decline" (Aug 2026). https://www.business-standard.com/markets/news/small-ticket-sips-see-first-decline-after-years-of-rapid-growth-126081901181_1.html
24. CFA Institute, India's Next-Gen Investors (3 Dec 2026). https://rpc.cfainstitute.org/research/reports/2026/indias-next-gen-investors
25. BusinessLine, "MF industry aims to raise AUM-to-GDP ratio to 65%" (Dec 2026). https://www.thehindubusinessline.com/markets/mf-industry-aims-to-raise-aum-to-gdp-ratio-to-65/article71715188.ece
26. Entrackr, INDmoney FY25 (2 Jan 2026); INDmoney product updates (mIND). https://entrackr.com/news/indmoneys-revenue-jumps-23x-to-rs-164-cr-in-fy25-10965136 · https://www.indmoney.com/blog/updates/10-new-updates-on-indmoney · https://behindthefeature.substack.com/p/indmoney-gives-away-the-one-thing
27. Express Computer, Angel One "Ask Angel" (3 Apr 2026). https://www.expresscomputer.in/news/angel-one-introduces-ask-angel-to-drive-ai-led-investor-engagement/134090/
28. Zerodha Z-Connect, Kite MCP (20 May 2025). https://zerodha.com/z-connect/featured/connect-your-zerodha-account-to-ai-assistants-with-kite-mcp
29. BusinessLine, Zerodha FY26 profit ₹4,283 crore (27 Aug 2026). https://www.thehindubusinessline.com/markets/stock-markets/zerodha-profit-rises-to-4283-crore-in-fy26-despite-flat-revenue/article71395099.ece
30. BusinessLine, Groww's share of NSE net client additions (8 Oct 2026); Inc42, Groww leads F&O (30 Nov 2026). https://www.thehindubusinessline.com/markets/groww-accounts-for-48-of-nses-net-active-client-additions-in-q2-fy27/article71558441.ece · https://inc42.com/buzz/groww-beats-zerodha-to-lead-fo-trading/
31. Entrackr, Groww Q2 FY27 (14 Oct 2026); Reuters, Groww listing (12 Nov 2025). https://entrackr.com/fintrackr/groww-makes-rs-725-cr-profit-on-rs-1502-cr-revenue-in-q2-fy27-12674759 · https://www.reuters.com/world/india/growws-parent-lists-12-premium-after-754-million-india-ipo-2025-11-12/
32. Entrackr, Jar FY25 (19 Sep 2025). https://entrackr.com/news/jar-clocks-rs-208-cr-operating-revenue-in-fy25-turns-profitable-in-h2-10478229
33. TechCrunch, Fi winds down banking services (11 Mar 2026). https://techcrunch.com/2026/03/11/india-neobank-fi-winds-down-banking-services-on-its-platform/
34. Entrackr, Jupiter raises $15M (30 Oct 2025); Moneycontrol, SBM deal falls through (12 Mar 2026). https://entrackr.com/news/jupiter-money-raises-15-mn-from-mirae-asset-beenext-and-3one4-capital-10606028 · https://www.moneycontrol.com/technology/fintech-jupiter-s-plan-to-pick-stake-in-state-bank-of-mauritius-india-arm-falls-through-article-13858020.html
35. BusinessLine, CRED's Kuvera upgrade (7 Apr 2026); TechCrunch, CRED acquires Kuvera (6 Feb 2024). https://www.thehindubusinessline.com/companies/cred-sharpens-wealth-play-with-kuvera-upgrade/article70834524.ece · https://techcrunch.com/2024/02/06/cred-acquires-mutual-fund-startup-kuvera-in-wealth-management-push/
36. Economic Times, Dhan FY25 (3 Feb 2026). https://m.economictimes.com/tech/technology/stockbroker-dhans-profit-jumps-2-5-times-to-rs-408-crore-revenue-up-2-3x/amp_articleshow/127883525.cms
37. Orange Invest, Terms ("Last updated: September 2026"; indexed copy) and Privacy Policy. https://www.orangeinvest.app/terms · https://www.orangeinvest.app/privacypolicy
38. Mesa School Startup Lab, Orange Invest profile. https://msl.mesaschool.co.in/portfolio/orange-invest
39. dmthefounder, Orange Invest founding engineer job (Oct 2026). https://dmthefounder.com/jobs/orange-invest-founding-engineer-0585a9
40. LinkedIn, early Padii user post (25 Sep 2026). https://www.linkedin.com/feed/update/urn:li:activity:7509184310495723520
41. US FTC, Cleo AI to pay $17 million (27 Mar 2025). https://www.ftc.gov/news-events/news/press-releases/2025/03/cash-advance-company-cleo-ai-agrees-pay-17-million-result-ftc-lawsuit-charging-it-deceives-consumers
42. Cleo ARR (company-reported, Jul 2025); Sacra estimates; The Next Web, Cleo 3.0 voice and memory. https://www.arr.club/cleo/cleo-arr-hits-250m · https://sacra.com/c/cleo · https://thenextweb.com/news/cleo-launches-ai-money-coach-fix-spending-habits
43. Inc., Cleo's comedy writers (30 May 2025). https://www.inc.com/ben-sherry/why-this-company-hires-comedy-writers-to-craft-an-edgy-ai-budget-assistant/91194888
44. Business Wire, Origin AI Advisor (9 Sep 2025). https://www.businesswire.com/news/home/20250909759834/en/
45. Robinhood, Cortex (27 Mar 2025); Axios, new Cortex (17 Dec 2025). https://www.robinhood.com/us/en/newsroom/introducing-strategies-banking-and-cortex · https://www.axios.com/2025/12/17/ai-robinhood-stock-market
46. OpenAI, personal finance in ChatGPT (2026). https://openai.com/index/personal-finance-chatgpt/
47. TechCrunch, Perplexity Finance for Indian stocks (18 Aug 2025). https://techcrunch.com/2025/08/18/perplexity-now-supports-live-earnings-call-transcripts-for-indian-stocks/
48. Business Wire, Ant Group's AI financial manager (5 Sep 2024). https://www.businesswire.com/news/home/20240905719583/en/Ant-Group-Unveils-AI-Financial-Manager-at-Shanghais-INCLUSION-Conference
49. Revolut, AIR launch (9 Apr 2026). https://www.revolut.com/news/revolut_enters_new_era_of_money_intelligence_with_launch_of_ai_assistant/
50. Tech.co, Klarna reverses AI overhaul (May 2025). https://tech.co/news/klarna-reverses-ai-overhaul
51. SEBI IA Regulations as amended, and Second Amendment Regulations (17 Dec 2024); Taxmann on fee limits. https://www.sebi.gov.in/sebi_data/attachdocs/feb-2025/1740726382475.pdf · https://www.sebi.gov.in/sebi_data/attachdocs/dec-2024/1734415928458.pdf · https://www.taxmann.com/post/blog/sebi-master-circular-for-investment-advisers-fees-aua-disclosures/
52. SEBI RA Regulations as amended (Dec 2024). https://www.sebi.gov.in/sebi_data/attachdocs/feb-2025/1740726945457.pdf
53. SCC Online, SEBI Intermediaries Reg 16C on AI (11 Feb 2025). https://www.scconline.com/blog/post/2025/02/11/sebi-introduces-concept-of-ai/
54. SEBI consultation paper on responsible AI/ML (20 Jun 2025); The Hindu, SEBI chair on AI guidelines (14 Nov 2026). https://www.sebi.gov.in/reports-and-statistics/reports/jun-2025/consultation-paper-on-guidelines-for-responsible-usage-of-ai-ml-in-indian-securities-markets_94687.html · https://www.thehindu.com/business/sebi-to-issue-ai-usage-guidelines-for-capital-markets-focus-on-investor-protection-says-chairman-tuhin-pandey/article71704284.ece
55. SEBI circular on association with certain persons (22 Oct 2024). https://www.sebi.gov.in/legal/circulars/oct-2024/association-of-persons-regulated-by-the-board-and-their-agents-with-certain-persons_87837.html
56. SEBI circular SEBI/HO/MIRSD/MIRSD-PoD-1/P/CIR/2025/11 (29 Jan 2025). https://www.sebi.gov.in/legal/circulars/jan-2025/details-clarifications-on-provisions-related-to-association-of-persons-regulated-by-the-board-miis-and-their-agents-with-persons-engaged-in-prohibited-activities_91356.html
57. SEBI circular HO/47/17/12(11)2025-MRD-POD3/I/11107/2026, "Norms for sharing and usage of price data for educational purposes" (8 May 2026; effective 1 Jul 2026). https://www.sebi.gov.in/sebi_data/attachdocs/may-2026/1778242522289.pdf
58. SEBI retail algo trading circular (4 Feb 2025); glide path (Sep 2025). https://www.sebi.gov.in/sebi_data/attachdocs/feb-2025/1738665456458.pdf · https://www.sebi.gov.in/sebi_data/attachdocs/sep-2025/1759232056254.pdf
59. RBI Master Direction, NBFC–Account Aggregator. https://www.rbi.org.in/Scripts/BS_ViewMasDirections.aspx?id=10598
60. Sahamati (AA SRO; consents fulfilled); Sahamati newsletter, Dec 2025. https://sahamati.org.in/ · https://sahamati.org.in/varta-the-sahamati-newsletter-december-2025/
61. YourStory, DPDP Rules 2025 roll-out timeline (Nov 2025). https://yourstory.com/2025/11/digital-personal-data-protection-dpdp-rules-2025-rollout-over-18-months
62. SEBI, execution-only platforms framework (13 Jun 2023); AMFI EOP guidelines. https://www.sebi.gov.in/legal/circulars/jun-2023/regulatory-framework-for-execution-only-platforms-for-facilitating-transactions-in-direct-plans-of-schemes-of-mutual-funds_72479.html · https://www.amfiindia.com/eops/amfi-guidelines
63. SEBI final order, Avadhut Sathe Trading Academy (Oct 2026). https://www.sebi.gov.in/sebi_data/attachdocs/oct-2026/ORDER_1792766283.pdf
64. BusinessLine, SEBI initiates prosecution against Avadhut Sathe (4 Dec 2026). https://www.thehindubusinessline.com/markets/sebi-initiates-prosecution-against-avadhut-sathe-trading-academy/article71777184.ece
65. SEBI order, Telegram channels "Intraday Jackpot" and others (30 Apr 2026). https://www.sebi.gov.in/enforcement/orders/apr-2026/order-in-the-matter-of-unregistered-investment-advisor-research-analyst-activities-telegram-channels-intraday-jackpot-professional-day-trading-institute-akshay-kumar-and-others_101201.html
66. Business League, Zerodha Kite glitch on 3 Feb 2026. https://www.businessleague.in/zerodha-down-today-traders-slam-app-glitches-amid-1200-point-nifty-rally/
67. Outlook Business, Cloudflare outage hits brokers (5 Dec 2025). https://www.outlookbusiness.com/technology/cloudflare-outage-zerodha-groww-services-restored
68. CNBC-TV18, consumer court orders Groww refund (2 Dec 2026). https://www.cnbctv18.com/india/rs12-7-lakh-became-rs84508-consumer-court-orders-groww-to-refund-bengaluru-women-investor-20046639.htm
69. Business Today, SEBI's proposed ad code (Jun 2026); Zerodha on dark patterns. https://www.businesstoday.in/personal-finance/investment/story/investment-apps-may-have-to-abandon-rewards-based-customer-acquisition-under-sebis-proposed-ad-code-539240-2026-06-26 · https://zerodha.com/z-connect/subtext/dark-patterns-in-finance-apps
70. Business Standard, CFA Institute finfluencer study (Mar 2025). https://www.business-standard.com/markets/news/only-2-of-finfluencers-sebi-registered-yet-33-give-stock-recommendations-125032001196_1.html
71. Moneylife, SEBI F&O study FY25 (Jul 2025). https://moneylife.in/article/91-percentage-of-retail-traders-lost-money-in-derivatives-losses-in-fo-surged-41-percentage-to-rs105-lakh-crore-in-fy25-sebi-study/77613.html
72. Moneycontrol, student lost ₹7 lakh by 20 (4 Dec 2026). https://www.moneycontrol.com/news/business/markets/started-trading-at-18-lost-rs-7-lakh-and-father-s-savings-by-20-student-seeks-advice-after-losing-family-money-and-falling-into-debt-14095713.html
73. Outlook Money, HSBC survey: human advisers still make the final call (Jun 2026). https://www.outlookmoney.com/personal-finance/indian-investors-lead-global-ai-adoption-but-human-advisers-still-make-the-final-call-survey
74. NDTV Profit, couple turning to FDs (Oct 2026). https://www.ndtvprofit.com/personal-finance/rs-5-lakh-monthly-income-no-faith-in-mutual-funds-why-this-couple-is-turning-to-fds-12241598
75. Business Today, mutual funds "secretly cloning each other" (Oct 2025). https://www.businesstoday.in/amp/mutual-funds/story/diversified-think-again-your-mutual-funds-may-be-secretly-cloning-each-other-498957-2025-10-20
76. Outlook Money, direct vs regular debate (Jul 2026). https://www.outlookmoney.com/invest/groww-and-zerodhas-social-media-posts-spark-internet-debate-over-direct-vs-regular-mutual-fund-investing-know-whats-right-for-you
77. TaxBuddy, common ITR capital-gains errors (Jul 2025). https://www.taxbuddy.com/blog/itr-capital-gains-mutual-funds-common-errors
78. The Ken, "SEBI-registered advisors are an endangered species" (Mar 2025). https://the-ken.com/story/sebi-registered-advisors-are-an-endangered-species-so-who-guides-retail-investors/
79. Ultravox pricing ($0.05 a minute). https://www.ultravox.ai/pricing
80. CFA Institute, Investor Trust Study, India (date unconfirmed). https://rpc.cfainstitute.org/-/media/documents/survey/cfa_investor_trust_india_report.pdf
81. FF News, Plum launches AI money guidance (Jun 2026). https://ffnews.com/newsarticle/plum-launches-ai-powered-money-guidance-delivering-tailored-plans-in-minutes-to-the-general-public/
82. Business Standard, Angel One bears ₹19 crore over MCX disruption (17 Apr 2026). https://www.business-standard.com/companies/news/angel-one-bears-19-crore-loss-over-mcx-trading-disruption-compensation-126041700984_1.html
83. India Today, why DP charges matter (Feb 2026). https://www.indiatoday.in/business/story/using-groww-zerodha-or-other-trading-platforms-heres-why-dp-charges-matter-nithin-kamath-2873402-2026-02-24
84. Mint, only 30% of individual investors' MF AUM is in direct plans (Jul 2026). https://www.livemint.com/money/personal-finance/only-30-of-individual-investors-mutual-fund-aum-is-in-direct-plans-why-retail-buyers-still-prefer-regular-route-11783932958459.html
85. Meta, WhatsApp Business Platform pricing policy for AI Providers (terms updated 15 Jan 2026; page updated 15 Oct 2026). https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/ai-providers/
86. SEBI circular, depositories and AMCs as FIPs in the AA framework (19 Aug 2022). https://www.sebi.gov.in/legal/circulars/aug-2022/participation-as-financial-information-providers-in-account-aggregator-framework_62157.html

### Known gaps and conflicts

- **Demat totals:** SEBI's bulletin gives 24.1 crore for September 2026; ET gives about 24.4 crore for October [14].
  One blog's 25.7 crore is **unverified**.
- **FY26 F&O trader counts:** SEBI's study and press release differ (87.5 vs 78.6 lakh) [8].
- **Finfluencer reliance:** SEBI's survey says 56% [12]. A YouGov/Rukam Gen Z study (November 2026) says only 2%
  rely on finfluencers and that 20% would choose MFs/SIPs [87]. The measures differ: "get information from" vs
  "rely on".
- **No primary figure** for tier-2/3 share of first-time investors, the UPI AutoPay share of SIPs, or the Indian
  wealthtech market size.
- **Orange/Padii:** no audited numbers. Its website was offline on 4 December 2026, so claims come from indexed
  copies.
- Reddit could not be read directly, so user voices come from press, forums and complaint sites.

87. ET BrandEquity, YouGov/Rukam Gen Z study (Nov 2026). https://brandequity.economictimes.indiatimes.com/news/research/financial-independence-top-indias-gen-z-priorities-study/135601514
