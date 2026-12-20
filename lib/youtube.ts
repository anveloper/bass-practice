// The official IFrame API, loaded only when a video is opened.

export type YouTubePlayer = {
  getCurrentTime(): number;
  getPlayerState(): number;
  getPlaybackRate(): number;
  getAvailablePlaybackRates(): number[];
  setPlaybackRate(rate: number): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  playVideo(): void;
  pauseVideo(): void;
  destroy(): void;
};

type PlayerEvents = {
  onReady: (event: { target: YouTubePlayer }) => void;
  onStateChange: (event: { data: number }) => void;
  onPlaybackRateChange: () => void;
  onError: (event: { data: number }) => void;
  onAutoplayBlocked: () => void;
};

type YouTubeApi = { Player: new (element: HTMLElement, options: { events: PlayerEvents }) => YouTubePlayer };

declare global {
  interface Window {
    YT?: YouTubeApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}

export const VIDEO_STATE = { ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3 } as const;

let loading: Promise<YouTubeApi> | null = null;

export const loadYouTubeApi = (): Promise<YouTubeApi> => {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    const fail = () => {
      clearTimeout(timeout);
      script.remove();
      loading = null;
      reject(Error("YouTube API"));
    };
    const timeout = setTimeout(fail, 15000);
    window.onYouTubeIframeAPIReady = () => {
      clearTimeout(timeout);
      if (window.YT) resolve(window.YT);
      else fail();
    };
    script.src = "https://www.youtube.com/iframe_api";
    script.onerror = fail;
    document.head.append(script);
  });
  return loading;
};

export const videoFailureText = (code?: number) =>
  ({
    100: "삭제되었거나 비공개인 영상입니다.",
    101: "이 영상은 외부 재생이 제한됩니다.",
    150: "이 영상은 외부 재생이 제한됩니다.",
    153: "사이트 출처를 확인할 수 없습니다. HTTPS 또는 로컬 HTTP로 열어 주세요.",
  })[code ?? 0] ?? "영상을 불러오지 못했습니다.";
