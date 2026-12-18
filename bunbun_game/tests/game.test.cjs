const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const game = require("../game.js");
const storyData = require("../events.js");

function startJob(jobType = game.JOB_TYPES.PART_TIME) {
  return { ...game.startCurrentWeek(game.createInitialGameState(jobType)), seasonChallenge: null };
}

function completeWeekdayActions(state) {
  if (!state.weekdayLiveResolved) {
    state = game.resolveWeekdayLive(state, "attend");
  }
  while (state.usedActionSlots < state.weeklyActionSlots) {
    state = game.performAction(state, "rest");
  }
  return state;
}

function completedCampaign() {
  let state = startJob();
  for (let week = 1; week <= state.campaignWeeks; week += 1) {
    if (!state.weekdayLiveResolved) {
      state = game.resolveWeekdayLive(state, "rest");
    }
    while (state.usedActionSlots < game.ACTION_SLOTS_PER_WEEK) {
      state = game.performAction(state, "rest");
    }
    state = game.resolveWeekendLive(state, "attend");
    if (week < state.campaignWeeks) {
      state = { ...game.advanceWeek(state), seasonChallenge: null };
    }
  }
  return state;
}

function setFinalRating(state, rating) {
  const rank = rating >= 90 ? "大成功" : rating >= 70 ? "好評" : rating >= 40 ? "成功" : "要改善";
  return {
    ...state,
    liveHistory: state.liveHistory.map((record, index) => index === state.liveHistory.length - 1
      ? { ...record, rating, rank }
      : record),
  };
}

function completeCurrentStory(state) {
  while (state.currentEventId) {
    const storyEvent = game.getStoryEvent(state.currentEventId);
    if (state.eventLineIndex < storyEvent.lines.length - 1) {
      state = game.advanceStoryLine(state);
      continue;
    }

    const choices = game.getStoryChoices(state);
    state = choices.length > 0
      ? game.chooseStoryOption(state, choices[0].id)
      : game.completeStoryEvent(state);
  }
  return state;
}

function advanceToStoryChoices(state) {
  while (state.eventLineIndex < game.getStoryEvent(state.currentEventId).lines.length - 1) {
    state = game.advanceStoryLine(state);
  }
  return state;
}

test("initial state contains the selected job and expected defaults", () => {
  const state = game.createInitialGameState(game.JOB_TYPES.PART_TIME);

  assert.equal(state.schemaVersion, game.GAME_SCHEMA_VERSION);
  assert.equal(state.campaignWeeks, 52);
  assert.equal(state.currentWeek, 1);
  assert.equal(state.jobType, "partTime");
  assert.equal(state.usedActionSlots, 0);
  assert.equal(state.weekStartProcessedFor, 0);
  assert.equal(state.weekdayLiveResolved, true);
  assert.equal(state.weekendLiveResolved, false);
  assert.equal(state.illnessActive, false);
  assert.deepEqual(state.weekActions, []);
  assert.equal(state.practicedThisWeek, false);
  assert.equal(state.groupSynergy, 50);
  assert.equal(state.vocalSkill, 45);
  assert.equal(state.danceSkill, 45);
  assert.equal(state.condition, 80);
  assert.equal(state.funds, 10000);
  assert.equal(state.selectedRoute, null);
  assert.deepEqual(Object.keys(state.affection), ["member_a", "member_b", "member_c"]);
  assert.deepEqual(Object.values(state.affection), [0, 0, 0]);
  assert.deepEqual(Object.values(state.trust), [20, 20, 20]);
});

test("initial state accepts either supported job and rejects unknown jobs", () => {
  assert.equal(
    game.createInitialGameState(game.JOB_TYPES.OFFICE).jobType,
    "office",
  );
  assert.throws(() => game.createInitialGameState("freelancer"), TypeError);
});

test("stat values are clamped to the supported range", () => {
  assert.equal(game.clampStat(-1), 0);
  assert.equal(game.clampStat(42), 42);
  assert.equal(game.clampStat(101), 100);
});

test("vocal and dance practice grow independently, clamp at 100 and use one action slot", () => {
  const initial = startJob();
  const vocal = game.performAction(initial, "practice", { variant: "vocal" });
  assert.equal(vocal.vocalSkill, 50);
  assert.equal(vocal.danceSkill, 45);
  assert.equal(vocal.groupSynergy, 50);
  assert.equal(vocal.condition, 75);
  assert.equal(vocal.usedActionSlots, 1);
  const dance = game.performAction(initial, "practice", { variant: "dance" });
  assert.equal(dance.vocalSkill, 45);
  assert.equal(dance.danceSkill, 50);
  const lesson = game.performAction({ ...initial, vocalSkill: 98 }, "practice", { variant: "vocalLesson" });
  assert.equal(lesson.vocalSkill, 100);
  assert.equal(lesson.funds, 7000);
  assert.throws(() => game.assertValidGameState({ ...initial, danceSkill: 101 }), /状態値/);
});

test("stat clamping rejects non-finite and non-numeric inputs", () => {
  assert.throws(() => game.clampStat(Number.NaN), TypeError);
  assert.throws(() => game.clampStat(Number.POSITIVE_INFINITY), TypeError);
  assert.throws(() => game.clampStat("50"), TypeError);
});

test("starting an office week grants the salary once, including after advancing", () => {
  const initial = { ...game.createInitialGameState(game.JOB_TYPES.OFFICE), seasonChallenge: null };
  const weekOne = game.startCurrentWeek(initial);

  assert.equal(weekOne.funds, 18000);
  assert.equal(game.startCurrentWeek(weekOne), weekOne);

  const completedWeek = completeWeekdayActions(game.performAction(weekOne, "practice"));
  const weekWithLive = game.resolveWeekendLive(completedWeek, "attend");
  const weekTwo = game.advanceWeek(weekWithLive);

  assert.equal(weekTwo.currentWeek, 2);
  assert.equal(weekTwo.funds, weekWithLive.funds + 8000);
  assert.equal(weekTwo.usedActionSlots, 0);
  assert.deepEqual(weekTwo.weekActions, []);
  assert.equal(weekTwo.practicedThisWeek, false);
});

test("office paid leave adds one usable slot, is limited per week and resets next week", () => {
  let state = startJob(game.JOB_TYPES.OFFICE);
  assert.equal(state.weeklyActionSlots, 1);
  assert.equal(state.paidLeaveRemaining, 4);
  assert.throws(() => game.usePaidLeave(startJob()), /会社員のみ/);

  state = game.performAction(state, "rest");
  assert.throws(() => game.performAction(state, "rest"), /使い切って/);
  state = game.usePaidLeave(state);
  assert.equal(state.weeklyActionSlots, 2);
  assert.equal(state.paidLeaveRemaining, 3);
  assert.equal(state.funds, 18000);
  assert.throws(() => game.usePaidLeave(state), /これ以上/);
  state = game.performAction(state, "practice");
  state = game.resolveWeekendLive(state, "attend");
  assert.throws(() => game.usePaidLeave(state), /今は/);
  state = game.advanceWeek(state);
  assert.equal(state.weeklyActionSlots, 1);
  assert.equal(state.paidLeaveRemaining, 3);
  assert.equal(state.paidLeaveUsedThisWeek, false);
  assert.throws(() => game.usePaidLeave({ ...state, paidLeaveRemaining: 0 }), /残日数/);
});

test("paid leave allows a promise after a weekday live and is unavailable while ill", () => {
  let state = {
    ...startJob(game.JOB_TYPES.OFFICE),
    currentWeek: 6,
    weekdayLiveResolved: false,
    pendingPromise: { characterId: "member_a", dueWeek: 6, status: "pending" },
  };
  state = game.resolveWeekdayLive(state, "attend");
  assert.throws(() => game.performAction(state, "spendTime", { characterId: "member_a" }), /使い切って/);
  const notified = game.notifyPromise(state);
  assert.equal(notified.pendingPromise.status, "notified");
  state = game.usePaidLeave(state);
  state = game.performAction(state, "spendTime", { characterId: "member_a" });
  assert.equal(state.pendingPromise.status, "fulfilled");
  assert.equal(state.paidLeaveRemaining, 3);

  let ill = { ...startJob(game.JOB_TYPES.OFFICE), condition: 5 };
  ill = game.resolveWeekendLive(game.performAction(ill, "rest"), "attend");
  ill = game.advanceWeek({ ...ill, condition: 5 });
  assert.equal(ill.illnessActive, true);
  assert.equal(ill.weeklyActionSlots, 1);
  assert.throws(() => game.usePaidLeave(ill), /療養中/);
});

test("office illness on a weekday live week preserves leave and postpones promises", () => {
  let state = {
    ...startJob(game.JOB_TYPES.OFFICE),
    currentWeek: 5,
    weekStartProcessedFor: 5,
    condition: 5,
    pendingPromise: { characterId: "member_a", dueWeek: 6, status: "pending" },
  };
  state = game.performAction(state, "practice");
  state = game.resolveWeekendLive(state, "work");
  state = game.advanceWeek(state);
  assert.equal(state.illnessActive, true);
  assert.equal(state.usedActionSlots, 0);
  assert.equal(state.pendingPromise.dueWeek, 7);
  assert.equal(state.paidLeaveRemaining, 4);
  state = game.resolveWeekdayLive(state, "rest");
  assert.equal(state.usedActionSlots, 1);
  assert.throws(() => game.usePaidLeave(state), /療養中/);
  state = game.advanceWeek(game.resolveWeekendLive(state, "rest"));
  assert.equal(state.illnessActive, false);
  assert.equal(state.weeklyActionSlots, 1);
  state = game.performAction(state, "spendTime", { characterId: "member_a" });
  assert.equal(state.pendingPromise.status, "fulfilled");
});

test("office campaign progresses through 52 weeks after all four leave days are used", () => {
  let state = game.startCurrentWeek(game.createInitialGameState(game.JOB_TYPES.OFFICE));
  for (let week = 1; week <= 52; week += 1) {
    if (state.seasonChallenge?.goalId === null) {
      state = game.chooseSeasonGoal(state, game.getSeasonStatus(state).goals[0].id);
    }
    if (!state.weekdayLiveResolved) state = game.resolveWeekdayLive(state, "rest");
    if ([6, 12, 19, 25].includes(week)) state = game.usePaidLeave(state);
    while (state.usedActionSlots < state.weeklyActionSlots) state = game.performAction(state, "rest");
    state = game.resolveWeekendLive(state, "attend");
    if (week < 52) state = game.advanceWeek(state);
  }
  assert.equal(state.paidLeaveRemaining, 0);
  assert.equal(state.liveHistory.length, 60);
  assert.doesNotThrow(() => game.beginEnding(state));
});

