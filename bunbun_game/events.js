(function exposeStoryEvents(root) {
  "use strict";

  const events = [];
  const weekdayLiveWeeks = Object.freeze([6, 12, 19, 25, 32, 38, 45, 51]);
  const annualSources = [
    {
      id: "common_opening",
      type: "common",
      mandatory: true,
      priority: 100,
      trigger: "weekStart",
      week: 1,
      backgroundId: "office",
      title: "サポートメンバーとして",
      lines: [
        { speaker: "manager", text: "12月31日の1stワンマンまで、あと1年だ。無理をしすぎず、4人でステージを作っていこう。" },
        { speaker: "player", text: "このグループで、自分にできることを見つけたい。" },
      ],
      choices: [
        {
          id: "together",
          text: "4人でステージを作りたい",
          effects: {
            trustAll: 2,
            groupSynergy: 3,
            addFlags: ["opening_promise"],
          },
        },
        {
          id: "steady",
          text: "まずは自分のペースをつかみたい",
          effects: {
            condition: 5,
            addFlags: ["opening_promise"],
          },
        },
      ],
    },
    {
      id: "common_midpoint",
      type: "common",
      mandatory: true,
      priority: 80,
      trigger: "weekStart",
      week: 6,
      backgroundId: "office",
      title: "折り返しのミーティング",
      lines: [
        { speaker: "manager", text: "活動も折り返しだ。仕事や休息も含めて、無理のない予定になっているか確認しよう。" },
        { speaker: "player", text: "1stワンマンのステージが、少しずつ現実になってきた。" },
      ],
      choices: [
        {
          id: "share",
          text: "今の気持ちをみんなに話す",
          effects: {
            trustAll: 3,
            groupSynergy: 3,
            addFlags: ["midpoint_shared"],
          },
        },
        {
          id: "listen",
          text: "まずはみんなの話を聞く",
          effects: {
            trustAll: 5,
            addFlags: ["midpoint_listened"],
          },
        },
      ],
    },
  ];

  const members = [
    {
      id: "member_a",
      label: "ムラタ・ヒナギク",
      nickname: "ムラタ",
      trait: "自信家",
      role: "リーダー・ボーカル・作詞担当",
      profile: "ショートカットの王子様系。少しナルシストだが、自分だけでなく仲間も輝かせたいと思っている。",
      color: "green",
      introBackgroundId: "station",
      introText: "帰り道、ムラタは鏡に映るショートカットを整えこちらを振り向いた。",
      introReply: "「今日の私もなかなか素敵でしょ？ あなたの声と重なったら、もっと輝けると思うんだ」",
      concernText: "「ステージでは最高の私でいたい。でも、格好よく見せようとして、みんなに頼れなくなることがあるんだ」",
      concernReply: "「そう感じているんだね。今は答えを急がず、もう少し聞かせて」",
      promiseFulfilledText: "「格好悪いところを見せたくなくて、一人で抱えてたんだ。話を聞いてくれてありがとう」",
      concernChoices: [
        {
          id: "listen",
          text: "答えを出さず、ムラタの話を最後まで聞く",
          response: "「最後まで聞いてくれてありがとう。あなたの前では、格好をつけなくてもいいんだね」",
          effects: { affection: 2, trust: 14 },
        },
        {
          id: "reassure",
          text: "リーダーでなくても、ここでは頼っていいと伝える",
          response: "「ふふ、そう言われると心強いな。たまにはあなたに頼ってみようかな」",
          effects: { affection: 4, trust: 12 },
        },
        {
          id: "share_load",
          text: "仕事を一つ引き受け、一緒に段取りを考える",
          response: "「ありがとう。あなたと分担すれば、みんなをもっと輝かせる準備ができそうだ」",
          effects: { affection: 3, trust: 10, groupSynergy: 2 },
        },
      ],
      romanceText: "「誰より輝いていたい私が、あなたの前では飾らない自分も見せたくなる。特別な気持ちなのかな」",
      romanceYes: "「私も同じ気持ちだよ。これからは、あなたの隣で一緒に輝きたい」",
      romanceNotYet: "「伝えてくれてありがとう。大切な気持ちだからこそ、今はまだ自分の答えを探したいな」",
      routeFriendship: "「うん、大切な友人として、これからも一緒に支え合っていこう」",
      routeLater: "「急いで決めなくていいよ。あなたの気持ちがまとまるまで待ってる」",
      romanceReply: "「あなたといるときの自分も、ステージに立つ自分も、どちらも大切にしたい」",
      romanceMidyear: {
        backgroundId: "cafe",
        title: "二人の時間の作り方",
        lines: [
          { speaker: "narrator", text: "折り返しのライブを終えた夜、ムラタと二人でカフェに立ち寄った。" },
          { speaker: "member_a", text: "「最近、練習の話をしているうちに時間が過ぎちゃうね。恋人として過ごす時間も、ちゃんと作りたいな」" },
          { speaker: "player", text: "「忙しいときも、二人で相談しながら時間を作っていこう」" },
          { speaker: "member_a", text: "「うん。完璧な予定じゃなくても、あなたと決めた時間なら大切にできるよ」" },
        ],
        choiceText: "これからも二人で時間の作り方を考える",
      },
      romanceFuture: {
        backgroundId: "studio",
        title: "ワンマンの先の約束",
        lines: [
          { speaker: "narrator", text: "1stワンマンに向けた準備の合間、ムラタは歌詞ノートの最後のページを開いた。" },
          { speaker: "member_a", text: "「この一年、仲間とあなたに支えられてここまで来られた。ワンマンの先に何があるかは、まだ決めきれてないけど」" },
          { speaker: "player", text: "「ライブが終わったら、これからのことを二人で話そう」" },
          { speaker: "member_a", text: "「そうだね。私らしい答えを急いで出すより、あなたと一緒に考えていきたい」" },
        ],
        choiceText: "ワンマンの先も一緒に考えると約束する",
      },
      friendshipText: "「あなたには、格好悪いところも見せられる。そんな仲間がいるのは心強いね」",
      friendshipReply: "「私もあなたを支えるよ。リーダーとしてじゃなく、友人として」",
    },
    {
      id: "member_b",
      label: "フカミ・アスミ",
      nickname: "アスミ",
      trait: "落ち着いた",
      role: "衣裳デザイン・製作担当",
      profile: "黒髪ロングでモード系の装い。物静かで観察力があり、仲間の小さな変化によく気づく。",
      color: "purple",
      introBackgroundId: "studio",
      introText: "アスミは衣裳のスケッチを広げ、あなたの動きを見ながら袖の形を描き直した。",
      introReply: "「少し動きにくそうだったから。気になるところがあったら遠慮なく言ってね」",
      concernText: "「衣裳を考えていると、私の好みをみんなに押しつけていないか不安になることがあるの」",
      concernReply: "「そこが気になっているんだね。アスミがどう感じているか、聞かせてほしいな」",
      promiseFulfilledText: "「衣裳のこと、すぐには言葉にできなくて。待ってくれたから、自分の不安を少し話せたよ。ありがとう」",
      concernChoices: [
        {
          id: "listen",
          text: "すぐに結論を出さず、アスミが気づいたことを聞く",
          response: "「待っていてくれてありがとう。みんなの表情を見て、不安になったことを話せたよ」",
          effects: { affection: 2, trust: 14 },
        },
        {
          id: "check_in",
          text: "みんながどう感じたか、一緒に確かめようと誘う",
          response: "「うん。一人で想像するより、みんなに聞いてみたい。一緒なら勇気が出るよ」",
          effects: { affection: 3, trust: 12, groupSynergy: 1 },
        },
        {
          id: "make_space",
          text: "一人ひとりの希望を聞きながら衣裳を考える時間を提案する",
          response: "「それなら、それぞれの好きなものを衣裳に込められるね。ぜひ一緒に考えたいな」",
          effects: { affection: 3, trust: 10, groupSynergy: 2 },
        },
      ],
      romanceText: "「言葉にするのは得意じゃないけど、あなたの衣裳を考える時間が特別になっているの」",
      romanceYes: "「私も、あなたを特別に思ってる。一緒にこれからのことを考えていきたい」",
      romanceNotYet: "「気持ちを伝えてくれてありがとう。今はまだ、私の気持ちをもう少し確かめたいの」",
      routeFriendship: "「うん。友人として、これからも私たちのペースで支え合えたら嬉しい」",
      routeLater: "「急がなくて大丈夫。言葉が見つかるまで、ゆっくり考えてね」",
      romanceReply: "「同じ景色を見ながら、これからのことも少しずつ話していきたい」",
      romanceMidyear: {
        backgroundId: "cafe",
        title: "二人の時間の作り方",
        lines: [
          { speaker: "narrator", text: "衣裳の作業を終えたアスミと、静かなカフェで向かい合った。" },
          { speaker: "member_b", text: "「衣裳や練習の相談をしていると、二人きりでも仕事の話ばかりになってしまうね」" },
          { speaker: "player", text: "「仕事のことも、二人のことも、どちらもゆっくり話せる時間を作ろう」" },
          { speaker: "member_b", text: "「ありがとう。あなたといる時間を、活動のためだけじゃなく大切にしたいの」" },
        ],
        choiceText: "二人で過ごす時間も大切にすると伝える",
      },
      romanceFuture: {
        backgroundId: "studio",
        title: "ワンマンの先の約束",
        lines: [
          { speaker: "narrator", text: "ワンマン用の衣裳を整えながら、アスミは新しいスケッチをそっと見せた。" },
          { speaker: "member_b", text: "「この一年で、みんなの衣裳も私たちの関係も少しずつ形になったね。来年のことは、まだ白紙だけど」" },
          { speaker: "player", text: "「次のページも、一緒に考えていこう」" },
          { speaker: "member_b", text: "「うん。あなたとなら、まだ決まっていない未来を考えるのも楽しみ」" },
        ],
        choiceText: "来年のことも一緒に考えると約束する",
      },
      friendshipText: "「あなたは急かさずに待ってくれるね。その静かな優しさに何度も助けられたよ」",
      friendshipReply: "「これからも言葉が見つかるまで待つよ。私たちらしい距離でいよう」",
    },
    {
      id: "member_c",
      label: "モナ・ミダレ",
      nickname: "ミダレ",
      trait: "明るくお茶目",
      role: "ムードメーカー・PV担当",
      profile: "プレイヤーとは高校時代からの友達。明るく、色っぽい冗談も言うムードメーカーで、お酒が好き。",
      color: "pink",
      introBackgroundId: "street",
      introText: "高校時代からの友達のミダレは、ライブ告知用の写真を選びながら、あなたにもお気に入りを尋ねた。",
      introReply: "「昔から知ってるあなたに選んでもらえると安心するな。この写真、ちょっと色っぽい？ そんなに見つめられたら、私までドキドキしちゃうよ」",
      concernText: "「みんなを明るくしたいのに、私が落ち込んでいたら心配かけちゃうよね」",
      concernReply: "「みんなのことを考えてるんだね。今日は無理に明るくしなくていいよ」",
      promiseFulfilledText: "「本当は私も、誰かに大丈夫って言ってほしかったんだ。約束して、話を聞いてくれてありがとう」",
      concernChoices: [
        {
          id: "ask_feelings",
          text: "元気づける前に、今どんな気持ちか聞く",
          response: "「実はちょっと寂しかったんだ。ちゃんと聞いてくれて、ありがとう」",
          effects: { affection: 3, trust: 14 },
        },
        {
          id: "stay_beside",
          text: "明るく振る舞わなくていい、ここにいると伝える",
          response: "「そばにいてくれるんだね。無理に笑わなくてもいいって、ほっとしたよ」",
          effects: { affection: 4, trust: 12 },
        },
        {
          id: "share_attention",
          text: "今日はミダレが頼る番にしようと伝え、手伝いを申し出る",
          response: "「じゃあ、今日は甘えちゃおうかな。告知の準備、一緒にやってくれる？」",
          effects: { affection: 2, trust: 10, groupSynergy: 2 },
        },
      ],
      romanceText: "「あなたに会う日は、いつもよりおしゃれしたくなるの。ねえ、ちょっとはドキッとしてくれた？」",
      romanceYes: "「私もあなたが好き！ これからは、恋人として一緒に歩いていきたいな」",
      romanceNotYet: "「話してくれてありがとう。すごく嬉しいけど、今はまだ答えを出せないんだ」",
      routeFriendship: "「うん！ 大切な友だちとして、これからもいろんな話をしようね」",
      routeLater: "「もちろん、ゆっくり考えてね。私はいつでも話を聞くよ」",
      romanceReply: "「帰り道が終わらなければいいのにって思うくらい、あなたといる時間が好き」",
      romanceMidyear: {
        backgroundId: "cafe",
        title: "二人の時間の作り方",
        lines: [
          { speaker: "narrator", text: "ライブ告知の作業を終えたミダレと、カフェで一息ついた。" },
          { speaker: "member_c", text: "「みんなを笑顔にすることばかり考えてたけど、恋人のあなたには私の本音も話したいな」" },
          { speaker: "player", text: "「二人で過ごすときは、ミダレ自身の気持ちも聞かせて」" },
          { speaker: "member_c", text: "「うん。昔からの私たちも大好きだけど、今の二人で作る時間も楽しみ！」" },
        ],
        choiceText: "これからもお互いの気持ちを話そうと伝える",
      },
      romanceFuture: {
        backgroundId: "street",
        title: "ワンマンの先の約束",
        lines: [
          { speaker: "narrator", text: "ワンマンの準備を終えた帰り道、ミダレはライブ告知の写真を見返していた。" },
          { speaker: "member_c", text: "「高校の頃から、嬉しいことはあなたに一番に見せてきたよね。来年も、その先も、隣にいてくれたら嬉しいな」" },
          { speaker: "player", text: "「これからも、嬉しいことも不安なことも一緒に話そう」" },
          { speaker: "member_c", text: "「約束ね！ 今の私たちで、次の一年も一緒に楽しもう」" },
        ],
        choiceText: "次の一年も一緒に歩くと約束する",
      },
      friendshipText: "「楽しいことも不安なことも、あなたには最初に話したくなるんだ」",
      friendshipReply: "「これからも一番に話せる友だちでいよう。嬉しいことは一緒に喜ぼうね」",
    },
  ];

  const weeklyStories = [
    {
      week: 2,
      member: "member_b",
      backgroundId: "studio",
      title: "最初のフォーメーション",
      lines: [
        "新しいフォーメーションの練習中、アスミはサポートの衣裳の裾が動きにくそうなことに気づいた。",
        "「衣裳は少し直しておくね。動きは焦らず、一緒に合わせよう」",
      ],
      choices: [
        { id: "trust", text: "意見を聞きながら丁寧に合わせる", effects: { trust: 5, groupSynergy: 2 } },
        { id: "practice", text: "自主練習を増やして追いつく", effects: { affection: 2, groupSynergy: 4, condition: -3, nextWeekPracticeBonus: true } },
      ],
    },
    {
      week: 4,
      member: "member_a",
      backgroundId: "studio",
      title: "リーダーのノート",
      lines: [
        "ムラタのノートには、歌割りだけでなくメンバーそれぞれの得意なことが書き込まれていた。",
        "「最高の私の隣には、最高の仲間がいてほしいからね。……でも、頼るのは少し苦手かも」",
      ],
      choices: [
        { id: "share_load", text: "任せてもらえることを一つ引き受ける", effects: { trust: 5, groupSynergy: 3 } },
        { id: "encourage_leader", text: "頼ってくれるのも嬉しいと伝える", effects: { affection: 3, trust: 4 } },
      ],
    },
    {
      week: 5,
      member: "member_b",
      backgroundId: "riverside",
      title: "帰り道のプレイリスト",
      lines: [
        "アスミが練習後にイヤホンを片方差し出した。手元のスケッチには、次のライブの衣裳が描かれている。",
        "「この曲を聴きながら、みんなに似合う衣裳を考えていたの。あなたはどんなところが好き？」",
      ],
      choices: [
        { id: "exchange", text: "お互いの好きな曲を交換する", effects: { affection: 4, trust: 3 } },
        { id: "analyze", text: "曲の表現について話し合う", effects: { trust: 5, groupSynergy: 2 } },
      ],
    },
    {
      week: 7,
      member: "member_a",
      backgroundId: "stage",
      title: "声を重ねる",
      lines: [
        "平日ライブのリハーサルで、ムラタはサポートのコーラスを何度も確かめた。",
        "「私の歌はもちろん最高だけど、あなたの声が重なるともっと素敵だ。本番も隣で歌ってほしい」",
      ],
      choices: [
        { id: "promise_sing", text: "本番も4人で歌うと約束する", effects: { trust: 5, groupSynergy: 3, addFlags: ["week7_vocal_promise"] } },
        { id: "listen_to_voice", text: "ムラタの歌を聴き、コーラスの入り方を一緒に考える", effects: { trust: 2, groupSynergy: 2 } },
        {
          id: "work_on_voice",
          text: "歌唱力を生かしてコーラスを提案する",
          requirements: { vocalSkillMin: 50 },
          effects: { affection: 2, groupSynergy: 4, vocalSkill: 2, condition: -3 },
        },
      ],
    },
    {
      week: 8,
      member: "member_c",
      backgroundId: "cafe",
      title: "届いたメッセージ",
      lines: [
        "カフェでミダレが見せてくれたのは、ライブの感想と「また会いに行きます」という短いメッセージだった。高校時代からの友達であるあなたには、最初に知らせたかったらしい。",
        "「忙しい仕事のあとに来てくれたんだって。高校の頃から、嬉しいことはまずあなたに話したくなるんだ」",
      ],
      choices: [
        { id: "thank_audience", text: "次のライブで感謝を伝えよう", effects: { trust: 4, groupSynergy: 2, addFlags: ["week8_audience_thanks"] } },
        { id: "save_message", text: "その言葉をみんなで大切にしよう", effects: { affection: 4, trust: 3 } },
      ],
    },
    {
      week: 9,
      member: "member_b",
      backgroundId: "studio",
      title: "衣裳に込めた気持ち",
      lines: [
        "アスミはスタジオで新しい衣裳を広げ、4人それぞれの個性と、お揃いの飾りを縫い込んだ。",
        "「サポートとして加わったあなたも、もうグループの一人。そう伝わる衣裳にしたかった」",
      ],
      choices: [
        { id: "thank_choreo", text: "自分の居場所を作ってくれたことに礼を言う", effects: { affection: 4, trust: 4 } },
        { id: "rehearse_choreo", text: "衣裳を着て、全員で動きを合わせる時間を作る", effects: { trust: 3, groupSynergy: 4, condition: -2 } },
      ],
    },
    {
      week: 10,
      member: "member_c",
      backgroundId: "office",
      title: "ワンマンのセットリスト",
      lines: [
        "ミダレは1stワンマンライブのセットリスト案を抱え、どの曲で締めくくるか悩んでいた。高校時代から友達のあなたにも意見を聞きたいようだ。",
        "「最後の曲は、ここまで一緒に過ごしたみんなの顔が浮かぶ曲にしたいな。昔から私を知ってるあなたなら、どんな曲を思い浮かべる？」",
      ],
      choices: [
        { id: "choose_classic", text: "グループの原点になった曲を選ぶ", effects: { trust: 4, groupSynergy: 3 } },
        { id: "choose_new", text: "4人の今を表す新しい曲を選ぶ", effects: { affection: 3, trust: 3, groupSynergy: 2 } },
      ],
    },
    {
      week: 12,
      member: "member_b",
      backgroundId: "backstage",
      title: "開演前の合図",
      lines: [
        "開演直前、アスミはいつものように4人の手を重ねた。",
        "「練習した時間も、迷った時間も、全部持っていこう。ステージの上では一人じゃないから」",
      ],
      choices: [
        { id: "hands_in", text: "みんなの手を強く握り返す", effects: { trustAll: 3, groupSynergy: 4, addFlags: ["one_man_together"] } },
        { id: "deep_breath", text: "一緒に深呼吸をして笑い合う", effects: { affection: 2, condition: 5 } },
      ],
    },
  ];

  for (const story of weeklyStories) {
    annualSources.push({
      id: `week_${story.week}_story`,
      type: "common",
      mandatory: true,
      priority: 90,
      trigger: "weekStart",
      week: story.week,
      characterId: story.member,
      backgroundId: story.backgroundId,
      title: story.title,
      lines: [
        { speaker: story.member, text: story.lines[0] },
        { speaker: story.member, text: story.lines[1] },
      ],
      choices: story.choices,
    });
  }

  const practiceActionScene = {
    id: "practice_action_scene",
    type: "common",
    priority: 1,
    repeatable: true,
    trigger: "action",
    triggerAction: "practice",
    backgroundId: "studio",
    title: "練習を終えて",
    lines: [
      { speaker: "narrator", text: "汗をぬぐいながら、今日の練習を振り返る。" },
      { speaker: "player", text: "少しずつでも、ステージに近づいている。" },
    ],
    choices: [],
  };

  events.push(
    {
      id: "work_action_scene",
      type: "common",
      priority: 1,
      repeatable: true,
      trigger: "action",
      triggerAction: "work",
      backgroundId: "part-time",
      title: "仕事のあとに",
      lines: [
        { speaker: "narrator", text: "今日のシフトを終え、約束どおりの収入を受け取った。" },
        { speaker: "player", text: "この収入を活動にも役立てていこう。" },
      ],
      choices: [],
    },
    practiceActionScene,
    ...["vocal", "vocalLesson"].map((variant) => ({
      ...practiceActionScene,
      id: `practice_${variant}_action_scene`,
      priority: 2,
      triggerVariant: variant,
      backgroundId: "voice_training",
    })),
    {
      id: "rest_action_scene",
      type: "common",
      priority: 1,
      repeatable: true,
      trigger: "action",
      triggerAction: "rest",
      backgroundId: "myroom",
      title: "ひと息ついて",
      lines: [
        { speaker: "narrator", text: "自宅でゆっくり体を休め、呼吸を整えた。" },
        { speaker: "player", text: "焦らず、また次の一歩を踏み出そう。" },
      ],
      choices: [],
    },
    {
      id: "rest_care_action_scene",
      type: "common",
      priority: 2,
      repeatable: true,
      trigger: "action",
      triggerAction: "rest",
      triggerVariant: "care",
      backgroundId: "massage",
      title: "ひと息ついて",
      lines: [
        { speaker: "narrator", text: "体のケアを受けて、疲れをほぐした。" },
        { speaker: "player", text: "焦らず、また次の一歩を踏み出そう。" },
      ],
      choices: [],
    },
  );

  for (const member of members) {
    const metFlag = `met_${member.id}`;
    const concernOpenedFlag = `concern_opened_${member.id}`;
    const concernId = `${member.id}_concern`;
    const routeDecidedFlag = `route_decided_${member.id}`;
    const romanceFlag = `romance_path_${member.id}`;
    const friendshipFlag = `friendship_path_${member.id}`;

    events.push(
      {
        id: `${member.id}_cafe`,
        type: "individual",
        priority: 10,
        trigger: "action",
        triggerAction: "spendTime",
        triggerVariant: "cafe",
        characterId: member.id,
        backgroundId: "cafe",
        title: `${member.label}とカフェで`,
        lines: [
          { speaker: "narrator", text: `${member.label}とカフェに立ち寄り、温かい飲み物を前にひと息ついた。` },
          { speaker: member.id, text: "こうしてゆっくり話せる時間も、大切にしたいね。" },
        ],
        choices: [],
      },
      {
        id: `${member.id}_gift`,
        type: "individual",
        priority: 10,
        trigger: "action",
        triggerAction: "spendTime",
        triggerVariant: "gift",
        characterId: member.id,
        backgroundId: "cafe",
        title: `${member.label}への贈り物`,
        lines: [
          { speaker: "narrator", text: `${member.label}に、感謝の気持ちを込めてカフェでプレゼントを渡した。` },
          { speaker: member.id, text: "私のことを考えて選んでくれたんだね。ありがとう、大切にするよ。" },
        ],
        choices: [],
      },
    );

    events.push({
      id: `${member.id}_intro`,
      type: "individual",
      priority: 40,
      trigger: "action",
      triggerAction: "spendTime",
      characterId: member.id,
      backgroundId: member.introBackgroundId,
      conditions: {
        affectionMin: 5,
        excludedFlags: [metFlag],
      },
      title: `${member.label}と練習帰りに`,
      lines: [
        { speaker: member.id, text: member.introText },
        { speaker: member.id, text: member.introReply },
      ],
      choices: [
        {
          id: "listen",
          text: "もう少し話を聞く",
          effects: {
            affection: 2,
            trust: 8,
            addFlags: [metFlag],
          },
        },
        {
          id: "encourage",
          text: "次の練習も一緒に頑張ろうと伝える",
          effects: {
            affection: 4,
            trust: 5,
            groupSynergy: 1,
            addFlags: [metFlag],
          },
        },
      ],
    });

    events.push({
      id: `${member.id}_concern_open`,
      type: "concern",
      priority: 60,
      trigger: "action",
      triggerAction: "spendTime",
      characterId: member.id,
      minWeek: 3,
      conditions: {
        affectionMin: 10,
        trustMin: 25,
        requiredFlags: [metFlag],
        excludedFlags: [concernOpenedFlag],
      },
      backgroundId: "cafe",
      title: `${member.label}の迷い`,
      lines: [
        { speaker: member.id, text: member.concernText },
        { speaker: "player", text: member.concernReply },
      ],
      choices: [
        {
          id: "stay",
          text: "相手のペースで話せるよう待つ",
          effects: {
            trust: 3,
            addConcernId: concernId,
            addFlags: [concernOpenedFlag],
          },
        },
        {
          id: "ask",
          text: "何が不安なのか、ゆっくり尋ねる",
          effects: {
            trust: 5,
            addConcernId: concernId,
            addFlags: [concernOpenedFlag],
          },
        },
        {
          id: "promise_time",
          text: "来週、練習後に続きを聞くと約束する（来週の行動枠を1つ使う）",
          requiresPromiseAvailable: true,
          effects: {
            trust: 3,
            addConcernId: concernId,
            addFlags: [concernOpenedFlag],
            createPromise: true,
          },
        },
      ],
    });

    for (const [status, text] of [
      ["fulfilled", member.promiseFulfilledText],
      ["notified", "会えないと先に知らせてくれてありがとう。また話せる時間を作ろうね。"],
      ["missed", "この前の約束、会えなくて少し寂しかった。また話せると嬉しいな。"],
    ]) {
      events.push({
        id: `${member.id}_promise_${status}`,
        type: "individual",
        priority: 110,
        trigger: "action",
        triggerAction: "spendTime",
        characterId: member.id,
        conditions: { promiseStatus: status },
        backgroundId: "cafe",
        title: `${member.label}との約束`,
        lines: [{ speaker: member.id, text }],
        choices: [],
        completesPromise: true,
      });
    }

    events.push({
      id: `${member.id}_concern_consult`,
      type: "concern",
      priority: 100,
      trigger: "action",
      triggerAction: "consult",
      characterId: member.id,
      conditions: {
        activeConcernId: concernId,
      },
      backgroundId: "cafe",
      title: `${member.label}の話を聞く`,
      lines: [
        { speaker: member.id, text: "「この前の不安について、もう少し話してもいい？」" },
        { speaker: "player", text: member.concernReply },
      ],
      choices: member.concernChoices.map((choice) => ({
        id: choice.id,
        text: choice.text,
        responseEventId: `${member.id}_concern_response_${choice.id}`,
        effects: {
          ...choice.effects,
          resolveConcernId: concernId,
          addFlags: [
            ...(choice.effects.addFlags ?? []),
            `concern_resolved_${member.id}`,
            `concern_approach_${member.id}_${choice.id}`,
          ],
        },
      })),
    });

    for (const choice of member.concernChoices) {
      events.push({
        id: `${member.id}_concern_response_${choice.id}`,
        type: "concern",
        trigger: "response",
        characterId: member.id,
        backgroundId: "cafe",
        title: `${member.label}の返事`,
        lines: [{ speaker: member.id, text: choice.response }],
        choices: [],
      });
    }

    events.push({
      id: `${member.id}_route_choice`,
      type: "route",
      priority: 50,
      trigger: "action",
      triggerAction: "spendTime",
      characterId: member.id,
      repeatable: true,
      minWeek: 4,
      conditions: {
        affectionMin: 20,
        trustMin: 30,
        requiredFlags: [metFlag],
        excludedFlags: [routeDecidedFlag],
        routeRetryReady: true,
      },
      backgroundId: "cafe",
      title: `${member.label}との約束`,
      lines: [
        { speaker: member.id, text: member.romanceText },
      ],
      choices: [
        {
          id: "romance",
          text: "恋愛として向き合いたい",
          requiresNoSelectedRoute: true,
          routeResponse: "romance",
          effects: {
            setSelectedRoute: true,
            affection: 8,
            trust: 10,
            addFlags: [routeDecidedFlag, romanceFlag],
          },
        },
        {
          id: "friendship",
          text: "大切な友人として支えたい",
          routeResponse: "friendship",
          effects: {
            affection: 3,
            trust: 12,
            addFlags: [routeDecidedFlag, friendshipFlag],
          },
        },
        {
          id: "later",
          text: "もう少し考えたい",
          requiresNoSelectedRoute: true,
          routeResponse: "later",
        },
      ],
    });

    const responseMemories = {
      none: null,
      fulfilled: "「約束して話した時間、私も大切に思ってる。」",
      notified: "「会えないときに、先に知らせてくれたことも覚えてるよ。」",
      missed: "「前の約束に会えなかったことは寂しかったけど、今日話せてよかった。」",
      consulted: "「悩みを聞いてくれたときのこと、今も覚えてるよ。」",
    };
    for (const [result, reply] of [["yes", member.romanceYes], ["not_yet", member.romanceNotYet]]) {
      for (const [memory, memoryText] of Object.entries(responseMemories)) {
        events.push({
          id: `${member.id}_route_${result}_${memory}`,
          type: "route",
          trigger: "response",
          characterId: member.id,
          backgroundId: "cafe",
          title: `${member.label}の返事`,
          lines: [
            ...(memoryText ? [{ speaker: member.id, text: memoryText }] : []),
            { speaker: member.id, text: reply },
          ],
          choices: [],
        });
      }
    }
    for (const [result, reply] of [["friendship", member.routeFriendship], ["later", member.routeLater]]) {
      events.push({
        id: `${member.id}_route_${result}_response`,
        type: "route",
        trigger: "response",
        characterId: member.id,
        backgroundId: "cafe",
        title: `${member.label}の返事`,
        lines: [{ speaker: member.id, text: reply }],
        choices: [],
      });
    }

    events.push({
      id: `${member.id}_romance_growth`,
      type: "route",
      priority: 30,
      trigger: "action",
      triggerAction: "spendTime",
      characterId: member.id,
      minWeek: 8,
      conditions: {
        affectionMin: 35,
        trustMin: 35,
        selectedRoute: member.id,
        requiredFlags: [romanceFlag],
        excludedFlags: [`romance_growth_${member.id}`],
      },
      backgroundId: "cafe",
      title: `${member.label}と見つけた答え`,
      lines: [
        { speaker: member.id, text: member.romanceReply },
        { speaker: "player", text: "これからも、活動と気持ちの両方を大切にしていこう。" },
      ],
      choices: [
        {
          id: "promise",
          text: "これからも一緒に歩くと約束する",
          effects: {
            affection: 15,
            trust: 15,
            addFlags: [`romance_growth_${member.id}`],
          },
        },
      ],
    });

    for (const [stage, minWeek, previousStageFlag] of [
      ["midyear", 26, `romance_growth_${member.id}`],
      ["future", 44, `romance_growth_midyear_${member.id}`],
    ]) {
      const scene = stage === "midyear" ? member.romanceMidyear : member.romanceFuture;
      const stageFlag = `romance_growth_${stage}_${member.id}`;
      events.push({
        id: `${member.id}_romance_growth_${stage}`,
        type: "route",
        priority: 30,
        trigger: "action",
        triggerAction: "spendTime",
        characterId: member.id,
        backgroundId: scene.backgroundId,
        minWeek,
        conditions: {
          selectedRoute: member.id,
          requiredFlags: [romanceFlag, previousStageFlag],
          excludedFlags: [stageFlag],
        },
        title: `${member.label}と${scene.title}`,
        lines: scene.lines,
        choices: [
          {
            id: "continue_together",
            text: scene.choiceText,
            effects: { addFlags: [stageFlag] },
          },
        ],
      });
    }

    events.push({
      id: `${member.id}_friendship_growth`,
      type: "individual",
      priority: 20,
      trigger: "action",
      triggerAction: "spendTime",
      characterId: member.id,
      minWeek: 8,
      conditions: {
        trustMin: 35,
        requiredFlags: [friendshipFlag],
        excludedFlags: [`friendship_growth_${member.id}`],
      },
      backgroundId: "cafe",
      title: `${member.label}と交わした約束`,
      lines: [
        { speaker: member.id, text: member.friendshipText },
        { speaker: "player", text: member.friendshipReply },
      ],
      choices: [
        {
          id: "friend_promise",
          text: "これからも支え合うと約束する",
          effects: {
            trust: 18,
            addFlags: [`friendship_growth_${member.id}`],
          },
        },
      ],
    });
  }

  const endingEvents = [
    {
      id: "ending_romance",
      type: "ending",
      backgroundId: "stage",
      title: "二人で見上げた光",
      resultSummary: "気持ちを確かめ合い、活動と恋愛の両方を大切にしていく結末。",
      lines: [
        { speaker: "narrator", text: "ワンマンライブの歓声が静まったあと、二人はこれからの関係について確かめ合った。" },
        { speaker: "narrator", text: "ステージの上でも、そのあとでも。二人は互いの歩幅を尊重しながら進んでいく。" },
      ],
      choices: [],
    },
    {
      id: "ending_romance_low_live",
      type: "ending",
      backgroundId: "street",
      title: "次のステージへ",
      resultSummary: "ライブには課題が残ったが、二人の気持ちは揺らがず、次のステージを目指す結末。",
      lines: [
        { speaker: "narrator", text: "ライブには悔しさが残った。それでも、二人が築いてきた関係はステージの評価だけでは揺らがなかった。" },
        { speaker: "narrator", text: "次はもっとよいステージにしよう。二人はそう約束して、次の一歩を踏み出す。" },
      ],
      choices: [],
    },
    {
      id: "ending_friend",
      type: "ending",
      backgroundId: "street",
      title: "変わらない帰り道",
      resultSummary: "恋愛ではなく、互いを信頼する親友として歩み続ける結末。",
      lines: [
        { speaker: "narrator", text: "ライブのあと、二人はいつものように並んで帰った。" },
        { speaker: "narrator", text: "恋愛とは違う。それでも、何でも話せる相手がいることを二人は大切にしている。" },
      ],
      choices: [],
    },
    {
      id: "ending_group",
      type: "ending",
      backgroundId: "stage",
      title: "四人でつかんだアンコール",
      resultSummary: "グループで力を合わせ、1stワンマンのステージを成功させる結末。",
      lines: [
        { speaker: "narrator", text: "1stワンマンのステージが終わり、会場からアンコールが響いた。" },
        { speaker: "narrator", text: "1stワンマンは通過点。四人は次のステージへ向けて歩き出す。" },
      ],
      choices: [],
    },
    {
      id: "ending_group_absent",
      type: "ending",
      backgroundId: "stage",
      title: "つながったアンコール",
      resultSummary: "参加できなかったワンマンも仲間が支え、グループは次のステージへ進む結末。",
      lines: [
        { speaker: "narrator", text: "ワンマンを休んだプレイヤーに、メンバーは会場の歓声とステージの様子を伝えた。" },
        { speaker: "narrator", text: "それぞれの場所で積み重ねた時間を大切に、四人は次の活動へ歩き出す。" },
      ],
      choices: [],
    },
    {
      id: "ending_group_journey",
      type: "ending",
      backgroundId: "stage",
      title: "重ねてきたステージ",
      resultSummary: "ワンマンの課題を受け止めながら、これまでの歩みを次につなげる結末。",
      lines: [
        { speaker: "narrator", text: "1stワンマンには課題が残った。それでも、これまでの主催ライブで重ねた成果は消えない。" },
        { speaker: "narrator", text: "四人は一年の歩みを振り返り、次に届けたいステージを一緒に思い描いた。" },
      ],
      choices: [],
    },
    {
      id: "ending_rebuild",
      type: "ending",
      title: "立ち止まる勇気",
      resultSummary: "無理を続けず、生活と活動を見直して立て直す結末。",
      lines: [
        { speaker: "narrator", text: "大切なものを守るために、いったん立ち止まることを決めた。" },
        { speaker: "narrator", text: "仲間と相談しながら、心と体を整え、もう一度進める日を探していく。" },
      ],
      choices: [],
    },
    {
      id: "ending_normal",
      type: "ending",
      title: "それぞれの明日へ",
      resultSummary: "まだ答えは出ていない。それでも、活動は続いていく結末。",
      lines: [
        { speaker: "narrator", text: "1stワンマンライブを終えても、気持ちに答えが出たわけではなかった。" },
        { speaker: "narrator", text: "それでも明日は来る。四人はそれぞれの思いを抱えながら、次の活動へ向かった。" },
      ],
      choices: [],
    },
  ];

  const annualLiveEvents = [];
  for (let week = 1; week <= 52; week += 1) {
    const featuredMember = members[(week - 1) % members.length];
    annualLiveEvents.push({
      id: `campaign52_live_week_${week}_after`,
      campaignWeeks: 52,
      type: "common",
      priority: 20,
      trigger: "live",
      liveType: week === 52 ? "oneMan" : "weekend",
      week,
      characterId: featuredMember.id,
      backgroundId: "stage",
      title: week === 52 ? "1stワンマンの余韻" : `第${week}週・ライブの帰り道`,
      lines: [
        {
          speaker: featuredMember.id, text: week === 52
            ? "1stワンマンのステージ、最後まで4人で立てたね。ここまで一緒に来てくれてありがとう。"
            : `今日のライブを終え、${featuredMember.nickname}は客席に届いた景色を思い返した。`
        },
        {
          speaker: "player", text: week === 52
            ? "今日のステージは、ここまでの時間があったから作れたんだと思う。"
            : "次のステージも、今日の経験を持っていこう。"
        },
      ],
      choices: [
        {
          id: "celebrate",
          text: "今日のライブをみんなで振り返る",
          effects: { groupSynergy: 2 },
        },
        {
          id: "thank_member",
          text: `${featuredMember.nickname}に感謝を伝える`,
          effects: { affection: 2, trust: 2 },
        },
      ],
    });
    annualLiveEvents.push({
      id: `campaign52_live_week_${week}_high_after`,
      campaignWeeks: 52,
      type: "common",
      priority: 35,
      trigger: "live",
      liveType: week === 52 ? "oneMan" : "weekend",
      week,
      characterId: featuredMember.id,
      conditions: { attended: true, ratingMin: 70 },
      backgroundId: "stage",
      title: week === 52 ? "大成功のワンマン" : "手応えの残るステージ",
      lines: [
        { speaker: featuredMember.id, text: "会場の空気がひとつになった瞬間、練習してきたことが届いたって思えた。" },
        { speaker: "player", text: "4人で積み重ねたものが、今日のステージに出ていたね。" },
      ],
      choices: [
        { id: "share_success", text: "成功をみんなの力として喜ぶ", effects: { groupSynergy: 2 } },
        { id: "praise_member", text: `${featuredMember.nickname}の頑張りを称える`, effects: { affection: 2, trust: 1 } },
      ],
    });
    annualLiveEvents.push({
      id: `campaign52_live_week_${week}_absence_after`,
      campaignWeeks: 52,
      type: "common",
      priority: 30,
      trigger: "live",
      liveType: week === 52 ? "oneMan" : "weekend",
      week,
      characterId: featuredMember.id,
      conditions: { attended: false },
      backgroundId: "stage",
      title: "ライブを終えた仲間と",
      lines: [
        { speaker: featuredMember.id, text: "今日は一緒に立てなかったけど、気持ちはちゃんと届いていたよ。" },
        { speaker: "player", text: "みんなのステージの話を聞いて、次は一緒に立ちたいと思った。" },
      ],
      choices: [
        { id: "thank_group", text: "3人のステージをねぎらう", effects: { groupSynergy: 1 } },
        { id: "next_time", text: "次のライブは一緒に立つと伝える", effects: { affection: 2, trust: 2 } },
      ],
    });
  }

  for (const week of weekdayLiveWeeks) {
    const featuredMember = members[2];
    annualLiveEvents.push({
      id: `campaign52_weekday_live_${week}_after`,
      campaignWeeks: 52,
      type: "common",
      priority: 25,
      trigger: "live",
      liveType: "weekday",
      week,
      characterId: featuredMember.id,
      backgroundId: "stage",
      title: `第${week}週・平日ライブのあと`,
      lines: [
        { speaker: featuredMember.id, text: "平日の短い時間に集まってくれたお客さんの顔、ちゃんと覚えておきたいね。" },
        { speaker: "player", text: "仕事のある日でも、会いに来てくれる人がいるんだね。" },
      ],
      choices: [
        { id: "thank_guests", text: "来てくれた人への感謝を伝える", effects: { groupSynergy: 1 } },
        { id: "keep_balance", text: "次に備えて今日は早く休む", effects: { affection: 2, condition: 4 } },
      ],
    });
    annualLiveEvents.push({
      id: `campaign52_weekday_live_${week}_absence_after`,
      campaignWeeks: 52,
      type: "common",
      priority: 30,
      trigger: "live",
      liveType: "weekday",
      week,
      characterId: featuredMember.id,
      conditions: { attended: false },
      backgroundId: "stage",
      title: "平日ライブを見送って",
      lines: [
        { speaker: featuredMember.id, text: "今日は来られなかったけど、仕事や体調も大切だからね。次の機会にまた会おう。" },
        { speaker: "player", text: "次に向けて、できることを続けていくよ。" },
      ],
      choices: [
        { id: "support_from_away", text: "メッセージで応援を伝える", effects: { trust: 3 } },
        { id: "rest_for_next", text: "次の出演に備えて休む", effects: { affection: 1, condition: 3 } },
      ],
    });
  }

  const annualStories = [
    ["common_opening", 1, "新しい仲間として、一歩ずつ積み重ねていこう。", false],
    ["week_2_story", 3, "アスミの丁寧な言葉に、自分も少しずつ応えたいと思った。", true],
    ["week_4_story", 9, "ムラタが抱えてきた役割を、みんなで分け合えたらいい。", true],
    ["week_5_story", 15, "好きな音楽を通して、アスミの新しい一面を知った。", true],
    ["week_7_story", 23, "重ねた声が自然に溶け合うまで、何度も確かめた。", true],
    ["common_midpoint", 27, "ここまでの時間を振り返り、残りの活動を思い描いた。", false],
    ["week_8_story", 31, "届いた言葉が、次のステージへ進む力になっている。", true],
    ["week_9_story", 35, "衣裳の一針一針に、仲間を思う気持ちが込められていた。", true],
    ["week_10_story", 41, "曲順には、これまでの歩みとこれからの願いが詰まっている。", true],
    ["week_12_story", 50, "四人で重ねる手の温かさが、本番への不安を和らげた。", true],
  ];
  for (const [sourceId, week, middleText, portraitFlag] of annualStories) {
    const source = annualSources.find((event) => event.id === sourceId);
    const lines = source.lines.map((line) => ({ ...line }));
    let title = source.title;
    if (sourceId === "week_7_story") lines[0].text = "ライブのリハーサルで、ムラタはサポートのコーラスを何度も確かめた。";
    if (sourceId === "week_12_story") {
      title = "本番に向けた合図";
      lines[0].text = "ワンマンを前に、アスミはいつものように4人の手を重ねた。";
    }
    const middleLine = { speaker: "player", text: middleText };
    if (portraitFlag === false) middleLine.portraitId = null;
    lines.splice(1, 0, middleLine);
    events.push({ ...source, id: `campaign52_${sourceId}`, campaignWeeks: 52, week, title, lines });
  }

  const shortWeeks = [
    { week: 4, member: "member_c", tired: "疲れたときは、無理しないで休もうね。", close: "この前のお客さん、また会いに来てくれるといいね。今夜は家で好きなお酒を楽しもうかな。", normal: "次のライブが終わったら、家で好きなお酒を楽しもうかな。" },
    { week: 16, member: "member_a", tired: "無理はしないで。休む時間も大切にしよう。", close: "あなたと話すと、練習にも前向きになれるよ。", normal: "今日も一緒に、できることから始めよう。" },
    { week: 20, member: "member_b", tired: "少し疲れているみたい。今日は体をいたわってね。", close: "あなたと合わせる時間が、最近楽しみなの。", normal: "焦らず、一つずつ動きを確かめよう。" },
    { week: 28, member: "member_c", tired: "頑張りすぎは禁物だよ。ちゃんと休もうね。", close: "あなたに話すと、もっと頑張ろうって思えるよ。", normal: "次のライブも、みんなで楽しもうね。" },
    { week: 44, member: "member_a", tired: "本番まで時間はあるから、今は休んでね。", close: "ここまで一緒に歩いてくれて、ありがとう。", normal: "本番に向けて、みんなで準備していこう。" },
    { week: 47, member: "member_a", tired: "確認は私に任せて、あなたは休んでいてね。", close: "確認リストに四人の名前を書いたよ。一緒に楽しもうね。", normal: "本番まで、確認を一つずつ進めていこう。" },
  ];
  for (const item of shortWeeks) {
    for (const [kind, priority, text, conditions] of [
      ["tired", 30, item.tired, { conditionMax: 30 }],
      ["close", 20, item.close, { trustMin: 40 }],
      ["normal", 10, item.normal, {}],
    ]) {
      events.push({
        id: `campaign52_short_${item.week}_${kind}`,
        campaignWeeks: 52,
        type: "common",
        trigger: "weekStart",
        week: item.week,
        characterId: item.member,
        priority,
        conditions,
        backgroundId: "studio",
        title: "今週のひとこと",
        lines: [{ speaker: item.member, text }],
        choices: [],
      });
    }
  }

  const seasonConversations = [
    {
      week: 16, member: "member_b",
      achieved: "仲間と一緒に課題をやり遂げられたね。みんなで目標を追いかけた時間が、自信になったよ。",
      unfinished: "前の課題は途中だったけど、積み重ねたことは残っているよ。",
      unrecorded: "前の課題の記録は残っていないけれど、表現を磨く時間はこれからも作っていこう。",
      tired: "今日は疲れているみたい。表現を磨くためにも、まず休もうね。",
      close: "あなたと話すと新しい表現を試したくなるの。一緒に考えてくれる？",
      normal: "アスミ、次のステージではどんな表現を試してみたい？",
    },
    {
      week: 28, member: "member_a",
      achieved: "前のシーズンの課題を達成できたね。目標を意識して積み重ねた時間が、表現の自信につながったよ。",
      unfinished: "前の課題は届かなかったけど、できたことも確かにあったよ。",
      unrecorded: "前の課題の記録は残っていないけれど、できることから次の目標に取り組もう。",
      tired: "今は休むことを優先してね。活動はみんなで支えるから。",
      close: "無理をしていないか心配で。実は私も、仕事と活動の両立に迷っているんだ。",
      normal: "ムラタ、最近忙しそうだけど、仕事と活動は両立できている？",
    },
    {
      week: 44, member: "member_c",
      achieved: "前の課題を達成できたね。ここまで準備を重ねてきたことが、ワンマンへの自信になったよ。",
      unfinished: "前の課題は未達成だったけど、その経験もワンマンに持っていこう。",
      unrecorded: "前の課題の記録は残っていないけれど、ワンマンに向けた準備を続けよう。",
      tired: "本番のためにも、疲れているときはちゃんと休もうね。",
      close: "あなたと一緒に、みんなの思い出が詰まったワンマンにしたいな。",
      normal: "ミダレ、ワンマンではどんな景色をみんなと見たい？",
    },
  ];
  const seasonLiveResponses = [
    {
      category: "attended_success",
      text: "前シーズンの主催ライブは好評だったね。みんなで積み重ねた成果が、ちゃんと届いていたよ。",
    },
    {
      category: "group_success",
      text: "前シーズンの主催ライブは好評だったよ。三人がステージで積み重ねた成果が、ちゃんと届いていたね。",
    },
    {
      category: "needs_improvement",
      text: "前シーズンの主催ライブには課題も残ったね。見つかったことを、次のステージに生かしていこう。",
    },
  ];
  for (const item of seasonConversations) {
    for (const achieved of [true, false]) {
      for (const [kind, priority, text, conditions] of [
        ["tired", 50, item.tired, { conditionMax: 30 }],
        ["close", 40, item.close, { trustMin: 40 }],
        ["normal", 35, item.normal, {}],
      ]) {
        const event = {
          id: `campaign52_season_${item.week}_${achieved ? "achieved" : "unfinished"}_${kind}`,
          campaignWeeks: 52,
          type: "common",
          trigger: "weekStart",
          week: item.week,
          seasonReflection: true,
          characterId: item.member,
          priority,
          conditions: { ...conditions, previousSeasonAchieved: achieved },
          backgroundId: "studio",
          title: "シーズンを重ねて",
          lines: [
            { speaker: item.member, text: achieved ? item.achieved : item.unfinished },
            { speaker: kind === "normal" ? "player" : item.member, text },
          ],
          choices: [],
        };
        events.push(event);
        for (const response of seasonLiveResponses) {
          events.push({
            ...event,
            id: `${event.id}_live_${response.category}`,
            priority: priority + 1,
            conditions: { ...event.conditions, previousSeasonLiveCategory: response.category },
            lines: [...event.lines, { speaker: item.member, text: response.text }],
          });
        }
      }
    }
    for (const [kind, priority, text, conditions] of [
      ["tired", 50, item.tired, { conditionMax: 30 }],
      ["close", 40, item.close, { trustMin: 40 }],
      ["normal", 35, item.normal, {}],
    ]) {
      for (const response of seasonLiveResponses) {
        events.push({
          id: `campaign52_season_${item.week}_unrecorded_${kind}_live_${response.category}`,
          campaignWeeks: 52,
          type: "common",
          priority: priority + 1,
          trigger: "weekStart",
          week: item.week,
          seasonReflection: true,
          characterId: item.member,
          conditions: { ...conditions, previousSeasonLiveCategory: response.category },
          backgroundId: "studio",
          title: "シーズンを重ねて",
          lines: [
            { speaker: item.member, text: item.unrecorded },
            { speaker: kind === "normal" ? "player" : item.member, text },
            { speaker: item.member, text: response.text },
          ],
          choices: [],
        });
      }
    }
  }

  events.push(...annualLiveEvents);

  const liveDetails = Object.freeze(Array.from({ length: 52 }, (_, index) => {
    const week = index + 1;
    const weekday = weekdayLiveWeeks.includes(week);
    // 平年で1月1日が土曜日の暦を使い、週末を12月31日に合わせる。
    const date = new Date(Date.UTC(2022, 0, 8 + index * 7));
    const weekdayDate = new Date(Date.UTC(2022, 0, 5 + index * 7));
    const venues = ["下北沢BUNKER", "渋谷Moonlight", "高円寺DEEP", "新宿VAZE"];
    return Object.freeze({
      week,
      dateLabel: `${date.getUTCMonth() + 1}月${date.getUTCDate()}日（土）`,
      venue: venues[index % venues.length],
      weekdayVenue: weekday ? "新宿RUST" : null,
      weekdayDateLabel: weekday ? `${weekdayDate.getUTCMonth() + 1}月${weekdayDate.getUTCDate()}日（水）` : null,
    });
  }));
  const guestGroups = Object.freeze({
    guest_a: Object.freeze({ name: "シトラスノート", genre: "ポップロック", profile: "弾ける想い、まっすぐ君へ！" }),
    guest_b: Object.freeze({ name: "メロウパレード", genre: "シティポップ", profile: "重なる歌声、ほどける心。" }),
    guest_c: Object.freeze({ name: "Lily Quartz", genre: "王道アイドル", profile: "あなたのハートに永遠のきらめき。" }),
    guest_d: Object.freeze({ name: "Neon Steps", genre: "ダンス", profile: "夜を照らす光のステップ。" }),
    guest_e: Object.freeze({ name: "September Note", genre: "アコースティック", profile: "季節の余白にふたりの歌を。" }),
    guest_f: Object.freeze({ name: "Starry Picnic", genre: "ギターポップ", profile: "星空の下で青春をひろげよう。" }),
    guest_g: Object.freeze({ name: "NEONOVIX", genre: "シンセウェーブ", profile: "未来はネオン色。" }),
    guest_h: Object.freeze({ name: "Iron Bloom", genre: "ダンスメタル", profile: "可憐に舞え、鋼鉄を鳴らせ。" }),
    guest_i: Object.freeze({ name: "浪漫乙女倶楽部", genre: "80年代アイドル歌謡", profile: "時代が変わっても乙女のときめきは永遠。" }),
    guest_j: Object.freeze({ name: "VIVIDØ", genre: "エレクトロニック", profile: "ジャンルを溶かせ。常識を壊せ。" }),
    guest_k: Object.freeze({ name: "純白ノスタルジア", genre: "正統派アイドル", profile: "あの日のときめきはいつまでも純白。" }),
    guest_l: Object.freeze({ name: "MIXTAPE GIRLZ", genre: "ヒップホップ", profile: "好きな音楽、全部混ぜちゃえ！" }),
    guest_m: Object.freeze({ name: "ERROR!KA", genre: "デジタルハードコア", profile: "異常こそ正常。" }),
    guest_n: Object.freeze({ name: "未来失踪", genre: "ニュー・ウェイヴ", profile: "あの頃、誰もが夢見た未来は、まだ完成していない。" }),
    guest_o: Object.freeze({ name: "サクラパレット", genre: "青春ポップ", profile: "一人ひとりの色で満開の夢を咲かせよう。" }),
    guest_p: Object.freeze({ name: "世界最後の放課後", genre: "ポストロック", profile: "世界が終わっても僕らの青春は終わらない。" }),
    guest_q: Object.freeze({ name: "Pastel Ribbon", genre: "ガーリーポップ", profile: "ときめく気持ちをリボンで結んで。" }),
    guest_r: Object.freeze({ name: "銀座ロマネスク", genre: "ムード歌謡", profile: "ネオンの街に女心の哀愁が響く。" }),
    guest_s: Object.freeze({ name: "Stella Promise", genre: "ドラマチックポップ", profile: "満開の夢を咲かせよう。" }),
    guest_t: Object.freeze({ name: "きゅん♡ぱにっく！", genre: "電波ソング", profile: "君のハートが緊急事態！" }),
  });
  const guestLiveConversations = Object.freeze({
    "要改善": Object.freeze({
      guest: "思うようにいかない日もあるよね。また一緒にいいライブを作ろう。",
      group: "ありがとう。今日の経験を次のステージにつなげたいです。",
    }),
    "成功": Object.freeze({
      guest: "今日は一緒に出演できてよかった。また対バンしようね。",
      group: "こちらこそありがとう。また同じステージに立てるのを楽しみにしています。",
    }),
    "好評": Object.freeze({
      guest: "今日のステージ、すごくよかったよ。会場の一体感が伝わってきた！",
      group: "ありがとう。皆さんと一緒に会場を盛り上げられてうれしいです。",
    }),
    "大成功": Object.freeze({
      guest: "最高のステージだったね！ お客さんの熱気がこちらまで伝わってきたよ。",
      group: "ありがとう。共演できた今日のライブを、ずっと覚えていたいです。",
    }),
  });
  const backgroundIds = new Set([
    "studio", "backstage", "stage", "street", "cafe", "office",
    "station", "rooftop", "recording_booth", "riverside", "part-time", "myroom", "massage", "voice_training",
  ]);
  const backgroundPaths = Object.freeze({
    unset: "assets/images/backgrounds/unset.png",
    studio: "assets/images/backgrounds/studio.png",
    backstage: "assets/images/backgrounds/backstage.png",
    stage: "assets/images/backgrounds/stage.png",
    street: "assets/images/backgrounds/street.png",
    station: "assets/images/backgrounds/station.png",
    rooftop: "assets/images/backgrounds/rooftop.png",
    recording_booth: "assets/images/backgrounds/recording_booth.png",
    riverside: "assets/images/backgrounds/riverside.png",
    cafe: "assets/images/backgrounds/cafe.png",
    office: "assets/images/backgrounds/office.png",
    "part-time": "assets/images/backgrounds/part-time.png",
    myroom: "assets/images/backgrounds/myroom.png",
    massage: "assets/images/backgrounds/massage.png",
    voice_training: "assets/images/backgrounds/voice_training.png",
  });
  const portraitIds = new Set(["manager", ...members.map((member) => member.id)]);
  const portraitExpressions = new Set(["normal", "serious", "smile", "troubled"]);
  const portraitPaths = Object.freeze(
    Object.fromEntries(
      [...portraitIds].map((characterId) => [
        characterId,
        Object.freeze(
          Object.fromEntries(
            [...portraitExpressions].map((expression) => [
              expression,
              `assets/images/portraits/${characterId}/${expression}.png`,
            ]),
          ),
        ),
      ]),
    ),
  );

  function resolveStoryPortrait(event, line) {
    if (Object.hasOwn(line, "portraitId") && line.portraitId === null) return null;

    const portraitId = Object.hasOwn(line, "portraitId")
      ? line.portraitId
      : event.portraitId ?? line.speaker;
    if (portraitId === "player" || portraitId === "narrator" || portraitId == null) return null;
    if (!portraitIds.has(portraitId)) {
      throw new TypeError(`ストーリー行の立ち絵IDが正しくありません: ${event.id}`);
    }

    const expression = Object.hasOwn(line, "expression")
      ? line.expression
      : event.expression ?? "normal";
    if (!portraitExpressions.has(expression)) {
      throw new TypeError(`ストーリー行の表情が正しくありません: ${event.id}`);
    }
    return { characterId: portraitId, expression };
  }

  function resolveStoryPortraitAt(event, lineIndex) {
    if (!Number.isInteger(lineIndex) || lineIndex < 0 || lineIndex >= event.lines.length) {
      throw new RangeError(`ストーリー行の位置が正しくありません: ${event.id}`);
    }

    let portrait = event.portraitId == null
      ? null
      : resolveStoryPortrait(event, { portraitId: event.portraitId });
    for (let index = 0; index <= lineIndex; index += 1) {
      const line = event.lines[index];
      if (Object.hasOwn(line, "expression") && !portraitExpressions.has(line.expression)) {
        throw new TypeError(`ストーリー行の表情が正しくありません: ${event.id}`);
      }
      if (Object.hasOwn(line, "portraitId") || portraitIds.has(line.speaker)) {
        const next = resolveStoryPortrait(event, line);
        if (next && portrait?.characterId === next.characterId && !Object.hasOwn(line, "expression")) {
          next.expression = portrait.expression;
        }
        portrait = next;
      } else if (portrait && Object.hasOwn(line, "expression")) {
        portrait = { ...portrait, expression: line.expression };
      }
    }
    return portrait;
  }

  function resolveStoryBackground(event, line) {
    if (Object.hasOwn(line, "backgroundId")) {
      if (line.backgroundId === null) return null;
      if (typeof line.backgroundId !== "string" || !backgroundIds.has(line.backgroundId)) {
        throw new TypeError(`ストーリー行の背景IDが正しくありません: ${event.id}`);
      }
      return line.backgroundId;
    }
    if (event.backgroundId === null) return null;
    if (event.backgroundId === undefined) return "unset";
    if (typeof event.backgroundId !== "string" || !backgroundIds.has(event.backgroundId)) {
      throw new TypeError(`ストーリーイベントの背景IDが正しくありません: ${event.id}`);
    }
    return event.backgroundId;
  }

  for (const event of [...events, ...endingEvents]) {
    if (event.backgroundId != null
      && (typeof event.backgroundId !== "string" || !backgroundIds.has(event.backgroundId))) {
      throw new TypeError(`ストーリーイベントの背景IDが正しくありません: ${event.id}`);
    }
    if (event.portraitId != null
      && (typeof event.portraitId !== "string" || !portraitIds.has(event.portraitId))) {
      throw new TypeError(`ストーリーイベントの立ち絵IDが正しくありません: ${event.id}`);
    }
    if (event.expression != null && !portraitExpressions.has(event.expression)) {
      throw new TypeError(`ストーリーイベントの表情が正しくありません: ${event.id}`);
    }
    for (const line of event.lines) {
      if (typeof line === "object"
        && Object.hasOwn(line, "backgroundId")
        && (line.backgroundId !== null
          && (typeof line.backgroundId !== "string" || !backgroundIds.has(line.backgroundId)))) {
        throw new TypeError(`ストーリー行の背景IDが正しくありません: ${event.id}`);
      }
      if (typeof line === "object"
        && Object.hasOwn(line, "portraitId")
        && (line.portraitId !== null
          && (typeof line.portraitId !== "string" || !portraitIds.has(line.portraitId)))) {
        throw new TypeError(`ストーリー行の立ち絵IDが正しくありません: ${event.id}`);
      }
      if (typeof line === "object"
        && Object.hasOwn(line, "expression")
        && !portraitExpressions.has(line.expression)) {
        throw new TypeError(`ストーリー行の表情が正しくありません: ${event.id}`);
      }
      if (typeof line === "object") resolveStoryPortrait(event, line);
    }
  }

  const allEvents = [...events, ...endingEvents];
  const storyEvents = Object.freeze(allEvents.map((event) => Object.freeze(event)));
  const storyEventData = Object.freeze({
    events: storyEvents,
    backgroundPaths,
    portraitPaths,
    resolveStoryBackground,
    resolveStoryPortrait,
    resolveStoryPortraitAt,
    weekdayLiveWeeks,
    members: Object.freeze(members.map((member) => Object.freeze(member))),
    groupName: "始発待ちアンダーグラウンド",
    managerName: "安井俊介",
    characterLabels: Object.freeze(Object.fromEntries(members.map(({ id, label }) => [id, label]))),
    guestGroups,
    guestLiveConversations,
    liveDetails,
    endingIds: Object.freeze(endingEvents.map((event) => event.id.replace("ending_", ""))),
  });

  root.StoryEvents = storyEventData;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = storyEventData;
  }
})(globalThis);
