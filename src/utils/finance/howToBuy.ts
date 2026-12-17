// How to buy each kind of investment the payday brief suggests. Written by
// hand from the official pages named in each route (the banks', Bank of
// Ghana's, the Central Securities Depository's and SEC Ghana's), with the day
// each was read. What a page doesn't say is left out, never filled in from
// memory or third-party sites. The AI never writes these steps.

import type { BriefOption, Institution, InvestmentKind } from "@/types/finance";

export const KIND_LABELS: Record<InvestmentKind, string> = {
  tbill: "Treasury bills",
  fixed_deposit: "Fixed deposits",
  money_market: "Money market funds",
  bond: "Bonds",
  unit_trust: "Unit trusts",
  mutual_fund: "Mutual funds",
  shares: "Shares",
};

/** The kinds a bank sells to its own customers. */
export type BankKind = "tbill" | "bond" | "fixed_deposit";
const BANK_KINDS: InvestmentKind[] = ["tbill", "bond", "fixed_deposit"];

export interface BuyRoute {
  title: string;
  steps: string[];
  bring?: string[];
  /** A published minimum, only when `sourceUrl` states it. */
  floorGhs?: number;
  sourceUrl: string;
  /**
   * The day `sourceUrl` was read. Absent only on a route that points to the
   * provider's own site instead of written steps.
   */
  checkedOn?: string;
}

const CHECKED = "2026-12-17";
const CSD_SERVICES = "https://csd.com.gh/services/";
const SEC_FAQ = "https://sec.gov.gh/frequently-asked-questions/";
const SEC_LICENSEES = "https://licensees.sec.gov.gh/";

const throughCsd = (what: string): BuyRoute => ({
  title: "Through any bank or broker",
  steps: [
    "Open a securities account with the Central Securities Depository (CSD) through one of its Depository Participants: a bank or broker the CSD has admitted.",
    `Ask them to buy the ${what} for you.`,
  ],
  sourceUrl: CSD_SERVICES,
  checkedOn: CHECKED,
});

const throughFundManager = (unit: "units" | "shares"): BuyRoute => ({
  title: "Through the fund manager",
  steps: [
    `Check the manager is on SEC Ghana's list of licensed fund managers (${SEC_LICENSEES}).`,
    `Go to the fund manager and buy ${unit} at the fund's selling price that day.`,
    `To take money out, sell your ${unit} back to the manager at the fund's buying price that day.`,
  ],
  sourceUrl: SEC_FAQ,
  checkedOn: CHECKED,
});

export const HOW_TO_BUY: Record<InvestmentKind, { about: string; general?: BuyRoute }> = {
  tbill: {
    about:
      "Treasury bills are Government of Ghana securities for 91, 182 or 364 days. Bank of Ghana sells them at auction; you buy through a bank or broker, not at Bank of Ghana.",
    general: {
      ...throughCsd("Treasury bill"),
      steps: [
        ...throughCsd("Treasury bill").steps,
        "Government bills and notes are auctioned on Fridays.",
      ],
    },
  },
  bond: {
    about:
      "Government bonds run for years. Bank of Ghana sells them at auction like Treasury bills; you buy through a bank or broker.",
    general: throughCsd("bond"),
  },
  fixed_deposit: {
    about:
      "A fixed deposit keeps your money at one bank for a set term at that bank's rate. You open it with the bank itself.",
  },
  money_market: {
    about:
      "A money market fund is a unit trust or mutual fund run by an SEC-licensed fund manager. You buy into it with the manager.",
    general: throughFundManager("units"),
  },
  unit_trust: {
    about:
      "A unit trust is run by a fund manager licensed by SEC Ghana. You buy units from the manager.",
    general: throughFundManager("units"),
  },
  mutual_fund: {
    about:
      "A mutual fund is run by a fund manager licensed by SEC Ghana. You buy its shares from the manager.",
    general: throughFundManager("shares"),
  },
  shares: {
    about: "Shares on the Ghana Stock Exchange are bought through a licensed broker-dealer.",
    general: {
      title: "Through a licensed broker-dealer",
      steps: [
        `Pick a broker-dealer on SEC Ghana's list of licensed broker-dealers (${SEC_LICENSEES}).`,
        "Ask the broker-dealer to buy the shares for you on a trading day.",
      ],
      sourceUrl: SEC_FAQ,
      checkedOn: CHECKED,
    },
  },
};

const ABSA_TBILL_TERMS =
  "https://www.absa.com.gh/content/dam/ghana/absa/pdf/terms-and-conditions/t-bills-terms-and-conditions.pdf";
const ABSA_FD_FORM =
  "https://www.absa.com.gh/content/dam/ghana/absa/pdf/application-forms/fixed-deposit-investment-application-form.pdf";
const ABSA_BRING = ["A valid photo ID, the Ghana Card", "One passport-size photograph"];

