import { displayLanguages } from "@/shared/users/display-language";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Text } from "@mantine/core";
import { useRouterState } from "@tanstack/react-router";
import {
  expect,
  fireEvent,
  fn,
  screen,
  userEvent,
  waitFor,
  within,
} from "storybook/test";
import { useTranslation } from "react-i18next";
import type { DisplayLanguage } from "@/i18n";
import type { UserLocale } from "@/user-locale";
import {
  NewAccountBookPageActions,
  resolveNewAccountBookReturnTarget,
} from "./-new-account-book-page-actions";
import { NewAccountBookPageView } from "./-new-account-book-page-view";
import {
  useNewAccountBookForm,
  type NewAccountBookSubmission,
} from "./-use-new-account-book-form";

const accountBooks = [{ id: "storybook-book", name: "Storybook Book" }];
const userProfile = {
  displayName: "Storybook User",
  avatarUrl: null,
  initials: "SU",
};

function NewAccountBookStory({
  onSubmit,
  onLanguageChange,
  onCreated,
  returnTo,
  userLocale = "en-US",
  routeSmoke = false,
}: {
  onSubmit: (values: NewAccountBookSubmission) => Promise<void>;
  onCreated: (id: string) => Promise<void>;
  onLanguageChange: (language: DisplayLanguage | null) => Promise<void>;
  returnTo?: string;
  userLocale?: UserLocale;
  routeSmoke?: boolean;
}) {
  const { i18n } = useTranslation();
  const controller = useNewAccountBookForm(async (values) => {
    await onSubmit(values);
    return { id: "created-book" };
  }, onCreated);
  const location = useRouterState({ select: (state) => state.location });
  const searchReturnTo = new URLSearchParams(location.searchStr).get(
    "returnTo",
  );
  const returnTarget = resolveNewAccountBookReturnTarget({
    accountBooks,
    returnTo:
      returnTo ?? (routeSmoke ? (searchReturnTo ?? undefined) : undefined),
  });

  return (
    <>
      <NewAccountBookPageView
        {...controller}
        userLocale={userLocale}
        languageSettings={
          returnTarget
            ? undefined
            : {
                enabledLanguages: displayLanguages,
                language: i18n.language,
                onChange: async (language) => {
                  await onLanguageChange(language);
                  await i18n.changeLanguage(language ?? "en");
                },
              }
        }
        actions={
          <NewAccountBookPageActions
            returnTarget={returnTarget}
            userProfile={userProfile}
          />
        }
      />
      {routeSmoke && <Text data-testid="router-href">{location.href}</Text>}
    </>
  );
}

const meta = {
  title: "Screens/Account Books/New Account Book",
  component: NewAccountBookStory,
  parameters: {
    docs: {
      description: {
        component:
          "This harness fixes date-entry formatting to en-US for repeatable submission checks, overriding the Locale toolbar for the Start Date field.",
      },
    },
    layout: "fullscreen",
    controls: { disable: true },
    router: { initialPath: "/account-books/new" },
  },
  args: {
    onCreated: fn<(id: string) => Promise<void>>(async () => undefined),
    onLanguageChange: fn<(language: DisplayLanguage | null) => Promise<void>>(
      async () => undefined,
    ),
    onSubmit: fn<(values: NewAccountBookSubmission) => Promise<void>>(
      async () => undefined,
    ),
  },
  decorators: [
    (Story) => (
      <div onSubmit={(event) => event.preventDefault()}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof NewAccountBookStory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FirstBookView: Story = {
  name: "First Book Playground",
  tags: ["!regression"],
  play: undefined,
};

export const FirstBook: Story = {
  ...FirstBookView,
  name: "First Book Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByLabelText(/Account Book Name/)).toHaveValue("");
    await expect(canvas.getByLabelText(/Reference Currency/)).toHaveValue(
      "CHF – Swiss Franc",
    );
    await userEvent.click(
      canvas.getByRole("button", {
        name: "Open user menu, current: Storybook User",
      }),
    );
    const signOut = await screen.findByRole("menuitem", { name: "Sign Out" });
    await expect(signOut.closest("form")).toHaveAttribute(
      "action",
      "/api/logto/sign-out",
    );
    await expect(signOut.closest("form")).toHaveAttribute("method", "post");
    await userEvent.keyboard("{Escape}");
  },
};

export const LanguageRetry: Story = {
  globals: { language: "en" },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    args.onLanguageChange.mockRejectedValueOnce(new Error("unavailable"));
    await userEvent.type(
      canvas.getByLabelText(/Account Book Name/),
      "Household",
    );
    const chooseGerman = async () => {
      await userEvent.click(canvas.getByRole("combobox", { name: "Language" }));
      await userEvent.click(
        await screen.findByRole("option", { name: "Deutsch" }),
      );
    };
    await chooseGerman();
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Could not save the language.",
    );
    await expect(
      canvas.getByRole("combobox", { name: "Language" }),
    ).toHaveValue("English");
    await chooseGerman();
    await expect(
      await canvas.findByLabelText(/Name des Kontenbuchs/),
    ).toHaveValue("Household");
    await expect(canvas.queryByRole("alert")).not.toBeInTheDocument();
  },
};

