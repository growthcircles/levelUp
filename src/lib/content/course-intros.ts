/**
 * One-line course descriptions for the intro screen.
 *
 * Written in plain English for frontline learners: what the course is about and
 * why it matters, in two short sentences. Falls back to the stored programme
 * description for any course not listed here.
 */
const INTROS: Record<string, string> = {
  "Essentials of Merchandising":
    "Welcome to Essentials of Merchandising. Watch the video below for an overview of this course and what you can learn.",
  "Hospitality Onboarding":
    "Welcome to the team! The next four weeks are your start with us — one gentle week at a time: welcome and our guest promise, your role and your week, the people around you, and your first 100 days.",
  "Giving Feedback Well":
    "Learn how to correct work without attacking the person, and how to give praise people remember. These skills help your team improve and keep respect at work.",
  "Communication That Lands":
    "Learn to give clear instructions, check people understood, and handle hard conversations. Clear communication saves time and prevents mistakes.",
  "Emotional Intelligence at Work":
    "Learn to notice your own feelings, understand other people, and stay calm under pressure. These skills help you work well with your team every day.",
};

export function courseIntro(name: string, fallback: string): string {
  return INTROS[name] ?? fallback ?? "";
}
