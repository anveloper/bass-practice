// An open player owns playback, even before a local score has been selected.
let video = null,
  apiLoad;
const videoToggle = $("video-toggle"),
  videoRate = $("video-rate");
const PLAYING = 1,
  PAUSED = 2,
  BUFFERING = 3,
  ENDED = 0;

function loadPlayerAPI() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (apiLoad) return apiLoad;
  apiLoad = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    const timeout = setTimeout(fail, 15000);
    function fail() {
      clearTimeout(timeout);
      script.remove();
      apiLoad = null;
      reject(Error("YouTube API"));
    }
    window.onYouTubeIframeAPIReady = () => {
      clearTimeout(timeout);
      resolve(window.YT);
    };
    script.src = "https://www.youtube.com/iframe_api";
    script.onerror = fail;
    document.head.append(script);
  });
  return apiLoad;
}

function videoControls(ready) {
  $("local-speed").hidden = !!video;
  $("alignment").hidden = !(video?.ready && ready);
  $("tap").disabled = !timeline?.notes.length;
  videoRate.disabled = !video?.ready;
  if (!video) return;
  videoToggle.textContent = "영상 닫기" + (ready ? " · 합성음으로 전환" : "");
  $("calibration").textContent = video.calibrated
    ? "수동 보정"
    : barTimes()
      ? "원곡 마디 시각 적용"
      : "미보정 · 첫 베이스 음이 들릴 때 눌러 주세요.";
  $("video-message").textContent =
    video.message ||
    (!video.ready
      ? "YouTube 연결 중…"
      : ready
        ? barTimes()
          ? "영상 소리만 재생합니다. 악보는 원곡의 마디 시각을 따라갑니다."
          : "영상 소리만 재생합니다. 편곡이나 템포가 다르면 위치가 어긋날 수 있습니다."
        : "공식 영상만 재생합니다.");
}

// The floating video sits at the bottom, and at the top while the bottom spot would cover the playing bar.
const FLOAT_GAP = 12;
const videoFloor = () =>
  window.innerHeight - $("video-panel").offsetHeight - FLOAT_GAP;
function placeVideo() {
  const panel = $("video-panel");
  if (panel.hidden) return;
  const low = videoFloor();
  const high = $("transport").getBoundingClientRect().bottom + FLOAT_GAP;
  const row = marker?.getBoundingClientRect();
  const covers = (top) =>
    !!row && row.bottom > top && row.top < top + panel.offsetHeight;
  panel.style.top = (covers(low) && !covers(high) ? high : low) + "px";
}
window.addEventListener("scroll", placeVideo, { passive: true });
window.addEventListener("resize", placeVideo);
// The player grows once its iframe arrives; place it again then.
new ResizeObserver(placeVideo).observe($("video-panel"));

function resetMapping() {
  video.offset = 0;
  video.calibrated = false;
  $("offset").value = "0";
}

function closeVideo(message = "") {
  const old = video;
  video = null;
  if (old) {
    clearTimeout(old.timeout);
    clearTimeout(old.poll);
    old.player?.destroy();
    $("player").replaceChildren();
    stopScore();
  }
  $("video-panel").hidden = true;
  videoToggle.setAttribute("aria-expanded", false);
  videoToggle.textContent = message ? "영상 다시 열기" : "공식 영상 보기";
  $("video-message").textContent = message;
}

function videoFailure(code) {
  const reason =
    {
      100: "삭제되었거나 비공개인 영상입니다.",
      101: "이 영상은 외부 재생이 제한됩니다.",
      150: "이 영상은 외부 재생이 제한됩니다.",
      153: "사이트 출처를 확인할 수 없습니다. HTTPS 또는 로컬 HTTP로 열어 주세요.",
    }[code] || "영상을 불러오지 못했습니다.";
  closeVideo(reason + (code ? " (" + code + ")" : ""));
}

videoToggle.onclick = async () => {
  if (video) return closeVideo();
  stopScore();
  const v = (video = { rate: 1, state: -1 });
  resetMapping();

  videoToggle.setAttribute("aria-expanded", true);
  $("video-panel").hidden = false;
  placeVideo();
  videoRate.replaceChildren();
  updatePlayback();
  const live = (fn) => (event) => {
    if (video === v) fn(event);
  };
  try {
    const api = await loadPlayerAPI();
    if (video !== v) return;
    const frame = document.createElement("iframe");
    frame.title = active.label + " YouTube";
    frame.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
    frame.referrerPolicy = "strict-origin-when-cross-origin";
    frame.src =
      "https://www.youtube.com/embed/" +
      active.video +
      "?enablejsapi=1&playsinline=1&origin=" +
      encodeURIComponent(location.origin);
    $("player").append(frame);
    v.timeout = setTimeout(
      live(() => videoFailure()),
      15000,
    );
    v.player = new api.Player(frame, {
      events: {
        onReady: live(({ target }) => {
          clearTimeout(v.timeout);
          v.player = target;
          v.ready = true;
          refreshRate();
          videoState(target.getPlayerState());
        }),
        onStateChange: live(({ data }) => {
          if (v.ready) videoState(data);
        }),
        onPlaybackRateChange: live(() => {
          if (v.ready) refreshRate();
        }),
        onError: live(({ data }) => videoFailure(data)),
        onAutoplayBlocked: live(() => {
          v.message =
            "자동 재생이 차단되었습니다. 영상의 재생 버튼을 누르세요.";
          videoState(PAUSED);
        }),
      },
    });
  } catch {
    if (video === v) videoFailure();
  }
};