export const ReturnToBook: Story = {
  args: { returnTo: "/storybook-book/dashboard?period=2026-01#rows" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole("link", { name: "Back to Storybook Book" }),
    ).toHaveAttribute("href", "/storybook-book/dashboard?period=2026-01#rows");
    await expect(
      canvas.queryByRole("button", { name: /Open user menu/ }),
    ).not.toBeInTheDocument();
  },
};

export const Validation: Story = {
  ...FirstBookView,
  name: "Validation Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Create" }));
    await expect(
      canvas.getByText("Account book name is required"),
    ).toBeVisible();
    await expect(args.onSubmit).not.toHaveBeenCalled();
  },
};

export const Submit: Story = {
  ...FirstBookView,
  name: "Submit Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.type(
      canvas.getByLabelText(/Account Book Name/),
      "  Household  ",
    );
    const date = canvas.getByLabelText(/Start Date/);
    await userEvent.clear(date);
    await userEvent.type(date, "01/15/2026");
    await userEvent.tab();
    await userEvent.click(canvas.getByRole("button", { name: "Create" }));
    await expect(args.onSubmit).toHaveBeenCalledTimes(1);
    await expect(args.onSubmit).toHaveBeenCalledWith({
      name: "Household",
      referenceCurrency: "CHF",
      startDate: "2026-01-15T00:00:00.000Z",
    });
  },
};

export const PendingView: Story = {
  parameters: {
    manualSetup:
      "Enter an account book name, then choose Create. The submission stays pending until the story remounts.",
  },
  args: {
    onSubmit: fn<(values: NewAccountBookSubmission) => Promise<void>>(
      () => new Promise<void>(() => undefined),
    ),
  },
  name: "Pending Playground",
  tags: ["!regression"],
  play: undefined,
};

export const Pending: Story = {
  ...PendingView,
  name: "Pending Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const name = canvas.getByLabelText(/Account Book Name/);
    await userEvent.type(name, "Household");
    const create = canvas.getByRole("button", { name: "Create" });
    await userEvent.click(create);
    await expect(create).toBeDisabled();
    await expect(name).toBeDisabled();
    await expect(canvas.getByLabelText(/Reference Currency/)).toBeDisabled();
    await expect(canvas.getByLabelText(/Start Date/)).toBeDisabled();
    const form = create.closest("form");
    if (!form) throw new Error("Missing creation form");
    fireEvent.submit(form);
    await expect(args.onSubmit).toHaveBeenCalledTimes(1);
  },
};

export const FailureAndRetry: Story = {
  ...FirstBookView,
  name: "Failure And Retry Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    args.onSubmit.mockRejectedValueOnce(
      new Error("Creation is temporarily unavailable."),
    );
    const canvas = within(canvasElement);
    const name = canvas.getByLabelText(/Account Book Name/);
    await userEvent.type(name, "Household");
    const create = canvas.getByRole("button", { name: "Create" });
    await userEvent.click(create);
    await expect(
      await canvas.findByText(
        "Could not create the account book. Please try again.",
      ),
    ).toBeVisible();
    await expect(name).toHaveValue("Household");
    await expect(create).toBeEnabled();
    await userEvent.click(create);
    await waitFor(() => expect(args.onSubmit).toHaveBeenCalledTimes(2));
    await expect(
      canvas.queryByText(
        "Could not create the account book. Please try again.",
      ),
    ).not.toBeInTheDocument();
  },
};

export const FailedRedirect: Story = {
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    args.onCreated.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const canvas = within(canvasElement);
    await userEvent.type(
      canvas.getByLabelText(/Account Book Name/),
      "Household",
    );
    await userEvent.click(canvas.getByRole("button", { name: "Create" }));
    const open = await canvas.findByRole("link", { name: "Open Account Book" });
    await expect(open.getAttribute("href")).toContain("/created-book/accounts");
    await expect(canvas.getByText("Account book created.")).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "Create" }),
    ).not.toBeInTheDocument();
    await expect(canvas.queryByRole("alert")).not.toBeInTheDocument();
    await expect(args.onSubmit).toHaveBeenCalledTimes(1);
  },
};

export const RouteSmoke: Story = {
  args: { routeSmoke: true },
  parameters: {
    router: {
      initialPath:
        "/account-books/new?returnTo=%2Fstorybook-book%2Freport%3Fperiod%3D2026-01%23rows",
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("router-href")).toHaveTextContent(
      "/account-books/new?returnTo=",
    );
    await userEvent.click(
      canvas.getByRole("link", { name: "Back to Storybook Book" }),
    );
    await waitFor(() =>
      expect(canvas.getByTestId("router-href")).toHaveTextContent(
        "/storybook-book/dashboard?period=2026-01#rows",
      ),
    );
  },
  name: "Route Smoke Interaction Test",
  tags: ["regression", "!autodocs"],
};
