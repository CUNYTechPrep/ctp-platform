import type { Decorator, Preview } from "@storybook/react-vite";

import "../app/globals.css";
import { ThemeProvider } from "../components/ctp/theme-provider";
import { routerMock, setPathname } from "./mocks/next-navigation";
import { authClient } from "./mocks/auth-client";

// The theme is a toolbar global. The decorator wraps every story in the app's own
// ThemeProvider (next-themes), which puts `dark` on <html> exactly as the app does.
// Vitest projects pin the theme with `initialGlobals` (see vitest.storybook.config.ts).
const THEME_STORAGE_KEY = "ctp-storybook-theme";
let lastThemeKey: string | undefined;

const withTheme: Decorator = (Story, context) => {
  const theme = context.globals.theme === "dark" ? "dark" : "light";
  // next-themes keeps the user's toggle in localStorage. Clear it when the story or
  // the toolbar theme changes, so each story starts from the theme it asks for.
  const themeKey = `${context.id}:${theme}`;
  if (themeKey !== lastThemeKey) {
    lastThemeKey = themeKey;
    window.localStorage.removeItem(THEME_STORAGE_KEY);
  }
  return (
    <ThemeProvider
      key={themeKey}
      defaultTheme={theme}
      enableSystem={false}
      storageKey={THEME_STORAGE_KEY}
    >
      {/* bg-background gives axe the page colour to measure contrast against. */}
      <div className="min-h-screen bg-background p-6 text-foreground">
        <Story />
      </div>
    </ThemeProvider>
  );
};

const withPathname: Decorator = (Story, context) => {
  setPathname((context.parameters.pathname as string | undefined) ?? "/");
  return <Story />;
};

const preview: Preview = {
  globalTypes: {
    theme: {
      description: "Colour theme (the app's .dark class on <html>)",
      toolbar: {
        title: "Theme",
        icon: "mirror",
        items: [
          { value: "light", title: "Light" },
          { value: "dark", title: "Dark" },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { theme: "light" },
  decorators: [withTheme, withPathname],
  parameters: {
    layout: "fullscreen",
    // Any axe violation fails the story's test (in every theme project).
    a11y: { test: "error" },
  },
  beforeEach: () => {
    // Mocks are shared by all stories in one browser page. Reset them per story.
    for (const spy of Object.values(routerMock)) spy.mockClear();
    authClient.signIn.social.mockClear();
    authClient.signIn.magicLink.mockClear();
    authClient.signOut.mockClear();
  },
};

export default preview;
