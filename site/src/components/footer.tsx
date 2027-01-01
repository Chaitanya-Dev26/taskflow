import { LINKS } from "@/lib/links";
import { MENUS } from "./nav/menus";
import { MenuAnchor } from "./nav/menu-anchor";
import { BrandIcon, Logo, Soon } from "./ui/icons";
import { Container } from "./ui/layout";

export function Footer() {
  return (
    <footer className="relative overflow-hidden">
      <Container>
        <div className="grid grid-cols-2 gap-x-8 gap-y-12 pb-16 sm:grid-cols-3 lg:grid-cols-[2fr_1fr_1fr_1fr]">
          <div className="col-span-full lg:col-span-1">
            <Logo />
            <p className="mt-4 max-w-[16rem] text-sm leading-relaxed text-subtle">Background jobs that survive crashes.</p>
            <a href={LINKS.repo} aria-label="TaskFlow on GitHub" className="key mt-6 flex size-10 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:text-foreground">
              <BrandIcon name="github" className="size-[18px]" />
            </a>
          </div>
          {MENUS.map((menu) => (
            <nav key={menu.label} aria-label={menu.label}>
              <h2 className="label text-subtle">{menu.label}</h2>
              <ul className="mt-5 grid gap-3 text-sm">
                {menu.items.map(({ title, href, scenario, soon }) => (
                  <li key={title}>
                    <MenuAnchor href={href} scenario={scenario} className="text-muted-foreground transition-colors hover:text-foreground">
                      {title}
                    </MenuAnchor>{" "}
                    {soon && <Soon />}
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <div className="flex flex-wrap justify-between gap-3 border-t py-6 text-[13px] text-subtle">
          <span>© {new Date().getFullYear()} TaskFlow</span>
          <span>Demos on this page use sample data.</span>
        </div>
      </Container>
      <p
        aria-hidden
        className="headline -mb-[0.2em] bg-linear-to-b from-[#2b2b2b] to-[#050505] bg-clip-text pb-[0.1em] text-center text-[24.5vw] text-transparent select-none"
      >
        TaskFlow
      </p>
    </footer>
  );
}
