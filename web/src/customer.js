// customer.config as the page sees it (GET /api/auth/config -> customer): a name, tagline, default vertical, renamed people and nouns.
// Story text keeps its {{cast}} tokens; these overrides are applied when it is shown.
import { useCallback } from "react";
import { AIRLINE } from "./brand/airlineBrand.js";
import { useSession } from "./session";

export const DEFAULT_CUSTOMER = { name: `${AIRLINE.name} · Privilege demo LAB`, tagline: "Policy on every flight", vertical: AIRLINE.vertical, cast: {}, vocabulary: {}, warnings: [] };

/** The name for the header and tab title. The airline brand in the default name belongs to the generic pack's airline Story: under any other
 *  pack (the utility pack's power-company story) the default is the lab's own neutral name. A name the customer config sets always wins. */
export const NEUTRAL_NAME = "Privilege demo LAB";
export const headerName = (customer, packId) => (customer.name === DEFAULT_CUSTOMER.name && packId && packId !== "generic" ? NEUTRAL_NAME : customer.name);

export function useCustomer() {
  const { config } = useSession();
  return { ...DEFAULT_CUSTOMER, ...(config?.customer ?? {}) };
}
/** A person's display name: the customer's renamed cast member if there is one, else the app's own name. */
export function useCastName() {
  const { cast } = useCustomer();
  return useCallback((id, fallback) => cast?.[id] ?? fallback, [cast]);
}
/** A vertical with the customer's vocabulary laid over it. */
export const withVocabulary = (vertical, vocabulary) => (vocabulary && Object.keys(vocabulary).length ? { ...vertical, vocab: { ...vertical.vocab, ...vocabulary } } : vertical);
