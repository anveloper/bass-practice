// 한 마디에 한 줄의 현을 연주하고, 네 줄을 왕복한 뒤 한 프렛 이동한다.
const exercise =
  String.raw`\track "Bass" { instrument 33 }
\tuning (G2 D2 A1 E1)
\ts 4 4
` +
  [1, 2, 3]
    .flatMap((start) =>
      [4, 3, 2, 1, 1, 2, 3, 4].map((string, index) =>
        (index < 4 ? [0, 1, 2, 3] : [3, 2, 1, 0])
          .map((offset) => `${start + offset}.${string}.4`)
          .join(" "),
      ),
    )
    .join(" | ");

const library = [
  {
    label: "크로매틱",
    title: "크로매틱 1–2–3–4",
    hint: "4현 베이스 · E–A–D–G 왕복 후 한 프렛씩 이동",
    alphaTex: exercise,
  },
  {
    label: "Maria También (Live on KEXP)",
    artist: "Khruangbin",
    video: "fcaWN3ZJnhs",
    duration: "3분 14초",
    hint: "Laura Lee의 반복되는 펑크 그루브와 쉼표",
    tab: "https://www.songsterr.com/a/wsa/khruangbin-maria-tambien-live-on-kexp-bass-tab-s638410",
  },
  {
    label: "Dean Town",
    artist: "Vulfpeck",
    video: "le0BLAEO93g",
    duration: "3분 33초",
    printScore:
      "https://freebasstranscriptions.com/transcriptions/vulfpeck-dean-town/",
    hint: "Joe Dart의 16분음표, 반음계 연결과 빠른 현 이동",
    tab: "https://www.songsterr.com/a/wsa/vulfpeck-dean-town-bass-tab-s450334",
    publisher:
      "https://www.basslinepublishing.com/video-course/vulfpeck-dean-town/",
  },
  {
    video: "3dm_5qWWDV8",
    label: "Hysteria",
    artist: "Muse",
    duration: "3분 47초",
    printScore: "https://www.liamgaughan.com/hysteria.pdf",
    hint: "현을 바꾸면서 연속 16분음표를 고르게 연주하기",
    tab: "https://www.songsterr.com/a/wsa/muse-hysteria-bass-tab-s11430t4",
    publisher: "https://www.guitar-pro.com/tabs/t/3362-hysteria",
  },
];
const sample = { label: "It's a Vibe", src: "./scores/its-a-vibe.json" };
