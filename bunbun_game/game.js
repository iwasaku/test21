(function exposeGameModel(root) {
  "use strict";

  const STORY_EVENT_DATA = root.StoryEvents
    ?? (typeof require === "function" ? require("./events.js") : null);
  if (!STORY_EVENT_DATA || !Array.isArray(STORY_EVENT_DATA.events)
    || !Array.isArray(STORY_EVENT_DATA.weekdayLiveWeeks)) {
    throw new Error("ストーリーイベントデータを読み込めません。");
  }
  const CHARACTER_IDS = Object.freeze(["member_a", "member_b", "member_c"]);
  const CAFE_PRELUDES = CHARACTER_IDS.flatMap((characterId) => {
    const label = STORY_EVENT_DATA.characterLabels?.[characterId];
    if (typeof label !== "string" || !label) {
      throw new Error(`カフェのイベントに必要なメンバー情報がありません: ${characterId}`);
    }
    return [false, true].map((transition) => ({
      id: `${characterId}_cafe_prelude${transition ? "_transition" : ""}`,
      type: "individual",
      cafePrelude: true,
      characterId,
      backgroundId: "cafe",
      title: `${label}とカフェで`,
      lines: [
        { speaker: "narrator", text: `${label}とカフェで飲み物を片手に、ゆっくり話した。` },
        ...(transition ? [{ speaker: "narrator", text: "──別の場面。" }] : []),
      ],
      choices: [],
    }));
  });
  // Older event data may already contain the preludes; use the model's copy for compatibility.
  const STORY_EVENTS = [...STORY_EVENT_DATA.events.filter((event) => !event.cafePrelude), ...CAFE_PRELUDES];
  const STORY_EVENT_BY_ID = new Map(STORY_EVENTS.map((event) => [event.id, event]));
  const JOB_TYPES = Object.freeze({
    PART_TIME: "partTime",
    OFFICE: "office",
  });
  const WORK_CONDITION_COST = 5;
  const ACTION_TYPES = Object.freeze([
    "work",
    "practice",
    "rest",
    "spendTime",
    "consult",
  ]);
  const ACTION_VARIANTS = Object.freeze({
    practice: Object.freeze({
      standard: Object.freeze({ label: "グループ練習", cost: 0, groupSynergy: 1, condition: -5, description: "連携+1、体調-5" }),
      vocal: Object.freeze({ label: "歌唱練習", cost: 0, vocalSkill: 5, condition: -5, description: "歌唱力+5、体調-5" }),
      dance: Object.freeze({ label: "ダンス練習", cost: 0, danceSkill: 5, condition: -5, description: "ダンス力+5、体調-5" }),
      vocalLesson: Object.freeze({ label: "歌唱の自主レッスン", cost: 3000, vocalSkill: 8, condition: -5, description: "歌唱力+8、体調-5" }),
      danceLesson: Object.freeze({ label: "ダンスの自主レッスン", cost: 3000, danceSkill: 8, condition: -5, description: "ダンス力+8、体調-5" }),
    }),
    rest: Object.freeze({
      standard: Object.freeze({ label: "自宅で休む", cost: 0, condition: 15, description: "体調+15" }),
      care: Object.freeze({ label: "体のケア", cost: 2000, condition: 25, description: "体調+25" }),
    }),
    spendTime: Object.freeze({
      standard: Object.freeze({ label: "一緒に過ごす", cost: 0, affection: 5, trust: 0, description: "親密度+5" }),
      cafe: Object.freeze({ label: "カフェで話す", cost: 1000, affection: 5, trust: 3, description: "親密度+5、信頼+3" }),
      gift: Object.freeze({ label: "プレゼントを贈る", cost: 1500, affection: 7, trust: 2, description: "親密度+7、信頼+2" }),
    }),
  });
  const EVENT_TYPES = Object.freeze([
    "common",
    "individual",
    "concern",
    "route",
    "live",
    "ending",
  ]);
  const SAVE_VERSION = 1;
  const GAME_SCHEMA_VERSION = 18;
  const MAX_FINISH_STOCK = 3;
  const MAX_WEEKS = 52;
  const SEASON_WEEKS = 13;
  const LEGACY_WEEKS = 12;
  const ACTION_SLOTS_PER_WEEK = 2;
  const OFFICE_PAID_LEAVE_DAYS = 4;
  const ILLNESS_WARNING_THRESHOLD = 30;
  const ILLNESS_TRIGGER_THRESHOLD = 10;
  const PRACTICE_BONUS = 2;
  const ROMANCE_AFFECTION_MIN = 30;
  const ROMANCE_TRUST_MIN = 40;
  const WEEKDAY_LIVE_WEEKS = STORY_EVENT_DATA.weekdayLiveWeeks;
  const HOSTED_LIVE_WEEKS = Object.freeze([13, 26, 39]);
  const LIVE_STRATEGIES = Object.freeze(["steady", "challenge"]);
  const LIVE_PERFORMANCE_FOCI = Object.freeze(["balanced", "vocal", "dance", "unity"]);
  const CHALLENGE_TARGET = 70;
  const MILESTONE_CHALLENGE_TARGETS = Object.freeze({ 13: 70, 26: 71, 39: 72, 52: 73 });
  const SEASON_BONUS = 2;
  const INITIAL_PERSONAL_SKILL = 45;
  const LEGACY_SEASON_CHALLENGES = Object.freeze([
    {
      title: "仲間になる", goals: [
        { id: "foundation", label: "練習と交流を重ねる", requirements: [{ key: "practice", label: "練習", target: 1 }, { key: "members", label: "交流したメンバー", target: 1 }] },
        { id: "meet", label: "二人の仲間と交流する", requirements: [{ key: "members", label: "交流したメンバー", target: 2 }] },
      ]
    },
    {
      title: "表現を磨く", goals: [
        { id: "both_skills", label: "歌唱とダンスを磨く", requirements: [{ key: "vocal", label: "歌唱練習", target: 1 }, { key: "dance", label: "ダンス練習", target: 1 }] },
        { id: "perform", label: "個人練習をステージに生かす", requirements: [{ key: "individual", label: "歌唱またはダンス練習", target: 1 }, { key: "attend", label: "ライブ参加", target: 1 }] },
      ]
    },
    {
      title: "活動と生活の両立", goals: [
        { id: "balance", label: "休息とライブを両立する", requirements: [{ key: "rest", label: "休息", target: 2 }, { key: "attend", label: "ライブ参加", target: 1 }] },
        { id: "support", label: "休息しながら仲間と支え合う", requirements: [{ key: "rest", label: "休息", target: 1 }, { key: "members", label: "交流したメンバー", target: 2 }] },
      ]
    },
    {
      title: "ワンマンの準備", goals: [
        { id: "prepare", label: "歌とダンスを整え、休息する", requirements: [{ key: "vocal", label: "歌唱練習", target: 1 }, { key: "dance", label: "ダンス練習", target: 1 }, { key: "rest", label: "休息", target: 1 }] },
        { id: "together", label: "仲間との絆と練習を重ねる", requirements: [{ key: "practice", label: "練習", target: 1 }, { key: "members", label: "交流したメンバー", target: 2 }] },
      ]
    },
  ]);
  const SEASON_CHALLENGES = Object.freeze(LEGACY_SEASON_CHALLENGES.map((season, index) => ({
    ...season,
    goals: season.goals.map((goal) => {
      if (index === 2) {
        return goal.id === "balance" ? {
          ...goal,
          requirements: [
            { key: "restOnlyWeeks", label: "休息のみの週", target: 2 },
            { key: "attendOnlyWeeks", label: "参加のみの週", target: 2 },
          ],
        } : goal;
      }
      return {
        ...goal,
        label: goal.id === "meet" ? "三人の仲間と交流する" : goal.label,
        requirements: goal.requirements.map((requirement) => ({ ...requirement, target: requirement.target + 1 })),
      };
    }),
  })));
  const SAVE_SLOTS = Object.freeze(["auto", "choice", "1", "2", "3"]);
  const LIVE_CHOICES = Object.freeze(["attend", "work", "rest"]);
  const LEGACY_GUEST_LINEUPS = Object.freeze([
    ["guest_a", "guest_b", "guest_c"],
    ["guest_a", "guest_b", "guest_d"],
    ["guest_a", "guest_c", "guest_d"],
    ["guest_b", "guest_c", "guest_e"],
    ["guest_a", "guest_d", "guest_e"],
    ["guest_b", "guest_d", "guest_f"],
    ["guest_a", "guest_e", "guest_f"],
    ["guest_c", "guest_e", "guest_f"],
    ["guest_b", "guest_c", "guest_d"],
    ["guest_a", "guest_c", "guest_f"],
    ["guest_b", "guest_d", "guest_e"],
    ["guest_a", "guest_b", "guest_e"],
    ["guest_a", "guest_b", "guest_f"],
    ["guest_a", "guest_c", "guest_e"],
    ["guest_a", "guest_d", "guest_f"],
    ["guest_b", "guest_c", "guest_f"],
    ["guest_b", "guest_d", "guest_f"],
    ["guest_b", "guest_e", "guest_f"],
    ["guest_c", "guest_d", "guest_e"],
    ["guest_c", "guest_d", "guest_f"],
    ["guest_d", "guest_e", "guest_f"],
    ["guest_a", "guest_b", "guest_c"],
    ["guest_a", "guest_c", "guest_d"],
  ]);
  const GUEST_IDS = Object.keys(STORY_EVENT_DATA.guestGroups);
  const ROTATING_GUEST_LINEUPS = Object.freeze(Array.from(
    { length: Math.ceil(GUEST_IDS.length / 3) },
    (_, lineupIndex) => Object.freeze(Array.from(
      { length: 3 },
      (_, guestIndex) => GUEST_IDS[(lineupIndex * 3 + guestIndex) % GUEST_IDS.length],
    )),
  ));
  const GUEST_LABELS = Object.freeze({
    ...Object.fromEntries(GUEST_IDS.map((id, index) => [
      id,
      `共演グループ${String.fromCharCode(65 + index)}`,
    ])),
    our_group: "自グループ",
  });

  /**
   * @typedef {"partTime" | "office"} JobType
   * @typedef {{
   *   type: string,
   *   characterId: string | null,
   *   summary: string
   * }} CompletedAction
   * @typedef {{
   *   schemaVersion: number,
   *   currentWeek: number,
   *   campaignWeeks: number,
   *   jobType: JobType,
   *   weeklyActionSlots: number,
   *   paidLeaveRemaining: number,
   *   paidLeaveUsedThisWeek: boolean,
   *   usedActionSlots: number,
   *   weekStartProcessedFor: number,
   *   weekActions: CompletedAction[],
   *   practicedThisWeek: boolean,
   *   practiceBonusWeek: number | null,
   *   finishStock: number,
   *   weekdayLiveResolved: boolean,
   *   weekendLiveResolved: boolean,
   *   affection: Record<string, number>,
   *   trust: Record<string, number>,
   *   vocalSkill: number,
   *   danceSkill: number,
   *   groupSynergy: number,
   *   condition: number,
   *   funds: number,
   *   activeConcerns: string[],
   *   pendingPromise: { characterId: string, dueWeek: number, status: string } | null,
   *   selectedRoute: string | null,
   *   routeRetryWeek: Record<string, number>,
   *   flags: string[],
   *   readEventIds: string[],
   *   currentEventId: string | null,
   *   pendingStoryEventId: string | null,
   *   eventLineIndex: number,
   *   liveHistory: object[],
   *   settings: { textSpeed: string, autoAdvance: boolean }
   * }} GameState
   */

  /**
   * @typedef {{
   *   id: string,
   *   type: string,
   *   week: number,
   *   characterId: string | null,
   *   conditions: object,
   *   title: string,
   *   lines: Array<{ speaker: string, text: string }>,
   *   choices: Array<object>
   * }} StoryEvent
   */

  /**
   * @typedef {{ version: number, savedAt: string, state: GameState }} SaveData
   */

  function clampStat(value) {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      throw new TypeError("状態値には有限の数値を指定してください。");
    }

    return Math.min(100, Math.max(0, value));
  }

  function hasWeekdayLive(week, campaignWeeks = MAX_WEEKS) {
    if (campaignWeeks !== MAX_WEEKS) {
      throw new RangeError("キャンペーンの期間が正しくありません。");
    }
    return WEEKDAY_LIVE_WEEKS.includes(week);
  }

  function getWeekendLiveType(week, campaignWeeks = MAX_WEEKS) {
    if (campaignWeeks !== MAX_WEEKS
      || !Number.isInteger(week) || week < 1 || week > campaignWeeks) {
      throw new RangeError("ライブの週が正しくありません。");
    }
    return week === campaignWeeks ? "oneMan" : HOSTED_LIVE_WEEKS.includes(week) ? "hosted" : "weekend";
  }

  function getLiveLineup(week, liveType, campaignWeeks = MAX_WEEKS) {
    if (liveType === "oneMan") {
      if (week !== campaignWeeks || campaignWeeks !== MAX_WEEKS) {
        throw new RangeError("ワンマンライブの週が正しくありません。");
      }
      return ["our_group"];
    }
    if (!["weekend", "weekday", "hosted"].includes(liveType)) {
      throw new TypeError("ライブの種類が正しくありません。");
    }
    if (campaignWeeks !== MAX_WEEKS
      || !Number.isInteger(week) || week < 1 || week >= campaignWeeks) {
      throw new RangeError("通常ライブの週が正しくありません。");
    }
    if (liveType === "hosted" && getWeekendLiveType(week, campaignWeeks) !== "hosted") {
      throw new RangeError("主催ライブの週が正しくありません。");
    }

    const guestLineup = week <= LEGACY_GUEST_LINEUPS.length
      ? LEGACY_GUEST_LINEUPS[week - 1]
      : ROTATING_GUEST_LINEUPS[(week - LEGACY_GUEST_LINEUPS.length - 1) % ROTATING_GUEST_LINEUPS.length];
    return ["our_group", ...guestLineup.slice(0, liveType === "hosted" ? 1 : 3)];
  }

  function createSeasonChallenge(season) {
    return {
      season,
      goalId: null,
      rulesVersion: 2,
      progress: { practice: 0, vocal: 0, dance: 0, individual: 0, rest: 0, attend: 0, members: [], restOnlyWeeks: 0, attendOnlyWeeks: 0 },
    };
  }

  function getBalanceWeek(state) {
    const rested = state.weekActions.some((action) => action.type === "rest");
    const attended = state.liveHistory.some((record) => record.week === state.currentWeek
      && record.attended && (record.liveType === "weekday" || record.liveType === "weekend"));
    return {
      restOnlyWeeks: rested && !attended ? 1 : 0,
      attendOnlyWeeks: attended && !rested ? 1 : 0,
    };
  }

  function getSeasonStatus(state) {
    const challenge = state.seasonChallenge;
    if (!challenge) return null;
    const definition = (challenge.rulesVersion === 1 ? LEGACY_SEASON_CHALLENGES : SEASON_CHALLENGES)[challenge.season - 1];
    const goal = definition.goals.find((item) => item.id === challenge.goalId) ?? null;
    const currentBalanceWeek = challenge.rulesVersion === 2 && challenge.season === 3
      && state.currentWeek === 39 && !state.weekendLiveResolved && state.weekdayLiveResolved
      && state.usedActionSlots === state.weeklyActionSlots ? getBalanceWeek(state) : null;
    const requirements = goal ? goal.requirements.map((requirement) => ({
      ...requirement,
      count: requirement.key === "members" ? challenge.progress.members.length
        : challenge.progress[requirement.key] + (currentBalanceWeek?.[requirement.key] ?? 0),
    })) : [];
    return {
      season: challenge.season,
      title: definition.title,
      rulesVersion: challenge.rulesVersion,
      goals: definition.goals,
      goal,
      requirements,
      complete: goal !== null && requirements.every((requirement) => requirement.count >= requirement.target),
    };
  }

  function chooseSeasonGoal(state, goalId) {
    assertValidGameState(state);
    if (state.currentEventId) {
      throw new RangeError("ストーリーイベントを終えてから課題を選択してください。");
    }
    const status = getSeasonStatus(state);
    if (!status || status.goal) {
      throw new RangeError("選択できるシーズン課題はありません。");
    }
    if (!status.goals.some((goal) => goal.id === goalId)) {
      throw new TypeError("シーズン課題が正しくありません。");
    }
    return { ...state, seasonChallenge: { ...state.seasonChallenge, goalId } };
  }

  function requireSeasonGoal(state) {
    if (state.seasonChallenge && state.seasonChallenge.goalId === null) {
      throw new RangeError("先にシーズン課題を選んでください。");
    }
  }

  function recordSeasonActivity(state, type, variant = null, characterId = null, count = 1) {
    if (!state.seasonChallenge) return state;
    const progress = { ...state.seasonChallenge.progress };
    if (type === "practice") {
      progress.practice += count;
      if (variant === "vocal" || variant === "vocalLesson") {
        progress.vocal += count;
        progress.individual += count;
      } else if (variant === "dance" || variant === "danceLesson") {
        progress.dance += count;
        progress.individual += count;
      }
    } else if (type === "rest" || type === "attend") {
      progress[type] += count;
    } else if (type === "spendTime" && !progress.members.includes(characterId)) {
      progress.members = [...progress.members, characterId];
    }
    return { ...state, seasonChallenge: { ...state.seasonChallenge, progress } };
  }

  function createInitialGameState(jobType, campaignWeeks = MAX_WEEKS) {
    if (!Object.values(JOB_TYPES).includes(jobType)) {
      throw new TypeError("仕事の種類が正しくありません。");
    }
    if (campaignWeeks !== MAX_WEEKS) {
      throw new TypeError("キャンペーンの期間が正しくありません。");
    }

    const affection = {};
    const trust = {};
    for (const characterId of CHARACTER_IDS) {
      affection[characterId] = 0;
      trust[characterId] = 20;
    }

    return {
      schemaVersion: GAME_SCHEMA_VERSION,
      campaignWeeks,
      seasonChallenge: campaignWeeks === MAX_WEEKS ? createSeasonChallenge(1) : null,
      lastSeasonOutcome: null,
      seasonOutcomes: [null, null, null, null],
      currentWeek: 1,
      jobType,
      weeklyActionSlots: jobType === JOB_TYPES.OFFICE ? 1 : ACTION_SLOTS_PER_WEEK,
      paidLeaveRemaining: jobType === JOB_TYPES.OFFICE ? OFFICE_PAID_LEAVE_DAYS : 0,
      paidLeaveUsedThisWeek: false,
      usedActionSlots: 0,
      weekStartProcessedFor: 0,
      weekActions: [],
      practicedThisWeek: false,
      practiceBonusWeek: null,
      finishStock: 0,
      weekdayLiveResolved: !hasWeekdayLive(1, campaignWeeks),
      weekendLiveResolved: false,
      illnessActive: false,
      affection,
      trust,
      vocalSkill: INITIAL_PERSONAL_SKILL,
      danceSkill: INITIAL_PERSONAL_SKILL,
      groupSynergy: 50,
      condition: 80,
      funds: 10000,
      activeConcerns: [],
      pendingPromise: null,
      selectedRoute: null,
      routeRetryWeek: Object.fromEntries(CHARACTER_IDS.map((id) => [id, 0])),
      flags: [],
      readEventIds: [],
      currentEventId: null,
      pendingStoryEventId: null,
      eventLineIndex: 0,
      eventShownThisWeek: false,
      backlog: [],
      endingId: null,
      campaignFinished: false,
      liveHistory: [],
      settings: {
        textSpeed: "normal",
        autoAdvance: false,
      },
    };
  }

  function startCurrentWeek(state) {
    assertValidGameState(state);
    if (state.weekStartProcessedFor >= state.currentWeek) {
      return state;
    }

    return {
      ...state,
      funds: state.jobType === JOB_TYPES.OFFICE ? state.funds + 8000 : state.funds,
      weekStartProcessedFor: state.currentWeek,
      eventShownThisWeek: false,
    };
  }

  function usePaidLeave(state) {
    assertValidGameState(state);
    if (state.jobType !== JOB_TYPES.OFFICE) {
      throw new RangeError("有給は会社員のみ使えます。");
    }
    if (state.currentEventId || state.campaignFinished || state.weekendLiveResolved) {
      throw new RangeError("今は有給を使えません。");
    }
    if (state.illnessActive) {
      throw new RangeError("療養中は有給を使えません。");
    }
    if (state.paidLeaveRemaining === 0) {
      throw new RangeError("有給の残日数がありません。");
    }
    if (state.paidLeaveUsedThisWeek || state.weeklyActionSlots >= ACTION_SLOTS_PER_WEEK) {
      throw new RangeError("今週はこれ以上有給を使えません。");
    }
    return {
      ...state,
      weeklyActionSlots: state.weeklyActionSlots + 1,
      paidLeaveRemaining: state.paidLeaveRemaining - 1,
      paidLeaveUsedThisWeek: true,
    };
  }

  function applyWorkAction(state) {
    return {
      patch: {
        condition: clampStat(state.condition - WORK_CONDITION_COST),
      },
      summary: `アルバイトをして3,000円を得た（コンディション-${WORK_CONDITION_COST}）`,
    };
  }

  function applyPracticeAction(state, variant) {
    const bonus = state.practiceBonusWeek === state.currentWeek ? PRACTICE_BONUS : 0;
    const targetStat = variant.groupSynergy !== undefined ? "groupSynergy"
      : variant.vocalSkill !== undefined ? "vocalSkill"
        : variant.danceSkill !== undefined ? "danceSkill" : null;
    const finishGained = targetStat !== null
      && state[targetStat] === 100
      && state.finishStock < MAX_FINISH_STOCK;
    return {
      patch: {
        groupSynergy: variant.groupSynergy === undefined
          ? state.groupSynergy
          : clampStat(state.groupSynergy + variant.groupSynergy + bonus),
        vocalSkill: variant.vocalSkill === undefined
          ? state.vocalSkill
          : clampStat(state.vocalSkill + variant.vocalSkill + bonus),
        danceSkill: variant.danceSkill === undefined
          ? state.danceSkill
          : clampStat(state.danceSkill + variant.danceSkill + bonus),
        condition: clampStat(state.condition + variant.condition),
        finishStock: state.finishStock + (finishGained ? 1 : 0),
        practicedThisWeek: true,
        practiceBonusWeek: bonus ? null : state.practiceBonusWeek,
      },
      summary: `${variant.label}${variant.cost ? `（${variant.cost.toLocaleString("ja-JP")}円）` : ""}を行った${bonus ? `（練習ボーナス+${bonus}）` : ""}${finishGained ? "（仕上げ+1）" : ""}`,
    };
  }

  function applyRestAction(state, variant, variantId) {
    return {
      patch: {
        condition: clampStat(state.condition + variant.condition),
      },
      summary: variantId === "standard"
        ? "休息を取りコンディションが回復した"
        : "体のケアをした（2,000円）",
    };
  }

  function applySpendTimeAction(state, variant, variantId, characterId) {
    let affection = {
      ...state.affection,
      [characterId]: clampStat(state.affection[characterId] + variant.affection),
    };
    let trust = state.trust;
    let pendingPromise = state.pendingPromise;
    let flags = state.flags;

    if (variant.trust) {
      trust = {
        ...trust,
        [characterId]: clampStat(trust[characterId] + variant.trust),
      };
    }

    let summary = variantId === "standard"
      ? `${STORY_EVENT_DATA.characterLabels[characterId]}と過ごし、親密度が上がった`
      : `${STORY_EVENT_DATA.characterLabels[characterId]}：${variant.label}（${variant.cost.toLocaleString("ja-JP")}円）`;

    if (pendingPromise?.status === "pending"
      && pendingPromise.characterId === characterId
      && pendingPromise.dueWeek === state.currentWeek) {
      trust = {
        ...trust,
        [characterId]: clampStat(trust[characterId] + 3),
      };
      pendingPromise = { ...pendingPromise, status: "fulfilled" };
      flags = [...new Set([...flags, `promise_fulfilled_${characterId}`])];
      summary += "（約束を守った：信頼+3）";
    }

    return {
      patch: { affection, trust, pendingPromise, flags },
      summary,
    };
  }

  function applyConsultAction(state) {
    return {
      patch: {},
      summary: `${state.activeConcerns[0]}について相談した`,
    };
  }

  const ACTION_APPLIERS = Object.freeze({
    work: applyWorkAction,
    practice: applyPracticeAction,
    rest: applyRestAction,
    spendTime: applySpendTimeAction,
    consult: applyConsultAction,
  });

  function performAction(state, actionType, options = {}) {
    assertValidGameState(state);
    requireSeasonGoal(state);
    if (state.illnessActive) {
      throw new RangeError("療養中のため、今週は休養以外の行動を選べません。");
    }
    if (state.currentEventId) {
      throw new RangeError("ストーリーイベントを終えてから行動してください。");
    }
    if (!ACTION_TYPES.includes(actionType)) {
      throw new TypeError("行動の種類が正しくありません。");
    }
    if (state.usedActionSlots >= state.weeklyActionSlots) {
      throw new RangeError("今週の行動枠を使い切っています。");
    }
    if (!state.weekdayLiveResolved) {
      throw new RangeError("平日ライブを先に選択してください。");
    }
    if (actionType === "work" && state.jobType !== JOB_TYPES.PART_TIME) {
      throw new RangeError("会社員は仕事行動を選択できません。");
    }
    if (actionType === "consult" && state.activeConcerns.length === 0) {
      throw new RangeError("相談できる悩みはありません。");
    }

    const characterId = options.characterId ?? null;
    if (actionType === "spendTime" && !CHARACTER_IDS.includes(characterId)) {
      throw new TypeError("一緒に過ごすメンバーを選択してください。");
    }

    const variantId = options.variant ?? "standard";
    const variants = ACTION_VARIANTS[actionType];
    if ((variants && !Object.hasOwn(variants, variantId))
      || (!variants && variantId !== "standard")) {
      throw new TypeError("行動の選択肢が正しくありません。");
    }
    const variant = variants ? variants[variantId] : null;
    if (variant && state.funds < variant.cost) {
      throw new RangeError(`所持金が足りません。あと${(variant.cost - state.funds).toLocaleString("ja-JP")}円必要です。`);
    }

    const result = ACTION_APPLIERS[actionType](state, variant, variantId, characterId);
    const action = { type: actionType, characterId, summary: result.summary };
    const funds = state.funds - (variant?.cost ?? 0) + (actionType === "work" ? 3000 : 0);

    return recordSeasonActivity({
      ...state,
      ...result.patch,
      funds,
      usedActionSlots: state.usedActionSlots + 1,
      weekActions: [...state.weekActions, action],
    }, actionType, variantId, characterId);
  }

  function getStoryEvent(eventId) {
    const event = STORY_EVENT_BY_ID.get(eventId);
    if (!event) {
      throw new TypeError("ストーリーイベントが見つかりません。");
    }
    return event;
  }

  function getStoryChoices(state) {
    assertValidGameState(state);
    if (!state.currentEventId) {
      return [];
    }
    return getStoryEvent(state.currentEventId).choices.filter((choice) => {
      if (choice.requiresNoSelectedRoute && state.selectedRoute !== null) return false;
      if (choice.requiresPromiseAvailable
        && (state.pendingPromise !== null || state.currentWeek >= state.campaignWeeks)) return false;
      const requirements = choice.requirements ?? {};
      return (requirements.vocalSkillMin === undefined || state.vocalSkill >= requirements.vocalSkillMin)
        && (requirements.danceSkillMin === undefined || state.danceSkill >= requirements.danceSkillMin);
    });
  }

  function getLiveDetails(week, liveType, campaignWeeks = MAX_WEEKS) {
    if (campaignWeeks !== MAX_WEEKS
      || !Number.isInteger(week) || week < 1 || week > campaignWeeks
      || !["weekday", "weekend", "hosted", "oneMan"].includes(liveType)
      || (liveType === "weekday" && !hasWeekdayLive(week, campaignWeeks))
      || (liveType === "hosted" && getWeekendLiveType(week, campaignWeeks) !== "hosted")
      || (liveType === "oneMan" && week !== campaignWeeks)
      || (liveType === "weekend" && week === campaignWeeks)) {
      throw new TypeError("ライブ情報を取得できません。");
    }
    const details = STORY_EVENT_DATA.liveDetails[week - 1];
    return {
      ...details,
      liveType,
      venue: liveType === "weekday" ? details.weekdayVenue : liveType === "oneMan" ? "恵比寿FLUXROOM" : details.venue,
      dateLabel: liveType === "weekday" ? details.weekdayDateLabel : details.dateLabel,
    };
  }

  function triggerStoryEvent(state, trigger, triggerContext = null, options = {}) {
    assertValidGameState(state);
    if (state.currentEventId || (trigger === "weekStart" && state.eventShownThisWeek)) {
      return state;
    }
    if (!["weekStart", "action", "live"].includes(trigger)) {
      throw new TypeError("イベントの発生条件が正しくありません。");
    }
    if (trigger === "action" && !ACTION_TYPES.includes(triggerContext)) {
      throw new TypeError("イベントを発生させる行動が正しくありません。");
    }
    if (trigger === "live" && !["weekday", "weekend", "hosted", "oneMan"].includes(triggerContext)) {
      throw new TypeError("イベントを発生させるライブが正しくありません。");
    }
    if (options.characterId != null && !CHARACTER_IDS.includes(options.characterId)) {
      throw new TypeError("イベントの対象メンバーが正しくありません。");
    }
    if (trigger === "action" && triggerContext === "spendTime"
      && options.variant === "cafe" && !CHARACTER_IDS.includes(options.characterId)) {
      throw new TypeError("一緒に過ごすメンバーを選択してください。");
    }

    const event = STORY_EVENTS
      .filter((candidate) => candidate.type !== "ending")
      .filter((candidate) => candidate.repeatable || !state.readEventIds.includes(candidate.id))
      .filter((candidate) => candidate.trigger === trigger)
      .filter((candidate) => !candidate.campaignWeeks || candidate.campaignWeeks === state.campaignWeeks)
      .filter((candidate) => trigger !== "action" || candidate.triggerAction === triggerContext)
      .filter((candidate) => trigger !== "action" || triggerContext !== "spendTime"
        || options.characterId == null || !candidate.characterId || candidate.characterId === options.characterId)
      .filter((candidate) => !candidate.triggerVariant || candidate.triggerVariant === options.variant)
      .filter((candidate) => trigger !== "live"
        || candidate.liveType === (triggerContext === "hosted" ? "weekend" : triggerContext))
      .filter((candidate) => !candidate.week || candidate.week === state.currentWeek)
      .filter((candidate) => !candidate.minWeek || state.currentWeek >= candidate.minWeek)
      .filter((candidate) => !candidate.maxWeek || state.currentWeek <= candidate.maxWeek)
      .filter((candidate) => matchesEventConditions(state, candidate))
      .sort((left, right) => (right.priority ?? 0) - (left.priority ?? 0))[0];

    if (trigger === "action" && triggerContext === "spendTime" && options.variant === "cafe"
      && event?.id !== `${options.characterId}_cafe`) {
      const transition = event
        && STORY_EVENT_DATA.resolveStoryBackground(event, event.lines[0]) !== "cafe";
      const preludeId = `${options.characterId}_cafe_prelude${transition ? "_transition" : ""}`;
      getStoryEvent(preludeId);
      return {
        ...state,
        currentEventId: preludeId,
        pendingStoryEventId: event?.id ?? null,
        eventLineIndex: 0,
        eventShownThisWeek: true,
      };
    }

    return event
      ? { ...state, currentEventId: event.id, eventLineIndex: 0, eventShownThisWeek: true }
      : state;
  }

  function matchesEventConditions(state, event) {
    const conditions = event.conditions ?? {};
    const characterId = event.characterId;
    if (conditions.previousSeasonAchieved !== undefined
      && (state.lastSeasonOutcome?.season !== Math.ceil(state.currentWeek / SEASON_WEEKS) - 1
        || state.lastSeasonOutcome.achieved !== conditions.previousSeasonAchieved)) {
      return false;
    }
    if (conditions.previousSeasonLiveCategory !== undefined
      && getPreviousSeasonLiveCategory(state) !== conditions.previousSeasonLiveCategory) {
      return false;
    }
    if (conditions.conditionMax !== undefined && state.condition > conditions.conditionMax) {
      return false;
    }
    if (conditions.affectionMin !== undefined
      && (characterId === undefined || state.affection[characterId] < conditions.affectionMin)) {
      return false;
    }
    if (conditions.trustMin !== undefined
      && (characterId === undefined || state.trust[characterId] < conditions.trustMin)) {
      return false;
    }
    if (conditions.requiredFlags?.some((flag) => !state.flags.includes(flag))) {
      return false;
    }
    if (conditions.excludedFlags?.some((flag) => state.flags.includes(flag))) {
      return false;
    }
    if (conditions.activeConcernId && !state.activeConcerns.includes(conditions.activeConcernId)) {
      return false;
    }
    if (conditions.promiseStatus
      && (state.pendingPromise?.status !== conditions.promiseStatus
        || state.pendingPromise.characterId !== characterId)) {
      return false;
    }
    if (conditions.routeRetryReady
      && (!CHARACTER_IDS.includes(characterId) || state.currentWeek < state.routeRetryWeek[characterId])) {
      return false;
    }
    if (conditions.selectedRoute && state.selectedRoute !== conditions.selectedRoute) {
      return false;
    }
    if (conditions.noSelectedRoute && state.selectedRoute !== null) {
      return false;
    }
    if (event.trigger === "live") {
      const lastLive = state.liveHistory.at(-1);
      const eventLiveType = lastLive?.liveType === "hosted" ? "weekend" : lastLive?.liveType;
      if (!lastLive || lastLive.week !== state.currentWeek || eventLiveType !== event.liveType) {
        return false;
      }
      if (conditions.attended !== undefined && lastLive.attended !== conditions.attended) {
        return false;
      }
      if (conditions.ratingMin !== undefined && lastLive.rating < conditions.ratingMin) {
        return false;
      }
      if (conditions.ratingMax !== undefined && lastLive.rating > conditions.ratingMax) {
        return false;
      }
    }
    return true;
  }

  function getPreviousSeasonLiveCategory(state) {
    const previousSeason = Math.ceil(state.currentWeek / SEASON_WEEKS) - 1;
    if (previousSeason < 1) return null;

    const milestoneWeek = previousSeason * SEASON_WEEKS;
    const record = state.liveHistory.findLast((item) => item.week === milestoneWeek && item.liveType === "hosted");
    if (!record) return null;
    if (record.rating < 70) return "needs_improvement";
    return record.attended ? "attended_success" : "group_success";
  }

  function advanceStoryLine(state) {
    assertValidGameState(state);
    if (!state.currentEventId) {
      throw new RangeError("進行中のストーリーイベントがありません。");
    }
    const event = getStoryEvent(state.currentEventId);
    if (state.eventLineIndex >= event.lines.length - 1) {
      throw new RangeError("ストーリー本文は最後まで表示されています。");
    }
    return { ...state, eventLineIndex: state.eventLineIndex + 1 };
  }

  function chooseStoryOption(state, choiceId) {
    assertValidGameState(state);
    if (!state.currentEventId) {
      throw new RangeError("選択できるストーリーイベントがありません。");
    }
    const event = getStoryEvent(state.currentEventId);
    if (state.eventLineIndex !== event.lines.length - 1) {
      throw new RangeError("ストーリー本文を最後まで読んでから選択してください。");
    }
    const choice = getStoryChoices(state).find((candidate) => candidate.id === choiceId);
    if (!choice) {
      throw new TypeError("ストーリーの選択肢が正しくありません。");
    }
    const effects = choice.effects ?? {};
    const characterId = event.characterId ?? null;
    if (effects.setSelectedRoute && (!characterId || state.selectedRoute !== null)) {
      throw new RangeError("恋愛ルートを確定できません。");
    }

    const romanceAccepted = choice.routeResponse === "romance"
      && state.affection[characterId] >= ROMANCE_AFFECTION_MIN
      && state.trust[characterId] >= ROMANCE_TRUST_MIN;
    let nextState = choice.routeResponse === "romance" && !romanceAccepted
      ? state
      : applyStoryEffects(state, effects, characterId);
    nextState = addEventToBacklog(nextState, event, choice.text);
    let responseEventId = choice.responseEventId ?? null;
    if (responseEventId !== null) getStoryEvent(responseEventId);
    if (choice.routeResponse) {
      if (!CHARACTER_IDS.includes(characterId)
        || !["romance", "friendship", "later"].includes(choice.routeResponse)) {
        throw new TypeError("関係の返事を表示できません。");
      }
      if (choice.routeResponse === "romance") {
        const memory = ["fulfilled", "missed", "notified"]
          .find((status) => state.flags.includes(`promise_${status}_${characterId}`))
          ?? (state.flags.includes(`consulted:${characterId}_concern`) ? "consulted" : "none");
        responseEventId = `${characterId}_route_${romanceAccepted ? "yes" : "not_yet"}_${memory}`;
      } else {
        responseEventId = `${characterId}_route_${choice.routeResponse}_response`;
      }
      getStoryEvent(responseEventId);
      if (choice.routeResponse === "later" || (choice.routeResponse === "romance" && !romanceAccepted)) {
        nextState.routeRetryWeek = { ...state.routeRetryWeek, [characterId]: state.currentWeek + 1 };
      }
    }
    return {
      ...nextState,
      readEventIds: state.readEventIds.includes(event.id)
        ? state.readEventIds
        : [...state.readEventIds, event.id],
      currentEventId: responseEventId,
      eventLineIndex: 0,
    };
  }

  function applyStoryEffects(state, effects, characterId) {
    const nextState = { ...state };
    if (effects.nextWeekPracticeBonus !== undefined) {
      if (effects.nextWeekPracticeBonus !== true
        || state.currentWeek >= state.campaignWeeks
        || state.practiceBonusWeek !== null) {
        throw new TypeError("翌週の練習ボーナスを予約できません。");
      }
      nextState.practiceBonusWeek = state.currentWeek + 1;
    }
    for (const statName of ["affection", "trust"]) {
      if (effects[statName] !== undefined) {
        if (!characterId || typeof effects[statName] !== "number") {
          throw new TypeError("イベントの状態変化データが正しくありません。");
        }
        nextState[statName] = {
          ...nextState[statName],
          [characterId]: clampStat(nextState[statName][characterId] + effects[statName]),
        };
      }
    }
    for (const statName of ["condition", "groupSynergy", "vocalSkill", "danceSkill"]) {
      if (effects[statName] !== undefined) {
        if (typeof effects[statName] !== "number") {
          throw new TypeError("イベントの状態変化データが正しくありません。");
        }
        nextState[statName] = clampStat(nextState[statName] + effects[statName]);
      }
    }
    if (effects.trustAll !== undefined) {
      if (typeof effects.trustAll !== "number") {
        throw new TypeError("イベントの状態変化データが正しくありません。");
      }
      nextState.trust = Object.fromEntries(CHARACTER_IDS.map((id) => [
        id,
        clampStat(nextState.trust[id] + effects.trustAll),
      ]));
    }
    if (effects.setSelectedRoute) {
      nextState.selectedRoute = characterId;
    }
    if (effects.createPromise) {
      if (effects.createPromise !== true || !CHARACTER_IDS.includes(characterId)
        || state.pendingPromise !== null || state.currentWeek >= state.campaignWeeks) {
        throw new TypeError("約束を登録できません。");
      }
      nextState.pendingPromise = { characterId, dueWeek: state.currentWeek + 1, status: "pending" };
    }
    if (effects.addConcernId) {
      nextState.activeConcerns = [...new Set([...nextState.activeConcerns, effects.addConcernId])];
    }
    if (effects.resolveConcernId) {
      nextState.activeConcerns = nextState.activeConcerns.filter((id) => id !== effects.resolveConcernId);
      nextState.flags = [...new Set([...nextState.flags, `consulted:${effects.resolveConcernId}`])];
    }
    if (effects.addFlags) {
      nextState.flags = [...new Set([...nextState.flags, ...effects.addFlags])];
    }
    return nextState;
  }

  function addEventToBacklog(state, event, choiceText = null) {
    return {
      ...state,
      backlog: [...state.backlog, {
        eventId: event.id,
        week: state.currentWeek,
        title: event.title,
        lines: event.lines.map((line) => ({ ...line })),
        choiceText,
      }],
    };
  }

  function completeStoryEvent(state) {
    assertValidGameState(state);
    if (!state.currentEventId) {
      throw new RangeError("完了するストーリーイベントがありません。");
    }
    const event = getStoryEvent(state.currentEventId);
    if (state.eventLineIndex !== event.lines.length - 1) {
      throw new RangeError("ストーリー本文を最後まで読んでから完了してください。");
    }
    if (getStoryChoices(state).length > 0) {
      throw new RangeError("選択肢を選んでからイベントを完了してください。");
    }
    if (event.cafePrelude) {
      return {
        ...state,
        currentEventId: state.pendingStoryEventId,
        pendingStoryEventId: null,
        eventLineIndex: 0,
      };
    }
    const nextState = addEventToBacklog(state, event);
    const isEnding = event.type === "ending";
    return {
      ...nextState,
      pendingPromise: event.completesPromise ? null : nextState.pendingPromise,
      readEventIds: state.readEventIds.includes(event.id)
        ? state.readEventIds
        : [...state.readEventIds, event.id],
      currentEventId: null,
      eventLineIndex: 0,
      campaignFinished: isEnding || state.campaignFinished,
    };
  }

  function getCampaignSummary(state) {
    assertValidGameState(state);
    const weeks = [...HOSTED_LIVE_WEEKS, MAX_WEEKS];
    const milestones = weeks.map((week, index) => ({
      week,
      record: state.liveHistory.findLast((record) => record.week === week && record.liveType !== "weekday") ?? null,
      outcome: state.seasonOutcomes[index],
    }));
    const recorded = milestones.filter((item) => item.record !== null).length;
    const successes = milestones.filter((item) => item.record && item.record.rating >= 70).length;
    const assessment = recorded < milestones.length ? "unknown"
      : successes >= 3 ? "strong" : successes >= 1 ? "mixed" : "difficult";
    const finalRecord = milestones.at(-1)?.record;
    const finalChallenge = finalRecord?.liveType === "oneMan" ? getChallengeOutcome(finalRecord) : null;
    const bestMemberId = CHARACTER_IDS.reduce((best, id) => state.trust[id] > state.trust[best] ? id : best);
    const memories = CHARACTER_IDS.map((memberId) => {
      const entries = state.backlog.filter((item) => {
        const event = STORY_EVENT_BY_ID.get(item.eventId);
        return event?.characterId === memberId && event.trigger === "action"
          && ["individual", "route", "concern"].includes(event.type);
      });
      const entry = entries.findLast((item) => /_(romance_growth(?:_(?:midyear|future))?|friendship_growth|route_choice|concern_consult)$/.test(item.eventId))
        ?? entries.at(-1);
      return entry ? { memberId, week: entry.week, title: entry.title, choiceText: entry.choiceText } : null;
    }).filter(Boolean);
    return {
      milestones,
      recorded,
      successes,
      assessment,
      finalChallenge,
      bestMemberId,
      selectedRoute: state.selectedRoute,
      memories,
      skills: {
        initial: INITIAL_PERSONAL_SKILL,
        vocal: state.vocalSkill,
        dance: state.danceSkill,
      },
    };
  }

  function beginEnding(state) {
    finishCampaign(state);
    if (state.endingId) {
      return state;
    }
    const finalRecord = state.liveHistory.at(-1);
    const finalRating = finalRecord?.week === state.campaignWeeks && finalRecord.liveType === "oneMan"
      ? finalRecord.rating : 0;
    const summary = getCampaignSummary(state);
    let endingId = "ending_normal";
    if (state.condition <= 20 || state.flags.includes("rebuild_ending")) {
      endingId = "ending_rebuild";
    } else if (state.selectedRoute
      && state.affection[state.selectedRoute] >= 60
      && state.trust[state.selectedRoute] >= 50) {
      endingId = finalRating < 40 ? "ending_romance_low_live" : "ending_romance";
    } else if (!state.selectedRoute
      && CHARACTER_IDS.some((id) => state.flags.includes(`friendship_path_${id}`) && state.trust[id] >= 60)
      && finalRating >= 40) {
      endingId = "ending_friend";
    } else if (finalRating >= 70) {
      endingId = finalRecord.attended ? "ending_group" : "ending_group_absent";
    } else if (state.campaignWeeks === MAX_WEEKS && summary.assessment === "strong") {
      endingId = "ending_group_journey";
    }
    getStoryEvent(endingId);
    return {
      ...state,
      endingId,
      currentEventId: endingId,
      eventLineIndex: 0,
      eventShownThisWeek: true,
    };
  }

  function getLivePerformanceFocusBonus(state, focus) {
    if (focus === undefined || focus === "balanced") return 0;
    if (!LIVE_PERFORMANCE_FOCI.includes(focus)) {
      throw new TypeError("ライブの演出の軸が正しくありません。");
    }

    const stats = {
      vocal: state.vocalSkill,
      dance: state.danceSkill,
      unity: state.groupSynergy,
    };
    const otherStats = Object.entries(stats)
      .filter(([key]) => key !== focus)
      .map(([, value]) => value);
    return Math.round((stats[focus] - (otherStats[0] + otherStats[1]) / 2) * 0.1);
  }

  function calculateLiveResult(state, attended, performanceFocus) {
    const averagePersonalSkill = (state.vocalSkill + state.danceSkill) / 2;
    const bestMember = CHARACTER_IDS.reduce((best, id) => state.trust[id] > state.trust[best] ? id : best);
    const bestTrust = state.trust[bestMember];
    const bondBonus = attended ? (bestTrust >= 60 ? 4 : bestTrust >= 40 ? 2 : 0) : 0;
    const bond = bondBonus > 0 ? { memberId: bestMember, bonus: bondBonus } : null;
    const baseRating = Math.min(100, Math.max(0, Math.round(
      state.groupSynergy * 0.4
      + averagePersonalSkill * 0.2
      + state.condition * 0.2
      + (state.practicedThisWeek ? 100 : 0) * 0.1
      + (attended ? 100 : 40) * 0.1,
    ) + bondBonus));
    const requestedFocusBonus = getLivePerformanceFocusBonus(state, performanceFocus);
    const rating = Math.min(100, Math.max(0, baseRating + requestedFocusBonus));
    const performanceFocusBonus = rating - baseRating;

    return {
      rating,
      rank: getLiveRank(rating),
      bond,
      ...(performanceFocus === undefined ? {} : { performanceFocus, performanceFocusBonus }),
    };
  }

  function getLiveRank(rating) {
    if (rating >= 90) return "大成功";
    if (rating >= 70) return "好評";
    if (rating >= 40) return "成功";
    return "要改善";
  }

  function getLiveIncome(liveType, attended, rating) {
    if (!attended) return 0;
    if (liveType === "oneMan" || rating >= 90) return 2000;
    if (rating >= 70) return 1500;
    if (rating >= 40) return 1000;
    return 500;
  }

  function getChallengeTarget(week) {
    return Object.hasOwn(MILESTONE_CHALLENGE_TARGETS, week)
      ? MILESTONE_CHALLENGE_TARGETS[week]
      : CHALLENGE_TARGET;
  }

  function getChallengeOutcome(record) {
    if (record?.strategy !== "challenge") return null;
    const target = record.challengeTarget ?? CHALLENGE_TARGET;
    return {
      target,
      succeeded: record.rating >= target,
    };
  }

  function getLiveRecognitionGain(record) {
    const baseGain = record.liveType === "oneMan" ? 0
      : record.rating >= 90 ? 6
        : record.rating >= 70 ? 4
          : record.rating >= 40 ? 2 : 1;
    if (record.strategy !== "challenge") return baseGain;
    return Math.max(0, baseGain + (getChallengeOutcome(record).succeeded ? 4 : -1));
  }

  function getRecognition(liveHistory) {
    return liveHistory.reduce((total, record) => total + getLiveRecognitionGain(record), 0);
  }

  function getOneManAudience(liveHistory) {
    const recognition = getRecognition(liveHistory.filter((record) => record.liveType !== "oneMan"));
    return {
      count: 50 + recognition * 3,
      atmosphere: recognition >= 200
        ? "大勢の観客の期待と歓声が会場を包んでいる。"
        : recognition >= 160
          ? "これまでのライブで出会った観客が集まり、会場がにぎわっている。"
          : "集まった観客が温かくステージを見守っている。",
    };
  }

  function applyLiveChoice(state, liveType, choice, strategy, requestedFinishUse = 0, performanceFocus) {
    if (!LIVE_CHOICES.includes(choice)) {
      throw new TypeError("ライブへの参加方法を選択してください。");
    }
    if (state.illnessActive && choice !== "rest") {
      throw new RangeError("療養中はライブを休んでください。");
    }

    const attended = choice === "attend";
    const condition = choice === "rest"
      ? clampStat(state.condition + 15)
      : choice === "attend"
        ? clampStat(state.condition - 10)
        : choice === "work" && state.jobType === JOB_TYPES.PART_TIME
          ? clampStat(state.condition - WORK_CONDITION_COST)
          : state.condition;
    const funds = choice === "work" && state.jobType === JOB_TYPES.PART_TIME
      ? state.funds + 3000
      : state.funds;
    const baseResult = calculateLiveResult({ ...state, condition, funds }, attended, performanceFocus);
    const milestone = liveType === "hosted" || liveType === "oneMan";
    const seasonBonus = milestone && getSeasonStatus(state)?.complete ? SEASON_BONUS : 0;
    if (!Number.isSafeInteger(requestedFinishUse)
      || requestedFinishUse < 0
      || requestedFinishUse > state.finishStock
      || (!milestone && requestedFinishUse !== 0)) {
      throw new RangeError("使用する仕上げの数が正しくありません。");
    }
    const finishUsed = milestone
      ? Math.min(requestedFinishUse, Math.max(0, 100 - baseResult.rating - seasonBonus))
      : 0;
    const rating = Math.min(100, baseResult.rating + seasonBonus + finishUsed);
    const result = { ...baseResult, rating, rank: getLiveRank(rating) };
    const liveIncome = getLiveIncome(liveType, attended, result.rating);
    const challengeTarget = getChallengeTarget(state.currentWeek);
    const groupSynergy = strategy === "challenge" && result.rating < challengeTarget
      ? clampStat(state.groupSynergy - 3)
      : state.groupSynergy;
    const finishExpired = liveType === "oneMan" ? state.finishStock - finishUsed : 0;
    const evaluatedState = {
      ...state,
      condition,
      groupSynergy,
      funds: funds + liveIncome,
      finishStock: state.finishStock - finishUsed - finishExpired,
    };
    const lineup = getLiveLineup(state.currentWeek, liveType, state.campaignWeeks);
    const record = {
      week: state.currentWeek,
      liveType,
      attendanceChoice: choice,
      attended,
      rating: result.rating,
      rank: result.rank,
      liveIncome,
      lineup: [...lineup],
      ...(result.bond ? { bond: result.bond } : {}),
      ...(result.performanceFocus === undefined
        ? {}
        : { performanceFocus: result.performanceFocus, performanceFocusBonus: result.performanceFocusBonus }),
      ...(seasonBonus ? { seasonBonus } : {}),
      ...(finishUsed ? { finishUsed } : {}),
      ...(finishExpired ? { finishExpired } : {}),
      ...(strategy === undefined ? {} : { strategy }),
      ...(strategy === "challenge" ? { challengeTarget } : {}),
    };

    return { evaluatedState, record };
  }

  function resolveWeekdayLive(state, choice) {
    assertValidGameState(state);
    requireSeasonGoal(state);
    if (state.currentEventId) {
      throw new RangeError("ストーリーイベントを終えてからライブを選択してください。");
    }
    if (!hasWeekdayLive(state.currentWeek, state.campaignWeeks) || state.weekdayLiveResolved) {
      throw new RangeError("今週、参加を選べる平日ライブはありません。");
    }
    if (state.usedActionSlots >= state.weeklyActionSlots) {
      throw new RangeError("平日ライブに使える行動枠がありません。");
    }

    const { evaluatedState, record } = applyLiveChoice(state, "weekday", choice);
    const summary = `平日ライブ：${record.attended ? "参加" : choice === "work" ? "仕事" : "休息"}／${record.rank}（${record.rating}点）`;
    const action = { type: "weekdayLive", characterId: null, summary };
    const nextState = {
      ...evaluatedState,
      weekdayLiveResolved: true,
      usedActionSlots: state.usedActionSlots + 1,
      weekActions: [...state.weekActions, action],
      liveHistory: [...state.liveHistory, record],
    };
    return record.attended ? recordSeasonActivity(nextState, "attend") : nextState;
  }

  function resolveWeekendLive(state, choice, strategy, finishUse = 0, performanceFocus) {
    assertValidGameState(state);
    requireSeasonGoal(state);
    if (state.currentEventId) {
      throw new RangeError("ストーリーイベントを終えてからライブを選択してください。");
    }
    if (state.usedActionSlots !== state.weeklyActionSlots) {
      throw new RangeError("平日の行動を終えてから週末ライブへ進んでください。");
    }
    if (!state.weekdayLiveResolved) {
      throw new RangeError("平日ライブを先に選択してください。");
    }
    if (state.weekendLiveResolved) {
      throw new RangeError("今週のライブはすでに終了しています。");
    }

    const liveType = getWeekendLiveType(state.currentWeek, state.campaignWeeks);
    if (liveType === "weekend" && strategy !== undefined) {
      throw new TypeError("通常ライブでは方針を選択できません。");
    }
    if (liveType === "weekend" && performanceFocus !== undefined) {
      throw new TypeError("通常ライブでは演出の軸を選択できません。");
    }
    const selectedStrategy = liveType === "weekend" ? undefined : (strategy ?? "steady");
    if (selectedStrategy !== undefined && !LIVE_STRATEGIES.includes(selectedStrategy)) {
      throw new TypeError("ライブの方針が正しくありません。");
    }
    if (performanceFocus !== undefined && !LIVE_PERFORMANCE_FOCI.includes(performanceFocus)) {
      throw new TypeError("ライブの演出の軸が正しくありません。");
    }
    const { evaluatedState, record } = applyLiveChoice(
      state, liveType, choice, selectedStrategy, finishUse, performanceFocus,
    );
    const milestone = liveType === "hosted" || liveType === "oneMan";
    const seasonStatus = milestone ? getSeasonStatus(state) : null;
    const seasonOutcome = seasonStatus ? {
      season: seasonStatus.season,
      goalId: seasonStatus.goal.id,
      achieved: seasonStatus.complete,
    } : null;
    const seasonOutcomes = [...state.seasonOutcomes];
    if (seasonOutcome) seasonOutcomes[seasonOutcome.season - 1] = seasonOutcome;
    let pendingPromise = state.pendingPromise;
    let trust = evaluatedState.trust;
    let flags = evaluatedState.flags;
    if (pendingPromise?.status === "pending" && pendingPromise.dueWeek === state.currentWeek) {
      const characterId = pendingPromise.characterId;
      pendingPromise = { ...pendingPromise, status: "missed" };
      trust = { ...trust, [characterId]: clampStat(trust[characterId] - 2) };
      flags = [...new Set([...flags, `promise_missed_${characterId}`])];
    }
    let nextState = {
      ...evaluatedState,
      pendingPromise,
      trust,
      flags,
      practiceBonusWeek: state.practiceBonusWeek === state.currentWeek ? null : state.practiceBonusWeek,
      weekendLiveResolved: true,
      liveHistory: [...state.liveHistory, record],
      lastSeasonOutcome: seasonOutcome ?? state.lastSeasonOutcome,
      seasonOutcomes,
    };
    if (nextState.seasonChallenge?.season === 3 && nextState.seasonChallenge.rulesVersion === 2) {
      const progress = nextState.seasonChallenge.progress;
      const week = getBalanceWeek(nextState);
      nextState = {
        ...nextState,
        seasonChallenge: {
          ...nextState.seasonChallenge,
          progress: {
            ...progress,
            restOnlyWeeks: progress.restOnlyWeeks + week.restOnlyWeeks,
            attendOnlyWeeks: progress.attendOnlyWeeks + week.attendOnlyWeeks,
          },
        },
      };
    }
    return !milestone && record.attended ? recordSeasonActivity(nextState, "attend") : nextState;
  }

  function notifyPromise(state) {
    assertValidGameState(state);
    if (state.currentEventId || state.campaignFinished || state.weekendLiveResolved
      || state.pendingPromise?.status !== "pending"
      || state.currentWeek > state.pendingPromise.dueWeek) {
      throw new RangeError("連絡できる約束はありません。");
    }
    const characterId = state.pendingPromise.characterId;
    return {
      ...state,
      pendingPromise: { ...state.pendingPromise, status: "notified" },
      flags: [...new Set([...state.flags, `promise_notified_${characterId}`])],
    };
  }

  function advanceWeek(state) {
    assertValidGameState(state);
    if (state.currentEventId) {
      throw new RangeError("ストーリーイベントを終えてから次週へ進んでください。");
    }
    if (state.usedActionSlots !== state.weeklyActionSlots) {
      throw new RangeError("今週の行動枠を使い切ってから次週へ進んでください。");
    }
    if (!state.weekdayLiveResolved || !state.weekendLiveResolved) {
      throw new RangeError("今週のライブをすべて終えてから次週へ進んでください。");
    }
    if (state.currentWeek >= state.campaignWeeks) {
      throw new RangeError(`${state.campaignWeeks}週目が最終週です。`);
    }

    const nextWeekNumber = state.currentWeek + 1;
    const weeklyActionSlots = state.jobType === JOB_TYPES.OFFICE ? 1 : ACTION_SLOTS_PER_WEEK;
    const illnessActive = state.condition <= ILLNESS_TRIGGER_THRESHOLD
      && nextWeekNumber < state.campaignWeeks;
    const forcedRestSlots = illnessActive
      ? weeklyActionSlots - (hasWeekdayLive(nextWeekNumber, state.campaignWeeks) ? 1 : 0)
      : 0;
    const beginsSeason = (nextWeekNumber - 1) % SEASON_WEEKS === 0;
    let nextWeek = {
      ...state,
      currentWeek: nextWeekNumber,
      weeklyActionSlots,
      paidLeaveUsedThisWeek: false,
      seasonChallenge: beginsSeason ? createSeasonChallenge(Math.ceil(nextWeekNumber / SEASON_WEEKS)) : state.seasonChallenge,
      usedActionSlots: forcedRestSlots,
      weekActions: Array.from({ length: forcedRestSlots }, () => ({
        type: "rest",
        characterId: null,
        summary: "体調不良のため休養した",
      })),
      condition: clampStat(state.condition + forcedRestSlots * 15),
      practicedThisWeek: false,
      practiceBonusWeek: state.practiceBonusWeek === nextWeekNumber ? nextWeekNumber : null,
      pendingPromise: illnessActive && state.pendingPromise?.status === "pending"
        && state.pendingPromise.dueWeek === nextWeekNumber
        ? { ...state.pendingPromise, dueWeek: nextWeekNumber + 1 }
        : state.pendingPromise,
      illnessActive,
      eventShownThisWeek: false,
      weekdayLiveResolved: !hasWeekdayLive(nextWeekNumber, state.campaignWeeks),
      weekendLiveResolved: false,
    };
    if (forcedRestSlots) nextWeek = recordSeasonActivity(nextWeek, "rest", null, null, forcedRestSlots);
    return startCurrentWeek(nextWeek);
  }

  function finishCampaign(state) {
    assertValidGameState(state);
    if (state.currentEventId) {
      throw new RangeError("ストーリーイベントを終えてからキャンペーンを完了してください。");
    }
    if (state.currentWeek !== state.campaignWeeks
      || state.usedActionSlots !== state.weeklyActionSlots
      || !state.weekdayLiveResolved
      || !state.weekendLiveResolved) {
      throw new RangeError(`${state.campaignWeeks}週目の行動とワンマンライブを終えてください。`);
    }
    return state;
  }

  function migrateGameState(state) {
    if (!state || typeof state !== "object" || Array.isArray(state)) {
      throw new TypeError("ゲームデータの形式が正しくありません。");
    }
    if ([2, 3, 4, 5, 6, 7, 8].includes(state.schemaVersion) || state.campaignWeeks === LEGACY_WEEKS) {
      throw new TypeError("旧12週版のセーブデータには対応していません。");
    }

    if (state.campaignWeeks === 24 || [9, 10, 11, 12, 13].includes(state.schemaVersion)) {
      throw new TypeError("旧24週版のセーブデータには対応していません。");
    }
    if ([14, 15].includes(state.schemaVersion) && state.campaignWeeks === MAX_WEEKS) {
      const migrated = state.schemaVersion === 14 ? {
        ...state,
        weeklyActionSlots: ACTION_SLOTS_PER_WEEK,
        paidLeaveRemaining: state.jobType === JOB_TYPES.OFFICE ? OFFICE_PAID_LEAVE_DAYS : 0,
        paidLeaveUsedThisWeek: false,
      } : state;
      return {
        ...migrated,
        schemaVersion: GAME_SCHEMA_VERSION,
        finishStock: 0,
        pendingStoryEventId: null,
        seasonChallenge: migrated.seasonChallenge === null ? null : {
          ...migrated.seasonChallenge,
          rulesVersion: 1,
          progress: { ...migrated.seasonChallenge?.progress, restOnlyWeeks: 0, attendOnlyWeeks: 0 },
        },
      };
    }
    if ([16, 17].includes(state.schemaVersion) && state.campaignWeeks === MAX_WEEKS) {
      return { ...state, schemaVersion: GAME_SCHEMA_VERSION, finishStock: 0, pendingStoryEventId: null };
    }
    return state;
  }

  function assertValidGameState(state) {
    if (!state || typeof state !== "object" || Array.isArray(state)) {
      throw new TypeError("ゲームデータの形式が正しくありません。");
    }
    if (state.schemaVersion !== GAME_SCHEMA_VERSION) {
      throw new TypeError("このゲームデータのバージョンには対応していません。");
    }
    if (state.campaignWeeks === LEGACY_WEEKS) {
      throw new TypeError("旧12週版のゲームデータには対応していません。");
    }
    if (state.campaignWeeks !== MAX_WEEKS) {
      throw new TypeError("キャンペーンの期間が正しくありません。");
    }
    if (!Number.isInteger(state.currentWeek) || state.currentWeek < 1 || state.currentWeek > state.campaignWeeks) {
      throw new TypeError("現在週のデータが正しくありません。");
    }
    const challenge = state.seasonChallenge;
    if (challenge !== null) {
      const progress = challenge?.progress;
      const definition = SEASON_CHALLENGES[challenge?.season - 1];
      if (state.campaignWeeks !== MAX_WEEKS || !definition
        || challenge.season !== Math.ceil(state.currentWeek / SEASON_WEEKS)
        || ![1, 2].includes(challenge.rulesVersion)
        || (challenge.goalId !== null && !definition.goals.some((goal) => goal.id === challenge.goalId))
        || !progress || !["practice", "vocal", "dance", "individual", "rest", "attend", "restOnlyWeeks", "attendOnlyWeeks"]
          .every((key) => Number.isSafeInteger(progress[key]) && progress[key] >= 0)
        || progress.restOnlyWeeks + progress.attendOnlyWeeks > SEASON_WEEKS
        || progress.individual !== progress.vocal + progress.dance
        || progress.individual > progress.practice
        || !Array.isArray(progress.members)
        || !progress.members.every((id) => CHARACTER_IDS.includes(id))
        || new Set(progress.members).size !== progress.members.length) {
        throw new TypeError("シーズン課題のデータが正しくありません。");
      }
    }
    const outcome = state.lastSeasonOutcome;
    if (outcome !== null && (!outcome || !Number.isInteger(outcome.season)
      || !SEASON_CHALLENGES[outcome.season - 1]?.goals.some((goal) => goal.id === outcome.goalId)
      || typeof outcome.achieved !== "boolean")) {
      throw new TypeError("シーズン課題の結果が正しくありません。");
    }
    if (!Array.isArray(state.seasonOutcomes) || state.seasonOutcomes.length !== 4
      || ![0, 1, 2, 3].every((index) => Object.hasOwn(state.seasonOutcomes, index))
      || !state.seasonOutcomes.every((item, index) => item === null || (item
        && item.season === index + 1
        && typeof item.achieved === "boolean"
        && (item.goalId === null
          ? item.achieved
          : SEASON_CHALLENGES[index].goals.some((goal) => goal.id === item.goalId))))) {
      throw new TypeError("シーズン課題履歴が正しくありません。");
    }
    if (state.practiceBonusWeek !== null
      && (!Number.isInteger(state.practiceBonusWeek)
        || state.practiceBonusWeek < 2
        || state.practiceBonusWeek > state.campaignWeeks
        || (state.practiceBonusWeek !== state.currentWeek && state.practiceBonusWeek !== state.currentWeek + 1))) {
      throw new TypeError("練習ボーナスのデータが正しくありません。");
    }
    if (!Number.isSafeInteger(state.finishStock) || state.finishStock < 0 || state.finishStock > MAX_FINISH_STOCK) {
      throw new TypeError("仕上げの所持数が正しくありません。");
    }
    if (!Object.values(JOB_TYPES).includes(state.jobType)) {
      throw new TypeError("仕事の種類のデータが正しくありません。");
    }
    if (!Number.isInteger(state.weeklyActionSlots)
      || state.weeklyActionSlots < 1 || state.weeklyActionSlots > ACTION_SLOTS_PER_WEEK
      || !Number.isInteger(state.paidLeaveRemaining)
      || state.paidLeaveRemaining < 0 || state.paidLeaveRemaining > OFFICE_PAID_LEAVE_DAYS
      || typeof state.paidLeaveUsedThisWeek !== "boolean"
      || (state.jobType === JOB_TYPES.PART_TIME
        && (state.weeklyActionSlots !== ACTION_SLOTS_PER_WEEK
          || state.paidLeaveRemaining !== 0 || state.paidLeaveUsedThisWeek))
      || (state.paidLeaveUsedThisWeek
        && (state.weeklyActionSlots !== ACTION_SLOTS_PER_WEEK
          || state.paidLeaveRemaining >= OFFICE_PAID_LEAVE_DAYS || state.illnessActive))) {
      throw new TypeError("有給と行動枠のデータが正しくありません。");
    }
    if (!Number.isInteger(state.usedActionSlots)
      || state.usedActionSlots < 0
      || state.usedActionSlots > state.weeklyActionSlots) {
      throw new TypeError("行動枠のデータが正しくありません。");
    }
    if (!Number.isInteger(state.weekStartProcessedFor)
      || state.weekStartProcessedFor < 0
      || state.weekStartProcessedFor > state.currentWeek) {
      throw new TypeError("週開始処理のデータが正しくありません。");
    }
    if (!Array.isArray(state.weekActions)
      || state.weekActions.length !== state.usedActionSlots
      || !state.weekActions.every((action) => action
        && typeof action.type === "string"
        && (action.characterId === null || typeof action.characterId === "string")
        && typeof action.summary === "string")
      || typeof state.practicedThisWeek !== "boolean"
      || typeof state.illnessActive !== "boolean"
      || typeof state.weekdayLiveResolved !== "boolean"
      || typeof state.weekendLiveResolved !== "boolean") {
      throw new TypeError("今週の行動データが正しくありません。");
    }
    if ((!hasWeekdayLive(state.currentWeek, state.campaignWeeks) && !state.weekdayLiveResolved)
      || (state.weekendLiveResolved
        && (state.usedActionSlots !== state.weeklyActionSlots || !state.weekdayLiveResolved))) {
      throw new TypeError("今週のライブ進行データが正しくありません。");
    }
    if (state.illnessActive
      && (state.currentWeek === state.campaignWeeks
        || state.practicedThisWeek
        || state.usedActionSlots !== state.weeklyActionSlots - (hasWeekdayLive(state.currentWeek, state.campaignWeeks) && !state.weekdayLiveResolved ? 1 : 0)
        || !state.weekActions.every((action) => ["rest", "weekdayLive"].includes(action.type)))) {
      throw new TypeError("療養中の進行データが正しくありません。");
    }
    if (!state.affection || !state.trust
      || !CHARACTER_IDS.every((id) => isValidStat(state.affection[id]) && isValidStat(state.trust[id]))) {
      throw new TypeError("メンバーとの関係データが正しくありません。");
    }
    if (state.selectedRoute !== null && !CHARACTER_IDS.includes(state.selectedRoute)) {
      throw new TypeError("選択中のルートデータが正しくありません。");
    }
    if (!state.routeRetryWeek || typeof state.routeRetryWeek !== "object"
      || Array.isArray(state.routeRetryWeek)
      || !CHARACTER_IDS.every((id) => Number.isInteger(state.routeRetryWeek[id])
        && state.routeRetryWeek[id] >= 0 && state.routeRetryWeek[id] <= state.campaignWeeks + 1)) {
      throw new TypeError("関係の再確認週データが正しくありません。");
    }
    if (![state.groupSynergy, state.condition, state.vocalSkill, state.danceSkill].every(isValidStat)) {
      throw new TypeError("状態値のデータが正しくありません。");
    }
    if (!Number.isSafeInteger(state.funds) || state.funds < 0) {
      throw new TypeError("所持金のデータが正しくありません。");
    }
    const promise = state.pendingPromise;
    if (promise !== null && (!promise || typeof promise !== "object" || Array.isArray(promise)
      || !CHARACTER_IDS.includes(promise.characterId)
      || !Number.isInteger(promise.dueWeek) || promise.dueWeek < 2 || promise.dueWeek > state.campaignWeeks
      || !["pending", "fulfilled", "notified", "missed"].includes(promise.status)
      || (promise.status === "pending"
        && (promise.dueWeek < state.currentWeek || promise.dueWeek > state.currentWeek + 1))
      || (promise.status === "fulfilled" && promise.dueWeek > state.currentWeek)
      || (promise.status === "missed" && promise.dueWeek > state.currentWeek))) {
      throw new TypeError("約束のデータが正しくありません。");
    }
    if (!Array.isArray(state.activeConcerns)
      || !state.activeConcerns.every((id) => typeof id === "string")
      || !Array.isArray(state.flags)
      || !state.flags.every((flag) => typeof flag === "string")
      || !Array.isArray(state.readEventIds)
      || !state.readEventIds.every((id) => STORY_EVENT_BY_ID.has(id))
      || (state.currentEventId !== null && !STORY_EVENT_BY_ID.has(state.currentEventId))
      || (state.pendingStoryEventId !== null && !STORY_EVENT_BY_ID.has(state.pendingStoryEventId))
      || !Number.isInteger(state.eventLineIndex)
      || state.eventLineIndex < 0
      || typeof state.eventShownThisWeek !== "boolean"
      || !Array.isArray(state.backlog)
      || !state.backlog.every((entry) => entry
        && typeof entry.eventId === "string"
        && STORY_EVENT_BY_ID.has(entry.eventId)
        && Number.isInteger(entry.week)
        && entry.week >= 1
        && entry.week <= state.campaignWeeks
        && typeof entry.title === "string"
        && Array.isArray(entry.lines)
        && entry.lines.every((line) => line
          && typeof line.speaker === "string"
          && typeof line.text === "string")
        && (entry.choiceText === null || typeof entry.choiceText === "string"))
      || (state.endingId !== null
        && (!STORY_EVENT_BY_ID.has(state.endingId)
          || getStoryEvent(state.endingId).type !== "ending"))
      || typeof state.campaignFinished !== "boolean"
      || !Array.isArray(state.liveHistory)
      || !state.liveHistory.every((record) => isValidLiveRecord(record, state.campaignWeeks))
      || !state.settings
      || typeof state.settings.autoAdvance !== "boolean") {
      throw new TypeError("ゲーム進行データが正しくありません。");
    }
    if ((state.currentEventId === null && state.eventLineIndex !== 0)
      || (state.currentEventId !== null
        && state.eventLineIndex >= getStoryEvent(state.currentEventId).lines.length)
      || (state.currentEventId !== null && !state.eventShownThisWeek)
      || (state.campaignFinished && (state.currentEventId !== null || !state.endingId))) {
      throw new TypeError("ストーリー進行データが正しくありません。");
    }
    if (state.pendingStoryEventId !== null) {
      const current = STORY_EVENT_BY_ID.get(state.currentEventId);
      const pending = STORY_EVENT_BY_ID.get(state.pendingStoryEventId);
      if (!current?.cafePrelude || pending.cafePrelude || pending.trigger !== "action"
        || pending.triggerAction !== "spendTime" || pending.characterId !== current.characterId) {
        throw new TypeError("次のストーリーイベントのデータが正しくありません。");
      }
    }
    return state;
  }

  function isValidLiveRecord(record, campaignWeeks) {
    if (!record || typeof record !== "object"
      || !Number.isInteger(record.week)
      || record.week < 1
      || record.week > campaignWeeks
      || !["weekday", "weekend", "hosted", "oneMan"].includes(record.liveType)
      || !LIVE_CHOICES.includes(record.attendanceChoice)
      || record.attended !== (record.attendanceChoice === "attend")
      || !Number.isInteger(record.rating)
      || record.rating < 0
      || record.rating > 100
      || record.rank !== getLiveRank(record.rating)
      || (record.liveIncome !== undefined
        && record.liveIncome !== getLiveIncome(record.liveType, record.attended, record.rating))
      || !Array.isArray(record.lineup)) {
      return false;
    }
    if (record.seasonBonus !== undefined
      && (record.seasonBonus !== SEASON_BONUS || !["hosted", "oneMan"].includes(record.liveType))) {
      return false;
    }
    if (record.finishUsed !== undefined
      && (!Number.isSafeInteger(record.finishUsed)
        || record.finishUsed < 1
        || record.finishUsed > MAX_FINISH_STOCK
        || !["hosted", "oneMan"].includes(record.liveType))) {
      return false;
    }
    if (record.finishExpired !== undefined
      && (!Number.isSafeInteger(record.finishExpired)
        || record.finishExpired < 1
        || record.finishExpired > MAX_FINISH_STOCK
        || record.liveType !== "oneMan"
        || record.finishExpired + (record.finishUsed ?? 0) > MAX_FINISH_STOCK)) {
      return false;
    }

    if ((record.liveType === "hosted" && !LIVE_STRATEGIES.includes(record.strategy))
      || (record.strategy !== undefined
        && (!["hosted", "oneMan"].includes(record.liveType) || !LIVE_STRATEGIES.includes(record.strategy)))) {
      return false;
    }
    if ((record.performanceFocus !== undefined
      && (!["hosted", "oneMan"].includes(record.liveType)
        || !LIVE_PERFORMANCE_FOCI.includes(record.performanceFocus)))
      || (record.performanceFocusBonus !== undefined
        && (!Number.isInteger(record.performanceFocusBonus)
          || record.performanceFocusBonus < -10
          || record.performanceFocusBonus > 10
          || record.performanceFocus === undefined))
      || (record.performanceFocus !== undefined && record.performanceFocusBonus === undefined)
      || (record.performanceFocus === "balanced" && record.performanceFocusBonus !== 0)) {
      return false;
    }
    if (record.challengeTarget !== undefined
      && (record.strategy !== "challenge"
        || !Number.isInteger(record.challengeTarget)
        || record.challengeTarget < 0
        || record.challengeTarget > 100)) {
      return false;
    }
    if (record.bond !== undefined
      && (!record.attended
        || !record.bond
        || !CHARACTER_IDS.includes(record.bond.memberId)
        || ![2, 4].includes(record.bond.bonus))) {
      return false;
    }
    if (record.liveType === "weekday" && !hasWeekdayLive(record.week, campaignWeeks)) {
      return false;
    }
    if ((record.liveType === "oneMan") !== (record.week === campaignWeeks)) {
      return false;
    }

    let expectedLineup;
    try {
      expectedLineup = getLiveLineup(record.week, record.liveType, campaignWeeks);
    } catch {
      return false;
    }
    const legacyLineup = ["our_group", ...LEGACY_GUEST_LINEUPS[(record.week - 1) % LEGACY_GUEST_LINEUPS.length]
      .slice(0, record.liveType === "hosted" ? 1 : 3)];
    return [expectedLineup, legacyLineup].some((lineup) =>
      record.lineup.length === lineup.length
      && record.lineup.every((id, index) => id === lineup[index]));
  }

  function isValidStat(value) {
    return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100;
  }

  function validateSlot(slot) {
    if (!SAVE_SLOTS.includes(String(slot))) {
      throw new TypeError("セーブ枠が正しくありません。");
    }
    return String(slot);
  }

  function storageKey(slot) {
    return `spotlight-save-v${SAVE_VERSION}-${validateSlot(slot)}`;
  }

  function saveGame(slot, state) {
    assertValidGameState(state);
    const saveData = {
      version: SAVE_VERSION,
      savedAt: new Date().toISOString(),
      state,
    };
    root.localStorage.setItem(storageKey(slot), JSON.stringify(saveData));
    return saveData;
  }

  function readSave(slot) {
    const raw = root.localStorage.getItem(storageKey(slot));
    if (raw === null) {
      return null;
    }

    let saveData;
    try {
      saveData = JSON.parse(raw);
    } catch (error) {
      throw new Error("セーブデータを解析できません。データが破損している可能性があります。", { cause: error });
    }

    if (!saveData
      || saveData.version !== SAVE_VERSION
      || typeof saveData.savedAt !== "string"
      || !saveData.state) {
      throw new Error("セーブデータの形式またはバージョンに対応していません。");
    }
    saveData.state = migrateGameState(saveData.state);
    assertValidGameState(saveData.state);
    return saveData;
  }

  function loadGame(slot) {
    const saveData = readSave(slot);
    return saveData ? saveData.state : null;
  }

  const gameModel = Object.freeze({
    ACTION_SLOTS_PER_WEEK,
    OFFICE_PAID_LEAVE_DAYS,
    ACTION_TYPES,
    ACTION_VARIANTS,
    SEASON_BONUS,
    SEASON_WEEKS,
    SEASON_CHALLENGES,
    CHARACTER_IDS,
    EVENT_TYPES,
    GAME_SCHEMA_VERSION,
    MAX_FINISH_STOCK,
    JOB_TYPES,
    WORK_CONDITION_COST,
    LIVE_CHOICES,
    MAX_WEEKS,
    LEGACY_WEEKS,
    SAVE_SLOTS,
    ILLNESS_TRIGGER_THRESHOLD,
    ILLNESS_WARNING_THRESHOLD,
    PRACTICE_BONUS,
    ROMANCE_AFFECTION_MIN,
    ROMANCE_TRUST_MIN,
    HOSTED_LIVE_WEEKS,
    LIVE_PERFORMANCE_FOCI,
    CHALLENGE_TARGET,
    WEEKDAY_LIVE_WEEKS,
    advanceWeek,
    advanceStoryLine,
    assertValidGameState,
    beginEnding,
    calculateLiveResult,
    getLivePerformanceFocusBonus,
    clampStat,
    getLiveIncome,
    chooseStoryOption,
    completeStoryEvent,
    createInitialGameState,
    chooseSeasonGoal,
    getSeasonStatus,
    getCampaignSummary,
    finishCampaign,
    getLiveLineup,
    getWeekendLiveType,
    getLiveDetails,
    getLiveRecognitionGain,
    getChallengeOutcome,
    getChallengeTarget,
    getOneManAudience,
    getRecognition,
    getStoryChoices,
    getStoryEvent,
    GUEST_LABELS,
    hasWeekdayLive,
    loadGame,
    migrateGameState,
    notifyPromise,
    performAction,
    readSave,
    resolveWeekdayLive,
    resolveWeekendLive,
    saveGame,
    startCurrentWeek,
    triggerStoryEvent,
    usePaidLeave,
  });

  root.GameModel = gameModel;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = gameModel;
  }
})(globalThis);
