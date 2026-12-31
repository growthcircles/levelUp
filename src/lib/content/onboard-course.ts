/**
 * LevelUp Onboard — Hospitality Onboarding (4-week new-joiner journey).
 *
 * Onboarding is not a quiz course: it is about making a new joiner feel
 * welcome, valued and part of the team. Each week is a proper chapter — a
 * warm welcome note, a film from the team, "good to know" cards that carry the
 * real hospitality substance, quick scenario checks with feedback, one
 * practical task, and a three-question check-in survey (stored in
 * `reflections`). The final week ends with the first-100-days capstone.
 */

/** The Onboard example course, matched by name like the other content lookups. */
export const ONBOARD_COURSE_NAME = "Hospitality Onboarding";

export function isOnboardCourse(name: string | undefined): boolean {
  return (name ?? "").trim().toLowerCase() === ONBOARD_COURSE_NAME.toLowerCase();
}

/** One "good to know" card: a heading and the points that sit under it. */
export interface GoodToKnowCard {
  title: string;
  points: string[];
}

/** A quick scenario check: choose the best action, get instant feedback. */
export interface Scenario {
  prompt: string;
  options: string[];
  /** Index into `options` of the best answer. */
  correct: number;
  feedback: string;
}

/** The weekly check-in survey: a pulse, a support question and an open note. */
export interface WeekSurvey {
  mood: { question: string; options: string[] };
  support: { question: string; options: string[] };
  note: { question: string };
}

export interface WeekContent {
  /** The week's title as shown on screen; falls back to the lesson name. */
  title?: string;
  /** Short theme shown in the week's eyebrow, e.g. "Welcome". */
  theme: string;
  /** The welcome note for the week — warm, in the team's voice. */
  paragraphs: string[];
  /** The "good to know" cards — the substance of the week. */
  goodToKnow: GoodToKnowCard[];
  /** Quick scenario checks with feedback. */
  scenarios: Scenario[];
  /** The three-question check-in survey for the week. */
  survey: WeekSurvey;
}

