import { ChapterRail } from "@/components/ChapterRail";
import { Chapters } from "@/components/Chapters";
import { Compare } from "@/components/Compare";
import { Cursor } from "@/components/Cursor";
import { EscapedSplatSwarm } from "@/components/EscapedSplatSwarm";
import { FeatureTheater } from "@/components/FeatureTheater";
import { Footer } from "@/components/Footer";
import { HangingTag } from "@/components/HangingTag";
import { Hero } from "@/components/Hero";
import { LampPullCord } from "@/components/LampPullCord";
import { LightAsciiEnvironment } from "@/components/LightAsciiEnvironment";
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
      <LightAsciiEnvironment />
      <EscapedSplatSwarm />
      <SurveyMarksCanvas />
      <Navbar />
      <HangingTag />
      <LampPullCord />
      <ChapterRail />

      <div id="aeria-flow-root" className="relative">
        <main className="relative">
          <div id="overview" className="relative z-[2]">
            <Hero />
          </div>
          <div className="relative z-[2]">
            <TextCylinder />
            <FeatureTheater />
          </div>
          <Chapters />
          <div className="relative z-[3]">
            <Compare />
          </div>
        </main>

        <div className="relative z-[3]">
          <Footer />
        </div>
      </div>
    </div>
  );
}
