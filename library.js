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
  { label: "It's a Vibe", src: "./scores/its-a-vibe.json" },
  { label: "왕벌의 비행", src: "./scores/flight-of-the-bumblebee.json", hint: "중급 · 64 BPM · 반음계 16분음표와 현 이동" },
  { label: "2월 레슨" },
];
