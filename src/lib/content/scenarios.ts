/**
 * Bonus scenario cards, one bank per course.
 *
 * Twice a week (see the schedule in lib/domain/scenarios.ts) each enrolled
 * course deals the learner one scenario card: a real moment from the job, a
 * quick judgement call and a small bonus for getting it right first time.
 *
 * The onboarding bank recycles the journey's weekly scenario checks
 * (`allOnboardScenarios`), so the weekly content stays the single source of
 * truth for what those scenarios say.
 */

import { allOnboardScenarios } from "./onboard-course.ts";

export interface ScenarioCardContent {
  /** Stable key recorded on the attempt row; never reuse a key for new wording. */
  id: string;
  prompt: string;
  options: string[];
  /** Index of the best answer in `options`. */
  correct: number;
  /** Feedback shown after answering — why this is the best call. */
  feedback: string;
}

const FORWARD_SCENARIOS: ScenarioCardContent[] = [
  {
    id: "forward-shelf-space-claimed",
    prompt:
      "You arrive at a store and a competitor's stock has been pushed into your agreed shelf space. What do you do first?",
    options: [
      "Push their stock back yourself and say nothing",
      "Photograph the shelf, check the planogram, and agree the fix with the store manager",
      "Take the competitor's products off the shelf and put them in the back room",
    ],
    correct: 1,
    feedback:
      "Record the evidence and agree the fix with the store manager — moving another brand's stock yourself can damage the relationship.",
  },
  {
    id: "forward-labels-facing-away",
    prompt:
      "A shelf looks tidy, but the products sit at the back edge with their labels facing away. What is the problem?",
    options: [
      "Nothing — the products are still visible",
      "Shoppers cannot read the labels and may walk past — front and face the range",
      "The shelf only needs a quick dust",
    ],
    correct: 1,
    feedback:
      "Fronting and facing means the product sits at the front edge with its label facing the shopper, so it is easy to see and pick.",
  },
  {
    id: "forward-promo-still-out-back",
    prompt:
      "A promotion is live this week, but the promotional packs are still in the stockroom. What should you do?",
    options: [
      "Sell the old stock first and leave the promotion until next week",
      "Bring the promotional packs out, check the shelf-edge labels match the offer, and tidy the display",
      "Wait for head office to call the store",
    ],
    correct: 1,
    feedback:
      "A live promotion has to be on the shelf at the right price with the right labels — bring the packs out and check the shelf-edge labels.",
  },
  {
    id: "forward-past-best-before",
    prompt:
      "You find a pack of our product past its best-before date on the shelf. What do you do?",
    options: [
      "Leave it — it only went out of date today",
      "Remove it from the shelf, record it, and replace it with fresh stock from the back",
      "Turn it round so the date is hidden",
    ],
    correct: 1,
    feedback:
      "Remove out-of-date stock straight away, record it, and rotate fresh stock forward so shoppers always find the freshest packs.",
  },
  {
    id: "forward-no-space-for-display",
    prompt:
      "A store manager says they have no space for your new display. What is the best approach?",
    options: [
      "Put the display up anyway while they are busy",
      "Ask what space is available, show the sales data for the display, and agree a spot together",
      "Report the manager to head office",
    ],
    correct: 1,
    feedback:
      "Agreeing a spot together with the sales data works better than forcing it — the store team has to live with the display after you leave.",
  },
  {
    id: "forward-short-delivery",
    prompt:
      "A delivery arrives but your order is two cases short. What should you do?",
    options: [
      "Sign for it and say nothing",
      "Note the shortfall on the delivery paperwork, tell the store manager, and report it to your supervisor",
      "Refuse the whole delivery",
    ],
    correct: 1,
    feedback:
      "Record the shortfall on the paperwork and tell both the store manager and your supervisor — an unrecorded shortage is stock you cannot recover.",
  },
];

const REWIND_SCENARIOS: ScenarioCardContent[] = [
  {
    id: "rewind-torn-vest",
    prompt:
      "Your hi-vis vest is torn across the shoulder at the start of your shift. What do you do?",
    options: [
      "Wear it anyway — it still has the reflective strips",
      "Tell your supervisor and get a replacement vest before starting work",
      "Borrow a colleague's spare and say nothing",
    ],
    correct: 1,
    feedback:
      "Damaged hi-vis may not be seen properly. Tell your supervisor and replace it before you start work.",
  },
  {
    id: "rewind-spill-in-aisle",
    prompt:
      "You see a spill across the main aisle where forklifts pass. What is the first thing you do?",
    options: [
      "Step around it and keep working",
      "Guard the area, report it, and clean it up or call the team responsible",
      "Mop it at the end of your shift",
    ],
    correct: 1,
    feedback:
      "Make the area safe first, then report it and get it cleaned — a spill in a forklift aisle can cause a serious incident in seconds.",
  },
  {
    id: "rewind-fire-alarm",
    prompt:
      "The fire alarm sounds while you are far from your usual exit. What should you do?",
    options: [
      "Take your usual route to the far exit",
      "Leave by the nearest safe exit, go to the assembly point, and wait to be counted",
      "Finish the task in your hands first",
    ],
    correct: 1,
    feedback:
      "Use the nearest safe exit, go straight to the assembly point, and stay there until someone has counted everyone.",
  },
  {
    id: "rewind-near-miss",
    prompt: "A pallet collapsed but nobody was hurt. What do you do?",
    options: [
      "Nothing — nobody was hurt",
      "Report it as a near-miss so the cause can be fixed before someone is hurt",
      "Rebuild the pallet yourself and move on",
    ],
    correct: 1,
    feedback:
      "Report near-misses. They show where the next real injury would come from, and reporting them is how the cause gets fixed.",
  },
  {
    id: "rewind-untrained-equipment",
    prompt:
      "You are asked to use a piece of equipment you have not been trained on. What is the right answer?",
    options: [
      "Use it carefully if someone shows you quickly",
      "Say you are not trained and ask for a trained colleague or training first",
      "Try it and learn as you go",
    ],
    correct: 1,
    feedback:
      "Never use equipment you are not trained on. Say so, and ask for a trained colleague or the training before you touch it.",
  },
  {
    id: "rewind-gloves-off",
    prompt:
      "A colleague asks you to take off your safety gloves because the task is quicker without them. What do you do?",
    options: [
      "Take them off so the job goes faster",
      "Keep the right gloves on for the task and explain why",
      "Take them off, then put them back on for the next task",
    ],
    correct: 1,
    feedback:
      "Keep the right gloves on for the task and explain why — speed is never worth a hand injury.",
  },
];

