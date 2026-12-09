# Personal finance research for the Ghana money app

Researched 9 December 2026. Every figure has a source and a date. Where I could not find a reliable number, the text says so and gives none. Ghana rates change often, so treat any rate older than a quarter as stale and check it again before showing it in the app.

---

## 1. Budgeting methods for a salaried person

### Zero-based budgeting (YNAB)

- YNAB's method has four rules: **give every dollar a job**, **embrace your true expenses**, **roll with the punches** and **age your money** ([ynab.com/method](https://ynab.com/method), [The rules are the magic](https://www.ynab.com/the-rules-are-the-magic)). YNAB now presents the rules as a short series of questions rather than "rules" ([YNAB: the method gets an update](https://www.ynab.com/blog/the-method-gets-an-update)).
- **What to build:** on payday, show "Ready to assign" until it reaches GH₵0. Every cedi goes to a bill, a fund, spending or a pot. If she overspends in one category, money moves from another category; it is not pulled from savings without her seeing it. The app's existing payday split is close to this already. What it lacks is the rule that the split must add up exactly to the pay.
- **Age of money** means how many days old the cedis she spends today are. It is a useful "buffer" number for a salaried person: once it passes about 30 days, she is living on last month's pay.

### 50/30/20

- 50% needs, 30% wants, 20% savings and extra debt payments, measured on after-tax pay. It comes from Elizabeth Warren and Amelia Warren Tyagi's 2005 book _All Your Worth_ ([Kiplinger](https://www.kiplinger.com/personal-finance/how-to-save-money/50-30-20-budget-rule-save-money), [Fortune](https://fortune.com/article/how-to-budget-50-30-20-rule/)).
- Practitioners note two weaknesses: sorting needs from wants takes judgement, and the split does not fit very high costs or low incomes ([Yahoo: 13 experts on 50/30/20](https://news.yahoo.com/13-experts-weigh-elizabeth-warren-221140172.html)).
- **What to build:** use it as a **health check** on the month, not as the budget itself. Tag each category as need, want or saving, then show the actual split against 50/30/20.

### Pay yourself first

- Move savings out first, on payday, before any spending. Wells Fargo and Bankrate describe split salary deposits and automatic transfers as the way to do it ([Wells Fargo](https://wellsfargo.com/financial-education/basic-finances/manage-money/cashflow-savings/pay-yourself-first), [Bankrate](https://www.bankrate.com/banking/pay-yourself-first-budgeting/)).
- The evidence that it works is mostly self-reported. In an America Saves survey, 95% of employees who answered said split deposit made saving easier ([America Saves](https://americasaves.org/resource-center/insights/the-benefits-of-encouraging-your-employees-to-use-split-deposit/)). Field research on automatic saving, such as Hershfield, Shu and Benartzi's experiment with Acorns, supports automatic recurring deposits in general ([UCLA Anderson PDF](https://anderson-review.ucla.edu/wp-content/uploads/2021/03/Hershfield_Shu_Benartzi_2018_SSRN-id3097468.pdf)).
- **What to build:** the payday split should fund savings, emergency fund and investment pots **first**, then bills, then spending. Show a payday checklist ("Move GH₵X to the emergency fund at bank Y") with a "done" tick, because the app cannot move money itself.

### Sinking funds for irregular bills (YNAB "true expenses")

- YNAB's method: list the big, infrequent costs, "divide the cost by the number of months until you'll have to pay it", and set that aside every month. In its words, "A sinking fund is for what you can see coming." ([YNAB: true expenses](https://www.ynab.com/blog/why-embracing-your-true-expenses-is-everything)).
- YNAB target types are a good model for the data ([YNAB help: Getting started with targets](https://support.ynab.com/en_us/getting-started-with-targets-ryAEP08xC.md)):
  - **Monthly "set aside another" vs "refill up to":** the first saves the full amount every month and lets it build up. The second only tops the category back up to its target.
  - **Yearly:** for example, $600 a year means $50 a month.
  - **Custom, due by a date:** monthly amount = (target − amount already saved) ÷ months left. It can repeat monthly or yearly, or happen once.
  - **Have a balance of:** a balance to reach and keep. It is "not meant to be spent from before it's due".
- **Rent is her biggest sinking fund.** Rent paid a year ahead is exactly YNAB's "true expense" case: a yearly custom target due on the renewal date. Ghana context: the Rent Act caps advance rent at six months for tenancies longer than six months, but landlords still widely demand one to two years. A proposal to raise the cap to 12 months was not yet law as of mid-2026 ([GhanaWeb, 10 May 2026](https://mobile.ghanaweb.com/GhanaHomePage/features/Six-Month-Rent-Advance-Rule-Rent-Control-finally-bites-2033811), [Graphic: proposed 1-year cap](https://www.graphic.com.gh/news/general-news/new-rent-bill-proposes-one-year-advance-payment-doubles-six-month-limit.html)). The app should let the rent period be 6, 12 or 24 months.
- Other Ghana sinking funds worth suggesting as templates: rent, car insurance and roadworthy, school or course fees, funerals and family obligations, Christmas, device replacement, and medical costs not covered by insurance.

### Modelling bills and utilities

How the serious apps do it:

- **Monarch** finds recurring merchants automatically after each sync, lets users add them by hand, and shows them as a list or a calendar. Upcoming items are blue and paid items get a green tick. Loan and credit card bills show as unpaid until a payment is detected ([Monarch: recurring bills and subscriptions](https://www.monarch.com/blog/track-recurring-bills-and-subscriptions), [Bill Sync](https://www.monarch.com/blog/introducing-bill-sync)).
- **Fixed vs variable bills:** for variable bills such as utilities, the open-source app Monize uses reminders where the user enters the actual amount each time ([Monize wiki: Bills and Deposits](https://github.com/kenlasko/monize/wiki/Bills-and-Deposits)).

Suggested model for this app, which is my design and not copied from one source. Each bill has:

- `kind`: fixed (DStv, internet, gym), variable postpaid (water bill), **prepaid top-up** (ECG prepaid, prepaid water, data, airtime) or annual/periodic (rent, insurance).
- `cadence` and `due day` (fixed and postpaid bills) **or** a `top-up rhythm` (prepaid: "about every N days").
- `estimate` = average of the last 3 to 6 actual amounts. Monarch and Monize both follow actual payments rather than a fixed figure.
- **For prepaid meters, budget a monthly envelope, not a due date.** Log each top-up as a spend, show the month's total against the envelope, and show "days since last top-up". That matches how ECG prepaid, data and airtime actually work.

Why prepaid needs its own handling in Ghana:

- PURC raised electricity tariffs by 9.86% on 1 January 2026 under the 2026–2030 multi-year tariff order. Prepaid customers then complained that units were running down faster. PURC put this down partly to meter connectivity faults and older meters that could not process the new tariff ([Pulse, Feb 2026](https://www.pulse.com.gh/story/prepaid-power-controversy-purc-summons-ecg-for-emergency-meeting-2026022609202996582), [News Ghana](https://www.newsghana.com.gh/purc-explains-why-ecg-prepaid-units-are-depleting-fast/)).
- PURC changes tariffs **every quarter**. Electricity was cut 4.81% and water 3.06% from 1 April 2026 ([Yen](https://yen.com.gh/politics/301172-purc-reduces-electricity-tariffs-by-481-water-by-306-april-1)). Electricity then rose 3.49% and water 0.85% from 1 July 2026 ([Yen](https://yen.com.gh/politics/306711-electricity-349-water-085-purc-announces-charges/)).
- In the November 2026 CPI, inflation for "housing, water, electricity, gas and other fuels" was 9.7% and transport was 14.4%, against headline inflation of 5.4% ([GNA, Dec 2026](https://gna.org.gh/2026/12/inflation-eases-to-5-4-per-cent-in-november/)). **So utilities and transport should be inflated faster than headline inflation in her projections.**
- **What to build:** a quarterly "tariff changed" note on utility bills, and an alert when a prepaid envelope runs more than about 15% over its 3-month average. Spotting fast-draining units early is a real Ghana pain point. The 15% threshold is a suggestion, not a sourced figure.

---

## 2. Saving towards big goals

### How apps work out "save X a month to reach Y by date Z"

- **YNAB:** monthly amount = (target − available) ÷ months left, worked out again each month ([YNAB help](https://support.ynab.com/en_us/getting-started-with-targets-ryAEP08xC.md)). There is no interest or growth in the calculation.
- **Monarch Goals 3.0:** each goal has a target amount, a target date and a planned monthly contribution. The on-track, ahead or at-risk status only appears once all three are set. Changing the contribution moves the projected finish date straight away, with a dotted projection line. For accounts linked to a goal, Monarch can include **expected growth**, so "the recommended monthly contribution now accounts for expected growth" and can be lower ([Monarch: Introducing Goals 3.0](https://help.monarch.com/hc/en-us/articles/44373110771860-Introducing-Goals-3-0), [Monarch: Growth rates in Save Up Goals](https://help.monarch.com/hc/en-us/articles/47822256713236-Growth-Rates-in-Save-Up-Goals), [Monarch goals blog](https://www.monarch.com/blog/goals)).
- **Formula to implement** (standard maths for saving towards a future amount):
  - Inflate the target: `FV = today_cost × (1 + inflation)^years`.
  - Monthly amount with return r per month over n months: `PMT = (FV − PV×(1+r)^n) × r / ((1+r)^n − 1)`. When r = 0, this becomes YNAB's simple division.
  - Show both the **plain** figure (no growth, the cautious one) and the **with growth** figure. Monarch shows the growth-adjusted figure; YNAB shows the plain one.
- **Two-way solve:** let her set either "by date → monthly amount" or "monthly amount → projected date". Monarch does both.

### Handling several goals at once

- Monarch's older Goals help mentions arranging goal priority on mobile ([Monarch: Using Goals](https://help.monarch.com/hc/en-us/articles/15000751305108-Using-Goals)). I could not confirm that Goals 3.0 still has priority ordering. YNAB has no automatic priority: it funds targets in the order the user assigns money.
- Practitioner order (my summary of the sources in this section, not one tool's algorithm): 1) bills and sinking funds due soon, 2) a starter emergency fund, 3) the full emergency fund, 4) goals with a fixed date (rent renewal, land payment), 5) long goals (house, car, retirement/Tier 3).
- **What to build:** an ordered goal list. On payday, any money left after bills flows down the list in that order (a waterfall), with an optional percentage split for parallel goals. Each goal shows a status: **on track, behind by GH₵X a month, or ahead.**

### Emergency fund first: how many months

- Vanguard's guidance is 3 to 6 months of expenses, at least 3 months for longer disruptions ([Vanguard: emergency fund](https://investor.vanguard.com/investor-resources-education/emergency-fund/why-you-need-one)). Its 2026 cash guidance suggests about 3 months in cash plus a wider 3-to-6-month reserve ([Vanguard: beyond emergency funds](https://corporate.vanguard.com/content/corporatesite/us/en/corp/articles/beyond-emergency-funds-a-smarter-cash-strategy.html)).
- Vanguard survey (over 12,400 investors, reported 30 May 2025): people with at least $2,000 of emergency savings reported **21% higher financial well-being** than people with none. Having 3 to 6 months saved added another **13%**. These are associations, not proof of cause ([CNBC via NBC4](https://www.nbcwashington.com/news/business/money-report/having-this-amount-in-your-emergency-fund-can-make-you-happier-and-less-stressed-new-research-finds/)).
- The CFPB suggests sizing the fund from the unexpected costs you have actually had ([CFPB guide](https://www.consumerfinance.gov/an-essential-guide-to-building-an-emergency-fund/)).
- **For her:** she has a salary plus irregular freelance income, and rent is paid separately through its own sinking fund. Show the target as **months of core expenses** (bills, transport, upkeep; excluding rent if the rent pot is already funded), and set **a starter milestone first** (for example one month), then 3, then 6. The milestones follow Vanguard's research; the exact month counts are her choice. Count only her salary when sizing the fund and treat client income as a bonus, because it is irregular.

### Inflation and the cedi on long goals

- November 2026 headline CPI inflation was **5.4%** (food 2.6%, non-food 7.8%), down from 5.5% in October (Ghana Statistical Service, released 2 Dec 2026; [Graphic](https://www.graphic.com.gh/business/business-news/ghanas-inflation-rate-eases-to-5-4-in-november-2026.html), [GNA](https://gna.org.gh/2026/12/inflation-eases-to-5-4-per-cent-in-november/)).
- But December 2022 inflation was **54.1%**, the highest in 22 years at the time (GSS; [Joy Online](https://www.myjoyonline.com/inflation-ends-2022-at-record-54-1-lending-rates-to-remain-high/), [GSS CPI Dec 2022 PDF](https://www.statsghana.gov.gh/gssmain/fileUpload/Price%20Indices/CPI%20December_2022_final.pdf)). A 5-to-10-year house plan should not assume today's low rate will last.
- The 91-day T-bill rate was **4.73%** at the 3 Dec 2026 auction, **below** inflation of 5.4% ([BoG auction results 2036](https://www.bog.gov.gh/wp-content/uploads/2026/12/Auctresults-2036.pdf), [Ghanamma](https://www.ghanamma.com/?p=333967)). Short-term cedi savings are losing value in real terms right now, which matters for where the house and car pots are held.
- **What to build:** every long goal stores the **cost in today's cedis** plus an **inflation assumption** that she can edit, with a default from the latest GSS figure and a "stress" scenario. Show the target in future cedis. For house and car goals, let her choose a **category inflation rate**: transport inflation was 14.4% in Nov 2026. For imported cars, add an option to set the target in **USD** and convert at the app's cedi rate. I found no official Ghana house price index, so the app should not claim one.

---

## 3. Ghana specifics

### Inflation and policy rate (latest)

| Item                        | Value                   | Date                           | Source                                                                                                                                                                                                                          |
| --------------------------- | ----------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Headline CPI inflation      | 5.4%                    | Nov 2026 (released 2 Dec 2026) | [Graphic](https://www.graphic.com.gh/business/business-news/ghanas-inflation-rate-eases-to-5-4-in-november-2026.html)                                                                                                           |
| Housing/utilities inflation | 9.7%                    | Nov 2026                       | [GNA](https://gna.org.gh/2026/12/inflation-eases-to-5-4-per-cent-in-november/)                                                                                                                                                  |
| Transport inflation         | 14.4%                   | Nov 2026                       | [GNA](https://gna.org.gh/2026/12/inflation-eases-to-5-4-per-cent-in-november/)                                                                                                                                                  |
| BoG monetary policy rate    | **11%** (cut from 14%)  | 18 Nov 2026, 133rd MPC         | [Graphic](https://www.graphic.com.gh/business/business-news/bank-of-ghana-cuts-monetary-policy-rate-to-11.html), [BoG press release PDF](https://www.bog.gov.gh/wp-content/uploads/2026/11/MPC-Press-Release-November-2026.pdf) |
| Average bank lending rate   | 15.8% (down from 22.2%) | cited at Nov 2026 MPC          | [Graphic](https://www.graphic.com.gh/business/business-news/bank-of-ghana-cuts-monetary-policy-rate-to-11.html)                                                                                                                 |
| Ghana Reference Rate        | 10.61%                  | Aug 2026                       | [Joy Online](https://myjoyonline.com/average-lending-rate-stood-at-15-9-as-of-august-2026)                                                                                                                                      |
| 91-day T-bill               | 4.73%                   | 3 Dec 2026 auction             | [BoG](https://www.bog.gov.gh/wp-content/uploads/2026/12/Auctresults-2036.pdf)                                                                                                                                                   |
| Next MPC meeting            | 18–20 Jan 2027          |                                | [Trading Economics / BoG via search](https://tradingeconomics.com/ghana/interest-rate/news/586596)                                                                                                                              |

The 2026 policy rate path: 15.5% in January, 14% in March, held at 14% in May, July and September, then 11% in November. BoG called the November move "a realignment, not a reduction", because market rates had already fallen below 14% ([AllAfrica Jan](https://allafrica.com/stories/202601290414.html), [AllAfrica Mar](https://allafrica.com/stories/202603200130.html), [Graphic Nov](https://www.graphic.com.gh/business/business-news/bank-of-ghana-cuts-monetary-policy-rate-to-11.html)).

### How people in Ghana typically get a house

1. **Buy land, then build in stages from savings.** This is the main route. A University of Ghana (ISSER) document puts self-build at about **90%** of annual housing supply ([ISSER](https://isser.ug.edu.gh/media/83/download)). LSE research finds that most households save to buy land and then build gradually, mainly because affordable housing finance is lacking. Problems include slow, opaque land registration and many unfinished buildings ([LSE policy brief: self-build housing in Ghana](https://www.lse.ac.uk/geography-and-environment/assets/documents/Policy-Brief-Self-Build-Housing-Ghana.pdf), [LSE working paper](https://www.lse.ac.uk/geography-and-environment/assets/documents/Working-Paper-Ghana-WP2-3-FINAL.pdf)). I only had the summaries; I did not check the 90% figure against its underlying data.
2. **Mortgage.** Rates in 2026:
   - **National Homeownership Fund (NHF), National Mortgage Scheme:** **8.4% fixed** in cedis (down from 13.5%), up to **20 years**, applied for through a participating bank. NHF example: net pay of GH¢2,500 a month qualifies for up to GH¢143,000, repaid at GH¢1,231.95 a month ([GNA, 13 Aug 2026](https://gna.org.gh/2026/08/nhf-to-resume-mortgage-lending-at-8-4-per-cent/)). The deposit requirement was not published in the sources I found.
   - **Republic Bank:** **18% fixed** for cedi mortgages (up to 20 years) and 11.5% for USD mortgages (up to 15 years). Republic says it has more than 38% of the mortgage market ([Joy Online, 18 Sep 2026](https://www.myjoyonline.com/republic-bank-targets-42-mortgage-market-share-by-2026-year-end/)). Its repayments are capped at 50% of income.
   - **Absa:** up to 90% financing on local-currency home loans (so at least a 10% deposit), with a 50% repayment cap. **Stanbic:** up to 80% financing (so a 20% deposit) and a minimum net salary of GH¢6,000 for its developer-construction loan. **CalBank:** minimum net income of GH¢3,000. **FNB:** a 100% purchase option for qualifying resident first-time buyers ([Yen, 2026](https://yen.com.gh/real-estate/309718-how-salary-qualify-a-house-a-bank-ghana-2026/)). This is a media summary, so confirm with each bank.
   - **GHL Bank:** I found no current published rate. Its known products are "Save-to-Own" (12 to 24 months of deposits, after which a mortgage is approved) and a land loan covering up to 80% of the land cost over up to 10 years at negotiated rates. These details are from undated or older articles ([Daily Guide](https://dailyguidenetwork.com/?p=197387), [Pulse](https://www.pulse.com.gh/news/business/ghana-home-loans-does-it-make-owning-house-in-ghana-easier/t31n4py)).
3. **Rent-to-own.** The NHF Rent-to-Own Scheme runs with asset managers, and its payment terms were made more flexible in August 2026. The NHF also planned an "EasyRent" low-interest rent-advance scheme before the end of 2026 ([Yen](https://yen.com.gh/real-estate/313964-ghanaians-rent-government-backed-houses-eventually-owners-how-apply/), [Modern Ghana](https://www.modernghana.com/news/1535655/national-housing-fund-to-launch-easyrent-scheme.amp)). There are also developer-and-bank packages, such as Cities & Habitats with Ecobank ([Joy Online](https://www.myjoyonline.com/cities-and-habitats-ecobank-launch-rent-to-own-boafo-home-ownership-package/)).
4. **Pension-backed mortgage (Tier 3):** see below.

**What this means for the app:** a "house" goal in Ghana is usually **several staged goals**, not one: land (plus documents and registration), foundation, walls to lintel, roofing, finishing. Or it is a **deposit goal** (10–20% plus fees) if she takes a mortgage. Build a goal template with stages, and a mortgage affordability check: maximum loan given her net pay, a 50% repayment cap, the rate and the term. The NHF's GH¢2,500 → GH¢143,000 example is a good test case.

### Buying a car

- Most deals are cash or bank/dealer auto finance. Published deposits and terms (media summaries; confirm with lenders): **Access Bank** 20% deposit on new cars, up to 60 months. **CalBank** 20% on new and 30% on used, up to 60 months. **Stanbic** up to 10% on new, 12–60 months (72 for some). **Fidelity** 0% deposit on new cars under GH¢500,000 and 10% on used, up to 7 years. **CFAO Auto Finance** and **Bank of Africa** 25% deposit, up to 60 months ([Yen: car loans list](https://yen.com.gh/ghana/306487-list-banks-companies-offering-car-loans-ghana/), [Yen: 20% deposit](https://yen.com.gh/ghana/312780-how-ghanaians-acquire-a-brand-car-20-payment-pay-5-years/), [Yen: instalments](https://yen.com.gh/ghana/313859-how-ghanaians-buy-cars-pay-instalments-deposits-requirements-explained/)).
- I found **no 2026 car-loan interest rate table**. The best benchmarks are the average lending rate (15.8%, Nov 2026) and BoG's monthly bank APR tables ([BoG May 2026 APR](https://www.bog.gov.gh/wp-content/uploads/2026/07/MAY-APR-2026.pdf)). In May 2026, household loan APRs ran from 5.03% (OmniBSIC) to as high as 39% ([Joy Online](https://www.myjoyonline.com/omnibsic-bank-offers-lowest-household-loan-rate-in-may-bog-apr-data/)).
- **What to build:** a car goal with a "cash vs loan" toggle. The loan path saves a deposit (10–30%) **plus** the first-year costs (insurance, registration, roadworthy). The app then shows the total interest at a rate she enters, next to the cash path.

### Tier 3 voluntary pensions

- Contributions to a licensed Tier 3 scheme get tax relief of up to **16.5%** of monthly income, combined with other qualifying contributions, under section 112 of the National Pensions Act 2008 (Act 766). Relief only applies if the trustee is licensed ([TaxLawGH](https://www.taxlawgh.com/ghana-pensions-retirement-tax), [GhanaWeb](https://mobile.ghanaweb.com/GhanaHomePage/business/Here-is-why-Tier-3-pension-contributions-are-a-saviour-to-your-retirement-1780940)).
- **Early withdrawal:** for formal-sector workers, withdrawals before retirement and before **10 years** are taxed under s.112(5) of Act 766 ([TaxLawGH](https://www.taxlawgh.com/ghana-pensions-retirement-tax)). Media put the rate at up to **15%** ([Joy Online](https://www.myjoyonline.com/pensioners-condemn-controversial-tax-on-voluntary-pension-funds/)). Sources disagree on the details, so confirm with the NPRA or a licensed trustee before the app states the rule.
- **Housing:** Tier 3 savings can secure a mortgage, pay a deposit or reduce a mortgage balance, and qualifying withdrawals for a primary-residence mortgage can be tax-exempt. Republic Bank's pension-backed mortgage needs at least 2 years of Tier 3 contributions, finances up to 100% of the price and runs up to 20 years ([Yen, 15 Oct 2026](https://yen.com.gh/real-estate/313830-ghanaians-pension-contributions-buy-a-house-how-works/), [Joy Online: Republic pension-backed mortgage](https://www.myjoyonline.com/republic-bank-pension-backed-mortgage-launched/), [Meqasa](https://blog.meqasa.com/how-to-obtain-a-mortgage-facility-using-tier-three-pension-contribution/)).
- **What to build:** treat Tier 3 as a **long-term pot that can also back the house goal**. Show the yearly tax relief (contribution × her marginal PAYE rate, up to the 16.5% cap) and a "years contributed" counter, which matters for both the 10-year rule and the 2-year Republic Bank condition. Put a "check with your trustee" note on all withdrawal rules.

---

## 4. Tracking progress: what motivates people

- **Visible progress and the goal-gradient effect.** People speed up as they near a goal. In Kivetz, Urminsky and Zheng's 2006 coffee-card experiments, customers bought faster as they got close to the reward, and a card that showed some progress already made bought faster still ([Columbia Business School](https://business.columbia.edu/insights/chazen-global-insights/goal-gradient-hypothesis-resurrected-purchase-acceleration)). The evidence comes from loyalty programmes; applying it to saving is a reasonable inference, not a tested result.
- **Small, early wins.** A CFPB-hosted paper on "small victories" and the CFPB's own savings-goal worksheet both recommend tracking progress visibly ([CFPB small victories paper](https://files.consumerfinance.gov/f/documents/P2_-_ABrown_-_small_victories_paper_R2_for_distribution.pdf), [CFPB: visualizing a savings goal](https://www.consumerfinance.gov/practitioner-resources/youth-financial-education/teach/activities/visualizing-savings-goal/)). A field study of a gamified savings app found participants were more likely to reach their savings goal than a control group ([City, University of London report](https://openaccess.city.ac.uk/id/eprint/26272/1/TFI-Final-Tech-Report-Gamification_Can_Help_Consumers_Reach_Their_Saving_Goals.pdf)).
- **Emergency cushion → well-being.** See Vanguard above: the first $2,000 gave the biggest well-being boost, more than 3 to 6 months did. So **"months of expenses covered"** is worth showing prominently, and the **first milestone** deserves celebration.
- **Projection lines.** Monarch shows a dotted projected path and an on-track, ahead or at-risk status for each goal ([Monarch Goals 3.0](https://help.monarch.com/hc/en-us/articles/44373110771860-Introducing-Goals-3-0)).
- **Net worth over time and savings rate** are standard in Monarch and Copilot-style apps. I found **no strong study** showing that net-worth charts in particular change behaviour, so treat them as context rather than the main motivator.
- **What to show, in this order:** (1) emergency fund in months covered, with milestones; (2) each goal's progress bar and on-track or behind status, with the projected finish date; (3) monthly savings rate, meaning saved and invested ÷ take-home pay, including client income in a separate line; (4) net worth by month, in cedis and also adjusted for inflation, since nominal growth can be misleading in Ghana.

---

## 5. Personal finance with Claude and other LLMs (2025–2026)

### Notable products and projects

- **Personal Finance in Claude** (Anthropic, announced 5 Nov 2026, US beta). It links bank accounts through Plaid with **read-only** access. It totals spending by category, flags duplicate charges, fees and rising bills, **projects upcoming payments and what will be left before payday**, and builds charts and due-date calendars. It "isn't designed to give investment advice", "can make mistakes", and its chats are not used for training ([Claude blog](https://claude.com/blog/introducing-personal-finance-in-claude)).
- **Rocket Money "Rowan"**, a text-message money agent built on Claude. A Haiku classifier sends each request to a single-purpose sub-agent. Its tasks include cancelling subscriptions (the routine steps run as fixed code), negotiating bills, automating savings and confirming whether an action actually happened. Quote: "Our bar for accuracy needs to be 100%." This is a vendor case study ([Claude customer story](https://claude.com/customers/rocket-money)).
- **Copilot Money's Money Assistant** (Oct 2026) can recategorise transactions, edit budgets and match refunds ([9to5Mac](https://9to5mac.com/2026/10/27/copilot-money-gets-even-better-with-new-ai-powered-money-assistant/)). **Monarch AI**: an assistant, AI insights and a weekly recap; AI categorisation is always on ([Monarch help: AI in Monarch](https://help.monarch.com/hc/en-us/articles/37526856682260-AI-in-Monarch)).
- **Open source:**
  - **actual-ai** categorises uncategorised Actual Budget transactions with OpenAI, Anthropic, Ollama and other models, and runs in dry-run mode by default ([GitHub](https://github.com/sakowicz/actual-ai)).
  - **actual-categorizer** does the same with local Llama models only ([GitHub](https://github.com/annis-souames/actual-categorizer)).
  - **MCP servers** connect Claude to Actual Budget ([s-stefanov/actual-mcp](https://mcpservers.org/servers/s-stefanov/actual-mcp)), YNAB ([calebl/ynab-mcp-server](https://github.com/calebl/ynab-mcp-server)), which keeps the token away from the model, and Firefly III ([Firefly third-party apps](https://docs.firefly-iii.org/references/firefly-iii/third-parties/apps/)).
  - **Fiduciary** is a local-first advisor built on the Plaid CLI, SQLite and Claude Code skills ([ecosyste.ms](https://awesome.ecosyste.ms/projects/github.com%2Fweklund%2Ffiduciary)).

### How accurate is LLM money advice?

- An academic benchmark found GPT-4o and Claude 3.5 Sonnet answered more than **74%** of personal-finance questions correctly, with harder, complex questions doing worse ([arXiv 2412.19784](https://arxiv.org/html/2412.19784v4)).
- In a UK Which? test of 15 questions, accuracy ran from 58% to 67% ([Which?](https://www.which.co.uk/news/article/can-ai-answer-your-money-questions-akgpv9t0o1cn)).
- A vendor benchmark (Saturn, 17 models) found an average of about 43%, falling to about 12% on multi-step tax and precise-figure questions. This is secondary coverage of a vendor's own test ([Tom's Guide](https://www.tomsguide.com/ai/ai-could-be-costing-you-money-new-study-finds-chatbots-get-most-financial-questions-wrong), [OECD AI incident](https://oecd.ai/en/incidents/2026-09-19-6fe9)).
- A University of Georgia study found chatbot advice changed with the user's race and gender; for example, some models recommended bigger emergency funds for women and African American personas ([UGA](https://news.uga.edu/?p=114423)).

### Useful vs gimmick (my judgement from the sources above)

**Useful:**

- Categorising messy transactions (MoMo and bank SMS text), with the user confirming.
- Explaining the month: "where did my money go", "what changed since last month".
- Spotting problems: duplicate charges, rising bills, fast-draining prepaid units.
- Forecasting "what's left before payday".
- Turning a plain-English goal ("a car by 2028") into a structured goal for her to edit.

These work because the **numbers come from the app's own data and calculations**, and the LLM only explains or classifies.

**Gimmick or risky:**

- Letting the model do the maths for tax, Tier 3 or mortgage figures (the accuracy studies show this is weakest).
- Product picks with no sources.
- Chatty assistants that can't take actions.
- Anything that moves money.

Claude's own product is read-only and avoids investment advice. Rowan uses fixed code for routine steps.

**For her monthly AI brief:**

- Calculate every figure in code first and pass it to the model. Tell the model to quote those figures and not to compute new ones.
- Cite the date of each rate (BoG, GSS, T-bills).
- Name only SEC-, NPRA- or BoG-licensed providers from a list the app maintains.
- Label the brief as AI-generated and not financial advice.
- Keep model output fixed in structure: what changed, what's on or off track, and one or two actions.

---

## What to build next (priority order)

1. **Bills and utilities module.** Bills are fixed, variable postpaid, prepaid top-up or periodic (rent). They have due dates or top-up rhythms, a calendar, paid/unpaid status, and an alert when a prepaid envelope (ECG, data, airtime) runs well over its average. This is where her "zero to higher" starts.
2. **Sinking funds for true expenses, starting with yearly rent.** Use YNAB-style targets: (target − saved) ÷ months to the due date. Rent can be paid every 6, 12 or 24 months.
3. **Zero-based payday allocation with savings first.** Payday must assign every cedi in this order: savings and pots, then bills and sinking funds, then spending. Show a checklist of transfers to make, plus a 50/30/20 health check.
4. **Emergency fund shown in months covered.** Milestones go from a starter amount to 3 months to 6 months of core expenses, sized on salary only.
5. **Goal engine with inflation and a growth toggle.** Store the cost in today's cedis, an editable inflation rate (default the latest GSS figure, with category or USD options for cars), and an optional return. It solves for "monthly amount" or "finish date" and shows on track, behind or ahead. Goals are ordered so leftover money flows down the list.
6. **Ghana house and car goal templates.** The house template has land, then build stages, a mortgage deposit path and an affordability check (NHF 8.4% and bank rates the user can edit, 50% repayment cap). The car template compares cash with a loan (10–30% deposit and first-year costs).
7. **Progress dashboard.** Show months covered, goal progress with projected dates, savings rate (salary and client income shown apart) and net worth in both nominal and inflation-adjusted cedis.
8. **Monthly AI brief with grounded figures.** Code computes the numbers; the LLM explains them, cites dated BoG/GSS/T-bill rates, suggests only licensed providers from a maintained list, flags anomalies such as tariff changes and fast-draining units, and is labelled as AI and not advice. Add Tier 3 tax-relief maths and a years-contributed counter here.
