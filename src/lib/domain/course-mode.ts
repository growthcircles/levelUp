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
  "Meet Relivon Rapid 650":
    "Relivon Rapid 650 is the newest addition to the Relivon range: a paracetamol 650 mg effervescent tablet that dissolves in a glass of water in about 30 seconds. In this topic we'll look at what it is and how it differs from standard tablets.",
  "Packs & Variants":
    "Relivon Rapid 650 comes in three packs: a 10-tablet lemon carton, a 20-tablet lemon tube and a 20-tablet orange tube. In this topic we'll look at each pack and who it suits.",
  "Displaying & Merchandising":
    "Where the pack sits decides whether shoppers notice it. In this topic we'll look at where Relivon Rapid 650 belongs on the shelf, the POSM that supports it and how to keep the display right.",
  "Competitors & Pricing":
    "Shoppers compare us with other pain relief brands. In this topic we'll compare Relivon Rapid 650 on price with Competitors A, B and C, and see why our pack is the best value.",
  "Welcome to the Company":
    "Welcome to the team! In this first topic we'll meet the company — who we are, our vision, mission and values, and what great hospitality looks like every day.",
  "What Success Looks Like":
    "This week is about your role: what you are responsible for, how your work is measured, and what success looks like on every shift.",
  "Your Stakeholders":
    "You will work with many people — guests, your team, other departments and suppliers. In this topic we'll map who they are and how to work with them well.",
  "Your First 100 Days":
    "This final topic looks ahead to your first 100 days: how your check-ins with your manager work, and how to set goals and ask for feedback.",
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
  "Wear the Right PPE":
    "You covered PPE in your safety induction. Let's revisit it: what to wear for every task, when to check it, and what to do when a piece is damaged or missing.",
  "Spot and Report Hazards":
    "In your induction you learned to spot hazards. This round refreshes it: walk your aisle, spot spills, trips and blocked routes, and report them the right way.",
  "Equipment & Emergency Ready":
    "Remember the emergency basics from your training? This round revisits safe equipment use, your nearest exits, the assembly point and the first-aid point.",
  "Build Safety Habits":
    "During your induction you learned about near-misses. Let's revisit the daily habits that keep the warehouse safe: check, report and fix as you work.",
};

/**
 * Overviews for each lesson as a whole, shown on the lesson landing page.
 * These introduce the lesson (not its subtopics) before the subtopic list.
 */
export const LESSON_OVERVIEWS: Record<string, string> = {
  "Managing Our Products":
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
  "Launch Week — Relivon Rapid 650":
    "This one-week sprint gets you launch-ready on Relivon Rapid 650: the product, its packs, how to display it and how it wins on price.",
  "PPE in the Warehouse":
    "This week refreshes the PPE you wear every shift — hi-vis, safety boots and gloves — and when to check it.",
  "Spotting Hazards":
    "This week revisits how to spot hazards in your aisle and report them before they cause harm.",
  "Equipment & Emergency":
    "This week refreshes safe equipment use and what to do in an emergency — exits, assembly point and first aid.",
  "Safety Habits":
    "This week revisits the daily safety habits: reporting near-misses and keeping your area safe every shift.",
  "Welcome to the Team":
    "Week 1 is a gentle start: who we are, the promise we make to every guest, and the people who will look after you as you settle in.",
  "Your Role & Your Week":
    "Week 2 is about your role: what a great day looks like for you, and how we will support you to get there.",
  "The People Around You":
    "Week 3 is about the people you will work with every day — your team, the kitchen and housekeeping crews, maintenance and suppliers.",
  "Your First 100 Days":
    "Week 4 looks ahead: your first 100 days, your check-ins with your manager and your capstone plan.",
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
