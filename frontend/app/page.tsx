import { Chapters } from "@/components/Chapters";
import { Compare } from "@/components/Compare";
import { Cursor } from "@/components/Cursor";
import { FeatureCards } from "@/components/FeatureCards";
import { Footer } from "@/components/Footer";
import { Hero } from "@/components/Hero";
import { Navbar } from "@/components/Navbar";
import { Preloader } from "@/components/Preloader";
import { SmoothScroll } from "@/components/SmoothScroll";
import { Stage } from "@/components/webgl/Stage";

export default function HomePage() {
  return (
    <div className="relative min-h-screen text-black">
      <SmoothScroll />
      <Preloader />
      <Cursor />
      <Stage />
      <Navbar />

      <main className="relative">
        <div id="overview">
          <Hero />
        </div>
        <Chapters />
        <div className="relative z-[3]">
          <FeatureCards />
          <Compare />
        </div>
      </main>

      <div className="relative z-[3]">
        <Footer />
      </div>
    </div>
  );
}
