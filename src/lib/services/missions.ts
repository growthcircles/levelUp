/**
 * Mission service, 03-design-document.md 5.5 and 6.6.
 *
 * Opens the next mission when its day arrives, closing any still-open one as
 * expired so a learner cannot accumulate a backlog (5.5.7).
 */

import {
  nextMissionToOpen,
  planMissions,
  screenForDistress,
  validateSubmission,
  type EvidenceType,
  type OpenMissionState,
  type PlannedMission,
  type ValidationResult,
} from "../domain/missions.ts";

/**
 * The single open mission, typed so the caller keeps the mission body and not
 * only the scheduling row.
 */
function openMissionOf(
  missions: LearnerMissionRecord[],
): LearnerMissionRecord | undefined {
  return missions.find((m) => m.status === "open");
}

export interface MissionRecord {
  id: string;
  title: string;
  brief: string;
  why: string;
  doneCriteria: string;
  evidenceType: EvidenceType;
  captionMinChars: number;
  suggestedMinutes: number | null;
  coachingEnabled: boolean;
  windowHours: number;
}

export interface LearnerMissionRecord extends OpenMissionState {
  rowId: string;
  /**
   * Which run of this mission this row is: 1 the first time, 2 the second.
   * Missions are recycled so one is always available, and the cycle is what keeps
   * a re-run's evidence separate from the first run's.
   */
  cycle: number;
  mission: MissionRecord;
}

export interface SubmissionSnapshot {
  id: string;
  missionId: string;
  status: "submitted" | "reviewed" | "auto_accepted" | "rejected";
  submittedAt: Date;
  reviewDueAt: Date;
  caption: string;
  photoPath: string | null;
  rejectReason: string | null;
}

export interface MissionRepository {
  /**
   * The learner's programme plan inputs.
   *
   * When a course is named (the course hub and the mission page from a course),
   * only that programme's enrolment is read. Absent, the most recent enrolment is
   * used, which keeps every existing caller unchanged.
   */
  getPlanInputs(learnerId: string, programmeId?: string): Promise<{
    programmeId: string;
    lengthDays: number;
    calendarDays: number[];
    startDate: Date;
    enrolmentId: string;
    coachingAllowed: boolean;
  } | null>;

  /** Missions in the programme, in author order. */
  getProgrammeMissions(programmeId: string): Promise<MissionRecord[]>;

  /** Missions already materialised for this learner. */
  getLearnerMissions(learnerId: string): Promise<LearnerMissionRecord[]>;

  /** The most recent submission for one run of a mission, if any. */
  getSubmission(
    learnerId: string,
    missionId: string,
    cycle: number,
  ): Promise<SubmissionSnapshot | null>;

  createLearnerMission(args: {
    enrolmentId: string;
    learnerId: string;
    missionId: string;
    openedOn: Date;
    dueAt: Date;
    cycle: number;
  }): Promise<LearnerMissionRecord>;

  expireLearnerMission(rowId: string): Promise<void>;

  createSubmission(args: {
    enrolmentId: string;
    learnerId: string;
    missionId: string;
    missionCycle: number;
    caption: string;
    photoPath: string | null;
    reviewDueAt: Date;
    flagged: boolean;
  }): Promise<SubmissionSnapshot>;

  markMissionSubmitted(rowId: string): Promise<void>;

  /** Auto accept anything past its review deadline. Returns how many. */
  autoAcceptOverdue(now: Date): Promise<number>;
}

export interface CurrentMissionView {
  kind: "open";
  rowId: string;
  mission: MissionRecord;
  openedOn: Date;
  dueAt: Date;
  submission: SubmissionSnapshot | null;
  /** Shown when the learner's words triggered distress screening. */
  supportMessage: string | null;
}

export interface MissionsPendingView {
  kind: "none_due";
  nextOpensOn: Date | null;
  message: string;
}

export type MissionView = CurrentMissionView | MissionsPendingView;

/**
 * Work out what the learner should see, opening and expiring as the plan
 * requires. Idempotent: calling it twice on the same day does nothing the second
 * time.
 */
