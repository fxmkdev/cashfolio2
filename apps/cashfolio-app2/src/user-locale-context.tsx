import { createContext, useContext, type ReactNode } from "react";
import { RegionalCalendar } from "./components/controls/regional-calendar";
import { DEFAULT_USER_LOCALE, type UserLocale } from "./user-locale";

const UserLocaleContext = createContext<UserLocale>(DEFAULT_USER_LOCALE);

export function UserLocaleProvider({
  children,
  locale,
}: {
  children: ReactNode;
  locale: UserLocale;
}) {
  return (
    <UserLocaleContext.Provider value={locale}>
      <RegionalCalendar locale={locale}>{children}</RegionalCalendar>
    </UserLocaleContext.Provider>
  );
}

export function useUserLocale(): UserLocale {
  return useContext(UserLocaleContext);
}
