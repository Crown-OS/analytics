import { Logo } from "./logo";
import { UserMenu } from "./user-menu";

export function Header({
  email,
  homePath,
}: {
  email: string;
  homePath: string;
}) {
  return (
    <nav className="relative z-20 py-5">
      <div className="container print:max-w-full">
        <div className="relative flex items-center justify-between sm:h-10 md:justify-center">
          <div className="flex items-center flex-1 md:absolute md:inset-y-0 md:left-0">
            <a href={homePath} aria-label="CrownOS Analytics">
              <Logo />
            </a>
          </div>
          <div className="absolute inset-y-0 right-0 flex items-center justify-end">
            <UserMenu email={email} />
          </div>
        </div>
      </div>
    </nav>
  );
}
