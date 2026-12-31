import { strict as assert } from "node:assert";
import { describe, it } from "node:test";

import {
  ONBOARD_COURSE_NAME,
  isOnboardCourse,
  weekContentFor,
} from "./onboard-course.ts";

const WEEKS = [
  "Welcome to the Team",
  "Your Role & Your Week",
  "The People Around You",
  "Your First 100 Days",
];

describe("LevelUp Onboard course content", () => {
  it("recognises the Hospitality Onboarding course by name", () => {
    assert.equal(isOnboardCourse(ONBOARD_COURSE_NAME), true);
    assert.equal(isOnboardCourse("hospitality onboarding"), true);
    assert.equal(isOnboardCourse(" Essentials of Merchandising "), false);
    assert.equal(isOnboardCourse(undefined), false);
  });

  it("gives every week real substance: welcome note, cards, scenarios and a survey", () => {
    for (const lesson of WEEKS) {
      const week = weekContentFor(lesson);
      assert.ok(week, `missing week content for ${lesson}`);
      if (!week) continue;

      assert.ok(week.theme.length > 3, `missing theme for ${lesson}`);
      assert.ok(week.paragraphs.length >= 2, `too few paragraphs for ${lesson}`);
      assert.ok(week.goodToKnow.length >= 2, `too few good-to-know cards for ${lesson}`);
      for (const card of week.goodToKnow) {
        assert.ok(card.title.length > 5, `card needs a title in ${lesson}`);
        assert.ok(card.points.length >= 3, `card needs substance: ${card.title}`);
      }
      assert.ok(week.scenarios.length >= 2, `too few scenarios for ${lesson}`);
      for (const scenario of week.scenarios) {
        assert.ok(scenario.options.length >= 3, `scenario needs 3 options: ${scenario.prompt}`);
        assert.ok(
          scenario.correct >= 0 && scenario.correct < scenario.options.length,
          `scenario answer out of range: ${scenario.prompt}`,
        );
        assert.ok(scenario.feedback.length > 20, `scenario needs feedback: ${scenario.prompt}`);
      }
      assert.ok(week.survey.mood.options.length >= 3, `survey pulse needs options in ${lesson}`);
      assert.ok(week.survey.support.options.length >= 3, `survey support needs options in ${lesson}`);
      assert.ok(week.survey.note.question.length > 10, `survey note needs a question in ${lesson}`);
    }
  });

  it("returns null for an unknown lesson", () => {
    assert.equal(weekContentFor("Not a lesson"), null);
    assert.equal(weekContentFor(undefined), null);
  });
});
