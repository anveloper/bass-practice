import type { Metadata } from "next";
import { PracticeRoom } from "@/components/practice-room";
import { practices } from "@/lib/library";

export const metadata: Metadata = { title: `${practices[0].label} · 베이스 연습실` };

const Home = () => <PracticeRoom slug={practices[0].slug} />;

export default Home;
