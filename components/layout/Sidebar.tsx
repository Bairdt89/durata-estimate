import Link from "next/link";

const navItems = [
  { href: "/", label: "Dashboard" },
  { href: "/project-setup", label: "Project setup" },
  { href: "/estimate-builder", label: "Estimate builder" },
  { href: "/pricing-import", label: "Pricing import" },
];

export function Sidebar() {
  return (
    <aside className="hidden w-56 shrink-0 md:block">
      <nav className="space-y-2">
        {navItems.map((item) => (
          <Link
            key={item.href}
            className="block rounded-md px-3 py-2 text-sm font-medium text-concrete-900 hover:bg-white hover:text-durata-green"
            href={item.href}
          >
            {item.label}
          </Link>
        ))}
      </nav>
    </aside>
  );
}
