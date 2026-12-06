import { CompanySwitcher } from "./company-switcher";
import { DbTarget } from "./db-target";

export function Topbar() {
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-line bg-surface/90 px-6 backdrop-blur">
      <CompanySwitcher />
      <DbTarget />
    </header>
  );
}