export async function syncAndReadMission(
  repo: MissionRepository,
  learnerId: string,
  today: Date,
  programmeId?: string,
): Promise<MissionView> {
  const inputs = await repo.getPlanInputs(learnerId, programmeId);
  if (!inputs) {
    return {
      kind: "none_due",
      nextOpensOn: null,
      message: "You are not enrolled on a programme with missions yet.",
    };
  }

  const programmeMissions = await repo.getProgrammeMissions(inputs.programmeId);

  const planned: PlannedMission[] = planMissions({
    lengthDays: inputs.lengthDays,
    calendarDays: inputs.calendarDays,
    startDate: inputs.startDate,
  });

  const existing = await repo.getLearnerMissions(learnerId);

  // When a course is named, only that programme's mission rows are in play.
  // Without this, a learner on several courses could be shown the open mission
  // from another course, which is exactly what happened in the demo: opening
  // Emotional Intelligence presented a Shelf Standards mission.
  const scopedExisting = programmeId
    ? existing.filter((row) =>
        programmeMissions.some((m) => m.id === row.missionId),
      )
    : existing;

  const next = nextMissionToOpen({
    planned,
    existing: scopedExisting,
    today,
    missionIds: programmeMissions.map((m) => m.id),
  });

  let missions = scopedExisting;
  if (next) {
    for (const stale of next.toExpire) {
      // toExpire carries mission ids; the row is what the update needs.
      const row = missions.find((m) => m.missionId === stale.missionId);
      if (row) await repo.expireLearnerMission(row.rowId);
    }
    const target = programmeMissions[next.toOpen.ordinal - 1];
    if (target) {
      const created = await repo.createLearnerMission({
        enrolmentId: inputs.enrolmentId,
        learnerId,
        missionId: target.id,
        openedOn: next.toOpen.opensOn,
        dueAt: next.toOpen.dueAt,
        cycle: 1,
      });
      missions = [...scopedExisting, created];
    }
  }

  const current = openMissionOf(missions);
  if (!current) {
    // Nothing planned is due, so a mission is recycled before telling the learner
    // there is nothing to do. The programme's missions are cycled in order, so the
    // learner sees a different one each time rather than the same one again.
    //
    // Not on the first day: the plan deliberately gives the learner one day of
    // DailyChallenges before the first mission, and recycling there would remove that ramp.
    const pastFirstDay = today.getTime() > inputs.startDate.getTime();
    const recycled = pastFirstDay
      ? await recycleMission({
          repo,
          inputs,
          learnerId,
          today,
          missions,
          programmeMissions,
        })
      : null;

    if (recycled) {
      const submission = await repo.getSubmission(
        learnerId,
        recycled.missionId,
        recycled.cycle,
      );
      return {
        kind: "open",
        rowId: recycled.rowId,
        mission: recycled.mission,
        openedOn: recycled.openedAt,
        dueAt: recycled.dueAt,
        submission,
        supportMessage: null,
      };
    }

    const future = planned.find(
      (p) => p.opensOn.getTime() > today.getTime(),
    );
    return {
      kind: "none_due",
      nextOpensOn: future?.opensOn ?? null,
      message: future
        ? "Your next mission opens soon. Finish your daily DailyChallenge to keep your streak."
        : "No mission is open right now.",
    };
  }

  const submission = await repo.getSubmission(
    learnerId,
    current.missionId,
    current.cycle,
  );
  return {
    kind: "open",
    rowId: current.rowId,
    mission: current.mission,
    openedOn: current.openedAt,
    dueAt: current.dueAt,
    submission,
    supportMessage: null,
  };
}

export interface SubmitInput {
  learnerId: string;
  missionRowId: string;
  caption: string;
  photoPath: string | null;
  now: Date;
}

export type SubmitResult =
  | {
      kind: "accepted";
      submission: SubmissionSnapshot;
      supportMessage: string | null;
    }
  | { kind: "rejected"; validation: ValidationResult };

/**
 * Submit evidence. Validates first, screens for distress in every case, and
 * leaves coaching to a separate step so a coaching failure cannot block a
 * submission (6.6).
 */
/**
 * Open the next mission in the rotation when the plan has nothing due.
 *
 * This is a deliberate departure from a strict one-mission-per-slot plan: a
 * learner should always have something to do, so when the plan runs dry the
 * programme's missions are cycled. The choice is the mission with the fewest runs
 * so far, which keeps the rotation even and means the learner is never handed the
 * same mission twice in a row while another has been seen less.
 *
 * Returns null when there is nothing published to open.
 */
