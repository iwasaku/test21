(function startApp(root) {
  "use strict";

  const app = document.querySelector("#app");
  const game = root.GameModel;
  const storyData = root.StoryEvents;
  const RELATIONSHIP_HEART_COUNT = 5;
  const SEASON_THEMES = [
    { key: "spring", name: "春・始動", period: "第1〜13週", symbol: "✿" },
    { key: "summer", name: "夏・成長", period: "第14〜26週", symbol: "☼" },
    { key: "autumn", name: "秋・試練", period: "第27〜39週", symbol: "✦" },
    { key: "winter", name: "冬・結実", period: "第40〜52週", symbol: "❄" },
  ];
  const AFFECTION_STAGE_LABELS = [
    "まだこれから",
    "少しずつ親しく",
    "親しみが深まり",
    "心を通わせ",
    "とても親しく",
    "深い親密さ",
  ];
  const TRUST_STAGE_LABELS = [
    "これから築く",
    "信頼が芽生え",
    "信頼が育ち",
    "安心して頼れる",
    "強く結ばれた",
    "深い信頼",
  ];
  const MEMBER_CARD_DETAILS = {
    member_a: { theme: "leader", emblem: "♛", tags: ["リーダー", "メインボーカル"] },
    member_b: { theme: "designer", emblem: "◇", tags: ["衣裳", "デザイン"] },
    member_c: { theme: "moodmaker", emblem: "♫", tags: ["広報", "ムードメーカー"] },
  };
  let state = null;
  const relationshipSparkleIds = new Set();
  let screen = "title";
  let pendingJob = game.JOB_TYPES.PART_TIME;
  let pendingChoiceId = null;
  let notice = null;

  function setGameState(nextState) {
    if (state) {
      for (const characterId of game.CHARACTER_IDS) {
        if (nextState.affection[characterId] > state.affection[characterId]) {
          relationshipSparkleIds.add(characterId);
        }
      }
    }
    state = nextState;
  }

  const screenTitles = {
    title: "転生したらサポートメンバーだった私、ステージの上でも恋をしていいですか？",
    intro0: "プロローグ",
    intro1: "プロローグ",
    prologue: "プロローグ",
    job: "仕事を選ぶ",
    home: "今週の活動",
    schedule: "予定を選ぶ",
    story: "ストーリー",
    notebook: "関係ノート",
    saves: "セーブ／ロード",
    weekSummary: "今週の結果",
    liveResult: "ライブ結果",
    campaignComplete: "活動の記録",
    weekendLive: "ライブ",
  };
  const bondPerformances = {
    member_a: "ムラタと息を合わせ、歌声を重ねた。",
    member_b: "アスミが仕立てた衣裳で、息の合ったステージを披露した。",
    member_c: "ミダレと一緒に客席を盛り上げた。",
  };
  const livePerformanceFocusLabels = {
    balanced: "バランス重視",
    vocal: "歌を聴かせる",
    dance: "ダンスで魅せる",
    unity: "一体感を重視",
  };
  const {
    backgroundPaths: BACKGROUND_PATHS,
    portraitPaths: PORTRAIT_PATHS,
    resolveStoryBackground,
    resolveStoryPortraitAt,
  } = storyData;

  function getSeasonTheme(week) {
    return SEASON_THEMES[Math.min(SEASON_THEMES.length - 1, Math.floor((week - 1) / game.SEASON_WEEKS))];
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    })[character]);
  }

  function showRelationshipDebugDetails() {
    return root.DEBUG_SHOW_RELATIONSHIP_DETAILS === true;
  }

  function getRelationshipStage(value) {
    return Math.max(0, Math.min(5, Math.ceil(value / 20)));
  }

  function renderRelationshipMeter(affection, trust, characterId = null) {
    const affectionStage = getRelationshipStage(affection);
    const trustStage = getRelationshipStage(trust);
    const hearts = Array.from({ length: RELATIONSHIP_HEART_COUNT }, (_, index) => {
      const filled = index < affectionStage;
      return `<svg class="relationship-heart${filled ? " is-filled" : ""}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"></path>
      </svg>`;
    }).join("");

    return `<span class="relationship-meter${relationshipSparkleIds.has(characterId) ? " is-celebrating" : ""}" role="img"
      aria-label="親密度：${AFFECTION_STAGE_LABELS[affectionStage]}、信頼：${TRUST_STAGE_LABELS[trustStage]}">
      <span class="relationship-hearts" aria-hidden="true">${hearts}</span>
      <span class="relationship-trust-ribbon relationship-trust-level-${trustStage}" aria-hidden="true">
        ${Array.from({ length: 5 }, (_, index) => `<i${index < trustStage ? ' class="is-filled"' : ""}></i>`).join("")}
      </span>
    </span>`;
  }

  function renderRelationshipLegend() {
    return '';
    //    return `<div class="relationship-legend">
    //      <span>ハート：親密度</span>
    //      <span>リボンの濃さ：信頼</span>
    //      <span class="relationship-trust-scale" aria-hidden="true"></span>
    //      <span class="relationship-scale-labels"><span>これから</span><span>深い</span></span>
    //    </div>`;
  }

  function renderRomanceDebugHint(characterId) {
    if (!showRelationshipDebugDetails()) return "";
    return `<p class="small-note">開発用：恋愛の返事の目安は親密度${game.ROMANCE_AFFECTION_MIN}以上・信頼${game.ROMANCE_TRUST_MIN}以上。現在：親密度${state.affection[characterId]}・信頼${state.trust[characterId]}。</p>`;
  }

  function formatActionSummary(summary) {
    return showRelationshipDebugDetails()
      ? summary
      : summary
        .replace(/（コンディション-\d+）/g, "（コンディションが低下）")
        .replace(/（練習ボーナス\+\d+）/g, "（練習ボーナス）")
        .replace(/（仕上げ\+\d+）/g, "（仕上げを獲得）")
        .replace("（約束を守った：信頼+3）", "（約束を守りました）");
  }

  function button(action, label, className = "button button-secondary", disabled = false) {
    return `<button class="${className}" type="button" data-action="${action}"${disabled ? " disabled" : ""}>${label}</button>`;
  }

  function pageHeader(title, backAction = "home") {
    return `
      <header class="page-header">
        ${button(backAction, "戻る", "button button-quiet")}
        <p class="eyebrow">A LOVE & IDOL STORY</p>
        <h1 tabindex="-1">${title}</h1>
      </header>`;
  }

  function formatStoryTitle(week, title) {
    return /^第\d+週(?:・|$)/.test(title)
      ? title
      : `第${week}週・${title}`;
  }

  function renderConditionNotice() {
    if (state.illnessActive) {
      return '<p class="condition-notice is-ill" role="status">風邪で療養中です。今週は活動とライブ出演を休み、グループが代わりに出演します。</p>';
    }
    if (state.condition <= 10 && state.currentWeek < state.campaignWeeks) {
      return '<p class="condition-notice is-warning" role="status">体調がかなり低下しています。この週の終了時も10以下の場合、次週は療養期間になります。今のうちに休息や体のケアを選びましょう。</p>';
    }
    if (state.condition <= game.ILLNESS_WARNING_THRESHOLD) {
      return '<p class="condition-notice is-warning" role="status">体調が低下しています。休息や体のケアで回復しましょう。</p>';
    }
    return "";
  }

  function renderPracticeBonus() {
    if (state.practiceBonusWeek === null) return "";
    if (state.practiceBonusWeek > state.currentWeek) {
      return `<p class="placeholder-banner" role="status">来週の最初の練習効果${showRelationshipDebugDetails() ? `+${game.PRACTICE_BONUS}` : "が上がります"}。使わなければ週末で終了します。</p>`;
    }
    return `<p class="placeholder-banner" role="status">今週の最初の練習効果${showRelationshipDebugDetails() ? `+${game.PRACTICE_BONUS}` : "が上がります"}。${state.illnessActive ? "療養中は練習できません。" : ""}使わなければ週末で終了します。</p>`;
  }

  function renderPromise() {
    const promise = state.pendingPromise;
    if (!promise) return "";
    const member = escapeHtml(storyData.characterLabels[promise.characterId]);
    if (promise.status !== "pending") {
      const trustChange = showRelationshipDebugDetails() ? "（信頼-2）" : "";
      const description = {
        fulfilled: "約束を守りました。",
        notified: "会えないことを事前に連絡しました。",
        missed: `約束の期限を過ぎました${trustChange}。`,
      }[promise.status];
      const next = promise.status === "fulfilled" ? "約束の会話を確認してください。"
        : state.currentWeek === state.campaignWeeks && state.usedActionSlots >= state.weeklyActionSlots
          ? "活動終了までに交流できない場合も、結果は記録されます。"
          : "次に一緒に過ごすときに話せます。";
      return `<div class="placeholder-banner" role="status"><strong>${member}との約束</strong><p>${description} ${next}</p></div>`;
    }
    const remaining = Math.max(0, state.weeklyActionSlots - state.usedActionSlots
      - (state.weekdayLiveResolved ? 0 : 1));
    const due = promise.dueWeek === state.currentWeek ? "今週" : `第${promise.dueWeek}週`;
    const contact = !state.currentEventId && !state.weekendLiveResolved && !state.campaignFinished
      ? button("notify-promise", "会えないと事前に連絡する（約束を取り消す）")
      : "";
    const promiseEffect = showRelationshipDebugDetails()
      ? "通常の交流効果に加えて信頼+3。"
      : "通常の交流に加えて、相手との信頼も深まります。";
    const missedEffect = showRelationshipDebugDetails()
      ? "事前連絡なしでは信頼-2。"
      : "事前連絡なしで期限を過ぎると、信頼関係に影響します。";
    return `<div class="placeholder-banner" role="status"><strong>${member}との約束：${due}</strong>
      <p>期限の週に「メンバーとの時間」で相手を選ぶと約束を守れます。${promiseEffect}無料・カフェ・プレゼントのいずれも対象です。</p>
      <p>今週の自由な行動枠：${remaining}。期限の週末ライブまでに会えない場合、${missedEffect}</p>
      ${contact}</div>`;
  }

  function renderPaidLeave() {
    if (state.jobType !== game.JOB_TYPES.OFFICE) return "";
    const reason = state.illnessActive ? "療養中は使えません。"
      : state.paidLeaveRemaining === 0 ? "残日数がありません。"
        : state.paidLeaveUsedThisWeek ? "今週は使用済みです。"
          : state.weeklyActionSlots >= game.ACTION_SLOTS_PER_WEEK ? "今週の行動枠はすでに2枠です。"
            : state.weekendLiveResolved || state.campaignFinished ? "今週は使えません。"
              : "";
    return `<div class="placeholder-banner" role="status">
      <p>有給：残り${state.paidLeaveRemaining}日。1日使うと今週の行動枠が${showRelationshipDebugDetails() ? "1枠" : ""}増えます（週1日まで）。${reason}</p>
      ${reason || state.currentEventId ? "" : button("use-paid-leave", `有給を1日使う（行動枠${showRelationshipDebugDetails() ? "+1" : "が増加"}）`)}
    </div>`;
  }

  function renderStatusAlerts() {
    const conditionNotice = renderConditionNotice();
    const promiseNotice = renderPromise();
    if (!conditionNotice && !promiseNotice) return "";
    const summary = [
      conditionNotice ? (state.illnessActive ? "療養中" : "体調低下") : null,
      state.pendingPromise
        ? `${storyData.characterLabels[state.pendingPromise.characterId]}との約束${state.pendingPromise.status === "pending"
          ? state.pendingPromise.dueWeek === state.currentWeek ? "：今週" : `：第${state.pendingPromise.dueWeek}週`
          : "：結果あり"}`
        : null,
    ].filter(Boolean).join("・");
    return `<details class="status-alerts">
      <summary>${escapeHtml(summary)} <span>詳細</span></summary>
      ${conditionNotice}${promiseNotice}
    </details>`;
  }

  function seasonRequirementUnit(key) {
    return key === "members" ? "人" : key === "restOnlyWeeks" || key === "attendOnlyWeeks" ? "週" : "回";
  }

  function getSeasonGoalLabel(outcome) {
    if (!outcome || !Number.isInteger(outcome.season)) return null;
    return game.SEASON_CHALLENGES[outcome.season - 1]?.goals
      .find((goal) => goal.id === outcome.goalId)?.label ?? null;
  }

  function renderSeasonChallenge(status) {
    if (!status) return "";
    const previousOutcome = state.lastSeasonOutcome?.season === status.season - 1
      ? state.lastSeasonOutcome
      : null;
    const previousGoalLabel = getSeasonGoalLabel(previousOutcome);
    const previous = previousOutcome
      ? `<p>前シーズンの課題${previousGoalLabel ? `「${escapeHtml(previousGoalLabel)}」` : "（課題名の記録なし）"}：<strong>${previousOutcome.achieved ? "達成" : "未達成"}</strong></p>`
      : "";
    const content = status.goal
      ? `<div class="season-challenge-current${status.complete ? " is-complete" : ""}">
          <p><strong>${escapeHtml(status.goal.label)}</strong></p>
          <p class="season-challenge-status">${status.complete ? "達成！" : "進行中"}</p>
          ${status.complete ? `<p class="season-challenge-reward">次の節目ライブ評価${showRelationshipDebugDetails() ? `+${game.SEASON_BONUS}` : "が上昇"}（最大100点）</p>` : ""}
          <ul>${status.requirements.map((item) => `<li>${escapeHtml(item.label)}：${Math.min(item.count, item.target)} / ${item.target}${seasonRequirementUnit(item.key)}</li>`).join("")}</ul>
        </div>`
      : `<p>行動を始める前に、今シーズンの課題を選んでください。選択後の変更はできません。</p>
        <div class="season-goals">${status.goals.map((goal) => `<button class="button button-secondary" type="button" data-action="choose-season-goal" data-goal="${escapeHtml(goal.id)}">
          <strong>${escapeHtml(goal.label)}</strong><span>${goal.requirements.map((item) => `${escapeHtml(item.label)} ${item.target}${seasonRequirementUnit(item.key)}`).join("・")}</span>
        </button>`).join("")}</div>`;
    return `<section class="season-challenge" aria-label="シーズン課題">
      <h2>第${status.season}シーズン：${escapeHtml(status.title)}</h2>
      ${previous}${content}
      ${status.rulesVersion === 1 ? "<p class=\"small-note\">このシーズンは旧条件で進行中です。次のシーズンから新条件になります。</p>" : ""}
      ${status.season === 3 && status.rulesVersion === 2 ? "<p class=\"small-note\">休息のみの週：行動で休息し、通常ライブに参加しない週。参加のみの週：通常ライブに参加し、行動で休息しない週。平日ライブも対象です。週末ライブ後に確定しますが、第39週は節目ライブの選択前に判定します。</p>" : ""}
      <p class="small-note">${!showRelationshipDebugDetails() ? "" : `節目ライブの選択前までに達成すると評価${showRelationshipDebugDetails() ? `+${game.SEASON_BONUS}` : "が上昇"}（最大100点）。`}未達成のペナルティはありません。ライブ自体への参加は、そのライブの課題達成には数えません。</p>
      <p class="small-note">有料レッスンや療養による自動休養も対象です。ライブ欠席時の休息は数えません。</p>
    </section>`;
  }

  function renderNotice() {
    if (!notice) {
      return "";
    }
    return `
      <div class="notice" role="alert">
        <span>${escapeHtml(notice)}</span>
        ${button("dismiss-notice", "閉じる", "button button-quiet")}
      </div>`;
  }

  function errorMessage(error) {
    return error instanceof Error ? error.message : "原因を特定できないエラーが発生しました。";
  }

  function inspectSave(slot) {
    try {
      return { data: game.readSave(slot), error: null };
    } catch (error) {
      return { data: null, error: errorMessage(error) };
    }
  }

  function persistAutosave(successNotice = null) {
    try {
      game.saveGame("auto", state);
      notice = successNotice;
    } catch (error) {
      notice = `自動保存に失敗しました: ${errorMessage(error)} ゲーム内の状態は続けて遊べます。セーブ画面から再試行してください。${successNotice ? ` ${successNotice}` : ""}`;
    }
  }

  function beginNewGame() {
    setGameState(game.startCurrentWeek(game.createInitialGameState(pendingJob)));
    setGameState(game.triggerStoryEvent(state, "weekStart"));
    persistAutosave();
    goTo(state.currentEventId ? "story" : "home");
  }

  const GAME_VERSION = "ver 0.9.1";

  function renderTitle() {
    const autoSave = inspectSave("auto");

    return `
      <section class="title-screen">
        <img class="title-background" src="assets/images/backgrounds/title.png" alt="" draggable="false">
        <div class="title-actions">
          ${button("new-game", "はじめる", "button button-primary")}
          ${button("continue-game", "つづきから", "button button-secondary", !autoSave.data)}
          ${button("saves", "セーブデータ", "button button-secondary")}
        </div>
        <p class="title-version">${GAME_VERSION}</p>
        ${autoSave.error
        ? `<p class="storage-error" role="alert">オートセーブを確認できません: ${escapeHtml(autoSave.error)}</p>`
        : ""}
        ${renderNotice()}
      </section>`;
  }

  function renderIntroScene(backgroundSrc, lines, nextAction) {
    return `
      <section class="page story-page intro-page">
        ${pageHeader(screenTitles.intro0, "title")}
        <div class="story-stage">
          <div class="story-visual" aria-hidden="true">
            <img class="story-background" src="${backgroundSrc}" alt="" draggable="false">
          </div>
          <div class="intro-dialogue">
            <div class="intro-texts">
              ${lines.map((line) => `<p class="intro-text">${escapeHtml(line)}</p>`).join("")}
            </div>
            ${button(nextAction, "次へ", "button button-primary")}
          </div>
        </div>
      </section>`;
  }

  function renderIntro0() {
    return renderIntroScene(
      "assets/images/backgrounds/intro_0.png",
      [
        "紅蓮の空の下、手には一振りの剣。",
        "古竜を倒すため、私はただ前だけを見て戦い続けた。",
        "……けれど、最後の一撃は届かない。",
        "灼熱の炎に飲まれ、意識は白く塗りつぶされた。",
      ],
      "intro1"
    );
  }

  function renderIntro1() {
    return renderIntroScene(
      "assets/images/backgrounds/intro_1.png",
      [
        "「――っ、私は……生きているのか？」",
        "目を覚ますと、眩い光と大歓声。手には剣ではなくマイク。",
        "私はアイドルグループ『" + escapeHtml(storyData.groupName) + "』のサポートメンバーとしてステージに立っていた。",
        "仮初めの席でも、このステージを守る覚悟は戦場と同じだ。",
      ],
      "prologue"
    );
  }

  function renderPrologue() {
    return `
      <section class="page prologue-page">
        ${pageHeader(screenTitles.prologue, "title")}
        <article class="social-post" aria-label="公式SNSの投稿">
          <p class="social-post-account"><strong>${escapeHtml(storyData.groupName)}</strong><br><span>@shihatsu_machi</span></p>
          <p>【お知らせ】</p>
          <p>12月31日、1stワンマンライブを開催します！</p>
          <p>会場：恵比寿FLUXROOM<br>一年の最後に、皆さんと最高のステージを作れますように。</p>
          <p class="small-note">1月1日・公式SNS</p>
        </article>
        <div class="page-actions">
          ${button("job", "次へ", "button button-primary")}
        </div>
      </section>`;
  }

  function renderJobSelect() {
    const partTimeSelected = pendingJob === game.JOB_TYPES.PART_TIME;
    const officeSelected = pendingJob === game.JOB_TYPES.OFFICE;
    return `
      <section class="page">
        ${pageHeader(screenTitles.job, "prologue")}
        ${renderNotice()}
        <p class="lead">アイドル活動と両立する、あなたの仕事を選んでください。</p>
        <div class="choice-grid">
          <button class="choice-card ${partTimeSelected ? "is-selected" : ""}"
            type="button" data-action="choose-job" data-job="${game.JOB_TYPES.PART_TIME}"
            aria-pressed="${partTimeSelected}">
            <span class="choice-kicker">FLEXIBLE</span>
            <strong>アルバイト</strong>
            <span>シフトを選んで働く。仕事のたびに3,000円を得て、コンディション${showRelationshipDebugDetails() ? "-5です" : "が下がります"}。</span>
          </button>
          <button class="choice-card ${officeSelected ? "is-selected" : ""}"
            type="button" data-action="choose-job" data-job="${game.JOB_TYPES.OFFICE}"
            aria-pressed="${officeSelected}">
            <span class="choice-kicker">STEADY</span>
            <strong>会社員</strong>
            <span>毎週の固定給8,000円。平日は1枠、有給4日で行動枠を増やせます。</span>
          </button>
        </div>
        <div class="page-actions">
          ${button("start-game", "この仕事で始める", "button button-primary")}
        </div>
      </section>`;
  }

  function renderWeekCalendar(weekdayLivePending) {
    const completedActions = state.weekActions.filter((action) => action.type !== "weekdayLive");
    const pendingActions = Math.max(0, state.weeklyActionSlots - state.usedActionSlots
      - (weekdayLivePending ? 1 : 0));
    const actionDays = [1, 3];
    const actionLabels = {
      work: { icon: "▣", label: "仕事" },
      practice: { icon: "♫", label: "練習" },
      rest: { icon: "☾", label: "休息" },
      spendTime: { icon: "♡", label: "メンバーとの時間" },
      consult: { icon: "☏", label: "相談" },
    };
    const dayNames = ["月", "火", "水", "木", "金", "土", "日"];
    const days = Array.from({ length: dayNames.length }, (_, index) => {
      const isOfficeWorkday = state.jobType === game.JOB_TYPES.OFFICE && [0, 2, 3, 4].includes(index);
      const isPartTimeUnscheduled = state.jobType === game.JOB_TYPES.PART_TIME && [0, 2, 4].includes(index);
      return {
        name: dayNames[index],
        type: "quiet",
        icon: "·",
        title: isOfficeWorkday ? "就業時間" : isPartTimeUnscheduled ? "シフト未定" : "自由時間",
        note: isOfficeWorkday ? "会社勤務" : isPartTimeUnscheduled ? "シフト待ち" : "予定は自由",
        entries: [],
      };
    });

    const calendarActions = [
      ...completedActions.map((action) => {
        const detail = actionLabels[action.type] ?? { icon: "•", label: "予定" };
        return {
          type: "complete",
          icon: detail.icon,
          title: detail.label,
          note: formatActionSummary(action.summary),
        };
      }),
      ...Array.from({ length: pendingActions }, () => ({
        type: "upcoming",
        icon: "＋",
        title: state.currentEventId ? "ストーリー" : "行動枠",
        note: state.currentEventId ? "イベント進行中" : "予定を選ぶ",
      })),
    ];
    calendarActions.forEach((action, index) => {
      const dayIndex = actionDays[Math.min(index, actionDays.length - 1)];
      const day = days[dayIndex];
      day.entries.push(action);
      day.type = action.type === "upcoming" ? "upcoming" : day.type === "upcoming" ? day.type : "complete";
    });

    if (game.hasWeekdayLive(state.currentWeek, state.campaignWeeks)) {
      const liveAction = state.weekActions.find((action) => action.type === "weekdayLive");
      days[2] = {
        name: dayNames[2],
        type: liveAction ? "complete" : "special",
        icon: "✦",
        title: "平日ライブ",
        note: liveAction ? formatActionSummary(liveAction.summary) : "参加方法を選ぶ",
        entries: [],
      };
    } else if (state.currentEventId) {
      days[2] = {
        name: dayNames[2],
        type: "upcoming",
        icon: "☏",
        title: "ストーリー",
        note: "イベント進行中",
        entries: [],
      };
    }

    const weekendRecord = state.liveHistory.find((record) =>
      record.week === state.currentWeek && record.liveType !== "weekday");
    const weekendLiveLabel = state.currentWeek === state.campaignWeeks
      ? "1stワンマン"
      : game.getWeekendLiveType(state.currentWeek, state.campaignWeeks) === "hosted"
        ? "主催ライブ"
        : "対バンライブ";
    days[5] = {
      name: dayNames[5],
      type: weekendRecord ? "complete" : "special",
      icon: "✦",
      title: weekendLiveLabel,
      note: weekendRecord ? `${weekendRecord.rank}・実施済み` : "週末のステージ",
      entries: [],
    };
    days[6] = {
      name: dayNames[6],
      type: state.usedActionSlots >= state.weeklyActionSlots && state.weekendLiveResolved
        ? "upcoming"
        : "quiet",
      icon: "☾",
      title: "週の振り返り",
      note: state.usedActionSlots >= state.weeklyActionSlots && state.weekendLiveResolved
        ? "結果を確認"
        : "活動を続ける",
      entries: [],
    };

    return `<section class="week-calendar" aria-labelledby="week-calendar-title">
      <div class="week-calendar-heading">
        <h2 id="week-calendar-title">今週の予定</h2>
        <span>${state.weeklyActionSlots - state.usedActionSlots} / ${state.weeklyActionSlots} 行動枠</span>
      </div>
      <div class="calendar-ribbons">
        ${state.pendingPromise?.status === "pending" && state.pendingPromise.dueWeek === state.currentWeek
        ? `<span class="calendar-ribbon promise-ribbon">♡ 今週の約束：${escapeHtml(storyData.characterLabels[state.pendingPromise.characterId])}</span>`
        : ""}
        ${state.seasonChallenge?.goalId
        ? `<span class="calendar-ribbon">課題：${escapeHtml(game.getSeasonStatus(state).goal.label)}・${game.getSeasonStatus(state).complete ? "達成" : "進行中"}</span>`
        : ""}
      </div>
      <ol class="calendar-days">
        ${days.map((day) => `<li class="calendar-day is-${day.type}">
          <span class="calendar-day-name">${day.name}</span>
          ${day.entries.length
            ? `<div class="calendar-day-items">${day.entries.map((entry) => `<div class="calendar-day-item is-${entry.type}">
              <span class="calendar-day-icon" aria-hidden="true">${entry.icon}</span>
              <strong>${escapeHtml(entry.title)}</strong>
              <span class="calendar-day-note">${escapeHtml(entry.note)}</span>
            </div>`).join("")}</div>`
            : `<span class="calendar-day-icon" aria-hidden="true">${day.icon}</span>
            <strong>${escapeHtml(day.title)}</strong>
            <span class="calendar-day-note">${escapeHtml(day.note)}</span>`}
        </li>`).join("")}
      </ol>
      <p class="calendar-help">平日の行動枠は火曜・木曜に表示しています。</p>
    </section>`;
  }

  function renderHome() {
    const jobLabel = state.jobType === game.JOB_TYPES.PART_TIME ? "アルバイト" : "会社員";
    const weekendLiveType = game.getWeekendLiveType(state.currentWeek, state.campaignWeeks);
    const actionsRemaining = state.weeklyActionSlots - state.usedActionSlots;
    const weekdayLivePending = game.hasWeekdayLive(state.currentWeek, state.campaignWeeks) && !state.weekdayLiveResolved;
    const weekendLivePending = actionsRemaining === 0 && !state.weekendLiveResolved;
    const seasonGoalPending = state.seasonChallenge?.goalId === null;
    const scheduleLabel = state.campaignFinished
      ? "エンディングを見る"
      : state.currentEventId
        ? "ストーリーへ戻る"
        : weekdayLivePending
          ? "平日ライブを選ぶ"
          : weekendLivePending
            ? "週末ライブへ進む"
            : actionsRemaining > 0
              ? "予定を選ぶ"
              : "週の結果を見る";
    const scheduleAction = state.campaignFinished
      ? "campaign-complete"
      : state.currentEventId
        ? "story"
        : weekendLivePending
          ? "weekend-live"
          : actionsRemaining > 0
            ? "schedule"
            : "week-summary";
    const nextEventTitle = state.currentEventId
      ? game.getStoryEvent(state.currentEventId).title
      : weekdayLivePending
        ? "平日ライブ"
        : state.currentWeek === state.campaignWeeks
          ? "1stワンマンライブ"
          : weekendLiveType === "hosted"
            ? "主催ライブ"
            : "週末の対バンライブ";
    const nextEventDescription = state.currentEventId
      ? "進行中のストーリーイベントがあります。"
      : weekdayLivePending
        ? "自分たちを含む4組が出演します。参加方法を選んでください。"
        : state.currentWeek === state.campaignWeeks
          ? "グループだけで迎える特別なステージ。"
          : weekendLiveType === "hosted"
            ? "自分たちと共演グループ1組が出演します。"
            : "自分たちを含む4組が出演します。";
    const seasonStatus = game.getSeasonStatus(state);
    const season = getSeasonTheme(state.currentWeek);
    const milestoneWeek = Math.min(
      state.campaignWeeks,
      Math.ceil(state.currentWeek / game.SEASON_WEEKS) * game.SEASON_WEEKS,
    );
    const milestoneCountdown = milestoneWeek === state.currentWeek
      ? "今週"
      : `あと${milestoneWeek - state.currentWeek}週`;
    const seasonSummary = seasonStatus?.goal
      ? `${seasonStatus.goal.label}：${seasonStatus.complete ? "達成" : "進行中"}（${seasonStatus.requirements.map((item) => `${item.label} ${Math.min(item.count, item.target)}/${item.target}${seasonRequirementUnit(item.key)}`).join("・")}）`
      : "シーズン課題：未選択（選択してください）";
    const alerts = [
      state.illnessActive ? "療養中" : state.condition <= 10 && state.currentWeek < state.campaignWeeks
        ? "体調がかなり低下"
        : state.condition <= game.ILLNESS_WARNING_THRESHOLD ? "体調低下" : null,
      state.practiceBonusWeek === null ? null
        : state.practiceBonusWeek > state.currentWeek ? "来週の練習ボーナス" : "今週の練習ボーナス",
      state.pendingPromise
        ? `${storyData.characterLabels[state.pendingPromise.characterId]}との約束：${state.pendingPromise.status === "pending"
          ? state.pendingPromise.dueWeek === state.currentWeek ? "今週" : `第${state.pendingPromise.dueWeek}週`
          : { fulfilled: "履行済み", notified: "連絡済み", missed: "期限切れ" }[state.pendingPromise.status]}`
        : null,
    ].filter(Boolean);
    return `
      <section class="page home-page">
        ${pageHeader(screenTitles.home, "title")}
          <div class="home-main">
          <div class="home-overview">
          ${renderNotice()}
          ${alerts.length ? `<details class="home-alert-details">
            <summary>${escapeHtml(alerts.join("・"))} <span>詳細</span></summary>
            ${renderConditionNotice()}
            ${renderPracticeBonus()}
            ${renderPromise()}
          </details>` : ""}
          ${seasonStatus ? `<details class="home-challenge">
            <summary>${escapeHtml(seasonSummary)} <span>詳細</span></summary>
            ${renderSeasonChallenge(seasonStatus)}
          </details>` : ""}
        <div class="week-banner">
          <div>
            <p class="eyebrow">WEEK ${String(state.currentWeek).padStart(2, "0")} / ${state.campaignWeeks}</p>
            <p class="season-label"><span aria-hidden="true">${season.symbol}</span> ${season.name}<small>${season.period}</small></p>
            <p class="milestone-countdown">節目ライブまで <strong>${milestoneCountdown}</strong></p>
          </div>
          <span class="week-badge">仕事：${jobLabel}</span>
        </div>
        <div class="stat-grid home-quick-stats" aria-label="今週の状態">
          <article class="stat-card">
            <span>コンディション</span>
            <strong>${state.condition}<small> / 100</small></strong>
          </article>
          <article class="stat-card">
            <span>所持金</span>
            <strong>${state.funds.toLocaleString("ja-JP")}<small> 円</small></strong>
          </article>
          <article class="stat-card">
            <span>今週の行動枠</span>
            <strong>${actionsRemaining}<small> / ${state.weeklyActionSlots} 枠</small></strong>
          </article>
        </div>
        <details class="home-performance">
          <summary>グループの状態</summary>
          <div class="stat-grid" aria-label="グループの状態">
            <article class="stat-card"><span>グループ連携</span><strong>${state.groupSynergy}<small> / 100</small></strong></article>
            <article class="stat-card"><span>歌唱力</span><strong>${state.vocalSkill}<small> / 100</small></strong></article>
            <article class="stat-card"><span>ダンス力</span><strong>${state.danceSkill}<small> / 100</small></strong></article>
            <article class="stat-card"><span>グループの知名度</span><strong>${game.getRecognition(state.liveHistory)}</strong></article>
          </div>
        </details>
        ${renderWeekCalendar(weekdayLivePending)}
        </div>
        <div class="home-actions">
        ${renderPaidLeave()}
        <div class="next-event">
          <span class="event-dot" aria-hidden="true"></span>
          <div>
            <p class="eyebrow">${state.currentEventId
        ? "STORY IN PROGRESS"
        : weekdayLivePending ? "UPCOMING THIS WEEK" : "THIS WEEKEND"}</p>
            <strong>${nextEventTitle}</strong>
            <p>${nextEventDescription}</p>
          </div>
        </div>
        <nav class="menu-grid" aria-label="ゲームメニュー">
          ${button(scheduleAction, scheduleLabel, "button button-secondary", seasonGoalPending && !state.currentEventId)}
          ${button("story", "ストーリー")}
          ${button("notebook", "関係ノート")}
          ${button("saves", "セーブ／ロード")}
        </nav>
        <p class="small-note home-help">${seasonGoalPending && !state.currentEventId
        ? "先にシーズン課題を選んでください。課題を選ぶと行動できるようになります。"
        : "行動枠を使い切ると週の結果を確認して次週へ進めます。"}</p>
        </div>
        </div>
      </section>`;
  }

  function renderSchedule() {
    const canAct = state.usedActionSlots < state.weeklyActionSlots;
    const weekdayLivePending = game.hasWeekdayLive(state.currentWeek, state.campaignWeeks) && !state.weekdayLiveResolved;
    const weekdayLivePanel = weekdayLivePending
      ? renderLiveChoicePanel("weekday", "平日ライブ", true)
      : "";
    const actions = [
      {
        type: "work",
        title: "仕事",
        description: state.jobType === game.JOB_TYPES.PART_TIME
          ? `アルバイトをして3,000円を得る（コンディション${showRelationshipDebugDetails() ? "-5" : "低下"}）`
          : "会社員は固定給のため選択できません",
        disabled: !canAct || weekdayLivePending || state.illnessActive || state.jobType !== game.JOB_TYPES.PART_TIME,
        disabledReason: !canAct
          ? "今週の行動枠を使い切りました。"
          : weekdayLivePending
            ? "先に平日ライブの参加方法を選んでください。"
            : state.illnessActive
              ? "療養中は行動できません。"
              : "会社員は固定給のため選択できません",
      },
      {
        type: "practice",
        title: "練習",
        description: "グループ連携か、歌唱・ダンスの個人スキルを伸ばす",
        disabled: !canAct || weekdayLivePending || state.illnessActive,
        disabledReason: !canAct
          ? "今週の行動枠を使い切りました。"
          : weekdayLivePending
            ? "先に平日ライブの参加方法を選んでください。"
            : "療養中は行動できません。",
      },
      {
        type: "rest",
        title: "休息",
        description: "休息の方法を選ぶ",
        disabled: !canAct || weekdayLivePending || state.illnessActive,
        disabledReason: !canAct
          ? "今週の行動枠を使い切りました。"
          : weekdayLivePending
            ? "先に平日ライブの参加方法を選んでください。"
            : "療養中は行動できません。",
      },
      {
        type: "spendTime",
        title: "メンバーとの時間",
        description: "相手と過ごし方を選ぶ",
        disabled: !canAct || weekdayLivePending || state.illnessActive,
        disabledReason: !canAct
          ? "今週の行動枠を使い切りました。"
          : weekdayLivePending
            ? "先に平日ライブの参加方法を選んでください。"
            : "療養中は行動できません。",
      },
      {
        type: "consult",
        title: "相談",
        description: state.activeConcerns.length > 0
          ? "発生中の悩みについて相談する"
          : "現在、相談できる悩みはありません",
        disabled: !canAct || weekdayLivePending || state.illnessActive || state.activeConcerns.length === 0,
        disabledReason: !canAct
          ? "今週の行動枠を使い切りました。"
          : weekdayLivePending
            ? "先に平日ライブの参加方法を選んでください。"
            : state.illnessActive
              ? "療養中は行動できません。"
              : "現在、相談できる悩みはありません",
      },
    ];
    const memberOptions = storyData.members.map((member) => `
      <option value="${member.id}">${escapeHtml(member.label)}</option>`).join("");
    const selectedAction = actions.find((action) => !action.disabled)?.type ?? actions[0].type;
    return `
      <section class="page schedule-page">
        ${pageHeader(screenTitles.schedule)}
        <p class="lead schedule-status">平日の行動枠：${state.usedActionSlots} / ${state.weeklyActionSlots} 使用<span>　</span>所持金：${state.funds.toLocaleString("ja-JP")}円</p>
        <div class="schedule-main">
        <nav class="schedule-menu" aria-label="行動の種類">
          ${actions.map((action) => `<button class="button button-secondary" type="button" data-action="select-schedule-action"
            data-type="${action.type}" aria-pressed="${action.type === selectedAction}">${action.title}${action.disabled ? "（不可）" : ""}</button>`).join("")}
        </nav>
        <div class="schedule-content">
        ${renderNotice()}
        ${renderStatusAlerts()}
        ${state.jobType === game.JOB_TYPES.OFFICE
        ? '<p class="placeholder-banner">会社員の固定給8,000円は週開始時に加算済みです。</p>'
        : ""}
        ${renderPaidLeave()}
        ${weekdayLivePanel}
        ${state.usedActionSlots >= state.weeklyActionSlots && !state.weekendLiveResolved
        ? `<p class="placeholder-banner">平日の予定が完了しました。${button("weekend-live", "週末ライブへ進む", "button button-primary")}</p>`
        : ""}
        ${state.usedActionSlots >= state.weeklyActionSlots && state.weekendLiveResolved
        ? `<p class="placeholder-banner">今週の行動枠を使い切りました。${button("week-summary", "週の結果を見る", "button button-primary")}</p>`
        : ""}
        <div class="action-list">
          ${actions.map((action) => `
            <article class="action-card ${action.disabled ? "is-disabled" : ""} ${action.type === selectedAction ? "is-selected" : ""}" data-schedule-type="${action.type}">
              <span class="action-icon" aria-hidden="true">${action.title.slice(0, 1)}</span>
              <div class="action-copy">
                <strong>${action.title}</strong>
                <p>${action.description}</p>
                ${action.disabled && action.disabledReason !== action.description
            ? `<p class="schedule-disabled-reason">${action.disabledReason}</p>`
            : ""}
                ${action.type === "practice" && state.practiceBonusWeek === state.currentWeek ? renderPracticeBonus() : ""}
                ${action.type === "spendTime" ? `
                  <label class="member-select">
                    一緒に過ごす相手
                    <select id="spend-time-character" aria-label="一緒に過ごす相手">${memberOptions}</select>
                  </label>` : ""}
                ${game.ACTION_VARIANTS[action.type] ? `
                  <fieldset class="action-variants">
                    <legend>${action.title}の方法</legend>
                    ${Object.entries(game.ACTION_VARIANTS[action.type]).map(([id, variant]) => {
              const shortfall = Math.max(0, variant.cost - state.funds);
              const price = variant.cost === 0 ? "無料" : `${variant.cost.toLocaleString("ja-JP")}円`;
              const balance = shortfall > 0
                ? `あと${shortfall.toLocaleString("ja-JP")}円必要`
                : showRelationshipDebugDetails()
                  ? `残金 ${(state.funds - variant.cost).toLocaleString("ja-JP")}円`
                  : "";
              const relationshipEffect = showRelationshipDebugDetails() ? `・${variant.description}` : "";
              return `<label class="action-variant">
                        <input type="radio" name="variant-${action.type}" value="${id}"
                          ${id === "standard" ? "checked" : ""}${action.disabled || shortfall > 0 ? " disabled" : ""}>
                        <span><strong>${variant.label}</strong>・${price}${relationshipEffect}${balance ? `<br><small>${balance}</small>` : ""}</span>
                      </label>`;
            }).join("")}
                  </fieldset>` : ""}
              </div>
              <button class="button button-secondary" type="button" data-action="perform-action"
                data-type="${action.type}"${action.disabled ? " disabled" : ""}><span class="schedule-normal-label">選ぶ</span><span class="schedule-compact-label">実行する</span></button>
            </article>`).join("")}
        </div>
        </div>
        </div>
      </section>`;
  }

  function renderLiveChoicePanel(liveType, title, usesActionSlot) {
    const lineup = game.getLiveLineup(state.currentWeek, liveType, state.campaignWeeks)
      .map((groupId) => groupId === "our_group"
        ? storyData.groupName
        : storyData.guestGroups[groupId].name);
    const liveDetails = game.getLiveDetails(state.currentWeek, liveType, state.campaignWeeks);
    const actionName = liveType === "weekday" ? "resolve-weekday-live" : "resolve-weekend-live";
    const milestone = liveType === "hosted" || liveType === "oneMan";
    const seasonStatus = milestone ? game.getSeasonStatus(state) : null;
    const challengeTarget = game.getChallengeTarget(state.currentWeek);
    const focusEffect = (focus) => {
      const bonus = game.getLivePerformanceFocusBonus(state, focus);
      if (!showRelationshipDebugDetails()) return bonus > 0 ? "評価が上昇" : bonus < 0 ? "評価が低下" : "評価補正なし";
      return bonus > 0 ? `評価変動の目安 +${bonus}` : bonus < 0 ? `評価変動の目安 ${bonus}` : "評価補正なし";
    };
    const finishOptions = Array.from({ length: state.finishStock + 1 }, (_, count) =>
      `<option value="${count}">${count === 0 ? "使わない" : `${count}個使う`}</option>`).join("");
    return `
      <section class="live-panel" aria-labelledby="${liveType}-live-heading">
        <div class="live-info">
        <p class="eyebrow">${usesActionSlot ? "WEEKDAY SPECIAL" : "LIVE EVENT"}</p>
        <h2 id="${liveType}-live-heading">${title}</h2>
        <p class="live-location">${escapeHtml(liveDetails.dateLabel)}・${escapeHtml(liveDetails.venue)}</p>
        ${seasonStatus ? `<p>シーズン課題：${seasonStatus.complete ? `達成（ライブ評価${showRelationshipDebugDetails() ? `+${game.SEASON_BONUS}` : "が上昇"}）` : "未達成（追加効果なし）"}</p>` : ""}
        <p>${state.illnessActive
        ? "療養中のため、あなたは出演できません。グループは予定どおりライブを行います。"
        : usesActionSlot
          ? "平日ライブは行動枠を1つ使います。参加・仕事・休息から選択してください。"
          : "グループの出演は決定しています。あなたの参加方法を選んでください。"}</p>
        <p class="live-lineup-label">出演グループ</p>
        <ul class="lineup-list" aria-label="出演グループ">
          ${lineup.map((name, index) => `          <li class="${index === 0 ? "our-lineup" : ""}">${escapeHtml(name)}</li>`).join("")}
        </ul>
        </div>
        <div class="live-controls">
        ${milestone ? `
          <fieldset class="action-variants">
            <legend>ライブの方針（欠席時もグループに適用）</legend>
            <label class="action-variant">
              <input type="radio" name="live-strategy" value="steady" checked>
              <span><strong>安定重視</strong>：追加効果なし</span>
            </label>
            <label class="action-variant">
              <input type="radio" name="live-strategy" value="challenge">
              <span><strong>挑戦的な演出</strong>：ライブ評価${challengeTarget}点以上で成功し、獲得知名度${showRelationshipDebugDetails() ? "+4" : "が増加"}。未達なら${liveType === "oneMan"
          ? `連携${showRelationshipDebugDetails() ? "-3" : "が低下"}（知名度の減少なし）。`
          : `連携${showRelationshipDebugDetails() ? "-3、獲得知名度-1" : "と獲得知名度が低下"}（いずれも最低0）。`}</span>
            </label>
            ${liveType === "oneMan" ? '<p class="small-note">観客数は公演前の知名度で決まります。</p>' : ""}
          </fieldset>` : ""}
        ${milestone ? `
          <fieldset class="action-variants">
            <legend>演出の軸（欠席時もグループに適用）</legend>
            ${[
          ["balanced", "バランス重視", "複数の持ち味を生かす", true],
          ["vocal", "歌を聴かせる", "歌唱力を前面に出す", false],
          ["dance", "ダンスで魅せる", "ダンス力を前面に出す", false],
          ["unity", "一体感を重視", "グループ連携を前面に出す", false],
        ].map(([focus, label, description, checked]) => `
              <label class="action-variant">
                <input type="radio" name="live-performance-focus" value="${focus}"${checked ? " checked" : ""}>
                <span><strong>${label}</strong>：${description}（現在の相性 ${focusEffect(focus)}）</span>
              </label>`).join("")}
          </fieldset>` : ""}
        ${milestone ? `
          <label class="member-select">仕上げ（所持 ${state.finishStock}/${game.MAX_FINISH_STOCK}）
            <select name="finish-use">${finishOptions}</select>
          </label>
          <p class="small-note">${showRelationshipDebugDetails() ? "仕上げ1個につき評価+1点。" : "仕上げを使うと評価が上昇します。"}評価は最大100点で、上限を超える分は消費されません。</p>` : ""}
        <div class="live-choices">
            <button class="button button-primary" type="button" data-action="${actionName}" data-choice="attend"${state.illnessActive ? " disabled" : ""}>ライブに参加する${liveType === "weekend" ? `<span class="live-choice-effect">${state.illnessActive ? "療養中は参加できません" : `体調${showRelationshipDebugDetails() ? "-10" : "低下"}・収入500〜2,000円`}</span>` : ""}</button>
            <button class="button button-secondary" type="button" data-action="${actionName}" data-choice="work"${state.illnessActive ? " disabled" : ""}>仕事をする${liveType === "weekend" ? `<span class="live-choice-effect">${state.illnessActive ? "療養中は仕事できません" : state.jobType === game.JOB_TYPES.PART_TIME ? `収入3,000円・コンディション${showRelationshipDebugDetails() ? "-5" : "低下"}・ライブ収入なし` : "追加収入・ライブ収入なし"}</span>` : ""}</button>
            <button class="button button-secondary" type="button" data-action="${actionName}" data-choice="rest">${state.illnessActive ? "療養のため休む" : "休息する"}${liveType === "weekend" ? `<span class="live-choice-effect">体調${showRelationshipDebugDetails() ? "+15" : "回復"}・ライブ収入なし</span>` : ""}</button>
        </div>
        <p class="small-note">${state.illnessActive
        ? "今週の行動枠は休養として処理済みです。ライブ収入はありません。"
        : `${state.jobType === game.JOB_TYPES.PART_TIME
          ? `ライブを休んで仕事をすると3,000円を得て、コンディションが${showRelationshipDebugDetails() ? "5" : ""}下がります。`
          : "ライブを休んで仕事を選んでも追加収入はありません。"}
            ${liveType === "oneMan" ? "参加するとライブ収入2,000円を得ます。" : "参加すると評価に応じてライブ収入500〜2,000円を得ます。"}
            欠席時のライブ収入はありません。${showRelationshipDebugDetails() ? "参加するとコンディション-10、休息すると+15です。" : "参加するとコンディションが下がり、休息すると回復します。"}`}</p>
        </div>
      </section>`;
  }

  function renderWeekendLive() {
    const liveType = game.getWeekendLiveType(state.currentWeek, state.campaignWeeks);
    const title = liveType === "oneMan"
      ? "1stワンマンライブ"
      : liveType === "hosted" ? "主催ライブ" : "週末の対バンライブ";
    return `
      <section class="page${liveType === "weekend" ? " weekend-live-page" : ""}">
        ${pageHeader(title)}
        <div class="weekend-live-layout">
        <div class="weekend-live-notices">
        ${renderNotice()}
        ${liveType === "weekend" ? renderStatusAlerts() : `${renderConditionNotice()}${renderPromise()}`}
        ${renderPaidLeave()}
        <p class="lead">今週の平日予定を終えました。ライブへの参加または欠席を選んでください。</p>
        </div>
        ${renderLiveChoicePanel(liveType, title, false)}
        </div>
      </section>`;
  }

  function getLiveOutcomeParts(record) {
    const finishResult = `${record.finishUsed
      ? `<p>仕上げを${record.finishUsed}個使用：ライブ評価${showRelationshipDebugDetails() ? ` +${record.finishUsed}点` : "が上昇"}</p>`
      : ""}${record.finishExpired
        ? `<p>未使用の仕上げ${record.finishExpired}個はワンマン後に失効しました。</p>`
        : ""}`;
    const seasonOutcome = state.lastSeasonOutcome?.season === Math.ceil(record.week / game.SEASON_WEEKS)
      ? state.lastSeasonOutcome
      : null;
    const seasonGoalLabel = getSeasonGoalLabel(seasonOutcome);
    const seasonResult = record.seasonBonus
      ? `<div class="season-outcome-feedback is-achieved" role="status">
          <p><strong>シーズン課題達成</strong>：${seasonGoalLabel ? `「${escapeHtml(seasonGoalLabel)}」` : "課題名の記録なし"}</p>
          <p>目標に向けた積み重ねが、このライブの評価に${showRelationshipDebugDetails() ? `+${record.seasonBonus}点（最大100点）` : ""}反映されました。</p>
        </div>`
      : (["hosted", "oneMan"].includes(record.liveType)
        && state.lastSeasonOutcome?.season === Math.ceil(record.week / game.SEASON_WEEKS)
        && !state.lastSeasonOutcome.achieved)
        ? `<div class="season-outcome-feedback">
            <p><strong>シーズン課題未達成</strong>：${seasonGoalLabel ? `「${escapeHtml(seasonGoalLabel)}」` : "課題名の記録なし"}</p>
            <p>今回は評価への追加効果はありません。課題未達成による追加ペナルティはありません。</p>
          </div>` : "";
    const bondResult = record.bond
      ? `<p>${escapeHtml(storyData.characterLabels[record.bond.memberId])}との連携${showRelationshipDebugDetails() ? ` +${record.bond.bonus}` : "で評価が上昇"}（評価は最大100点）</p>
        <p>${escapeHtml(bondPerformances[record.bond.memberId])}</p>`
      : "";
    const challengeOutcome = game.getChallengeOutcome(record);
    const performanceFocusResult = record.performanceFocus
      ? `<p>演出の軸：${livePerformanceFocusLabels[record.performanceFocus]}${showRelationshipDebugDetails() ? `（ライブ評価${record.performanceFocusBonus > 0
        ? ` +${record.performanceFocusBonus}`
        : ` ${record.performanceFocusBonus}`}）` : ""}</p>`
      : "";
    const strategyResult = challengeOutcome
      ? `<p>方針：挑戦的な演出・${challengeOutcome.succeeded
        ? `成功（評価${challengeOutcome.target}点以上・獲得知名度${showRelationshipDebugDetails() ? "+4" : "が増加"}）`
        : record.liveType === "oneMan"
          ? `未達（評価${challengeOutcome.target}点未満・連携${showRelationshipDebugDetails() ? "-3" : "が低下"}、知名度減少なし）`
          : `未達（評価${challengeOutcome.target}点未満・連携${showRelationshipDebugDetails() ? "-3、獲得知名度-1" : "と獲得知名度が低下"}、最低0）`}</p>`
      : record.strategy === "steady" ? "<p>方針：安定重視</p>" : "";
    const recognitionGain = game.getLiveRecognitionGain(record);
    const details = `${finishResult}${seasonResult}${bondResult}${performanceFocusResult}${strategyResult}<p>知名度${showRelationshipDebugDetails() ? ` +${recognitionGain}` : recognitionGain > 0 ? "を獲得" : "の増加なし"}</p>`;
    const performanceFocusFeedback = record.performanceFocus
      ? `<p>${record.performanceFocus === "balanced"
        ? "複数の持ち味を生かす演出で、ステージを組み立てました。"
        : record.performanceFocusBonus > 0
          ? `${livePerformanceFocusLabels[record.performanceFocus]}演出が、グループの強みと噛み合いました。`
          : record.performanceFocusBonus < 0
            ? `${livePerformanceFocusLabels[record.performanceFocus]}演出を選びましたが、今回は他の持ち味がより光りました。`
            : `${livePerformanceFocusLabels[record.performanceFocus]}演出を選びました。今回は評価への補正はありませんでした。`}</p>`
      : "";
    if (record.liveType === "oneMan") {
      const audience = game.getOneManAudience(state.liveHistory);
      return {
        details,
        story: `${performanceFocusFeedback}<p>観客数：${audience.count.toLocaleString("ja-JP")}人</p>
          <p>${escapeHtml(audience.atmosphere)}</p>`,
      };
    }

    const guestId = record.lineup[1 + (record.week - 1) % (record.lineup.length - 1)];
    const guest = storyData.guestGroups[guestId];
    const conversation = storyData.guestLiveConversations[record.rank];
    return {
      details,
      story: `${performanceFocusFeedback}<p>${record.attended ? "ライブ後の交流" : "後日、メンバーから聞いたライブ後の交流"}</p>
        <p><strong>${escapeHtml(guest.name)}のメンバー：</strong>「${escapeHtml(conversation.guest)}」</p>
        <p><strong>${escapeHtml(storyData.groupName)}のメンバー：</strong>「${escapeHtml(conversation.group)}」</p>`,
    };
  }

  function renderLiveOutcome(record) {
    const { details, story } = getLiveOutcomeParts(record);
    return record.liveType === "oneMan" ? `${details}${story}`
      : `<div class="live-outcome">${details}${story}</div>`;
  }

  function renderLiveResult() {
    const record = state.liveHistory.at(-1);
    const { details, story } = getLiveOutcomeParts(record);
    return `
      <section class="page live-result-page">
        ${pageHeader(screenTitles.liveResult)}
        <div class="live-result-layout">
        <div class="live-result-overview">
        ${renderNotice()}
        ${renderConditionNotice()}
        <h2>${record.liveType === "oneMan" ? "1stワンマン" : record.liveType === "weekday" ? "平日ライブ" : record.liveType === "hosted" ? "主催ライブ" : "週末ライブ"}</h2>
        <p>${escapeHtml(game.getLiveDetails(record.week, record.liveType, state.campaignWeeks).venue)}・${record.rank} ${record.rating}点</p>
        <p>${record.attended ? "参加" : record.attendanceChoice === "work" ? "仕事のため欠席" : "休息のため欠席"}</p>
        <p>ライブ収入：${(record.liveIncome ?? 0).toLocaleString("ja-JP")}円</p>
        <p>所持金：${state.funds.toLocaleString("ja-JP")}円</p>
        <div class="live-outcome">${details}</div>
        </div>
        <div class="live-result-story live-outcome">${story}</div>
        <p class="live-result-total">現在の知名度：${game.getRecognition(state.liveHistory)}</p>
        <div class="page-actions live-result-actions">${button("continue-live-result", "続ける", "button button-primary")}</div>
        </div>
      </section>`;
  }

  function renderWeekSummary() {
    const actionList = state.weekActions.length > 0
      ? state.weekActions.map((action) => `
        <li><span>${escapeHtml(formatActionSummary(action.summary))}</span></li>`).join("")
      : "<li>記録された行動はありません。</li>";
    const liveRecords = state.liveHistory.filter((record) => record.week === state.currentWeek);
    const liveSummary = liveRecords.length > 0
      ? `<section class="live-summary">
          <h3>今週のライブ結果</h3>
          ${liveRecords.map((record) => `
            <article class="live-result">
              <strong>${record.liveType === "weekday"
          ? "平日ライブ"
          : record.liveType === "oneMan"
            ? "1stワンマン"
            : record.liveType === "hosted"
              ? "主催ライブ"
              : "週末ライブ"}</strong>
              <span>${escapeHtml(game.getLiveDetails(record.week, record.liveType, state.campaignWeeks).venue)}</span>
              <span>${record.attended ? "参加" : record.attendanceChoice === "work" ? "仕事" : "休息"}</span>
              <span>${record.rank}・${record.rating}点</span>
              <span>ライブ収入 ${(record.liveIncome ?? 0).toLocaleString("ja-JP")}円</span>
              ${renderLiveOutcome(record)}
            </article>`).join("")}
        </section>`
      : "";
    const finalWeek = state.currentWeek === state.campaignWeeks;
    return `
      <section class="page">
        ${pageHeader(screenTitles.weekSummary, "home")}
        ${renderNotice()}
        ${renderConditionNotice()}
        ${renderPromise()}
        <p class="eyebrow summary-week">WEEK ${String(state.currentWeek).padStart(2, "0")} / ${state.campaignWeeks}</p>
        <h2 class="summary-title">今週の行動</h2>
        <ul class="summary-list">${actionList}</ul>
        ${liveSummary}
        <div class="page-actions">
          ${button(
      finalWeek ? "finish-campaign" : "advance-week",
      finalWeek ? `${state.campaignWeeks}週間の進行を完了する` : "次の週へ",
      "button button-primary",
    )}
        </div>
      </section>`;
  }

  function renderCampaignComplete() {
    const ending = state.endingId ? game.getStoryEvent(state.endingId) : null;
    const summary = game.getCampaignSummary(state);
    const assessmentText = {
      strong: `4回の節目のうち${summary.successes}回で好評以上を得ました。積み重ねた成果が、次のステージを支えています。`,
      mixed: `4回の節目のうち${summary.successes}回で好評以上を得ました。成功も課題も、これからの糧になります。`,
      difficult: "節目のライブは思うようにいかないこともありました。その経験を次の一歩につなげていきます。",
      unknown: "節目ライブの一部は記録がないため、一年の成績は判定できません。",
    }[summary.assessment];
    const milestoneList = summary.milestones.map(({ week, record, outcome }, index) => {
      const liveLabel = record?.liveType === "oneMan" ? "1stワンマン"
        : record?.liveType === "hosted" ? "主催ライブ"
          : record ? "週末ライブ" : week === state.campaignWeeks ? "1stワンマン" : "節目ライブ";
      const liveResult = record
        ? `${record.rank} ${record.rating}点・${record.attended ? "参加" : record.attendanceChoice === "work" ? "仕事のため欠席" : "休息のため欠席"}`
        : "ライブ結果：記録なし";
      let challengeResult = "";
      if (state.campaignWeeks === game.MAX_WEEKS) {
        if (!outcome) {
          challengeResult = "課題：記録なし";
        } else {
          const goal = game.SEASON_CHALLENGES[index].goals.find((item) => item.id === outcome.goalId);
          challengeResult = `課題：${outcome.achieved ? "達成" : "未達成"}・${goal?.label ?? "課題名は記録なし"}`;
        }
      }
      return `<li><strong>第${week}週・${escapeHtml(liveLabel)}</strong><br>${escapeHtml(liveResult)}${challengeResult ? `<br>${escapeHtml(challengeResult)}` : ""}</li>`;
    }).join("");
    const relationshipList = game.CHARACTER_IDS.map((id) =>
      `<li class="relationship-summary-item"><strong>${escapeHtml(storyData.characterLabels[id])}</strong>${renderRelationshipMeter(state.affection[id], state.trust[id])}${summary.selectedRoute === id ? "<span>選択中の恋愛ルート</span>" : ""}</li>`).join("");
    const relationshipText = summary.selectedRoute && ["ending_romance", "ending_romance_low_live"].includes(state.endingId)
      ? `${storyData.characterLabels[summary.selectedRoute]}とは、ライブの結果だけでは揺らがない関係を育みました。`
      : state.endingId === "ending_friend"
        ? `${storyData.characterLabels[summary.bestMemberId]}とは、これからも信頼し合う友人として歩んでいきます。`
        : summary.memories.length
          ? "メンバーと交わした言葉や約束は、これからの活動にも残っています。"
          : "メンバーとの関係を、これからも少しずつ築いていきます。";
    const memories = summary.memories.length
      ? `<ul class="summary-list">${summary.memories.map((memory) => `<li>第${memory.week}週・${escapeHtml(storyData.characterLabels[memory.memberId])}「${escapeHtml(memory.title)}」${memory.choiceText ? `<br>選択：${escapeHtml(memory.choiceText)}` : ""}</li>`).join("")}</ul>`
      : "<p>個別イベントの記録はありません。</p>";
    const growth = (value) => `${value}（開始時 ${summary.skills.initial}${showRelationshipDebugDetails() ? `、${value >= summary.skills.initial ? "+" : ""}${value - summary.skills.initial}` : ""}）`;
    const growthText = summary.skills.vocal > summary.skills.initial && summary.skills.dance > summary.skills.initial
      ? "歌唱とダンスの両方を磨いてきました。"
      : summary.skills.vocal > summary.skills.initial ? "歌唱を磨いてきました。"
        : summary.skills.dance > summary.skills.initial ? "ダンスを磨いてきました。"
          : "これからの活動で、自分らしい表現を探していきます。";
    const finalChallengeAssessment = summary.finalChallenge
      ? `<section class="history-section" aria-labelledby="final-challenge-assessment">
          <h2 id="final-challenge-assessment">エンディングの追加評価：ワンマンの挑戦</h2>
          <p>挑戦的な演出：${summary.finalChallenge.succeeded
        ? `成功（評価${summary.milestones.at(-1).record.rating}点／成功ライン${summary.finalChallenge.target}点）。演出を最後まで決め、一年の締めくくりを彩りました。`
        : `未達（評価${summary.milestones.at(-1).record.rating}点／成功ライン${summary.finalChallenge.target}点）。演出には課題が残りましたが、ワンマンをやり遂げた経験も一年の成果として残ります。`}</p>
        </section>`
      : "";
    return `
      <section class="page campaign-complete">
        ${pageHeader(screenTitles.campaignComplete, "home")}
        ${renderNotice()}
        <p class="eyebrow">WEEK ${state.campaignWeeks} COMPLETE</p>
        <h2 class="summary-title">${escapeHtml(ending?.title ?? `${state.campaignWeeks}週間の活動を終えました`)}</h2>
        <p class="lead">${escapeHtml(ending?.resultSummary ?? "ワンマンライブまでの活動を完了しました。")}</p>
        ${finalChallengeAssessment}
        <section class="history-section" aria-labelledby="campaign-reflection">
          <h2 id="campaign-reflection">活動の振り返り</h2>
          <p>${escapeHtml(assessmentText)}</p>
          <h3>4回の節目ライブ</h3>
          <ol class="summary-list">${milestoneList}</ol>
          <h3>メンバーとの関係</h3>
          <p>${escapeHtml(relationshipText)}</p>
          ${renderRelationshipLegend()}
          <p>信頼が最も高いメンバー：${escapeHtml(storyData.characterLabels[summary.bestMemberId])}（同値の場合は表示順）</p>
          <ul class="summary-list">${relationshipList}</ul>
          <h3>メンバーとの思い出</h3>
          ${memories}
          <h3>歌唱とダンスの成長</h3>
          <p>${growthText}</p>
          <ul class="summary-list"><li>歌唱力：${growth(summary.skills.vocal)}</li><li>ダンス力：${growth(summary.skills.dance)}</li></ul>
        </section>
        <div class="page-actions">
          ${button("home", "ホームへ戻る")}
          ${button("title", "タイトルへ")}
        </div>
      </section>`;
  }

  function renderStoryVisual(storyEvent, line, lineIndex) {
    const backgroundId = resolveStoryBackground(storyEvent, line);
    const portrait = resolveStoryPortraitAt(storyEvent, lineIndex);
    if (!backgroundId && !portrait) return "";

    const background = backgroundId
      ? `<img class="story-background" src="${BACKGROUND_PATHS[backgroundId]}" alt="" draggable="false">`
      : "";
    const portraitMarkup = portrait
      ? `<img class="story-portrait story-portrait-${portrait.characterId}" src="${PORTRAIT_PATHS[portrait.characterId][portrait.expression]}" alt="" draggable="false" data-portrait-character="${portrait.characterId}">`
      : "";
    return `<div class="story-visual" aria-hidden="true">
      ${background}
      ${portraitMarkup}
    </div>`;
  }

  function renderStory() {
    if (!state.currentEventId) {
      return `
        <section class="page">
          ${pageHeader(screenTitles.story)}
          ${renderNotice()}
          <p class="lead">これまでに読んだイベントを確認できます。</p>
          ${state.backlog.length
          ? `<ol class="backlog-list">
                ${[...state.backlog].reverse().map((entry) => `
                  <li class="backlog-entry">
                    <h2>${escapeHtml(formatStoryTitle(entry.week, entry.title))}</h2>
                    ${entry.lines.map((line) => `
                      <p><strong>${escapeHtml(speakerName(line.speaker))}</strong> ${escapeHtml(line.text)}</p>`).join("")}
                    ${entry.choiceText ? `<p class="backlog-choice">選択：${escapeHtml(entry.choiceText)}</p>` : ""}
                  </li>`).join("")}
              </ol>`
          : '<p class="placeholder-banner">まだ読んだイベントはありません。</p>'}
        </section>`;
    }

    const storyEvent = game.getStoryEvent(state.currentEventId);
    const line = storyEvent.lines[state.eventLineIndex];
    const seasonReflection = storyEvent.seasonReflection && state.eventLineIndex === 0
      ? renderSeasonReflection()
      : "";
    const isLastLine = state.eventLineIndex === storyEvent.lines.length - 1;
    const choicePanel = pendingChoiceId
      ? `<div class="story-confirmation" role="group" aria-label="選択の確認">
          <p>恋愛の気持ちを伝えますか？ 相手の返事によって恋愛ルートが確定します。</p>
          ${button("confirm-story-choice", "この選択を確定する", "button button-primary")}
          ${button("cancel-story-choice", "戻る", "button button-secondary")}
        </div>`
      : isLastLine && game.getStoryChoices(state).length > 0
        ? `<div class="story-choices" role="group" aria-label="選択肢">
            ${game.getStoryChoices(state).map((choice) => `
              <button class="button button-secondary" type="button" data-action="choose-story-option"
                data-choice="${escapeHtml(choice.id)}">${escapeHtml(choice.text)}${choice.effects?.nextWeekPracticeBonus ? `（次週の最初の練習効果${showRelationshipDebugDetails() ? `+${game.PRACTICE_BONUS}` : "が上昇"}）` : ""}${choice.effects?.createPromise && state.jobType === game.JOB_TYPES.OFFICE && game.hasWeekdayLive(state.currentWeek + 1, state.campaignWeeks) ? `（来週は平日ライブがあるため、約束には有給が必要です。残り${state.paidLeaveRemaining}日）` : ""}</button>`).join("")}
          </div>`
        : isLastLine
          ? button("complete-story-event", "続きを読む", "button button-primary")
          : button("next-story-line", "次へ", "button button-primary");
    return `
      <section class="page story-page">
        ${pageHeader(screenTitles.story)}
        ${renderNotice()}
        <div class="story-stage">
          ${renderStoryVisual(storyEvent, line, state.eventLineIndex)}
          ${notice ? `<div class="story-dialogue story-notice-dialogue">
            <p class="story-speaker">お知らせ</p>
            <p class="story-text" role="alert">${escapeHtml(notice)}</p>
            ${button("dismiss-notice", "次へ", "button button-primary")}
          </div>` : ""}
          <div class="story-dialogue">
            <p class="eyebrow">${escapeHtml(formatStoryTitle(state.currentWeek, storyEvent.title))}</p>
            ${seasonReflection}
            <p class="story-speaker">${escapeHtml(speakerName(line.speaker))}</p>
            <p class="story-text">${escapeHtml(line.text)}</p>
            ${isLastLine && storyEvent.conditions?.routeRetryReady && state.selectedRoute === null
        ? renderRomanceDebugHint(storyEvent.characterId)
        : ""}
            ${choicePanel}
          </div>
        </div>
      </section>`;
  }

  function renderSeasonReflection() {
    const previousSeason = Math.ceil(state.currentWeek / game.SEASON_WEEKS) - 1;
    const outcome = state.lastSeasonOutcome?.season === previousSeason
      ? state.lastSeasonOutcome
      : null;
    const goalLabel = getSeasonGoalLabel(outcome);
    const result = outcome
      ? `前シーズンの課題${goalLabel ? `「${escapeHtml(goalLabel)}」` : "（課題名の記録なし）"}は${outcome.achieved ? "達成しました" : "達成できませんでした"}。`
      : "前シーズンの課題結果は記録されていません。";
    const continuation = outcome?.achieved
      ? "みんなで積み重ねた準備を、次の目標につなげていきましょう。"
      : "ここまで取り組んだ経験を、次の目標につなげていきましょう。";
    return `<aside class="season-reflection" aria-label="前シーズンの課題結果">
      <strong>前シーズンの成果</strong>
      <p>${result}${continuation}</p>
    </aside>`;
  }

  function speakerName(speaker) {
    if (speaker === "manager") return storyData.managerName;
    if (speaker === "player") return "あなた";
    if (speaker === "narrator") return "語り";
    return storyData.characterLabels[speaker] ?? "語り";
  }

  function getMemberNotebookDetails(member) {
    const memberEvents = state.backlog.filter((entry) =>
      storyData.events.find((event) => event.id === entry.eventId)?.characterId === member.id);
    const recentEvent = memberEvents.at(-1);
    const memoryCount = memberEvents.filter((entry) => {
      const event = storyData.events.find((candidate) => candidate.id === entry.eventId);
      return event?.trigger === "action" && ["individual", "route", "concern"].includes(event.type);
    }).length;
    const nextMilestone = Math.min(100, (Math.floor(member.affection / 20) + 1) * 20);
    const milestoneProgress = member.affection >= 100 ? 100 : (member.affection % 20) * 5;
    const promise = state.pendingPromise?.characterId === member.id
      ? state.pendingPromise
      : null;
    const pastPromiseStatus = state.flags.filter((flag) =>
      flag === `promise_fulfilled_${member.id}` || flag === `promise_missed_${member.id}`).at(-1);
    const promiseText = promise
      ? promise.status === "pending"
        ? `第${promise.dueWeek}週に約束`
        : promise.status === "notified"
          ? `第${promise.dueWeek}週の約束・連絡済み`
          : promise.status === "fulfilled"
            ? "最近の約束を守りました"
            : "最近の約束に行けませんでした"
      : pastPromiseStatus === `promise_fulfilled_${member.id}`
        ? "最近の約束を守りました"
        : pastPromiseStatus === `promise_missed_${member.id}`
          ? "最近の約束に行けませんでした"
          : "約束はこれから";

    return {
      recentText: recentEvent ? `第${recentEvent.week}週・${recentEvent.title}` : "まだ新しい出来事はありません",
      memoryCount,
      nextMilestone,
      milestoneProgress,
      promiseText,
    };
  }

  function renderNotebook() {
    const members = storyData.members.map((member) => ({
      ...member,
      affection: state.affection[member.id],
      trust: state.trust[member.id],
    }));
    const coPerformedGuestGroupIds = new Set(
      state.liveHistory.flatMap((record) => record.lineup.filter((id) => id in storyData.guestGroups)),
    );
    const coPerformedGuestGroups = Object.entries(storyData.guestGroups)
      .filter(([id]) => coPerformedGuestGroupIds.has(id));
    const markup = `
      <section class="page">
        ${pageHeader(screenTitles.notebook)}
        ${renderNotice()}
        <p class="lead">正規メンバーとの関係。交流の結果がここに反映されます。</p>
        ${renderRelationshipLegend()}
        <div class="member-list">
          ${members.map((member) => {
      const detail = MEMBER_CARD_DETAILS[member.id];
      const notebookDetails = getMemberNotebookDetails(member);
      const routeLabel = state.selectedRoute === member.id
        ? "恋愛ルート"
        : state.flags.includes(`friendship_path_${member.id}`)
          ? "友情ルート"
          : "交流中";
      return `
            <article class="member-card member-card-${detail.theme}">
              <div class="member-avatar avatar-${member.color}" aria-hidden="true">${escapeHtml(member.nickname.slice(0, 1))}<span class="member-emblem">${detail.emblem}</span></div>
              <div class="member-info">
                <div class="member-name-row">
                  <h2>${escapeHtml(member.label)}</h2>
                  <span class="member-route">${routeLabel}</span>
                </div>
                <div class="member-tags">${detail.tags.map((tag) => `<span>${tag}</span>`).join("")}</div>
                <p class="member-role">${escapeHtml(member.role)}</p>
                <p>${escapeHtml(member.profile)}</p>
                <div class="member-stats">
                  <span>親密度</span>
                  ${renderRelationshipMeter(member.affection, member.trust, member.id)}
                </div>
                ${!showRelationshipDebugDetails() ? "" : `
                <div class="member-milestone">
                  <span>${member.affection >= 100
            ? "親密度の節目をすべて達成"
            : `次のハートまであと${notebookDetails.nextMilestone - member.affection}`}</span>
                  <span class="member-milestone-track" role="progressbar" aria-label="次の親密度の節目までの進み具合" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${notebookDetails.milestoneProgress}">
                    <i style="width:${notebookDetails.milestoneProgress}%"></i>
                    <em>次の親密度まで</em>
                  </span>
                </div>
                `}
                <dl class="member-card-details">
                  <div><dt>最近の出来事</dt><dd>${escapeHtml(notebookDetails.recentText)}</dd></div>
                  <div><dt>約束</dt><dd>${escapeHtml(notebookDetails.promiseText)}</dd></div>
                  <div><dt>思い出</dt><dd>${notebookDetails.memoryCount}件</dd></div>
                </dl>
                ${state.selectedRoute === null && !state.flags.includes(`route_decided_${member.id}`)
          ? renderRomanceDebugHint(member.id)
          : ""}
              </div>
            </article>`;
    }).join("")}
        </div>
        ${state.activeConcerns.length
        ? `<p class="placeholder-banner">相談中：${state.activeConcerns.map((concernId) => {
          const member = storyData.members.find((candidate) => concernId === `${candidate.id}_concern`);
          return escapeHtml(member ? `${member.label}の悩み` : concernId);
        }).join("、")}</p>`
        : ""}
        <details class="history-section notebook-disclosure">
          <summary><h2>読了したストーリー</h2></summary>
          ${state.readEventIds.length
        ? `<ol class="history-list">
                ${[...state.readEventIds].reverse().map((eventId) => `
                  <li><span>${escapeHtml(game.getStoryEvent(eventId).title)}</span><strong>既読</strong></li>`).join("")}
              </ol>`
        : '<p class="placeholder-banner">読了したイベントはありません。</p>'}
        </details>
        <section class="history-section group-profile">
          <details class="notebook-disclosure">
            <summary><h3>これまでに出演した共演グループ</h3></summary>
          ${coPerformedGuestGroups.length
        ? `<div class="guest-profile-list">
            ${coPerformedGuestGroups.map(([, group]) => `
              <article>
                <strong>${escapeHtml(group.name)}</strong>
                <span>${escapeHtml(group.genre)}</span>
                <p>${escapeHtml(group.profile)}</p>
              </article>`).join("")}
          </div>`
        : '<p class="placeholder-banner">共演したグループはまだありません。</p>'}
          </details>
        </section>
        ${renderLiveHistory()}
      </section>`;
    relationshipSparkleIds.clear();
    return markup;
  }

  function renderLiveHistory() {
    if (state.liveHistory.length === 0) {
      return "";
    }

    return `
      <details class="history-section notebook-disclosure">
        <summary><h2>ライブ履歴</h2></summary>
        <ol class="history-list">
          ${[...state.liveHistory].reverse().slice(0, 5).map((record) => `
            <li>
              <span>第${record.week}週・${record.liveType === "weekday"
        ? "平日ライブ"
        : record.liveType === "oneMan"
          ? "1stワンマン"
          : record.liveType === "hosted"
            ? "主催ライブ"
            : "週末ライブ"}・${escapeHtml(game.getLiveDetails(record.week, record.liveType, state.campaignWeeks).venue)}</span>
              <strong>${record.rank} ${record.rating}点</strong>
              <span>${record.attended ? "参加" : record.attendanceChoice === "work" ? "仕事" : "休息"}</span>
            </li>`).join("")}
        </ol>
      </details>`;
  }

  function renderSaveSlot(slot, label, auto = false) {
    const result = inspectSave(slot);
    const save = result.data;
    const hasCurrentState = state !== null;
    const saveDescription = result.error
      ? `読込エラー: ${escapeHtml(result.error)}`
      : save
        ? `第${save.state.currentWeek}週 / ${save.state.campaignWeeks}週・${save.state.jobType === game.JOB_TYPES.PART_TIME ? "アルバイト" : "会社員"}・${new Date(save.savedAt).toLocaleString("ja-JP")}`
        : "データはありません";

    return `
      <article class="save-slot">
        <div>
          <strong>${label}</strong>
          <p>${saveDescription}</p>
        </div>
        <div class="save-actions">
          ${auto ? "" : button("save-slot", "保存", "button button-secondary", !hasCurrentState)}
          ${button(
      "load-slot",
      "ロード",
      "button button-secondary",
      !save,
    )}
        </div>
        <span class="sr-only">${slot}</span>
      </article>`;
  }

  function renderSaves() {
    return `
      <section class="page">
        ${pageHeader(screenTitles.saves)}
        ${renderNotice()}
        <p class="lead">進行状況はこのブラウザー内に保存されます。</p>
        <div class="save-list">
          ${renderSaveSlot("auto", "オートセーブ", true)}
          ${renderSaveSlot("choice", "重要な選択前", true)}
          ${[1, 2, 3].map((slot) => renderSaveSlot(String(slot), `セーブ ${slot}`)).join("")}
        </div>
        <p class="small-note">オートセーブは進行に応じて更新されます。「重要な選択前」は恋愛の選択確定時に更新され、通常のオートセーブでは上書きされません。</p>
      </section>`;
  }

  const renderers = {
    title: renderTitle,
    intro0: renderIntro0,
    intro1: renderIntro1,
    prologue: renderPrologue,
    job: renderJobSelect,
    home: renderHome,
    schedule: renderSchedule,
    story: renderStory,
    notebook: renderNotebook,
    saves: renderSaves,
    weekSummary: renderWeekSummary,
    liveResult: renderLiveResult,
    campaignComplete: renderCampaignComplete,
    weekendLive: renderWeekendLive,
  };

  function render() {
    const displayWeek = state?.currentWeek
      ?? (screen === "title" ? inspectSave("auto").data?.state.currentWeek : null)
      ?? 1;
    if (root.document.body) {
      root.document.body.dataset.season = getSeasonTheme(displayWeek).key;
    }
    app.innerHTML = renderers[screen]();
    const heading = app.querySelector("h1");
    if (heading) {
      heading.focus({ preventScroll: true });
    }
  }

  function goTo(nextScreen) {
    if (nextScreen !== "story") pendingChoiceId = null;
    screen = nextScreen;
    render();
  }

  function resumeGame(slot) {
    const loadedState = game.loadGame(slot);
    if (!loadedState) {
      notice = "再開できるセーブデータがありません。";
      render();
      return;
    }

    state = loadedState;
    persistAutosave("セーブデータを読み込みました。");
    const nextScreen = state.campaignFinished
      ? "campaignComplete"
      : state.currentEventId
        ? "story"
        : state.seasonChallenge?.goalId === null
          ? "home"
          : state.usedActionSlots < state.weeklyActionSlots
            ? "home"
            : state.weekendLiveResolved
              ? "weekSummary"
              : "weekendLive";
    goTo(nextScreen);
  }

  app.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target.closest("[data-action]") : null;
    if (!target || target.hasAttribute("disabled")) {
      return;
    }

    try {
      switch (target.dataset.action) {
        case "new-game":
          pendingJob = game.JOB_TYPES.PART_TIME;
          goTo("intro0");
          break;
        case "intro0":
        case "intro1":
        case "prologue":
        case "job":
          goTo(target.dataset.action);
          break;
        case "choose-job":
          pendingJob = target.dataset.job;
          render();
          break;
        case "start-game":
          beginNewGame();
          break;
        case "continue-game":
          resumeGame("auto");
          break;
        case "title":
          goTo("title");
          break;
        case "home":
          goTo(state ? "home" : "title");
          break;
        case "choose-season-goal":
          setGameState(game.chooseSeasonGoal(state, target.dataset.goal));
          persistAutosave();
          render();
          break;
        case "notify-promise":
          setGameState(game.notifyPromise(state));
          persistAutosave("会えないことを事前に連絡しました。");
          render();
          break;
        case "use-paid-leave":
          setGameState(game.usePaidLeave(state));
          persistAutosave(`有給を1日使い、今週の行動枠が${showRelationshipDebugDetails() ? "1枠" : ""}増えました。`);
          goTo(state.seasonChallenge?.goalId === null ? "home" : "schedule");
          break;
        case "schedule":
          goTo(state.usedActionSlots >= state.weeklyActionSlots
            ? state.weekendLiveResolved ? "weekSummary" : "weekendLive"
            : "schedule");
          break;
        case "select-schedule-action":
          for (const item of app.querySelectorAll(".schedule-menu [data-type]")) {
            item.setAttribute("aria-pressed", String(item.dataset.type === target.dataset.type));
          }
          for (const card of app.querySelectorAll(".action-card[data-schedule-type]")) {
            card.classList.toggle("is-selected", card.dataset.scheduleType === target.dataset.type);
          }
          app.querySelector(".schedule-content").scrollTop = 0;
          break;
        case "weekend-live":
          goTo(state.usedActionSlots === state.weeklyActionSlots && !state.weekendLiveResolved
            ? "weekendLive"
            : state.weekendLiveResolved ? "weekSummary" : "schedule");
          break;
        case "perform-action": {
          const selectedCharacter = app.querySelector("#spend-time-character")?.value;
          const type = target.dataset.type;
          const characterId = type === "spendTime" ? selectedCharacter : null;
          const variant = game.ACTION_VARIANTS[type]
            ? target.closest(".action-card").querySelector(`input[name="variant-${type}"]:checked`)?.value
            : undefined;
          if (game.ACTION_VARIANTS[type] && !variant) {
            throw new Error("行動の方法を選択してください。");
          }
          const actionState = game.performAction(state, type, { characterId, variant });
          const completedAction = actionState.weekActions[actionState.weekActions.length - 1];
          setGameState(game.triggerStoryEvent(actionState, "action", type, { characterId, variant }));
          persistAutosave(formatActionSummary(completedAction.summary));
          goTo(state.currentEventId
            ? "story"
            : state.usedActionSlots >= state.weeklyActionSlots ? "weekendLive" : "schedule");
          break;
        }
        case "resolve-weekday-live":
          setGameState(game.resolveWeekdayLive(state, target.dataset.choice));
          setGameState(game.triggerStoryEvent(state, "live", "weekday"));
          persistAutosave();
          goTo("liveResult");
          break;
        case "resolve-weekend-live": {
          const strategy = app.querySelector('input[name="live-strategy"]:checked')?.value;
          const finishUse = Number(app.querySelector('select[name="finish-use"]')?.value ?? 0);
          const performanceFocus = app.querySelector('input[name="live-performance-focus"]:checked')?.value;
          setGameState(game.resolveWeekendLive(state, target.dataset.choice, strategy, finishUse, performanceFocus));
          const record = state.liveHistory[state.liveHistory.length - 1];
          setGameState(game.triggerStoryEvent(state, "live", record.liveType));
          persistAutosave();
          goTo("liveResult");
          break;
        }
        case "continue-live-result":
          goTo(state.currentEventId
            ? "story"
            : state.weekendLiveResolved
              ? "weekSummary"
              : state.usedActionSlots >= state.weeklyActionSlots ? "weekendLive" : "schedule");
          break;
        case "week-summary":
          goTo("weekSummary");
          break;
        case "campaign-complete":
          goTo("campaignComplete");
          break;
        case "advance-week":
          setGameState(game.advanceWeek(state));
          setGameState(game.triggerStoryEvent(state, "weekStart"));
          persistAutosave();
          goTo(state.currentEventId ? "story" : "home");
          break;
        case "finish-campaign":
          setGameState(game.beginEnding(state));
          persistAutosave();
          goTo("story");
          break;
        case "next-story-line":
          setGameState(game.advanceStoryLine(state));
          persistAutosave();
          render();
          break;
        case "choose-story-option": {
          const storyEvent = game.getStoryEvent(state.currentEventId);
          const choice = storyEvent.choices.find((candidate) => candidate.id === target.dataset.choice);
          if (choice?.routeResponse === "romance") {
            pendingChoiceId = choice.id;
            render();
          } else {
            setGameState(game.chooseStoryOption(state, target.dataset.choice));
            persistAutosave();
            goTo(state.currentEventId ? "story" : "home");
          }
          break;
        }
        case "confirm-story-choice": {
          let warning = null;
          try {
            game.saveGame("choice", state);
          } catch (error) {
            warning = `選択前の保存に失敗しました: ${errorMessage(error)} 今回の選択前には復元できません。保存枠に以前のデータが残っている場合があります。`;
          }
          setGameState(game.chooseStoryOption(state, pendingChoiceId));
          pendingChoiceId = null;
          persistAutosave(warning);
          goTo(state.currentEventId ? "story" : "home");
          break;
        }
        case "cancel-story-choice":
          pendingChoiceId = null;
          render();
          break;
        case "complete-story-event":
          setGameState(game.completeStoryEvent(state));
          persistAutosave();
          goTo(state.currentEventId ? "story" : state.campaignFinished ? "campaignComplete" : "home");
          break;
        case "story":
        case "notebook":
        case "saves":
          goTo(target.dataset.action);
          break;
        case "save-slot":
          game.saveGame(target.closest(".save-slot").querySelector(".sr-only").textContent, state);
          notice = "セーブしました。";
          goTo("saves");
          break;
        case "load-slot":
          resumeGame(target.closest(".save-slot").querySelector(".sr-only").textContent);
          break;
        case "dismiss-notice":
          notice = null;
          render();
          break;
        default:
          break;
      }
    } catch (error) {
      notice = errorMessage(error);
      render();
    }
  });

  app.addEventListener("error", (event) => {
    if (!(event.target instanceof HTMLImageElement)) return;
    const visual = event.target.closest(".story-visual");
    if (!visual) return;
    if (event.target.classList.contains("story-background")) {
      console.warn("ストーリー背景画像を読み込めませんでした:", event.target.src);
      if (event.target.getAttribute("src") !== BACKGROUND_PATHS.unset) {
        event.target.src = BACKGROUND_PATHS.unset;
      }
    } else if (event.target.classList.contains("story-portrait")) {
      const characterId = event.target.dataset.portraitCharacter;
      console.warn("キャラクター立ち絵を読み込めませんでした:", event.target.src);
      if (characterId && PORTRAIT_PATHS[characterId]) {
        const normalPath = PORTRAIT_PATHS[characterId].normal;
        if (event.target.getAttribute("src") !== normalPath) {
          event.target.src = normalPath;
        }
      }
    }
  }, true);

  render();
})(globalThis);
