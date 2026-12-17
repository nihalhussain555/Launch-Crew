import { createContext, useCallback, useContext, useEffect, useState } from "react";

const KEY = "lc_theme"; // "light" | "dark"
const Ctx = createContext({ theme: "light", setTheme: () => {}, cycle: () => {} });
export const useTheme = () => useContext(Ctx);

// Dark is the product's primary look (the reference design); an explicit saved choice always wins.
const read = () => {
  const saved = localStorage.getItem(KEY);
  return saved === "light" || saved === "dark" ? saved : "dark";
};

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(read);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem(KEY, theme);
  }, [theme]);

  const cycle = useCallback(() => setTheme((t) => (t === "dark" ? "light" : "dark")), []);
  return <Ctx.Provider value={{ theme, setTheme, cycle }}>{children}</Ctx.Provider>;
}
