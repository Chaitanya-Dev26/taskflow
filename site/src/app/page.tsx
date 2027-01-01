import { BreakIt } from "@/components/break-it/break-it";
import { Closing } from "@/components/closing";
import { Faq } from "@/components/faq";
import { Features } from "@/components/features/features";
import { Footer } from "@/components/footer";
import { Hero } from "@/components/hero/hero";
import { Integrate } from "@/components/integrate";
import { Logos } from "@/components/logos";
import { Mcp } from "@/components/mcp/mcp";
import { Announcement } from "@/components/nav/announcement";
import { Nav } from "@/components/nav/nav";
import { Numbers } from "@/components/numbers";
import { Pricing } from "@/components/pricing/pricing";

export default function Page() {
  return (
    <div id="top">
      <Announcement />
      <Nav />
      <main>
        <Hero />
        <Logos />
        <Integrate />
        <BreakIt />
        <Features />
        <Mcp />
        <Numbers />
        <Pricing />
        <Faq />
        <Closing />
      </main>
      <Footer />
    </div>
  );
}
