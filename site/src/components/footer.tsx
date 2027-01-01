import { MENUS } from "./nav/menus";
import { MenuAnchor } from "./nav/menu-anchor";
import { Logo } from "./ui/icons";
import { JobField } from "./ui/job-field";
import { Crosses, Frame } from "./ui/layout";

type Column = { label: string; items: { title: string; href: string; scenario?: (typeof MENUS)[number]["items"][number]["scenario"] }[] };

const COLUMNS: Column[] = [
  ...MENUS,
  {
    label: "Developers",
    items: [
      { title: "Quick start", href: "/docs#quick-start" },
      { title: "Workers", href: "/docs#workers" },
      { title: "Workflows", href: "/docs#workflows" },
      { title: "API", href: "/docs#api" },
      { title: "MCP server", href: "/docs#mcp" },
    ],
  },
  {
    label: "Company",
    items: [
      { title: "Pricing", href: "/pricing" },
      { title: "Enterprise", href: "/#enterprise" },
      { title: "Talk to sales", href: "/contact" },
      { title: "Privacy", href: "/privacy" },
    ],
  },
];

export function Footer() {
  return (
    <footer className="border-t">
      <Frame>
        <Crosses />
        <div className="grid grid-cols-2 gap-x-8 gap-y-12 px-5 py-16 sm:grid-cols-4 sm:px-10 lg:grid-cols-[1.7fr_1fr_1fr_1fr_1fr]">
          <div className="col-span-full lg:col-span-1">
            <Logo />
            <p className="mt-4 text-sm text-subtle">Background jobs. Done.</p>
          </div>
          {COLUMNS.map(({ label, items }) => (
            <nav key={label} aria-label={label}>
              <h2 className="text-sm font-medium">{label}</h2>
              <ul className="mt-5 grid gap-3 text-sm">
                {items.map(({ title, href, scenario }) => (
                  <li key={title}>
                    <MenuAnchor href={href} scenario={scenario} className="text-subtle transition-colors hover:text-foreground">
                      {title}
                    </MenuAnchor>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <p className="border-t px-5 py-6 text-[13px] text-subtle sm:px-10">© {new Date().getFullYear()} TaskFlow</p>
      </Frame>
      {/* Multiplying white letters on black with the field leaves only the squares inside the letters. */}
      <div aria-hidden className="relative isolate flow-root overflow-clip border-t">
        <JobField className="cells-lit absolute top-0 left-0 -z-10 size-[334%] origin-top-left scale-30 bg-background sm:size-[200%] sm:scale-50 lg:size-[134%] lg:scale-75 xl:size-full xl:scale-100" />
        <p className="headline -mb-[0.13em] bg-background text-center text-[25.5vw] text-white mix-blend-multiply select-none">TaskFlow</p>
      </div>
    </footer>
  );
}
