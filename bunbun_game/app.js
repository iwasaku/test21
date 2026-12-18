(function startApp(root) {
  "use strict";

  const app = document.querySelector("#app");
  const game = root.GameModel;
  const storyData = root.StoryEvents;
  const compactHomeMedia = root.matchMedia?.("(orientation: landscape) and (max-width: 1000px) and (max-height: 500px)");
  let state = null;
  let screen = "title";
  let pendingJob = game.JOB_TYPES.PART_TIME;
  let pendingChoiceId = null;
  let notice = null;

  const screenTitles = {
    title: "転生したらサポートメンバーだった私、ステージの上でも恋をしていいですか？",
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
    member_a: "莉子と息を合わせ、歌声を重ねた。",
    member_b: "紗雪が仕立てた衣裳で、息の合ったステージを披露した。",
    member_c: "ひなたと一緒に客席を盛り上げた。",
  };
  const {
    backgroundPaths: BACKGROUND_PATHS,
    portraitPaths: PORTRAIT_PATHS,
    resolveStoryBackground,
    resolveStoryPortraitAt,
  } = storyData;

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    })[character]);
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
      return `<p class="placeholder-banner" role="status">来週の最初の練習効果+${game.PRACTICE_BONUS}。使わなければ週末で終了します。</p>`;
    }
    return `<p class="placeholder-banner" role="status">今週の最初の練習効果+${game.PRACTICE_BONUS}。${state.illnessActive ? "療養中は練習できません。" : ""}使わなければ週末で終了します。</p>`;
  }

  function renderPromise() {
    const promise = state.pendingPromise;
    if (!promise) return "";
    const member = escapeHtml(storyData.characterLabels[promise.characterId]);
    if (promise.status !== "pending") {
      const description = {
        fulfilled: "約束を守りました。",
        notified: "会えないことを事前に連絡しました。",
        missed: "約束の期限を過ぎました（信頼-2）。",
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
    return `<div class="placeholder-banner" role="status"><strong>${member}との約束：${due}</strong>
      <p>期限の週に「メンバーとの時間」で相手を選ぶと約束を守れます。通常の交流効果に加えて信頼+3。無料・カフェ・プレゼントのいずれも対象です。</p>
      <p>今週の自由な行動枠：${remaining}。期限の週末ライブまでに会えない場合、事前連絡なしでは信頼-2。</p>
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
      <p>有給：残り${state.paidLeaveRemaining}日。1日使うと今週の行動枠が1枠増えます（週1日まで）。${reason}</p>
      ${reason || state.currentEventId ? "" : button("use-paid-leave", "有給を1日使う（行動枠+1）")}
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
    return `<details class="status-alerts"${compactHomeMedia?.matches ? "" : " open"}>
      <summary>${escapeHtml(summary)} <span>詳細</span></summary>
      ${conditionNotice}${promiseNotice}
    </details>`;
  }

  function seasonRequirementUnit(key) {
    return key === "members" ? "人" : key === "restOnlyWeeks" || key === "attendOnlyWeeks" ? "週" : "回";
  }

  function renderSeasonChallenge(status) {
    if (!status) return "";
    const previous = state.lastSeasonOutcome?.season === status.season - 1
      ? `<p>前シーズンの課題：${state.lastSeasonOutcome.achieved ? "達成" : "未達成"}</p>`
      : "";
    const content = status.goal
      ? `<p><strong>${escapeHtml(status.goal.label)}</strong>：${status.complete ? "達成" : "進行中"}</p>
        <ul>${status.requirements.map((item) => `<li>${escapeHtml(item.label)}：${Math.min(item.count, item.target)} / ${item.target}${seasonRequirementUnit(item.key)}</li>`).join("")}</ul>`
      : `<p>行動を始める前に、今シーズンの課題を選んでください。選択後の変更はできません。</p>
        <div class="season-goals">${status.goals.map((goal) => `<button class="button button-secondary" type="button" data-action="choose-season-goal" data-goal="${escapeHtml(goal.id)}">
          <strong>${escapeHtml(goal.label)}</strong><span>${goal.requirements.map((item) => `${escapeHtml(item.label)} ${item.target}${seasonRequirementUnit(item.key)}`).join("・")}</span>
        </button>`).join("")}</div>`;
    return `<section class="season-challenge" aria-label="シーズン課題">
      <h2>第${status.season}シーズン：${escapeHtml(status.title)}</h2>
      ${previous}${content}
      ${status.rulesVersion === 1 ? "<p class=\"small-note\">このシーズンは旧条件で進行中です。次のシーズンから新条件になります。</p>" : ""}
      ${status.season === 3 && status.rulesVersion === 2 ? "<p class=\"small-note\">休息のみの週：行動で休息し、通常ライブに参加しない週。参加のみの週：通常ライブに参加し、行動で休息しない週。平日ライブも対象です。週末ライブ後に確定しますが、第39週は節目ライブの選択前に判定します。</p>" : ""}
      <p class="small-note">節目ライブの選択前までに達成すると評価+${game.SEASON_BONUS}（最大100点）。未達成のペナルティはありません。ライブ自体への参加は、そのライブの課題達成には数えません。</p>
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
    state = game.startCurrentWeek(game.createInitialGameState(pendingJob));
    state = game.triggerStoryEvent(state, "weekStart");
    persistAutosave();
    goTo(state.currentEventId ? "story" : "home");
  }

  function renderTitle() {
    const autoSave = inspectSave("auto");

    return `
      <section class="title-screen">
        <div class="title-mark" aria-hidden="true">L</div>
        <p class="eyebrow">A LOVE & IDOL STORY</p>
        <h1 tabindex="-1">転生したら<br>サポートメンバーだった私、<br><span>ステージの上でも<br>恋をしていいですか？</span></h1>
        <p class="title-copy">1stワンマンのステージまで、あと52週間。</p>
        <div class="title-actions">
          ${button("new-game", "はじめる", "button button-primary")}
          ${button("continue-game", "つづきから", "button button-secondary", !autoSave.data)}
          ${button("saves", "セーブデータ", "button button-secondary")}
        </div>
        <p class="small-note">仕事とアイドル活動を両立し、1stワンマンのステージを目指しましょう。</p>
        ${autoSave.error
        ? `<p class="storage-error" role="alert">オートセーブを確認できません: ${escapeHtml(autoSave.error)}</p>`
        : ""}
        ${renderNotice()}
      </section>`;
  }

  function renderPrologue() {
    return `
      <section class="page prologue-page">
        ${pageHeader(screenTitles.prologue, "title")}
        <article class="social-post" aria-label="公式SNSの投稿">
          <p class="social-post-account"><strong>${escapeHtml(storyData.groupName)} 公式</strong><br><span>@lumiere_official</span></p>
          <p>【お知らせ】</p>
          <p>12月31日、1stワンマンライブを開催します！</p>
          <p>会場：渋谷WWW<br>一年の最後に、皆さんと最高のステージを作れますように。</p>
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
            <span>シフトを選んで働く。仕事のたびに3,000円を得ます。</span>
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
    const detailsOpen = compactHomeMedia?.matches ? "" : " open";
    return `
      <section class="page home-page">
        ${pageHeader(screenTitles.home, "title")}
          <div class="home-main">
          <div class="home-overview">
          ${renderNotice()}
          ${alerts.length ? `<details class="home-alert-details"${detailsOpen}>
            <summary>${escapeHtml(alerts.join("・"))} <span>詳細</span></summary>
            ${renderConditionNotice()}
            ${renderPracticeBonus()}
            ${renderPromise()}
          </details>` : ""}
          ${seasonStatus ? `<details class="home-challenge"${detailsOpen}>
            <summary>${escapeHtml(seasonSummary)} <span>詳細</span></summary>
            ${renderSeasonChallenge(seasonStatus)}
          </details>` : ""}
        <div class="week-banner">
          <div>
            <p class="eyebrow">WEEK ${String(state.currentWeek).padStart(2, "0")} / ${state.campaignWeeks}</p>
            <h2>1stワンマンライブへ向けて</h2>
          </div>
          <span class="week-badge">仕事：${jobLabel}</span>
        </div>
        <div class="stat-grid" aria-label="現在の状態">
          <article class="stat-card">
            <span>コンディション</span>
            <strong>${state.condition}<small> / 100</small></strong>
          </article>
          <article class="stat-card">
            <span>グループ連携</span>
            <strong>${state.groupSynergy}<small> / 100</small></strong>
          </article>
          <article class="stat-card">
            <span>歌唱力</span>
            <strong>${state.vocalSkill}<small> / 100</small></strong>
          </article>
          <article class="stat-card">
            <span>ダンス力</span>
            <strong>${state.danceSkill}<small> / 100</small></strong>
          </article>
          <article class="stat-card">
            <span>所持金</span>
            <strong>${state.funds.toLocaleString("ja-JP")}<small> 円</small></strong>
          </article>
          <article class="stat-card">
            <span>グループの知名度</span>
            <strong>${game.getRecognition(state.liveHistory)}</strong>
          </article>
          <article class="stat-card">
            <span>平日の行動</span>
            <strong>${actionsRemaining}<small> / ${state.weeklyActionSlots} 枠</small></strong>
          </article>
        </div>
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
        <p class="small-note home-help">行動枠を使い切ると週の結果を確認して次週へ進めます。</p>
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
          ? "アルバイトをして3,000円を得る"
          : "会社員は固定給のため選択できません",
        disabled: !canAct || weekdayLivePending || state.illnessActive || state.jobType !== game.JOB_TYPES.PART_TIME,
      },
      {
        type: "practice",
        title: "練習",
        description: "グループ連携か、歌唱・ダンスの個人スキルを伸ばす",
        disabled: !canAct || weekdayLivePending || state.illnessActive,
      },
      {
        type: "rest",
        title: "休息",
        description: "休息の方法を選ぶ",
        disabled: !canAct || weekdayLivePending || state.illnessActive,
      },
      {
        type: "spendTime",
        title: "メンバーとの時間",
        description: "相手と過ごし方を選ぶ",
        disabled: !canAct || weekdayLivePending || state.illnessActive,
      },
      {
        type: "consult",
        title: "相談",
        description: state.activeConcerns.length > 0
          ? "発生中の悩みについて相談する"
          : "現在、相談できる悩みはありません",
        disabled: !canAct || weekdayLivePending || state.illnessActive || state.activeConcerns.length === 0,
      },
    ];
    const memberOptions = storyData.members.map((member) => `
      <option value="${member.id}">${escapeHtml(member.label)}（${escapeHtml(member.nickname)}）</option>`).join("");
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
                ${action.disabled ? `<p class="schedule-disabled-reason">${!canAct ? "今週の行動枠を使い切りました。"
            : weekdayLivePending ? "先に平日ライブの参加方法を選んでください。"
              : state.illnessActive ? "療養中は行動できません。"
                : action.type === "work" ? "会社員は固定給のため選択できません。"
                  : "現在、相談できる悩みはありません。"}</p>` : ""}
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
                      : `残金 ${(state.funds - variant.cost).toLocaleString("ja-JP")}円`;
                    return `<label class="action-variant">
                        <input type="radio" name="variant-${action.type}" value="${id}"
                          ${id === "standard" ? "checked" : ""}${action.disabled || shortfall > 0 ? " disabled" : ""}>
                        <span><strong>${variant.label}</strong>・${price}・${variant.description}<br><small>${balance}</small></span>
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
        : storyData.guestGroups[groupId].label);
    const liveDetails = game.getLiveDetails(state.currentWeek, liveType, state.campaignWeeks);
    const actionName = liveType === "weekday" ? "resolve-weekday-live" : "resolve-weekend-live";
    const seasonStatus = liveType === "hosted" || liveType === "oneMan" ? game.getSeasonStatus(state) : null;
    const challengeTarget = game.getChallengeTarget(state.currentWeek);
    return `
      <section class="live-panel" aria-labelledby="${liveType}-live-heading">
        <div class="live-info">
        <p class="eyebrow">${usesActionSlot ? "WEEKDAY SPECIAL" : "LIVE EVENT"}</p>
        <h2 id="${liveType}-live-heading">${title}</h2>
        <p class="live-location">${escapeHtml(liveDetails.dateLabel)}・${escapeHtml(liveDetails.venue)}</p>
        ${seasonStatus ? `<p>シーズン課題：${seasonStatus.complete ? `達成（ライブ評価+${game.SEASON_BONUS}）` : "未達成（追加効果なし）"}</p>` : ""}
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
        ${liveType === "hosted" || liveType === "oneMan" ? `
          <fieldset class="action-variants">
            <legend>ライブの方針（欠席時もグループに適用）</legend>
            <label class="action-variant">
              <input type="radio" name="live-strategy" value="steady" checked>
              <span><strong>安定重視</strong>：追加効果なし</span>
            </label>
            <label class="action-variant">
              <input type="radio" name="live-strategy" value="challenge">
              <span><strong>挑戦的な演出</strong>：ライブ評価${challengeTarget}点以上で成功し、獲得知名度+4。未達なら${liveType === "oneMan"
        ? "連携-3（知名度の減少なし）。"
        : "連携-3、獲得知名度-1（いずれも最低0）。"}</span>
            </label>
            ${liveType === "oneMan" ? '<p class="small-note">観客数は公演前の知名度で決まります。</p>' : ""}
          </fieldset>` : ""}
        <div class="live-choices">
            <button class="button button-primary" type="button" data-action="${actionName}" data-choice="attend"${state.illnessActive ? " disabled" : ""}>ライブに参加する${liveType === "weekend" ? `<span class="live-choice-effect">${state.illnessActive ? "療養中は参加できません" : "体調-10・収入500〜2,000円"}</span>` : ""}</button>
            <button class="button button-secondary" type="button" data-action="${actionName}" data-choice="work"${state.illnessActive ? " disabled" : ""}>仕事をする${liveType === "weekend" ? `<span class="live-choice-effect">${state.illnessActive ? "療養中は仕事できません" : state.jobType === game.JOB_TYPES.PART_TIME ? "収入3,000円・ライブ収入なし" : "追加収入・ライブ収入なし"}</span>` : ""}</button>
            <button class="button button-secondary" type="button" data-action="${actionName}" data-choice="rest">${state.illnessActive ? "療養のため休む" : "休息する"}${liveType === "weekend" ? '<span class="live-choice-effect">体調+15・ライブ収入なし</span>' : ""}</button>
        </div>
        <p class="small-note">${state.illnessActive
        ? "今週の行動枠は休養として処理済みです。ライブ収入はありません。"
        : `${state.jobType === game.JOB_TYPES.PART_TIME
          ? "ライブを休んで仕事をすると3,000円を得ます。"
          : "ライブを休んで仕事を選んでも追加収入はありません。"}
            ${liveType === "oneMan" ? "参加するとライブ収入2,000円を得ます。" : "参加すると評価に応じてライブ収入500〜2,000円を得ます。"}
            欠席時のライブ収入はありません。参加するとコンディション-10、休息すると+15です.`}</p>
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
    const seasonResult = record.seasonBonus
      ? `<p>シーズン課題達成：ライブ評価 +${record.seasonBonus}（最大100点）</p>`
      : (["hosted", "oneMan"].includes(record.liveType)
        && state.lastSeasonOutcome?.season === Math.ceil(record.week / game.SEASON_WEEKS)
        && !state.lastSeasonOutcome.achieved)
        ? "<p>シーズン課題：未達成（追加効果なし）</p>" : "";
    const bondResult = record.bond
      ? `<p>${escapeHtml(storyData.characterLabels[record.bond.memberId])}との連携 +${record.bond.bonus}（評価は最大100点）</p>
        <p>${escapeHtml(bondPerformances[record.bond.memberId])}</p>`
      : "";
    const challengeOutcome = game.getChallengeOutcome(record);
    const strategyResult = challengeOutcome
      ? `<p>方針：挑戦的な演出・${challengeOutcome.succeeded
        ? `成功（評価${challengeOutcome.target}点以上・獲得知名度+4）`
        : record.liveType === "oneMan"
          ? `未達（評価${challengeOutcome.target}点未満・連携-3、知名度減少なし）`
          : `未達（評価${challengeOutcome.target}点未満・連携-3、獲得知名度-1、最低0）`}</p>`
      : record.strategy === "steady" ? "<p>方針：安定重視</p>" : "";
    const details = `${seasonResult}${bondResult}${strategyResult}<p>知名度 +${game.getLiveRecognitionGain(record)}</p>`;
    if (record.liveType === "oneMan") {
      const audience = game.getOneManAudience(state.liveHistory);
      return {
        details,
        story: `<p>観客数：${audience.count.toLocaleString("ja-JP")}人</p>
          <p>${escapeHtml(audience.atmosphere)}</p>`,
      };
    }

    const guestId = record.lineup[1 + (record.week - 1) % (record.lineup.length - 1)];
    const guest = storyData.guestGroups[guestId];
    const conversation = storyData.guestLiveConversations[record.rank];
    return {
      details,
      story: `<p>${record.attended ? "ライブ後の交流" : "後日、メンバーから聞いたライブ後の交流"}</p>
        <p><strong>${escapeHtml(guest.label)}のメンバー：</strong>「${escapeHtml(conversation.guest)}」</p>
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
        <li><span>${escapeHtml(action.summary)}</span></li>`).join("")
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
      `<li><strong>${escapeHtml(storyData.characterLabels[id])}</strong>：親密度 ${state.affection[id]}・信頼 ${state.trust[id]}${summary.selectedRoute === id ? "・選択中の恋愛ルート" : ""}</li>`).join("");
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
    const growth = (value) => `${value}（開始時 ${summary.skills.initial}、${value >= summary.skills.initial ? "+" : ""}${value - summary.skills.initial}）`;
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
                    <h2>第${entry.week}週・${escapeHtml(entry.title)}</h2>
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
                data-choice="${escapeHtml(choice.id)}">${escapeHtml(choice.text)}${choice.effects?.nextWeekPracticeBonus ? `（次週の最初の練習効果+${game.PRACTICE_BONUS}）` : ""}${choice.effects?.createPromise && state.jobType === game.JOB_TYPES.OFFICE && game.hasWeekdayLive(state.currentWeek + 1, state.campaignWeeks) ? `（来週は平日ライブがあるため、約束には有給が必要です。残り${state.paidLeaveRemaining}日）` : ""}</button>`).join("")}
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
            <p class="eyebrow">第${state.currentWeek}週・${escapeHtml(storyEvent.title)}</p>
            <p class="story-speaker">${escapeHtml(speakerName(line.speaker))}</p>
            <p class="story-text">${escapeHtml(line.text)}</p>
            ${isLastLine && storyEvent.conditions?.routeRetryReady && state.selectedRoute === null
        ? `<p class="small-note">恋愛の返事の目安：親密度${game.ROMANCE_AFFECTION_MIN}以上・信頼${game.ROMANCE_TRUST_MIN}以上。現在：親密度${state.affection[storyEvent.characterId]}・信頼${state.trust[storyEvent.characterId]}。条件に足りなくても気持ちは伝えられます。</p>`
        : ""}
            ${choicePanel}
          </div>
        </div>
      </section>`;
  }

  function speakerName(speaker) {
    if (speaker === "manager") return storyData.managerName;
    if (speaker === "player") return "あなた";
    if (speaker === "narrator") return "語り";
    return storyData.characterLabels[speaker] ?? "語り";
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
    return `
      <section class="page">
        ${pageHeader(screenTitles.notebook)}
        ${renderNotice()}
        <p class="lead">正規メンバーとの関係。交流の結果がここに反映されます。</p>
        <div class="member-list">
          ${members.map((member) => `
            <article class="member-card">
              <div class="member-avatar avatar-${member.color}" aria-hidden="true">${escapeHtml(member.nickname.slice(0, 1))}</div>
              <div class="member-info">
                <h2>${escapeHtml(member.label)}</h2>
                <p class="member-role">${escapeHtml(member.role)}</p>
                <p>${escapeHtml(member.profile)}</p>
                <div class="member-stats">
                  <span>親密度 <strong>${member.affection}</strong></span>
                  <span>信頼 <strong>${member.trust}</strong></span>
                  <span>関係 <strong>${state.selectedRoute === member.id
        ? "恋愛ルート"
        : state.flags.includes(`friendship_path_${member.id}`)
          ? "友情ルート"
          : "交流中"}</strong></span>
                </div>
                ${state.selectedRoute === null && !state.flags.includes(`route_decided_${member.id}`)
        ? `<p class="small-note">恋愛の返事の目安：親密度${game.ROMANCE_AFFECTION_MIN}以上・信頼${game.ROMANCE_TRUST_MIN}以上</p>`
        : ""}
              </div>
            </article>`).join("")}
        </div>
        ${state.activeConcerns.length
        ? `<p class="placeholder-banner">相談中：${state.activeConcerns.map((concernId) => {
          const member = storyData.members.find((candidate) => concernId === `${candidate.id}_concern`);
          return escapeHtml(member ? `${member.label}の悩み` : concernId);
        }).join("、")}</p>`
        : ""}
        <section class="history-section">
          <h2>読了したストーリー</h2>
          ${state.readEventIds.length
        ? `<ol class="history-list">
                ${[...state.readEventIds].reverse().map((eventId) => `
                  <li><span>${escapeHtml(game.getStoryEvent(eventId).title)}</span><strong>既読</strong></li>`).join("")}
              </ol>`
        : '<p class="placeholder-banner">読了したイベントはありません。</p>'}
        </section>
        <section class="history-section group-profile">
          <h2>${escapeHtml(storyData.groupName)}について</h2>
          <p>正規メンバー3人にサポートメンバーのあなたが加わった、4人組の女性アイドルグループ。</p>
          <p>運営スタッフ：${escapeHtml(storyData.managerName)}（恋愛ルート対象外）</p>
          <h3>これまでに出演した共演グループ</h3>
          ${coPerformedGuestGroups.length
        ? `<div class="guest-profile-list">
            ${coPerformedGuestGroups.map(([, group]) => `
              <article>
                <strong>${escapeHtml(group.label)}</strong>
                <span>${escapeHtml(group.genre)}</span>
                <p>${escapeHtml(group.profile)}</p>
              </article>`).join("")}
          </div>`
        : '<p class="placeholder-banner">共演したグループはまだありません。</p>'}
        </section>
        ${renderLiveHistory()}
      </section>`;
  }

  function renderLiveHistory() {
    if (state.liveHistory.length === 0) {
      return "";
    }

    return `
      <section class="history-section">
        <h2>ライブ履歴</h2>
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
      </section>`;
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
          goTo("prologue");
          break;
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
          state = game.chooseSeasonGoal(state, target.dataset.goal);
          persistAutosave("シーズン課題を選びました。");
          render();
          break;
        case "notify-promise":
          state = game.notifyPromise(state);
          persistAutosave("会えないことを事前に連絡しました。");
          render();
          break;
        case "use-paid-leave":
          state = game.usePaidLeave(state);
          persistAutosave("有給を1日使い、今週の行動枠が1枠増えました。");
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
          state = game.performAction(state, type, { characterId, variant });
          const completedAction = state.weekActions[state.weekActions.length - 1];
          state = game.triggerStoryEvent(state, "action", type, { characterId, variant });
          persistAutosave(completedAction.summary);
          goTo(state.currentEventId
            ? "story"
            : state.usedActionSlots >= state.weeklyActionSlots ? "weekendLive" : "schedule");
          break;
        }
        case "resolve-weekday-live":
          state = game.resolveWeekdayLive(state, target.dataset.choice);
          state = game.triggerStoryEvent(state, "live", "weekday");
          persistAutosave();
          goTo("liveResult");
          break;
        case "resolve-weekend-live": {
          const strategy = app.querySelector('input[name="live-strategy"]:checked')?.value;
          state = game.resolveWeekendLive(state, target.dataset.choice, strategy);
          const record = state.liveHistory[state.liveHistory.length - 1];
          state = game.triggerStoryEvent(state, "live", record.liveType);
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
          state = game.advanceWeek(state);
          state = game.triggerStoryEvent(state, "weekStart");
          persistAutosave(`第${state.currentWeek}週を開始しました。`);
          goTo(state.currentEventId ? "story" : "home");
          break;
        case "finish-campaign":
          state = game.beginEnding(state);
          persistAutosave();
          goTo("story");
          break;
        case "next-story-line":
          state = game.advanceStoryLine(state);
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
            state = game.chooseStoryOption(state, target.dataset.choice);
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
          state = game.chooseStoryOption(state, pendingChoiceId);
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
          state = game.completeStoryEvent(state);
          persistAutosave();
          goTo(state.campaignFinished ? "campaignComplete" : "home");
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

  compactHomeMedia?.addEventListener("change", (event) => {
    for (const details of app.querySelectorAll(".home-alert-details, .home-challenge, .status-alerts")) {
      details.open = !event.matches;
    }
  });

  render();
})(globalThis);
