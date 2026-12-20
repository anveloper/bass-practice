import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PracticeRoom } from "@/components/practice-room";
import { findPractice, practices } from "@/lib/library";

type Props = { params: Promise<{ slug: string }> };

// Every practice but the first (served at the root) is a static page.
export const dynamicParams = false;
export const generateStaticParams = () => practices.slice(1).map(({ slug }) => ({ slug }));

export const generateMetadata = async ({ params }: Props): Promise<Metadata> => {
  const practice = findPractice((await params).slug);
  return { title: practice ? [practice.artist, practice.label].filter(Boolean).join(" — ") : undefined };
};

const PracticePage = async ({ params }: Props) => {
  const { slug } = await params;
  if (!findPractice(slug)) notFound();
  return <PracticeRoom slug={slug} />;
};

export default PracticePage;