const WEEKS: Record<string, WeekContent> = {
  "Welcome to the Team": {
    title: "Welcome by the CEO",
    theme: "Welcome",
    paragraphs: [
      "Welcome to the team — we are really glad you are here. This first week is a gentle start: who we are, the promise we make to every guest, and the people who will look after you while you settle in.",
      "Our promise is simple: every guest should feel welcome from the moment they walk in until the moment they leave. It is never one big gesture — it is the small things we all do, every shift. A warm hello. A table that is ready. A name remembered.",
      "Meet your buddy, walk the building, and watch the short film from the team. Then read the cards below, try the quick scenarios, and tell us how your week felt — honestly. Your first check-in helps us look after you better.",
    ],
    goodToKnow: [
      {
        title: "Our guest promise — five moments",
        points: [
          "When they arrive: a warm hello within a few seconds, eye contact and a smile.",
          "When they wait: acknowledge them — \u201cI\u2019ll be with you in a moment\u201d.",
          "At their table or room: ready, clean and exactly as they expected.",
          "When something goes wrong: listen, apologise, fix it — and tell your manager.",
          "When they leave: a warm goodbye that makes them want to come back.",
        ],
      },
      {
        title: "Your first day at a glance",
        points: [
          "Collect your uniform and find your locker; keep your name badge on.",
          "Meet your buddy — they are your first stop for the quick questions.",
          "Learn the staff entrance, the staff room, and where to leave your bag and phone.",
          "Find your nearest fire exits and the assembly point.",
          "Save your manager\u2019s number and ask where the rota is posted.",
        ],
      },
      {
        title: "Small things that say welcome",
        points: [
          "Use the guest\u2019s name when you know it.",
          "Walk a guest to where they are going — don\u2019t just point.",
          "Keep doorways, counters and walkways clear.",
          "Smile before you speak — on the phone too.",
          "If you are not sure, say: \u201cLet me find out for you.\u201d",
        ],
      },
    ],
    scenarios: [
      {
        prompt:
          "A guest walks in while you are restocking the shelf. What do you do?",
        options: [
          "Keep restocking and wait for them to ask for help",
          "Pause, give a warm hello and ask if you can help them find something",
          "Point them towards the front desk from across the room",
        ],
        correct: 1,
        feedback:
          "Pause and greet them first — the guest promise comes before restocking, and restocking can wait a moment.",
      },
      {
        prompt:
          "A guest asks where the nearest pharmacy is and you are not sure. What is the best answer?",
        options: [
          "\u201cI don\u2019t know.\u201d",
          "\u201cI\u2019m not sure — let me find out for you.\u201d",
          "\u201cThat\u2019s not my area.\u201d",
        ],
        correct: 1,
        feedback:
          "Never leave a guest with \u201cI don\u2019t know\u201d — find out, or take them to someone who knows.",
      },
    ],
    survey: {
      mood: {
        question: "How did your first week feel?",
        options: ["Really well", "Getting there", "I could use some help"],
      },
      support: {
        question: "Do you know who to ask when you are not sure?",
        options: ["Yes", "Mostly", "Not yet"],
      },
      note: {
        question: "Anything you want to tell us about your first week?",
      },
    },
  },
  "Your Role & Your Week": {
    theme: "Your place here",
    paragraphs: [
      "This week is about your role: what a great day looks like for you, and how we will support you to get there. Nobody expects you to know everything yet — asking is how all of us learned.",
      "You will get your rota a week ahead, your uniform and your station. Your manager will show you what \u201cgood\u201d looks like on your shift, and your buddy is there for the quick questions.",
      "Look at your rota, set up your station the way you were shown, try the scenarios below, and tell us how clear things feel in your check-in.",
    ],
    goodToKnow: [
      {
        title: "A great week — what it looks like",
        points: [
          "You arrive a little early, in full uniform, ready for the shift briefing.",
          "Your station is set up before service begins.",
          "Every guest gets a warm hello within seconds.",
          "You ask when you are not sure — nobody guesses.",
          "You hand over cleanly at the end of your shift.",
        ],
      },
      {
        title: "Uniform, rota and time",
        points: [
          "The rota is posted a week ahead — check it every week.",
          "Shift swaps go through your manager — never in secret.",
          "Clean uniform, name badge on, hair and hands neat.",
          "Clock in before your shift starts and when it ends.",
          "Running late? Call your manager as early as you can.",
        ],
      },
      {
        title: "Ask early, ask often",
        points: [
          "Your buddy is the first stop for the quick questions.",
          "Your manager is the one for the rota, a guest, or anything you are unsure about.",
          "The kitchen, housekeeping and maintenance teams know their side of the service — ask them.",
          "Ask once and write it down — no one minds being asked twice.",
        ],
      },
    ],
    scenarios: [
      {
        prompt:
          "You wake up unwell and cannot make your shift. What is the right thing to do?",
        options: [
          "Call your manager as early as possible and explain",
          "Text your buddy and hope they cover",
          "Wait and see if you feel better by lunchtime",
        ],
        correct: 0,
        feedback:
          "Tell your manager as early as you can — they can plan cover and look after the team.",
      },
      {
        prompt:
          "A guest sends back a dish saying it is cold. What do you do first?",
        options: [
          "Explain that the kitchen is busy tonight",
          "Apologise, take it back to the kitchen and tell your manager",
          "Ask the guest to wait until the manager is free",
        ],
        correct: 1,
        feedback:
          "Apologise, fix it and bring your manager in — the guest should never have to chase.",
      },
    ],
    survey: {
      mood: {
        question: "How clear do you feel about your role and your week?",
        options: ["Very clear", "Mostly clear", "Not yet"],
      },
      support: {
        question: "Do you have everything you need to do your job?",
        options: ["Yes", "Mostly", "Not yet"],
      },
      note: {
        question: "What would help you settle in faster?",
      },
    },
  },
  "The People Around You": {
    theme: "We are a team",
    paragraphs: [
      "Great hospitality is a team sport. This week, meet the people you will work with every day: your own team, the kitchen and housekeeping crews, maintenance, and the suppliers who arrive before dawn.",
      "Nobody here works alone. If a guest asks something you cannot answer, ask — the right person is always close by. And someone new will look to you for help sooner than you think.",
      "Introduce yourself to one person from another team this week, read the cards below, and tell us who you met.",
    ],
    goodToKnow: [
      {
        title: "Who does what — and who to call",
        points: [
          "Front of house: welcomes guests, takes bookings, seats them and takes orders.",
          "Kitchen team: prepares the food — the chef is the go-to for allergies and timing.",
          "Housekeeping: keeps rooms and guest areas clean and ready.",
          "Maintenance: fixes anything broken — tell them early, not later.",
          "Stores & suppliers: deliveries arrive before dawn — check in with the stores team.",
          "Duty manager: anything about a guest, safety, or a decision that cannot wait.",
        ],
      },
      {
        title: "How we talk to each other",
        points: [
          "Tell people early — a heads-up beats a surprise.",
          "Be specific — say what you need and by when.",
          "Ask, don\u2019t assume — everyone here was new once.",
          "Say thank you — a short thank-you after a busy shift costs nothing and matters.",
        ],
      },
    ],
    scenarios: [
      {
        prompt:
          "A guest tells you they have a severe nut allergy. What do you do?",
        options: [
          "Point them to the menu and let them choose",
          "Tell the kitchen straight away and make sure your manager knows",
          "Say the kitchen is usually fine with allergies",
        ],
        correct: 1,
        feedback:
          "Allergies go straight to the kitchen and your manager — every time, before anything else.",
      },
      {
        prompt:
          "A delivery arrives for the kitchen in the middle of a busy service. What should you do?",
        options: [
          "Sign for it yourself and leave it by the door",
          "Tell the stores team or someone in the kitchen it has arrived, and help if asked",
          "Ask the driver to come back later",
        ],
        correct: 1,
        feedback:
          "Tell the right people and keep it moving — the supplier is part of the team too.",
      },
    ],
    survey: {
      mood: {
        question: "Have you met the people you will work with each day?",
        options: ["Yes, most of them", "Some of them", "Not yet"],
      },
      support: {
        question: "Do you know who to call when something goes wrong?",
        options: ["Yes", "Mostly", "Not yet"],
      },
      note: {
        question: "Who have you met this week — and who would you like to get to know better?",
      },
    },
  },
  "Your First 100 Days": {
    theme: "Looking ahead",
    paragraphs: [
      "You have made it through your first weeks — thank you for the care you have brought to every shift. This last week looks ahead: what your first 100 days hold, and how your check-ins with your manager will help you grow.",
      "Your first 100 days are a plan, not a test: a goal you choose, the steps to get there, and the people who will support you. Bring your plan to your next check-in with your manager.",
      "Read the cards below, try the scenarios, write your goal — then share your 100-days plan as your capstone and tell us what you are proud of so far.",
    ],
    goodToKnow: [
      {
        title: "Your first 100 days — a simple plan",
        points: [
          "First 30 days — settle in: learn your role, meet everyone, ask questions.",
          "60 days — get confident: hit your standard without checking, help someone newer than you.",
          "90\u2013100 days — stretch: pick your goal, show it, and review it with your manager.",
        ],
      },
      {
        title: "Check-ins with your manager",
        points: [
          "Your manager sits down with you regularly — in your first weeks and through your probation.",
          "Bring your notes: what is going well, what is hard, what you want to learn.",
          "Reviews are a conversation, not a test — ask for what you need.",
        ],
      },
      {
        title: "A good goal",
        points: [
          "Clear — you can say it in one sentence.",
          "Measurable — you will know when you have reached it.",
          "Yours — something you care about.",
          "Supported — someone is helping you get there.",
        ],
      },
    ],
    scenarios: [
      {
        prompt:
          "Your manager asks: \u201cHow do you think your first month has gone?\u201d What is the best way to answer?",
        options: [
          "\u201cFine.\u201d",
          "\u201cI\u2019ve learned the rota and my station — I\u2019d like more practice with guest orders.\u201d",
          "\u201cI don\u2019t know.\u201d",
        ],
        correct: 1,
        feedback:
          "Be specific — what you have learned, what you are proud of, and what you would like to practise next.",
      },
      {
        prompt:
          "You get a goal you are not sure how to reach. What do you do?",
        options: [
          "Wait and see if you can figure it out",
          "Ask your manager to break it into steps with you",
          "Pick an easier goal instead",
        ],
        correct: 1,
        feedback:
          "Ask — a goal you plan together is a goal you reach together.",
      },
    ],
    survey: {
      mood: {
        question: "How do you feel about your first month?",
        options: ["Ready for it", "Getting there", "I need more support"],
      },
      support: {
        question: "Do you feel part of the team?",
        options: ["Yes", "Mostly", "Not yet"],
      },
      note: {
        question: "What are you proud of — and what is your goal for your first 100 days?",
      },
    },
  },
};

/** The chapter for a week's lesson: welcome note, cards, scenarios, survey. */
export function weekContentFor(lessonName: string | undefined): WeekContent | null {
  return lessonName ? WEEKS[lessonName] ?? null : null;
}

/**
 * Every quick scenario in the journey, in week order. The Scenarios tab recycles
 * these as its onboarding bonus cards, so the weekly content stays the one
 * source of truth for what the scenarios say.
 */
export function allOnboardScenarios(): Array<{ lesson: string; scenario: Scenario }> {
  return Object.entries(WEEKS).flatMap(([lesson, week]) =>
    week.scenarios.map((scenario) => ({ lesson, scenario })),
  );
}