function refreshRate() {
  const { player } = video;
  video.rate = player.getPlaybackRate() || 1;
  const rates = new Set([...player.getAvailablePlaybackRates(), video.rate]);
  videoRate.replaceChildren(
    ...Array.from(rates, (r) => new Option(r + "×", r)),
  );
  videoRate.value = String(video.rate);
  updatePlayback();
}
videoRate.onchange = () => {
  video.player.setPlaybackRate(Number(videoRate.value));
  // The request can be rejected. Show only the rate reported by the player.
  refreshRate();
};

// active.sync holds each bar's start in the recording (plus the end), measured from the audio.
// Between those points score time is stretched linearly, so the bar follows the band's own tempo.
const barTimes = () => (active.filename ? null : active.sync);
function toVideo(t) {
  const sync = barTimes();
  if (!sync) return t;
  const i = Math.max(
    0,
    timeline.bars.findLastIndex((b) => b.start <= t),
  );
  const bar = timeline.bars[i];
  return (
    sync[i] +
    ((t - bar.start) / (bar.end - bar.start)) * (sync[i + 1] - sync[i])
  );
}
function toScore(seconds) {
  const sync = barTimes();
  if (!sync) return seconds;
  const i = Math.max(
    0,
    Math.min(
      timeline.bars.length - 1,
      sync.findLastIndex((s) => s <= seconds),
    ),
  );
  const bar = timeline.bars[i];
  return (
    bar.start +
    ((seconds - sync[i]) / (sync[i + 1] - sync[i])) * (bar.end - bar.start)
  );
}

function followVideo() {
  if (!timeline?.bars.length || active.loading) return;
  const seconds = video.player.getCurrentTime();
  if (!Number.isFinite(seconds)) return;
  video.lastTime = seconds;
  const s = (session ??= { bar: startBar, cursor: 0 });
  syncPosition(
    s,
    Math.max(0, Math.min(timeline.end, toScore(seconds - video.offset))),
  );
}

// Read only. Native seeks (including scrubbing while paused) never echo seekTo.
function pollVideo(v) {
  if (video !== v) return;
  if (
    v.state === PLAYING ||
    (v.state === PAUSED && v.player.getCurrentTime() !== v.lastTime)
  )
    followVideo();
  v.poll = setTimeout(() => pollVideo(v), v.state === PLAYING ? 40 : 250);
}
function videoState(state) {
  const v = video;
  clearTimeout(v.poll);
  v.state = state;
  if (state === PLAYING || state === ENDED || state === PAUSED)
    v.starting = false;
  if (state === PLAYING) {
    v.message = "";
    refreshRate();
    v.stopped = false;
  }
  if (state === ENDED) {
    v.stopped = true;
    return clearSession();
  }
  if (
    timeline &&
    !active.loading &&
    !v.stopped &&
    (state === PLAYING || state === PAUSED)
  ) {
    pollVideo(v);
  }
  updatePlayback();
}

function pauseVideo() {
  clearTimeout(video.poll);
  video.stopped = true;
  if (
    video.ready &&
    (video.state === PLAYING || video.state === BUFFERING || video.starting)
  )
    video.player.pauseVideo();
  video.starting = false;
  video.state = PAUSED;
}

function toggleVideoPlayback() {
  const v = video;
  if (v.state === PLAYING || v.state === BUFFERING) {
    v.player.pauseVideo();
    return;
  }
  if (!session) {
    const bar = timeline.bars.find((b) => b.index === startBar);
    if (!bar) return;
    v.player.seekTo(Math.max(0, toVideo(bar.start) + v.offset), true);
  }
  v.stopped = false;
  v.starting = true;
  v.player.playVideo();
  updatePlayback();
}

function setOffset(seconds) {
  if (Number.isFinite(seconds)) {
    video.offset = Math.round(seconds * 1000) / 1000;
    video.calibrated = true;
    if (!video.stopped && (video.state === PAUSED || video.state === PLAYING))
      followVideo();
  }
  $("offset").value = String(video.offset);
  updatePlayback();
}
$("tap").onclick = () =>
  setOffset(video.player.getCurrentTime() - toVideo(timeline.notes[0].start));
$("offset").onchange = () => setOffset($("offset").valueAsNumber);
$("earlier").onclick = () => setOffset(video.offset - 0.1);
$("later").onclick = () => setOffset(video.offset + 0.1);
window.addEventListener("pagehide", () => closeVideo());
