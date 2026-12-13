// Stavový automat zakázky (docs/pipeline.md). Jediné místo, kde jsou definované povolené přechody.
export const STATES = [
  'NEW_LEAD', 'BRIEFING', 'QUOTE_DRAFT', 'QUOTE_SENT', 'ACCEPTED', 'DEPOSIT_INVOICED', 'DEPOSIT_PAID',
  'DESIGN', 'DESIGN_REVIEW', 'BUILD', 'QA', 'CLIENT_REVIEW', 'LAUNCHED', 'FINAL_INVOICED', 'PAID',
  'REVIEW_REQUESTED', 'SUPPORT', 'CLOSED', 'ON_HOLD', 'CHANGE_REQUEST', 'CANCELLED', 'DISPUTE'
] as const;
export type State = (typeof STATES)[number];

const T: Record<State, State[]> = {
  NEW_LEAD: ['BRIEFING', 'CANCELLED'],
  BRIEFING: ['QUOTE_DRAFT', 'ON_HOLD', 'CANCELLED'],
  QUOTE_DRAFT: ['QUOTE_SENT', 'BRIEFING', 'CANCELLED'],          // QUOTE_SENT jen po G1
  QUOTE_SENT: ['ACCEPTED', 'QUOTE_DRAFT', 'CANCELLED'],
  ACCEPTED: ['DEPOSIT_INVOICED'],
  DEPOSIT_INVOICED: ['DEPOSIT_PAID', 'DISPUTE', 'CANCELLED'],
  DEPOSIT_PAID: ['DESIGN'],
  DESIGN: ['DESIGN_REVIEW'],
  DESIGN_REVIEW: ['DESIGN', 'BUILD', 'ON_HOLD', 'CHANGE_REQUEST'],
  BUILD: ['QA'],
  QA: ['BUILD', 'CLIENT_REVIEW'],
  CLIENT_REVIEW: ['BUILD', 'LAUNCHED', 'ON_HOLD', 'CHANGE_REQUEST'], // LAUNCHED jen po G2
  LAUNCHED: ['FINAL_INVOICED'],
  FINAL_INVOICED: ['PAID', 'DISPUTE'],
  PAID: ['REVIEW_REQUESTED'],
  REVIEW_REQUESTED: ['SUPPORT', 'CLOSED'],
  SUPPORT: ['CLOSED', 'CHANGE_REQUEST'],
  CLOSED: [],
  ON_HOLD: ['BRIEFING', 'DESIGN', 'BUILD', 'CLIENT_REVIEW', 'CANCELLED'],
  CHANGE_REQUEST: ['DESIGN', 'BUILD', 'SUPPORT', 'QUOTE_DRAFT'],    // vždy přes G3
  CANCELLED: [],
  DISPUTE: ['DEPOSIT_PAID', 'PAID', 'CANCELLED']                     // vždy přes G4
};

/** Přechody, které vyžadují rozhodnutou bránu. */
export const GATED: Partial<Record<State, 'G1' | 'G2' | 'G3' | 'G4'>> = {
  QUOTE_SENT: 'G1',
  LAUNCHED: 'G2',
  CHANGE_REQUEST: 'G3',
  DISPUTE: 'G4'
};

export function canTransition(from: State, to: State): boolean {
  return T[from]?.includes(to) ?? false;
}

/** Stavy, ve kterých má zakázku zpracovat agent (ne klient ani Dave). */
export const AGENT_STATES: State[] = ['NEW_LEAD', 'BRIEFING', 'QUOTE_DRAFT', 'ACCEPTED', 'DEPOSIT_PAID', 'DESIGN', 'BUILD', 'QA', 'LAUNCHED', 'PAID'];
