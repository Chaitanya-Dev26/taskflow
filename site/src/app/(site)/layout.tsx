import { Footer } from "@/components/footer";
import { Announcement } from "@/components/nav/announcement";
import { Nav } from "@/components/nav/nav";

/** What every page of the website shares. The dashboard has its own frame. */
export default function SiteLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <aside aria-label="Announcement">
        <Announcement />
      </aside>
      <Nav />
      <main>{children}</main>
      <Footer />
    </>
  );
}