const SPRINT_SCENARIOS: ScenarioCardContent[] = [
  {
    id: "sprint-pharmacist-why-stock",
    prompt:
      "A pharmacist asks: 'Customers keep asking for regular paracetamol. Why should I stock Relivon Rapid 650?' What is the best answer?",
    options: [
      "It is cheaper than everything else on the shelf",
      "It dissolves in about 30 seconds, comes in three pack sizes, and is the best value at 650 mg",
      "It is the same as any other paracetamol",
    ],
    correct: 1,
    feedback:
      "Lead with what makes it different: dissolves in about 30 seconds, three packs for different shoppers, and the best value at 650 mg.",
  },
  {
    id: "sprint-cannot-find-shelf",
    prompt:
      "A shopper cannot find Relivon Rapid 650 on the shelf. What do you do?",
    options: [
      "Bring them a pack from the stockroom and check the shelf display is in the right place with POSM visible",
      "Tell them to ask the pharmacist",
      "Point to the pain relief aisle and walk away",
    ],
    correct: 0,
    feedback:
      "Serve the shopper first, then fix the shelf so the next one finds it without help — check the display position and POSM.",
  },
  {
    id: "sprint-competitor-price",
    prompt:
      "A customer compares the orange 20-tablet tube with Competitor B at AED 10.99. Which message is right?",
    options: [
      "Relivon Rapid 650 is the best value — the lowest price, 650 mg strength and two flavours",
      "Competitor B is better because it is also orange",
      "Price does not matter for pain relief",
    ],
    correct: 0,
    feedback:
      "Best value is the message: the lowest price of the four, 650 mg strength and two flavours to choose from.",
  },
  {
    id: "sprint-carton-out-of-stock",
    prompt:
      "The 10-tablet lemon carton is out of stock. What is the best response?",
    options: [
      "Tell the customer we do not have it",
      "Offer the 20-tablet lemon or orange tube and explain the price per tablet",
      "Offer a competitor product instead",
    ],
    correct: 1,
    feedback:
      "Offer the other packs and explain the value per tablet — the shopper still leaves with Relivon Rapid 650.",
  },
  {
    id: "sprint-display-missing",
    prompt:
      "The launch display is missing from a pharmacy. What should you do?",
    options: [
      "Leave it — the pharmacist knows where the product is",
      "Set up the display with the POSM where shoppers see it first, and report the missing stock",
      "Put the product by the till instead",
    ],
    correct: 1,
    feedback:
      "Set the display up where shoppers notice it, with the POSM in place, and report what is missing so the stock can be replaced.",
  },
  {
    id: "sprint-child-question",
    prompt:
      "A customer asks whether Relivon Rapid 650 is suitable for a child. What should you do?",
    options: [
      "Say yes — it is just paracetamol",
      "Say you are not sure and take them to the pharmacist for advice",
      "Show them the pack and tell them to read the label later",
    ],
    correct: 1,
    feedback:
      "Never guess on who a medicine is suitable for — take the customer to the pharmacist for advice.",
  },
];

const ONBOARD_SCENARIOS: ScenarioCardContent[] = allOnboardScenarios().map(
  (entry, index) => ({
    id: `onboard-${index + 1}`,
    prompt: entry.scenario.prompt,
    options: entry.scenario.options,
    correct: entry.scenario.correct,
    feedback: entry.scenario.feedback,
  }),
);

/** Scenario banks keyed by programme name, normalised to lower case. */
const SCENARIOS_BY_COURSE: Record<string, ScenarioCardContent[]> = {
  "essentials of merchandising": FORWARD_SCENARIOS,
  "warehouse safety & ppe": REWIND_SCENARIOS,
  "hospitality onboarding": ONBOARD_SCENARIOS,
  "pharma sales launch": SPRINT_SCENARIOS,
};

/** The scenario bank for a course, or an empty list when the course has none. */
export function scenariosForCourse(
  programmeName: string | null | undefined,
): ScenarioCardContent[] {
  if (!programmeName) return [];
  return SCENARIOS_BY_COURSE[programmeName.trim().toLowerCase()] ?? [];
}
