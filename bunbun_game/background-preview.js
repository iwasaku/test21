(function startBackgroundPreview(root) {
  "use strict";

  const data = root.StoryEvents;
  const element = (id) => document.getElementById(id);
  const search = element("search");
  const filter = element("background-filter");
  const eventSelect = element("event");
  const previousEvent = element("previous-event");
  const nextEvent = element("next-event");
  const previousLine = element("previous-line");
  const nextLine = element("next-line");
  const count = element("count");
  const metadata = element("metadata");
  const stage = element("stage");
  const visual = element("visual");
  const image = element("background");
  const imageError = element("image-error");
  const speaker = element("speaker");
  const text = element("text");
  const choices = element("choices");
  let filteredEvents = [];
  let currentEvent = null;
  let lineIndex = 0;

  function speakerName(id) {
    if (id === "manager") return data.managerName;
    if (id === "player") return "あなた";
    if (id === "narrator") return "語り";
    return data.characterLabels[id] ?? "語り";
  }

  function render() {
    stage.hidden = currentEvent === null;
    const eventIndex = filteredEvents.indexOf(currentEvent);
    previousEvent.disabled = eventIndex <= 0;
    nextEvent.disabled = eventIndex < 0 || eventIndex === filteredEvents.length - 1;
    previousLine.disabled = !currentEvent || lineIndex === 0;
    nextLine.disabled = !currentEvent || lineIndex === currentEvent.lines.length - 1;
    imageError.hidden = true;
    if (!currentEvent) {
      metadata.textContent = "";
      return;
    }

    const line = currentEvent.lines[lineIndex];
    const backgroundId = data.resolveStoryBackground(currentEvent, line);
    const source = Object.hasOwn(line, "backgroundId") ? "行の指定"
      : Object.hasOwn(currentEvent, "backgroundId") ? "イベントの指定" : "未指定";
    metadata.textContent = `${currentEvent.id} / ${currentEvent.title} / ${lineIndex + 1}行目（全${currentEvent.lines.length}行） / 背景: ${backgroundId === null ? "なし" : backgroundId}（${source}）`;
    visual.hidden = backgroundId === null;
    if (backgroundId !== null) image.src = data.backgroundPaths[backgroundId];
    speaker.textContent = speakerName(line.speaker);
    text.textContent = line.text;
    choices.replaceChildren();
    const showChoices = lineIndex === currentEvent.lines.length - 1 && currentEvent.choices.length > 0;
    choices.hidden = !showChoices;
    if (showChoices) {
      const label = document.createElement("p");
      label.textContent = "選択肢（参考・条件未判定）";
      const list = document.createElement("ul");
      list.className = "preview-choices";
      for (const choice of currentEvent.choices) {
        const item = document.createElement("li");
        item.textContent = choice.text;
        list.append(item);
      }
      choices.append(label, list);
    }
  }

  function updateEvents() {
    const query = search.value.trim().toLocaleLowerCase();
    filteredEvents = data.events.filter((event) =>
      `${event.id} ${event.title}`.toLocaleLowerCase().includes(query)
      && (filter.value !== "unset"
        || event.lines.some((line) => data.resolveStoryBackground(event, line) === "unset")));
    const selectedId = currentEvent?.id;
    eventSelect.replaceChildren();
    for (const event of filteredEvents) {
      const option = document.createElement("option");
      option.value = event.id;
      option.textContent = `${event.id} — ${event.title}`;
      eventSelect.append(option);
    }
    currentEvent = filteredEvents.find((event) => event.id === selectedId) ?? filteredEvents[0] ?? null;
    eventSelect.disabled = currentEvent === null;
    eventSelect.value = currentEvent?.id ?? "";
    lineIndex = 0;
    count.textContent = `${filteredEvents.length}件 / 全${data.events.length}件${currentEvent ? "" : "：該当するイベントはありません。"}`;
    render();
  }

  function selectEvent(event) {
    currentEvent = event;
    eventSelect.value = event.id;
    lineIndex = 0;
    render();
  }

  search.addEventListener("input", updateEvents);
  filter.addEventListener("change", updateEvents);
  eventSelect.addEventListener("change", () => {
    selectEvent(filteredEvents.find((event) => event.id === eventSelect.value));
  });
  previousEvent.addEventListener("click", () => selectEvent(filteredEvents[filteredEvents.indexOf(currentEvent) - 1]));
  nextEvent.addEventListener("click", () => selectEvent(filteredEvents[filteredEvents.indexOf(currentEvent) + 1]));
  previousLine.addEventListener("click", () => { lineIndex -= 1; render(); });
  nextLine.addEventListener("click", () => { lineIndex += 1; render(); });
  image.addEventListener("error", () => {
    const failedPath = image.getAttribute("src");
    imageError.textContent = `背景画像を読み込めませんでした: ${failedPath}`;
    imageError.hidden = false;
    console.warn(imageError.textContent);
    if (failedPath !== data.backgroundPaths.unset) image.src = data.backgroundPaths.unset;
  });

  updateEvents();
})(globalThis);
