// Practices: each gets its own page (see app/[slug]/page.tsx).

export type Practice = {
  slug: string;
  label: string;
  title?: string;
  hint: string;
  artist?: string;
  /** alphaTex written here, or a file under public/scores. */
  alphaTex?: string;
  src?: string;
  /** Songs only: the official YouTube video and its length. */
  video?: string;
  duration?: string;
  /** Each bar's start in the video in seconds, plus the end; measured from the audio (README). */
  sync?: number[];
};

// One string per bar, both directions across the four strings, then one fret up.
const exercise =
  String.raw`\track "Bass" { instrument 33 }
\tuning (G2 D2 A1 E1)
\ts 4 4
` +
  [1, 2, 3]
    .flatMap((start) =>
      [4, 3, 2, 1, 1, 2, 3, 4].map((string, index) =>
        (index < 4 ? [0, 1, 2, 3] : [3, 2, 1, 0]).map((offset) => `${start + offset}.${string}.4`).join(" ")
      )
    )
    .join(" | ");

export const practices: Practice[] = [
  {
    slug: "chromatic",
    label: "크로매틱",
    title: "크로매틱 1–2–3–4",
    hint: "4현 베이스 · E–A–D–G 왕복 후 한 프렛씩 이동",
    alphaTex: exercise,
  },
  {
    slug: "maria-tambien",
    label: "Maria También (Live on KEXP)",
    artist: "Khruangbin",
    video: "fcaWN3ZJnhs",
    duration: "3분 14초",
    hint: "초보 편곡 · 8분음표 검지·중지 교차, Bm–A–F#m7–Em 반음 연결",
    src: "/scores/maria-tambien-beginner.alphatex",
    sync: [
      -1.14, 1.13, 3.48, 5.74, 8.01, 10.3, 12.56, 14.82, 17.1, 19.37, 21.66, 23.93, 26.17, 28.43, 30.72, 32.98, 35.25,
      37.53, 39.79, 42.04, 44.31, 46.6, 48.86, 51.12, 53.39, 55.66, 57.94, 60.2, 62.47, 64.76, 67.01, 69.29, 71.58,
      73.85, 76.14, 78.4, 80.68, 82.95, 85.2, 87.47, 89.74, 92.02, 94.33, 96.61, 98.88, 101.16, 103.44, 105.71, 107.98,
      110.26, 112.52, 114.8, 117.07, 119.35, 121.63, 123.92, 126.19, 128.49, 130.75, 133.03, 135.3, 137.56, 139.82,
      142.11, 144.41, 146.74, 149.01, 151.42, 153.7, 155.94, 158.21, 160.47, 162.74, 164.99, 167.27, 169.53, 171.8,
      174.07, 176.33, 178.58, 180.83, 183.09, 185.36, 187.63,
    ],
  },
  {
    slug: "dean-town",
    label: "Dean Town",
    artist: "Vulfpeck",
    video: "le0BLAEO93g",
    duration: "3분 33초",
    hint: "초보 편곡 · 16분음표 검지·중지 교차, 2마디 코드 사이 반음 연결",
    src: "/scores/dean-town-beginner.alphatex",
    sync: [
      -0.23, 1.96, 4.09, 6.29, 8.46, 10.58, 12.73, 14.9, 17.06, 19.23, 21.4, 23.54, 25.7, 27.9, 30.1, 32.31, 34.45,
      36.65, 38.85, 41.01, 43.22, 45.4, 47.6, 49.8, 51.97, 54.13, 56.31, 58.56, 60.73, 62.93, 65.11, 67.33, 69.52,
      71.75, 73.96, 76.16, 78.36, 80.6, 82.8, 85, 87.23, 89.45, 91.66, 93.88, 96.09, 98.3, 100.51, 102.69, 104.9,
      107.11, 109.31, 111.5, 113.7, 115.95, 118.16, 120.32, 122.54, 124.69, 126.89, 129.12, 131.32, 133.53, 135.73,
      137.93, 140.14, 142.33, 144.55, 146.78, 148.99, 151.21, 153.42, 155.66, 157.87, 160.1, 162.34, 164.56, 166.8,
      169.03, 171.24, 173.51, 175.72, 177.98, 180.26, 182.49, 184.77, 186.98, 189.24, 191.48, 193.71, 195.93, 198.18,
      200.23, 202.31, 204.43, 206.67, 208.9, 211.1, 213.19,
    ],
  },
  {
    slug: "hysteria",
    label: "Hysteria",
    artist: "Muse",
    video: "3dm_5qWWDV8",
    duration: "3분 47초",
    hint: "초보 편곡 · 16분음표 검지·중지 교차, 코러스 C–G–D–A 연결",
    src: "/scores/hysteria-beginner.alphatex",
    sync: [
      2.65, 5.24, 7.79, 10.36, 12.97, 15.54, 18.12, 20.69, 23.26, 25.85, 28.42, 31, 33.58, 36.15, 38.73, 41.3, 43.87,
      46.46, 49.04, 51.61, 54.19, 56.76, 59.34, 61.91, 64.49, 67.05, 69.63, 72.21, 74.78, 77.35, 79.94, 82.52, 85.09,
      87.68, 90.25, 92.83, 95.4, 97.98, 100.55, 103.13, 105.7, 108.28, 110.86, 113.43, 116.01, 118.57, 121.17, 123.74,
      126.3, 128.87, 131.47, 134.04, 136.62, 139.19, 141.77, 144.36, 146.91, 149.5, 152.07, 154.65, 157.23, 159.81,
      162.38, 164.96, 167.54, 170.11, 172.69, 175.26, 177.83, 180.4, 182.99, 185.56, 188.14, 190.72, 193.29, 195.86,
      198.43, 201.02, 203.59, 206.17, 208.76, 211.34, 213.9, 216.49, 219.06, 221.63, 224.04, 226.52,
    ],
  },
  {
    slug: "its-a-vibe",
    label: "It's a Vibe",
    hint: "",
    src: "/scores/its-a-vibe.json",
  },
];

/** The first practice lives at the site root, the rest at /<slug>/. */
export const hrefOf = (practice: Practice) => (practice === practices[0] ? "/" : `/${practice.slug}/`);

export const findPractice = (slug: string) => practices.find((p) => p.slug === slug);
