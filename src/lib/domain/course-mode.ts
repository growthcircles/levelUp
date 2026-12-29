/**
 * LevelUp Forward vs Rewind modes.
 *
 * - "forward": learner learns the topic entirely afresh (baseline pre-course check,
 *   only the first topic is unlocked until clicked).
 * - "rewind": learner has attended a training programme / reinforcement and uses the
 *   app as a learning refresh. All topics are reachable, and the framing references
 *   prior training ("you've already covered this").
 *
 * The admin chooses the mode when creating the course/cohort via the backend.
 * From the learner's view, all courses appear the same on the home picker; the difference
 * only shows once inside the course.
 */

export type CourseMode = "forward" | "rewind";

/** Topic introductions for the "forward" (afresh) mode. */
export const LESSON_INTROS_FORWARD: Record<string, string> = {
  "Protecting Our Shelf Space":
    "Our products compete with many other brands for space on supermarket shelves. In this topic, we'll learn why our shelf space matters, how to check that we're getting our agreed space, and what to do if another brand takes up some of our space.",
  "Fronting and Facing":
    "How our products look on the shelf can make a big difference. In this topic, we'll learn about fronting and facing, how to arrange our products neatly, and why keeping them at the front, with labels facing shoppers, is so important.",
  "Winning Shopper Attention":
    "Shoppers have many brands to choose from. So how do we make sure they notice ours? In this topic, we'll learn why shelf position matters, what makes our products stand out, and how to make them easier for shoppers to see and reach.",
  "Keeping Our Shelves Shopper-Ready":
    "A clean, neat shelf makes our products more attractive to shoppers. In this topic, we'll learn how to check our shelves, spot damaged packs, keep our section clean and tidy, and make sure everything looks good before shoppers arrive.",
  "Plan the Route":
    "You'll plan your route before visiting customers. This lesson covers choosing the best path between stops so you reach every customer efficiently.",
  "Loading the Van":
    "Before you hit the road you load the van with what you need. In this topic we'll learn how to check stock, prepare the vehicle, and make sure everything is ready.",
  "Sell on the Spot":
    "Customers sometimes buy on impulse. In this topic we'll learn why selling on the spot matters, how to present products, and how to close deals fast.",
  "Prospect & Qualify":
    "You will learn how to find the right customers, check if they can buy using BANT, and spend time on the best opportunities.",
  "Discover Needs":
    "In this topic we cover how to run good discovery calls, ask the right questions, and find the customer's real problems and goals.",
  "Present Solutions":
    "You will learn how to change your presentation for each person, lead with business results, and show value before price.",
  "Handle Objections & Close":
    "This topic covers common B2B objections, how to answer them with value, and ways to move deals to a decision.",
};

/** Rewind (reinforcement) topic introductions – frames the learner as having already
 * covered these topics in a training programme. Tone is supportive and references prior exposure. */
export const LESSON_INTROS_REWIND: Record<string, string> = {
  "Protecting Our Shelf Space":
    "You've already walked this shelf before in your training. Now let's revisit it: why does our shelf space matter, how do you confirm you've got the agreed space, and what to do if someone else claims it.",
  "Fronting and Facing":
    "In your training you touched fronting and facing. This round revisits those basics: arranging products neatly, putting labels facing shoppers, and why the front line wins.",
  "Winning Shopper Attention":
    "Remember the training on making our products stand out? Here we show shoppers exactly why our shelf position matters and how to make them easy to find.",
  "Keeping Our Shelves Shopper-Ready":
    "During training you kept shelves clean and tidy. Let's finish that: checking shelves, spotting damaged packs, and making sure everything looks great before shoppers arrive.",
  "Plan the Route":
    "You've already walked through your customer list in training. Now let's revisit route planning: choosing the best path between stops.",
  "Loading the Van":
    "In your training you loaded the van. This round revisits loading it: checking stock, preparing the vehicle, and readiness.",
  "Sell on the Spot":
    "Remember the training on selling on the spot? Here we show shoppers exactly why quick sales matter and how to close deals fast.",
  "Prospect & Qualify":
    "In training you built your ideal customer profile and practiced BANT. This round revisits finding the right targets and qualifying them fast.",
  "Discover Needs":
    "You ran discovery calls in training. Let us sharpen those questions: finding real problems, measuring impact, and mapping how they decide.",
  "Present Solutions":
    "Remember presenting to different people? This round revisits changing value for each one: money proof for the finance person, results for the user, risk reduction for IT.",
  "Handle Objections & Close":
    "You heard 'too expensive' and 'we are busy' in training. Let us revisit answering with value, confirming how they decide, and moving to a close.",
};

/**
 * Overviews for each lesson as a whole, shown on the lesson landing page.
 * These introduce the lesson (not its subtopics) before the subtopic list.
 */
export const LESSON_OVERVIEWS: Record<string, string> = {
  "Managing Our Shelves":
    "This lesson brings our shelves to life: how our products are arranged, what shoppers see first, and how to keep the shelf ready for them.",
  "Managing Our Stocks":
    "This lesson covers how we check, restock, and manage the stock that feeds your shelves.",
  "Managing Promotions":
    "This lesson is about making customers stop and buy: what draws attention and how to turn interest into sales.",
  "Managing Relationships":
    "This lesson is about working well with store teams: clear communication and relationships that matter.",
  "Plan the Route":
    "This lesson covers choosing the best route between customer stops before you set out.",
  "Loading the Van":
    "This lesson covers getting the van loaded with what you need before you start.",
  "Sell on the Spot":
    "This lesson covers selling to customers on the spot: how to present products and close deals fast.",
};

/**
 * Return the overview text for a lesson name, for the lesson landing page.
 * Falls back to undefined when the lesson has no overview yet.
 */
export function getLessonOverview(name: string | undefined): string | undefined {
  if (!name) return undefined;
  return LESSON_OVERVIEWS[name];
}

/**
 * Map a raw cohort mode string to the internal CourseMode.
 * - "standalone" -> "forward"
 * - "reinforcement" -> "rewind"
 * - any other value -> "forward" (default fresh start)
 */
export function modeFromCohort(rawMode: string): CourseMode {
  if (rawMode === "standalone") return "forward";
  if (rawMode === "reinforcement") return "rewind";
  return "forward";
}

/**
 * Return the intro text for a lesson name in the chosen mode.
 * Returns the forward intro if the name is not found in the rewind map.
 */
export function getLessonIntro(name: string | undefined, mode: CourseMode): string | undefined {
  if (!name) return undefined;
  return mode === "forward" ? LESSON_INTROS_FORWARD[name] : LESSON_INTROS_REWIND[name];
}