/** Steps at a named bank, by institution id. A bank not here has no written steps yet. */
export const BANK_ROUTES: Record<string, Partial<Record<BankKind, BuyRoute>>> = {
  "bog-absa-bank-ghana-ltd": {
    tbill: {
      title: "Through Absa Bank Ghana LTD",
      steps: [
        "Fill in Absa's Treasury Bills and Bonds application form.",
        "Absa tells you the rate for each term. You don't put in a rate of your own.",
        "For more than GH₵ 100,000, you can ask a branch official about secondary market options.",
        "If the government sells less than was bid for, Absa may take only part of your amount from your account, or none.",
        "The Central Securities Depository charges for rediscounts, statements and transfers.",
      ],
      bring: ABSA_BRING,
      sourceUrl: ABSA_TBILL_TERMS,
      checkedOn: CHECKED,
    },
    bond: {
      title: "Through Absa Bank Ghana LTD",
      steps: [
        "Fill in Absa's Treasury Bills and Bonds application form.",
        "Notes and bonds are no longer sold at par, so the amount taken from your account will be slightly higher than the amount you ask for.",
        "The Central Securities Depository charges for rediscounts, statements and transfers.",
      ],
      bring: ABSA_BRING,
      sourceUrl: ABSA_TBILL_TERMS,
      checkedOn: CHECKED,
    },
    fixed_deposit: {
      title: "At Absa Bank Ghana LTD",
      steps: [
        "Fill in Absa's Investment Application Form, tick Fixed deposits, and give the amount and the Absa account to take it from.",
        "Choose 3 months, 6 months or 1 year.",
        "Choose what happens at the end: stop, roll over the amount and pay the interest to your account, or roll over both. Roll-overs are for 3 and 6 months only, at Absa's rate on the day.",
        "Interest is paid at the end of the term.",
        "Taking it out within a month earns no interest. After a month, half of the interest earned so far applies.",
      ],
      sourceUrl: ABSA_FD_FORM,
      checkedOn: CHECKED,
    },
  },
};

const isBankKind = (kind: InvestmentKind): kind is BankKind => BANK_KINDS.includes(kind);

/** The seed entry for Government of Ghana bills and bonds sold at auction. */
const TREASURY_ID = "bog-treasury";

export interface Guide {
  about: string;
  /** Any bank can buy it for her, so her banks' steps apply. */
  viaBanks: boolean;
  mine: { bank: Institution; route: BuyRoute | null }[];
  general: BuyRoute;
}

/**
 * How to buy an option: her banks first, in her order, for what any bank
 * buys at the government auction (Treasury bills and bonds); for a fixed
 * deposit, only the bank that offers it. A bill or bond from anyone but the
 * Treasury is that provider's own product, such as a fixed income fund, so it
 * points to the provider. `myBanks` is already resolved and in her order.
 */
export function routesFor(
  option: Pick<BriefOption, "kind" | "institutionId" | "institutionName" | "providerUrl">,
  myBanks: Institution[],
): Guide {
  const { kind, institutionName: name } = option;
  const { about } = HOW_TO_BUY[kind];
  if (kind === "fixed_deposit") {
    const own = myBanks.find((b) => b.id === option.institutionId);
    const atBank: BuyRoute = {
      title: `At ${name}`,
      steps: [
        `Fixed deposits are opened with the bank itself. Ask ${name} for its fixed deposit form, its terms and its current rate.`,
      ],
      sourceUrl: option.providerUrl,
    };
    // One of her banks with no written steps still gets the way to its own site.
    const route = BANK_ROUTES[option.institutionId]?.fixed_deposit ?? atBank;
    return { about, viaBanks: false, mine: own ? [{ bank: own, route }] : [], general: atBank };
  }
  if (isBankKind(kind) && option.institutionId !== TREASURY_ID) {
    return {
      about: `This is ${name}'s own product, not a Government of Ghana ${kind === "tbill" ? "Treasury bill" : "bond"}.`,
      viaBanks: false,
      mine: [],
      general: {
        title: `Through ${name}`,
        steps: [`Ask ${name} for the product's terms, how to buy in and how to take money out.`],
        sourceUrl: option.providerUrl,
      },
    };
  }
  const general = HOW_TO_BUY[kind].general as BuyRoute;
  if (!isBankKind(kind)) return { about, viaBanks: false, mine: [], general };
  return {
    about,
    viaBanks: true,
    mine: myBanks.map((bank) => ({ bank, route: BANK_ROUTES[bank.id]?.[kind] ?? null })),
    general,
  };
}

const DAY_MS = 86_400_000;

/** Steps read more than `days` ago may have changed. */
export function isStale(checkedOn: string, today: string, days = 180): boolean {
  const age = (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${checkedOn}T00:00:00Z`)) / DAY_MS;
  return age > days;
}
