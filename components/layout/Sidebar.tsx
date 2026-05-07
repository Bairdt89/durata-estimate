import Link from "next/link";

const navItems = [
  { href: "/", label: "Dashboard" },
  { href: "/project-setup", label: "Project setup" },
  { href: "/estimate-builder", label: "Estimate builder" },
  { href: "/pricing-import", label: "Pricing import" },
];

export function Sidebar() {
  return (
    <aside className="w-full shrink-0">
      <nav className="space-y-1.5">
        {navItems.map((item) => (
          <Link
            key={item.href}
            className="block rounded-md px-2 py-1.5 text-[13px] font-medium leading-snug text-concrete-900 hover:bg-white hover:text-durata-green"
            href={item.href}
          >
            {item.label}
          </Link>
        ))}
      </nav>
    </aside>
  );
}
