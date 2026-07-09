import type { Preview } from "@storybook/react-vite";
import "../app/app.css";

/**
 * The UI kit is dark-only: the app's CSS variables live unconditionally in
 * `app.css` (@theme), and the app renders inside a `bg-background` surface.
 * Reproduce that surface here so components render against the right tokens.
 */
const preview: Preview = {
  parameters: {
    controls: {
      matchers: { color: /(background|color)$/i, date: /Date$/i },
    },
    layout: "centered",
    backgrounds: { disable: true },
    a11y: { config: {} },
  },
  decorators: [
    (Story) => (
      <div className="bg-background text-foreground min-w-[20rem] p-8">
        <Story />
      </div>
    ),
  ],
};

export default preview;
