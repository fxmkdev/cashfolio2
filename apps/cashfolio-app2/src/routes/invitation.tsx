import { createFileRoute } from "@tanstack/react-router";
import {
  Alert,
  Button,
  Container,
  Paper,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { createDocumentTitleHead } from "@/shared/navigation/document-title";
import { getAuthenticationStatus } from "@/server/authentication";
import { acceptInvitation } from "@/server/book-sharing";
import { invalidateCachedUserAccountBooks } from "@/components/account-book-navigation/options";

import wrappingButton from "./-wrapping-button.module.css";

export const Route = createFileRoute("/invitation")({
  loader: () => getAuthenticationStatus(),
  head: ({ match }) =>
    createDocumentTitleHead(match.context.i18n.t("invitation:heading")),
  component: Invitation,
});

const pendingKey = "cashfolio:pending-invitation";
function useInvitation() {
  const [token, setToken] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    // Keep the secret out of request URLs, referrers, and identity-provider redirects.
    const fragment = window.location.hash.slice(1);
    const value = fragment || sessionStorage.getItem(pendingKey) || "";
    sessionStorage.removeItem(pendingKey);
    setToken(
      (previous) => previous ?? (/^[\w-]{43}$/.test(value) ? value : ""),
    );
  }, []);
  async function accept(token: string) {
    setBusy(true);
    setFailed(false);
    try {
      const accountBookId = await acceptInvitation({ data: { token } });
      invalidateCachedUserAccountBooks();
      window.location.replace("/" + encodeURIComponent(accountBookId));
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }
  function signIn() {
    if (!token) return;
    sessionStorage.setItem(pendingKey, token);
    window.location.assign("/api/logto/sign-in?invitation=1");
  }
  return { token, failed, busy, accept, signIn };
}

function Invitation() {
  const { t } = useTranslation("invitation");
  const signedIn = Route.useLoaderData();
  const { token, failed, busy, accept, signIn } = useInvitation();
  return (
    <Container size="xs" py="xl">
      <Paper withBorder p="lg">
        <Stack>
          <Title order={2}>{t("heading")}</Title>
          {token === "" ? (
            <Alert color="red" role="alert">
              {t("incomplete")}
            </Alert>
          ) : (
            <>
              <Text>{t("instructions")}</Text>
              {failed && (
                <Alert color="red" role="alert">
                  {t("failed")}
                </Alert>
              )}
              {signedIn && (
                <Button
                  disabled={!token}
                  loading={busy}
                  onClick={() => token && void accept(token)}
                >
                  {t("accept")}
                </Button>
              )}
              <Button
                variant={signedIn ? "default" : "filled"}
                disabled={!token || busy}
                classNames={wrappingButton}
                onClick={signIn}
              >
                {signedIn ? t("switchEmail") : t("signIn")}
              </Button>
            </>
          )}
        </Stack>
      </Paper>
    </Container>
  );
}