test("paid leave persists and 52-week legacy saves retain their current two-slot week", () => {
  const originalStorage = globalThis.localStorage;
  const values = new Map();
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  try {
    let office = startJob(game.JOB_TYPES.OFFICE);
    office = game.usePaidLeave(office);
    office = game.performAction(office, "rest");
    game.saveGame("auto", office);
    assert.deepEqual(game.loadGame("auto"), office);

    const old = { ...office, schemaVersion: 14 };
    delete old.weeklyActionSlots;
    delete old.paidLeaveRemaining;
    delete old.paidLeaveUsedThisWeek;
    const raw = JSON.stringify({ version: 1, savedAt: new Date().toISOString(), state: old });
    values.set("spotlight-save-v1-1", raw);
    let migrated = game.loadGame("1");
    assert.equal(values.get("spotlight-save-v1-1"), raw);
    assert.equal(migrated.weeklyActionSlots, 2);
    assert.equal(migrated.paidLeaveRemaining, 4);
    assert.equal(migrated.usedActionSlots, 1);
    assert.throws(() => game.usePaidLeave(migrated), /これ以上/);
    migrated = game.performAction(migrated, "rest");
    migrated = game.advanceWeek(game.resolveWeekendLive(migrated, "attend"));
    assert.equal(migrated.weeklyActionSlots, 1);
    assert.equal(migrated.paidLeaveRemaining, 4);
    game.saveGame("1", migrated);
    assert.deepEqual(game.loadGame("1"), migrated);
  } finally {
    if (originalStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = originalStorage;
  }
});

test("actions apply their specified effects and use one slot", () => {
  const initial = startJob();
  const worked = game.performAction(initial, "work");
  assert.equal(worked.funds, 13000);
  assert.equal(worked.usedActionSlots, 1);

  const practiced = game.performAction(worked, "practice");
  assert.equal(practiced.groupSynergy, 51);
  assert.equal(practiced.condition, 75);
  assert.equal(practiced.vocalSkill, 45);
  assert.equal(practiced.danceSkill, 45);
  assert.equal(practiced.practicedThisWeek, true);
  assert.equal(practiced.weekActions.length, 2);
});

test("rest and member time clamp values and require a valid member", () => {
  const initial = startJob();
  const tired = { ...initial, condition: 95 };
  const rested = game.performAction(tired, "rest");
  assert.equal(rested.condition, 100);

  const affectionate = {
    ...initial,
    affection: { ...initial.affection, member_a: 98 },
  };
  const spentTime = game.performAction(affectionate, "spendTime", {
    characterId: "member_a",
  });
  assert.equal(spentTime.affection.member_a, 100);
  assert.equal(spentTime.weekActions[0].summary, `${storyData.characterLabels.member_a}と過ごし、親密度が上がった`);
  assert.throws(
    () => game.performAction(initial, "spendTime"),
    /メンバーを選択/,
  );
});

test("paid action variants deduct their cost and apply their specified effects", () => {
  const initial = { ...startJob(), condition: 50 };
  const cases = [
    { type: "practice", variant: "vocal", cost: 0, vocalSkill: 50, danceSkill: 45, synergy: 50, condition: 45 },
    { type: "practice", variant: "dance", cost: 0, vocalSkill: 45, danceSkill: 50, synergy: 50, condition: 45 },
    { type: "practice", variant: "vocalLesson", cost: 3000, vocalSkill: 53, danceSkill: 45, synergy: 50, condition: 45 },
    { type: "practice", variant: "danceLesson", cost: 3000, vocalSkill: 45, danceSkill: 53, synergy: 50, condition: 45 },
    { type: "rest", variant: "care", cost: 2000, synergy: 50, condition: 75 },
    { type: "spendTime", variant: "cafe", cost: 1000, affection: 5, trust: 23 },
    { type: "spendTime", variant: "gift", cost: 1500, affection: 7, trust: 22 },
  ];
  for (const entry of cases) {
    const result = game.performAction(initial, entry.type, {
      variant: entry.variant,
      characterId: entry.type === "spendTime" ? "member_b" : null,
    });
    assert.equal(result.funds, initial.funds - entry.cost, entry.variant);
    assert.equal(result.usedActionSlots, 1, entry.variant);
    if (entry.synergy !== undefined) {
      assert.equal(result.groupSynergy, entry.synergy);
      assert.equal(result.condition, entry.condition);
      if (entry.vocalSkill !== undefined) assert.equal(result.vocalSkill, entry.vocalSkill);
      if (entry.danceSkill !== undefined) assert.equal(result.danceSkill, entry.danceSkill);
    } else {
      assert.equal(result.affection.member_b, entry.affection);
      assert.equal(result.trust.member_b, entry.trust);
      assert.equal(result.affection.member_a, initial.affection.member_a);
      assert.equal(result.trust.member_a, initial.trust.member_a);
    }
    if (entry.type === "practice") assert.equal(result.practicedThisWeek, true);
  }
});

test("paid actions reject insufficient funds without consuming a slot and accept exact payment", () => {
  for (const [type, variant, cost] of [
    ["practice", "vocalLesson", 3000],
    ["practice", "danceLesson", 3000],
    ["rest", "care", 2000],
    ["spendTime", "cafe", 1000],
    ["spendTime", "gift", 1500],
  ]) {
    const state = { ...startJob(), funds: cost - 1 };
    const options = { variant, characterId: type === "spendTime" ? "member_c" : null };
    assert.throws(() => game.performAction(state, type, options), /あと1円必要/);
    assert.equal(state.funds, cost - 1);
    assert.equal(state.usedActionSlots, 0);
    assert.equal(game.performAction({ ...state, funds: cost }, type, options).funds, 0);
  }
  assert.throws(() => game.performAction(startJob(), "rest", { variant: "gift" }), /行動の選択肢/);
  assert.throws(() => game.performAction(startJob(), "work", { variant: "lesson" }), /行動の選択肢/);
});

test("paid interaction clamps relationship stats and triggers only the chosen member's scene", () => {
  let state = {
    ...startJob(),
    affection: { member_a: 50, member_b: 99, member_c: 0 },
    trust: { member_a: 20, member_b: 99, member_c: 20 },
  };
  state = game.performAction(state, "spendTime", { characterId: "member_b", variant: "gift" });
  assert.equal(state.affection.member_b, 100);
  assert.equal(state.trust.member_b, 100);
  state = game.triggerStoryEvent(state, "action", "spendTime", { characterId: "member_b", variant: "gift" });
  assert.equal(state.currentEventId, "member_b_intro");
  state = completeCurrentStory(state);
  state = game.performAction(state, "spendTime", { characterId: "member_b", variant: "gift" });
  state = game.triggerStoryEvent(state, "action", "spendTime", { characterId: "member_b", variant: "gift" });
  assert.equal(state.currentEventId, "member_b_gift");
  state = completeCurrentStory(state);
  assert.ok(state.readEventIds.includes("member_b_gift"));
  assert.doesNotThrow(() => game.assertValidGameState(state));
});

test("paid action results and the triggered scene survive save and load", () => {
  const originalStorage = globalThis.localStorage;
  const values = new Map();
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  try {
    let state = game.performAction(startJob(), "spendTime", { characterId: "member_c", variant: "cafe" });
    state = game.triggerStoryEvent(state, "action", "spendTime", { characterId: "member_c", variant: "cafe" });
    game.saveGame("auto", state);
    const restored = game.loadGame("auto");
    assert.equal(restored.funds, 9000);
    assert.equal(restored.affection.member_c, 5);
    assert.equal(restored.trust.member_c, 23);
    assert.equal(restored.usedActionSlots, 1);
    assert.equal(restored.currentEventId, "member_c_intro");
    assert.match(restored.weekActions[0].summary, /カフェ/);
  } finally {
    if (originalStorage === undefined) {
      delete globalThis.localStorage;
    } else {
      globalThis.localStorage = originalStorage;
    }
  }
});

test("consultation keeps a concern active until its story choice resolves it", () => {
  const initial = startJob();
  assert.throws(() => game.performAction(initial, "consult"), /悩みはありません/);

  const withConcern = { ...initial, activeConcerns: ["member_a_concern"] };
  let consulted = game.performAction(withConcern, "consult");
  consulted = game.triggerStoryEvent(consulted, "action", "consult");
  assert.equal(consulted.currentEventId, "member_a_concern_consult");
  assert.deepEqual(consulted.activeConcerns, ["member_a_concern"]);
  assert.match(consulted.weekActions[0].summary, /member_a_concern/);
  consulted = game.advanceStoryLine(consulted);
  consulted = game.chooseStoryOption(consulted, "listen");
  assert.deepEqual(consulted.activeConcerns, []);
  assert.ok(consulted.flags.includes("concern_resolved_member_a"));
  assert.ok(consulted.flags.includes("consulted:member_a_concern"));
});

test("each member's concern consultation offers distinct approaches and records the choice", () => {
  const cases = [
    { memberId: "member_a", choiceId: "listen", affection: 2, trust: 14, groupSynergy: 0 },
    { memberId: "member_a", choiceId: "reassure", affection: 4, trust: 12, groupSynergy: 0 },
    { memberId: "member_a", choiceId: "share_load", affection: 3, trust: 10, groupSynergy: 2 },
    { memberId: "member_b", choiceId: "listen", affection: 2, trust: 14, groupSynergy: 0 },
    { memberId: "member_b", choiceId: "check_in", affection: 3, trust: 12, groupSynergy: 1 },
    { memberId: "member_b", choiceId: "make_space", affection: 3, trust: 10, groupSynergy: 2 },
    { memberId: "member_c", choiceId: "ask_feelings", affection: 3, trust: 14, groupSynergy: 0 },
    { memberId: "member_c", choiceId: "stay_beside", affection: 4, trust: 12, groupSynergy: 0 },
    { memberId: "member_c", choiceId: "share_attention", affection: 2, trust: 10, groupSynergy: 2 },
  ];

  const responses = new Set();
  for (const { memberId, choiceId, affection, trust, groupSynergy } of cases) {
    let state = {
      ...startJob(),
      activeConcerns: [`${memberId}_concern`],
    };
    state = game.performAction(state, "consult");
    state = game.triggerStoryEvent(state, "action", "consult");
    assert.equal(state.currentEventId, `${memberId}_concern_consult`);
    assert.ok(game.getStoryChoices(state).some((choice) => choice.id === choiceId));

    while (state.eventLineIndex < game.getStoryEvent(state.currentEventId).lines.length - 1) {
      state = game.advanceStoryLine(state);
    }
    state = game.chooseStoryOption(state, choiceId);

    assert.equal(state.affection[memberId], affection);
    assert.equal(state.trust[memberId], 20 + trust);
    assert.equal(state.groupSynergy, 50 + groupSynergy);
    assert.deepEqual(state.activeConcerns, []);
    assert.ok(state.flags.includes(`concern_approach_${memberId}_${choiceId}`));
    assert.ok(state.flags.includes(`concern_resolved_${memberId}`));
    assert.equal(state.currentEventId, `${memberId}_concern_response_${choiceId}`);
    const response = game.getStoryEvent(state.currentEventId);
    assert.equal(response.lines[0].speaker, memberId);
    assert.ok(response.lines[0].text);
    responses.add(response.lines[0].text);
    const slotsUsed = state.usedActionSlots;
    state = game.completeStoryEvent(state);
    assert.equal(state.usedActionSlots, slotsUsed);
    assert.equal(state.affection[memberId], affection);
    assert.equal(state.trust[memberId], 20 + trust);
    assert.equal(state.groupSynergy, 50 + groupSynergy);
    assert.equal(state.backlog.at(-1).eventId, response.id);
  }
  assert.equal(responses.size, cases.length);
});

test("consultation response resumes after saving without applying its effects twice", () => {
  const originalStorage = globalThis.localStorage;
  const values = new Map();
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  try {
    let state = { ...startJob(), activeConcerns: ["member_b_concern"] };
    state = game.triggerStoryEvent(game.performAction(state, "consult"), "action", "consult");
    state = game.advanceStoryLine(state);
    state = game.chooseStoryOption(state, "make_space");
    game.saveGame("auto", state);
    const restored = game.loadGame("auto");
    assert.equal(restored.currentEventId, "member_b_concern_response_make_space");
    const finished = game.completeStoryEvent(restored);
    assert.equal(finished.trust.member_b, state.trust.member_b);
    assert.equal(finished.groupSynergy, state.groupSynergy);
    assert.deepEqual(finished.activeConcerns, []);
    assert.deepEqual(finished.backlog.slice(-2).map((entry) => entry.eventId),
      ["member_b_concern_consult", "member_b_concern_response_make_space"]);
  } finally {
    if (originalStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = originalStorage;
  }
});

function makeMemberPromise(memberId = "member_a") {
  let state = {
    ...startJob(),
    currentWeek: 4,
    affection: { ...startJob().affection, [memberId]: 10 },
    trust: { ...startJob().trust, [memberId]: 25 },
    flags: [`met_${memberId}`],
  };
  state = game.triggerStoryEvent(state, "action", "spendTime", { characterId: memberId });
  assert.equal(state.currentEventId, `${memberId}_concern_open`);
  state = game.advanceStoryLine(state);
  return game.chooseStoryOption(state, "promise_time");
}

function finishCurrentWeek(state) {
  return game.resolveWeekendLive(completeWeekdayActions(state), "attend");
}

test("promises are offered once at a time and are fulfilled by any kind of time together", () => {
  for (const [memberId, variant] of [
    ["member_a", "standard"], ["member_b", "cafe"], ["member_c", "gift"],
  ]) {
    let state = makeMemberPromise(memberId);
    assert.deepEqual(state.pendingPromise, { characterId: memberId, dueWeek: 5, status: "pending" });
    const early = game.performAction(state, "spendTime", { characterId: memberId });
    assert.equal(early.pendingPromise.status, "pending");

    state = game.advanceWeek(finishCurrentWeek(state));
    const otherMember = memberId === "member_a" ? "member_b" : "member_a";
    const other = game.performAction(state, "spendTime", { characterId: otherMember });
    assert.equal(other.pendingPromise.status, "pending");

    const previousTrust = state.trust[memberId];
    state = game.performAction(state, "spendTime", { characterId: memberId, variant });
    assert.equal(state.pendingPromise.status, "fulfilled");
    assert.equal(state.trust[memberId], previousTrust + game.ACTION_VARIANTS.spendTime[variant].trust + 3);
    assert.ok(state.flags.includes(`promise_fulfilled_${memberId}`));
    state = game.triggerStoryEvent(state, "action", "spendTime", { characterId: memberId, variant });
    assert.equal(state.currentEventId, `${memberId}_promise_fulfilled`);
    state = game.completeStoryEvent(state);
    assert.equal(state.pendingPromise, null);
    assert.ok(state.readEventIds.includes(`${memberId}_promise_fulfilled`));
  }

  const pending = makeMemberPromise();
  const otherConcern = {
    ...pending,
    currentEventId: "member_b_concern_open",
    eventLineIndex: 1,
    eventShownThisWeek: true,
  };
  assert.ok(!game.getStoryChoices(otherConcern).some((choice) => choice.id === "promise_time"));
  assert.throws(() => game.chooseStoryOption(otherConcern, "promise_time"), /選択肢/);
  const finalWeek = { ...otherConcern, pendingPromise: null, currentWeek: 52 };
  assert.ok(!game.getStoryChoices(finalWeek).some((choice) => choice.id === "promise_time"));
});

test("an unfulfilled promise expires once, while advance notice avoids the trust penalty", () => {
  for (const notified of [false, true]) {
    let state = game.advanceWeek(finishCurrentWeek(makeMemberPromise()));
    const beforeTrust = state.trust.member_a;
    if (notified) {
      state = game.notifyPromise(state);
      assert.equal(state.usedActionSlots, 0);
      assert.throws(() => game.notifyPromise(state), /連絡できる約束/);
    }
    state = finishCurrentWeek(state);
    assert.equal(state.pendingPromise.status, notified ? "notified" : "missed");
    assert.equal(state.trust.member_a, beforeTrust - (notified ? 0 : 2));
    assert.ok(state.flags.includes(`promise_${notified ? "notified" : "missed"}_member_a`));
    state = game.advanceWeek(state);
    state = game.resolveWeekdayLive(state, "rest");
    state = game.performAction(state, "spendTime", { characterId: "member_a" });
    state = game.triggerStoryEvent(state, "action", "spendTime", { characterId: "member_a" });
    assert.equal(state.currentEventId, `member_a_promise_${notified ? "notified" : "missed"}`);
    state = game.completeStoryEvent(state);
    assert.equal(state.pendingPromise, null);
  }
});

test("illness postpones a promise and preserves it through save and load", () => {
  const originalStorage = globalThis.localStorage;
  const values = new Map();
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  try {
    let state = finishCurrentWeek(makeMemberPromise("member_b"));
    state = game.advanceWeek({ ...state, condition: 5 });
    assert.equal(state.illnessActive, true);
    assert.deepEqual(state.pendingPromise, { characterId: "member_b", dueWeek: 6, status: "pending" });
    game.saveGame("1", state);
    state = game.loadGame("1");
    state = game.resolveWeekendLive(state, "rest");
    assert.equal(state.pendingPromise.status, "pending");
    state = game.advanceWeek(state);
    assert.equal(state.pendingPromise.dueWeek, 6);
    state = game.resolveWeekdayLive(state, "rest");
    state = game.performAction(state, "spendTime", { characterId: "member_b" });
    assert.equal(state.pendingPromise.status, "fulfilled");

    assert.throws(() => game.assertValidGameState({
      ...state, pendingPromise: { characterId: "unknown", dueWeek: 6, status: "pending" },
    }), /約束/);
  } finally {
    if (originalStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = originalStorage;
  }
});

test("promises work alongside weekday lives and can expire in the final week", () => {
  let state = {
    ...startJob(),
    currentWeek: 12,
    weekdayLiveResolved: false,
    pendingPromise: { characterId: "member_c", dueWeek: 12, status: "pending" },
  };
  state = game.resolveWeekdayLive(state, "rest");
  assert.equal(state.usedActionSlots, 1);
  state = game.performAction(state, "spendTime", { characterId: "member_c" });
  assert.equal(state.usedActionSlots, 2);
  assert.equal(state.pendingPromise.status, "fulfilled");

  state = {
    ...startJob(),
    currentWeek: 52,
    pendingPromise: { characterId: "member_a", dueWeek: 52, status: "pending" },
  };
  state = finishCurrentWeek(state);
  assert.equal(state.pendingPromise.status, "missed");
  assert.equal(state.trust.member_a, 18);
  assert.ok(state.flags.includes("promise_missed_member_a"));
  assert.doesNotThrow(() => game.beginEnding(state));
});

test("week-start story events are persisted, selectable and added to the backlog", () => {
  let state = startJob();
  state = game.triggerStoryEvent(state, "weekStart");
  assert.equal(state.currentEventId, "campaign52_common_opening");
  assert.equal(game.triggerStoryEvent(state, "weekStart"), state);
  assert.throws(() => game.chooseStoryOption(state, "together"), /最後まで読んで/);

  state = advanceToStoryChoices(state);
  state = game.chooseStoryOption(state, "together");
  assert.equal(state.currentEventId, null);
  assert.equal(state.eventShownThisWeek, true);
  assert.equal(state.groupSynergy, 53);
  assert.deepEqual(state.trust, { member_a: 22, member_b: 22, member_c: 22 });
  assert.deepEqual(state.readEventIds, ["campaign52_common_opening"]);
  assert.equal(state.backlog[0].choiceText, "4人でステージを作りたい");
  assert.doesNotThrow(() => game.assertValidGameState(state));
});

test("week three practice choice reserves a next-week bonus without affecting the current week", () => {
  const weekThree = { ...startJob(), currentWeek: 3, weekStartProcessedFor: 3 };
  const story = advanceToStoryChoices(game.triggerStoryEvent(weekThree, "weekStart"));
  const otherChoice = game.chooseStoryOption(story, "trust");
  assert.equal(otherChoice.practiceBonusWeek, null);
  const chosen = game.chooseStoryOption(story, "practice");
  assert.equal(chosen.practiceBonusWeek, 4);
  assert.equal(chosen.groupSynergy, weekThree.groupSynergy + 4);
  const practiced = game.performAction(chosen, "practice");
  assert.equal(practiced.groupSynergy, chosen.groupSynergy + 1);
  assert.equal(practiced.practiceBonusWeek, 4);
});

test("next-week bonus applies once to each practice variant and respects affordability and stat caps", () => {
  let state = { ...startJob(), currentWeek: 3, weekStartProcessedFor: 3 };
  state = advanceToStoryChoices(game.triggerStoryEvent(state, "weekStart"));
  state = game.chooseStoryOption(state, "practice");
  state = game.performAction(game.performAction(state, "work"), "work");
  state = game.advanceWeek(game.resolveWeekendLive(state, "work"));
  assert.equal(state.practiceBonusWeek, 4);
  const cases = [
    ["standard", "groupSynergy", 3],
    ["vocal", "vocalSkill", 7],
    ["dance", "danceSkill", 7],
    ["vocalLesson", "vocalSkill", 10],
    ["danceLesson", "danceSkill", 10],
  ];
  for (const [variant, stat, gain] of cases) {
    const result = game.performAction(state, "practice", { variant });
    assert.equal(result[stat], state[stat] + gain, variant);
    assert.equal(result.practiceBonusWeek, null, variant);
    assert.match(result.weekActions.at(-1).summary, /練習ボーナス\+2/);
  }
  const capped = game.performAction({ ...state, vocalSkill: 99 }, "practice", { variant: "vocal" });
  assert.equal(capped.vocalSkill, 100);
  assert.equal(capped.practiceBonusWeek, null);
  const noFunds = { ...state, funds: 0 };
  assert.throws(() => game.performAction(noFunds, "practice", { variant: "vocalLesson" }), /所持金/);
  assert.equal(noFunds.practiceBonusWeek, 4);
  const twoSlots = { ...startJob(), currentWeek: 2, practiceBonusWeek: 2 };
  const first = game.performAction(twoSlots, "practice", { variant: "vocal" });
  const second = game.performAction(first, "practice", { variant: "vocal" });
  assert.equal(first.vocalSkill, 52);
  assert.equal(second.vocalSkill, 57);
});

test("unused next-week bonus expires after the weekend, including during illness", () => {
  let state = { ...startJob(), currentWeek: 3, weekStartProcessedFor: 3, condition: 10 };
  state = advanceToStoryChoices(game.triggerStoryEvent(state, "weekStart"));
  state = game.chooseStoryOption(state, "practice");
  state = game.performAction(game.performAction(state, "work"), "work");
  state = game.advanceWeek(game.resolveWeekendLive(state, "work"));
  assert.equal(state.illnessActive, true);
  assert.equal(state.practiceBonusWeek, 4);
  assert.throws(() => game.performAction(state, "practice"), /療養中/);
  assert.equal(state.practiceBonusWeek, 4);
  state = game.resolveWeekendLive(state, "rest");
  assert.equal(state.practiceBonusWeek, null);
  state = game.advanceWeek(state);
  assert.equal(state.practiceBonusWeek, null);
  const ordinary = { ...completeWeekdayActions(startJob()), currentWeek: 2, practiceBonusWeek: 2 };
  assert.equal(game.resolveWeekendLive(ordinary, "work").practiceBonusWeek, null);
});

test("next-week bonus persists across saves", () => {
  const originalStorage = globalThis.localStorage;
  const values = new Map();
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  try {
    let state = { ...startJob(), currentWeek: 3, weekStartProcessedFor: 3 };
    state = advanceToStoryChoices(game.triggerStoryEvent(state, "weekStart"));
    state = game.chooseStoryOption(state, "practice");
    game.saveGame("auto", state);
    state = game.loadGame("auto");
    assert.equal(state.practiceBonusWeek, 4);
    state = game.performAction(game.performAction(state, "work"), "work");
    state = game.advanceWeek(game.resolveWeekendLive(state, "work"));
    game.saveGame("auto", state);
    state = game.loadGame("auto");
    assert.equal(state.practiceBonusWeek, 4);
    state = game.performAction(state, "practice");
    game.saveGame("auto", state);
    assert.equal(game.loadGame("auto").practiceBonusWeek, null);

    assert.throws(() => game.assertValidGameState({ ...state, practiceBonusWeek: 8 }), /練習ボーナス/);
  } finally {
    if (originalStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = originalStorage;
  }
});

test("story backgrounds resolve to existing local image files", () => {
  const backgroundIds = new Set([
    "studio", "backstage", "stage", "street", "cafe", "office",
    "station", "rooftop", "recording_booth", "riverside",
  ]);
  for (const event of storyData.events) {
    if (event.backgroundId != null) {
      assert.equal(backgroundIds.has(event.backgroundId), true);
    }
  }

  for (const backgroundId of [...backgroundIds, "unset"]) {
    const imagePath = path.join(__dirname, "..", "assets", "images", "backgrounds", `${backgroundId}.png`);
    assert.equal(fs.existsSync(imagePath), true, `missing background: ${backgroundId}`);
  }
});

test("member intro events use their assigned backgrounds for every line", () => {
  const expectedBackgrounds = {
    member_a_intro: "station",
    member_b_intro: "riverside",
    member_c_intro: "street",
  };

  for (const [eventId, backgroundId] of Object.entries(expectedBackgrounds)) {
    const event = storyData.events.find(({ id }) => id === eventId);
    assert.ok(event, `missing event: ${eventId}`);
    for (const line of event.lines) {
      assert.equal(storyData.resolveStoryBackground(event, line), backgroundId);
    }
  }
});

test("shared story background resolution respects line overrides and validates IDs", () => {
  const event = { id: "example", backgroundId: "studio" };
  assert.equal(storyData.resolveStoryBackground(event, {}), "studio");
  assert.equal(storyData.resolveStoryBackground(event, { backgroundId: "cafe" }), "cafe");
  assert.equal(storyData.resolveStoryBackground(event, { backgroundId: null }), null);
  assert.equal(storyData.resolveStoryBackground({ id: "example" }, {}), "unset");
  assert.equal(storyData.resolveStoryBackground({ id: "example", backgroundId: null }, {}), null);
  for (const backgroundId of ["station", "rooftop", "recording_booth", "riverside"]) {
    assert.equal(storyData.resolveStoryBackground({ id: "example", backgroundId }, {}), backgroundId);
  }
  assert.throws(() => storyData.resolveStoryBackground(event, { backgroundId: "invalid" }), TypeError);
  assert.throws(() => storyData.resolveStoryBackground({ id: "example", backgroundId: "invalid" }, {}), TypeError);
});

test("story portraits persist through player and narrator lines and reset for each event", () => {
  for (const characterId of ["member_a", "member_b", "member_c", "manager"]) {
    const event = {
      id: "portrait_persistence",
      lines: [
        { speaker: "narrator" },
        { speaker: characterId, expression: "smile" },
        { speaker: "player" },
        { speaker: "narrator" },
        { speaker: characterId },
      ],
    };
    assert.equal(storyData.resolveStoryPortraitAt(event, 0), null);
    for (let index = 1; index < event.lines.length; index += 1) {
      assert.deepEqual(storyData.resolveStoryPortraitAt(event, index), { characterId, expression: "smile" });
    }
    assert.equal(storyData.resolveStoryPortraitAt({ id: "next_event", lines: [{ speaker: "player" }] }, 0), null);
  }
});

test("story portrait overrides hide, replace and update the displayed character", () => {
  const event = {
    id: "portrait_overrides",
    lines: [
      { speaker: "member_a", expression: "smile" },
      { speaker: "player", expression: "troubled" },
      { speaker: "narrator", portraitId: null },
      { speaker: "player" },
      { speaker: "member_b" },
      { speaker: "narrator", portraitId: "manager", expression: "serious" },
      { speaker: "member_c", portraitId: null },
      { speaker: "member_c" },
    ],
  };
  const expected = [
    { characterId: "member_a", expression: "smile" },
    { characterId: "member_a", expression: "troubled" },
    null,
    null,
    { characterId: "member_b", expression: "normal" },
    { characterId: "manager", expression: "serious" },
    null,
    { characterId: "member_c", expression: "normal" },
  ];
  assert.deepEqual(expected.map((_, index) => storyData.resolveStoryPortraitAt(event, index)), expected);
  assert.throws(() => storyData.resolveStoryPortraitAt(event, event.lines.length), RangeError);
  assert.throws(() => storyData.resolveStoryPortraitAt({
    id: "invalid_expression", lines: [{ speaker: "player", expression: "invalid" }],
  }, 0), TypeError);
});

test("event portrait defaults do not undo an explicit hide on later narration", () => {
  const event = {
    id: "portrait_default",
    portraitId: "manager",
    expression: "serious",
    lines: [
      { speaker: "narrator" },
      { speaker: "player", portraitId: null },
      { speaker: "narrator" },
      { speaker: "manager" },
    ],
  };
  assert.deepEqual(storyData.resolveStoryPortraitAt(event, 0), { characterId: "manager", expression: "serious" });
  assert.equal(storyData.resolveStoryPortraitAt(event, 2), null);
  assert.deepEqual(storyData.resolveStoryPortraitAt(event, 3), { characterId: "manager", expression: "serious" });
});

test("background preview searches, filters and navigates without accessing saves", () => {
  class FakeElement {
    constructor() {
      this.value = "";
      this.textContent = "";
      this.children = [];
      this.handlers = {};
      this.hidden = false;
      this.disabled = false;
    }
    addEventListener(type, handler) { this.handlers[type] = handler; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    trigger(type) { this.handlers[type](); }
  }
  const elements = Object.fromEntries([
    "search", "background-filter", "event", "previous-event", "next-event",
    "previous-line", "next-line", "count", "metadata", "stage", "visual",
    "background", "image-error", "speaker", "text", "choices",
  ].map((id) => [id, new FakeElement()]));
  elements["background-filter"].value = "all";
  const source = fs.readFileSync(path.join(__dirname, "..", "background-preview.js"), "utf8");
  const context = {
    StoryEvents: storyData,
    document: {
      getElementById: (id) => elements[id],
      createElement: () => new FakeElement(),
    },
  };
  Object.defineProperty(context, "localStorage", {
    get() { throw new Error("preview must not access saves"); },
  });
  const originalEvents = JSON.stringify(storyData.events);
  vm.runInNewContext(source, context);

  elements.search.value = "member_a_cafe";
  elements.search.trigger("input");
  assert.match(elements.metadata.textContent, /member_a_cafe.*背景: cafe/);
  assert.equal(elements.background.src, storyData.backgroundPaths.cafe);
  elements["next-line"].trigger("click");
  assert.match(elements.metadata.textContent, /2行目/);
  elements["previous-line"].trigger("click");
  assert.match(elements.metadata.textContent, /1行目/);

  elements.search.value = "campaign52_common_opening";
  elements.search.trigger("input");
  while (!elements["next-line"].disabled) elements["next-line"].trigger("click");
  assert.equal(elements.choices.hidden, false);
  assert.equal(elements.choices.children[1].children.length, 2);

  elements.search.value = "";
  elements["background-filter"].value = "unset";
  elements["background-filter"].trigger("change");
  const unsetCount = storyData.events.filter((event) =>
    event.lines.some((line) => storyData.resolveStoryBackground(event, line) === "unset")).length;
  assert.match(elements.count.textContent, new RegExp(`^${unsetCount}件`));
  elements.search.value = "no_such_event";
  elements.search.trigger("input");
  assert.equal(elements.stage.hidden, true);
  assert.equal(elements.event.disabled, true);
  assert.equal(JSON.stringify(storyData.events), originalEvents);
});

test("the content pack contains only 52-week and shared events", () => {
  const eventIds = storyData.events.map((event) => event.id);
  assert.equal(new Set(eventIds).size, eventIds.length);
  assert.ok(storyData.events.every((event) => event.campaignWeeks === undefined || event.campaignWeeks === 52));
  assert.ok(eventIds.every((id) => !/^(common_opening|common_midpoint|week_\d+_story|live_week_\d+_(?:high_|absence_)?after|weekday_live_\d+_(?:absence_)?after)$/.test(id)));
  assert.equal(storyData.events.filter((event) => /^campaign52_live_week_\d+_after$/.test(event.id)).length, 52);
  assert.deepEqual(
    storyData.events.filter((event) => /^campaign52_weekday_live_\d+_after$/.test(event.id)).map((event) => event.week),
    [6, 12, 19, 25, 32, 38, 45, 51],
  );
  assert.equal(storyData.members.length, 3);
  const hinata = storyData.members.find((member) => member.id === "member_c");
  assert.match(hinata.profile, /高校時代からの友達/);
  assert.match(hinata.introText, /高校時代からの友達/);
  assert.match(hinata.introReply, /昔から知ってるあなた/);
  for (const week of [8, 10]) {
    const event = storyData.events.find((candidate) => candidate.id === `campaign52_week_${week}_story`);
    assert.ok(event.lines.some((line) => /高校時代|高校の頃|昔から/.test(line.text)), `week ${week}`);
  }
  assert.equal(Object.keys(storyData.guestGroups).length, 6);
  for (const member of storyData.members) {
    for (const suffix of [
      "intro",
      "concern_open",
      "concern_consult",
      "route_choice",
      "romance_growth",
      "romance_growth_midyear",
      "romance_growth_future",
      "friendship_growth",
    ]) {
      assert.ok(eventIds.includes(`${member.id}_${suffix}`));
    }
  }
  assert.equal(game.getLiveDetails(6, "weekday").venue, "新宿LOFT");
  assert.equal(game.getLiveDetails(52, "oneMan").venue, "渋谷WWW");
  assert.equal(game.getLiveDetails(52, "oneMan").dateLabel, "12月31日（土）");
  assert.throws(() => game.getLiveDetails(2, "weekday"), /ライブ情報/);
  assert.ok(storyData.events.every((event) => event.lines.length > 0
    && event.lines.every((line) => line.speaker && line.text)
    && event.choices.every((choice) => choice.id && choice.text)));
});

test("member and live-triggered scenes can follow the weekly story", () => {
  let state = startJob();
  state = completeCurrentStory(game.triggerStoryEvent(state, "weekStart"));

  state = game.performAction(state, "spendTime", { characterId: "member_a" });
  state = game.triggerStoryEvent(state, "action", "spendTime");
  assert.equal(state.currentEventId, "member_a_intro");
  state = completeCurrentStory(state);
  assert.equal(state.affection.member_a, 7);
  assert.equal(state.trust.member_a, 30);

  state = game.performAction(state, "rest");
  state = game.resolveWeekendLive(state, "attend");
  state = game.triggerStoryEvent(state, "live", "weekend");
  assert.equal(state.currentEventId, "campaign52_live_week_1_after");
  state = completeCurrentStory(state);
  assert.equal(state.backlog.at(-1).eventId, "campaign52_live_week_1_after");
  assert.doesNotThrow(() => game.assertValidGameState(state));
});

test("vocal skill unlocks a story choice and the choice can improve the skill", () => {
  const start = {
    ...startJob(),
    currentWeek: 23,
    weekStartProcessedFor: 22,
  };
  const eventState = game.triggerStoryEvent(game.startCurrentWeek(start), "weekStart");
  assert.equal(game.getStoryEvent(eventState.currentEventId).id, "campaign52_week_7_story");
  const basicChoices = game.getStoryChoices(eventState).map((choice) => choice.id);
  assert.ok(basicChoices.includes("listen_to_voice"));
  assert.ok(!basicChoices.includes("work_on_voice"));

  const skilled = { ...eventState, vocalSkill: 50 };
  assert.ok(game.getStoryChoices(skilled).some((choice) => choice.id === "work_on_voice"));
  const lastLine = advanceToStoryChoices(skilled);
  const improved = game.chooseStoryOption(lastLine, "work_on_voice");
  assert.equal(improved.vocalSkill, 52);
});

test("live-after scenes branch on attendance and performance rating", () => {
  const readyState = {
    ...startJob(),
    usedActionSlots: 2,
    weekActions: [
      { type: "practice", characterId: null, summary: "練習した" },
      { type: "rest", characterId: null, summary: "休息した" },
    ],
    practicedThisWeek: true,
    groupSynergy: 100,
    condition: 100,
  };
  const successfulLive = game.resolveWeekendLive(readyState, "attend");
  assert.ok(successfulLive.liveHistory.at(-1).rating >= 70);
  assert.equal(game.triggerStoryEvent(successfulLive, "live", "weekend").currentEventId, "campaign52_live_week_1_high_after");

  const missedLive = game.resolveWeekendLive(readyState, "work");
  assert.equal(game.triggerStoryEvent(missedLive, "live", "weekend").currentEventId, "campaign52_live_week_1_absence_after");
});

test("all live-after individual choices update the featured member", () => {
  const liveEvents = storyData.events.filter((event) => event.trigger === "live");
  assert.equal(liveEvents.filter((event) => event.campaignWeeks === 52).length, 172);
  for (const event of liveEvents) {
    const memberId = event.lines[0].speaker;
    assert.ok(game.CHARACTER_IDS.includes(memberId), event.id);
    for (const choice of event.choices.filter((option) =>
      option.effects.affection !== undefined || option.effects.trust !== undefined)) {
      const state = {
        ...game.startCurrentWeek(game.createInitialGameState(game.JOB_TYPES.PART_TIME, event.campaignWeeks)),
        seasonChallenge: null,
        currentWeek: event.week,
        currentEventId: event.id,
        eventLineIndex: event.lines.length - 1,
        eventShownThisWeek: true,
      };
      const result = game.chooseStoryOption(state, choice.id);
      for (const id of game.CHARACTER_IDS) {
        assert.equal(result.affection[id], state.affection[id]
          + (id === memberId ? choice.effects.affection ?? 0 : 0), `${event.id}/${choice.id}/${id} affection`);
        assert.equal(result.trust[id], state.trust[id]
          + (id === memberId ? choice.effects.trust ?? 0 : 0), `${event.id}/${choice.id}/${id} trust`);
      }
      assert.equal(result.currentEventId, null);
      assert.equal(result.backlog.at(-1).eventId, event.id);
    }
  }
});

test("a saved live-after scene resumes at the individual choice", () => {
  const originalStorage = globalThis.localStorage;
  const values = new Map();
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  try {
    let state = completeWeekdayActions(startJob());
    state = game.resolveWeekendLive(state, "attend");
    state = game.triggerStoryEvent(state, "live", "weekend");
    state = game.advanceStoryLine(state);
    game.saveGame("auto", state);

    const restored = game.loadGame("auto");
    const result = game.chooseStoryOption(restored, "thank_member");
    assert.equal(result.affection.member_a, restored.affection.member_a + 2);
    assert.equal(result.trust.member_a, restored.trust.member_a + 2);
    assert.equal(result.currentEventId, null);
  } finally {
    if (originalStorage === undefined) {
      delete globalThis.localStorage;
    } else {
      globalThis.localStorage = originalStorage;
    }
  }
});

test("event conditions prioritize a member concern before a route choice", () => {
  let state = startJob();
  state = {
    ...state,
    currentWeek: 4,
    affection: { ...state.affection, member_a: 20 },
    trust: { ...state.trust, member_a: 30 },
    flags: ["met_member_a"],
  };
  state = game.triggerStoryEvent(state, "action", "spendTime");
  assert.equal(state.currentEventId, "member_a_concern_open");
  state = game.advanceStoryLine(state);
  state = game.chooseStoryOption(state, "stay");
  assert.deepEqual(state.activeConcerns, ["member_a_concern"]);

  const consultation = {
    ...state,
    currentWeek: 5,
    eventShownThisWeek: false,
  };
  const consulted = game.triggerStoryEvent(consultation, "action", "consult");
  assert.equal(consulted.currentEventId, "member_a_concern_consult");
});

test("accepted romance locks one route, and other members retain friendship choices", () => {
  let state = startJob();
  state = {
    ...state,
    currentWeek: 4,
    affection: { ...state.affection, member_a: 30 },
    trust: { ...state.trust, member_a: 40 },
    flags: ["met_member_a", "concern_opened_member_a"],
  };
  state = game.triggerStoryEvent(state, "action", "spendTime");
  assert.equal(state.currentEventId, "member_a_route_choice");
  state = game.chooseStoryOption(state, "romance");
  assert.equal(state.selectedRoute, "member_a");
  assert.equal(state.affection.member_a, 38);
  assert.equal(state.trust.member_a, 50);
  assert.ok(state.flags.includes("romance_path_member_a"));
  assert.equal(state.currentEventId, "member_a_route_yes_none");
  state = completeCurrentStory(state);

  const nextWeek = {
    ...state,
    currentWeek: 5,
    eventShownThisWeek: false,
    affection: { ...state.affection, member_b: 20 },
    trust: { ...state.trust, member_b: 30 },
    flags: [...state.flags, "met_member_b", "concern_opened_member_b"],
  };
  const friendshipEvent = game.triggerStoryEvent(nextWeek, "action", "spendTime");
  assert.equal(friendshipEvent.currentEventId, "member_b_route_choice");
  assert.deepEqual(game.getStoryChoices(friendshipEvent).map((choice) => choice.id), ["friendship"]);
  const friendshipState = game.chooseStoryOption(friendshipEvent, "friendship");
  assert.equal(friendshipState.selectedRoute, "member_a");
  assert.ok(friendshipState.flags.includes("friendship_path_member_b"));
  assert.equal(friendshipState.currentEventId, "member_b_route_friendship_response");
});

test("romance follow-up events unlock in order through interactions with the selected member", () => {
  for (const memberId of game.CHARACTER_IDS) {
    const romanceFlag = `romance_path_${memberId}`;
    const firstStageFlag = `romance_growth_${memberId}`;
    const midyearFlag = `romance_growth_midyear_${memberId}`;
    const futureFlag = `romance_growth_future_${memberId}`;
    let state = {
      ...startJob(),
      currentWeek: 25,
      selectedRoute: memberId,
      flags: [`route_decided_${memberId}`, romanceFlag, firstStageFlag],
    };

    assert.equal(
      game.triggerStoryEvent(state, "action", "spendTime", { characterId: memberId }).currentEventId,
      null,
    );
    assert.equal(
      game.triggerStoryEvent(state, "action", "spendTime", {
        characterId: game.CHARACTER_IDS.find((id) => id !== memberId),
      }).currentEventId,
      null,
    );

    state = { ...state, currentWeek: 26 };
    state = game.triggerStoryEvent(state, "action", "spendTime", { characterId: memberId });
    assert.equal(state.currentEventId, `${memberId}_romance_growth_midyear`);
    state = advanceToStoryChoices(state);
    state = completeCurrentStory(game.chooseStoryOption(state, "continue_together"));
    assert.ok(state.flags.includes(midyearFlag));
    assert.equal(
      game.triggerStoryEvent(state, "action", "spendTime", { characterId: memberId }).currentEventId,
      null,
    );

    state = { ...state, currentWeek: 43 };
    assert.equal(
      game.triggerStoryEvent(state, "action", "spendTime", { characterId: memberId }).currentEventId,
      null,
    );
    state = { ...state, currentWeek: 44 };
    state = game.triggerStoryEvent(state, "action", "spendTime", { characterId: memberId });
    assert.equal(state.currentEventId, `${memberId}_romance_growth_future`);
    state = advanceToStoryChoices(state);
    state = completeCurrentStory(game.chooseStoryOption(state, "continue_together"));
    assert.ok(state.flags.includes(futureFlag));
    assert.equal(
      game.triggerStoryEvent(state, "action", "spendTime", { characterId: memberId }).currentEventId,
      null,
    );
  }
});

test("romance answers use pre-choice affinity and trust boundaries for all members", () => {
  for (const memberId of game.CHARACTER_IDS) {
    for (const [affection, trust, accepted] of [[29, 40, false], [30, 39, false], [30, 40, true]]) {
      let state = {
        ...startJob(),
        currentWeek: 4,
        affection: { ...startJob().affection, [memberId]: affection },
        trust: { ...startJob().trust, [memberId]: trust },
        flags: [`met_${memberId}`, `concern_opened_${memberId}`],
      };
      state = game.triggerStoryEvent(state, "action", "spendTime", { characterId: memberId });
      assert.equal(state.currentEventId, `${memberId}_route_choice`);
      state = game.chooseStoryOption(state, "romance");
      assert.equal(state.selectedRoute, accepted ? memberId : null);
      assert.equal(state.affection[memberId], affection + (accepted ? 8 : 0));
      assert.equal(state.trust[memberId], trust + (accepted ? 10 : 0));
      assert.equal(state.currentEventId, `${memberId}_route_${accepted ? "yes" : "not_yet"}_none`);
      assert.equal(state.routeRetryWeek[memberId], accepted ? 0 : 5);
      assert.equal(state.flags.includes(`route_decided_${memberId}`), accepted);
    }
  }
});

test("later and not-yet responses allow retry from next week without locking friendship", () => {
  for (const choiceId of ["later", "romance"]) {
    let state = {
      ...startJob(),
      currentWeek: 4,
      affection: { ...startJob().affection, member_a: 20 },
      trust: { ...startJob().trust, member_a: 30 },
      flags: ["met_member_a", "concern_opened_member_a"],
    };
    state = game.triggerStoryEvent(state, "action", "spendTime", { characterId: "member_a" });
    state = game.chooseStoryOption(state, choiceId);
    assert.equal(state.currentEventId, `member_a_route_${choiceId === "later" ? "later_response" : "not_yet_none"}`);
    assert.equal(state.selectedRoute, null);
    state = completeCurrentStory(state);
    assert.ok(state.readEventIds.includes("member_a_route_choice"));
    assert.notEqual(game.triggerStoryEvent(state, "action", "spendTime", { characterId: "member_a" }).currentEventId,
      "member_a_route_choice");
    state = { ...state, currentWeek: 5 };
    state = game.triggerStoryEvent(state, "action", "spendTime", { characterId: "member_a" });
    assert.equal(state.currentEventId, "member_a_route_choice");
    state = game.chooseStoryOption(state, "friendship");
    assert.equal(state.currentEventId, "member_a_route_friendship_response");
    assert.ok(state.flags.includes("friendship_path_member_a"));
    assert.equal(state.selectedRoute, null);
  }
});

test("a declined romance can be accepted after an actual next-week interaction", () => {
  let state = {
    ...startJob(),
    currentWeek: 4,
    affection: { ...startJob().affection, member_a: 29 },
    trust: { ...startJob().trust, member_a: 40 },
    flags: ["met_member_a", "concern_opened_member_a"],
  };
  state = game.triggerStoryEvent(state, "action", "spendTime", { characterId: "member_a" });
  state = completeCurrentStory(game.chooseStoryOption(state, "romance"));
  state = game.advanceWeek(finishCurrentWeek(state));
  state = game.performAction(state, "spendTime", { characterId: "member_a" });
  state = game.triggerStoryEvent(state, "action", "spendTime", { characterId: "member_a" });
  assert.equal(state.currentEventId, "member_a_route_choice");
  state = game.chooseStoryOption(state, "romance");
  assert.equal(state.currentEventId, "member_a_route_yes_none");
  assert.equal(state.selectedRoute, "member_a");
});

test("deferring in the final week leaves the ending available without a selected route", () => {
  let state = {
    ...startJob(),
    currentWeek: 52,
    affection: { ...startJob().affection, member_a: 30 },
    trust: { ...startJob().trust, member_a: 40 },
    flags: ["met_member_a", "concern_opened_member_a"],
  };
  state = game.triggerStoryEvent(state, "action", "spendTime", { characterId: "member_a" });
  state = completeCurrentStory(game.chooseStoryOption(state, "later"));
  assert.equal(state.routeRetryWeek.member_a, 53);
  state = finishCurrentWeek(state);
  assert.equal(game.beginEnding(state).selectedRoute, null);
});

test("response remembers consultation and promises and survives save and load", () => {
  const originalStorage = globalThis.localStorage;
  const values = new Map();
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  try {
    for (const [memoryFlag, suffix] of [
      ["consulted:member_b_concern", "consulted"],
      ["promise_fulfilled_member_b", "fulfilled"],
      ["promise_missed_member_b", "missed"],
      ["promise_notified_member_b", "notified"],
    ]) {
      let state = {
        ...startJob(),
        currentWeek: 4,
        affection: { ...startJob().affection, member_b: 30 },
        trust: { ...startJob().trust, member_b: 40 },
        flags: ["met_member_b", "concern_opened_member_b", memoryFlag],
      };
      state = game.triggerStoryEvent(state, "action", "spendTime", { characterId: "member_b" });
      state = game.chooseStoryOption(state, "romance");
      assert.equal(state.currentEventId, `member_b_route_yes_${suffix}`);
      game.saveGame("1", state);
      const restored = game.loadGame("1");
      assert.equal(restored.currentEventId, state.currentEventId);
      assert.equal(restored.selectedRoute, "member_b");
      assert.equal(completeCurrentStory(restored).backlog.at(-1).eventId, state.currentEventId);
    }
    let retry = {
      ...startJob(),
      currentWeek: 4,
      affection: { ...startJob().affection, member_a: 20 },
      trust: { ...startJob().trust, member_a: 30 },
      flags: ["met_member_a", "concern_opened_member_a"],
    };
    retry = game.triggerStoryEvent(retry, "action", "spendTime", { characterId: "member_a" });
    retry = completeCurrentStory(game.chooseStoryOption(retry, "later"));
    game.saveGame("1", retry);
    retry = game.loadGame("1");
    assert.equal(retry.routeRetryWeek.member_a, 5);
    assert.notEqual(game.triggerStoryEvent(retry, "action", "spendTime", { characterId: "member_a" }).currentEventId,
      "member_a_route_choice");
  } finally {
    if (originalStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = originalStorage;
  }
});

test("ending selection requires an explicit friendship choice for the friendship ending", () => {
  const base = completedCampaign();
  const romanticState = setFinalRating({
    ...base,
    selectedRoute: "member_a",
    affection: { ...base.affection, member_a: 60 },
    trust: { ...base.trust, member_a: 50 },
  }, 30);
  assert.equal(game.beginEnding(romanticState).endingId, "ending_romance_low_live");

  const romanceWithSuccessfulLive = setFinalRating(romanticState, 40);
  assert.equal(game.beginEnding(romanceWithSuccessfulLive).endingId, "ending_romance");

  const passiveTrust = setFinalRating({
    ...base,
    trust: { member_a: 60, member_b: 20, member_c: 20 },
    flags: base.flags.filter((flag) => !flag.startsWith("friendship_path_")),
  }, 70);
  assert.equal(game.beginEnding(passiveTrust).endingId, "ending_group");

  const friendshipState = setFinalRating({
    ...base,
    trust: { member_a: 60, member_b: 20, member_c: 20 },
    flags: [...base.flags, "friendship_path_member_a"],
  }, 40);
  assert.equal(game.beginEnding(friendshipState).endingId, "ending_friend");

  const lowTrust = setFinalRating({
    ...base,
    trust: { member_a: 59, member_b: 20, member_c: 20 },
    flags: base.flags.filter((flag) => !flag.startsWith("friendship_path_")),
  }, 70);
  assert.equal(game.beginEnding(lowTrust).endingId, "ending_group");

  assert.equal(game.beginEnding(setFinalRating(base, 70)).endingId, "ending_group");
  assert.equal(game.beginEnding(setFinalRating(base, 60)).endingId, "ending_normal");
  assert.equal(game.beginEnding({ ...base, condition: 20 }).endingId, "ending_rebuild");
});

test("ending completion locks campaign state and is stored in the backlog", () => {
  let state = game.beginEnding(setFinalRating(completedCampaign(), 70));
  assert.equal(state.currentEventId, "ending_group");
  assert.throws(() => game.completeStoryEvent(state), /最後まで読んで/);
  state = game.advanceStoryLine(state);
  state = game.completeStoryEvent(state);
  assert.equal(state.campaignFinished, true);
  assert.equal(state.currentEventId, null);
  assert.equal(state.backlog.at(-1).eventId, "ending_group");
  assert.doesNotThrow(() => game.assertValidGameState(state));
});

test("final challenge is an additional ending assessment without changing the ending", () => {
  const base = completedCampaign();
  const addChallenge = (rating, includeChallengeTarget = true) => setFinalRating({
    ...base,
    liveHistory: base.liveHistory.map((record, index) => index === base.liveHistory.length - 1
      ? { ...record, strategy: "challenge", ...(includeChallengeTarget ? { challengeTarget: 73 } : {}) }
      : record),
  }, rating);

  const succeeded = addChallenge(73);
  const failed = addChallenge(72);
  assert.deepEqual(game.getCampaignSummary(succeeded).finalChallenge, { target: 73, succeeded: true });
  assert.deepEqual(game.getCampaignSummary(failed).finalChallenge, { target: 73, succeeded: false });
  assert.equal(game.beginEnding(succeeded).endingId, "ending_group");
  assert.equal(game.beginEnding(failed).endingId, "ending_group");

  const legacyChallenge = addChallenge(70, false);
  assert.deepEqual(game.getCampaignSummary(legacyChallenge).finalChallenge, { target: 70, succeeded: true });
  assert.equal(game.getCampaignSummary(base).finalChallenge, null);
});

test("campaign can progress through triggered stories and reach its selected ending", () => {
  let state = game.startCurrentWeek(game.createInitialGameState(game.JOB_TYPES.PART_TIME));
  state = completeCurrentStory(game.triggerStoryEvent(state, "weekStart"));

  for (let week = 1; week <= game.MAX_WEEKS; week += 1) {
    if (state.seasonChallenge?.goalId === null) {
      state = game.chooseSeasonGoal(state, game.getSeasonStatus(state).goals[0].id);
    }
    if (!state.weekdayLiveResolved) {
      state = game.resolveWeekdayLive(state, "attend");
      state = game.triggerStoryEvent(state, "live", "weekday");
      assert.match(state.currentEventId, /^campaign52_weekday_live_/);
      state = completeCurrentStory(state);
    }
    state = game.performAction(state, "spendTime", { characterId: "member_a" });
    state = completeCurrentStory(game.triggerStoryEvent(state, "action", "spendTime"));
    while (state.usedActionSlots < game.ACTION_SLOTS_PER_WEEK) {
      state = game.performAction(state, "rest");
    }
    state = game.resolveWeekendLive(state, "attend");
    state = game.triggerStoryEvent(state, "live", state.liveHistory.at(-1).liveType);
    assert.match(state.currentEventId, /^campaign52_live_week_/);
    state = completeCurrentStory(state);
    if (week < game.MAX_WEEKS) {
      state = game.advanceWeek(state);
      state = completeCurrentStory(game.triggerStoryEvent(state, "weekStart"));
    }
  }

  state = completeCurrentStory(game.beginEnding(state));
  assert.equal(state.campaignFinished, true);
  assert.equal(state.selectedRoute, "member_a");
  assert.equal(state.endingId, "ending_romance");
  assert.equal(state.liveHistory.length, 60);
  assert.deepEqual(state.liveHistory.filter((record) => record.liveType === "hosted").map((record) => record.week), [13, 26, 39]);
  assert.equal(state.liveHistory.at(-1).week, 52);
  assert.equal(state.liveHistory.at(-1).liveType, "oneMan");
  assert.ok(state.backlog.length >= 5);
  assert.doesNotThrow(() => game.assertValidGameState(state));
});

test("absent campaign and shared live choices do not cap trust without individual actions", () => {
  let state = game.startCurrentWeek(game.createInitialGameState(game.JOB_TYPES.PART_TIME));
  state = completeCurrentStory(game.triggerStoryEvent(state, "weekStart"));

  for (let week = 1; week <= game.MAX_WEEKS; week += 1) {
    if (state.seasonChallenge?.goalId === null) {
      state = game.chooseSeasonGoal(state, game.getSeasonStatus(state).goals[0].id);
    }
    if (!state.weekdayLiveResolved) {
      state = game.resolveWeekdayLive(state, "rest");
      state = completeCurrentStory(game.triggerStoryEvent(state, "live", "weekday"));
    }
    while (state.usedActionSlots < game.ACTION_SLOTS_PER_WEEK) {
      state = game.performAction(state, "rest");
    }
    state = game.resolveWeekendLive(state, "rest");
    state = completeCurrentStory(game.triggerStoryEvent(state, "live", state.liveHistory.at(-1).liveType));
    if (week < game.MAX_WEEKS) {
      state = game.advanceWeek(state);
      state = completeCurrentStory(game.triggerStoryEvent(state, "weekStart"));
    }
  }

  const ending = game.beginEnding(state);
  assert.ok(Math.max(...Object.values(ending.trust)) < 100);
  assert.equal(ending.flags.some((flag) => flag.startsWith("friendship_path_")), false);
  assert.equal(ending.endingId, "ending_group_absent");
});

function completed52(finalChoice = "attend") {
  let state = game.startCurrentWeek(game.createInitialGameState(game.JOB_TYPES.PART_TIME));
  for (let week = 1; week <= 52; week += 1) {
    if (state.seasonChallenge?.goalId === null) {
      state = game.chooseSeasonGoal(state, game.getSeasonStatus(state).goals[0].id);
    }
    state = completeWeekdayActions(state);
    state = game.resolveWeekendLive(state, week === 52 ? finalChoice : "attend");
    if (week < 52) state = game.advanceWeek(state);
  }
  return state;
}

function setMilestoneRatings(state, ratings) {
  const weeks = [13, 26, 39, 52];
  return {
    ...state,
    liveHistory: state.liveHistory.map((record) => {
      const index = weeks.indexOf(record.week);
      if (index < 0 || record.liveType === "weekday") return record;
      const rating = ratings[index];
      const rank = rating >= 90 ? "大成功" : rating >= 70 ? "好評" : rating >= 40 ? "成功" : "要改善";
      return { ...record, rating, rank,
        liveIncome: game.getLiveIncome(record.liveType, record.attended, rating) };
    }),
  };
}

test("52-week endings reflect four milestone results while preserving relationship priorities", () => {
  const base = completed52();
  const strong = setMilestoneRatings(base, [70, 80, 74, 38]);
  const summary = game.getCampaignSummary(strong);
  assert.deepEqual(summary.milestones.map((item) => item.week), [13, 26, 39, 52]);
  assert.equal(summary.successes, 3);
  assert.equal(summary.assessment, "strong");
  assert.equal(game.beginEnding(strong).endingId, "ending_group_journey");
  const mixed = setMilestoneRatings(base, [70, 80, 69, 38]);
  assert.equal(game.getCampaignSummary(mixed).assessment, "mixed");
  assert.equal(game.beginEnding(mixed).endingId, "ending_normal");
  assert.equal(game.getCampaignSummary(setMilestoneRatings(base, [70, 69, 69, 38])).assessment, "mixed");
  assert.equal(game.getCampaignSummary(setMilestoneRatings(base, [70, 70, 70, 70])).successes, 4);
  assert.equal(game.getCampaignSummary(setMilestoneRatings(base, [69, 69, 69, 38])).assessment, "difficult");
  const romance = { ...strong, selectedRoute: "member_b",
    affection: { ...strong.affection, member_b: 60 }, trust: { ...strong.trust, member_b: 50 } };
  assert.equal(game.beginEnding(romance).endingId, "ending_romance_low_live");
  assert.equal(game.beginEnding({ ...romance, condition: 20 }).endingId, "ending_rebuild");
  const friendBase = setMilestoneRatings(base, [70, 70, 70, 40]);
  const friend = {
    ...friendBase,
    trust: { ...friendBase.trust, member_c: 60 },
    flags: [...friendBase.flags, "friendship_path_member_c"],
  };
  assert.equal(game.beginEnding(friend).endingId, "ending_friend");

  const missing = { ...strong, liveHistory: strong.liveHistory.filter((record) => !(record.week === 13 && record.liveType === "hosted")) };
  assert.equal(game.getCampaignSummary(missing).assessment, "unknown");
  assert.equal(game.getCampaignSummary(missing).milestones[0].record, null);
  assert.equal(game.beginEnding(missing).endingId, "ending_normal");

});

test("absent final live uses an ending that does not claim the player performed", () => {
  const state = setMilestoneRatings(completed52("rest"), [40, 40, 40, 70]);
  const ending = game.beginEnding(state);
  assert.equal(ending.endingId, "ending_group_absent");
  assert.equal(game.getCampaignSummary(ending).milestones[3].record.attended, false);
  assert.match(game.getStoryEvent(ending.endingId).lines[0].text, /休んだ/);
  const journey = game.beginEnding(setMilestoneRatings(state, [70, 70, 70, 38]));
  assert.equal(journey.endingId, "ending_group_journey");
  assert.doesNotMatch(game.getStoryEvent(journey.endingId).lines.map((line) => line.text).join(""), /四人の歌声|4人で立/);
});

test("campaign summary uses recorded relationship memories and actual skill values", () => {
  let state = startJob();
  state = game.performAction(state, "spendTime", { characterId: "member_b" });
  state = completeCurrentStory(game.triggerStoryEvent(state, "action", "spendTime", { characterId: "member_b" }));
  state = game.performAction(state, "practice", { variant: "vocal" });
  const summary = game.getCampaignSummary(state);
  assert.deepEqual(summary.milestones.map((item) => item.week), [13, 26, 39, 52]);
  assert.equal(summary.assessment, "unknown");
  assert.equal(summary.bestMemberId, "member_b");
  assert.deepEqual(summary.skills, { initial: 45, vocal: 50, dance: 45 });
  assert.equal(summary.memories.length, 1);
  assert.equal(summary.memories[0].memberId, "member_b");
  assert.equal(summary.memories[0].title, state.backlog[0].title);
  assert.equal(summary.memories[0].choiceText, state.backlog[0].choiceText);
  const important = { ...state.backlog[0], eventId: "member_b_friendship_growth", title: "友人との約束", choiceText: "支え合う" };
  const romanceFollowUp = { ...state.backlog[0], eventId: "member_b_romance_growth_midyear", title: "二人の時間" };
  const casual = { ...state.backlog[0], eventId: "member_b_cafe", title: "カフェで" };
  const withLaterCafe = { ...state, backlog: [...state.backlog, important, romanceFollowUp, casual] };
  assert.equal(game.getCampaignSummary(withLaterCafe).memories[0].title, "二人の時間");
  const withLaterFriendship = { ...state, backlog: [...state.backlog, romanceFollowUp, important, casual] };
  assert.equal(game.getCampaignSummary(withLaterFriendship).memories[0].title, "友人との約束");
});

test("four season outcomes persist through save and load", () => {
  const originalStorage = globalThis.localStorage;
  const values = new Map();
  globalThis.localStorage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  try {
    const state = completed52();
    assert.deepEqual(state.seasonOutcomes.map((item) => item.achieved), [false, false, false, false]);
    game.saveGame("auto", state);
    assert.deepEqual(game.loadGame("auto").seasonOutcomes, state.seasonOutcomes);
    assert.throws(() => game.assertValidGameState({ ...state, seasonOutcomes: [null, null, null] }), /課題履歴/);

    const finished = completeCurrentStory(game.beginEnding(state));
    game.saveGame("1", finished);
    assert.deepEqual(game.loadGame("1").seasonOutcomes, state.seasonOutcomes);
  } finally {
    if (originalStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = originalStorage;
  }
});

test("52-week major stories, weekday lives and milestones do not overlap", () => {
  const majorWeeks = storyData.events
    .filter((event) => event.campaignWeeks === 52 && event.trigger === "weekStart" && event.mandatory)
    .map((event) => event.week).sort((a, b) => a - b);
  assert.deepEqual(majorWeeks, [1, 3, 9, 15, 23, 27, 31, 35, 41, 50]);
  assert.deepEqual(game.WEEKDAY_LIVE_WEEKS, [6, 12, 19, 25, 32, 38, 45, 51]);
  assert.deepEqual(game.HOSTED_LIVE_WEEKS, [13, 26, 39]);
  const specialWeeks = [...game.WEEKDAY_LIVE_WEEKS, ...game.HOSTED_LIVE_WEEKS, 52];
  assert.equal(new Set([...majorWeeks, ...specialWeeks]).size, majorWeeks.length + specialWeeks.length);
  const shortWeeks = [...new Set(storyData.events
    .filter((event) => event.id.startsWith("campaign52_short_"))
    .map((event) => event.week))].sort((a, b) => a - b);
  assert.deepEqual(shortWeeks, [4, 16, 20, 28, 44, 47]);
  assert.equal(new Set([...majorWeeks, ...specialWeeks, ...shortWeeks]).size,
    majorWeeks.length + specialWeeks.length + shortWeeks.length);
  for (const week of game.HOSTED_LIVE_WEEKS) {
    assert.equal(game.getWeekendLiveType(week), "hosted");
    assert.equal(game.getLiveLineup(week, "hosted").length, 2);
  }
  assert.equal(game.getWeekendLiveType(52), "oneMan");
  assert.equal(game.getLiveDetails(52, "oneMan").venue, "渋谷WWW");
});

test("the 52-week calendar runs from January to the December 31 one-man", () => {
  for (const [week, type, date] of [
    [1, "weekend", "1月8日（土）"],
    [6, "weekday", "2月9日（水）"],
    [13, "hosted", "4月2日（土）"],
    [26, "hosted", "7月2日（土）"],
    [39, "hosted", "10月1日（土）"],
    [52, "oneMan", "12月31日（土）"],
  ]) {
    assert.equal(game.getLiveDetails(week, type).dateLabel, date);
  }
});

test("52-week short conversations prioritize low condition, then trust, without repeating", () => {
  const initial = game.startCurrentWeek(game.createInitialGameState(game.JOB_TYPES.PART_TIME));
  const weekSixteen = { ...initial, currentWeek: 16, weekStartProcessedFor: 16, seasonChallenge: null };
  assert.equal(game.triggerStoryEvent(weekSixteen, "weekStart").currentEventId, "campaign52_short_16_normal");
  const close = { ...weekSixteen, trust: { ...weekSixteen.trust, member_a: 40 } };
  assert.equal(game.triggerStoryEvent(close, "weekStart").currentEventId, "campaign52_short_16_close");
  const tired = game.triggerStoryEvent({ ...close, condition: 30 }, "weekStart");
  assert.equal(tired.currentEventId, "campaign52_short_16_tired");
  const completed = completeCurrentStory(tired);
  const weekTwenty = { ...completed, currentWeek: 20, weekStartProcessedFor: 20, eventShownThisWeek: false };
  const next = game.triggerStoryEvent(weekTwenty, "weekStart");
  assert.equal(next.currentEventId, "campaign52_short_20_tired");
  assert.notEqual(game.getStoryEvent(tired.currentEventId).lines[0].text, game.getStoryEvent(next.currentEventId).lines[0].text);
});

test("52-week formation practice choice survives saving and applies in week four", () => {
  const originalStorage = globalThis.localStorage;
  const values = new Map();
  globalThis.localStorage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  try {
    let state = game.startCurrentWeek(game.createInitialGameState(game.JOB_TYPES.PART_TIME));
    state = { ...state, currentWeek: 3, weekStartProcessedFor: 3 };
    state = game.triggerStoryEvent(state, "weekStart");
    assert.equal(state.currentEventId, "campaign52_week_2_story");
    state = game.advanceStoryLine(state);
    game.saveGame("auto", state);
    state = game.loadGame("auto");
    assert.equal(state.eventLineIndex, 1);
    state = game.advanceStoryLine(state);
    state = game.chooseStoryOption(state, "practice");
    assert.equal(state.practiceBonusWeek, 4);
    state = game.chooseSeasonGoal(state, "foundation");
    state = game.performAction(game.performAction(state, "rest"), "rest");
    state = game.advanceWeek(game.resolveWeekendLive(state, "attend"));
    const practiced = game.performAction(state, "practice");
    assert.equal(practiced.groupSynergy, Math.min(100, state.groupSynergy + 3));
    assert.equal(practiced.practiceBonusWeek, null);
  } finally {
    if (originalStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = originalStorage;
  }
});

test("12-week saves in every slot are rejected without modifying stored data", () => {
  const originalStorage = globalThis.localStorage;
  const values = new Map();
  globalThis.localStorage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  try {
    for (const slot of game.SAVE_SLOTS) {
      for (const version of [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, game.GAME_SCHEMA_VERSION]) {
        const legacy = { ...startJob(), schemaVersion: version, campaignWeeks: 12 };
        if (version <= 8) delete legacy.campaignWeeks;
        const key = `spotlight-save-v1-${slot}`;
        const raw = JSON.stringify({ version: 1, savedAt: new Date().toISOString(), state: legacy });
        values.set(key, raw);
        assert.throws(() => game.readSave(slot), /旧12週版/);
        assert.throws(() => game.loadGame(slot), /旧12週版/);
        assert.equal(values.get(key), raw);
      }
    }
    assert.throws(() => game.saveGame("1", { ...startJob(), campaignWeeks: 12 }), /旧12週版/);
    assert.throws(() => game.createInitialGameState(game.JOB_TYPES.PART_TIME, 12), /期間/);
  } finally {
    if (originalStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = originalStorage;
  }
});

test("24-week saves in every slot are rejected without modifying stored data", () => {
  const originalStorage = globalThis.localStorage;
  const values = new Map();
  globalThis.localStorage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  try {
    for (const slot of game.SAVE_SLOTS) {
      for (const version of [9, 10, 11, 12, 13]) {
        const old = { ...startJob(), schemaVersion: version, campaignWeeks: 24 };
        const raw = JSON.stringify({ version: 1, savedAt: new Date().toISOString(), state: old });
        const key = `spotlight-save-v1-${slot}`;
        values.set(key, raw);
        assert.throws(() => game.readSave(slot), /旧24週版/);
        assert.throws(() => game.loadGame(slot), /旧24週版/);
        assert.equal(values.get(key), raw);
      }
    }
    assert.throws(() => game.createInitialGameState(game.JOB_TYPES.PART_TIME, 24), /期間/);
  } finally {
    if (originalStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = originalStorage;
  }
});

test("unsupported saves use the corrupt-save UI without changing stored data", () => {
  const originalStorage = globalThis.localStorage;
  const values = new Map();
  globalThis.localStorage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  try {
    const savedAt = new Date().toISOString();
    const old = JSON.stringify({ version: 1, savedAt, state: { ...startJob(), schemaVersion: 13, campaignWeeks: 24 } });
    const valid = JSON.stringify({ version: 1, savedAt, state: startJob() });
    values.set("spotlight-save-v1-auto", old);
    values.set("spotlight-save-v1-1", "{broken");
    values.set("spotlight-save-v1-2", valid);
    let clickHandler;
    const app = {
      innerHTML: "",
      querySelector: () => null,
      addEventListener: (type, handler) => { if (type === "click") clickHandler = handler; },
    };
    class FakeElement {
      constructor(action, slot) { this.dataset = { action }; this.slot = slot; }
      closest(selector) {
        return selector === ".save-slot" ? { querySelector: () => ({ textContent: this.slot }) } : this;
      }
      hasAttribute() { return false; }
    }
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8"), {
      document: { querySelector: () => app }, Element: FakeElement, Error, GameModel: game, StoryEvents: storyData,
    });
    assert.match(app.innerHTML, /data-action="continue-game" disabled/);
    assert.match(app.innerHTML, /オートセーブを確認できません: 旧24週版/);
    clickHandler({ target: new FakeElement("saves") });
    const slots = [...app.innerHTML.matchAll(/<article class="save-slot">([\s\S]*?)<\/article>/g)].map((match) => match[1]);
    assert.match(slots[0], /読込エラー: 旧24週版/);
    assert.match(slots[0], /data-action="load-slot" disabled/);
    assert.match(slots[2], /読込エラー: セーブデータを解析できません/);
    assert.match(slots[2], /data-action="load-slot" disabled/);
    assert.match(slots[3], /data-action="load-slot">ロード/);
    assert.equal(values.get("spotlight-save-v1-auto"), old);
    assert.equal(values.get("spotlight-save-v1-1"), "{broken");
    assert.equal(values.get("spotlight-save-v1-2"), valid);
    clickHandler({ target: new FakeElement("load-slot", "2") });
    assert.match(app.innerHTML, /今週の活動/);
    assert.equal(values.get("spotlight-save-v1-1"), "{broken");
    assert.equal(values.get("spotlight-save-v1-2"), valid);
  } finally {
    if (originalStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = originalStorage;
  }
});

test("the relationship notebook lists only groups in performed live lineups", () => {
  const originalStorage = globalThis.localStorage;
  const values = new Map();
  globalThis.localStorage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  try {
    let clickHandler;
    const app = {
      innerHTML: "",
      querySelector: () => null,
      addEventListener: (type, handler) => { if (type === "click") clickHandler = handler; },
    };
    class FakeElement {
      constructor(action) { this.dataset = { action }; }
      closest() { return this; }
      hasAttribute() { return false; }
    }
    const renderNotebookFor = (state) => {
      values.set("spotlight-save-v1-auto", JSON.stringify({ version: 1, savedAt: new Date().toISOString(), state }));
      vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8"), {
        document: { querySelector: () => app }, Element: FakeElement, Error, GameModel: game, StoryEvents: storyData,
      });
      clickHandler({ target: new FakeElement("continue-game") });
      clickHandler({ target: new FakeElement("notebook") });
      return app.innerHTML;
    };

    const emptyNotebook = renderNotebookFor(startJob());
    assert.match(emptyNotebook, /共演したグループはまだありません。/);
    assert.doesNotMatch(emptyNotebook, /共演グループA/);

    let state = completeWeekdayActions(startJob());
    state = game.resolveWeekendLive(state, "rest");
    const notebook = renderNotebookFor(state);
    assert.ok(notebook.includes(storyData.guestGroups.guest_a.label));
    assert.ok(notebook.includes(storyData.guestGroups.guest_b.label));
    assert.ok(notebook.includes(storyData.guestGroups.guest_c.label));
    assert.ok(!notebook.includes(storyData.guestGroups.guest_d.label));
  } finally {
    if (originalStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = originalStorage;
  }
});

test("the January 1 announcement appears before job selection and game start", () => {
  const originalStorage = globalThis.localStorage;
  const values = new Map();
  globalThis.localStorage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  try {
    let clickHandler;
    const app = {
      innerHTML: "",
      querySelector: () => null,
      addEventListener: (type, handler) => { if (type === "click") clickHandler = handler; },
    };
    class FakeElement {
      constructor(action) { this.dataset = { action }; }
      closest() { return this; }
      hasAttribute() { return false; }
    }
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8"), {
      document: { querySelector: () => app }, Element: FakeElement, Error, GameModel: game, StoryEvents: storyData,
    });
    const click = (action) => clickHandler({ target: new FakeElement(action) });
    assert.match(app.innerHTML, /1stワンマンのステージまで、あと52週間/);
    click("new-game");
    assert.match(app.innerHTML, /1月1日・公式SNS/);
    assert.match(app.innerHTML, /12月31日、1stワンマンライブ/);
    assert.equal(values.size, 0);
    click("job");
    assert.match(app.innerHTML, /仕事を選ぶ/);
    click("prologue");
    assert.match(app.innerHTML, /1月1日・公式SNS/);
    click("job");
    click("start-game");
    assert.equal(game.loadGame("auto").campaignWeeks, 52);
    assert.equal(game.loadGame("auto").currentEventId, "campaign52_common_opening");
    assert.match(app.innerHTML, /12月31日の1stワンマンまで/);
  } finally {
    if (originalStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = originalStorage;
  }
});

test("52-week final one-man is not replaced by a recovery week", () => {
  let state = game.startCurrentWeek(game.createInitialGameState(game.JOB_TYPES.PART_TIME));
  state = { ...state, currentWeek: 51, weekStartProcessedFor: 51, weekdayLiveResolved: false, condition: 10, seasonChallenge: null };
  state = game.performAction(game.resolveWeekdayLive(state, "work"), "work");
  state = game.advanceWeek(game.resolveWeekendLive(state, "work"));
  assert.equal(state.currentWeek, 52);
  assert.equal(state.illnessActive, false);
  state = game.resolveWeekendLive(completeWeekdayActions(state), "attend");
  assert.equal(state.liveHistory.at(-1).liveType, "oneMan");
});

function startSeason(season, goalId) {
  const firstWeek = (season - 1) * game.SEASON_WEEKS + 1;
  const initial = game.startCurrentWeek(game.createInitialGameState(game.JOB_TYPES.PART_TIME));
  const state = {
    ...initial,
    currentWeek: firstWeek,
    weekStartProcessedFor: firstWeek,
    seasonChallenge: { ...initial.seasonChallenge, season },
  };
  return game.chooseSeasonGoal(state, goalId);
}

function finishSeasonTestWeek(state, choice = "work") {
  if (!state.weekdayLiveResolved) state = game.resolveWeekdayLive(state, "work");
  while (state.usedActionSlots < game.ACTION_SLOTS_PER_WEEK) state = game.performAction(state, "work");
  return game.advanceWeek(game.resolveWeekendLive(state, choice));
}

test("season goals count the specified activities and distinct members", () => {
  const scenarios = [
    [1, "foundation", [["practice"], ["practice"], ["spendTime", "member_a"], ["spendTime", "member_b"]]],
    [1, "meet", [["spendTime", "member_a"], ["spendTime", "member_b"], ["spendTime", "member_c"]]],
    [2, "both_skills", [["practice", "vocalLesson"], ["practice", "vocal"], ["practice", "dance"], ["practice", "dance"]]],
    [2, "perform", [["practice", "vocal"], ["practice", "dance"], ["attend"], ["attend"]]],
    [3, "support", [["rest"], ["spendTime", "member_a"], ["spendTime", "member_b"]]],
    [4, "prepare", [["practice", "vocal"], ["practice", "vocal"], ["practice", "danceLesson"], ["practice", "dance"], ["rest"], ["rest"]]],
    [4, "together", [["practice"], ["practice"], ["spendTime", "member_a"], ["spendTime", "member_b"], ["spendTime", "member_c"]]],
  ];
  for (const [season, goalId, steps] of scenarios) {
    let state = startSeason(season, goalId);
    for (const [index, [type, argument]] of steps.entries()) {
      if (type === "attend") {
        state = finishSeasonTestWeek(state, "attend");
      } else {
        if (state.usedActionSlots === game.ACTION_SLOTS_PER_WEEK) state = finishSeasonTestWeek(state);
        state = game.performAction(state, type, type === "spendTime" ? { characterId: argument } : argument ? { variant: argument } : {});
      }
      assert.equal(game.getSeasonStatus(state).complete, index === steps.length - 1, `${season}/${goalId}/${type}`);
    }
    assert.doesNotThrow(() => game.assertValidGameState(state));
  }
  let state = startSeason(1, "meet");
  state = game.performAction(state, "spendTime", { characterId: "member_a" });
  state = game.performAction(state, "spendTime", { characterId: "member_a" });
  assert.equal(game.getSeasonStatus(state).requirements[0].count, 1);
  assert.equal(game.getSeasonStatus(state).complete, false);
});

test("balance counts distinct exclusive weeks, including weekday lives and the milestone week", () => {
  let state = startSeason(3, "balance");
  state = game.performAction(game.performAction(state, "rest"), "rest");
  state = finishSeasonTestWeek(state, "rest");
  assert.deepEqual(game.getSeasonStatus(state).requirements.map((item) => item.count), [1, 0]);
  state = game.performAction(state, "rest");
  state = finishSeasonTestWeek(state, "rest");
  state = finishSeasonTestWeek(state, "attend");
  state = finishSeasonTestWeek(state, "attend");
  assert.deepEqual(game.getSeasonStatus(state).requirements.map((item) => item.count), [2, 2]);
  assert.equal(game.getSeasonStatus(state).complete, true);

  let mixed = startSeason(3, "balance");
  mixed = { ...mixed, currentWeek: 32, weekStartProcessedFor: 32, weekdayLiveResolved: false };
  mixed = game.resolveWeekdayLive(mixed, "attend");
  mixed = game.performAction(mixed, "rest");
  mixed = game.resolveWeekendLive(mixed, "rest");
  assert.deepEqual(game.getSeasonStatus(mixed).requirements.map((item) => item.count), [0, 0]);

  let twice = startSeason(3, "balance");
  twice = { ...twice, currentWeek: 32, weekStartProcessedFor: 32, weekdayLiveResolved: false };
  twice = game.resolveWeekdayLive(twice, "attend");
  twice = game.performAction(twice, "work");
  twice = game.resolveWeekendLive(twice, "attend");
  assert.deepEqual(game.getSeasonStatus(twice).requirements.map((item) => item.count), [0, 1]);

  let finalWeek = startSeason(3, "balance");
  finalWeek = {
    ...finalWeek,
    currentWeek: 39,
    weekStartProcessedFor: 39,
    seasonChallenge: {
      ...finalWeek.seasonChallenge,
      progress: { ...finalWeek.seasonChallenge.progress, restOnlyWeeks: 1, attendOnlyWeeks: 2 },
    },
  };
  finalWeek = game.performAction(game.performAction(finalWeek, "rest"), "work");
  assert.equal(game.getSeasonStatus(finalWeek).complete, true);
  finalWeek = game.resolveWeekendLive(finalWeek, "attend");
  assert.equal(finalWeek.lastSeasonOutcome.achieved, true);
  assert.equal(finalWeek.liveHistory.at(-1).seasonBonus, 2);
  assert.deepEqual(game.getSeasonStatus(finalWeek).requirements.map((item) => item.count), [2, 2]);
});

test("balance week progress survives saves during and after a week", () => {
  const originalStorage = globalThis.localStorage;
  const values = new Map();
  globalThis.localStorage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  try {
    let state = startSeason(3, "balance");
    state = game.performAction(state, "rest");
    game.saveGame("1", state);
    state = game.loadGame("1");
    assert.deepEqual(game.getSeasonStatus(state).requirements.map((item) => item.count), [0, 0]);
    state = game.performAction(state, "work");
    state = game.resolveWeekendLive(state, "rest");
    game.saveGame("1", state);
    state = game.loadGame("1");
    assert.deepEqual(game.getSeasonStatus(state).requirements.map((item) => item.count), [1, 0]);
    state = game.advanceWeek(state);
    assert.deepEqual(game.getSeasonStatus(state).requirements.map((item) => item.count), [1, 0]);
  } finally {
    if (originalStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = originalStorage;
  }
});

test("legacy saves retain current season rules and switch at the next season", () => {
  const originalStorage = globalThis.localStorage;
  const values = new Map();
  globalThis.localStorage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  try {
    let old = startSeason(3, "balance");
    old = game.performAction(game.performAction(old, "rest"), "rest");
    old = { ...old, schemaVersion: 15 };
    const challenge = { ...old.seasonChallenge, progress: { ...old.seasonChallenge.progress } };
    delete challenge.rulesVersion;
    delete challenge.progress.restOnlyWeeks;
    delete challenge.progress.attendOnlyWeeks;
    old.seasonChallenge = challenge;
    values.set("spotlight-save-v1-1", JSON.stringify({ version: 1, savedAt: new Date().toISOString(), state: old }));
    let restored = game.loadGame("1");
    assert.equal(restored.seasonChallenge.rulesVersion, 1);
    assert.deepEqual(game.getSeasonStatus(restored).requirements.map((item) => [item.count, item.target]), [[2, 2], [0, 1]]);
    restored = finishSeasonTestWeek(restored, "attend");
    assert.equal(game.getSeasonStatus(restored).complete, true);
    game.saveGame("1", restored);
    restored = game.loadGame("1");
    assert.equal(restored.seasonChallenge.rulesVersion, 1);
    restored = { ...restored, currentWeek: 39, weekStartProcessedFor: 39 };
    restored = finishSeasonTestWeek(restored, "work");
    assert.equal(restored.seasonChallenge.rulesVersion, 2);
    assert.equal(game.getSeasonStatus(restored).goals[0].requirements[0].target, 2);
  } finally {
    if (originalStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = originalStorage;
  }
});

test("season goal selection is required, validated, and locked after selection", () => {
  const initial = game.startCurrentWeek(game.createInitialGameState(game.JOB_TYPES.PART_TIME));
  assert.throws(() => game.performAction(initial, "work"), /課題/);
  assert.throws(() => game.chooseSeasonGoal(initial, "unknown"), /課題/);
  const selected = game.chooseSeasonGoal(initial, "foundation");
  assert.throws(() => game.chooseSeasonGoal(selected, "meet"), /課題/);
  assert.doesNotThrow(() => game.performAction(selected, "work"));
});

test("season bonus is applied before challenge thresholds, income, and the 100-point cap", () => {
  let ready = startSeason(1, "foundation");
  ready = game.performAction(ready, "practice");
  ready = game.performAction(ready, "practice");
  ready = finishSeasonTestWeek(ready);
  ready = game.performAction(ready, "spendTime", { characterId: "member_a" });
  ready = game.performAction(ready, "spendTime", { characterId: "member_b" });
  ready = { ...ready, currentWeek: 13, weekStartProcessedFor: 13, condition: 100,
    groupSynergy: 25, vocalSkill: 100, danceSkill: 100, practicedThisWeek: true };
  const without = game.resolveWeekendLive({ ...ready, seasonChallenge: null }, "attend", "challenge");
  const withBonus = game.resolveWeekendLive(ready, "attend", "challenge");
  assert.equal(without.liveHistory.at(-1).rating, 68);
  assert.equal(withBonus.liveHistory.at(-1).rating, 70);
  assert.equal(withBonus.liveHistory.at(-1).rank, "好評");
  assert.equal(withBonus.liveHistory.at(-1).liveIncome, 1500);
  assert.equal(withBonus.liveHistory.at(-1).seasonBonus, 2);
  assert.equal(withBonus.groupSynergy, 25);
  assert.equal(game.getLiveRecognitionGain(withBonus.liveHistory.at(-1)), 8);
  assert.deepEqual(withBonus.lastSeasonOutcome, { season: 1, goalId: "foundation", achieved: true });
  const capped = game.resolveWeekendLive({ ...ready, groupSynergy: 100 }, "attend");
  assert.equal(capped.liveHistory.at(-1).rating, 100);
  assert.equal(capped.liveHistory.at(-1).seasonBonus, 2);
  const absent = game.resolveWeekendLive(ready, "rest");
  assert.equal(absent.liveHistory.at(-1).seasonBonus, 2);
});

test("milestone attendance cannot retroactively complete its own goal", () => {
  let state = startSeason(2, "perform");
  state = game.performAction(state, "practice", { variant: "dance" });
  state = game.performAction(state, "work");
  state = { ...state, currentWeek: 26, weekStartProcessedFor: 26 };
  const result = game.resolveWeekendLive(state, "attend");
  assert.equal(result.liveHistory[0].seasonBonus, undefined);
  assert.equal(result.lastSeasonOutcome.achieved, false);
  assert.equal(game.getSeasonStatus(result).complete, false);
  assert.equal(result.groupSynergy, state.groupSynergy);
});

test("season outcome drives next-season conversations and respects trust and fatigue", () => {
  const initial = startSeason(3, "balance");
  const base = { ...initial, currentWeek: 28, weekStartProcessedFor: 28,
    lastSeasonOutcome: { season: 2, goalId: "perform", achieved: true } };
  const close = game.triggerStoryEvent({ ...base, trust: { ...base.trust, member_a: 40 } }, "weekStart");
  assert.equal(close.currentEventId, "campaign52_season_28_achieved_close");
  assert.match(game.getStoryEvent(close.currentEventId).lines[1].text, /迷って/);
  const normal = game.triggerStoryEvent(base, "weekStart");
  assert.equal(normal.currentEventId, "campaign52_season_28_achieved_normal");
  assert.equal(game.getStoryEvent(normal.currentEventId).lines[1].speaker, "player");
  const tired = game.triggerStoryEvent({ ...base, condition: 30,
    lastSeasonOutcome: { ...base.lastSeasonOutcome, achieved: false } }, "weekStart");
  assert.equal(tired.currentEventId, "campaign52_season_28_unfinished_tired");
  assert.match(game.getStoryEvent(tired.currentEventId).lines[0].text, /届かなかった/);
});

test("season progress and outcomes persist and the next season starts a new goal", () => {
  const originalStorage = globalThis.localStorage;
  const values = new Map();
  globalThis.localStorage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  try {
    let state = startSeason(1, "meet");
    state = game.performAction(state, "spendTime", { characterId: "member_a" });
    game.saveGame("auto", state);
    state = game.loadGame("auto");
    assert.equal(game.getSeasonStatus(state).requirements[0].count, 1);
    state = game.performAction(state, "spendTime", { characterId: "member_b" });
    state = finishSeasonTestWeek(state);
    state = game.performAction(state, "spendTime", { characterId: "member_c" });
    state = game.performAction(state, "work");
    state = { ...state, currentWeek: 13, weekStartProcessedFor: 13 };
    state = game.resolveWeekendLive(state, "rest");
    game.saveGame("auto", state);
    state = game.loadGame("auto");
    assert.equal(state.lastSeasonOutcome.achieved, true);
    assert.equal(state.liveHistory.at(-1).seasonBonus, 2);
    state = game.advanceWeek(state);
    assert.equal(state.seasonChallenge.season, 2);
    assert.equal(state.seasonChallenge.goalId, null);
    assert.equal(state.lastSeasonOutcome.season, 1);

  } finally {
    if (originalStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = originalStorage;
  }
});

test("automatic recovery counts rest even when a new season starts before goal selection", () => {
  let state = startSeason(2, "both_skills");
  state = { ...state, currentWeek: 26, weekStartProcessedFor: 26, condition: 10 };
  state = game.performAction(game.performAction(state, "work"), "work");
  state = game.advanceWeek(game.resolveWeekendLive(state, "work"));
  assert.equal(state.illnessActive, true);
  assert.equal(state.seasonChallenge.season, 3);
  assert.equal(state.seasonChallenge.goalId, null);
  state = game.chooseSeasonGoal(state, "balance");
  assert.equal(game.getSeasonStatus(state).requirements[0].count, 0);
  state = game.resolveWeekendLive(state, "rest");
  assert.equal(game.getSeasonStatus(state).requirements[0].count, 1);
});

test("invalid actions and unavailable office work are rejected", () => {
  const office = startJob(game.JOB_TYPES.OFFICE);
  const partTime = startJob();

  assert.throws(() => game.performAction(office, "work"), /会社員/);
  assert.throws(() => game.performAction(partTime, "unknown"), /行動の種類/);
  const weekdayLivePending = {
    ...partTime,
    currentWeek: 6,
    weekdayLiveResolved: false,
  };
  assert.throws(() => game.performAction(weekdayLivePending, "practice"), /平日ライブを先に/);
});

test("live evaluation follows the specification and records lineup and attendance", () => {
  let state = startJob();
  state = game.performAction(state, "practice");
  state = game.performAction(state, "rest");
  state = game.resolveWeekendLive(state, "attend");

  const result = state.liveHistory[0];
  assert.equal(result.liveType, "weekend");
  assert.equal(result.attended, true);
  assert.equal(state.condition, 80);
  assert.equal(result.rating, 65);
  assert.equal(result.rank, "成功");
  assert.deepEqual(result.lineup, ["our_group", "guest_a", "guest_b", "guest_c"]);
  assert.equal(state.weekendLiveResolved, true);
});

test("live evaluation uses the average of both personal skills at the specified weight", () => {
  const baseline = {
    ...startJob(),
    condition: 80,
  };
  assert.equal(game.calculateLiveResult(baseline, true).rating, 55);
  assert.equal(game.calculateLiveResult({ ...baseline, vocalSkill: 100 }, true).rating, 61);
  assert.equal(game.calculateLiveResult({ ...baseline, danceSkill: 100 }, true).rating, 61);
  assert.equal(game.calculateLiveResult({ ...baseline, vocalSkill: 100, danceSkill: 100 }, true).rating, 66);
});

test("live bond bonus follows trust boundaries, attendance and the 100-point cap", () => {
  const baseline = startJob();
  const originalRating = game.calculateLiveResult(baseline, true).rating;
  for (const [trust, bonus] of [[39, 0], [40, 2], [59, 2], [60, 4], [100, 4]]) {
    const state = { ...baseline, trust: { member_a: 20, member_b: trust, member_c: 20 } };
    const result = game.calculateLiveResult(state, true);
    assert.equal(result.rating, originalRating + bonus);
    assert.deepEqual(result.bond, bonus ? { memberId: "member_b", bonus } : null);
    assert.equal(game.calculateLiveResult(state, false).bond, null);
    assert.equal(game.calculateLiveResult(state, false).rating, game.calculateLiveResult(baseline, false).rating);
  }
  const tied = { ...baseline, trust: { member_a: 60, member_b: 60, member_c: 60 } };
  assert.deepEqual(game.calculateLiveResult(tied, true).bond, { memberId: "member_a", bonus: 4 });
  const capped = { ...tied, groupSynergy: 100, vocalSkill: 100, danceSkill: 100, condition: 100, practicedThisWeek: true };
  assert.equal(game.calculateLiveResult(capped, true).rating, 100);
});

test("member bonds affect live rank, income and milestone challenge after evaluation", () => {
  const ready = {
    ...completeWeekdayActions(startJob()),
    currentWeek: 13,
    condition: 100,
    groupSynergy: 25,
    vocalSkill: 100,
    danceSkill: 100,
    practicedThisWeek: true,
    trust: { member_a: 20, member_b: 40, member_c: 20 },
  };
  const result = game.resolveWeekendLive(ready, "attend", "challenge");
  assert.equal(result.liveHistory[0].rating, 70);
  assert.equal(result.liveHistory[0].rank, "好評");
  assert.equal(result.liveHistory[0].liveIncome, 1500);
  assert.equal(game.getLiveRecognitionGain(result.liveHistory[0]), 8);
  assert.equal(result.groupSynergy, ready.groupSynergy);
  assert.deepEqual(result.liveHistory[0].bond, { memberId: "member_b", bonus: 2 });
  const absent = game.resolveWeekendLive(ready, "rest", "challenge");
  assert.equal(absent.liveHistory[0].bond, undefined);
  assert.ok(absent.liveHistory[0].rating < 70);
  const weekday = { ...startJob(), currentWeek: 6, weekdayLiveResolved: false, trust: ready.trust };
  assert.deepEqual(game.resolveWeekdayLive(weekday, "attend").liveHistory[0].bond, { memberId: "member_b", bonus: 2 });
  assert.deepEqual(game.resolveWeekendLive({ ...ready, currentWeek: 52 }, "attend").liveHistory[0].bond, { memberId: "member_b", bonus: 2 });
});

test("live bond details survive save and load without changing older results", () => {
  const originalStorage = globalThis.localStorage;
  const values = new Map();
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  try {
    const ready = completeWeekdayActions(startJob());
    const legacy = game.resolveWeekendLive(ready, "attend");
    const legacyAfterTrustChange = { ...legacy, trust: { ...legacy.trust, member_c: 100 } };
    game.saveGame("1", legacyAfterTrustChange);
    const restoredLegacy = game.loadGame("1");
    assert.equal(restoredLegacy.liveHistory[0].bond, undefined);
    assert.equal(restoredLegacy.liveHistory[0].rating, legacy.liveHistory[0].rating);

    const bonded = game.resolveWeekendLive({ ...ready, trust: { ...ready.trust, member_c: 60 } }, "attend");
    const changed = { ...bonded, trust: { ...bonded.trust, member_a: 100, member_c: 20 } };
    game.saveGame("2", changed);
    const restored = game.loadGame("2");
    assert.deepEqual(restored.liveHistory[0].bond, { memberId: "member_c", bonus: 4 });
    assert.equal(restored.liveHistory[0].rating, bonded.liveHistory[0].rating);
    for (const bond of [{ memberId: "invalid", bonus: 4 }, { memberId: "member_c", bonus: 3 }]) {
      assert.throws(() => game.assertValidGameState({
        ...bonded,
        liveHistory: [{ ...bonded.liveHistory[0], bond }],
      }), /ゲーム進行データ/);
    }
  } finally {
    if (originalStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = originalStorage;
  }
});

test("live income follows all rank boundaries", () => {
  for (const [rating, expected] of [[0, 500], [39, 500], [40, 1000], [69, 1000], [70, 1500], [89, 1500], [90, 2000], [100, 2000]]) {
    assert.equal(game.getLiveIncome("weekday", true, rating), expected);
    assert.equal(game.getLiveIncome("weekend", true, rating), expected);
    assert.equal(game.getLiveIncome("oneMan", true, rating), 2000);
    assert.equal(game.getLiveIncome("weekend", false, rating), 0);
  }
});

test("live income follows calculated rating in weekday and weekend results", () => {
  const cases = [
    { rating: 39, condition: 0, groupSynergy: 72.5, vocalSkill: 0, danceSkill: 0, practiced: false, income: 500 },
    { rating: 40, condition: 0, groupSynergy: 75, vocalSkill: 0, danceSkill: 0, practiced: false, income: 1000 },
    { rating: 70, condition: 100, groupSynergy: 30, vocalSkill: 100, danceSkill: 100, practiced: true, income: 1500 },
    { rating: 90, condition: 100, groupSynergy: 80, vocalSkill: 100, danceSkill: 100, practiced: true, income: 2000 },
  ];
  for (const entry of cases) {
    const weekday = {
      ...startJob(),
      currentWeek: 6,
      weekdayLiveResolved: false,
      condition: entry.condition,
      groupSynergy: entry.groupSynergy,
      vocalSkill: entry.vocalSkill,
      danceSkill: entry.danceSkill,
      practicedThisWeek: entry.practiced,
    };
    const weekend = {
      ...completeWeekdayActions(startJob()),
      condition: entry.condition,
      groupSynergy: entry.groupSynergy,
      vocalSkill: entry.vocalSkill,
      danceSkill: entry.danceSkill,
      practicedThisWeek: entry.practiced,
    };
    for (const result of [
      game.resolveWeekdayLive(weekday, "attend"),
      game.resolveWeekendLive(weekend, "attend"),
    ]) {
      assert.equal(result.liveHistory[0].rating, entry.rating);
      assert.equal(result.liveHistory[0].liveIncome, entry.income);
      assert.equal(result.funds, 10000 + entry.income);
    }
  }
});

test("live income respects absence, work earnings and one-man participation", () => {
  const ready = completeWeekdayActions(startJob());
  for (const [choice, funds] of [["rest", 10000], ["work", 13000]]) {
    const result = game.resolveWeekendLive(ready, choice);
    assert.equal(result.funds, funds);
    assert.equal(result.liveHistory[0].liveIncome, 0);
    assert.throws(() => game.resolveWeekendLive(result, choice), /すでに終了/);
  }
  const officeReady = completeWeekdayActions(startJob(game.JOB_TYPES.OFFICE));
  assert.equal(game.resolveWeekendLive(officeReady, "work").funds, 18000);
  const finalReady = { ...ready, currentWeek: 52, condition: 5, groupSynergy: 0 };
  const attended = game.resolveWeekendLive(finalReady, "attend");
  assert.equal(attended.liveHistory[0].rating, 19);
  assert.equal(attended.liveHistory[0].liveIncome, 2000);
  assert.equal(attended.funds, 12000);
  assert.equal(game.resolveWeekendLive(finalReady, "rest").liveHistory[0].liveIncome, 0);
});

test("live income persists without retroactive payment to older saves", () => {
  const originalStorage = globalThis.localStorage;
  const values = new Map();
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  try {
    const state = game.resolveWeekendLive(completeWeekdayActions(startJob()), "attend");
    game.saveGame("auto", state);
    const restored = game.loadGame("auto");
    assert.equal(restored.funds, state.funds);
    assert.equal(restored.liveHistory[0].liveIncome, state.liveHistory[0].liveIncome);
    const oldState = { ...state, funds: 10000, liveHistory: state.liveHistory.map(({ liveIncome, ...record }) => record) };
    game.saveGame("auto", oldState);
    const oldRestored = game.loadGame("auto");
    assert.equal(oldRestored.funds, 10000);
    assert.equal(oldRestored.liveHistory[0].liveIncome, undefined);
    assert.equal(game.advanceWeek(oldRestored).funds, 10000);
    const invalid = { ...state, liveHistory: [{ ...state.liveHistory[0], liveIncome: 9999 }] };
    assert.throws(() => game.assertValidGameState(invalid), /ゲーム進行データ/);
  } finally {
    if (originalStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = originalStorage;
  }
});

test("regular live recognition uses rating boundaries, including absences, but excludes one-man", () => {
  for (const [rating, expected] of [[0, 1], [39, 1], [40, 2], [69, 2], [70, 4], [89, 4], [90, 6], [100, 6]]) {
    assert.equal(game.getLiveRecognitionGain({ liveType: "weekend", rating, attended: false }), expected);
    assert.equal(game.getLiveRecognitionGain({ liveType: "weekday", rating, attended: true }), expected);
    assert.equal(game.getLiveRecognitionGain({ liveType: "oneMan", rating, attended: true }), 0);
  }
  const state = game.resolveWeekendLive(completeWeekdayActions(startJob()), "rest");
  assert.equal(game.getRecognition(state.liveHistory), game.getLiveRecognitionGain(state.liveHistory[0]));
  assert.equal(game.getRecognition([...state.liveHistory, { liveType: "oneMan", rating: 100 }]), game.getRecognition(state.liveHistory));
});

test("one-man audience follows accumulated recognition and atmosphere thresholds", () => {
  const historyWithRatings = (high, medium, low = 0) => [
    ...Array(high).fill(90),
    ...Array(medium).fill(40),
    ...Array(low).fill(0),
  ].map((rating) => ({ liveType: "weekend", rating }));
  assert.deepEqual(game.getOneManAudience([]), {
    count: 50,
    atmosphere: "集まった観客が温かくステージを見守っている。",
  });
  assert.match(game.getOneManAudience(historyWithRatings(25, 4, 1)).atmosphere, /温かく/);
  assert.match(game.getOneManAudience(historyWithRatings(25, 5)).atmosphere, /にぎわっている/);
  assert.match(game.getOneManAudience(historyWithRatings(30, 9, 1)).atmosphere, /にぎわっている/);
  assert.match(game.getOneManAudience(historyWithRatings(30, 10)).atmosphere, /歓声/);
});

test("recognition is restored from existing saved live history", () => {
  const originalStorage = globalThis.localStorage;
  const values = new Map();
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  try {
    const state = game.resolveWeekendLive(completeWeekdayActions(startJob()), "work");
    game.saveGame("auto", state);
    const restored = game.loadGame("auto");
    assert.equal(game.getRecognition(restored.liveHistory), game.getRecognition(state.liveHistory));
    assert.ok(game.getRecognition(restored.liveHistory) > 0);
  } finally {
    if (originalStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = originalStorage;
  }
});

test("weekday lives are scheduled eight times and consume one action slot", () => {
  assert.deepEqual(Array.from({ length: 52 }, (_, index) => index + 1).filter((week) => game.hasWeekdayLive(week)), [6, 12, 19, 25, 32, 38, 45, 51]);
  let state = startJob();
  for (let week = 1; week < 6; week += 1) {
    state = completeWeekdayActions(state);
    state = game.resolveWeekendLive(state, "attend");
    state = game.advanceWeek(state);
  }

  assert.equal(state.currentWeek, 6);
  assert.equal(state.weekdayLiveResolved, false);
  assert.throws(() => game.performAction(state, "practice"), /平日ライブを先に/);
  state = game.resolveWeekdayLive(state, "attend");
  assert.equal(state.usedActionSlots, 1);
  assert.equal(state.weekActions[0].type, "weekdayLive");
  const weekdayRecord = state.liveHistory.find((record) => record.liveType === "weekday");
  assert.ok(weekdayRecord);
  assert.equal(weekdayRecord.week, 6);
  assert.deepEqual(weekdayRecord.lineup, game.getLiveLineup(6, "weekday"));
  state = game.performAction(state, "practice");
  assert.equal(state.usedActionSlots, 2);
});

test("regular lineups always have three guests and rotate among groups", () => {
  const firstLineup = game.getLiveLineup(1, "weekend");
  const secondLineup = game.getLiveLineup(2, "weekend");
  assert.equal(firstLineup.length, 4);
  assert.equal(secondLineup.length, 4);
  assert.equal(firstLineup[0], "our_group");
  assert.notDeepEqual(firstLineup, secondLineup);
  assert.deepEqual(game.getLiveLineup(52, "oneMan"), ["our_group"]);
});

test("season live lineups and strategy selection are limited to milestone weeks", () => {
  for (const week of [13, 26, 39]) {
    assert.equal(game.getWeekendLiveType(week), "hosted");
    const lineup = game.getLiveLineup(week, "hosted");
    assert.equal(lineup.length, 2);
    assert.equal(lineup[0], "our_group");
    assert.ok(storyData.guestGroups[lineup[1]]);
  }
  assert.equal(game.getWeekendLiveType(52), "oneMan");
  assert.equal(game.getWeekendLiveType(2), "weekend");
  assert.throws(() => game.getLiveLineup(2, "hosted"), /主催ライブ/);
  const normal = completeWeekdayActions(startJob());
  assert.throws(() => game.resolveWeekendLive(normal, "attend", "challenge"), /通常ライブ/);
  const hosted = { ...normal, currentWeek: 13 };
  assert.throws(() => game.resolveWeekendLive(hosted, "attend", "invalid"), /方針/);
  const resolved = game.resolveWeekendLive(hosted, "attend", "steady");
  assert.equal(resolved.liveHistory[0].strategy, "steady");
  assert.equal(resolved.groupSynergy, hosted.groupSynergy);
  assert.equal(game.triggerStoryEvent(resolved, "live", "hosted").currentEventId, "campaign52_live_week_13_after");
  assert.equal(game.resolveWeekendLive(hosted, "attend").liveHistory[0].strategy, "steady");
  assert.throws(() => game.assertValidGameState({
    ...resolved,
    liveHistory: [{ ...resolved.liveHistory[0], strategy: "invalid" }],
  }), /ゲーム進行データ/);
});

test("challenge uses the 70-point boundary and applies recoverable penalties", () => {
  const ready = {
    ...completeWeekdayActions(startJob()),
    currentWeek: 13,
    condition: 100,
    vocalSkill: 100,
    danceSkill: 100,
    practicedThisWeek: true,
  };
  const failed = game.resolveWeekendLive({ ...ready, groupSynergy: 27.5 }, "attend", "challenge");
  const failure = failed.liveHistory[0];
  assert.equal(failure.rating, 69);
  assert.equal(failed.groupSynergy, 24.5);
  assert.equal(game.getLiveRecognitionGain(failure), 1);
  const succeeded = game.resolveWeekendLive({ ...ready, groupSynergy: 30 }, "attend", "challenge");
  const success = succeeded.liveHistory[0];
  assert.equal(success.rating, 70);
  assert.equal(succeeded.groupSynergy, 30);
  assert.equal(game.getLiveRecognitionGain(success), 8);

  const absent = game.resolveWeekendLive({ ...ready, groupSynergy: 1, condition: 0, vocalSkill: 0, danceSkill: 0 }, "rest", "challenge");
  assert.equal(absent.liveHistory[0].attended, false);
  assert.equal(absent.groupSynergy, 0);
  assert.equal(game.getLiveRecognitionGain(absent.liveHistory[0]), 0);
  const ill = {
    ...ready,
    illnessActive: true,
    practicedThisWeek: false,
    weekActions: ready.weekActions.map((action) => ({ ...action, type: "rest" })),
  };
  assert.throws(() => game.resolveWeekendLive(ill, "attend", "challenge"), /療養中/);
  assert.equal(game.resolveWeekendLive(ill, "rest", "challenge").liveHistory[0].strategy, "challenge");
});

test("milestone challenge targets rise by season and are stored with challenge results", () => {
  const weeks = [13, 26, 39, 52];
  const targets = [70, 71, 72, 73];
  assert.deepEqual(weeks.map((week) => game.getChallengeTarget(week)), targets);

  for (const [index, week] of weeks.entries()) {
    const ready = {
      ...completeWeekdayActions(startJob()),
      currentWeek: week,
      condition: 100,
      groupSynergy: 30,
      vocalSkill: 100,
      danceSkill: 100,
      practicedThisWeek: true,
    };
    const resolved = game.resolveWeekendLive(ready, "attend", "challenge");
    const record = resolved.liveHistory[0];
    assert.equal(record.rating, 70);
    assert.equal(record.challengeTarget, targets[index]);
    assert.equal(game.getChallengeOutcome(record).succeeded, index === 0);
    assert.equal(resolved.groupSynergy, index === 0 ? 30 : 27);
  }
});

test("strategy results persist, legacy lineups remain intact and one-man audience uses pre-live recognition", () => {
  const originalStorage = globalThis.localStorage;
  const values = new Map();
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  try {
    const ready = {
      ...completeWeekdayActions(startJob()),
      currentWeek: 13,
      condition: 100,
      groupSynergy: 30,
      vocalSkill: 100,
      danceSkill: 100,
      practicedThisWeek: true,
    };
    const hosted = game.resolveWeekendLive(ready, "attend", "challenge");
    game.saveGame("auto", hosted);
    const restored = game.loadGame("auto");
    assert.deepEqual(restored.liveHistory, hosted.liveHistory);
    assert.equal(game.getRecognition(restored.liveHistory), 8);
    const legacy = {
      ...hosted,
      liveHistory: hosted.liveHistory.map(({ strategy, challengeTarget, ...record }) => ({
        ...record,
        liveType: "weekend",
        lineup: game.getLiveLineup(13, "weekend"),
      })),
    };
    game.saveGame("1", legacy);
    const restoredLegacy = game.loadGame("1");
    assert.deepEqual(restoredLegacy.liveHistory, legacy.liveHistory);
    assert.equal(game.getRecognition(restoredLegacy.liveHistory), 4);
    const finalReady = { ...ready, currentWeek: 52, liveHistory: restored.liveHistory };
    const final = game.resolveWeekendLive(finalReady, "attend", "challenge");
    assert.equal(final.liveHistory.at(-1).challengeTarget, 73);
    assert.equal(game.getLiveRecognitionGain(final.liveHistory.at(-1)), 0);
    assert.equal(game.getRecognition(final.liveHistory), 8);
    assert.equal(final.groupSynergy, 27);
    assert.equal(game.getOneManAudience(final.liveHistory).count, 74);
    const finalFailure = game.resolveWeekendLive({ ...finalReady, groupSynergy: 0, vocalSkill: 0, danceSkill: 0 }, "rest", "challenge");
    assert.equal(game.getLiveRecognitionGain(finalFailure.liveHistory.at(-1)), 0);
    assert.equal(finalFailure.groupSynergy, 0);
  } finally {
    if (originalStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = originalStorage;
  }
});

test("live absence can provide work or rest benefits without skipping the performance", () => {
  const partTime = startJob();
  const weekdayState = {
    ...partTime,
    currentWeek: 6,
    weekdayLiveResolved: false,
  };
  const rested = game.resolveWeekdayLive(weekdayState, "rest");
  assert.equal(rested.condition, 95);
  assert.equal(rested.liveHistory[0].attended, false);
  assert.equal(rested.liveHistory[0].attendanceChoice, "rest");

  const worked = game.resolveWeekdayLive(weekdayState, "work");
  assert.equal(worked.funds, 13000);
  assert.equal(worked.liveHistory[0].attended, false);

  const attended = game.resolveWeekdayLive(weekdayState, "attend");
  assert.equal(attended.condition, 70);
  assert.equal(attended.liveHistory[0].attended, true);

  const office = {
    ...startJob(game.JOB_TYPES.OFFICE),
    currentWeek: 6,
    weekdayLiveResolved: false,
  };
  assert.equal(game.resolveWeekdayLive(office, "work").funds, 18000);
});

test("a full week must resolve its weekend live before advancing", () => {
  const initial = startJob();
  const fullWeek = game.performAction(
    game.performAction(initial, "rest"),
    "rest",
  );
  assert.throws(() => game.advanceWeek(fullWeek), /ライブをすべて終えて/);

  const withLive = game.resolveWeekendLive(fullWeek, "work");
  assert.equal(withLive.funds, 13000);
  assert.equal(withLive.liveHistory.length, 1);
  assert.equal(game.advanceWeek(withLive).currentWeek, 2);
});

test("very low condition triggers one recovery week, forces absence and then clears", () => {
  let state = { ...startJob(), condition: game.ILLNESS_TRIGGER_THRESHOLD };
  state = game.performAction(game.performAction(state, "work"), "work");
  state = game.resolveWeekendLive(state, "work");
  state = game.advanceWeek(state);
  assert.equal(state.currentWeek, 2);
  assert.equal(state.illnessActive, true);
  assert.equal(state.usedActionSlots, 2);
  assert.deepEqual(state.weekActions.map((action) => action.type), ["rest", "rest"]);
  assert.equal(state.condition, 40);
  assert.throws(() => game.performAction(state, "rest"), /療養中/);
  assert.throws(() => game.resolveWeekendLive(state, "attend"), /ライブを休んで/);
  const live = game.resolveWeekendLive(state, "rest");
  assert.equal(live.liveHistory.at(-1).attended, false);
  assert.equal(live.condition, 55);
  const recovered = game.advanceWeek(live);
  assert.equal(recovered.currentWeek, 3);
  assert.equal(recovered.illnessActive, false);
});

test("illness recovery reserves one action for weekday live and never blocks the final one-man", () => {
  let state = { ...startJob(), currentWeek: 5, condition: 10 };
  state = game.performAction(game.performAction(state, "work"), "work");
  state = game.resolveWeekendLive(state, "work");
  state = game.advanceWeek(state);
  assert.equal(state.currentWeek, 6);
  assert.equal(state.illnessActive, true);
  assert.equal(state.usedActionSlots, 1);
  assert.equal(state.weekdayLiveResolved, false);
  assert.throws(() => game.resolveWeekdayLive(state, "attend"), /ライブを休んで/);
  state = game.resolveWeekdayLive(state, "rest");
  assert.equal(state.usedActionSlots, 2);
  assert.equal(state.weekActions.at(-1).type, "weekdayLive");

  state = { ...startJob(), currentWeek: 51, condition: 10, weekdayLiveResolved: false };
  state = game.performAction(game.resolveWeekdayLive(state, "work"), "work");
  state = game.resolveWeekendLive(state, "work");
  state = game.advanceWeek(state);
  assert.equal(state.currentWeek, 52);
  assert.equal(state.illnessActive, false);
  assert.equal(state.usedActionSlots, 0);
});

test("the 52nd weekend live is a one-man and campaign completion is guarded", () => {
  const state = completed52();
  assert.equal(state.liveHistory.length, 60);
  assert.equal(state.liveHistory.at(-1).liveType, "oneMan");
  assert.deepEqual(state.liveHistory.at(-1).lineup, ["our_group"]);
  assert.equal(game.finishCampaign(state), state);
  assert.throws(() => game.advanceWeek(state), /52週目が最終週/);
});

test("personal skills persist through save and load", () => {
  const originalStorage = globalThis.localStorage;
  const values = new Map();
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  try {
    let state = game.performAction(startJob(), "practice", { variant: "vocal" });
    state = game.performAction(state, "practice", { variant: "danceLesson" });
    game.saveGame("auto", state);
    const restored = game.loadGame("auto");
    assert.equal(restored.vocalSkill, 50);
    assert.equal(restored.danceSkill, 53);
    assert.equal(restored.funds, 7000);
  } finally {
    if (originalStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = originalStorage;
  }
});

test("save slots persist, restore and reject corrupt data", () => {
  const originalStorage = globalThis.localStorage;
  const values = new Map();
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };

  try {
    const state = startJob();
    assert.equal(game.loadGame("auto"), null);

    game.saveGame("auto", state);
    game.saveGame(1, game.performAction(state, "practice"));
    assert.equal(game.loadGame("auto").currentWeek, 1);
    assert.equal(game.loadGame("1").usedActionSlots, 1);
    assert.throws(() => game.saveGame("invalid", state), /セーブ枠/);

    let activeStoryState = game.triggerStoryEvent(state, "weekStart");
    activeStoryState = game.advanceStoryLine(activeStoryState);
    game.saveGame("auto", activeStoryState);
    const restoredStoryState = game.loadGame("auto");
    assert.equal(restoredStoryState.currentEventId, "campaign52_common_opening");
    assert.equal(restoredStoryState.eventLineIndex, 1);

    values.set("spotlight-save-v1-2", "{broken");
    assert.throws(() => game.loadGame(2), /解析できません/);

    const oldState = { ...state, schemaVersion: 2 };
    delete oldState.weekdayLiveResolved;
    delete oldState.weekendLiveResolved;
    values.set("spotlight-save-v1-3", JSON.stringify({
      version: 1,
      savedAt: new Date().toISOString(),
      state: oldState,
    }));
    assert.throws(() => game.loadGame(3), /旧12週版/);
  } finally {
    if (originalStorage === undefined) {
      delete globalThis.localStorage;
    } else {
      globalThis.localStorage = originalStorage;
    }
  }
});

test("office promise choice warns about a weekday live in the following week", () => {
  const originalStorage = globalThis.localStorage;
  const values = new Map();
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  try {
    const state = {
      ...startJob(game.JOB_TYPES.OFFICE),
      currentWeek: 5,
      currentEventId: "member_a_concern_open",
      eventLineIndex: 1,
      eventShownThisWeek: true,
    };
    game.saveGame("auto", state);
    let clickHandler;
    const app = {
      innerHTML: "",
      querySelector: () => null,
      addEventListener: (type, handler) => { if (type === "click") clickHandler = handler; },
    };
    class FakeElement {
      constructor(action) { this.dataset = { action }; }
      closest() { return this; }
      hasAttribute() { return false; }
    }
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8"), {
      document: { querySelector: () => app }, Element: FakeElement, Error,
      GameModel: game, StoryEvents: storyData,
    });
    clickHandler({ target: new FakeElement("continue-game") });
    assert.match(app.innerHTML, /来週は平日ライブがあるため、約束には有給が必要です。残り4日/);
  } finally {
    if (originalStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = originalStorage;
  }
});

test("paid leave is available from the weekend screen after a weekday live", () => {
  const originalStorage = globalThis.localStorage;
  const values = new Map();
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  try {
    let state = {
      ...startJob(game.JOB_TYPES.OFFICE),
      currentWeek: 6,
      weekdayLiveResolved: false,
      pendingPromise: { characterId: "member_a", dueWeek: 6, status: "pending" },
    };
    state = game.resolveWeekdayLive(state, "attend");
    game.saveGame("auto", state);
    let clickHandler;
    const app = {
      innerHTML: "",
      querySelector: (selector) => selector === "#spend-time-character" ? { value: "member_a" } : null,
      addEventListener: (type, handler) => { if (type === "click") clickHandler = handler; },
    };
    class FakeElement {
      constructor(action, data = {}) { this.dataset = { action, ...data }; }
      closest() { return this; }
      hasAttribute() { return false; }
      querySelector() { return { value: "standard" }; }
    }
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8"), {
      document: { querySelector: () => app }, Element: FakeElement, Error,
      GameModel: game, StoryEvents: storyData,
    });
    const click = (action, data) => clickHandler({ target: new FakeElement(action, data) });
    click("continue-game");
    assert.match(app.innerHTML, /有給：残り4日/);
    assert.match(app.innerHTML, /data-action="use-paid-leave"/);
    click("use-paid-leave");
    assert.match(app.innerHTML, /有給：残り3日/);
    assert.match(app.innerHTML, /平日の行動枠：1 \/ 2 使用/);
    assert.equal(game.loadGame("auto").paidLeaveRemaining, 3);
    click("perform-action", { type: "spendTime" });
    const saved = game.loadGame("auto");
    assert.equal(saved.pendingPromise.status, "fulfilled");
    assert.equal(saved.usedActionSlots, 2);
    assert.equal(saved.paidLeaveRemaining, 3);
  } finally {
    if (originalStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = originalStorage;
  }
});

test("schedule selection changes details without executing an action", () => {
  const originalStorage = globalThis.localStorage;
  const values = new Map();
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  try {
    let state = game.startCurrentWeek(game.createInitialGameState(game.JOB_TYPES.OFFICE));
    state = game.chooseSeasonGoal(state, "foundation");
    game.saveGame("auto", state);
    let clickHandler;
    const buttons = ["work", "practice"].map((type) => ({
      dataset: { type },
      setAttribute(name, value) { this[name] = value; },
    }));
    const cards = ["work", "practice"].map((type) => ({
      dataset: { scheduleType: type },
      classList: { toggle(name, selected) { this[name] = selected; } },
    }));
    const content = { scrollTop: 100 };
    const app = {
      innerHTML: "",
      querySelector: (selector) => selector === ".schedule-content" ? content : null,
      querySelectorAll: (selector) => selector.startsWith(".schedule-menu") ? buttons : cards,
      addEventListener: (type, handler) => { if (type === "click") clickHandler = handler; },
    };
    class FakeElement {
      constructor(action, data = {}) { this.dataset = { action, ...data }; }
      closest() { return this; }
      hasAttribute() { return false; }
    }
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8"), {
      document: { querySelector: () => app },
      Element: FakeElement,
      Error,
      GameModel: game,
      StoryEvents: storyData,
      matchMedia: () => ({ matches: true, addEventListener() {} }),
    });
    const click = (action, data) => clickHandler({ target: new FakeElement(action, data) });
    click("continue-game");
    click("schedule");
    assert.match(app.innerHTML, /data-type="work" aria-pressed="false">仕事（不可）/);
    assert.match(app.innerHTML, /会社員は固定給のため選択できません/);
    click("select-schedule-action", { type: "work" });
    assert.equal(buttons[0]["aria-pressed"], "true");
    assert.equal(buttons[1]["aria-pressed"], "false");
    assert.equal(cards[0].classList["is-selected"], true);
    assert.equal(cards[1].classList["is-selected"], false);
    assert.equal(content.scrollTop, 0);
    assert.equal(game.loadGame("auto").usedActionSlots, 0);
  } finally {
    if (originalStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = originalStorage;
  }
});

test("live results omit duplicate notices but retain autosave failures", () => {
  const originalStorage = globalThis.localStorage;
  const values = new Map();
  let failing = false;
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      if (failing) throw new Error("storage write failed");
      values.set(key, value);
    },
  };
  try {
    const weekday = { ...startJob(), currentWeek: 6, weekStartProcessedFor: 6, weekdayLiveResolved: false };
    const weekend = completeWeekdayActions(startJob());
    const hosted = { ...weekend, currentWeek: 13, weekStartProcessedFor: 13 };
    const finalWeek = { ...startJob(), currentWeek: 52, weekStartProcessedFor: 52 };
    const oneMan = completeWeekdayActions(finalWeek);
    for (const [type, initial] of [["weekday", weekday], ["weekend", weekend], ["weekend", hosted], ["weekend", oneMan]]) {
      for (const failure of [false, true]) {
        failing = false;
        game.saveGame("auto", initial);
        let clickHandler;
        const app = {
          innerHTML: "",
          querySelector: () => null,
          addEventListener: (eventType, handler) => { if (eventType === "click") clickHandler = handler; },
        };
        class FakeElement {
          constructor(action, data = {}) { this.dataset = { action, ...data }; }
          closest() { return this; }
          hasAttribute() { return false; }
        }
        vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8"), {
          document: { querySelector: () => app },
          Element: FakeElement,
          Error,
          GameModel: game,
          StoryEvents: storyData,
        });
        const click = (action, data) => clickHandler({ target: new FakeElement(action, data) });
        click("continue-game");
        if (type === "weekday") click("schedule");
        failing = failure;
        click(`resolve-${type}-live`, { choice: "rest" });

        const expectedState = type === "weekday"
          ? game.resolveWeekdayLive(initial, "rest")
          : game.resolveWeekendLive(initial, "rest");
        const expected = expectedState.liveHistory.at(-1);
        assert.ok(app.innerHTML.includes(`${expected.rank} ${expected.rating}点`));
        assert.match(app.innerHTML, /休息のため欠席/);
        assert.match(app.innerHTML, /class="live-result-overview"/);
        assert.match(app.innerHTML, /class="live-result-story live-outcome"/);
        assert.ok(app.innerHTML.includes(`知名度 +${game.getLiveRecognitionGain(expected)}`));
        if (expected.liveType === "oneMan") {
          assert.ok(app.innerHTML.includes(`観客数：${game.getOneManAudience(expectedState.liveHistory).count.toLocaleString("ja-JP")}人`));
        } else {
          assert.match(app.innerHTML, /後日、メンバーから聞いたライブ後の交流/);
        }
        if (expected.strategy) assert.match(app.innerHTML, /方針：安定重視/);
        if (failure) {
          assert.match(app.innerHTML, /自動保存に失敗しました: storage write failed/);
        } else {
          assert.doesNotMatch(app.innerHTML, /class="notice"/);
          if (type === "weekend" && !game.triggerStoryEvent(expectedState, "live", expected.liveType).currentEventId) {
            click("continue-live-result");
            assert.match(app.innerHTML, /今週のライブ結果/);
            assert.ok(app.innerHTML.includes(`知名度 +${game.getLiveRecognitionGain(expected)}`));
          }
        }
      }
    }
  } finally {
    if (originalStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = originalStorage;
  }
});

test("compact weekend live preserves choice outcomes and displays job and illness restrictions", () => {
  const originalStorage = globalThis.localStorage;
  const values = new Map();
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  try {
    const partTime = completeWeekdayActions(startJob());
    const office = completeWeekdayActions(startJob(game.JOB_TYPES.OFFICE));
    let illness = { ...startJob(), condition: game.ILLNESS_TRIGGER_THRESHOLD };
    illness = game.performAction(game.performAction(illness, "work"), "work");
    illness = game.advanceWeek(game.resolveWeekendLive(illness, "work"));
    illness = { ...illness, pendingPromise: { characterId: "member_a", dueWeek: 2, status: "pending" } };
    for (const [state, choice] of [
      [partTime, "attend"], [partTime, "work"], [partTime, "rest"],
      [office, "work"], [illness, "rest"],
    ]) {
      game.saveGame("auto", state);
      let clickHandler;
      const app = {
        innerHTML: "",
        querySelector: () => null,
        addEventListener: (type, handler) => { if (type === "click") clickHandler = handler; },
      };
      class FakeElement {
        constructor(action, data = {}) { this.dataset = { action, ...data }; }
        closest() { return this; }
        hasAttribute() { return false; }
      }
      vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8"), {
        document: { querySelector: () => app },
        Element: FakeElement,
        Error,
        GameModel: game,
        StoryEvents: storyData,
        matchMedia: () => ({ matches: true, addEventListener() {} }),
      });
      const click = (action, data) => clickHandler({ target: new FakeElement(action, data) });
      click("continue-game");
      assert.match(app.innerHTML, /weekend-live-page/);
      if (state.illnessActive) {
        assert.match(app.innerHTML, /療養中・藤崎 莉子との約束：今週/);
        assert.match(app.innerHTML, /data-choice="attend" disabled/);
        assert.match(app.innerHTML, /data-choice="work" disabled/);
        assert.match(app.innerHTML, /data-action="notify-promise"/);
      } else {
        assert.match(app.innerHTML, state.jobType === game.JOB_TYPES.OFFICE
          ? /追加収入・ライブ収入なし/ : /収入3,000円・ライブ収入なし/);
      }
      click("resolve-weekend-live", { choice });
      const expected = game.resolveWeekendLive(state, choice);
      const result = game.loadGame("auto");
      assert.equal(result.funds, expected.funds);
      assert.equal(result.condition, expected.condition);
      assert.equal(result.liveHistory.at(-1).attendanceChoice, choice);
    }
  } finally {
    if (originalStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = originalStorage;
  }
});

test("story notices dismiss without advancing the current dialogue", () => {
  const originalStorage = globalThis.localStorage;
  const values = new Map();
  let failing = false;
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      if (failing) throw new Error("storage write failed");
      values.set(key, value);
    },
  };
  try {
    const state = game.triggerStoryEvent(startJob(), "weekStart");
    const lines = game.getStoryEvent(state.currentEventId).lines;
    game.saveGame("auto", state);
    let clickHandler;
    const app = {
      innerHTML: "",
      querySelector: () => null,
      addEventListener: (type, handler) => { if (type === "click") clickHandler = handler; },
    };
    class FakeElement {
      constructor(action) { this.dataset = { action }; }
      closest() { return this; }
      hasAttribute() { return false; }
    }
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8"), {
      document: { querySelector: () => app },
      Element: FakeElement,
      Error,
      GameModel: game,
      StoryEvents: storyData,
      matchMedia: () => ({ matches: true, addEventListener() {} }),
    });
    const click = (action) => clickHandler({ target: new FakeElement(action) });
    click("continue-game");
    assert.match(app.innerHTML, /story-notice-dialogue/);
    assert.match(app.innerHTML, /セーブデータを読み込みました/);
    assert.ok(app.innerHTML.includes(lines[0].text));
    click("dismiss-notice");
    assert.doesNotMatch(app.innerHTML, /story-notice-dialogue/);
    assert.ok(app.innerHTML.includes(lines[0].text));
    assert.equal(game.loadGame("auto").eventLineIndex, 0);

    failing = true;
    click("next-story-line");
    assert.match(app.innerHTML, /story-notice-dialogue/);
    assert.match(app.innerHTML, /自動保存に失敗しました/);
    assert.ok(app.innerHTML.includes(lines[1].text));
    click("dismiss-notice");
    assert.doesNotMatch(app.innerHTML, /story-notice-dialogue/);
    assert.ok(app.innerHTML.includes(lines[1].text));
  } finally {
    if (originalStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = originalStorage;
  }
});

test("compact home preserves goal selection and simultaneous warnings and promises", () => {
  const originalStorage = globalThis.localStorage;
  const values = new Map();
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  try {
    const state = {
      ...game.startCurrentWeek(game.createInitialGameState(game.JOB_TYPES.PART_TIME)),
      condition: 10,
      practiceBonusWeek: 2,
      pendingPromise: { characterId: "member_a", dueWeek: 2, status: "pending" },
    };
    game.saveGame("auto", state);

    let clickHandler;
    const app = {
      innerHTML: "",
      querySelector: () => null,
      addEventListener: (type, handler) => { if (type === "click") clickHandler = handler; },
    };
    class FakeElement {
      constructor(action, data = {}) { this.dataset = { action, ...data }; }
      closest() { return this; }
      hasAttribute() { return false; }
    }
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8"), {
      document: { querySelector: () => app },
      Element: FakeElement,
      Error,
      GameModel: game,
      StoryEvents: storyData,
      matchMedia: () => ({ matches: true, addEventListener() {} }),
    });
    const click = (action, data) => clickHandler({ target: new FakeElement(action, data) });
    click("continue-game");

    assert.match(app.innerHTML, /シーズン課題：未選択（選択してください）/);
    assert.match(app.innerHTML, /体調がかなり低下・来週の練習ボーナス・藤崎 莉子との約束：第2週/);
    assert.match(app.innerHTML, /data-action="schedule" disabled/);

    click("choose-season-goal", { goal: "foundation" });
    assert.equal(game.loadGame("auto").seasonChallenge.goalId, "foundation");
    assert.match(app.innerHTML, /練習と交流を重ねる：進行中/);
    assert.doesNotMatch(app.innerHTML, /data-action="schedule" disabled/);

    click("notify-promise");
    assert.equal(game.loadGame("auto").pendingPromise.status, "notified");
    assert.match(app.innerHTML, /藤崎 莉子との約束：連絡済み/);
  } finally {
    if (originalStorage === undefined) {
      delete globalThis.localStorage;
    } else {
      globalThis.localStorage = originalStorage;
    }
  }
});

test("romance confirmation keeps an independent pre-choice save and continues on storage failures", () => {
  const originalStorage = globalThis.localStorage;
  const appSource = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");
  try {
    for (const failure of ["none", "choice", "both"]) {
      const values = new Map();
      let failing = false;
      globalThis.localStorage = {
        getItem: (key) => values.get(key) ?? null,
        setItem: (key, value) => {
          if (failing && (failure === "both" || (failure === "choice" && key.endsWith("-choice")))) {
            throw new Error("storage write failed");
          }
          values.set(key, value);
        },
      };
      let state = {
        ...startJob(),
        currentWeek: 4,
        affection: { ...startJob().affection, member_a: 30 },
        trust: { ...startJob().trust, member_a: 40 },
        flags: ["met_member_a", "concern_opened_member_a"],
      };
      state = game.triggerStoryEvent(state, "action", "spendTime", { characterId: "member_a" });
      game.saveGame("choice", startJob());
      const previousChoiceSave = values.get("spotlight-save-v1-choice");
      game.saveGame("auto", state);

      let clickHandler;
      const app = {
        innerHTML: "",
        querySelector: () => null,
        addEventListener: (type, handler) => { if (type === "click") clickHandler = handler; },
      };
      class FakeElement {
        constructor(action, data = {}) { this.dataset = { action, ...data }; }
        closest(selector) {
          return selector === ".save-slot"
            ? { querySelector: () => ({ textContent: "choice" }) }
            : this;
        }
        hasAttribute() { return false; }
      }
      vm.runInNewContext(appSource, {
        document: { querySelector: () => app },
        Element: FakeElement,
        Error,
        GameModel: game,
        StoryEvents: storyData,
      });
      const click = (action, data) => clickHandler({ target: new FakeElement(action, data) });
      click("continue-game");
      click("choose-story-option", { choice: "romance" });
      assert.match(app.innerHTML, /この選択を確定する/);
      failing = true;
      click("confirm-story-choice");
      assert.match(app.innerHTML, /私も同じ気持ちだよ/);

      if (failure === "none") {
        assert.equal(game.loadGame("auto").currentEventId, "member_a_route_yes_none");
        assert.equal(game.loadGame("choice").currentEventId, "member_a_route_choice");
        click("saves");
        assert.match(app.innerHTML, /重要な選択前/);
        click("load-slot");
        assert.match(app.innerHTML, /data-action="choose-story-option"/);
        click("choose-story-option", { choice: "friendship" });
        assert.equal(game.loadGame("auto").currentEventId, "member_a_route_friendship_response");
        assert.equal(game.loadGame("choice").currentEventId, "member_a_route_choice");
      } else {
        assert.equal(values.get("spotlight-save-v1-choice"), previousChoiceSave);
        assert.match(app.innerHTML, /選択前の保存に失敗/);
        assert.match(app.innerHTML, /以前のデータが残っている場合/);
        if (failure === "both") {
          assert.match(app.innerHTML, /自動保存に失敗/);
        } else {
          assert.doesNotMatch(app.innerHTML, /自動保存に失敗/);
          assert.equal(game.loadGame("auto").currentEventId, "member_a_route_yes_none");
        }
      }
    }
  } finally {
    if (originalStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = originalStorage;
  }
});

test("storage failures are surfaced to callers", () => {
  const originalStorage = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: () => { throw new Error("storage read failed"); },
    setItem: () => { throw new Error("storage write failed"); },
  };
  try {
    const state = startJob();
    assert.throws(() => game.saveGame("auto", state), /storage write failed/);
    assert.throws(() => game.loadGame("auto"), /storage read failed/);
  } finally {
    if (originalStorage === undefined) {
      delete globalThis.localStorage;
    } else {
      globalThis.localStorage = originalStorage;
    }
  }
});
