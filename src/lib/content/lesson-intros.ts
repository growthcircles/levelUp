/**
 * One-line topic introductions for the lesson intro screens.
 *
 * These replace the old "Watch the video." prompt: when a learner opens a
 * topic, the intro text introduces the topic, then the video plays.
 * Falls back to the first entry for topics that are not listed.
 */
const LESSON_INTROS: Record<string, string> = {
  "Protecting Our Shelf Space":
    "Our products compete with many other brands for space on supermarket shelves.\nIn this topic, we'll learn why our shelf space matters, how to check that we're getting our agreed space, and what to do if another brand takes up some of our space.",
  "Fronting and Facing":
    "How our products look on the shelf can make a big difference.\nIn this topic, we'll learn about fronting and facing, how to arrange our products neatly, and why keeping them at the front, with labels facing shoppers, is so important.",
  "Winning Shopper Attention":
    "Shoppers have many brands to choose from. So how do we make sure they notice ours?\nIn this topic, we'll learn why shelf position matters, what makes our products stand out, and how to make them easier for shoppers to see and reach.",
  "Keeping Our Shelves Shopper-Ready":
    "A clean, neat shelf makes our products more attractive to shoppers.\nIn this topic, we'll learn how to check our shelves, spot damaged packs, keep our section clean and tidy, and make sure everything looks good before shoppers arrive.",
};

export function lessonIntro(name: string): string {
  if (LESSON_INTROS[name]) return LESSON_INTROS[name];
  const first = Object.values(LESSON_INTROS)[0];
  return first ?? "";
}
