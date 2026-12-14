import { ChapterRail } from "@/components/ChapterRail";
import { Chapters } from "@/components/Chapters";
import { Compare } from "@/components/Compare";
import { Cursor } from "@/components/Cursor";
import { FeatureTheater } from "@/components/FeatureTheater";
import { Footer } from "@/components/Footer";
import { HangingTag } from "@/components/HangingTag";
import { Hero } from "@/components/Hero";
import { Navbar } from "@/components/Navbar";
import { Preloader } from "@/components/Preloader";
import { SmoothScroll } from "@/components/SmoothScroll";
import { SurveyMarksCanvas } from "@/components/SurveyMarksCanvas";
import { TextCylinder } from "@/components/TextCylinder";

export default function HomePage() {
  return (
    <div className="relative min-h-screen text-black">
      <SmoothScroll />
      <Preloader />
      <Cursor />
      <SurveyMarksCanvas />
      <Navbar />
      <HangingTag />
      <ChapterRail />

      <main className="relative">
        <div id="overview">
          <Hero />
        </div>
        <TextCylinder />
        <FeatureTheater />
        <Chapters />
        <div className="relative z-[3]">
          <Compare />
        </div>
      </main>

      <div className="relative z-[3]">
        <Footer />
      </div>
    </div>
  );
}
