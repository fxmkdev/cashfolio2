import { invalidateCachedUserAccountBooks } from "@/components/account-book-navigation/options";
import { Button, Center, Group, Stack, Text, Title } from "@mantine/core";
import { IconLogout2 } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { getAuthenticationStatus } from "@/server/authentication";

export function NotFoundPage() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  useEffect(() => {
    invalidateCachedUserAccountBooks();
    let active = true;
    void getAuthenticationStatus().then(
      (authenticated) => {
        if (active) setIsAuthenticated(authenticated);
      },
      () => {
        // Keep the 404 usable and Sign Out hidden if the session check fails.
      },
    );
    return () => {
      active = false;
    };
  }, []);

  return <NotFoundPageView isAuthenticated={isAuthenticated} />;
}

export function NotFoundPageView({
  isAuthenticated,
}: {
  isAuthenticated: boolean;
}) {
  const { t } = useTranslation("notFound");
  return (
    <Center mih="100dvh" p="xl">
      <Stack component="main" align="center" gap="md" maw={420}>
        <Text c="dimmed" fz={80} fw={700} lh={1}>
          404
        </Text>
        <Title order={1} ta="center">
          {t("heading")}
        </Title>
        <Text c="dimmed" ta="center">
          {t("description")}
        </Text>
        <Group justify="center" gap="sm">
          <Button component="a" href="/">
            {t("goToApp")}
          </Button>
          {isAuthenticated && (
            <form action="/api/logto/sign-out" method="post">
              <Button
                type="submit"
                variant="default"
                leftSection={<IconLogout2 size={16} />}
              >
                {t("signOut")}
              </Button>
            </form>
          )}
        </Group>
      </Stack>
    </Center>
  );
}