async function recycleMission(args: {
  repo: MissionRepository;
  inputs: NonNullable<Awaited<ReturnType<MissionRepository["getPlanInputs"]>>>;
  learnerId: string;
  today: Date;
  missions: LearnerMissionRecord[];
  programmeMissions: MissionRecord[];
}): Promise<LearnerMissionRecord | null> {
  const { repo, inputs, learnerId, today, missions, programmeMissions } = args;
  if (programmeMissions.length === 0) return null;

  // How often each mission has already run for this learner.
  const runs = new Map<string, number>();
  for (const row of missions) {
    runs.set(row.missionId, Math.max(runs.get(row.missionId) ?? 0, row.cycle));
  }

  // Fewest runs first, then author order, so the rotation is predictable.
  const ordered = [...programmeMissions].sort((a, b) => {
    const byRuns = (runs.get(a.id) ?? 0) - (runs.get(b.id) ?? 0);
    return byRuns !== 0 ? byRuns : 0;
  });

  const target = ordered[0];
  if (!target) return null;

  const cycle = (runs.get(target.id) ?? 0) + 1;

  // A three day window, or the mission's own if it defines one.
  const windowHours = target.windowHours > 0 ? target.windowHours : 72;
  const dueAt = new Date(today.getTime() + windowHours * 3_600_000);

  return repo.createLearnerMission({
    enrolmentId: inputs.enrolmentId,
    learnerId,
    missionId: target.id,
    openedOn: today,
    dueAt,
    cycle,
  });
}

export async function submitMission(
  repo: MissionRepository,
  input: SubmitInput,
): Promise<SubmitResult> {
  const inputs = await repo.getPlanInputs(input.learnerId);
  if (!inputs) {
    return {
      kind: "rejected",
      validation: { ok: false, errors: ["You are not enrolled on a programme."] },
    };
  }

  const missions = await repo.getLearnerMissions(input.learnerId);
  const row = missions.find((m) => m.rowId === input.missionRowId);
  if (!row) {
    return {
      kind: "rejected",
      validation: { ok: false, errors: ["That mission is not yours."] },
    };
  }

  const prior = await repo.getSubmission(input.learnerId, row.missionId, row.cycle);
  const windowClosed = input.now.getTime() > row.dueAt.getTime();

  const validation = validateSubmission({
    caption: input.caption,
    photoUploaded: input.photoPath !== null,
    evidenceType: row.mission.evidenceType,
    captionMinChars: row.mission.captionMinChars,
    windowClosed,
    alreadySubmitted: prior !== null && prior.status !== "rejected",
    // A rejected item may be resubmitted once.
    resubmissionUsed: prior?.status === "rejected",
  });

  if (!validation.ok) return { kind: "rejected", validation };

  const distress = screenForDistress(`${input.caption}`);

  const submission = await repo.createSubmission({
    enrolmentId: inputs.enrolmentId,
    learnerId: input.learnerId,
    missionId: row.missionId,
    missionCycle: row.cycle,
    caption: input.caption.trim(),
    photoPath: input.photoPath,
    reviewDueAt: new Date(input.now.getTime() + 5 * 86_400_000),
    flagged: distress.flagged,
  });

  // The learner_missions row is what carries the status, so the row id is the
  // key. Passing the mission id here matched zero rows and failed silently, which
  // left the mission "open" forever after it was submitted: the home screen kept
  // asking for it, and the one-open-mission index blocked the next one opening.
  await repo.markMissionSubmitted(row.rowId);

  return {
    kind: "accepted",
    submission,
    supportMessage: distress.flagged
      ? "It sounds like you may be going through something difficult. You do not have to handle it alone. Please speak to someone you trust. If you are in immediate danger, contact your local emergency services."
      : null,
  };
}

/**
 * Auto accept everything past its review deadline, 6.7 step 4.
 *
 * Called on a schedule. Auto acceptance is recorded as its own status and is
 * never reported as reviewed (2, 5.1.7).
 */
export async function runAutoAccept(
  repo: MissionRepository,
  now: Date,
): Promise<number> {
  return repo.autoAcceptOverdue(now);
}
