import { Header } from "./Header";
import { Sidebar } from "./Sidebar";

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-concrete-50">
      <Header />
      <div className="relative w-full">
        <div className="absolute left-0 top-0 hidden w-[126px] px-2 py-4 md:block">
          <Sidebar />
        </div>
        <main className="min-w-0 overflow-x-hidden px-4 py-5 sm:px-5 md:ml-[146px] md:mr-6 md:w-[calc(100vw-170px)] md:px-0 lg:max-w-[1950px] min-[1422px]:min-w-[1200px]">
          <div className="w-full">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
